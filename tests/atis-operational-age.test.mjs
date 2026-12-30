import assert from "node:assert/strict";
import test from "node:test";
import { golf, hotel } from "./fixtures/taf-dec30.mjs";
import { selectOpsWeatherSnapshot } from "../app/opsWeatherFeed.ts";
import { normalizeRunwayOperations, resolveRunwayOperations } from "../app/runwayOperations.ts";
import { isCurrentObservedWind } from "../app/weatherRefresh.ts";
import { resolveCurrentWind, windAtDisplayTime } from "../app/currentWind.ts";
import { buildWindCompassModel } from "../app/windCompass.ts";
import { normalizeCurrentOpsWeather, resolveReportedFlight } from "../app/currentWeatherTrends.ts";
import { resolveWeatherAlertPlacement } from "../app/weatherAlertPlacement.ts";
import { readWindShearAtis, advanceWindShear, presentWindShear } from "../app/windShear.ts";

const observed = Date.parse(hotel.atisObservedZ);
const at = age => observed + age * 60000;
const iso = time => new Date(time).toISOString();
const metar = {text:hotel.metar,observedAt:hotel.metarObservedZ,fetchStatus:"OK"};
const atis = {text:hotel.atisText,observedAt:hotel.atisObservedZ,fetchStatus:"OK",sourceIsCurrent:true};
const runway = (data, now) => resolveRunwayOperations(normalizeRunwayOperations(data),now);
const rain = {displayText:"RA ATIS",code:"RA",sources:["ATIS"],displayTone:"blue"};
const alertAt = (now,atisStatus="OK",atisSourceIsCurrent=true) =>
  resolveWeatherAlertPlacement(rain,null,{},{
    atisObservedAt:hotel.atisObservedZ,atisStatus,atisSourceIsCurrent
  },now).current[0];

test("Dec 30 Golf to Hotel changes runway context without renewing the 1054Z weather",()=>{
  const selected=selectOpsWeatherSnapshot(golf,hotel,at(59));
  assert.equal(selected,hotel);
  assert.equal(selectOpsWeatherSnapshot(selected,golf,at(61)),hotel);
  const originalWind=resolveCurrentWind({now:at(59),atis,metar});
  const shear=readWindShearAtis({...hotel,atisText:hotel.atisText.replace("07004KT","07004KT. WIND SHEAR ADVISORIES IN EFFECT.")});
  for(const age of [59,60-1/60000,60,61,61+34/60,89,90,91]){
    const now=at(age),current=age<60;
    const display=runway(hotel,now);
    assert.equal(display.atisLetter,"H");
    assert.equal(Date.parse(display.atisObservedAt),observed);
    assert.equal(display.atisCurrent,current);
    assert.equal(display.atisLastKnown,!current);
    assert.equal(display.atisAgeMinutes,Math.floor(age));
    assert.deepEqual(display.runways.flatMap(r=>r.arrivals).sort(),["18L","18R"]);
    const w=resolveCurrentWind({now,atis,metar});
    assert.equal(w?.source,current?"ATIS":age<=75?"METAR":undefined);
    assert.equal(isCurrentObservedWind(originalWind,iso(now)),current);
    const warmWind=windAtDisplayTime(originalWind,metar,now,atis);
    const coldWind=windAtDisplayTime(w,metar,now,atis);
    for(const wind of [warmWind,coldWind]){
      const compass=buildWindCompassModel(wind,now);
      if(age<=75)assert.equal(wind.source,current?"ATIS":"METAR");
      if(age<=90)assert.equal(compass.speed,"04");
      if(age>75){
        assert.ok(["stale","unavailable"].includes(compass.state));
        assert.equal(compass.bearing,null);
      }
    }
    const alert=alertAt(now);
    assert.equal(alert.stale,!current);
    assert.equal(alert.presentationText.includes("NOW"),current);
    assert.equal(presentWindShear(shear,shear,now).stale,!current);
    const f=resolveReportedFlight(normalizeCurrentOpsWeather(hotel),now);
    assert.deepEqual([f.visibility.display,f.ceiling.display,f.category.cat],["10 SM","UNL","VFR"]);
  }
  const republished={...hotel,atisAgeMinutes:0,allFeedsUpdatedZ:iso(at(61))};
  assert.equal(runway(republished,at(61)).atisCurrent,false);
  assert.equal(resolveCurrentWind({now:at(61),atis:{...atis,ageMinutes:0}}),null);
});

test("retained ATIS and refreshed timestamps cannot assert operations, alerts or clear shear",()=>{
  const now=at(59);
  const active=readWindShearAtis({...hotel,atisText:hotel.atisText.replace("07004KT","07004KT. WIND SHEAR ALERT.")});
  for(const patch of [{atisSourceIsCurrent:false},{lastKnownGoodUsed:{atis:true}},
    {atisFetchStatus:"USED_LAST_GOOD"},{atisFetchStatus:"WARN_SOURCE"},{atisFetchStatus:"STALE_SOURCE"}]){
    const data={...hotel,...patch,allFeedsUpdatedZ:iso(now)};
    const sourceIsCurrent=data.atisSourceIsCurrent&&!data.lastKnownGoodUsed?.atis;
    assert.equal(runway(data,now).atisLastKnown,true);
    assert.equal(resolveCurrentWind({now,atis:{...atis,sourceIsCurrent,fetchStatus:data.atisFetchStatus},metar}).source,"METAR");
    const candidate=readWindShearAtis(data);
    assert.equal(candidate.current,false);
    assert.equal(advanceWindShear(active,candidate,now),active);
    assert.equal(alertAt(now,data.atisFetchStatus,sourceIsCurrent).stale,true);
  }
});

test("fresh letter progression and corrected same-header shear use the original time and reject rollback",()=>{
  const now=at(59);
  const empty=readWindShearAtis(golf);
  const warning={...hotel,atisText:hotel.atisText.replace("07004KT","07004KT. WIND SHEAR ADVISORIES IN EFFECT.")};
  const active=readWindShearAtis(warning);
  assert.equal(advanceWindShear(empty,active,now),active);
  assert.equal(advanceWindShear(active,empty,now),active);
  assert.equal(advanceWindShear(active,readWindShearAtis(hotel),now),active);
  const corrected={...hotel,workflowMetadata:{lastWorkflowTimestampZ:"2026-12-30 11:45:48Z"}};
  assert.equal(selectOpsWeatherSnapshot(warning,corrected,now),corrected);
  const clear=readWindShearAtis(corrected);
  assert.equal(clear.ms,active.ms);
  assert.equal(advanceWindShear(active,clear,now),clear);
  assert.equal(advanceWindShear(clear,active,now),clear);
  assert.equal(advanceWindShear(active,clear,at(60)),active);
  const truncated=readWindShearAtis({...corrected,atisText:hotel.atisText.split("ADVS YOU")[0]});
  assert.equal(advanceWindShear(active,truncated,now),active);
  const india={...hotel,atisObservedZ:"2026-12-30T11:54:00Z",atisReportedLetter:"I",atisReportIdentity:"I:1154Z",
    atisText:"MEM ATIS INFO I 1154Z. 09003KT 10SM SKC. ADVS YOU HAVE INFO I.",allFeedsUpdatedZ:iso(at(61))};
  assert.equal(runway(india,at(61)).atisCurrent,true);
  assert.equal(advanceWindShear(active,readWindShearAtis(india),at(61)).letter,"I");
  assert.equal(resolveCurrentWind({now:at(61),atis:{...atis,text:india.atisText,observedAt:india.atisObservedZ},metar}).raw,"09003KT");
});

test("ATIS expiry preserves closure vetoes and the independent 90-minute NOTAM boundary",()=>{
  const data={...hotel,milNotamSource:"FAA_NMS_STAGING",milNotamFetchStatus:"OK",milNotamUpdatedZ:hotel.atisObservedZ,
    runwayClosureNotams:[{text:"RWY 18R/36L CLSD",effectiveStart:"202612301000",effectiveEnd:"202612301400"}]};
  const strip=(input,age)=>runway(input,at(age)).runways.find(r=>r.id==="18R/36L");
  for(const age of [59,60,61,89,90,91]){
    const r=strip(data,age);
    assert.equal(r.state,age<=90?"closed":"unknown");
    assert.equal(r.closureUncertain,age>90);
    assert.deepEqual(r.arrivals,[]);
    assert.deepEqual(r.departures,[]);
    assert.equal(strip({...data,atisReportedClosedRunways:"36L"},age).state,"closed");
  }
});
