// How often one person may do something. The counts are in this process's memory,
// which is right while Ustad is one process (see the README): a restart forgets
// them, and a second process would need them in a shared place.

const MINUTE = 60_000;

interface Limit {
  max: number;
  windowMs: number;
}

export const LIMITS = {
  // Only failed sign-ins count. The first is for one person's guesses, the other
  // two for guesses spread over many addresses or many accounts.
  signInHere: { max: 10, windowMs: 15 * MINUTE },
  signInEmail: { max: 50, windowMs: 15 * MINUTE },
  signInAddress: { max: 100, windowMs: 15 * MINUTE },
  // Per internet address. Mobile networks put many people behind one address,
  // so this has to be loose.
  signUp: { max: 20, windowMs: 60 * MINUTE },
  order: { max: 10, windowMs: 10 * MINUTE },
  message: { max: 40, windowMs: MINUTE },
} satisfies Record<string, Limit>;

export type LimitName = keyof typeof LIMITS;

export class RateLimiter {
  // For each key, when it was used within its window: never more than `max` times.
  private used = new Map<string, { times: number[]; windowMs: number }>();
  private nextSweep = 0;

  constructor(private now: () => number = Date.now) {}

  // Seconds to wait, or 0 if there's room. Doesn't count as a use.
  wait(name: LimitName, who: string) {
    const { max, windowMs } = LIMITS[name];
    const now = this.now();
    const times = this.recent(name, who);
    return times.length < max
      ? 0
      : Math.max(1, Math.ceil((times[times.length - max] + windowMs - now) / 1000));
  }

  count(name: LimitName, who: string) {
    this.sweep();
    const times = this.recent(name, who);
    times.push(this.now());
    if (times.length > LIMITS[name].max) times.shift();
    this.used.set(`${name}:${who}`, { times, windowMs: LIMITS[name].windowMs });
  }

  // Both at once: seconds to wait, or 0 and it's counted.
  take(name: LimitName, who: string) {
    const seconds = this.wait(name, who);
    if (!seconds) this.count(name, who);
    return seconds;
  }

  // Takes back the latest use.
  giveBack(name: LimitName, who: string) {
    const entry = this.used.get(`${name}:${who}`);
    entry?.times.pop();
    if (!entry?.times.length) this.clear(name, who);
  }

  clear(name: LimitName, who: string) {
    this.used.delete(`${name}:${who}`);
  }

  get size() {
    return this.used.size;
  }

  private recent(name: LimitName, who: string) {
    const since = this.now() - LIMITS[name].windowMs;
    return (this.used.get(`${name}:${who}`)?.times ?? []).filter((t) => t > since);
  }

  private sweep() {
    const now = this.now();
    if (now < this.nextSweep) return;
    this.nextSweep = now + MINUTE;
    for (const [key, { times, windowMs }] of this.used)
      if (times[times.length - 1] <= now - windowMs) this.used.delete(key);
  }
}

declare global {
  var rateLimiter: RateLimiter | undefined;
}

// Next bundles each route on its own, so the one instance lives on globalThis.
const limiter = (globalThis.rateLimiter ??= new RateLimiter());

export default limiter;

export const tooMany = (seconds: number) =>
  Response.json(
    { error: `Too many tries. ${waitText(seconds)}` },
    { status: 429, headers: { "Retry-After": String(seconds) } }
  );

export const waitText = (seconds: number) =>
  seconds < 60
    ? `Please wait ${seconds} second${seconds === 1 ? "" : "s"}.`
    : `Please wait ${Math.ceil(seconds / 60)} minute${seconds <= 60 ? "" : "s"}.`;
