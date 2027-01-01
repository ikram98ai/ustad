// What all the processes of Ustad have to agree on: limits, response times, and who
// is online. It lives in the first process, and the others ask it over the channel
// that Node opens to every process it starts. With one process, it's just here.
//
// It's all in memory. A second computer couldn't reach it: then this is the file
// that would have to talk to something like Redis instead.
import cluster, { type Worker } from "node:cluster";
import { Metrics } from "./metrics";
import { Presence } from "./presence";
import { RateLimiter } from "./rateLimit";

const limiter = new RateLimiter();
const metrics = new Metrics();
const presence = new Presence();

// The last argument is the process that asks.
const calls = {
  take: (...uses: Parameters<RateLimiter["takeAll"]>) => limiter.takeAll(...uses),
  giveBack: (...use: Parameters<RateLimiter["giveBack"]>) => limiter.giveBack(...use),
  clearLimit: (...use: Parameters<RateLimiter["clear"]>) => limiter.clear(...use),
  record: (...time: Parameters<Metrics["record"]>) => metrics.record(...time),
  summary: () => metrics.summary(),
  arrive: (userId: string, processId?: number) => presence.arrive(userId, processId),
  leave: (userId: string, processId?: number) => presence.leave(userId, processId),
  isOnline: (userId: string) => presence.isOnline(userId),
};
type Calls = typeof calls;
type Name = keyof Calls;

interface Question {
  ustad: "ask";
  id: number;
  name: Name;
  args: unknown[];
}
interface Answer {
  ustad: "answer";
  id: number;
  value: unknown;
}

const run = (name: Name, args: unknown[]) =>
  (calls[name] as (...args: unknown[]) => unknown)(...args);

// In the first process: answer the others.
export function answerWorkers() {
  cluster.on("message", (worker: Worker, message: Question) => {
    if (message?.ustad !== "ask") return;
    const { id, name } = message;
    const args =
      name === "arrive" || name === "leave" ? [message.args[0], worker.id] : message.args;
    const value = run(name, args);
    if (worker.isConnected()) worker.send({ ustad: "answer", id, value } satisfies Answer);
  });
  cluster.on("exit", (worker) => presence.forget(worker.id));
}

function askFirstProcess() {
  const waiting = new Map<number, (value: unknown) => void>();
  let lastId = 0;
  process.on("message", (message: Answer) => {
    if (message?.ustad !== "answer") return;
    waiting.get(message.id)?.(message.value);
    waiting.delete(message.id);
  });
  // No time limit: if the first process is gone, Node ends this one too.
  return (name: Name, args: unknown[]) =>
    new Promise((resolve) => {
      waiting.set(++lastId, resolve);
      process.send!({ ustad: "ask", id: lastId, name, args } satisfies Question);
    });
}

type Shared = {
  [N in Name]: (...args: Parameters<Calls[N]>) => Promise<ReturnType<Calls[N]>>;
};

declare global {
  var ustadShared: Shared | undefined;
}

function connect(): Shared {
  const ask = cluster.isWorker
    ? askFirstProcess()
    : async (name: Name, args: unknown[]) => run(name, args);
  return Object.fromEntries(
    Object.keys(calls).map((name) => [name, (...args: unknown[]) => ask(name as Name, args)])
  ) as Shared;
}

// Next bundles each route on its own, so the one instance lives on globalThis.
const shared = (globalThis.ustadShared ??= connect());

export default shared;
