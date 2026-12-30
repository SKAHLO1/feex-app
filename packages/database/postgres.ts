import { Pool } from "pg";
import type { DB } from "./store";

export interface WorkspaceDB extends DB {
  exec(sql: string): Promise<unknown>;
  transaction<T>(fn: (tx: DB) => Promise<T>): Promise<T>;
}

export function postgresPool(connectionString: string) {
  const url = new URL(connectionString);
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !url.hostname ||
    url.search ||
    url.hash ||
    url.pathname.length <= 1 ||
    !url.username ||
    !url.password
  )
    throw Error(
      "Use a dedicated PostgreSQL database URL without query parameters",
    );
  return new Pool({
    host: url.hostname,
    port: Number(url.port || 5432),
    database: decodeURIComponent(url.pathname.slice(1)),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    ssl:
      url.hostname === "127.0.0.1"
        ? false
        : {
            rejectUnauthorized: true,
            minVersion: "TLSv1.2",
          },
    max: 5,
    connectionTimeoutMillis: 5000,
    statement_timeout: 15000,
  });
}

export function postgresWorkspace(pool: Pool): WorkspaceDB {
  return {
    query: (sql, args) => pool.query(sql, args),
    exec: (sql) => pool.query(sql),
    async transaction(fn) {
      const client = await pool.connect();
      let discard = false;
      try {
        await client.query("BEGIN");
        const result = await fn(client);
        await client.query("COMMIT");
        return result;
      } catch (error) {
        try {
          await client.query("ROLLBACK");
        } catch {
          discard = true;
        }
        throw error;
      } finally {
        client.release(discard);
      }
    },
  };
}
