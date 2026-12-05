import test from "node:test";
import assert from "node:assert/strict";
import { newYearFireworksMode, celebrationYear, burstDuration, fireworksCadenceMs } from "../app/newYearFireworks.ts";
const at=(time, trusted=true, reduced=false)=>newYearFireworksMode(Date.parse(time),trusted,reduced);
for(const y of [2026,2027,2032])test(`Memphis activates the full Dec 26 through Jan 1 window, recurring across ${y} year-end`,()=>{
  assert.equal(at(`${y}-12-26T05:59:59Z`),"off");
  assert.equal(at(`${y}-12-26T06:00:00Z`),"regular");
  assert.equal(at(`${y}-12-29T18:00:00Z`),"regular");
  assert.equal(at(`${y}-12-31T06:00:00Z`),"regular");
  assert.equal(at(`${y+1}-01-01T00:00:00Z`),"regular");
  assert.equal(at(`${y+1}-01-01T05:59:59Z`),"regular");
  assert.equal(at(`${y+1}-01-01T06:00:00Z`),"midnight");
  assert.equal(at(`${y+1}-01-01T06:05:00Z`),"regular");
  assert.equal(at(`${y+1}-01-02T05:59:59Z`),"regular");
  assert.equal(at(`${y+1}-01-02T06:00:00Z`),"off");
});
test("no unverified-time or reduced-motion fireworks, and adjacent sequences overlap",()=>{
  assert.equal(at("2027-01-01T06:00:00Z",false),"off");
  assert.equal(at("2027-01-01T06:00:00Z",true,true),"off");
  assert.equal(newYearFireworksMode(Infinity,true,false),"off");
  assert.ok(fireworksCadenceMs(false,"regular")>fireworksCadenceMs(true,"regular"));
  assert.ok(fireworksCadenceMs(true,"regular")>fireworksCadenceMs(true,"midnight"));
  for (const night of [true,false]) for (const mode of ["regular","midnight"]) {
    assert.ok(burstDuration-fireworksCadenceMs(night,mode)>=1600);
  }
});

test("the same incoming year appears throughout the season, both day and night",()=>{
  for(const time of ["2026-12-26T06:00Z","2026-12-27T03:00Z","2026-12-31T06:00Z","2026-12-31T18:00Z","2027-01-01T06:00Z","2027-01-01T18:00Z","2027-01-02T05:59Z"]){
    assert.equal(celebrationYear(Date.parse(time)),2027);
  }
  assert.equal(celebrationYear(Date.parse("2027-01-02T06:00Z")),null);
  assert.equal(celebrationYear(Date.parse("2026-12-26T05:59:59Z")),null);
  assert.equal(celebrationYear(Date.parse("2027-12-31T06:00Z")),2028);
});

test("manual encore begins before the annual window and stays on until disabled",()=>{
  for(const time of ["2026-12-05T20:00:00Z","2026-12-06T04:00:00Z","2027-01-02T06:00:00Z"]){
    const ms=Date.parse(time);
    assert.equal(newYearFireworksMode(ms,true,false,true),"regular");
    assert.equal(celebrationYear(ms,true),2027);
    assert.equal(newYearFireworksMode(ms,false,false,true),"off");
    assert.equal(newYearFireworksMode(ms,true,true,true),"off");
    assert.equal(newYearFireworksMode(ms,true,false,false),"off");
  }
  assert.equal(newYearFireworksMode(Date.parse("2027-01-01T06:00:00Z"),true,false,true),"midnight");
});
