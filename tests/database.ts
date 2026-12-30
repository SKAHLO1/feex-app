import { postgresPool, postgresWorkspace } from "../packages/database/postgres";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
const pool = postgresPool(process.env.TEST_PG_URL!);
try {
  const db = postgresWorkspace(pool);
  const sql = readFileSync("packages/database/init.sql", "utf8");
  await db.exec(sql);
  await db.exec(sql);
  const id = randomUUID();
  await assert.rejects(
    db.transaction(async (tx) => {
      await tx.query("INSERT INTO workspace(id,state) VALUES($1,'{}')", [id]);
      throw Error("cancel");
    }),
    /cancel/,
  );
  assert.equal(
    (await db.query("SELECT id FROM workspace WHERE id=$1", [id])).rows.length,
    0,
  );
  await db.query("INSERT INTO workspace(id,state) VALUES($1,'{}')", [id]);
  const results = await Promise.all(
    [1, 2].map(() =>
      db.transaction((tx) =>
        tx.query(
          "UPDATE workspace SET version=version+1 WHERE id=$1 AND version=0 RETURNING version",
          [id],
        ),
      ),
    ),
  );
  assert.equal(results.flatMap((r) => r.rows).length, 1);
  console.log(
    "PASS PostgreSQL schema reapplication, transaction rollback and concurrent revisions",
  );
} finally {
  await pool.end();
}
