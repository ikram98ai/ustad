/**
 * Writes the whole database to one file, and the number of rows in each table
 * beside it, both from the same moment.
 *
 * Usage: npm run backup
 * BACKUP_DIR (./backups) is where the files go, BACKUP_KEEP (14) how many stay.
 */
import "dotenv/config";
import { chmod, mkdir, readdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { Client } from "pg";
import { countRows, fail, pgEnv, requireEnv, run } from "./pg";

const FILE = /^ustad-\d{8}T\d{6}Z\.dump$/;

async function main() {
  const url = requireEnv("DATABASE_URL");
  const dir = path.resolve(process.env.BACKUP_DIR || "backups");
  const keep = Number(process.env.BACKUP_KEEP || 14);
  if (!Number.isInteger(keep) || keep < 1)
    throw new Error("BACKUP_KEEP has to be a whole number, 1 or more.");

  // Backups hold people's names, emails and messages: only this user reads them.
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, "");
  const file = path.join(dir, `ustad-${stamp}.dump`);
  const unfinished = `${file}.part`;
  const start = performance.now();

  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    // pg_dump and the counts look at the same snapshot, so that the restore
    // can be checked exactly while people go on using the app.
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const snapshot = (await client.query("SELECT pg_export_snapshot() AS id"))
      .rows[0].id;
    await writeFile(unfinished, "", { mode: 0o600 });
    await run(
      "pg_dump",
      ["--format=custom", "--no-owner", "--no-privileges",
        `--snapshot=${snapshot}`, `--file=${unfinished}`],
      pgEnv(url)
    );
    const rows = await countRows(client);
    await client.query("COMMIT");
    await writeFile(
      `${file}.json`,
      JSON.stringify({ takenAt: new Date().toISOString(), rows }, null, 2),
      { mode: 0o600 }
    );
    await chmod(unfinished, 0o600);
    await rename(unfinished, file); // only a finished backup gets its real name
  } catch (error) {
    await rm(unfinished, { force: true });
    await rm(`${file}.json`, { force: true });
    throw error;
  } finally {
    await client.end();
  }

  const all = (await readdir(dir)).filter((name) => FILE.test(name)).sort();
  for (const old of all.slice(0, -keep)) {
    await rm(path.join(dir, old));
    await rm(path.join(dir, `${old}.json`), { force: true });
  }
  const seconds = ((performance.now() - start) / 1000).toFixed(1);
  console.log(`Backed up to ${file} in ${seconds} s.`);
}

main().catch(fail);
