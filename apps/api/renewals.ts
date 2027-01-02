export type Renewal = {
  id: string;
  name: string;
  date: string;
  amount: number;
  frequency?: "once" | "monthly" | "yearly";
};

// Always calculate from the original day so a short month cannot shift later dates.
function nextOccurrence(item: Renewal, today: string): Renewal {
  if (!item.frequency || item.frequency === "once" || item.date >= today)
    return item;
  const [, month, day] = item.date.split("-").map(Number);
  const cursor = new Date(today + "T00:00:00Z");
  cursor.setUTCDate(1);
  if (item.frequency === "yearly") cursor.setUTCMonth(month - 1);
  const occurrence = () => {
    const date = new Date(cursor);
    date.setUTCMonth(date.getUTCMonth() + 1, 0);
    date.setUTCDate(Math.min(day, date.getUTCDate()));
    return date.toISOString().slice(0, 10);
  };
  let date = occurrence();
  if (date < today) {
    cursor.setUTCMonth(cursor.getUTCMonth() + (item.frequency === "yearly" ? 12 : 1));
    date = occurrence();
  }
  return { ...item, date };
}

export function renewalSchedule(items: Renewal[], now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  const horizon = new Date(now);
  horizon.setUTCDate(horizon.getUTCDate() + 7);
  const through = horizon.toISOString().slice(0, 10);
  const ordered = items.map((item) => nextOccurrence(item, today)).sort(
    (a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name),
  );
  const upcoming = ordered.filter((item) => item.date >= today);
  return {
    today,
    through,
    dueSoon: upcoming.filter((item) => item.date <= through),
    upcoming,
    past: ordered.filter((item) => item.date < today).reverse(),
    upcomingTotal: upcoming.reduce((total, item) => total + item.amount, 0),
  };
}
