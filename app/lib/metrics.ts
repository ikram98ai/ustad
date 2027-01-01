// Response times and errors, measured on the server.
//
// Each route keeps one histogram a minute, for the last ten minutes. We count how
// many requests fell into each range of times instead of keeping every time:
// it takes a fixed amount of memory, and counts from different minutes (or, one
// day, different machines) can be added up. Percentiles can't be averaged.

const WINDOW_MINUTES = 10;
// Every bucket ends 10% higher than the one before it, from 0.1 ms to over two
// minutes, so a percentile read from them is at most 10% too high.
const FIRST_MS = 0.1;
const GROWTH = 1.1;
const BUCKETS = 150;
// A scanner that asks for random addresses must not fill the memory.
const MAX_NAMES = 200;

export const bucketOf = (ms: number) =>
  ms <= FIRST_MS
    ? 0
    : Math.min(
        BUCKETS - 1,
        Math.ceil(Math.log(ms / FIRST_MS) / Math.log(GROWTH) - 1e-9)
      );

export const bucketEnd = (bucket: number) => FIRST_MS * GROWTH ** bucket;

// The time that `p` percent of the counted requests didn't go over.
export function percentile(counts: ArrayLike<number>, p: number) {
  let total = 0;
  for (let i = 0; i < counts.length; i++) total += counts[i];
  if (!total) return null;
  const rank = Math.max(1, Math.ceil((p / 100) * total));
  let seen = 0;
  for (let i = 0; i < counts.length; i++) {
    seen += counts[i];
    if (seen >= rank) return bucketEnd(i);
  }
  return bucketEnd(counts.length - 1);
}

interface Minute {
  minute: number;
  counts: Uint32Array;
  errors: number;
}

export interface Summary {
  count: number;
  errors: number;
  p50: number | null;
  p95: number | null;
  p99: number | null;
}

export class Metrics {
  private series = new Map<string, Minute[]>();

  constructor(private now: () => number = Date.now) {}

  record(name: string, ms: number, failed = false) {
    if (!this.series.has(name) && this.series.size >= MAX_NAMES) name = "other";
    const minutes = this.series.get(name) ?? [];
    this.series.set(name, minutes);

    const minute = Math.floor(this.now() / 60_000);
    let slot = minutes[minute % WINDOW_MINUTES];
    if (slot?.minute !== minute) {
      slot = { minute, counts: new Uint32Array(BUCKETS), errors: 0 };
      minutes[minute % WINDOW_MINUTES] = slot;
    }
    slot.counts[bucketOf(ms)]++;
    if (failed) slot.errors++;
  }

  summary(): Record<string, Summary> {
    const oldest = Math.floor(this.now() / 60_000) - WINDOW_MINUTES;
    const result: Record<string, Summary> = {};
    for (const [name, minutes] of this.series) {
      const sum = new Uint32Array(BUCKETS);
      let count = 0;
      let errors = 0;
      for (const slot of minutes) {
        if (!slot || slot.minute <= oldest) continue;
        errors += slot.errors;
        slot.counts.forEach((n, i) => {
          sum[i] += n;
          count += n;
        });
      }
      if (!count) continue;
      const read = (p: number) => {
        const ms = percentile(sum, p);
        return ms === null ? null : Math.round(ms * 10) / 10;
      };
      result[name] = { count, errors, p50: read(50), p95: read(95), p99: read(99) };
    }
    return result;
  }
}

const PAGES =
  /^\/(?:$|(?:api|auth|chats|gigs|notifications|orders|profile)(?:\/|$))/;
const FIXED = new Set(
  ("api auth callback chats complete-profile credentials csrf edit gigs google health list me new " +
    "notifications orders profile providers session signin signout signup users").split(" ")
);

// "/gigs/cmr5x…/orders?x=1" → "POST /gigs/[id]/orders". Null for the files a page
// is made of. Any part that we don't know is an id, so no id reaches the metrics.
export function routeName(method = "GET", url = "/") {
  const path = url.split("?")[0];
  if (!PAGES.test(path)) return null;
  const parts = path.split("/").filter(Boolean);
  return `${method} /${parts.map((p) => (FIXED.has(p) ? p : "[id]")).join("/")}`;
}
