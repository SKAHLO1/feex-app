type Renewal = { id: string; name: string; date: string; amount: number };
function escapeText(value: string) {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/[\r\n]+/g, "\\n")
    .replace(/[,;]/g, "\\$&");
}
// iCalendar folds lines at 75 octets, keeping UTF-8 characters intact.
function fold(value: string) {
  let line = "",
    bytes = 0;
  for (const char of value) {
    const size = Buffer.byteLength(char);
    if (bytes + size > 75) {
      line += "\r\n ";
      bytes = 1;
    }
    line += char;
    bytes += size;
  }
  return line;
}
export function renewalCalendar(items: Renewal[]) {
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d+Z$/, "Z");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Feex//Renewals//EN",
    ...items.flatMap((item) => [
      "BEGIN:VEVENT",
      "UID:" + item.id + "@feex.local",
      "DTSTAMP:" + stamp,
      "DTSTART;VALUE=DATE:" + item.date.replaceAll("-", ""),
      "SUMMARY:" +
        escapeText(item.name) +
        " renewal ($" +
        (item.amount / 100).toFixed(2) +
        ")",
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
    "",
  ]
    .map(fold)
    .join("\r\n");
}
