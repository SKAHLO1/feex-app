export type Renewal = { id: string; name: string; date: string; amount: number };

export function renewalSchedule(items: Renewal[], now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  const horizon = new Date(now);
  horizon.setUTCDate(horizon.getUTCDate() + 7);
  const through = horizon.toISOString().slice(0, 10);
  const ordered = [...items].sort(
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
