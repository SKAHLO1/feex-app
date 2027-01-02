type Renewal = {
  id: string; name: string; date: string; amount: number;
  frequency?: "once" | "monthly" | "yearly";
};

export type RenewalSchedule = {
  today: string;
  through: string;
  dueSoon: Renewal[];
  upcoming: Renewal[];
  past: Renewal[];
  upcomingTotal: number;
};

const money = (cents: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(cents / 100);

export function RenewalReminder({ schedule }: { schedule: RenewalSchedule }) {
  const { dueSoon, today } = schedule;
  if (!dueSoon.length) return null;
  const next = dueSoon[0];
  const remaining = dueSoon.length - 1;
  return (
    <aside className="panel renewal-reminder" aria-label="Renewal reminders">
      <div>
        <strong>Renewals due soon</strong>
        <p>
          {next.name} · {money(next.amount)} ·{" "}
          {next.date === today ? "Due today" : next.date}
          {remaining > 0 && ` · ${remaining} more in the next 7 days`}
        </p>
      </div>
      <a className="action-link" href="#Renewals">View renewals</a>
    </aside>
  );
}

export function UpcomingRenewals({
  schedule,
  balance,
  remove,
  calendar,
}: {
  schedule: RenewalSchedule;
  balance: number;
  remove: (id: string) => void;
  calendar: string;
}) {
  const { upcoming, past, today, through, upcomingTotal } = schedule;
  const forecast = balance - upcomingTotal;
  const row = (item: Renewal) => (
    <div className="row renewal-row" key={item.id}>
      <div>
        <strong>{item.name}</strong>
        <small><time dateTime={item.date}>{item.date}</time></small>
        {item.frequency && item.frequency !== "once" && (
          <small>{item.frequency === "monthly" ? "Monthly" : "Yearly"}</small>
        )}
        {item.date >= today && item.date <= through && (
          <span className="status attention">
            {item.date === today ? "Due today" : "Due within 7 days"}
          </span>
        )}
      </div>
      <b>{money(item.amount)}</b>
      <button aria-label={`Remove ${item.name} renewal`} onClick={() => remove(item.id)}>
        Remove
      </button>
    </div>
  );
  return (
    <div className="panel" role="region" aria-labelledby="upcoming-renewals">
      <h3 id="upcoming-renewals">Upcoming renewals</h3>
      <p>The forecast counts each service’s next renewal once. Dates follow UTC.</p>
      <dl className="renewal-forecast">
        <div><dt>Upcoming total</dt><dd>{money(upcomingTotal)}</dd></div>
        <div><dt>Balance after upcoming renewals</dt><dd>{money(forecast)}</dd></div>
      </dl>
      {forecast < 0 && <p role="status">Projected shortfall of {money(-forecast)}.</p>}
      {upcoming.length ? upcoming.map(row) : <p>No upcoming renewals.</p>}
      {past.length > 0 && (
        <details className="past-renewals">
          <summary>Past renewals ({past.length})</summary>
          {past.map(row)}
        </details>
      )}
      {(upcoming.length > 0 || past.length > 0) && (
        <a className="action-link" href={calendar}>Export calendar</a>
      )}
    </div>
  );
}
