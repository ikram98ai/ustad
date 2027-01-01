// What "fast" and "up" mean for Ustad. docs/reliability.md says why.
// Times are in milliseconds, for 95 and 99 of every 100 requests.
export const TARGETS = {
  "Search the map": { metric: "GET /api/gigs", p95: 300, p99: 1000 },
  "Open a gig": { metric: "GET /gigs/[id]", p95: 500, p99: 1000 },
  "Place an order": { metric: "POST /api/gigs/[id]/orders", p95: 500, p99: 1000 },
  "Send a message": { metric: "socket message:send", p95: 200, p99: 500 },
  "Open a chat": { metric: "GET /chats/[id]", p95: 500, p99: 1000 },
} as const;

// The share of valid requests that must be answered without an error of ours.
export const AVAILABILITY = 0.999;

export type Action = keyof typeof TARGETS;
