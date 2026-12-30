import { test } from "node:test";
import assert from "node:assert/strict";
import { renewalCalendar } from "../apps/api/calendar";
test("renewals are single all-day events with escaped fields and UTF-8 folding", () => {
  const calendar = renewalCalendar([
    {
      id: "abc",
      name: "A, B; C\r\nEND:VEVENT\r\n" + "🎥".repeat(21),
      date: "2027-05-03",
      amount: 1612,
    },
  ]);
  const lines = calendar.split("\r\n");
  assert.equal(lines.filter((s) => s === "END:VEVENT").length, 1);
  assert.ok(lines.every((s) => Buffer.byteLength(s) <= 75));
  assert.ok(lines.includes("DTSTART;VALUE=DATE:20270503"));
  assert.ok(
    calendar
      .replaceAll("\r\n ", "")
      .includes(
        "A\\, B\\; C\\nEND:VEVENT\\n" + "🎥".repeat(21) + " renewal ($16.12)",
      ),
  );
  assert.doesNotMatch(calendar, /RRULE/);
});
