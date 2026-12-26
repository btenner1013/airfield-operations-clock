import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getFlightCategory } from "../app/currentSky.ts";
import { flybyPolicy } from "../app/flyby.ts";

const quiet = {
  category: "VFR", reducedMotion: false, currentAtis: true, alerts: [], windShear: null,
  lightning: { level: "none", sourceTime: "2026-12-17T12:54:00Z", isStale: false, isUnavailable: false },
};
const warning = {
  scope: "current", severity: "warning", observationSource: "METAR",
  sourceTime: "2026-12-17T12:54:00Z", stale: false,
};
const policy = over => flybyPolicy({ ...quiet, ...over });
const allowed = { eligible: true, paused: false };
const hold = { eligible: false, paused: true };

test("uses the displayed flight category for clear and cloudy VFR", () => {
  for (const [visibility, ceiling, coverage] of [[10,null,"CLR"],[10,4000,"FEW"],[6,3500,"BKN"],[10,3500,"OVC"]]) {
    assert.deepEqual(policy({ category: getFlightCategory(visibility,ceiling,coverage).cat }), allowed);
  }
  for (const category of ["MVFR","IFR","LIFR","UNAVAILABLE"]) {
    assert.deepEqual(policy({ category }), { eligible: false, paused: false });
  }
});

test("pauses for verified current WX warnings", () => {
  assert.deepEqual(policy({ alerts: [warning] }), hold);
  const atisWarning = { ...warning, observationSource: "ATIS" };
  assert.deepEqual(policy({ alerts: [atisWarning] }), hold);
  assert.deepEqual(policy({ alerts: [atisWarning], currentAtis: false }), allowed);
});

test("forecast, stale, unverified, and informational alerts stay eligible", () => {
  for (const variation of [
    { scope: "forecast" }, { scope: "unverified" }, { stale: true }, { sourceTime: null },
    { severity: "informational" }, { severity: "caution" },
  ]) assert.deepEqual(policy({ alerts: [{ ...warning, ...variation }] }), allowed);
});

test("fresh near-field lightning pauses a pass", () => {
  for (const level of ["vicinity", "station", "severe"]) {
    const lightning = { ...quiet.lightning, level };
    assert.deepEqual(policy({ lightning }), hold);
    assert.deepEqual(policy({ lightning: { ...lightning, isStale: true } }), allowed);
    assert.deepEqual(policy({ lightning: { ...lightning, isUnavailable: true } }), allowed);
    assert.deepEqual(policy({ lightning: { ...lightning, sourceTime: null } }), allowed);
  }
  assert.deepEqual(policy({ lightning: { ...quiet.lightning, level: "distant" } }), allowed);
});

test("honors reduced motion and current ATIS shear or microburst", () => {
  assert.deepEqual(policy({ reducedMotion: true }), hold);
  assert.deepEqual(policy({ windShear: { stale: false } }), hold);
  assert.deepEqual(policy({ windShear: { stale: true } }), allowed);
});

test("automatic passes stop on VFR loss and resume when valid VFR returns", () => {
  for (const category of ["MVFR","IFR","LIFR","UNAVAILABLE"]) {
    assert.deepEqual(policy({category,automaticPassActive:true}),hold);
    assert.deepEqual(policy({category,automaticPassActive:false}),{eligible:false,paused:false});
  }
  assert.deepEqual(policy({automaticPassActive:true,reducedMotion:true}),hold);
  assert.deepEqual(policy({automaticPassActive:true,alerts:[warning]}),hold);
  assert.deepEqual(policy({automaticPassActive:true,alerts:[{...warning,scope:"forecast"}]}),allowed);
  assert.deepEqual(policy({automaticPassActive:true}),allowed);
});

test("a pause interrupts a pass; the normal scheduler keeps its cadence", () => {
  const page = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(page, /\{activeFlyby && !flybyPaused && debugFlybyEnabled !== false && \(/);
  assert.match(page, /if \(debugFlybyEnabled === false \|\| flybyPaused\)/);
  assert.match(page, /automaticPassActive: !!activeFlyby && !activeFlyby.preview && debugFlybyEnabled !== true/);
  assert.match(page, /if \(debugFlybyEnabled === true \|\| flybyAllowedRef\.current\) triggerSpawn\(\);/);
  assert.match(page, /else setFlybySlot\(slot => slot \+ 1\);/);
  assert.match(page, /\}, \[activeFlyby, debugFlybyEnabled, flybyPaused, triggerSpawn, flybySlot\]\);/);
  assert.match(page, /const delayMs = 15000 \+ Math\.random\(\) \* 15000;/);
  assert.match(page, /const duration = 9 \+ Math\.random\(\) \* 4;/);
});
