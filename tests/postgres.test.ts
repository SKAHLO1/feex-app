import { test } from "node:test";
import assert from "node:assert/strict";
import { postgresPool, postgresWorkspace } from "../packages/database/postgres";
import type { Pool } from "pg";

test("Postgres transactions pin one connection and discard it if rollback fails", async () => {
  const log: string[] = [];
  let broken = false;
  const client = {
    async query(sql: string) {
      log.push(sql);
      if (sql === "ROLLBACK" && broken) throw Error("lost connection");
      return { rows: [] };
    },
    release(discard: boolean) {
      log.push(discard ? "discard" : "release");
    },
  };
  const db = postgresWorkspace({
    connect: async () => client,
  } as unknown as Pool);
  await db.transaction((tx) => tx.query("SELECT 1", []));
  assert.deepEqual(log.splice(0), ["BEGIN", "SELECT 1", "COMMIT", "release"]);
  for (broken of [false, true]) {
    await assert.rejects(
      db.transaction(async (tx) => {
        await tx.query("SELECT 2", []);
        throw Error("conflict");
      }),
      /conflict/,
    );
    assert.deepEqual(log.splice(0), [
      "BEGIN",
      "SELECT 2",
      "ROLLBACK",
      broken ? "discard" : "release",
    ]);
  }
});

test("Postgres connection requires verified TLS outside loopback", async () => {
  const uri = "postgresql://user:test@example.invalid/feex";
  assert.throws(() => postgresPool(uri + "?sslmode=disable"));
  const pool = postgresPool(uri);
  assert.deepEqual(pool.options.ssl, {
    rejectUnauthorized: true,
    minVersion: "TLSv1.2",
  });
  await pool.end();
});
