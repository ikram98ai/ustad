import { spawn } from "node:child_process";
import { Client } from "pg";

// pg_dump and pg_restore read the connection from their environment here, so the
// password never shows up in the list of running processes.
export function pgEnv(url: string): NodeJS.ProcessEnv {
  const { hostname, port, username, password, pathname, searchParams } =
    new URL(url);
  const sslmode = searchParams.get("sslmode");
  return {
    ...process.env,
    PGHOST: hostname,
    PGPORT: port || "5432",
    PGUSER: decodeURIComponent(username),
    PGPASSWORD: decodeURIComponent(password),
    PGDATABASE: decodeURIComponent(pathname.slice(1)),
    ...(sslmode && { PGSSLMODE: sslmode }),
  };
}

export const withDatabase = (url: string, database: string) => {
  const copy = new URL(url);
  copy.pathname = `/${encodeURIComponent(database)}`;
  return copy.toString();
};

export const run = (command: string, args: string[], env: NodeJS.ProcessEnv) =>
  new Promise<void>((resolve, reject) => {
    spawn(command, args, { env, stdio: ["ignore", "inherit", "inherit"] })
      .on("error", reject)
      .on("close", (code) =>
        code === 0 ? resolve() : reject(new Error(`${command} ended with ${code}`))
      );
  });

// How many rows each table has.
export async function countRows(client: Client) {
  const { rows } = await client.query<{ name: string }>(
    `SELECT format('%I.%I', schemaname, tablename) AS name
       FROM pg_tables WHERE schemaname = 'public' ORDER BY 1`
  );
  const counts: Record<string, number> = {};
  for (const { name } of rows) {
    const result = await client.query(`SELECT count(*)::int AS n FROM ${name}`);
    counts[name] = result.rows[0].n;
  }
  return counts;
}

export function requireEnv(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name} first.`);
  return value;
}

export const fail = (error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
};
