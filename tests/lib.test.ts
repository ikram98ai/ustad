import assert from "node:assert/strict";
import { test } from "node:test";
import { clientIp } from "../app/lib/clientIp";
import { bucketEnd, bucketOf, Metrics, routeName } from "../app/lib/metrics";
import { Presence } from "../app/lib/presence";
import { LIMITS, RateLimiter } from "../app/lib/rateLimit";

test("a percentile is at most one bucket too high", () => {
  const metrics = new Metrics(() => 0);
  for (let ms = 1; ms <= 1000; ms++) metrics.record("x", ms);
  const { count, p50, p95, p99 } = metrics.summary().x;
  assert.equal(count, 1000);
  for (const [found, real] of [[p50, 500], [p95, 950], [p99, 990]] as const)
    assert.ok(found! >= real && found! <= real * 1.11, `${found} for ${real}`);
});

test("every time falls in the bucket that ends at it or after it", () => {
  for (const ms of [0, 0.05, 0.1, 0.11, 1, 7.3, 250, 99_999]) {
    const bucket = bucketOf(ms);
    assert.ok(bucketEnd(bucket) >= ms * 0.999999);
    if (bucket) assert.ok(bucketEnd(bucket - 1) < ms);
  }
  assert.equal(bucketOf(1e12), bucketOf(1e13)); // the last one takes the rest
});

test("minutes are added up, and forgotten after ten", () => {
  let now = 0;
  const metrics = new Metrics(() => now);
  metrics.record("x", 10, true);
  now = 5 * 60_000;
  metrics.record("x", 10);
  assert.deepEqual([metrics.summary().x.count, metrics.summary().x.errors], [2, 1]);
  now = 10 * 60_000;
  assert.deepEqual([metrics.summary().x.count, metrics.summary().x.errors], [1, 0]);
  now = 60 * 60_000;
  assert.deepEqual(metrics.summary(), {});
});

test("made-up names don't fill the memory", () => {
  const metrics = new Metrics(() => 0);
  for (let i = 0; i < 1000; i++) metrics.record(`x${i}`, 1);
  assert.equal(Object.keys(metrics.summary()).length, 201);
});

test("ids don't reach the metrics", () => {
  assert.equal(routeName("POST", "/api/gigs/cmr5x/orders?a=b"), "POST /api/gigs/[id]/orders");
  assert.equal(routeName("GET", "/gigs/cmr5x"), "GET /gigs/[id]");
  assert.equal(routeName("GET", "/gigs/new"), "GET /gigs/new");
  assert.equal(routeName("GET", "/"), "GET /");
  assert.equal(routeName("GET", "/_next/static/a.js"), null);
  assert.equal(routeName("GET", "/wp-admin.php"), null);
});

test("a limit lets `max` through, then opens again one by one", () => {
  let now = 0;
  const limiter = new RateLimiter(() => now);
  const { max, windowMs } = LIMITS.order;
  for (let i = 0; i < max; i++) {
    now = i * 1000;
    assert.equal(limiter.take("order", "rashid"), 0);
  }
  assert.equal(limiter.take("order", "rashid"), (windowMs - now) / 1000);
  assert.equal(limiter.take("order", "salma"), 0);
  now = windowMs; // the first one is out of the window, the second isn't
  assert.equal(limiter.take("order", "rashid"), 0);
  assert.equal(limiter.take("order", "rashid"), 1);
});

test("when one of several limits is reached, none is counted", () => {
  const limiter = new RateLimiter(() => 0);
  for (let i = 0; i < LIMITS.signInHere.max; i++)
    assert.equal(limiter.takeAll(["signInHere", "a"], ["signInEmail", "b"]), 0);
  for (let i = 0; i < 100; i++) assert.ok(limiter.takeAll(["signInHere", "a"], ["signInEmail", "b"]) > 0);
  assert.equal(limiter.wait("signInEmail", "b"), 0);
});

test("a person is online until the last connection is gone, in every process", () => {
  const presence = new Presence();
  assert.equal(presence.arrive("salma", 1), true);
  assert.equal(presence.arrive("salma", 2), false);
  assert.equal(presence.arrive("salma", 2), false);
  assert.equal(presence.leave("salma", 1), false);
  assert.equal(presence.leave("salma", 2), false);
  assert.equal(presence.isOnline("salma"), true);
  assert.equal(presence.leave("salma", 2), true);
  assert.equal(presence.isOnline("salma"), false);
  assert.equal(presence.leave("salma", 2), false); // nothing left to take away
  presence.arrive("salma", 1);
  presence.forget(1); // that process died
  assert.equal(presence.isOnline("salma"), false);
});

test("a use can be taken back, and old people are forgotten", () => {
  let now = 0;
  const limiter = new RateLimiter(() => now);
  for (let i = 0; i < 100; i++) {
    limiter.count("signInEmail", "a@b.c");
    limiter.giveBack("signInEmail", "a@b.c");
  }
  assert.equal(limiter.size, 0);
  for (let i = 0; i < 500; i++) limiter.count("message", `user${i}`);
  now = 2 * LIMITS.message.windowMs;
  limiter.count("message", "somebody else");
  assert.equal(limiter.size, 1);
});

test("the address comes from our proxy, not from the browser", () => {
  const faked = "6.6.6.6, 203.0.113.9";
  assert.equal(clientIp("198.51.100.7", faked, 1), "198.51.100.7"); // no proxy
  assert.equal(clientIp("10.0.0.2", faked, 1), "203.0.113.9");
  assert.equal(clientIp("::ffff:127.0.0.1", faked, 1), "203.0.113.9");
  assert.equal(clientIp("10.0.0.2", "6.6.6.6, 203.0.113.9, 192.0.2.1", 2), "203.0.113.9");
  assert.equal(clientIp("::1", undefined, 1), "::1");
  assert.equal(clientIp("10.0.0.2", "nonsense", 1), "10.0.0.2");
  assert.equal(clientIp(undefined, faked, 1), "unknown");
});
