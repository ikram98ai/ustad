// One thread of the load test: its share of the people. See load-test.ts.
import { Agent, request } from "node:http";
import { parentPort, workerData } from "node:worker_threads";
import { encode } from "next-auth/jwt";
import { io, type Socket } from "socket.io-client";
import type { Action } from "../app/lib/targets";

export interface Job {
  url: string;
  tag: string;
  secret: string;
  ustads: number;
  begin: number; // on the clock that all threads share
  thread: number;
  threads: number;
  people: number;
  every: number;
  seconds: number;
  arrive: number;
}

export interface Result {
  opened: number[]; // how long each person waited for the live connection
  online: number;
  heard: number;
  times: Partial<Record<Action, number[]>>;
  errors: Partial<Record<Action, string[]>>;
  late: number;
}

const TIMEOUT_MS = 10_000;
// Seconds that aren't counted: a server that has just started is slow.
const WARM_UP = 10;

// Out of 100 actions: people look far more often than they order.
const MIX: Record<Action, number> = {
  "Search the map": 45,
  "Open a gig": 25,
  "Send a message": 15,
  "Open a chat": 10,
  "Place an order": 5,
};
const deck = Object.entries(MIX).flatMap(([name, n]) => Array<Action>(n).fill(name as Action));

const job: Job = workerData;
const agent = new Agent({ keepAlive: true, maxSockets: Infinity });
const sleepUntil = (time: number) => new Promise((r) => setTimeout(r, Math.max(0, time - Date.now())));

interface Person {
  n: number;
  cookie: string;
  socket?: Socket;
}

function call(path: string, cookie: string, body?: unknown) {
  return new Promise<void>((resolve, reject) => {
    const req = request(
      job.url + path,
      {
        agent,
        method: body ? "POST" : "GET",
        headers: { cookie, "Content-Type": "application/json" },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
      (res) => {
        res.resume(); // a person waits for the last byte
        res.once("error", () => reject(new Error("cut off")));
        res.once("end", () =>
          res.statusCode! < 300 ? resolve() : reject(new Error(`status ${res.statusCode}`))
        );
      }
    );
    req.once("error", (error) =>
      reject(new Error(error.name === "AbortError" || error.name === "TimeoutError" ? "no answer in 10 s" : error.message))
    );
    req.end(body ? JSON.stringify(body) : undefined);
  });
}

const actions: Record<Action, (p: Person) => Promise<unknown>> = {
  "Search the map": (p) => {
    const south = 33.4 + Math.random() * 0.4;
    const west = 72.75 + Math.random() * 0.35;
    return call(`/api/gigs?south=${south}&north=${south + 0.2}&west=${west}&east=${west + 0.25}`, p.cookie);
  },
  "Open a gig": (p) => call(`/gigs/${gigFor()}`, p.cookie),
  "Open a chat": (p) => call(`/chats/${job.tag}-chat-${p.n}`, p.cookie),
  "Place an order": (p) =>
    call(`/api/gigs/${gigFor(p.n)}/orders`, p.cookie, {
      rate: "1", job_type: "FIX", requirements: "Made by the load test",
    }),
  "Send a message": async (p) => {
    if (!p.socket?.connected) throw new Error("no live connection");
    const reply = await p.socket
      .timeout(TIMEOUT_MS)
      .emitWithAck("message:send", { chatId: `${job.tag}-chat-${p.n}`, text: "See you tomorrow, then." })
      .catch(() => ({ ok: false, error: "no answer in 10 s" }));
    if (!reply.ok) throw new Error(reply.error);
  },
};

function gigFor(not = -1) {
  const n = Math.floor(Math.random() * job.ustads);
  return `${job.tag}-gig-${n === not ? (n + 1) % job.ustads : n}`;
}

async function main() {
  const people: Person[] = [];
  for (let n = job.thread; n < job.people; n += job.threads) {
    const id = `${job.tag}-${n}`;
    const token = await encode({
      token: { id, email: `${id}@example.test`, name: `Load test ${n}` },
      secret: job.secret,
    });
    people.push({ n, cookie: `next-auth.session-token=${token}` });
  }

  const result: Result = { opened: [], online: 0, heard: 0, times: {}, errors: {}, late: 0 };

  // Everybody opens the app, one after the other.
  const arriving = people.map(async (person) => {
    const due = job.begin + (person.n / job.people) * job.arrive * 1000;
    await sleepUntil(due);
    const socket = io(job.url, {
      extraHeaders: { cookie: person.cookie },
      transports: ["websocket"],
      forceNew: true,
      timeout: TIMEOUT_MS,
    });
    person.socket = socket;
    socket.once("connect", () => result.opened.push(Date.now() - due));
    socket.onAny(() => void result.heard++);
  });
  await Promise.all(arriving);

  // Then they use it. An action starts when it's due, even if earlier ones aren't
  // answered yet, as with real people. Waiting for them would hide the queue. And
  // one that we start late is timed from when it was due.
  const start = job.begin + job.arrive * 1000 + 5000;
  await sleepUntil(start);
  const heardWhileArriving = result.heard;
  const rate = job.people / job.every;
  const running: Promise<void>[] = [];
  for (let n = job.thread; n < rate * (WARM_UP + job.seconds); n += job.threads) {
    const due = start + (n / rate) * 1000;
    if (due > Date.now()) await sleepUntil(due);
    const counts = n >= rate * WARM_UP;
    if (counts) result.late = Math.max(result.late, Date.now() - due);
    const name = deck[(n * 37) % deck.length]; // 37 shares no factor with 100
    const person = people[Math.floor(n / job.threads) % people.length];
    running.push(
      actions[name](person).then(
        () => void (counts && (result.times[name] ??= []).push(Date.now() - due)),
        (error) => void (counts && (result.errors[name] ??= []).push(String(error.message ?? error)))
      )
    );
  }
  await Promise.all(running);
  result.heard = heardWhileArriving;
  result.online = people.filter((p) => p.socket?.connected).length;
  parentPort!.postMessage(result);
}

main();
