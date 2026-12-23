import { test } from 'node:test';
import assert from 'node:assert/strict';
import { santaInSeason } from '../app/santaSeason.ts';
import { santaPassDurationMs, santaWaitMs } from '../app/santaCadence.ts';

test('Santa repeats annually from Dec 1 00:00 until Dec 31 23:59 in Memphis',()=>{
  for(const year of [2026,2027,2036]) {
    const active=(suffix,relativeYear=year)=>santaInSeason(Date.parse(relativeYear+suffix));
    assert.equal(active('-12-01T05:59:59.999Z'),false);
    assert.equal(active('-12-01T06:00:00.000Z'),true);
    assert.equal(active('-12-15T18:00:00.000Z'),true);
    assert.equal(active('-01-01T05:58:59.999Z',year+1),true);
    assert.equal(active('-01-01T05:59:00.000Z',year+1),true);
    assert.equal(active('-01-01T05:59:59.999Z',year+1),true);
    assert.equal(active('-01-01T06:00:00.000Z',year+1),false);
  }
  assert.equal(santaInSeason(NaN),false);
});

test('solo Santa starts promptly and passes roughly every 20 seconds',()=>{
  assert.equal(santaWaitMs({aircraftEligible:false,afterAircraft:false,continuing:false}),8_000);
  assert.equal(santaPassDurationMs+santaWaitMs({aircraftEligible:false,afterAircraft:false,continuing:true}),20_000);
});

test('eligible aircraft keep the original lead time and Santa trails an actual departure',()=>{
  for(const aircraftEligible of [true,false]){
    assert.equal(santaWaitMs({aircraftEligible,afterAircraft:true,continuing:false}),950);
  }
  for(const continuing of [true,false]){
    assert.equal(santaWaitMs({aircraftEligible:true,afterAircraft:false,continuing}),32_000);
  }
  assert.ok(950+santaPassDurationMs<15_000);
});
