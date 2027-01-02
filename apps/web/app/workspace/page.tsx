"use client";
import { useEffect, useState, useRef } from "react";
import { Account, Overview, Inbox, Logs, unread } from "./Operations";
import { DevnetTransfer } from "./DevnetTransfer";
import "./workspace.css";
import { Brand } from "../Brand";
import { DeveloperGuide } from "./DeveloperGuide";
import { googleSignIn } from "./googleSignIn";
import { PaymentEvidence, type PaymentEvidenceData } from "./PaymentEvidence";
import { RenewalReminder, UpcomingRenewals } from "./UpcomingRenewals";
const activityNames: Record<string, string> = {
  issue: "Card created",
  freeze: "Card frozen",
  unfreeze: "Card unfrozen",
  checkout: "Quote requested",
  refreshCard: "Card updated",
  prepare: "Transfer prepared",
  proof: "Devnet transfer verified",
  challenge: "Wallet signature requested",
  link: "Wallet linked",
  key: "Read key created",
  revoke: "Read key revoked",
  subscribe: "Renewal added",
  remove: "Renewal removed",
};
function Activity({ items }: { items: string[] }) {
  return (
    <div className="activity">
      <h3>Activity</h3>
      {items.length === 0 && <p>Your latest updates will appear here.</p>}
      {items.slice(0, 5).map((item, i) => {
        const [time, text] = item.split(" UTC — ");
        return (
          <div className="event" key={i}>
            <p>{text ? activityNames[text] || text : time}</p>
            {text && <small>{time.slice(0,16).replace("T"," ")} UTC</small>}
          </div>
        );
      })}
    </div>
  );
}
import { ActionIcon } from "./ActionIcon";
const base = "/api/v1/workspace/";
function downloadCase(payment: any, mode: string) {
  const summary = {
    mode,
    exportedAt: new Date().toISOString(),
    paymentId: payment.id,
    created: payment.created,
    status: payment.status,
    requestedUsdCents: payment.requested,
    expectedUsdcAtomic: payment.total,
    receivedUsdcAtomic: payment.received,
    usdcDecimals: 6,
    caseState: payment.caseState,
    creditCheck: payment.creditCheck ?? null,
    returnProposal: payment.returnProposal ?? null,
    demoClosure: payment.demoClosure ?? null,
    notice: "Test environment. This summary does not confirm a refund.",
  };
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(summary, null, 2)], {
      type: "application/json",
    }),
  );
  link.download = `feex-case-${payment.id}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
const usd = (v: number) => "$" + (v / 100).toFixed(2);
const usdc = (v: number) =>
  (v / 1000000).toFixed(6).replace(/0{1,4}$/, "") + " USDC";
const cents = (v: string) => {
  const [whole, part = ""] = v.split(".");
  return Number(whole) * 100 + Number(part.padEnd(2, "0"));
};
async function call(
  path: string,
  data?: any,
  headers: Record<string, string> = {},
) {
  const r = await fetch(base + path, {
    method: data ? "POST" : "GET",
    headers: { "Content-Type": "application/json", ...headers },
    body: data ? JSON.stringify(data) : undefined,
  });
  if (
    r.ok &&
    r.status !== 204 &&
    !r.headers.get("content-type")?.includes("application/json")
  )
    throw Error("The API is starting. Try again in a minute.");
  const x = await r.json().catch(() => ({}));
  if (!r.ok)
    throw Error(
      x.message ||
        (
          {
            401: "Please sign in again.",
            403: "Access denied.",
            409: "Refresh and check payment status.",
            429: "Wait a minute before retrying.",
          } as any
        )[r.status] ||
        "Check your request and try again.",
    );
  return x;
}
const loadEvidence = (id: string): Promise<PaymentEvidenceData> =>
  call("payments/" + id + "/evidence");
export default function Workspace() {
  const [reset, resetSent] = useState(false);
  const [signup, setSignup] = useState(false);
  const [stage, setStage] = useState("");
  const [evidence, setEvidence] = useState("");
  const [config, configure] = useState<any>(),
    [state, set] = useState<any>(),
    [error, alert] = useState(""),
    [tab, select] = useState("Payments"),
    [busy, lock] = useState(false),
    [key, show] = useState(""),
    [value, amount] = useState("100");
  const current = useRef(false);
  const session = useRef("");
  async function refresh() {
    const data = await call("state");
    if (session.current && session.current !== data.sessionTag) {
      location.reload();
      return;
    }
    session.current = data.sessionTag;
    set((old: any) => (old && old.version > data.version ? old : data));
  }
  useEffect(() => {
    call("config")
      .then(configure)
      .catch((e) => alert(e.message));
    refresh().catch(() => set(null));
    const route = () =>
      select(
        ["Payments", "Renewals", "Developer", "Wallet", "Cases", "Overview", "Notifications", "Profile", "Admin"].find(
          (t) => "#" + t === location.hash,
        ) || "Payments",
      );
    route();
    window.addEventListener("hashchange", route);
    return () => window.removeEventListener("hashchange", route);
  }, []);
  useEffect(() => {
    if (!state) { show(""); return; }
    const poll = () => {
      const renewalDay = state.renewals?.today;
      const dayChanged = renewalDay && renewalDay !== new Date().toISOString().slice(0, 10);
      if (document.visibilityState === "visible" && (config?.hosted || dayChanged))
          refresh().catch((e) => {
            if (e.message === "Please sign in again.") set(null);
            else alert(e.message);
          });
    };
    const timer = setInterval(poll, 30000);
    document.addEventListener("visibilitychange", poll);
    const cleanup = () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
    };
    if (config?.hosted) return cleanup;
    const es = new EventSource(base + "events");
    es.onmessage = () => refresh().catch(() => set(null));
    return () => {
      cleanup();
      es.close();
    };
  }, [!!state, config?.hosted, state?.renewals?.today]);
  async function run(fn: () => Promise<any>) {
    if (current.current) return;
    current.current = true;
    lock(true);
    alert("");
    try {
      await fn();
    } catch (e: any) {
      alert(e.message);
    } finally {
      lock(false);
      current.current = false;
    }
  }
  async function command(
    action: string,
    data: any = {},
    version = state.version,
    privateKey?: string,
  ) {
    const body = { action, ...data },
      id = privateKey ? undefined : "operation:" + JSON.stringify([version, body]);
    const unique = privateKey || (id && sessionStorage.getItem(id)) || crypto.randomUUID();
    if (id) sessionStorage.setItem(id, unique);
    const result = await call("command", body, {
      "Idempotency-Key": unique,
      "If-Match": String(version),
    });
    if (id) sessionStorage.removeItem(id);
    await refresh();
    return result;
  }
  const action = (a: string, d?: any) => () => run(() => command(a, d));
  if (!state)
    return (
      <main className="detail work gate">
        <Brand />
        <h1>{signup ? "Create your Feex account" : "Open your workspace"}</h1>
        {config?.firebase && (
          <p>{signup ? "Use Google or your email to get started." : "Sign in to manage your sandbox card and Devnet transfers."}</p>
        )}
        {config && !config.firebase ? (
          <p>Workspace sign-in requires Firebase. <a href="/demo.html">Explore the demo</a></p>
        ) : config && state === null ? (
          <>
            {config.google && (
              <button
                type="button"
                className="google-sign-in"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    const googleIdToken = await googleSignIn(config.google);
                    await call("login", { googleIdToken });
                    await refresh();
                  })
                }
              >
                Continue with Google
              </button>
            )}
          <form
            key={signup ? "signup" : "login"}
            onSubmit={(e) => {
              e.preventDefault();
              const body = Object.fromEntries(new FormData(e.currentTarget));
              run(async () => {
                await call("login", signup ? { ...body, createAccount: true } : body);
                await refresh();
              });
            }}
          >

                <label>
                  Email
                  <input
                    required
                    type="email"
                    autoComplete="username"
                    name="email"
                  />
                </label>
                <label>
                  Password
                  <input
                    name="password"
                    autoComplete={signup ? "new-password" : "current-password"}
                    minLength={signup ? 8 : 1}
                    maxLength={256}
                    required
                    type="password"
                  />
                  {signup && <small>Use at least 8 characters.</small>}
                </label>

            <button disabled={busy} className="cta">
              {busy ? "Please wait…" : signup ? "Create account" : "Sign in"} <ActionIcon name="next" />
            </button>
            {!signup && config.firebase && <button type="button" disabled={busy} onClick={e=>{
              const input = e.currentTarget.form!.elements.namedItem("email") as HTMLInputElement;
              if (input.reportValidity()) run(async()=>{
                await call("login/reset",{email:input.value});
                resetSent(true);
              });
            }}>Forgot password?</button>}
            {reset && <p role="status">If an account exists, check your inbox for a reset link.</p>}
          </form>
          {config.firebase && (
            <p className="auth-switch">
              {signup ? "Already have an account?" : "New to Feex?"}{" "}
              <button type="button" disabled={busy} onClick={() => {
                alert("");
                setSignup(!signup);
              }}>
                {signup ? "Sign in" : "Sign up"}
              </button>
            </p>
          )}
          </>
        ) : error ? (
          <button onClick={() => location.reload()}>Retry connection</button>
        ) : (
          <p>Loading workspace…</p>
        )}
        <p role="alert">{error}</p>
      </main>
    );
  const op = state.operator,
    scopedPayments = state.payments.filter((p: any) =>
      state.approver
        ? p.returnProposal
        : (!op && tab !== "Cases") || p.caseState,
    ),
    mode = state.mode === "DEMO_FIXTURE",
    pending = state.payments.some((p: any) =>
      ["Waiting", "Processing"].includes(p.status),
    );
  const props = {state,call,config,command,run};
  const cases = op || tab === "Cases";
  const outcome = (p: any): string => p.creditCheck?.verdict ?? "No credit check";
  const visiblePayments = cases
    ? scopedPayments.filter((p: any) =>
        (!stage || stage === p.caseState) && (!evidence || evidence === outcome(p)))
    : scopedPayments;
  const stages = new Set<string>(scopedPayments.map((p: any) => p.caseState));
  const outcomes = new Set<string>(scopedPayments.map(outcome));
  if (stage) stages.add(stage);
  if (evidence) outcomes.add(evidence);
  return (
    <div className="work">
      <nav>
        <Brand />
        <div>
          {(op
            ? ["Cases"]
            : ["Overview", "Payments", "Cases", "Renewals", "Wallet", "Developer", "Notifications", "Profile", ...(state.identity?.admin ? ["Admin"] : [])]
          ).map((t) => (
            <a
              className={op || tab === t ? "active" : ""}
              aria-current={op || tab === t ? "page" : undefined}
              key={t}
              href={"#" + t}
            >
              {t}{t==="Notifications" && unread(state)>0 && <span aria-hidden="true" className="unread">{unread(state)}</span>}
            </a>
          ))}
        </div>
        <button
          onClick={() =>
            run(async () => {
              await call("logout", {});
              location.reload();
            })
          }
        >
          <ActionIcon name="exit" /> Sign out
        </button>
      </nav>
      <main className="dashboard">
        <small className="environment">
          {mode
            ? "Local simulation · No money moves"
            : "Vibed sandbox · Test cards only"}
        </small>
        <h1>
          {op ? (state.approver ? "Demo approvals" : "Recovery queue") : tab}
        </h1>
        <p role="alert">{error}</p>
        {!op && state.profile?.reminders !== false && tab !== "Renewals" && state.renewals && (
          <RenewalReminder schedule={state.renewals} />
        )}
        <fieldset disabled={busy} aria-busy={busy}>
          {!op && tab==="Overview" && <Overview {...props}/>}
          {!op && tab==="Notifications" && <Inbox {...props}/>}
          {!op && tab==="Profile" && <Account {...props}/>}
          {!op && tab==="Admin" && (state.identity?.admin ? <Logs call={call} run={run} admin/> : <p>Administrator access required.</p>)}
          {(op || tab === "Payments" || tab === "Cases") && (
            <div
              className={
                "split equal payments-grid" +
                (op || tab === "Cases" ? " cases-grid" : "")
              }
            >
              <div className="account-column">
                {!op && tab !== "Cases" && (
                  <>
                    <div className="panel card-panel">
                      <div className="plastic">
                        <strong>Feex</strong>
                        <span>Virtual card</span>
                        <b>{state.card ? "•••• " + state.card : "No card"}</b>
                      </div>
                      {state.issuing ? (
                        <>
                          <p role="status">
                            Vibed is issuing your card. Funding will be
                            available once it is ready.
                          </p>
                          <button onClick={action("refreshCard")}>
                            Check card status
                          </button>
                        </>
                      ) : state.card ? (
                        <>
                          <small>Card balance</small>
                          <div className="balance-line">
                            <h2>{usd(state.balance)}</h2>
                            <button
                              onClick={action(
                                state.frozen ? "unfreeze" : "freeze",
                              )}
                            >
                              {state.frozen ? "Unfreeze card" : "Freeze card"}
                            </button>
                          </div>
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              action("checkout", { amount: cents(value) })();
                            }}
                          >
                            <label>
                              Top-up in USD
                              <input
                                type="number"
                                min="10"
                                max="10000"
                                step=".01"
                                required
                                value={value}
                                onChange={(e) => amount(e.target.value)}
                              />
                            </label>
                            <button
                              disabled={state.frozen || pending}
                              className="cta"
                            >
                              Get quote <ActionIcon name="next" />
                            </button>
                          </form>
                        </>
                      ) : (
                        <button className="cta" onClick={action("issue")}>
                          <ActionIcon name="plus" /> Create virtual card
                        </button>
                      )}
                    </div>
                  </>
                )}
                <div className="panel">
                  <Activity items={[...state.alerts, ...state.notifications]} />
                  {mode && (
                    <a className="action-link" href={base + "ledger"}>
                      <ActionIcon name="download" /> Download demo journal
                    </a>
                  )}
                </div>
              </div>
              <div className="passport-list">
                <h3>
                  {op || tab === "Cases"
                    ? "Recovery cases"
                    : "Payment Passports"}
                </h3>
                {cases && (scopedPayments.length > 0 || stage || evidence) && (
                  <div className="case-filters panel">
                    <label>
                      Case status
                      <select value={stage} onChange={(event) => setStage(event.target.value)}>
                        <option value="">All statuses</option>
                        {[...stages].sort().map((name) => <option key={name}>{name}</option>)}
                      </select>
                    </label>
                    <label>
                      Evidence outcome
                      <select value={evidence} onChange={(event) => setEvidence(event.target.value)}>
                        <option value="">All outcomes</option>
                        {[...outcomes].sort().map((name) => (
                          <option value={name} key={name}>{name.replaceAll("_", " ").toLowerCase()}</option>
                        ))}
                      </select>
                    </label>
                    <small role="status">{visiblePayments.length} of {scopedPayments.length} cases</small>
                    <button type="button" disabled={!stage && !evidence} onClick={() => {
                      setStage("");
                      setEvidence("");
                    }}>Clear filters</button>
                  </div>
                )}
                {!visiblePayments.length && (
                  <p>
                    {cases && (stage || evidence)
                      ? "No cases match these filters."
                      : cases
                      ? "No cases yet."
                      : "No payments yet."}
                  </p>
                )}
                {visiblePayments.map((p: any) => (
                  <article className="panel" key={p.id}>
                    <small>
                      {p.created.slice(0, 10)} · {p.id.slice(0, 8)}
                    </small>
                    <div className="passport-header">
                      <h2>{usd(p.requested)}</h2>
                      <p
                        className={
                          "status " +
                          (p.status.endsWith("funded")
                            ? "success"
                            : p.caseState
                              ? "attention"
                              : "")
                        }
                      >
                        {p.status}
                      </p>
                    </div>
                    <dl>
                      <div>
                        <dt>Required</dt>
                        <dd>{usdc(p.total)}</dd>
                      </div>
                      <div>
                        <dt>Received</dt>
                        <dd>{usdc(p.received)}</dd>
                      </div>
                      {p.received > 0 && p.received < p.total && (
                        <div>
                          <dt>Short by</dt>
                          <dd>{usdc(p.total - p.received)}</dd>
                        </div>
                      )}
                    </dl>
                    {!op && p.status === "Waiting" && !state.frozen && (
                      <>
                        <button
                          className="cta"
                          onClick={action("pay", { id: p.id })}
                        >
                          Simulate payment
                        </button>
                        {mode && (
                          <button onClick={action("short", { id: p.id })}>
                            Simulate short payment
                          </button>
                        )}
                      </>
                    )}
                    {!op &&
                      !mode &&
                      [
                        "Waiting",
                        "Processing",
                        "Provider completed · confirm card credit",
                      ].includes(p.status) && (
                        <button onClick={action("refresh", { id: p.id })}>
                          <ActionIcon name="refresh" /> Refresh provider status
                        </button>
                      )}
                    {p.caseState && (
                      <div
                        role="region"
                        className="recovery"
                        aria-label="Recovery"
                        aria-live="polite"
                      >
                        <b>Recovery · {p.caseState}</b>
                        {p.caseState === "Credit verified" ? (
                          <p>The card credit now matches this payment.</p>
                        ) : (
                          <>
                            {p.creditCheck?.verdict === "PENDING" && (
                              <p>
                                Vibed reports completion, but the card history
                                and ledger do not yet link this credit to your
                                payment. Refreshing only checks the records.
                              </p>
                            )}
                            <p>
                              Do not resend funds. No refund has been issued.
                            </p>
                          </>
                        )}
                        {p.assignee && <p>Reviewer · {p.assignee}</p>}
                        {p.resolution && <p>Resolution · {p.resolution}</p>}
                        {op && !state.approver && p.caseState==="Investigating" && (!p.assignee || state.reviewerId===p.assignee) && <>
                          <button onClick={action("escalate",{id:p.id})}>Escalate case</button>
                          {["Short payment","Failed"].includes(p.status) && <form onSubmit={e=>{
                            e.preventDefault();
                            const note=new FormData(e.currentTarget).get("resolution");
                            run(()=>command("resolve",{id:p.id,note},state.version,crypto.randomUUID()));
                          }}>
                            <label>Customer-visible resolution<textarea name="resolution" required maxLength={800}/></label>
                            <small>Closing a case records an outcome only. No funds move.</small>
                            <button>Resolve case</button>
                          </form>}
                        </>}
                        {op && !state.approver && ["Open","Escalated"].includes(p.caseState) && (
                          <button
                            className="cta"
                            onClick={action("review", { id: p.id })}
                          >
                            Start review
                          </button>
                        )}
                        {op &&
                          !state.approver &&
                          mode &&
                          p.caseState === "Investigating" &&
                          p.status === "Short payment" && (
                            <button
                              className="cta"
                              onClick={action("proposeReturn", { id: p.id })}
                            >
                              Propose return of {usdc(p.received)}
                            </button>
                          )}
                        {p.returnProposal && !p.demoClosure && (
                          <p>
                            Proposed return of{" "}
                            {usdc(p.returnProposal.amountAtomic)}. A separate
                            approver can close this demo case.
                          </p>
                        )}
                        {mode &&
                          state.approver &&
                          p.caseState === "Awaiting approval" && (
                            <button
                              className="cta"
                              onClick={action("closeDemo", { id: p.id })}
                            >
                              Approve simulated return
                            </button>
                          )}
                        {p.demoClosure && (
                          <p>
                            Simulated return of{" "}
                            {usdc(p.demoClosure.amountAtomic)} recorded in the
                            demo journal.
                          </p>
                        )}
                        <button onClick={() => downloadCase(p, state.mode)}>
                          <ActionIcon name="download" /> Download case summary
                        </button>
                      </div>
                    )}
                    <PaymentEvidence
                      id={p.id}
                      version={state.version}
                      busy={busy}
                      load={loadEvidence}
                      saveNote={async (note, key) => {
                        let saved = false;
                        await run(async () => {
                          await command("reviewNote", { id: p.id, note }, state.version, key);
                          saved = true;
                        });
                        return saved;
                      }}
                    />
                  </article>
                ))}
              </div>
            </div>
          )}
          {!op && tab === "Renewals" && (
            <div className="split equal renewals">
              {state.renewals && (
                <UpcomingRenewals
                  schedule={state.renewals}
                  balance={state.balance}
                  calendar={base + "renewals.ics"}
                  remove={(id) => action("remove", { id })()}
                />
              )}
              <div className="panel">
                <h3>New renewal</h3>
                <p>
                  Add a date to your forecast. This won’t schedule a charge.
                </p>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    action("subscribe", {
                      name: f.get("name"),
                      amount: cents(String(f.get("amount"))),
                      date: f.get("date"),
                      frequency: f.get("frequency"),
                    })();
                  }}
                >
                  <label>
                    Service
                    <input name="name" required maxLength={60} />
                  </label>
                  <label>
                    Cost in USD
                    <input
                      name="amount"
                      type="number"
                      step=".01"
                      min=".01"
                      required
                    />
                  </label>
                  <label>
                    Renewal date
                    <input name="date" type="date" required />
                  </label>
                  <label>
                    Repeat
                    <select name="frequency" defaultValue="once">
                      <option value="once">One time</option>
                      <option value="monthly">Monthly</option>
                      <option value="yearly">Yearly</option>
                    </select>
                  </label>
                  <small>Shorter months use their last day. Removing a repeat stops the whole schedule.</small>
                  <button className="cta">
                    <ActionIcon name="plus" /> Add renewal
                  </button>
                </form>
              </div>
            </div>
          )}
          {!op && tab === "Developer" && (
            <div className="split equal developer">
              <div className="panel">
                <h3>Payment API key</h3>
                <p className={"status " + (state.keyExpires ? "success" : "")}>
                  {state.keyExpires
                    ? "Expires " + new Date(state.keyExpires).toLocaleString()
                    : "No active key"}
                </p>
                <p>
                  Read-only payments access for one hour. Creating a key
                  replaces the previous one.
                </p>
                <button
                  className="cta"
                  onClick={() =>
                    run(async () => show((await command("key")).key))
                  }
                >
                  <ActionIcon name="plus" /> Create key
                </button>
                <button
                  onClick={() =>
                    run(async () => {
                      await command("revoke");
                      show("");
                    })
                  }
                >
                  Revoke key
                </button>
                <output>{key}</output>
                {key && <p>Save this key privately. It is only shown once.</p>}
              </div>
              <DeveloperGuide />
              <Logs key={key} call={call} run={run} readKey={key}/>
            </div>
          )}
          {!op && tab === "Wallet" && (
            <DevnetTransfer state={state} command={command} run={run} />
          )}
        </fieldset>
      </main>
    </div>
  );
}
