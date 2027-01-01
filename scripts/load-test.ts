/**
 * Plays many people using Ustad at once, and compares what they wait with
 * app/lib/targets.ts. Ends with an error if a target is missed.
 *
 * Usage: npm run load-test [-- --rate 20 --seconds 30]
 *
 * It makes its own people, gig, orders and messages, and deletes them at the end.
 * It only runs against this computer: never point it at the real Ustad.
 */
import "dotenv/config";
import { encode } from "next-auth/jwt";
import { io, type Socket } from "socket.io-client";
import { parseArgs } from "node:util";
import prisma from "../prisma/client";
import { AVAILABILITY, TARGETS, type Action } from "../app/lib/targets";
import { LIMITS } from "../app/lib/rateLimit";
import { fail, requireEnv } from "./pg";

const { values } = parseArgs({
  options: {
    url: { type: "string", default: "http://localhost:3000" },
    rate: { type: "string", default: "20" }, // actions a second, all together
    seconds: { type: "string", default: "30" },
  },
});
const RATE = Number(values.rate);
const SECONDS = Number(values.seconds);
const BASE = values.url;

const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);
const TIMEOUT_MS = 10_000;

// Out of 100 actions: people look far more often than they order.
const MIX: Record<Action, number> = {
  "Search the map": 45,
  "Open a gig": 25,
  "Send a message": 15,
  "Open a chat": 10,
  "Place an order": 5,
};

const times = Object.fromEntries(
  Object.keys(MIX).map((name) => [name, [] as number[]])
) as Record<Action, number[]>;
const errors: Partial<Record<Action, string[]>> = {};

// The real times, not buckets: a test keeps few enough of them to sort.
const at = (sorted: number[], p: number) =>
  sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)];

async function main() {
  const database = new URL(requireEnv("DATABASE_URL"));
  if (!LOCAL.has(new URL(BASE).hostname) || !LOCAL.has(database.hostname))
    throw new Error("The load test only runs against this computer.");
  const secret = requireEnv("NEXTAUTH_SECRET");
  if (!(RATE > 0) || !(SECONDS > 0)) throw new Error("--rate and --seconds are numbers over 0.");

  // Enough people that nobody meets a rate limit.
  const share = (action: Action) => (MIX[action] / 100) * RATE;
  const people = Math.max(
    10,
    Math.ceil((share("Place an order") * Math.max(SECONDS, 600)) / LIMITS.order.max),
    Math.ceil((share("Send a message") * 60) / LIMITS.message.max) * 2
  );

  const tag = `loadtest-${Date.now()}`;
  const sockets: Socket[] = [];
  try {
    const make = (n: number | string) =>
      prisma.user.create({
        data: { name: `Load test ${n}`, email: `${tag}-${n}@example.test` },
      });
    const owner = await make("owner");
    const profession = await prisma.profession.upsert({
      where: { title: "Plumber" },
      update: {},
      create: { title: "Plumber" },
    });
    const gig = await prisma.gig.create({
      data: {
        title: "Load test", description: "Load test", rate: 1, range: 1,
        latitude: 33.7, longitude: 73.05,
        professionId: profession.id, userId: owner.id,
      },
    });
    const visitors = await Promise.all(
      Array.from({ length: people }, async (_, n) => {
        const user = await make(n);
        const token = await encode({
          token: { id: user.id, email: user.email, name: user.name },
          secret,
        });
        const chat = await prisma.chat.create({
          data: { senderId: user.id, receiverId: owner.id },
        });
        const cookie = `next-auth.session-token=${token}`;
        const socket = io(BASE, { extraHeaders: { cookie }, transports: ["websocket"] });
        sockets.push(socket);
        await new Promise<void>((resolve, reject) => {
          socket.once("connect", resolve);
          socket.once("connect_error", reject);
        });
        return { cookie, chat, socket };
      })
    );

    const fetchAll = async (path: string, cookie: string, init?: RequestInit) => {
      const response = await fetch(BASE + path, {
        ...init,
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { cookie, "Content-Type": "application/json" },
      });
      await response.text(); // a person waits for the last byte
      if (!response.ok) throw new Error(`status ${response.status}`);
    };

    type Visitor = (typeof visitors)[number];
    const actions: Record<Action, (v: Visitor) => Promise<unknown>> = {
      "Search the map": (v) =>
        fetchAll("/api/gigs?north=33.8&south=33.6&east=73.2&west=72.9", v.cookie),
      "Open a gig": (v) => fetchAll(`/gigs/${gig.id}`, v.cookie),
      "Open a chat": (v) => fetchAll(`/chats/${v.chat.id}`, v.cookie),
      "Place an order": (v) =>
        fetchAll(`/api/gigs/${gig.id}/orders`, v.cookie, {
          method: "POST",
          body: JSON.stringify({
            rate: "1", job_type: "FIX", requirements: "Made by the load test",
          }),
        }),
      "Send a message": async (v) => {
        const reply = await v.socket
          .timeout(TIMEOUT_MS)
          .emitWithAck("message:send", { chatId: v.chat.id, text: "Load test" });
        if (!reply.ok) throw new Error(reply.error);
      },
    };

    // Open each page once first: a server that has just started is slow.
    for (const action of Object.values(actions)) await action(visitors[0]);

    console.log(`${people} people, ${RATE} actions a second, for ${SECONDS} s…`);
    const deck = Object.entries(MIX).flatMap(([name, n]) =>
      Array<Action>(n).fill(name as Action)
    );
    const running: Promise<void>[] = [];
    const total = Math.round(RATE * SECONDS);
    const begin = performance.now();
    for (let n = 0; n < total; n++) {
      // A new action starts when it's due, even if earlier ones aren't answered
      // yet, as with real people. Waiting for them would hide the queue. And an
      // action that we start late is timed from when it was due.
      const due = begin + (n / RATE) * 1000;
      const early = due - performance.now();
      if (early > 0) await new Promise((r) => setTimeout(r, early));
      const name = deck[(n * 37) % deck.length]; // 37 shares no factor with 100
      const visitor = visitors[n % visitors.length];
      running.push(
        actions[name](visitor).then(
          () => void times[name].push(performance.now() - due),
          (error) => void (errors[name] ??= []).push(String(error.message ?? error))
        )
      );
    }
    await Promise.all(running);
    report();
  } finally {
    sockets.forEach((s) => s.disconnect());
    await cleanUp(tag);
    await prisma.$disconnect();
  }
}

function report() {
  let missed = false;
  console.log("\naction            count  errors     p50     p95     p99   target (p95, p99)");
  for (const name of Object.keys(TARGETS) as Action[]) {
    const sorted = times[name].sort((a, b) => a - b);
    const wrong = errors[name]?.length ?? 0;
    const count = sorted.length + wrong;
    const target = TARGETS[name];
    const ok =
      sorted.length > 0 &&
      at(sorted, 95) <= target.p95 &&
      at(sorted, 99) <= target.p99 &&
      sorted.length / count >= AVAILABILITY;
    missed ||= !ok;
    const ms = (p: number) =>
      (sorted.length ? `${at(sorted, p).toFixed(0)} ms` : "-").padStart(8);
    console.log(
      `${name.padEnd(16)} ${String(count).padStart(6)}  ${String(wrong).padStart(6)}${ms(50)}${ms(95)}${ms(99)}   ` +
        `${target.p95} ms, ${target.p99} ms  ${ok ? "met" : "MISSED"}`
    );
  }
  for (const [name, messages] of Object.entries(errors))
    console.log(`${name}: ${[...new Set(messages)].join("; ")}`);
  if (missed) process.exitCode = 1;
}

async function cleanUp(tag: string) {
  const mine = { email: { startsWith: `${tag}-` } };
  await prisma.message.deleteMany({ where: { sender: mine } });
  await prisma.chat.deleteMany({ where: { sender: mine } });
  await prisma.order.deleteMany({ where: { user: mine } });
  await prisma.gig.deleteMany({ where: { user: mine } });
  await prisma.user.deleteMany({ where: mine }); // notifications go with them
}

main().catch(fail);
