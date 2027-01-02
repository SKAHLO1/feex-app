"use client";
import { useEffect, useState } from "react";
import { googleSignIn } from "./googleSignIn";

type Request = (path: string, body?: object) => Promise<any>;
type Props = {
  state: any;
  call: Request;
  run: (fn: () => Promise<any>) => Promise<void>;
  command: (
    action: string,
    data?: object,
    version?: number,
    key?: string,
  ) => Promise<any>;
  config: any;
};

const money = (cents: number) =>
  (cents / 100).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
  });
const date = (value: string) => new Date(value).toLocaleString();
const actionNames: Record<string, string> = {
  issue: "Card requested",
  freeze: "Card frozen",
  unfreeze: "Card unfrozen",
  checkout: "Quote created",
  profile: "Profile updated",
  link: "Wallet linked",
  switchWallet: "Active wallet changed",
  unlinkWallet: "Wallet removed",
  subscribe: "Renewal added",
  remove: "Renewal removed",
  key: "Read key issued",
  revoke: "Read key revoked",
  prepare: "Transfer prepared",
  proof: "Transfer verified",
  refreshCard: "Card refreshed",
};
export function unread(state: any) {
  const index = state.notifications.indexOf(state.readThrough);
  return index < 0 ? state.notifications.length : index;
}

export function Inbox({ state, command, run }: Props) {
  const count = unread(state);
  return (
    <div className="panel operations">
      <h3>{count} unread</h3>
      <button disabled={!count} onClick={() => run(() => command("markRead"))}>
        Mark all as read
      </button>
      {!state.notifications.length && <p>No activity yet.</p>}
      {state.notifications.map((item: string, i: number) => {
        const [when, what] = item.split(" UTC — ");
        return (
          <div className="op-row" key={i}>
            <div>
              <strong>{actionNames[what] || what || item}</strong>
              {what && <small>{when.slice(0, 16).replace("T", " ")} UTC</small>}
            </div>
            {i < count && <span className="status">Unread</span>}
          </div>
        );
      })}
    </div>
  );
}

function useFeed(call: Request, path: string) {
  const [data, set] = useState<any>();
  const [error, fail] = useState("");
  const [revision, update] = useState(0);
  useEffect(() => {
    let active = true;
    fail("");
    call(path)
      .then((value) => {
        if (active) set(value);
      })
      .catch(() => {
        if (active) fail("Unable to load this section. Try refreshing.");
      });
    return () => {
      active = false;
    };
  }, [path, revision, call]);
  const refresh = () => update((n) => n + 1);
  const status = error ? (
    <p role="alert">
      {error} <button onClick={refresh}>Retry</button>
    </p>
  ) : !data ? (
    <p role="status">Loading…</p>
  ) : null;
  return { data, status, refresh };
}

type Movement = {
  date: string;
  description: string;
  status: string;
  amount: number | null;
};
function statement(rows: Movement[]) {
  const cell = (value: string) => {
    const safe = /^[\s]*[=+@-]/.test(value) ? "'" + value : value;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  const csv = [
    "Date,Description,Status,USD",
    ...rows.map((row) =>
      [
        cell(row.date),
        cell(row.description),
        cell(row.status),
        row.amount == null ? "" : (row.amount / 100).toFixed(2),
      ].join(","),
    ),
  ].join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([csv], { type: "text/csv;charset=utf-8" }),
  );
  link.download = "Feex-statement.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function Overview({ state, call, command, run }: Props) {
  const { data, status, refresh } = useFeed(call, "transactions");
  const [search, find] = useState("");
  const [filter, choose] = useState("");
  const [sort, order] = useState("Newest");
  const [limit, change] = useState(10);
  const [source, switchSource] = useState("Card transactions");
  const cardView = source === "Card transactions";
  const transactions: Movement[] = data?.data ?? [];
  const history: Movement[] = cardView
    ? transactions
    : state.payments.map((p: any) => ({
        date: p.created,
        description: "Requested top-up " + p.id,
        status: p.status,
        amount: p.requested,
      }));
  const rows = history
    .filter(
      (row) =>
        (!filter || row.status === filter) &&
        (row.description + " " + row.date)
          .toLowerCase()
          .includes(search.toLowerCase()),
    )
    .sort((a, b) =>
      sort === "Amount"
        ? (b.amount ?? 0) - (a.amount ?? 0)
        : sort === "Oldest"
          ? a.date.localeCompare(b.date)
          : b.date.localeCompare(a.date),
    );
  const spend = transactions.reduce(
    (total, row) =>
      total +
      (row.status === "success" && row.amount && row.amount < 0
        ? -row.amount
        : 0),
    0,
  );
  const open = state.payments.filter((p: any) =>
    ["Open", "Investigating", "Escalated", "Awaiting approval"].includes(
      p.caseState,
    ),
  );
  const renewals = state.renewals?.dueSoon ?? [];
  const pending = state.payments.some((p: any) =>
    ["Processing", "Provider completed · confirm card credit"].includes(
      p.status,
    ),
  );
  return (
    <div className="operations">
      <div className="metric-grid">
        <div className="panel">
          <small>Card balance</small>
          <h2>{money(state.balance)}</h2>
        </div>
        <div className="panel">
          <small>Spending in card history</small>
          <h2>{data ? money(spend) : "—"}</h2>
        </div>
        <a className="panel" href="#Renewals">
          <small>Due within 7 days</small>
          <h2>
            {money(renewals.reduce((n: number, r: any) => n + r.amount, 0))}
          </h2>
        </a>
        <a className="panel" href="#Cases">
          <small>Unresolved cases</small>
          <h2>{open.length}</h2>
        </a>
      </div>
      <div className="panel">
        <h3>
          {state.card ? "Virtual card •••• " + state.card : "Virtual card"}
        </h3>
        <p>
          {state.issuing
            ? "Issuing"
            : !state.card
              ? "Create a card in Payments."
              : state.frozen
                ? "Frozen"
                : state.activationPending
                  ? "Activation pending"
                  : state.activationPending === false
                    ? "Active"
                    : "Refresh for current status"}
        </p>
        {state.card && !state.issuing && (
          <button
            onClick={() =>
              run(() => command(state.frozen ? "unfreeze" : "freeze"))
            }
          >
            {state.frozen ? "Unfreeze card" : "Freeze card"}
          </button>
        )}
        {state.mode === "VIBED_SANDBOX" && (state.card || state.issuing) && (
          <button
            onClick={() =>
              run(async () => {
                await command("refreshCard");
                refresh();
              })
            }
          >
            Refresh card
          </button>
        )}
        {pending && state.mode === "VIBED_SANDBOX" && (
          <button onClick={() => run(() => command("reconcile"))}>
            Recheck oldest pending credit
          </button>
        )}
      </div>
      <div className="panel">
        <h3>Transaction history</h3>
        <label>
          History source
          <select
            value={source}
            onChange={(e) => {
              switchSource(e.target.value);
              choose("");
              find("");
              change(10);
            }}
          >
            <option>Card transactions</option>
            <option>Feex payments</option>
          </select>
        </label>
        {!cardView && (
          <p>
            Amounts show requested top-ups. Check the payment status for credit
            confirmation.
          </p>
        )}
        {cardView && status}
        {cardView && data?.stale && (
          <p role="status">
            Showing cached transactions. {data.asOf && date(data.asOf)}
          </p>
        )}
        <div className="metric-grid">
          <label>
            Search
            <input
              type="search"
              value={search}
              onChange={(e) => find(e.target.value)}
              placeholder="Merchant or date"
            />
          </label>
          <label>
            Status
            <select value={filter} onChange={(e) => choose(e.target.value)}>
              <option value="">All</option>
              {[...new Set(history.map((row) => row.status))].map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
          <label>
            Order
            <select value={sort} onChange={(e) => order(e.target.value)}>
              {["Newest", "Oldest", "Amount"].map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
        </div>
        {cardView && <button onClick={refresh}>Refresh history</button>}
        <button disabled={!rows.length} onClick={() => statement(rows)}>
          Download CSV
        </button>
        {(data || !cardView) && !rows.length && (
          <p>No matching transactions.</p>
        )}
        {rows.slice(0, limit).map((row, i) => (
          <div className="op-row" key={i}>
            <div>
              <strong>{row.description}</strong>
              <small>
                {row.date} · {row.status}
              </small>
            </div>
            <b>{row.amount === null ? "—" : money(row.amount)}</b>
          </div>
        ))}
        {rows.length > limit && (
          <button onClick={() => change(limit + 20)}>Show more</button>
        )}
      </div>
    </div>
  );
}

export function Account({ state, call, config, command, run }: Props) {
  const identity = state.identity ?? {};
  const { data, status, refresh } = useFeed(call, "account/sessions");
  const [notice, setNotice] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [picture, setPicture] = useState<string>(state.profile?.picture ?? "");
  const google = identity.provider === "google.com";
  function confirmAction(action: string) {
    run(async () => {
      const credential = google
        ? { googleIdToken: await googleSignIn(config.google) }
        : { password };
      await call("account/confirm", { action, ...credential });
      setPassword("");
      if (action === "delete") location.replace("/workspace");
      else
        setNotice(
          "Check your email, then sign in again to refresh verification.",
        );
    });
  }
  const name =
    state.profile?.name ||
    identity.name ||
    identity.email?.split("@")[0] ||
    "Tester";
  return (
    <div className="split equal operations">
      <div className="panel">
        <div className="op-row">
          {picture ? (
            <img className="avatar" src={picture} alt="" />
          ) : (
            <span className={"avatar " + (state.profile?.avatar || "blue")}>
              {name.slice(0, 2).toUpperCase()}
            </span>
          )}
          <h3>{name}</h3>
        </div>
        <p>
          {identity.email}{" "}
          {identity.email &&
            (identity.verified ? "· Verified" : "· Unverified")}
        </p>
        <p>Linked sign-ins · {identity.linked?.join(", ") || "Test session"}</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            run(async () => {
              await command(
                "profile",
                {
                  name: form.get("name"),
                  picture: picture || undefined,
                  avatar: form.get("avatar"),
                  reminders: form.has("reminders"),
                },
                state.version,
                crypto.randomUUID(),
              );
              setNotice("Profile saved.");
            });
          }}
        >
          <label>
            Display name
            <input required maxLength={60} name="name" defaultValue={name} />
          </label>
          <label>
            Profile photo
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                run(async () => {
                  if (
                    file.size > 5000000 ||
                    !/^image\/(png|jpeg|webp)$/.test(file.type)
                  )
                    throw Error("Choose a JPEG, PNG or WebP up to 5 MB.");
                  const image = await createImageBitmap(file);
                  const canvas = document.createElement("canvas");
                  canvas.width = canvas.height = 96;
                  const size = Math.min(image.width, image.height);
                  canvas
                    .getContext("2d")!
                    .drawImage(
                      image,
                      (image.width - size) / 2,
                      (image.height - size) / 2,
                      size,
                      size,
                      0,
                      0,
                      96,
                      96,
                    );
                  image.close();
                  setPicture(canvas.toDataURL("image/jpeg", 0.75));
                });
              }}
            />
          </label>
          {picture && (
            <button type="button" onClick={() => setPicture("")}>
              Remove photo
            </button>
          )}
          <label>
            Avatar colour
            <select name="avatar" defaultValue={state.profile?.avatar}>
              {["blue", "green", "purple", "orange"].map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              name="reminders"
              defaultChecked={state.profile?.reminders !== false}
            />{" "}
            Show renewal reminders
          </label>
          <button className="cta">Save profile</button>
        </form>
        <p role="status">{notice}</p>
      </div>
      <div className="panel">
        <h3>Active sessions</h3>
        {status}
        {data?.map((row: any, i: number) => (
          <p key={i}>
            {row.current ? "This session" : "Other session"} · Expires{" "}
            {date(row.expires)}
          </p>
        ))}
        <button
          disabled={!data || data.length < 2}
          onClick={() =>
            run(async () => {
              await call("account/logout-others", {});
              refresh();
            })
          }
        >
          Sign out other sessions
        </button>
        {identity.email && (
          <details>
            <summary>Account security</summary>
            {!google && (
              <label>
                Current password
                <input
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
            )}
            {!identity.verified && (
              <button
                disabled={!password && !google}
                onClick={() => confirmAction("verify")}
              >
                Send verification email
              </button>
            )}
            <p>
              Deletion permanently removes your Firebase account, Feex
              workspace, notes and receipts. Provider records and public
              blockchain history remain. Feex retains transfer signatures for
              duplicate detection.
            </p>
            <label>
              Type DELETE to confirm
              <input
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
              />
            </label>
            <button
              disabled={confirm !== "DELETE" || (!google && !password)}
              onClick={() => confirmAction("delete")}
            >
              Delete account
            </button>
          </details>
        )}
      </div>
    </div>
  );
}

export function Logs({
  call,
  run,
  admin = false,
  readKey,
}: Pick<Props, "call" | "run"> & { admin?: boolean; readKey?: string }) {
  const [preview, setPreview] = useState("");
  const { data, status, refresh } = useFeed(
    call,
    admin ? "admin" : "developer",
  );
  return (
    <div className="panel operations">
      {readKey && (
        <>
          <button
            onClick={() =>
              run(async () => {
                setPreview("");
                const r = await fetch("/api/v1/workspace/payments", {
                  credentials: "omit",
                  headers: { Authorization: "Bearer " + readKey },
                  redirect: "error",
                  cache: "no-store",
                });
                if (!r.ok)
                  throw Error("Payment read failed. Check key expiry.");
                const rows = await r.json();
                setPreview(
                  JSON.stringify(
                    rows.slice(0, 5).map(({ id, status, requested }: any) => ({
                      id,
                      status,
                      requested,
                    })),
                    null,
                    2,
                  ),
                );
                refresh();
              })
            }
          >
            Test GET payments
          </button>
          {preview && (
            <>
              <p>200 OK · Up to five results</p>
              <pre>{preview}</pre>
            </>
          )}
        </>
      )}
      {status}
      {data && (
        <>
          <button onClick={refresh}>Refresh logs</button>
          {admin && (
            <>
              <h3>{data.users.length} workspaces</h3>
              <div className="metric-grid">
                <div className="panel">
                  <small>Payments</small>
                  <h2>
                    {data.users.reduce(
                      (n: number, u: any) => n + Number(u.payments),
                      0,
                    )}
                  </h2>
                </div>
                <div className="panel">
                  <small>Failed payment events</small>
                  <h2>
                    {
                      data.events.filter(
                        (e: any) => !e.processed_at && e.attempts >= 8,
                      ).length
                    }
                  </h2>
                </div>
              </div>
              <p>
                {data.users.reduce(
                  (n: number, u: any) => n + Number(u.sessions),
                  0,
                )}{" "}
                active sessions ·{" "}
                {data.users.filter((u: any) => u.suspended).length} suspended
                accounts
              </p>
              {data.users.map((user: any) => (
                <div key={user.id} className="op-row">
                  <div>
                    {user.name || "User"} · {user.id.slice(0, 10)}
                    <small>
                      {user.payments} payments · {user.sessions} sessions
                    </small>
                  </div>
                  {!user.self && (
                    <button
                      onClick={() =>
                        run(async () => {
                          if (
                            !confirm(
                              (user.suspended ? "Restore" : "Suspend") +
                                " access for " +
                                user.id.slice(0, 10) +
                                "?",
                            )
                          )
                            return;
                          await call("admin/access", {
                            id: user.id,
                            suspended: !user.suspended,
                          });
                          refresh();
                        })
                      }
                    >
                      {user.suspended ? "Restore access" : "Suspend access"}
                    </button>
                  )}
                </div>
              ))}
            </>
          )}
          <h3>Payment webhooks</h3>
          <small>
            {admin
              ? "Up to 50 events, with pending and failed deliveries first."
              : "Your 20 most recent payment events."}
          </small>
          {!data.events.length && <p>No payment events yet.</p>}
          {data.events.map((event: any, i: number) => (
            <div className="op-row" key={i}>
              <div>
                {event.event_type}
                <small>{date(event.received_at)}</small>
              </div>
              <span>
                {event.processed_at
                  ? "Processed"
                  : event.attempts >= 8
                    ? "Failed"
                    : "Pending"}{" "}
                · {event.attempts} attempts
              </span>
            </div>
          ))}
          {!admin && (
            <>
              <h3>Recent API reads</h3>
              {!data.reads.length && (
                <p>No key activity in the last 30 days.</p>
              )}
              {data.reads.map((read: any, i: number) => (
                <p key={i}>Payments · {date(read.accessed)}</p>
              ))}
            </>
          )}
        </>
      )}
    </div>
  );
}
