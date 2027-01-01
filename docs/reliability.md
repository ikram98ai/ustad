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
npm run build && npm start        # in one terminal
npm run load-test -- --rate 20 --seconds 30
```

It plays many people at once, prints what they waited, and fails if a target is missed. It refuses to run
against anything but this computer, and deletes what it made.

On 2027-01-01, on a 4-core machine that ran the app, the database and the test together, with 20,000 gigs.
Each row is one run, one after the other, of 20, 15 and 15 seconds:

| Actions a second | Search the map, p95 | Open a gig, p95 | Targets |
| --- | --- | --- | --- |
| 20 | 23 ms | 26 ms | met |
| 100 | 29 ms | 75 ms | met |
| 150 | 3,101 ms | 3,026 ms | missed |

Near the limit, runs differ a lot. These show the shape, not what the real server can do.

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

They are in `app/lib/rateLimit.ts`, and in this process's memory: a restart clears them, and a second server
would need a shared place for them. Limits for an internet address are loose because mobile networks put many people
behind one. If there is more than one proxy in front of Ustad (a CDN and a platform's router, say), set
`PROXY_HOPS` to their number, or people will share a limit that isn't theirs.
