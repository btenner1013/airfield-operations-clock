import test from "node:test";
import assert from "node:assert/strict";
import { stPatrickInSeason, stPatrickCadenceMs, stPatrickWaitMs, stPatrickPose, stPatrickRainbowProgress, stPatrickPassDurationMs } from "../app/stPatrickSeason.ts";
const t = Date.parse;
test("St Patrick season uses Memphis local dates and recurs",()=>{
 for(const year of [2027,2028,2029]){
  assert.equal(stPatrickInSeason(t(`${year}-03-01T05:59:59Z`)),false);
  assert.equal(stPatrickInSeason(t(`${year}-03-01T06:00:00Z`)),true);
  assert.equal(stPatrickInSeason(t(`${year}-03-18T04:59:59Z`)),true);
  assert.equal(stPatrickInSeason(t(`${year}-03-18T05:00:00Z`)),false);
 }
 assert.equal(stPatrickInSeason(NaN),false);
});
test("March 17 Memphis cadence changes; solo recurrence preserves duration",()=>{
 const normal=stPatrickCadenceMs(t("2027-03-17T04:59:59Z"));
 const holiday=stPatrickCadenceMs(t("2027-03-17T05:00:00Z"));
 assert.equal(normal,25000);assert.equal(holiday,20000);
 for(const cadence of [normal,holiday]) assert.equal(stPatrickWaitMs({aircraftEligible:false,afterAircraft:false,continuing:true,cadence})+stPatrickPassDurationMs,cadence);
 assert.equal(stPatrickWaitMs({aircraftEligible:true,afterAircraft:true,continuing:false,cadence:normal}),950);
 assert.equal(stPatrickWaitMs({aircraftEligible:false,afterAircraft:false,continuing:false,cadence:normal}),8000);
});
test("Original toss frame precedes rainbow, position moves from left to right",()=>{
 assert.equal(stPatrickPose(0).x,-90);
 assert.equal(stPatrickPose(3.45).frame,48);
 assert.equal(stPatrickPose(5.37).frame,144);
 assert.equal(stPatrickRainbowProgress(5.37),0);
 assert.equal(stPatrickRainbowProgress(5.65),0);
 assert.ok(stPatrickRainbowProgress(6.1)>0);
 assert.equal(stPatrickRainbowProgress(7.55),1);
 assert.equal(stPatrickPose(12.65).x,810);
});
