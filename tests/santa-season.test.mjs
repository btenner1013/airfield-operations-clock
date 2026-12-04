import { test } from 'node:test';
import assert from 'node:assert/strict';
import { santaInSeason } from '../app/santaSeason.ts';

test('Santa repeats annually from Dec 1 00:00 until Dec 31 23:59 in Memphis',()=>{
  for(const year of [2026,2027,2036]) {
    const active=(suffix,relativeYear=year)=>santaInSeason(Date.parse(relativeYear+suffix));
    assert.equal(active('-12-01T05:59:59.999Z'),false);
    assert.equal(active('-12-01T06:00:00.000Z'),true);
    assert.equal(active('-12-15T18:00:00.000Z'),true);
    assert.equal(active('-01-01T05:58:59.999Z',year+1),true);
    assert.equal(active('-01-01T05:59:00.000Z',year+1),false);
    assert.equal(active('-01-01T06:00:00.000Z',year+1),false);
  }
  assert.equal(santaInSeason(NaN),false);
});
