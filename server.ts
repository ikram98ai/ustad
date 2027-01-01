import "dotenv/config";
import cluster from "node:cluster";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import next from "next";
import { decode } from "next-auth/jwt";
import { timingSafeEqual } from "node:crypto";
import { createAdapter, setupPrimary } from "@socket.io/cluster-adapter";
import { Server, type Socket } from "socket.io";
import { CLIENT_IP_HEADER, clientIp } from "./app/lib/clientIp";
import { logError } from "./app/lib/logError";
import { routeName } from "./app/lib/metrics";
import { waitText } from "./app/lib/rateLimit";
import shared, { answerWorkers } from "./app/lib/shared";
import { TARGETS } from "./app/lib/targets";
import prisma from "./prisma/client";
import type { Chat, Message } from "./prisma/generated/client";

const dev = process.env.NODE_ENV !== "production";
const hostname = process.env.HOSTNAME || "localhost";
const port = parseInt(process.env.PORT || "3000", 10);

// How many copies of this program share the work. One copy does nearly all of its work
// on one processor core, however many there are.
const copies = dev ? 1 : Math.max(1, parseInt(process.env.WEB_CONCURRENCY || "1", 10) || 1);

const MAX_MESSAGE_LENGTH = 5000;

const startedAt = Date.now();

// Times every page and API call, from the moment it's read to its last byte.
function measure(req: IncomingMessage, res: ServerResponse) {
  const name = routeName(req.method, req.url);
  if (!name) return;
  const start = performance.now();
  // "close" and not "finish": it also comes when somebody gives up waiting, and
  // those are the waits that we most need to see.
  res.once("close", () =>
    shared.record(name, performance.now() - start, res.statusCode >= 500)
  );
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(body));
}

// For an uptime check: is the process there, and can it reach the database?
async function health(res: ServerResponse) {
  try {
    await prisma.$queryRaw`SELECT 1`;
    sendJson(res, 200, { ok: true });
  } catch (error) {
    logError("health", error);
    sendJson(res, 503, { ok: false });
  }
}

// The last ten minutes. Off until METRICS_TOKEN is set.
async function showMetrics(req: IncomingMessage, res: ServerResponse) {
  const token = process.env.METRICS_TOKEN;
  const sent = Buffer.from(req.headers.authorization ?? "");
  const wanted = Buffer.from(`Bearer ${token}`);
  if (!token || sent.length !== wanted.length || !timingSafeEqual(sent, wanted))
    return sendJson(res, 404, { error: "Not found" });
  sendJson(res, 200, {
    upSeconds: Math.round((Date.now() - startedAt) / 1000),
    targets: TARGETS,
    lastTenMinutes: await shared.summary(),
  });
}

// Runs a socket event's handler, and keeps its time and its errors.
async function measured(
  event: string,
  socket: Socket,
  run: () => Promise<void>,
  onError: () => void
) {
  const start = performance.now();
  let failed = false;
  try {
    await run();
  } catch (error) {
    failed = true;
    logError(`socket ${event}`, error, { userId: socket.data.userId });
    onError();
  }
  shared.record(`socket ${event}`, performance.now() - start, failed);
}

const parseCookies = (header = ""): Record<string, string> =>
  header.split(";").reduce<Record<string, string>>((cookies, part) => {
    const index = part.indexOf("=");
    if (index === -1) return cookies;
    cookies[part.slice(0, index).trim()] = decodeURIComponent(
      part.slice(index + 1).trim()
    );
    return cookies;
  }, {});

const userRoom = (userId: string) => `user:${userId}`;
const chatRoom = (chatId: string) => `chat:${chatId}`;
// The people who have a chat with this person open. Only they see whether the
// person is online, so only they are told.
const watchersRoom = (userId: string) => `watching:${userId}`;

const isParticipant = (chat: Chat, userId: string) =>
  chat.senderId === userId || chat.receiverId === userId;

// Persist a MESSAGE notification for a recipient who doesn't have the chat
// open. Consecutive unread messages from the same chat collapse into one
// notification that carries the latest text.
async function notifyMessage(io: Server, message: Message, recipientId: string) {
  const sockets = await io.in(chatRoom(message.chatId)).fetchSockets();
  if (sockets.some((s) => s.data.userId === recipientId)) return;

  const sender = await prisma.user.findUnique({
    where: { id: message.senderId },
    select: { name: true },
  });
  const link = `/chats/${message.chatId}`;
  const title = `New message from ${sender?.name ?? "an ustad user"}`;

  const existing = await prisma.notification.findFirst({
    where: { userId: recipientId, type: "MESSAGE", link, is_read: false },
  });
  const notification = existing
    ? await prisma.notification.update({
        where: { id: existing.id },
        data: { title, body: message.text, at: new Date() },
      })
    : await prisma.notification.create({
        data: {
          userId: recipientId,
          type: "MESSAGE",
          title,
          body: message.text,
          link,
        },
      });

  io.to(userRoom(recipientId)).emit("notification:new", notification);
}

interface JoinAck {
  ok: boolean;
  online?: boolean;
}

interface SendAck {
  ok: boolean;
  message?: Message;
  error?: string;
}

// A browser can send anything as the callback, and calling a string would throw.
const asAck = <T>(callback: unknown) =>
  typeof callback === "function" ? (callback as (res: T) => void) : undefined;

// The first process does no work for visitors. It starts the copies, starts a new one
// when one dies, and keeps what they share.
function startCopies() {
  setupPrimary(); // passes live events from one copy to the others
  answerWorkers();
  for (let i = 0; i < copies; i++) cluster.fork();
  cluster.on("exit", (worker, code, signal) => {
    logError("process", new Error(`Copy ${worker.id} ended (${signal || code})`));
    setTimeout(() => cluster.fork(), 1000); // not at once, if it can't even start
  });
}

async function startApp() {
  const app = next({ dev, hostname, port });
  const handler = app.getRequestHandler();
  await app.prepare();

  const httpServer = createServer((req, res) => {
    req.headers[CLIENT_IP_HEADER] = clientIp(
      req.socket.remoteAddress,
      req.headers["x-forwarded-for"]
    );
    const path = req.url?.split("?")[0];
    if (path === "/api/health") return health(res);
    if (path === "/api/metrics") return showMetrics(req, res);
    measure(req, res);
    return handler(req, res);
  });
  const io = new Server(httpServer, {
    transports: ["websocket"], // see app/chats/socket.ts
    adapter: cluster.isWorker ? createAdapter() : undefined,
  });

  // API routes run in this same process (custom server), so they can push
  // real-time notifications through globalThis.io — see app/lib/notifications.ts.
  globalThis.io = io;

  // Session strategy is JWT, so the next-auth cookie can be verified here
  // without a database round-trip.
  io.use(async (socket, next) => {
    try {
      const cookies = parseCookies(socket.handshake.headers.cookie);
      const sessionToken =
        cookies["__Secure-next-auth.session-token"] ??
        cookies["next-auth.session-token"];
      if (!sessionToken) return next(new Error("Unauthorized"));

      const token = await decode({
        token: sessionToken,
        secret: process.env.NEXTAUTH_SECRET!,
      });
      if (!token?.id) return next(new Error("Unauthorized"));

      socket.data.userId = String(token.id);
      next();
    } catch (error) {
      next(new Error("Unauthorized"));
    }
  });

  io.on("connection", (socket) => {
    const userId: string = socket.data.userId;

    socket.join(userRoom(userId));
    shared.arrive(userId).then((isFirst) => {
      if (isFirst)
        io.to(watchersRoom(userId)).emit("presence:update", { userId, online: true });
    });

    socket.on("chat:join", (chatId, callback?: unknown) => {
      const ack = asAck<JoinAck>(callback);
      return measured("chat:join", socket, async () => {
        const chat = await prisma.chat.findUnique({
          where: { id: String(chatId) },
        });
        if (!chat || !isParticipant(chat, userId)) return ack?.({ ok: false });

        socket.join(chatRoom(chat.id));
        const otherId =
          chat.senderId === userId ? chat.receiverId : chat.senderId;
        socket.join(watchersRoom(otherId));
        ack?.({
          ok: true,
          online: await shared.isOnline(otherId),
        });
      }, () => ack?.({ ok: false }));
    });

    socket.on("chat:leave", (chatId) => {
      socket.leave(chatRoom(String(chatId)));
      // The app shows one chat at a time, so nobody else is being watched.
      for (const room of socket.rooms)
        if (room.startsWith(watchersRoom(""))) socket.leave(room);
    });

    socket.on("chat:typing", (payload) => {
      const chatId = String(payload?.chatId ?? "");
      if (!socket.rooms.has(chatRoom(chatId))) return;
      socket.to(chatRoom(chatId)).emit("chat:typing", {
        userId,
        isTyping: !!payload?.isTyping,
      });
    });

    socket.on("message:send", (payload, callback?: unknown) => {
      const ack = asAck<SendAck>(callback);
      return measured("message:send", socket, async () => {
        const chatId = String(payload?.chatId ?? "");
        const text = String(payload?.text ?? "").trim();
        if (!chatId || !text || text.length > MAX_MESSAGE_LENGTH)
          return ack?.({ ok: false, error: "Invalid message." });

        const chat = await prisma.chat.findUnique({ where: { id: chatId } });
        if (!chat || !isParticipant(chat, userId))
          return ack?.({ ok: false, error: "Chat not found." });

        const wait = await shared.take(["message", userId]);
        if (wait)
          return ack?.({
            ok: false,
            error: `You're sending messages too fast. ${waitText(wait)}`,
          });

        const message = await prisma.message.create({
          data: { chatId, senderId: userId, text },
        });

        // The sender gets the message back through the ack; everyone else in
        // the room gets it here. User rooms drive the chat-list refresh.
        socket.to(chatRoom(chatId)).emit("message:new", message);
        io.to(userRoom(chat.senderId))
          .to(userRoom(chat.receiverId))
          .emit("chats:updated", { chatId });
        ack?.({ ok: true, message });

        const recipientId =
          chat.senderId === userId ? chat.receiverId : chat.senderId;
        // The message itself is safe by now, so the sender isn't told.
        notifyMessage(io, message, recipientId).catch((error) =>
          logError("message notification", error, { messageId: message.id })
        );
      }, () => ack?.({ ok: false, error: "Could not send the message." }));
    });

    socket.on("disconnect", () => {
      shared.leave(userId).then((isLast) => {
        if (isLast)
          io.to(watchersRoom(userId)).emit("presence:update", { userId, online: false });
      });
    });
  });

  httpServer.listen(port, () => {
    console.log(`> Ready on http://${hostname}:${port}`);
  });
}

if (copies > 1 && cluster.isPrimary) startCopies();
else startApp();
