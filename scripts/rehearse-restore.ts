/**
 * Restores a backup into a new, empty database, checks it, and drops it again.
 * The real database is never written to.
 *
 * Usage: npm run backup:rehearse [-- path/to/file.dump]   (the newest one if none)
 * REHEARSAL_DATABASE_URL: a server to do it on, if it shouldn't be the real one.
 */
import "dotenv/config";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { Client } from "pg";
import { countRows, fail, pgEnv, requireEnv, run, withDatabase } from "./pg";

async function newest(dir: string) {
  const files = (await readdir(dir).catch(() => []))
    .filter((name) => name.endsWith(".dump"))
    .sort();
  if (!files.length) throw new Error(`There's no backup in ${dir}.`);
  return path.join(dir, files[files.length - 1]);
}

async function main() {
  const server =
    process.env.REHEARSAL_DATABASE_URL || requireEnv("DATABASE_URL");
  const file = path.resolve(
    process.argv[2] ??
      (await newest(path.resolve(process.env.BACKUP_DIR || "backups")))
  );
  const { takenAt, rows: wanted } = JSON.parse(
    await readFile(`${file}.json`, "utf8")
  ) as { takenAt: string; rows: Record<string, number> };

  const database = `ustad_rehearsal_${Date.now()}`;
  const admin = new Client({ connectionString: server });
  await admin.connect();
  const start = performance.now();
  try {
    await admin.query(`CREATE DATABASE ${database}`);
    const url = withDatabase(server, database);
    await run(
      "pg_restore",
      ["--exit-on-error", "--no-owner", "--no-privileges",
        `--dbname=${database}`, file],
      pgEnv(url)
    );
    const seconds = ((performance.now() - start) / 1000).toFixed(1);

    const restored = new Client({ connectionString: url });
    await restored.connect();
    const found = await countRows(restored).finally(() => restored.end());

    const wrong = [...new Set([...Object.keys(wanted), ...Object.keys(found)])]
      .filter((table) => wanted[table] !== found[table])
      .map((t) => `${t}: ${wanted[t] ?? "no table"} rows saved, ${found[t] ?? "no table"} restored`);
    if (wrong.length) throw new Error(`The copy is different.\n${wrong.join("\n")}`);

    const total = Object.values(found).reduce((a, b) => a + b, 0);
    const mb = ((await stat(file)).size / 1e6).toFixed(1);
    const age = ((Date.now() - Date.parse(takenAt)) / 3_600_000).toFixed(1);
    console.log(
      `Restored ${path.basename(file)} (${mb} MB) in ${seconds} s: ` +
        `${Object.keys(found).length} tables, ${total} rows, all there.\n` +
        `It's ${age} hours old: that's how much would be lost if the database went now.`
    );
  } finally {
    await admin.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
    await admin.end();
  }
}

main().catch(fail);
