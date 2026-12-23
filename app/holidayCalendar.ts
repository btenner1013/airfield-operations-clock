const memphis = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Chicago", year: "numeric", month: "numeric", day: "numeric",
});
const day = 86_400_000;

export type HolidayPass = "valentine" | "patrick" | "easter" | "memorial" | "halloween" |
  "veterans" | "thanksgiving" | "santa";
export type Program = {
  pass: { kind: HolidayPass; cadence: number } | null;
  background: { kind: "new-year"; year: number } | { kind: "july"; year: null } | null;
};

// Gregorian computus. These UTC numbers express civil dates only. No intervals
// in this calendar are counted in elapsed hours across the Memphis DST change.
export function easterDate(year: number) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const l = (32 + 2 * e + 2 * Math.floor(c / 4) - h - c % 4) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return Date.UTC(year, Math.floor(n / 31) - 1, n % 31 + 1);
}

export function holidayProgram(utcMs: number): Program {
  const result: Program = { pass: null, background: null };
  if (!Number.isFinite(utcMs) || Math.abs(utcMs) > 8.64e15) return result;
  const parts = memphis.formatToParts(utcMs);
  const part = (key: string) => Number(parts.find(p => p.type === key)?.value);
  const y = part("year"), month = part("month"), d = part("day");
  const today = Date.UTC(y, month - 1, d);
  function pass(kind: HolidayPass, holiday: boolean) {
    const tribute = kind === "memorial" || kind === "veterans";
    const cadence = tribute ? (holiday ? 30_000 : 40_000) :
      (holiday || kind === "valentine" || kind === "santa" ? 20_000 : 25_000);
    result.pass = {kind, cadence};
  }
  if (month === 12) {
    pass("santa", d === 25);
    if (d >= 26) result.background = {kind: "new-year", year: y + 1};
  } else if (month === 1 && d === 1) {
    result.background = {kind: "new-year", year: y};
  } else if (month === 2 && d <= 14) {
    pass("valentine", d === 14);
  } else if (month === 3 && d <= 17) {
    pass("patrick", d === 17);
  } else if (month === 3 || month === 4) {
    const easter = easterDate(y);
    if (today >= easter - 13 * day && today <= easter) pass("easter", today === easter);
  } else if (month === 5) {
    const last = Date.UTC(y, 4, 31);
    const monday = last - (new Date(last).getUTCDay() + 6) % 7 * day;
    if (today >= monday - 13 * day && today <= monday) pass("memorial", today === monday);
  } else if ((month === 6 && d >= 21) || (month === 7 && d <= 4)) {
    result.background = {kind: "july", year: null};
  } else if (month === 10) {
    pass("halloween", d === 31);
  } else if (month === 11) {
    const first = new Date(Date.UTC(y, 10, 1)).getUTCDay();
    const fourthThursday = 22 + (4 - first + 7) % 7;
    if (d <= 11) pass("veterans", d === 11);
    else if (d <= fourthThursday) pass("thanksgiving", d === fourthThursday);
  }
  return result;
}
