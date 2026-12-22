import test from "node:test";
import assert from "node:assert/strict";
import {
  parseAtisWind,
  parseMetarWind,
  parseSpokenAtisWind,
  parseStandardWind,
  resolveCurrentWind,
  resolveCurrentWindDisplay,
} from "../app/currentWind.ts";
import { buildWindCompassModel } from "../app/windCompass.ts";

const now = Date.parse("2026-08-05T20:00:00.000Z");
const atisTime = "2026-08-05T19:54:00.000Z";
const metarTime = "2026-08-05T19:50:00.000Z";

const candidate = (text, observedAt, fetchStatus = "OK", ageMinutes = undefined) => ({
  text,
  observedAt,
  fetchStatus,
  ...(ageMinutes === undefined ? {} : { ageMinutes }),
});

test("standard METAR winds normalize VRB, CALM, directional, gust, and variable-sector observations", () => {
  const variable = parseMetarWind("METAR KMEM 051954Z VRB03KT 10SM CLR", metarTime);
  assert.deepEqual(variable, {
    directionType: "variable", directionDegrees: null, speedKt: 3, gustKt: null,
    variableFromDegrees: null, variableToDegrees: null, source: "METAR", observedAt: metarTime, raw: "VRB03KT",
  });

  const calm = parseMetarWind("METAR KMEM 051954Z 00000KT 10SM CLR", metarTime);
  assert.equal(calm?.directionType, "calm");
  assert.equal(calm?.directionDegrees, null);
  assert.equal(calm?.speedKt, 0);
  assert.equal(calm?.raw, "00000KT");

  const directional = parseMetarWind("METAR KMEM 051954Z 21008KT 180V240 10SM CLR", metarTime);
  assert.deepEqual(directional, {
    directionType: "directional", directionDegrees: 210, speedKt: 8, gustKt: null,
    variableFromDegrees: 180, variableToDegrees: 240, source: "METAR", observedAt: metarTime,
    raw: "21008KT 180V240",
  });

  const gust = parseStandardWind("21008G18KT", "MODEL", "2026-08-05T19:55:00Z");
  assert.equal(gust?.directionDegrees, 210);
  assert.equal(gust?.speedKt, 8);
  assert.equal(gust?.gustKt, 18);
  assert.equal(gust?.source, "MODEL");
});

test("spoken and standard ATIS winds parse without borrowing METAR fields", () => {
  const spoken = parseSpokenAtisWind("MEM ATIS INFO S. WIND 210 AT 8 GUSTING TO 18, VARIABLE BETWEEN 180 AND 240.", atisTime);
  assert.deepEqual(spoken, {
    directionType: "directional", directionDegrees: 210, speedKt: 8, gustKt: 18,
    variableFromDegrees: 180, variableToDegrees: 240, source: "ATIS", observedAt: atisTime,
    raw: "21008G18KT 180V240",
  });
  assert.equal(parseAtisWind("MEM ATIS INFO S 1954Z. WIND VRB AT 3.", atisTime)?.raw, "VRB03KT");
  assert.equal(parseAtisWind("MEM ATIS INFO S 1954Z. WIND CALM.", atisTime)?.raw, "00000KT");
  assert.equal(parseAtisWind("MEM ATIS INFO S 1954Z. 31006KT 10SM.", atisTime)?.raw, "31006KT");
});

test("the complete surface observation excludes remarks, forecast and advisory winds", () => {
  for (const text of ["RMK WIND 310 AT 20", "REMARKS 31020KT", "TEMPO 31020KT", "BECMG 31020KT",
    "NOSIG 31020KT", "WS020/31020KT", "LLWS WIND 310 AT 20", "WIND SHEAR 31020KT",
    "RWY 18R WIND 310 AT 20", "RUNWAY 27 WIND 31020KT"]) {
    assert.equal(parseAtisWind("MEM ATIS INFO M 1454Z. 10SM. " + text, atisTime), null, text);
    assert.equal(parseMetarWind("METAR KMEM 051950Z 10SM CLR " + text, metarTime), null, text);
  }
  assert.equal(parseAtisWind("MEM ATIS INFO M 1454Z. 180/04KT 10SM.", atisTime)?.raw, "18004KT");
  assert.equal(parseMetarWind("180/04KT 10SM TEMPO 24012G22KT 180V280", metarTime)?.raw, "18004KT");
  assert.equal(parseAtisWind("WIND CALM. LLWS 24030KT", atisTime)?.raw, "00000KT");
  assert.equal(parseAtisWind("WIND VRB AT 3. RWY 18R WIND 24020KT", atisTime)?.raw, "VRB03KT");
});

test("newer ATIS is one atomic record and stale or invalid ATIS falls back to one METAR record", () => {
  const atisPreferred = resolveCurrentWind({
    now,
    atis: candidate("MEM ATIS INFO S. WIND VRB AT 3.", atisTime),
    metar: candidate("METAR KMEM 051950Z 30506G12KT 280V330 10SM CLR", metarTime),
  });
  assert.deepEqual(atisPreferred, {
    directionType: "variable", directionDegrees: null, speedKt: 3, gustKt: null,
    variableFromDegrees: null, variableToDegrees: null, source: "ATIS", observedAt: atisTime, raw: "VRB03KT",
  });
  assert.equal(JSON.stringify(atisPreferred).includes("305"), false);
  assert.equal(JSON.stringify(atisPreferred).includes("280"), false);

  const staleAtis = resolveCurrentWind({
    now,
    atis: candidate("MEM ATIS INFO R. WIND 330 AT 20 GUSTING TO 30.", "2026-08-05T18:20:00.000Z", "STALE", 100),
    metar: candidate("METAR KMEM 051950Z 21008G18KT 180V240 10SM CLR", metarTime),
  });
  assert.equal(staleAtis?.source, "METAR");
  assert.equal(staleAtis?.directionDegrees, 210);
  assert.equal(staleAtis?.speedKt, 8);
  assert.equal(staleAtis?.gustKt, 18);
  assert.equal(staleAtis?.observedAt, metarTime);
  assert.equal(staleAtis?.variableFromDegrees, 180);
  assert.equal(staleAtis?.variableToDegrees, 240);

  const malformedAtis = resolveCurrentWind({
    now,
    atis: candidate("MEM ATIS INFO S. WIND UNAVAILABLE.", atisTime, "FAILED_NO_LAST_GOOD"),
    metar: candidate("METAR KMEM 051950Z 21008KT 10SM CLR", metarTime),
  });
  assert.equal(malformedAtis?.source, "METAR");
  assert.equal(resolveCurrentWind({ now, atis: candidate("WIND VRB AT 3", atisTime, "STALE"), metar: null }), null);
});

test("15:04Z split snapshot clears the 14:29Z SPECI gust on receipt of 14:54Z ATIS Mike", () => {
  // Published 14:56:57Z in 869b7f6. The later matching METAR was not in this snapshot.
  const now = Date.parse("2026-12-22T15:04:00Z");
  const metar = candidate("SPECI KMEM 221429Z 17012G19KT 10SM BKN027 OVC036 13/09 A2993 RMK AO2 T01280089 $", "2026-12-22T14:29:00Z", "OK", 27);
  const atis = {
    ...candidate("MEM ATIS INFO M 1454Z. 17010KT 10SM BKN029 OVC034 13/09 A2993 (TWO NINER NINER THREE) RMK AO2 SLP134 T01330089 53001. ILS APCH IN USE RY 18L, 18R. SIMUL DEPS IN USE RY 18R 18C 18L. NOTICE TO AIRMEN. ILS RWY 9, 27 OTS, RY 36C ALS OTS. RWY 18R ALIGNMENT INDICATOR LIGHTS OTS. BIRD ACTIVITY RPTD IN THE VC OF THE ARPT. READBACK ALL RWY HOLD SHORT INSTRUCTIONS. CONSOLIDATED WAKE TURBULENCE . STANDARDS IN EFFECT. 222' CRANE IS DOWN. AT GATES 18, 20, 22, 23, 40 CTC GC FOR PUSHBACK. AIR CARRIERS REQUESTING DE-ICE CONTACT MEMPHIS DE-ICE FACILITY ON 131.9 THIRTY MINUTES PRIOR TO PUSH FOR COORDINATION. ...ADVS YOU HAVE INFO M", "2026-12-22T14:54:00Z", "OK", 2),
    sourceIsCurrent: true,
  };
  assert.equal(resolveCurrentWind({ now, metar }).gustKt, 19);
  const wind = resolveCurrentWind({ now, atis, metar });
  assert.deepEqual(wind, {
    directionType: "directional", directionDegrees: 170, speedKt: 10, gustKt: null,
    variableFromDegrees: null, variableToDegrees: null, source: "ATIS",
    observedAt: "2026-12-22T14:54:00.000Z", raw: "17010KT",
  });
  const compass = buildWindCompassModel(wind, now);
  assert.equal(compass.observation, "ATIS · 1454Z");
  assert.equal(compass.gust, null);
  assert.equal(resolveCurrentWindDisplay(wind).primary, "170 @ 10");
});

test("newer complete METAR or SPECI replaces older ATIS gust and variable sector together", () => {
  const atis = candidate("ATIS INFO A 2354Z. 17012G19KT 140V200.", "2026-12-31T23:54:00Z");
  const now = Date.parse("2027-01-01T00:05:00Z");
  for (const [token, display] of [["17010KT", "170 @ 10"], ["00000KT", "CALM"], ["VRB03KT", "VRB @ 03"]]) {
    const metar = candidate(`SPECI KMEM 010002Z ${token} 10SM CLR`, "2027-01-01T00:02:00Z");
    const wind = resolveCurrentWind({ now, atis, metar });
    assert.equal(wind.source, "METAR");
    assert.equal(wind.observedAt, "2027-01-01T00:02:00.000Z");
    assert.equal(wind.gustKt, null);
    assert.equal(wind.variableFromDegrees, null);
    assert.equal(wind.variableToDegrees, null);
    assert.equal(resolveCurrentWindDisplay(wind).primary, display);
  }
});

test("newer missing, incomplete or retained METAR cannot displace an eligible ATIS wind", () => {
  const atis = candidate("ATIS INFO A 1950Z. 17010KT 10SM.", metarTime);
  const complete = candidate("METAR KMEM 051954Z 20020G35KT 10SM CLR", atisTime);
  for (const metar of [candidate("METAR KMEM 051954Z 10SM CLR", atisTime),
    candidate("METAR KMEM 051954Z 170//KT 10SM", atisTime),
    { ...complete, sourceIsCurrent: false }, { ...complete, fetchStatus: "WARN_LAST_GOOD" }]) {
    assert.equal(resolveCurrentWind({ now, atis, metar }).source, "ATIS");
  }
  assert.equal(resolveCurrentWind({ now, metar: { ...complete, fetchStatus: "WARN_LAST_GOOD" } }).source, "METAR");
});

test("only simultaneous observations use Board peak and sustained thresholds", () => {
  assert.equal(resolveCurrentWind({ now, atis: candidate("17010KT", atisTime),
    metar: candidate("19010G20KT", atisTime, "USED_LAST_GOOD") }).source, "METAR");
  for (const [atisToken, metarToken, winner] of [
    ["17010KT", "18010G16KT", "METAR"], ["17010KT", "18010G15KT", "ATIS"],
    ["17010G21KT", "18014G20KT", "METAR"], ["17010G21KT", "18013G20KT", "ATIS"],
    ["17010G26KT", "18015G20KT", "ATIS"], ["17010KT", "17010KT", "ATIS"],
  ]) {
    const atis = candidate(atisToken, atisTime);
    const metar = candidate(metarToken, "2026-08-05T19:54:00Z");
    const wind = resolveCurrentWind({ now, atis, metar });
    assert.equal(wind.source, winner, [atisToken, metarToken].join(" / "));
    assert.equal(wind.raw, winner === "ATIS" ? atisToken : metarToken);
  }
});

test("the 13:04Z Clock uses the fresh 12:54Z METAR instead of last-known Quebec calm", () => {
  const now = Date.parse("2026-12-15T13:04:00Z");
  const quebec = candidate("MEM ATIS INFO Q 1154Z. 00000KT 10SM.", "2026-12-15T11:54:00Z", "WARN_LAST_GOOD", 62);
  const metar = candidate("METAR KMEM 151254Z 23004KT 10SM FEW040 FEW180 M01/M01 A2999", "2026-12-15T12:54:00Z", "OK", 2);
  for (const atis of [quebec, { ...quebec, fetchStatus: "OK", sourceIsCurrent: false },
    { ...quebec, fetchStatus: "USED_LAST_GOOD", sourceIsCurrent: true }]) {
    const result = resolveCurrentWind({ now, atis, metar });
    assert.equal(result?.source, "METAR");
    assert.equal(result?.observedAt, "2026-12-15T12:54:00.000Z");
    assert.equal(result?.raw, "23004KT");
    assert.equal(resolveCurrentWindDisplay(result).primary, "230 @ 04");
  }

  const sierra = candidate("MEM ATIS INFO S 1254Z. 23004KT 10SM.", metar.observedAt);
  assert.equal(resolveCurrentWind({ now, atis: sierra, metar })?.source, "ATIS");
});

test("last-known calm stays out of current wind when METAR is absent or its real time is invalid", () => {
  const atis = candidate("MEM ATIS INFO Q 1954Z. 00000KT 10SM.", atisTime, "WARN_LAST_GOOD", 6);
  const unverified = "METAR KMEM 051845Z 23004KT 10SM";
  for (const metar of [null, candidate(unverified, null, "OK", 2),
    candidate(unverified, "2026-08-05T18:44:00Z", "OK", 2),
    candidate(unverified, "2026-08-05T20:06:00Z", "OK", 2)]) {
    assert.equal(resolveCurrentWind({ now, atis, metar }), null);
  }
});

test("freshness boundaries are inclusive and source ages cannot manufacture mixed observations", () => {
  const atisBoundary = resolveCurrentWind({
    now,
    atis: candidate("WIND 300 AT 5", "2026-08-05T18:30:00.000Z", "OK", 90),
    metar: null,
  });
  assert.equal(atisBoundary?.source, "ATIS");
  assert.equal(resolveCurrentWind({
    now, atis: candidate("WIND 300 AT 5", "2026-08-05T18:30:00.000Z", "OK", 90),
    metar: candidate("METAR KMEM 051950Z 21008KT 10SM CLR", metarTime),
  }).source, "METAR");
  const metarBoundary = resolveCurrentWind({
    now,
    atis: candidate("WIND 300 AT 5", atisTime, "OK", 91),
    metar: candidate("METAR KMEM 051845Z VRB03KT 10SM CLR", "2026-08-05T18:45:00.000Z", "OK", 75),
  });
  assert.equal(metarBoundary?.source, "METAR");
  assert.equal(metarBoundary?.directionType, "variable");
  assert.equal(metarBoundary?.directionDegrees, null);
});

test("display resolver hides arrows and numeric direction for VRB/CALM and preserves the blowing-toward convention", () => {
  const vrb = resolveCurrentWindDisplay(parseMetarWind("VRB03KT", metarTime));
  assert.deepEqual(vrb, { primary: "VRB @ 03", secondary: "VARIABLE", showArrow: false, arrowRotationDegrees: null, neutral: true });

  const calm = resolveCurrentWindDisplay(parseMetarWind("00000KT", metarTime));
  assert.deepEqual(calm, { primary: "CALM", secondary: null, showArrow: false, arrowRotationDegrees: null, neutral: true });

  const directional = resolveCurrentWindDisplay(parseMetarWind("21008KT", metarTime));
  assert.deepEqual(directional, { primary: "210 @ 08", secondary: null, showArrow: true, arrowRotationDegrees: 30, neutral: false });

  const gustSector = resolveCurrentWindDisplay(parseMetarWind("21008G18KT 180V240", metarTime));
  assert.deepEqual(gustSector, { primary: "210 @ 08 G18", secondary: "180V240", showArrow: true, arrowRotationDegrees: 30, neutral: false });
  assert.deepEqual(resolveCurrentWindDisplay(null), { primary: "—", secondary: null, showArrow: false, arrowRotationDegrees: null, neutral: true });

  const modelOnly = parseStandardWind("30506KT", "MODEL", metarTime);
  assert.deepEqual(resolveCurrentWindDisplay(modelOnly), { primary: "—", secondary: null, showArrow: false, arrowRotationDegrees: null, neutral: true });
});

test("directional-variable-calm transitions replace direction, source, time, speed, and gust together", () => {
  let current = resolveCurrentWind({ now, atis: candidate("WIND 305 AT 6", atisTime), metar: null });
  assert.equal(resolveCurrentWindDisplay(current).showArrow, true);

  current = resolveCurrentWind({ now, atis: candidate("WIND VRB AT 3", "2026-08-05T19:56:00.000Z"), metar: null });
  assert.equal(current?.directionType, "variable");
  assert.equal(current?.directionDegrees, null);
  assert.equal(current?.speedKt, 3);
  assert.equal(current?.gustKt, null);
  assert.equal(current?.observedAt, "2026-08-05T19:56:00.000Z");
  assert.equal(resolveCurrentWindDisplay(current).showArrow, false);

  current = resolveCurrentWind({ now, atis: candidate("WIND 210 AT 8 GUST 18", "2026-08-05T19:57:00.000Z"), metar: null });
  assert.equal(current?.directionType, "directional");
  assert.equal(current?.directionDegrees, 210);
  assert.equal(current?.speedKt, 8);
  assert.equal(current?.gustKt, 18);
  assert.equal(current?.observedAt, "2026-08-05T19:57:00.000Z");
  assert.equal(resolveCurrentWindDisplay(current).showArrow, true);

  current = resolveCurrentWind({ now, atis: candidate("WIND CALM", "2026-08-05T19:58:00.000Z"), metar: null });
  assert.equal(current?.directionType, "calm");
  assert.equal(current?.directionDegrees, null);
  assert.equal(current?.speedKt, 0);
  assert.equal(resolveCurrentWindDisplay(current).showArrow, false);
});
