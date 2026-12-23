import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { valentineInSeason, valentinePassDurationMs, valentineWaitMs } from '../app/valentineSeason.ts';
const route = JSON.parse(readFileSync(new URL('../app/valentineAnimation.json', import.meta.url)));
test('Valentine season annually starts February 1 at midnight CST and ends February 15 at midnight CST', () => {
  for (const y of [2027,2028,2036]) {
    const check = (date) => valentineInSeason(Date.parse(y + date));
    assert.equal(check('-02-01T05:59:59.999Z'), false);
    assert.equal(check('-02-01T06:00:00.000Z'), true);
    assert.equal(check('-02-14T12:00:00.000Z'), true);
    assert.equal(check('-02-15T05:59:59.999Z'), true);
    assert.equal(check('-02-15T06:00:00.000Z'), false);
    assert.equal(check('-12-25T06:00:00.000Z'), false);
  }
  assert.equal(valentineInSeason(NaN), false);
  assert.equal(valentineInSeason(Infinity), false);
});
test('matches Santa cadence and completes before the next minimum C-17 slot', () => {
  assert.equal(valentineWaitMs({aircraftEligible:false,afterAircraft:false,continuing:false}), 8_000);
  assert.equal(valentinePassDurationMs + valentineWaitMs({aircraftEligible:false,afterAircraft:false,continuing:true}), 20_000);
  assert.equal(valentineWaitMs({aircraftEligible:true,afterAircraft:false,continuing:false}), 32_000);
  for (const aircraftEligible of [true,false]) assert.equal(valentineWaitMs({aircraftEligible,afterAircraft:true,continuing:false}),950);
  assert.ok(950 + valentinePassDurationMs < 15_000);
});
test('approved two-jet formation has separated continuous turns and a later clean third pass', () => {
  assert.equal(route.passDurationMs, valentinePassDurationMs);
  assert.ok(Math.abs(route.frames.length / route.fps * 1000 - route.passDurationMs) < 1000 / route.fps);
  const pairs = route.frames.filter(([p]) => p.length);
  assert.ok(pairs.length > 100);
  for (const [p, third] of route.frames) {
    if (p.length) assert.equal(p.length,2);
    if (p.length) assert.equal(third,null);
    for (const [x,y,i] of [...p,...(third ? [third] : [])]) {
      assert.ok(Number.isFinite(x) && Number.isFinite(y));
      assert.ok(i >= 0 && i < route.tileCount);
    }
  }
  // After the lower point the two halves loop and turn out without crossing.
  assert.ok(pairs.some(([p]) => p[0][0] < 350 && p[1][0] > 370));
  const tipFrame = pairs.findIndex(([p]) => p[0][0] <= 360 && p[1][0] >= 360);
  assert.ok(tipFrame > 0);
  for (const [p] of pairs.slice(tipFrame)) {
    assert.ok(p[0][0] <= 360.01 && p[1][0] >= 359.99);
  }
  for (let f=1;f<pairs.length;f++){
    const p=pairs[f][0][0], prev=pairs[f-1][0][0];
    const d=Math.hypot(p[0]-prev[0],p[1]-prev[1]);
    assert.ok(d>5.4 && d<7.1, 'continuous apparent speed: '+d);
  }
  const thirdStart=route.frames.findIndex(([,t])=>t!==null);
  assert.ok(thirdStart>=pairs.length);
  const heartSmoke=route.smoke.filter(p=>p[4]===0), arrowSmoke=route.smoke.filter(p=>p[4]===1);
  assert.equal(heartSmoke.length,240);
  assert.equal(arrowSmoke.length,120);
  assert.ok(Math.max(...heartSmoke.map(p=>p[0])) < Math.min(...arrowSmoke.map(p=>p[0])));
  // The heart has no entry or exit trail and the third pass has no fabricated arrowhead.
  assert.ok(Math.min(...heartSmoke.map(p=>p[0]))>2);
  assert.ok(Math.max(...heartSmoke.map(p=>p[0]))<4.1);
  assert.ok(Math.min(...arrowSmoke.map(p=>p[0]))>6.5);
});
test('seasonal animation is independent of weather pauses and does not modify C-17 or Santa eligibility', () => {
  const source=readFileSync(new URL('../app/page.tsx',import.meta.url),'utf8');
  const display=source.match(/<HolidayDisplay[\s\S]*?\/>/)?.[0]??'';
  const enabled=display.match(/enabled=\{([^}]+)\}/)?.[1]??'';
  assert.ok(enabled.includes('!reduced') && enabled.includes('clock.source!=="SYSTEM CLOCK"'));
  assert.ok(enabled.includes('clock.estimatedOffsetMs!==null'));
  assert.ok(!/flybyPaused|flybyAllowed/.test(enabled));
  assert.ok(display.includes('aircraft={activeFlyby}'));
  const controller=readFileSync(new URL('../app/HolidayDisplay.tsx',import.meta.url),'utf8');
  assert.match(controller,/valentine: \{[\s\S]*?drawValentine\(/);
  assert.match(controller,/santa: \{[\s\S]*?drawSanta\(/);
});
