// Runs the built app against an empty test database:
//   npm run build && TEST_DATABASE_URL=postgresql://…/ustad_test npm test
import assert from "node:assert/strict";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { encode } from "next-auth/jwt";
import { Client } from "pg";
import { io, type Socket } from "socket.io-client";
import { LIMITS } from "../app/lib/rateLimit";

const url = process.env.TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.endsWith("_test"))
  throw new Error("Set TEST_DATABASE_URL to a database whose name ends in _test: it's emptied.");

const PORT = Number(process.env.TEST_PORT || 3123);
const BASE = `http://localhost:${PORT}`;
const secret = "only-for-the-tests";
const env = {
  ...process.env,
  NODE_ENV: "production" as const,
  DATABASE_URL: url,
  NEXTAUTH_URL: BASE,
  NEXTAUTH_SECRET: secret,
  METRICS_TOKEN: "metrics-token",
  GOOGLE_CLIENT_ID: "x",
  GOOGLE_CLIENT_SECRET: "x",
  PROXY_HOPS: "1",
  PORT: String(PORT),
};

const db = new Client({ connectionString: url });
let server: ChildProcess;
let log = "";
const COPIES = Number(process.env.WEB_CONCURRENCY || 1);

const tsx = path.resolve("node_modules/.bin/tsx");

before(async () => {
  execFileSync("npx", ["prisma", "migrate", "deploy"], { env, stdio: "pipe" });
  await db.connect();
  await db.query(`TRUNCATE "User", "Gig", "Order", "Chat", "Message", "Notification", "Profession" CASCADE`);
  await db.query(`INSERT INTO "Profession" (id, title) VALUES ('plumber', 'Plumber')`);
  for (const id of ["owner", "stranger", "customer"])
    await db.query(`INSERT INTO "User" (id, name, email) VALUES ($1, $1, $2)`, [id, `${id}@example.test`]);

  server = spawn(process.execPath, ["--import", "tsx", "server.ts"], { env });
  for (const stream of [server.stdout!, server.stderr!])
    stream.on("data", (data) => (log += data));
  for (let i = 0; ; i++) {
    if (await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false)) break;
    if (i > 150 || server.exitCode !== null) throw new Error(`The app didn't start:\n${log}`);
    await new Promise((r) => setTimeout(r, 200));
  }
});

after(async () => {
  server?.kill();
  await db.end();
});

const cookieOf = async (id: string) =>
  `next-auth.session-token=${await encode({
    token: { id, name: id, email: `${id}@example.test` },
    secret,
  })}`;

const call = async (as: string | null, method: string, where: string, body?: unknown, headers = {}) =>
  fetch(BASE + where, {
    method,
    redirect: "manual",
    headers: {
      "Content-Type": "application/json",
      ...(as && { cookie: await cookieOf(as) }),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const newGig = async (id: string) => {
  await db.query(
    `INSERT INTO "Gig" (id, title, description, rate, range, "professionId", "userId")
     VALUES ($1, 'Fix a tap', 'Any tap', 10, 5, 'plumber', 'owner')`,
    [id]
  );
  return `/api/gigs/${id}`;
};

const settled = () => new Promise((r) => setTimeout(r, 200)); // the last times may still be on their way
const summary = async () => (await settled(),
  (await (await call(null, "GET", "/api/metrics", undefined, { Authorization: "Bearer metrics-token" })).json())
    .lastTenMinutes);

test("only the owner changes or deletes a gig", async () => {
  const gig = await newGig("gig1");
  const title = async () =>
    (await db.query(`SELECT title FROM "Gig" WHERE id = 'gig1'`)).rows[0]?.title;

  assert.equal((await call(null, "PATCH", gig, { title: "Mine" })).status, 401);
  assert.equal((await call("stranger", "PATCH", gig, { title: "Mine" })).status, 403);
  assert.equal((await call("stranger", "DELETE", gig)).status, 403);
  assert.equal(await title(), "Fix a tap");

  const page = async (as: string) => (await call(as, "GET", "/gigs/edit/gig1")).text();
  assert.match(await page("owner"), /Fix a tap/);
  assert.doesNotMatch(await page("stranger"), /Fix a tap/);

  assert.equal((await call("owner", "PATCH", gig, { title: "Fix two taps" })).status, 200);
  assert.equal(await title(), "Fix two taps");
  assert.equal((await call("owner", "DELETE", gig)).status, 200);
  assert.equal(await title(), undefined);
});

test("one person can't flood an ustad with orders", async () => {
  const gig = await newGig("gig2");
  const order = (as: string) =>
    call(as, "POST", `${gig}/orders`, { rate: "10", job_type: "FIX", requirements: "My tap is leaking" });
  const all = await Promise.all(Array.from({ length: LIMITS.order.max + 5 }, () => order("customer")));
  assert.equal(all.filter((r) => r.status === 201).length, LIMITS.order.max);
  const refused = all.find((r) => r.status === 429)!;
  assert.ok(Number(refused.headers.get("retry-after")) > 0);
  assert.match((await refused.json()).error, /Please wait \d+ minutes/);
  const { rows } = await db.query(`SELECT count(*)::int AS n FROM "Order" WHERE "gigId" = 'gig2'`);
  assert.equal(rows[0].n, LIMITS.order.max);
  assert.equal((await order("stranger")).status, 201); // the others aren't held up
});

const signIn = async (email: string, password: string, address: string) => {
  const headers = { "X-Forwarded-For": address };
  const csrf = await fetch(`${BASE}/api/auth/csrf`, { headers });
  const { csrfToken } = await csrf.json();
  const response = await fetch(`${BASE}/api/auth/callback/credentials`, {
    method: "POST",
    redirect: "manual",
    headers: { ...headers, cookie: csrf.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") },
    body: new URLSearchParams({ email, password, csrfToken, json: "true" }),
  });
  const error = new URL((await response.json()).url).searchParams.get("error");
  return error ?? "ok";
};

test("sign-up works, and is limited for each address", async () => {
  const signUp = (n: number, address: string) =>
    call(null, "POST", "/api/users", { email: `new${n}@example.test`, password: "right-password" }, { "X-Forwarded-For": address });
  const all = await Promise.all(
    Array.from({ length: LIMITS.signUp.max + 2 }, (_, n) => signUp(n, "203.0.113.1"))
  );
  assert.equal(all.filter((r) => r.status === 201).length, LIMITS.signUp.max);
  assert.equal(all.filter((r) => r.status === 429).length, 2);
  assert.equal((await signUp(100, "203.0.113.2")).status, 201);
});

test("guessing a password stops, and doesn't lock the owner out", async () => {
  const email = "new100@example.test";
  const guesses = await Promise.all(
    Array.from({ length: LIMITS.signInHere.max + 3 }, () => signIn(email, "wrong", "203.0.113.3"))
  );
  assert.equal(guesses.filter((e) => e === "CredentialsSignin").length, LIMITS.signInHere.max);
  assert.equal(guesses.filter((e) => e === "TooManySignIns").length, 3);
  // Not even with the right password, or a guesser would learn it.
  assert.equal(await signIn(email, "right-password", "203.0.113.3"), "TooManySignIns");
  assert.equal(await signIn(email, "right-password", "203.0.113.4"), "ok");
});

test("signing in correctly is never limited", async () => {
  for (let i = 0; i < LIMITS.signInHere.max + 2; i++)
    assert.equal(await signIn("new100@example.test", "right-password", "203.0.113.5"), "ok");
});

test("messages are limited, timed, and survive a broken callback", async () => {
  await db.query(`INSERT INTO "Chat" (id, "senderId", "receiverId") VALUES ('chat1', 'customer', 'owner')`);
  const socket = io(BASE, { extraHeaders: { cookie: await cookieOf("customer") }, transports: ["websocket"] });
  try {
    const send = (text: string) =>
      socket.timeout(5000).emitWithAck("message:send", { chatId: "chat1", text });
    socket.emit("message:send", {}, "not a function");
    const all = await Promise.all(Array.from({ length: LIMITS.message.max + 2 }, (_, n) => send(`hello ${n}`)));
    assert.equal(all.filter((r) => r.ok).length, LIMITS.message.max);
    assert.match(all.find((r) => !r.ok).error, /too fast/);
  } finally {
    socket.disconnect();
  }
  const sent = (await summary())["socket message:send"];
  assert.equal(sent.count, LIMITS.message.max + 3);
  assert.ok(sent.p50 <= sent.p95 && sent.p95 <= sent.p99);
});

const connect = async (as: string) => {
  const socket = io(BASE, { extraHeaders: { cookie: await cookieOf(as) }, transports: ["websocket"], forceNew: true });
  await new Promise<void>((resolve, reject) => {
    socket.once("connect", resolve);
    socket.once("connect_error", reject);
  });
  return socket;
};
const until = async (true_: () => boolean, what: string) => {
  for (let i = 0; i < 50 && !true_(); i++) await new Promise((r) => setTimeout(r, 100));
  assert.ok(true_(), what);
};

test("only the person in the chat with you is told that you come and go", async () => {
  await db.query(`INSERT INTO "Chat" (id, "senderId", "receiverId") VALUES ('chat2', 'stranger', 'owner')`);
  const sockets: Socket[] = [];
  const open = async (as: string) => (sockets.push(await connect(as)), sockets.at(-1)!);
  try {
    const watcher = await open("customer");
    const other = await open("stranger"); // has a chat with the owner, but isn't in it
    const seen: boolean[] = [];
    let told = 0;
    watcher.on("presence:update", (p) => p.userId === "owner" && seen.push(p.online));
    other.on("presence:update", () => told++);
    const join = () => watcher.timeout(5000).emitWithAck("chat:join", "chat1");

    assert.deepEqual(await join(), { ok: true, online: false });
    const phone = await open("owner");
    await until(() => seen.length === 1, "the watcher sees the owner arrive");
    assert.deepEqual(await join(), { ok: true, online: true });
    const laptop = await open("owner"); // the same person again, maybe in another copy
    phone.disconnect();
    await new Promise((r) => setTimeout(r, 300));
    assert.deepEqual(seen, [true], "still there, on the laptop");
    laptop.disconnect();
    await until(() => seen.length === 2, "the watcher sees the owner leave");
    assert.deepEqual(seen, [true, false]);

    watcher.emit("chat:leave", "chat1");
    await open("owner");
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(seen.length, 2, "not told any more after leaving the chat");
    assert.equal(told, 0);
  } finally {
    sockets.forEach((s) => s.disconnect());
  }
});

test("a message reaches everyone in the chat, whichever copy they're in", async () => {
  await db.query(`INSERT INTO "Chat" (id, "senderId", "receiverId") VALUES ('chat3', 'owner', 'stranger')`);
  // More windows than copies, so they can't all be in the same one.
  const windows = await Promise.all(Array.from({ length: 4 }, () => connect("stranger")));
  const sender = await connect("owner");
  try {
    let got = 0;
    for (const w of windows) {
      w.on("message:new", () => got++);
      assert.ok((await w.timeout(5000).emitWithAck("chat:join", "chat3")).ok);
    }
    assert.ok((await sender.timeout(5000).emitWithAck("message:send", { chatId: "chat3", text: "hello" })).ok);
    await until(() => got === windows.length, "every window gets it");
  } finally {
    [...windows, sender].forEach((s) => s.disconnect());
  }
});

test("when a copy dies, the others go on and a new one starts", { skip: COPIES < 2 }, async () => {
  const copies = () =>
    execFileSync("ps", ["-o", "pid=", "--ppid", String(server.pid)], { encoding: "utf8" })
      .split("\n").map(Number).filter(Boolean)
      .filter((pid) => execFileSync("ps", ["-o", "args=", "-p", String(pid)], { encoding: "utf8" }).includes("server.ts"));
  const before = copies();
  assert.equal(before.length, COPIES);
  process.kill(before[0], "SIGKILL");
  await until(() => log.includes('"where":"process"'), "it's in the log");
  for (let i = 0; i < 10; i++) assert.equal((await call(null, "GET", "/api/health")).status, 200);
  await until(() => copies().length === COPIES, "a new copy starts");
});

test("metrics need the token, and show times without ids", async () => {
  assert.equal((await call(null, "GET", "/api/metrics")).status, 404);
  assert.equal((await call(null, "GET", "/api/metrics", undefined, { Authorization: "Bearer wrong" })).status, 404);
  const names = Object.keys(await summary());
  assert.ok(names.includes("POST /api/gigs/[id]/orders"));
  assert.ok(!names.some((name) => /gig1|gig2|chat1/.test(name)));
});

test("somebody who gives up waiting is counted", async () => {
  const count = async () => (await summary())["POST /api/users"].count;
  const earlier = await count();
  const body = JSON.stringify({ email: "impatient@example.test", password: "right-password" });
  await assert.rejects(
    fetch(`${BASE}/api/users`, {
      method: "POST", body, signal: AbortSignal.timeout(60), // hashing takes longer
      headers: { "Content-Type": "application/json", "X-Forwarded-For": "203.0.113.9" },
    })
  );
  for (let i = 0; i < 20 && (await count()) === earlier; i++)
    await new Promise((r) => setTimeout(r, 100));
  assert.equal(await count(), earlier + 1);
});

test("an error in a route is counted, and written to the log", async () => {
  // The database refuses a job type that does not exist, and the route lets that through.
  const response = await call("owner", "POST", "/api/gigs", {
    title: "a private word", rate: "1", range: "1", job_type: "NEVER", professionId: "plumber", description: "x",
  });
  assert.equal(response.status, 500);
  assert.equal((await summary())["POST /api/gigs"].errors, 1);
  const line = log.split("\n").find((l) => l.startsWith('{"level":"error"') && l.includes('"where":"POST /api/gigs"'));
  assert.ok(line, log);
  assert.ok(JSON.parse(line).message);
  const broken = await fetch(`${BASE}/api/gigs`, {
    method: "POST", body: `{"title": a private word}`, headers: { cookie: await cookieOf("owner") },
  });
  assert.equal(broken.status, 500);
  await until(() => log.includes("Invalid JSON"), "it's in the log");
  assert.doesNotMatch(log, /a private word/, "what people wrote isn't in the log");
});

test("a backup can be restored, and a damaged one is noticed", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "ustad-backup-"));
  const script = (name: string, ...args: string[]) =>
    execFileSync(tsx, [`scripts/${name}.ts`, ...args], {
      env: { ...env, BACKUP_DIR: dir, BACKUP_KEEP: "2" }, stdio: "pipe", encoding: "utf8",
    });
  try {
    for (let i = 0; i < 3; i++) {
      script("backup");
      await new Promise((r) => setTimeout(r, 1000)); // the names have seconds
    }
    const files = (await readdir(dir)).sort();
    assert.equal(files.length, 4, "two backups, each with its counts");
    const dump = path.join(dir, files[2]);
    assert.equal((await stat(dump)).mode & 0o077, 0, "nobody else can read it");
    assert.match(script("rehearse-restore"), /all there/);

    const counts = JSON.parse(await readFile(`${dump}.json`, "utf8"));
    counts.rows['public."Order"']++;
    await writeFile(`${dump}.json`, JSON.stringify(counts));
    assert.throws(() => script("rehearse-restore"), /The copy is different/);

    const { rows } = await db.query(`SELECT 1 FROM pg_database WHERE datname LIKE 'ustad_rehearsal_%'`);
    assert.equal(rows.length, 0, "the copies are dropped");
  } finally {
    await rm(dir, { recursive: true });
  }
});
