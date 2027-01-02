import test from "node:test";
import assert from "node:assert/strict";
import { renewalSchedule } from "../apps/api/renewals";
import { renewalCalendar } from "../apps/api/calendar";

test("month-end and leap-day renewals preserve the original anchor", () => {
  const monthly = { id: "m", name: "Storage", date: "2024-01-31", amount: 500, frequency: "monthly" } as const;
  const yearly = { ...monthly, id: "y", date: "2024-02-29", frequency: "yearly" } as const;
  const february = renewalSchedule([monthly, yearly], new Date("2025-02-28"));
  assert.deepEqual(february.dueSoon.map((item) => item.date), ["2025-02-28", "2025-02-28"]);
  assert.equal(february.upcomingTotal, 1000);
  const march = renewalSchedule([monthly, yearly], new Date("2025-03-01"));
  assert.deepEqual(march.upcoming.map((item) => item.date), ["2025-03-31", "2026-02-28"]);
  assert.equal(renewalSchedule([yearly], new Date("2028-01-01")).upcoming[0].date, "2028-02-29");
  assert.equal(renewalSchedule([monthly], new Date("2023-01-01")).upcoming[0].date, monthly.date);
  const calendar = renewalCalendar([monthly, yearly]);
  assert.match(calendar, /RRULE:FREQ=MONTHLY;BYMONTHDAY=31,-1;BYSETPOS=1/);
  assert.match(calendar, /RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=29,-1;BYSETPOS=1/);
});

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
