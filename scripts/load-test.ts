/**
 * Plays many people using Ustad at once, and compares what they wait with
 * app/lib/targets.ts. Ends with an error if a target is missed.
 *
 * Usage: npm run load-test [-- --people 10000 --threads 4 --every 60 --seconds 60]
 *
 * All the people have the app open, and each does something every `every` seconds.
 * They are shared out over several threads (load-test-thread.ts), because one thread
 * can't play so many without becoming slow itself, and we'd measure that instead.
 *
 * It makes its own people, gigs, orders and chats, and deletes them at the end.
 * It only runs against this computer: never point it at the real Ustad.
 */
import "dotenv/config";
import { parseArgs } from "node:util";
import { Worker } from "node:worker_threads";
import { Client } from "pg";
import { AVAILABILITY, TARGETS, type Action } from "../app/lib/targets";
import type { Job, Result } from "./load-test-thread";
import { fail, requireEnv } from "./pg";

const { values } = parseArgs({
  options: {
    url: { type: "string", default: "http://localhost:3000" },
    people: { type: "string", default: "10000" },
    threads: { type: "string", default: "4" },
    every: { type: "string", default: "60" }, // seconds between two actions of one person
    seconds: { type: "string", default: "60" },
    arrive: { type: "string", default: "60" }, // seconds in which they all open the app
  },
});
const PEOPLE = Number(values.people);
const THREADS = Number(values.threads);
const EVERY = Number(values.every);
const SECONDS = Number(values.seconds);
const ARRIVE = Number(values.arrive);

const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);
const MESSAGES_EACH = 20; // already in every chat

// The real times, not buckets: a test keeps few enough of them to sort.
const at = (sorted: number[], p: number) =>
  sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)];

// One in five people offers a gig, somewhere in a city. Everybody has written with
// one of them before.
async function seed(db: Client, tag: string) {
  const ustads = Math.max(2, Math.ceil(PEOPLE / 5));
  await db.query(
    `INSERT INTO "Profession" (id, title) VALUES ('plumber-' || $1, 'Plumber') ON CONFLICT (title) DO NOTHING`,
    [tag]
  );
  await db.query(
    `INSERT INTO "User" (id, name, email)
     SELECT $1 || '-' || n, 'Load test ' || n, $1 || '-' || n || '@example.test' FROM generate_series(0, $2::int - 1) n`,
    [tag, PEOPLE]
  );
  await db.query(
    `INSERT INTO "Gig" (id, title, description, rate, range, latitude, longitude, "professionId", "userId")
     SELECT $1 || '-gig-' || n, 'Load test ' || n, repeat('Repairs, done on the same day. ', 10), 10, 5,
            33.4 + random() * 0.6, 72.75 + random() * 0.6,
            (SELECT id FROM "Profession" WHERE title = 'Plumber'), $1 || '-' || n
     FROM generate_series(0, $2::int - 1) n`,
    [tag, ustads]
  );
  await db.query(
    `INSERT INTO "Chat" (id, "senderId", "receiverId")
     SELECT $1 || '-chat-' || n, $1 || '-' || n, $1 || '-' || ((n + 1) % $3::int) FROM generate_series(0, $2::int - 1) n`,
    [tag, PEOPLE, ustads]
  );
  // One message of each chat after the other, as they'd have come in.
  await db.query(
    `INSERT INTO "Message" (id, "senderId", "chatId", text, at)
     SELECT $1 || '-m-' || n || '-' || m, $1 || '-' || n, $1 || '-chat-' || n, 'Can you come tomorrow, please?',
            now() - interval '1 day' + m * interval '1 minute'
     FROM generate_series(1, $3::int) m, generate_series(0, $2::int - 1) n`,
    [tag, PEOPLE, MESSAGES_EACH]
  );
  await db.query("ANALYZE");
  return ustads;
}

async function main() {
  const database = new URL(requireEnv("DATABASE_URL"));
  if (!LOCAL.has(new URL(values.url!).hostname) || !LOCAL.has(database.hostname))
    throw new Error("The load test only runs against this computer.");
  const secret = requireEnv("NEXTAUTH_SECRET");
  if ([PEOPLE, THREADS, EVERY, SECONDS, ARRIVE].some((n) => !(n > 0)))
    throw new Error("All the options are numbers over 0.");

  const db = new Client({ connectionString: database.href });
  await db.connect();
  const tag = `loadtest-${Date.now()}`;
  const threads: Worker[] = [];
  try {
    const ustads = await seed(db, tag);
    console.log(
      `${PEOPLE} people in ${THREADS} threads, each with an action every ${EVERY} s: ` +
        `${Math.round(PEOPLE / EVERY)} a second, for ${SECONDS} s…`
    );
    const begin = Date.now() + 3000; // all the threads are awake by then
    const results = await Promise.all(
      Array.from({ length: THREADS }, (_, thread) => {
        const job: Job = {
          url: values.url!, tag, secret, ustads, begin, thread,
          threads: THREADS, people: PEOPLE, every: EVERY, seconds: SECONDS, arrive: ARRIVE,
        };
        const worker = new Worker(new URL("./load-test-thread.ts", import.meta.url), {
          workerData: job,
          execArgv: ["--import", "tsx"],
        });
        threads.push(worker);
        return new Promise<Result>((resolve, reject) => {
          worker.once("message", resolve);
          worker.once("error", reject);
        });
      })
    );
    report(results);
  } finally {
    await Promise.all(threads.map((t) => t.terminate()));
    await cleanUp(db, tag);
    await db.end();
  }
}

function report(results: Result[]) {
  const ms = (sorted: number[], p: number) =>
    (sorted.length ? `${at(sorted, p).toFixed(0)} ms` : "-").padStart(10);
  const join = (pick: (r: Result) => number[] | undefined) =>
    results.flatMap((r) => pick(r) ?? []).sort((a, b) => a - b);

  const opened = join((r) => r.opened);
  console.log(
    `\nlive connection: ${opened.length} of ${PEOPLE} people got one, ` +
      `p95${ms(opened, 95)}; ${results.reduce((n, r) => n + r.online, 0)} online at the end; ` +
      `${results.reduce((n, r) => n + r.heard, 0)} messages reached them while arriving`
  );
  let missed = opened.length < PEOPLE * AVAILABILITY;
  console.log("\naction            count  errors       p50       p95       p99   target (p95, p99)");
  for (const name of Object.keys(TARGETS) as Action[]) {
    const sorted = join((r) => r.times[name]);
    const wrong = results.flatMap((r) => r.errors[name] ?? []);
    const count = sorted.length + wrong.length;
    const target = TARGETS[name];
    const ok =
      sorted.length > 0 &&
      at(sorted, 95) <= target.p95 &&
      at(sorted, 99) <= target.p99 &&
      sorted.length / count >= AVAILABILITY;
    missed ||= !ok;
    console.log(
      `${name.padEnd(16)} ${String(count).padStart(6)}  ${String(wrong.length).padStart(6)}` +
        `${ms(sorted, 50)}${ms(sorted, 95)}${ms(sorted, 99)}   ` +
        `${target.p95} ms, ${target.p99} ms  ${ok ? "met" : "MISSED"}` +
        (wrong.length ? `  (${[...new Set(wrong)].join("; ")})` : "")
    );
  }
  // If our own threads were late, the times above say more about them than about Ustad.
  const late = Math.max(...results.map((r) => r.late));
  console.log(`\nour own threads started actions up to ${late.toFixed(0)} ms late`);
  if (missed) process.exitCode = 1;
}

async function cleanUp(db: Client, tag: string) {
  const mine = `LIKE '${tag}-%'`;
  await db.query(`DELETE FROM "Message" WHERE "senderId" ${mine}`);
  // Without this, each deleted chat looks through all the messages that are left.
  await db.query(`ANALYZE "Message"`);
  await db.query(`DELETE FROM "Order" WHERE "userId" ${mine}`);
  await db.query(`DELETE FROM "Notification" WHERE "userId" ${mine}`);
  await db.query(`DELETE FROM "Chat" WHERE "senderId" ${mine}`);
  await db.query(`DELETE FROM "Gig" WHERE "userId" ${mine}`);
  await db.query(`DELETE FROM "User" WHERE id ${mine}`);
  await db.query(`DELETE FROM "Profession" p WHERE id = 'plumber-${tag}' AND NOT EXISTS (SELECT FROM "Gig" g WHERE g."professionId" = p.id)`);
}

main().catch(fail);
