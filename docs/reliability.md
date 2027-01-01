# Fast, up, and safe to restore

## What "fast" and "up" mean

| Action | 95 of 100 within | 99 of 100 within |
| --- | --- | --- |
| Search the map | 300 ms | 1 s |
| Open a gig | 500 ms | 1 s |
| Place an order | 500 ms | 1 s |
| Send a message | 200 ms | 500 ms |
| Open a chat | 500 ms | 1 s |

**Up:** 99.9% of valid requests are answered without an error of ours (a 5xx). Over 30 days of steady
traffic, that leaves about 43 minutes of being completely down.

These are first choices, to be changed when we know what people need. They live in `app/lib/targets.ts`.
We look at percentiles and not at the average, because an average hides the few people who wait long.

## Seeing the numbers

Set `METRICS_TOKEN`, then:

```bash
curl -H "Authorization: Bearer $METRICS_TOKEN" https://…/api/metrics
```

It shows, for every page, API route and timed socket event (`chat:join`, `message:send`), the count, the
errors, p50, p95 and p99 of the last ten minutes. Read p99 with care when the count is under a few hundred.

- Times are counted in ranges, so a percentile reads up to 10% too high, never too low.
- They are the server's times. What a person waits also has the network in it.
- The clock starts when the process gets to a request. When it's overloaded, requests wait before that too, so
  people can wait much longer than it says. The load test measures from the outside.
- Somebody who gives up waiting is counted, with the time until then, but not as an error.
- The numbers are in memory: a restart clears them.
- `GET /api/health` answers 200 when the database can be reached, and 503 when not. Point an uptime check at it.
- Errors are written to the log, one line of JSON each, with `"level":"error"` and `where`.

## Load test

```bash
npm run build && WEB_CONCURRENCY=3 npm start        # in one terminal
npm run load-test                                   # in another
```

It plays 10,000 people from four threads. All of them open the app within a minute, keep their live connection
open, and then each does something once a minute: 167 actions a second. It prints what they waited, and fails if a
target is missed. It refuses to run against anything but this computer, and deletes what it made. Sign-ins aren't in it.

**What we changed because of it**, on 2027-01-01, on a 4-core machine that ran the app, the database and the test
together. Each row is one run, with 30 to 60 seconds of actions:

| Version | Got a live connection | Open a gig, p95 | Actions that failed | Targets |
| --- | --- | --- | --- | --- |
| The first version (834b0e1) with 100 people, each with an action every 10 s | 100 of 100 | 23 ms | 0 | met |
| The first version | 3,576 of 10,000 | of those answered: 306 ms | 65% | missed |
| 1. Tell only who is watching that you're online | 10,000 | 6,517 ms | 26% | missed |
| 2. Indexes too | 10,000 | 861 ms | 28% | missed |
| 3. Three copies of the program too | 10,000 | 47 ms | 0 | met |
| Three copies and indexes, but telling everybody | 6,192 of 10,000 | of those answered: 235 ms | 79% | missed |
| Three copies and telling only who is watching, but no indexes | 10,000 | 162 ms | 0 | met |

An action fails when there's no answer within 10 seconds. Near the limit, runs differ a lot. These show the shape, not
what the real server can do.

1. **Presence.** Everybody who came online was announced to everybody else, so 10,000 arrivals would make 50 million
   messages. Now only the people who have a chat with that person open are told. Asking every few seconds instead would
   have made thousands of requests a second that mostly bring no news.
2. **Indexes** for the messages of a chat, and for the chats, orders and gigs of a person. They didn't help while the
   program itself was the bottleneck. With three copies, opening a chat went from 246 ms to 62 ms (p95).
3. **Copies.** One process does nearly all its work on one core, and it was full while the database had little to do. The
   work is spread over building pages, with no single slow spot to fix. `WEB_CONCURRENCY` copies now share one port. A
   faster core would have helped only a little, and several computers would need a load balancer and a shared store.

## Several copies

`WEB_CONCURRENCY` says how many run (1 if it isn't set). The first process starts them, replaces one that dies, and holds
what they share: limits, response times, and who is online (`app/lib/shared.ts`). Live events go from one copy to
the others through Socket.IO's cluster adapter. Each copy has its own 10 database connections.

It's all in the memory of one computer. A second computer would need a shared place for it, such as Redis.

## Backups

```bash
npm run backup             # one file in BACKUP_DIR; the newest BACKUP_KEEP (14) stay
npm run backup:rehearse    # restore the newest into a scratch database, count every row, drop it
```

Both need `pg_dump` and `pg_restore`, of the database's version or newer. **Nothing runs them by itself yet.** On the
server, run the first every night and the second every month, for example with cron:

```
15 3 * * *  cd /srv/ustad && npm run -s backup          >> /var/log/ustad-backup.log 2>&1
45 3 1 * *  cd /srv/ustad && npm run -s backup:rehearse >> /var/log/ustad-backup.log 2>&1
```

- **Copy the files to another place.** A backup on the same disk is lost with the disk.
- They hold names, emails and messages: keep them as private as the database.
- With one backup a night, up to a day of orders and messages can be lost.
- Time of a rehearsal on 2027-01-01, on a local test database of 20,036 rows: 0.3 s. Write down the real one here.

**To restore for real:** stop the app, make a new empty database, run
`pg_restore --exit-on-error --no-owner --no-privileges --dbname=<new database> <file>`, set `DATABASE_URL` to it, and start the app.
Keep the old database until you've looked around.

## Limits for each person

| What | Limit | Counted for |
| --- | --- | --- |
| Failed sign-ins | 10 in 15 minutes | one email from one internet address |
| | 50 in 15 minutes | one email |
| | 100 in 15 minutes | one internet address |
| Sign-ups | 20 an hour | one internet address |
| Orders | 10 in 10 minutes | one person |
| Messages | 40 a minute | one person |

They are in `app/lib/rateLimit.ts`, and in memory: a restart clears them. All copies share them. Limits for an internet address are loose because mobile networks put many people
behind one. If there is more than one proxy in front of Ustad (a CDN and a platform's router, say), set
`PROXY_HOPS` to their number, or people will share a limit that isn't theirs.
