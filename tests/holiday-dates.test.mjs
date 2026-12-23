import test from "node:test";
import assert from "node:assert/strict";
import { holidayProgram } from "../app/holidayCalendar.ts";

// Fixed civil-date fixtures. Dates in the table are local calendar days,
// independent of the production timezone and movable-holiday calculations.
// year, Western Easter (MMDD), last May Monday, Thanksgiving, March/November DST Sundays
const years = [
  [2026, 405, 25, 26,  8, 1],
  [2027, 328, 31, 25, 14, 7],
  [2028, 416, 29, 23, 12, 5],
  [2029, 401, 28, 22, 11, 4],
  [2030, 421, 27, 28, 10, 3],
  [2031, 413, 26, 27,  9, 2],
  [2032, 328, 31, 25, 14, 7],
  [2033, 417, 30, 24, 13, 6],
  [2034, 409, 29, 23, 12, 5],
  [2035, 325, 28, 22, 11, 4],
];
const day = 86_400_000;
const hour = 3_600_000;
const empty = {pass: null, background: null};

function check(utc, expected, detail) {
  const {pass, background} = holidayProgram(utc);
  const actual = {
    pass: pass && {kind: pass.kind, cadence: pass.cadence},
    background: background && {kind: background.kind, year: background.year},
  };
  assert.deepEqual(actual, expected, detail);
}

for (const [year, easter, memorial, thanksgiving, march, november] of years) {
  test(`${year} Memphis calendar covers both sides of every midnight and every cadence change`, () => {
    // UTC here is just a convenient serial number for a calendar date.
    const date = mmdd => Date.UTC(year, Math.floor(mmdd / 100) - 1, mmdd % 100);
    const midnight = civil => civil + (civil > date(300 + march) && civil <= date(1100 + november) ? 5 : 6) * hour;
    const passes = new Map(), backgrounds = new Map();
    function season(start, last, kind, normal = 25, special = 20) {
      for (let civil = start; civil <= last; civil += day) {
        assert.ok(!passes.has(civil), "overlapping pass fixtures");
        passes.set(civil, {kind, cadence: (civil === last ? special : normal) * 1000});
      }
    }
    season(date(201), date(214), "valentine", 20);
    season(date(301), date(317), "patrick");
    season(Math.max(date(318), date(easter) - 13 * day), date(easter), "easter");
    season(date(500 + memorial) - 13 * day, date(500 + memorial), "memorial", 40, 30);
    season(date(1001), date(1031), "halloween");
    season(date(1101), date(1111), "veterans", 40, 30);
    season(date(1112), date(1100 + thanksgiving), "thanksgiving");
    season(date(1201), date(1231), "santa", 20);
    backgrounds.set(date(101), {kind: "new-year", year});
    for (let civil = date(621); civil <= date(704); civil += day)
      backgrounds.set(civil, {kind: "july", year: null});
    for (let civil = date(1226); civil <= date(1231); civil += day)
      backgrounds.set(civil, {kind: "new-year", year: year + 1});

    // Includes quiet days, leap days, the entire last minute of Dec 31,
    // and no separate Armed Forces Day or Flag Day programme.
    for (let civil = date(101); civil <= date(1231); civil += day) {
      const expected = {pass: passes.get(civil) ?? null, background: backgrounds.get(civil) ?? null};
      const iso = new Date(civil).toISOString().slice(0, 10);
      check(midnight(civil), expected, iso + " 00:00:00.000 Memphis");
      check(midnight(civil + day) - 1, expected, iso + " 23:59:59.999 Memphis");
    }
  });
}

test("Memphis spring gap and both instances of the fall hour preserve the same pass", () => {
  for (const [year, , , , march, november] of years) {
    const spring = Date.UTC(year, 2, march, 8);
    const fall = Date.UTC(year, 10, november, 7);
    for (const offset of [-hour / 2, -1, 0, hour / 2]) {
      check(spring + offset, {pass: {kind: "patrick", cadence: 25_000}, background: null});
      check(fall + offset, {pass: {kind: "veterans", cadence: 40_000}, background: null});
    }
  }
});

test("New Year keeps the same number when Santa stops at local midnight, including 2100", () => {
  for (const year of [2027, 2036, 2100]) {
    const midnight = Date.UTC(year, 0, 1, 6);
    const background = {kind: "new-year", year};
    check(midnight - 1, {pass: {kind: "santa", cadence: 20_000}, background});
    check(midnight, {pass: null, background});
    check(midnight + day - 1, {pass: null, background});
    check(midnight + day, empty);
  }
});

test("invalid clock values suppress both kinds of animation", () => {
  for (const stamp of [NaN, Infinity, -Infinity, 8.64e15 + 1, -8.64e15 - 1]) check(stamp, empty);
});
