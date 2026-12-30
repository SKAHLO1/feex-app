import type { DB } from "../../packages/database/store";
import { Queue, Worker } from "bullmq";
import { createTransport } from "nodemailer";
import { canPoll } from "./activity";
export function delivery(db: DB, signal: (owner: string) => void) {
  const e = process.env,
    connection = { host: "127.0.0.1", port: Number(e.FEEX_REDIS_PORT) };
  const smtp =
    e.SMTP_HOST && e.FEEX_ALERT_TO && e.SMTP_USER && e.SMTP_PASSWORD
      ? createTransport({
          host: e.SMTP_HOST,
          port: 465,
          secure: true,
          tls: { minVersion: "TLSv1.2", rejectUnauthorized: true },
          auth: { user: e.SMTP_USER, pass: e.SMTP_PASSWORD },
        })
      : null;
  const processOne = async (id: string) => {
    const row = (
      await db.query(
        "UPDATE delivery SET attempts=attempts+1 WHERE id=$1 AND sent IS NULL AND attempts<6 AND due<=now() RETURNING owner, kind",
        [id],
      )
    ).rows[0];
    if (!row) return;
    const message =
      row.kind === "renewal"
        ? "Renewal due within 24 hours. Check your balance."
        : "Payment needs review. Open Feex to check the status.";
    if (smtp)
      await smtp.sendMail({
        from: e.SMTP_USER,
        to: e.FEEX_ALERT_TO,
        subject: "Feex test notification",
        text: message,
        messageId: "<" + id + "@feex.local>",
      });
    await db.query("UPDATE delivery SET sent=now() WHERE id=$1", [id]);
    signal(row.owner);
  };
  const queue = e.FEEX_REDIS_PORT
    ? new Queue("feex-test-alerts", { connection })
    : null;
  const worker = queue
    ? new Worker("feex-test-alerts", (j) => processOne(j.data.id), {
        connection,
      })
    : null;
  queue?.on("error", () => console.warn("Check local Redis"));
  worker?.on("error", () => console.warn("Check worker Redis"));
  let active = false;
  const run = async () => {
    if (active || !canPoll()) return;
    active = true;
    try {
      const { rows } = await db.query(
        "SELECT id FROM delivery WHERE sent IS NULL AND due<=now() AND attempts<6 ORDER BY due LIMIT 25",
        [],
      );
      for (const row of rows) {
        if (queue)
          await queue.add(
            "notify",
            { id: row.id },
            {
              jobId: row.id,
              removeOnComplete: true,
              attempts: 6,
              backoff: { type: "exponential", delay: 2000 },
            },
          );
        else await processOne(row.id);
      }
    } catch {
      console.warn("Notification pending. Check queue and mail settings.");
    } finally {
      active = false;
    }
  };
  const timer = setInterval(run, 3000);
  timer.unref();
  return async () => {
    clearInterval(timer);
    await worker?.close();
    await queue?.close();
  };
}
