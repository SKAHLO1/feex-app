import test from "node:test";
import assert from "node:assert/strict";
import { renewalSchedule } from "../apps/api/renewals";

test("renewal reminders include today and the next seven UTC dates", () => {
  const dates = ["2027-01-07", "2026-12-29", "2027-01-06", "2026-12-30"];
  const items = dates.map((date) => ({ id: date, name: date, date, amount: 100 }));
  const schedule = renewalSchedule(items, new Date("2026-12-30T23:59:59Z"));
  assert.equal(schedule.today, "2026-12-30");
  assert.equal(schedule.through, "2027-01-06");
  assert.deepEqual(schedule.dueSoon.map((item) => item.date), ["2026-12-30", "2027-01-06"]);
  assert.deepEqual(schedule.past.map((item) => item.date), ["2026-12-29"]);
  assert.deepEqual(schedule.upcoming.map((item) => item.date), ["2026-12-30", "2027-01-06", "2027-01-07"]);
  assert.equal(schedule.upcomingTotal, 300);
  assert.deepEqual(items.map((item) => item.date), dates);

  const afterMidnight = renewalSchedule(items, new Date("2026-12-31T00:00:00Z"));
  assert.deepEqual(afterMidnight.dueSoon.map((item) => item.date), ["2027-01-06", "2027-01-07"]);
  assert.equal(afterMidnight.upcomingTotal, 200);
});
