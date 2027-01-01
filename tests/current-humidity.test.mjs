import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import ts from "typescript";
import * as selectors from "../app/currentWeatherTrends.ts";
import {classifyMetarFreshness} from "../app/weatherRefresh.ts";

// Board 44f9d0b5e323b466ee01f5aad057564d41054a03, 16:57:11Z commit.
// Both raw reports include 10/M04. Model RH is the reported counterexample.
const obs="2026-12-31T16:54:00Z", at=Date.parse(obs);
const ops={
  allFeedsUpdatedZ:"2026-12-31 16:55Z", obsFieldSources:{tempDp:"ATIS"},
  metarObservedZ:obs,metarFetchStatus:"OK",metarAgeMinutes:2,
  atisObservedZ:obs,atisFetchStatus:"OK",atisAgeMinutes:1,atisSourceIsCurrent:true,
  lastKnownGoodUsed:{metar:false,atis:false},tempC:10,dewpointC:-4,
};
const model={modelObsIso:"2026-12-31T17:00:00Z",humidity:64,feelsLikeF:46};
const page=readFileSync(new URL("../app/page.tsx",import.meta.url),"utf8");
// Execute the Clock's actual model gate, selection and three stat rows offline.
const rows=page.slice(page.indexOf("<div><span>FEELS LIKE"),page.indexOf('<div className="current-ceiling">'));
const gate=page.match(/const modelMetricsAvailable=.*?;/)[0];
const selection=page.match(/const humidity=.*?;/)?.[0]??"";
const jsx=ts.transpileModule(`function stats(weather,now,currentReadings) {
  ${gate}
  ${selection}
  return <>${rows}</>;
}`,{compilerOptions:{jsx:ts.JsxEmit.React,target:ts.ScriptTarget.ES2020}}).outputText;
const stats=new Function("React","classifyMetarFreshness","modelHumidity",jsx+";return stats;")(
  React,classifyMetarFreshness,selectors.modelHumidity);
function render({fields={},state={},minute=10,adjust,preview=false}={}) {
  const now=new Date(at+minute*60000);
  const snapshot=selectors.normalizeCurrentOpsWeather({...ops,...fields});
  adjust?.(snapshot);
  const weather={...model,currentOpsWeather:snapshot,feedStatus:"OK",requestStatus:"IDLE",
    wxAlertSourceContext:{atisSourceIsCurrent:true},...state};
  const readings=selectors.resolveCurrentWeatherReadings(weather,now.getTime(),preview);
  const html=renderToStaticMarkup(stats(weather,now,readings));
  const text=html.replace(/<[^>]*>/g,"");
  return {html,text,rh:text.match(/HUMIDITY(.*?)%/)?.[1]};
}

test("Romeo 311654Z overrides model 64% with 37% and uses air temperature without wind",()=>{
  const r=render();
  assert.equal(r.rh,"37");
  assert.equal(r.text,"FEELS LIKE50°FHUMIDITY37%DEW PT25°F");
  assert.match(r.html,/title="[^"]*ATIS 2026-12-31T16:54:00/);
  const metar=render({fields:{obsFieldSources:{tempDp:"METAR"}}});
  assert.equal(metar.rh,"37");
  assert.match(metar.html,/title="[^"]*METAR 2026-12-31T16:54:00/);
});
test("no model or expired model still permits a valid pair, even if TAF degraded",()=>{
  for(const modelObsIso of [null,"2026-12-31T13:00:00Z"]) {
    assert.equal(render({state:{modelObsIso,feedStatus:"DEGRADED"}}).text,"FEELS LIKE50°FHUMIDITY37%DEW PT25°F");
  }
});
test("reject absent, invalid and physically inverted pairs and label a valid model fallback",()=>{
  for(const fields of [{tempC:null},{dewpointC:undefined},{tempC:"10"},{dewpointC:NaN},
    {dewpointC:11},{tempC:61},{dewpointC:-101},{obsFieldSources:{}},{atisAgeMinutes:60},
    {atisSourceIsCurrent:false},{atisFetchStatus:"STALE_SOURCE"},{atisObservedZ:"bad"},
    {atisObservedZ:"2026-12-31T17:21:00Z"},{lastKnownGoodUsed:{atis:true}}]) {
    const r=render({fields});
    assert.equal(r.rh,"64");
    assert.match(r.html,/title="Open-Meteo model/);
  }
});
test("never calculate from a mixed source, mixed time, retained snapshot or preview",()=>{
  for(const input of [
    {adjust:s=>{s.dewPoint.source.source="METAR";}},
    {adjust:s=>{s.dewPoint.source.observedAt="2026-12-31T16:53:00.000Z";}},
    {state:{wxAlertSourceContext:{retained:true}}},{state:{wxAlertSourceContext:{atisSourceIsCurrent:false}}},
    {state:{requestStatus:"ERROR"}},
    {state:{feedStatus:"OFFLINE"}},{preview:true},
  ]) assert.equal(render(input).rh,"64");
});
test("recompute on resume against original ATIS and METAR ages and recover with a new pair",()=>{
  for(const [tempDp,cutoff] of [["ATIS",60],["METAR",75]]) {
    const fields={obsFieldSources:{tempDp},allFeedsUpdatedZ:"2026-12-31 17:50Z"};
    assert.equal(render({fields,minute:cutoff-1}).rh,"37");
    assert.equal(render({fields,minute:cutoff}).rh,"64");
    assert.equal(render({fields,minute:cutoff,state:{modelObsIso:null}}).rh,"—");
  }
  assert.equal(render({fields:{atisObservedZ:"2026-12-31T17:54:00Z",allFeedsUpdatedZ:"2026-12-31 17:55Z",
    tempC:0,dewpointC:0},minute:65}).rh,"100");
});
test("zero Celsius and subfreezing pairs are measurements",()=>{
  assert.equal(render({fields:{tempC:0,dewpointC:-4}}).rh,"74");
  assert.equal(render({fields:{tempC:-2,dewpointC:-4}}).rh,"86");
});
test("invalid model RH or missing provenance never produces a placeholder zero",()=>{
  const fields={dewpointC:null};
  for(const humidity of [null,undefined,"","64",NaN,Infinity,0,-1,100.1]) {
    assert.equal(render({fields,state:{humidity}}).rh,"—");
  }
  for(const modelObsIso of [null,"invalid","2026-12-31T13:00:00Z","2026-12-31T18:00:00Z"]) {
    assert.equal(render({fields,state:{modelObsIso}}).rh,"—");
  }
  assert.equal(render({fields,state:{humidity:63.6}}).rh,"64");
  assert.equal(render({fields,state:{humidity:100}}).rh,"100");
});
