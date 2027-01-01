import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import {
  classifyMetarFreshness,
  classifyPublishedMetarFreshness,
  classifyTafFreshness,
  createRefreshCoordinator,
  installWeatherRefreshLifecycle,
  mergeWeather,
  opsWeatherRegressed,
  parseMetarObservedAt,
  parseTafTimes,
  restoreRunwayOperationsCache,
  restoreWeatherCache,
  serializeWeatherCache,
} from "../app/weatherRefresh.ts";

import { normalizeRunwayOperations, resolveRunwayOperations } from "../app/runwayOperations.ts";
import { readOpsWeatherFeeds, restoreOpsWeatherSnapshot, selectOpsWeatherSnapshot, selectOpsWeatherSources } from "../app/opsWeatherFeed.ts";
import { futureWxTimeline } from "../app/tafHandoff.ts";
import { WEATHER_REPOSITORY_URL } from "../app/weather-snapshot.js";
import { currentRvr, readRvrObservations } from "../app/runwayVisualRange.ts";

const iso="2026-07-20T06:00:00.000Z";

test("the METAR footer reflects the selected source status as well as its real age",()=>{
  const at=Date.parse("2026-12-18T03:04:00Z");
  const old="2026-12-18T01:54:00Z", current="2026-12-18T02:54:00Z";
  assert.deepEqual(classifyMetarFreshness(old,at),{state:"CURRENT",ageMinutes:70});
  assert.deepEqual(classifyPublishedMetarFreshness(old,"WARN_SOURCE",at),{state:"STALE",ageMinutes:70});
  assert.deepEqual(classifyPublishedMetarFreshness(old,"OK",at),{state:"STALE",ageMinutes:70});
  assert.deepEqual(classifyPublishedMetarFreshness(current,"USED_LAST_GOOD",at),{state:"STALE",ageMinutes:10});
  assert.deepEqual(classifyPublishedMetarFreshness(current,"OK",at),{state:"CURRENT",ageMinutes:10});
  assert.deepEqual(classifyPublishedMetarFreshness(null,"UNKNOWN",at),{state:"UNAVAILABLE",ageMinutes:null});
});

const pagesWeatherUrl="https://btenner1013.github.io/kmem-ops-board/weather.json";
const replayNow=Date.parse("2026-12-05T13:08:00Z");
const laggingWeather={
  metar:"METAR KMEM 051250Z 00000KT 1/2SM R36L/1200V1500FT FG VV002 A3008",
  metarObservedZ:"2026-12-05T12:50:00Z",metarFetchStatus:"OK",
  atisText:"MEM ATIS INFO N 1254Z. 00000KT 1/8SM R36L/1000V1400FT FG VV001 A3010. ADVS YOU HAVE INFO N.",
  atisObservedZ:"2026-12-05T12:54:00Z",atisReportIdentity:"N:1254Z",atisFetchStatus:"OK",atisSourceIsCurrent:true,
  atisReportedLetter:"N",atisSelectedSource:"ATIS_INFO_API",
  atisReportedArrRunways:"36R",atisReportedDepRunways:"36C",atisReportedClosedRunways:"NONE",
  runwayClosureNotams:[{text:"RWY 09/27 CLSD",effectiveStart:"202612051215",effectiveEnd:"202612051400"}],
  milNotamUpdatedZ:"2026-12-05T12:55:00Z",
  milNotamFetchStatus:"OK",milNotamSource:"NOTAM",
  taf:"TAF KMEM 051130Z 0512/0618 00000KT P6SM SCT070",tafFetchStatus:"OK",
  allFeedsUpdatedZ:"2026-12-05 13:00Z",
  obsSource:"MIXED",obsFieldSources:{wind:"ATIS",tempDp:"METAR",altimeter:"ATIS",visibility:"ATIS",ceiling:"ATIS"},
  windDisplay:"CALM",tempDpDisplay:"01/M01",altimeter:"30.10",visibilityDisplay:"1/8 SM",ceilingDisplay:"100 FT",
  windSpeedKt:0,windDirDeg:null,windGustKt:null,tempC:1,dewpointC:-1,altimeterRaw:30.10,visibilitySm:0.125,ceilingFt:100,
  wxAlerts:[],wxAlertVisible:false,wxAlertText:"",
};
const repositoryWeather={
  ...laggingWeather,allFeedsUpdatedZ:"2026-12-05 13:06Z",
  metar:"SPECI KMEM 051303Z 00000KT 1/8SM R36L/0800V1400FT FG VV001 A3008",
  metarObservedZ:"2026-12-05T13:03:00Z",
  atisText:"MEM ATIS INFO O 1304Z. 00000KT 1/8SM R36L/1000V1400FT FG VV001 A3010. ADVS YOU HAVE INFO O.",
  atisObservedZ:"2026-12-05T13:04:00Z",atisReportIdentity:"O:1304Z",atisReportedLetter:"O",atisReportedArrRunways:"36L",
  runwayClosureNotams:[],
  tempC:2,tempDpDisplay:"02/M01",wxAlertVisible:true,wxAlertText:"FG METAR",
  wxAlerts:[{code:"FG",sources:["METAR"],displayText:"FG METAR"}],
};

function serveOpsFeeds(context,initial) {
  const fixtures={...initial};
  context.mock.method(globalThis,"fetch",async(url,request)=>{
    const [base,query]=String(url).split("?");
    assert.ok(base===pagesWeatherUrl||base===WEATHER_REPOSITORY_URL);
    assert.match(query,/^v=/);
    assert.equal(request.cache,"no-store");
    assert.ok(request.signal instanceof AbortSignal);
    const fixture=fixtures[base===pagesWeatherUrl?"pages":"repository"];
    if(typeof fixture==="number")return new Response(null,{status:fixture});
    if(fixture instanceof Error)throw fixture;
    return Response.json(fixture);
  });
  return fixtures;
}

async function readOpsUpdate(retained=null){
  const update=await readOpsWeatherFeeds(pagesWeatherUrl);
  return {...update,snapshot:selectOpsWeatherSnapshot(retained,update.downloaded)};
}

test("GitHub advances current weather as one snapshot while legacy panels still get Pages",async context=>{
  serveOpsFeeds(context,{pages:laggingWeather,repository:repositoryWeather});
  const {pages,snapshot}=await readOpsUpdate();
  assert.deepEqual(pages,laggingWeather);
  assert.deepEqual(snapshot,repositoryWeather);
  const operations=resolveRunwayOperations(normalizeRunwayOperations(snapshot,pages),replayNow);
  assert.equal(operations.atisLetter,"O");
  assert.equal(operations.atisAgeMinutes,4);
  assert.deepEqual(operations.runways.find(row=>row.id==="18R/36L").arrivals,["36L"]);
  assert.deepEqual(operations.runways.find(row=>row.id==="09/27").closureSources,["NOTAM"]);
  assert.deepEqual(currentRvr(readRvrObservations(snapshot),replayNow),[
    {runway:"36L",range:"800–1,400 FT",source:"SPECI",time:Date.parse(repositoryWeather.metarObservedZ)},
  ]);
});

test("Pages remains available when GitHub is throttled, behind, or missing required decoded fields",async context=>{
  const fixtures=serveOpsFeeds(context,{pages:repositoryWeather,repository:429});
  for(const candidate of [429,laggingWeather,{...repositoryWeather,allFeedsUpdatedZ:"2026-12-05 13:08Z",obsFieldSources:null}]){
    fixtures.repository=candidate;
    const {pages,snapshot}=await readOpsUpdate();
    assert.deepEqual(snapshot,pages);
    assert.deepEqual(pages,repositoryWeather);
  }
});

test("runway closures use the latest valid acquisition independently from weather and Pages publication order",()=>{
  const notice={text:"RY 18R CLOSED",effectiveStart:"202612051215",effectiveEnd:"202612051400"};
  const newer={...laggingWeather,milNotamUpdatedZ:"2026-12-05T13:00:00Z",runwayClosureNotams:[notice]};
  const selected=(pages,repo)=>{
    const update=selectOpsWeatherSources(pages,repo,null,replayNow);
    const ops=resolveRunwayOperations(update.runwayOperations,replayNow);
    assert.equal(ops.atisLetter,"O");
    return ops.runways.find(row=>row.id==="18R/36L");
  };
  for(const [pages,repo] of [[repositoryWeather,newer],[newer,repositoryWeather]]) {
    assert.equal(selected(pages,repo).state,"closed");
  }
  assert.equal(selected(null,{...repositoryWeather,runwayClosureNotams:[notice]}).state,"closed");
  const clear={...repositoryWeather,milNotamUpdatedZ:"2026-12-05T13:03:00Z"};
  for(const [pages,repo] of [[clear,newer],[newer,clear]]) assert.equal(selected(pages,repo).state,"active");
  for(const patch of [{runwayClosureNotams:null},{milNotamFetchStatus:"ERROR"},{milNotamSource:"FALLBACK"},
      {milNotamRawStatus:"FAILED"},{runwayClosureNotamCount:1},
      {milNotamUpdatedZ:"2026-12-05T14:30:00Z"}]) assert.equal(selected(newer,{...clear,...patch}).state,"closed");
  assert.equal(selected(repositoryWeather,{...newer,obsFieldSources:null}).state,"active");
  assert.equal(selected({...newer,obsFieldSources:null},repositoryWeather).state,"active");
});

const updatedTaf="TAF AMD KMEM 051259Z 0513/0618 18015G25KT P6SM BKN035";
const forecastUpdate={...laggingWeather,taf:updatedTaf,wxPrimaryAlert:{code:"GUST",sources:["TAF"]}};

test("a newer TAF and newer observation can arrive on opposite feeds in either order",()=>{
  for(const [pages,repo] of [[forecastUpdate,repositoryWeather],[repositoryWeather,forecastUpdate]]){
    const {snapshot,taf}=selectOpsWeatherSources(pages,repo,null,replayNow);
    assert.equal(snapshot,repositoryWeather);
    assert.equal(taf.raw,updatedTaf);
    assert.equal(taf.status,"OK");
    assert.equal(taf.data.wxPrimaryAlert,forecastUpdate.wxPrimaryAlert);
    assert.equal(taf.timeline.issueIso,"2026-12-05T12:59:00.000Z");
  }
  const rawOnly=selectOpsWeatherSources(null,repositoryWeather,null,replayNow);
  assert.equal(rawOnly.taf.raw,repositoryWeather.taf);
  assert.equal(rawOnly.taf.status,"OK");
});

test("a malformed, future, expired or unvalidated TAF cannot displace a usable report",()=>{
  for(const taf of [
    "TAF KMEM 051305Z 0513/0618", "TAF KMEM 051305Z 0513/0618 BAD",
    "TAF KMEM 051305Z 0513/0618 P6SM SKC TAF KJFK 051305Z NIL",
    "TAF KMEM 051305Z 0513/0618 P6SM SKC CNL", "TAF KMEM BROKEN NIL",
    "TAF KMEM 051305Z 0506/0513 16008KT P6SM SKC", "TAF KMEM 051430Z 0515/0618 P6SM SKC",
    "TAF KJFK 051305Z 0513/0618 P6SM SKC",
  ]){
    const repo={...repositoryWeather,taf};
    const selected=selectOpsWeatherSources(forecastUpdate,repo,null,replayNow);
    assert.equal(selected.snapshot,repo);
    assert.equal(selected.taf.data,forecastUpdate,taf);
  }
  const invalid={...repositoryWeather,obsFieldSources:null,taf:updatedTaf};
  assert.equal(selectOpsWeatherSources(laggingWeather,invalid,null,replayNow).taf.data,laggingWeather);
  assert.equal(selectOpsWeatherSources(invalid,null,null,replayNow).ops,null);
});

test("corrections and explicit withdrawals outrank equal-time routine issues",()=>{
  const correction={...forecastUpdate,taf:updatedTaf.replace(" AMD "," COR ")};
  const sameTime={...repositoryWeather,taf:updatedTaf.replace(" AMD "," ")};
  for(const [pages,repo] of [[correction,sameTime],[sameTime,correction],[correction,forecastUpdate]]){
    assert.equal(selectOpsWeatherSources(pages,repo,null,replayNow).taf.data,correction);
  }
  for(const raw of ["TAF KMEM 051259Z NIL","TAF AMD KMEM 051259Z 0513/0618 CNL"]){
    const result=selectOpsWeatherSources(correction,{...sameTime,taf:raw},null,replayNow);
    assert.equal(result.taf.raw,raw);
    assert.equal(result.taf.timeline,null);
    assert.equal(futureWxTimeline({raw,issueIso:result.taf.times.issueIso}),null);
  }
});

test("an issued KMEM TAF replaces the previous report before the printed hour, never before issue",()=>{
  const incoming={...repositoryWeather,taf:"TAF KMEM 051305Z 0514/0618 17013KT 3SM -RA BKN009"};
  const {taf}=selectOpsWeatherSources(laggingWeather,incoming,null,replayNow);
  const product=futureWxTimeline({raw:taf.raw,issueIso:taf.times.issueIso});
  assert.equal(product.prevailing[0].fromIso,"2026-12-05T13:05:00.000Z");
  assert.equal(product.prevailing[0].weather.ceilingFt,900);
  assert.equal(product.validStartIso,"2026-12-05T14:00:00.000Z");
  const notIssued={...incoming,taf:incoming.taf.replace("051305Z","051309Z")};
  assert.equal(selectOpsWeatherSources(laggingWeather,notIssued,null,replayNow).taf.data,laggingWeather);
});

test("cache, stale publications, and last-good TAFs keep their age until a matching live refresh",()=>{
  const retained={...repositoryWeather,taf:updatedTaf};
  for(const pages of [null,laggingWeather]){
    const result=selectOpsWeatherSources(pages,null,retained,replayNow);
    assert.equal(result.retainedOps,true);
    assert.equal(result.taf.raw,updatedTaf);
    assert.equal(result.taf.status,"USED_LAST_GOOD");
  }
  const resumed=selectOpsWeatherSources(null,structuredClone(retained),retained,replayNow);
  assert.equal(resumed.retainedOps,false);
  assert.equal(resumed.taf.status,"OK");
  const status=(data,time)=>selectOpsWeatherSources(data,null,null,Date.parse(time)).taf.status;
  assert.equal(status(retained,"2026-12-05T13:25:59.999Z"),"OK");
  assert.equal(status(retained,"2026-12-05T13:26Z"),"USED_LAST_GOOD");
  assert.equal(status({...retained,lastKnownGoodUsed:{taf:true}},"2026-12-05T13:08Z"),"USED_LAST_GOOD");
  assert.equal(selectOpsWeatherSources(null,null,retained,Date.parse("2027-01-05T13:08Z")).taf,null);
});

test("transport failures preserve the independently cached TAF while live observations advance",async context=>{
  context.mock.method(Date,"now",()=>replayNow);
  const observed={...repositoryWeather,taf:"TAF UNAVAILABLE",tafFetchStatus:"FAILED"};
  const fixtures=serveOpsFeeds(context,{pages:503,repository:observed});
  const read=()=>readOpsWeatherFeeds(pagesWeatherUrl,undefined,()=>forecastUpdate);
  const partial=await read();
  assert.deepEqual(partial.snapshot,observed);
  assert.equal(partial.retainedOps,false);
  assert.equal(partial.taf.raw,updatedTaf);
  assert.equal(partial.taf.status,"USED_LAST_GOOD");
  fixtures.repository=429;
  const offline=await read();
  assert.equal(offline.feedReached,false);
  assert.equal(offline.retainedOps,true);
  assert.equal(offline.taf.status,"USED_LAST_GOOD");
  fixtures.repository={...observed,taf:updatedTaf,tafFetchStatus:"OK"};
  const recovered=await read();
  assert.equal(recovered.taf.status,"OK");
  assert.equal(recovered.retainedOps,false);
});

test("reload, resume, and reconnect preserve a correction and the next RVR omission",async context=>{
  const corrected={
    ...repositoryWeather,allFeedsUpdatedZ:"2026-12-05 13:07Z",
    metar:repositoryWeather.metar.replace("SPECI KMEM","SPECI COR KMEM"),
  };
  const omission={
    ...corrected,allFeedsUpdatedZ:"2026-12-05 13:08Z",
    metar:"METAR KMEM 051307Z 00000KT P6SM SKC A3008",metarObservedZ:"2026-12-05T13:07:00Z",
    atisText:"MEM ATIS INFO O 1306Z. 00000KT P6SM SKC A3008. ADVS YOU HAVE INFO O.",
    atisObservedZ:"2026-12-05T13:06:00Z",atisReportIdentity:"O:1306Z",
  };
  const delayedOriginal={...repositoryWeather,allFeedsUpdatedZ:"2026-12-05 13:08Z"};
  const fixtures=serveOpsFeeds(context,{pages:delayedOriginal,repository:new Error("offline")});
  const reload=restoreOpsWeatherSnapshot(JSON.stringify(corrected),replayNow);
  const first=await readOpsUpdate(reload);
  assert.equal(first.snapshot,reload);
  assert.equal(currentRvr(readRvrObservations(first.snapshot),replayNow)[0].source,"SPECI");
  fixtures.repository=omission;
  const recovery=await readOpsUpdate(reload);
  assert.deepEqual(recovery.snapshot,omission);
  assert.deepEqual(currentRvr(readRvrObservations(recovery.snapshot),replayNow),[]);
  fixtures.repository=429;
  fixtures.pages=laggingWeather;
  const restored=restoreOpsWeatherSnapshot(JSON.stringify(recovery.snapshot),replayNow);
  const againstOlderPages=await readOpsUpdate(restored);
  assert.equal(againstOlderPages.snapshot,restored);
  assert.deepEqual(currentRvr(readRvrObservations(againstOlderPages.snapshot),replayNow),[]);
});

test("service worker uses the network for both weather endpoints, even when the fetch fails",async()=>{
  const worker=readFileSync(new URL("../public/service-worker.js",import.meta.url),"utf8");
  const handlers=new Map(),sent=[];
  runInNewContext(worker,{
    self:{addEventListener:(name,handler)=>handlers.set(name,handler)},
    Request,URL,
    fetch:async request=>{sent.push(request);throw new Error("weather network failed");},
    caches:{match:()=>assert.fail("weather must not use the cached shell")},
  });
  for(const url of [pagesWeatherUrl,WEATHER_REPOSITORY_URL]){
    let promise;
    handlers.get("fetch")({request:new Request(`${url}?v=test`),respondWith:value=>promise=value});
    await assert.rejects(promise,/weather network failed/);
    assert.equal(sent.at(-1).url,`${url}?v=test`);
    assert.equal(sent.at(-1).cache,"no-store");
  }
});

function weather(overrides={}) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date()).map(x => [x.type, x.value]));
  const today = `${p.year}-${p.month.padStart(2,"0")}-${p.day.padStart(2,"0")}`;
  return {
    temperatureF:80,feelsLikeF:84,condition:"clear",description:"Clear",currentWind:{directionType:"directional",directionDegrees:180,speedKt:6,gustKt:null,variableFromDegrees:null,variableToDegrees:null,source:"METAR",observedAt:iso,raw:"18006KT"},humidity:55,
    sunriseLocal:"06:00",sunsetLocal:"20:10",solarDays:[{date:today,sunriseLocal:"06:00",sunsetLocal:"20:10"}],observationTime:iso,
    forecast:[{time:"09:00",iso:"2026-07-20T14:00:00.000Z",temperatureF:82,condition:"clear",description:"Clear",precipitationProbability:0,precipitationSource:"Open-Meteo",precipitationValidTime:"2026-07-20T14:00:00.000Z",precipitationFetchedAt:iso,precipitationAgeMinutes:0,source:"TAF",operationalWeather:null}],operationalWeather:null,currentLightning:{level:"none",source:"none",code:null,frequency:null,types:[],directions:[],awareness:null,tone:"green",flash:false,pulse:false},tafHazards:[],
    wxAlertText:"",wxAlertTone:"none",wxAlertPulse:false,wxAlertFlash:false,wxAlertVisible:false,
    birdRisk:"LOW",birdBasis:"AHAS",birdUpdated:iso,source:"METAR",cloudCoverage:"CLR",cloudBaseFt:null,visibilitySm:10,phenomena:[],
    metarObsIso:iso,tafIssueIso:"2026-07-20T05:00:00.000Z",tafValidStartIso:"2026-07-20T06:00:00.000Z",tafValidEndIso:"2026-07-21T12:00:00.000Z",
    metarFetchStatus:"OK",tafFetchStatus:"OK",bwcFetchStatus:"OK",feedStatus:"OK",requestStatus:"IDLE",lastRefreshAttemptIso:iso,lastRefreshSuccessIso:iso,feedError:null,
    ...overrides,
  };
}

test("METAR freshness uses observation age with an inclusive 75-minute boundary",()=>{
  const now=Date.parse("2026-07-20T08:00:00.000Z");
  for(const minutes of [5,60,75]) assert.equal(classifyMetarFreshness(new Date(now-minutes*60000).toISOString(),now).state,"CURRENT");
  assert.equal(classifyMetarFreshness(new Date(now-76*60000).toISOString(),now).state,"STALE");
  assert.deepEqual(classifyMetarFreshness(null,now),{state:"UNAVAILABLE",ageMinutes:null});
  assert.deepEqual(classifyMetarFreshness("invalid",now),{state:"UNAVAILABLE",ageMinutes:null});
});

test("METAR DDHHMMZ resolves the previous UTC day and previous month",()=>{
  assert.equal(parseMetarObservedAt("KMEM 192355Z 00000KT 10SM CLR",undefined,new Date("2026-07-20T00:05:00Z")),"2026-07-19T23:55:00.000Z");
  assert.equal(parseMetarObservedAt("KMEM 302355Z 00000KT 10SM CLR",undefined,new Date("2026-07-01T00:05:00Z")),"2026-06-30T23:55:00.000Z");
  assert.equal(parseMetarObservedAt("KMEM BAD",undefined,new Date("2026-07-20T00:05:00Z")),null);
});

test("TAF issue and validity states cover current, pending, expired, midnight, and month end",()=>{
  const current=parseTafTimes("TAF KMEM 200500Z 2006/2112 18006KT P6SM SKC",new Date("2026-07-20T07:00:00Z"));
  assert.deepEqual(current,{issueIso:"2026-07-20T05:00:00.000Z",validStartIso:"2026-07-20T06:00:00.000Z",validEndIso:"2026-07-21T12:00:00.000Z"});
  assert.equal(classifyTafFreshness(current,Date.parse("2026-07-20T07:00:00Z")),"CURRENT");
  assert.equal(classifyTafFreshness(current,Date.parse("2026-07-20T04:59:59Z")),"PENDING");
  assert.equal(classifyTafFreshness(current,Date.parse("2026-07-20T05:00:00Z")),"CURRENT");
  assert.equal(classifyTafFreshness(current,Date.parse("2026-07-20T05:30:00Z")),"CURRENT");
  assert.equal(classifyTafFreshness(current,Date.parse("2026-07-21T12:00:00Z")),"EXPIRED");
  const midnight=parseTafTimes("TAF KMEM 202200Z 2023/2106 18006KT P6SM SKC",new Date("2026-07-20T22:30:00Z"));
  assert.equal(midnight.validEndIso,"2026-07-21T06:00:00.000Z");
  const monthEnd=parseTafTimes("TAF KMEM 312300Z 0100/0206 18006KT P6SM SKC",new Date("2026-07-31T23:20:00Z"));
  assert.deepEqual(monthEnd,{issueIso:"2026-07-31T23:00:00.000Z",validStartIso:"2026-08-01T00:00:00.000Z",validEndIso:"2026-08-02T06:00:00.000Z"});
  assert.equal(classifyTafFreshness(parseTafTimes("TAF KMEM BAD",new Date()),Date.now()),"UNAVAILABLE");
});

test("failed or partial refresh preserves independent last-valid METAR and TAF data",()=>{
  const previous=weather({operationalWeather:{category:"clear",condition:"clear"},currentLightning:{level:"station",source:"metar-body",code:"TS",frequency:null,types:[],directions:[],awareness:"TS OVR FIELD",tone:"red",flash:true,pulse:false},tafHazards:[{id:"tempo",fromIso:"2026-07-20T07:00:00.000Z",toIso:"2026-07-20T09:00:00.000Z",weather:{category:"thunderstorm",condition:"thunderstorm"}}]});
  const modelWind={directionType:"directional",directionDegrees:300,speedKt:15,gustKt:null,variableFromDegrees:null,variableToDegrees:null,source:"MODEL",observedAt:iso,raw:"30015KT"};
  const freshModelRow={...previous.forecast[0],description:"Model rain",precipitationProbability:35,precipitationSource:"Open-Meteo",precipitationFetchedAt:"2026-07-20T06:00:00.000Z",source:"MODEL",operationalWeather:null};
  const modelOnly=weather({temperatureF:65,feelsLikeF:68,humidity:88,condition:"rain",description:"Model rain",currentWind:modelWind,source:"MODEL",metarObsIso:null,tafIssueIso:null,tafValidStartIso:null,tafValidEndIso:null,forecast:[freshModelRow],feedStatus:"DEGRADED"});
  const merged=mergeWeather(previous,{weather:modelOnly,metarValid:false,tafValid:false,modelValid:true,windValid:false,feedReached:false});
  assert.equal(merged.temperatureF,80);
  assert.equal(merged.condition,"clear");
  assert.equal(merged.operationalWeather,previous.operationalWeather);
  assert.equal(merged.currentLightning.level,"none");
  assert.equal(merged.currentLightning.tone,"green");
  assert.equal(merged.currentLightning.isUnavailable,true);
  assert.equal(merged.currentWind,previous.currentWind);
  assert.equal(merged.metarObsIso,previous.metarObsIso);
  assert.equal(merged.forecast[0].description,previous.forecast[0].description);
  assert.equal(merged.forecast[0].source,previous.forecast[0].source);
  assert.equal(merged.forecast[0].precipitationProbability,35);
  assert.equal(merged.forecast[0].precipitationSource,"Open-Meteo");
  assert.deepEqual(merged.tafHazards,previous.tafHazards);
  assert.equal(merged.tafValidEndIso,previous.tafValidEndIso);
  assert.equal(merged.feelsLikeF,68);
  assert.equal(merged.humidity,88);
  assert.equal(merged.feedStatus,"DEGRADED");
  assert.equal(merged.metarFetchStatus,"USED_LAST_GOOD");
  assert.equal(merged.tafFetchStatus,"USED_LAST_GOOD");
});

test("wind refresh replacement is atomic and independent of METAR validity",()=>{
  const observed={directionType:"variable",directionDegrees:null,speedKt:8,gustKt:16,variableFromDegrees:null,variableToDegrees:null,source:"ATIS",observedAt:iso,raw:"VRB08G16KT"};
  const replacement={directionType:"directional",directionDegrees:310,speedKt:5,gustKt:null,variableFromDegrees:null,variableToDegrees:null,source:"METAR",observedAt:"2026-07-20T06:05:00.000Z",raw:"31005KT"};
  const previous=weather({currentWind:observed});
  const incoming=weather({currentWind:replacement});
  const failed=mergeWeather(previous,{weather:incoming,metarValid:true,tafValid:true,modelValid:true,windValid:false,feedReached:true});
  assert.equal(failed.currentWind,observed);
  const current=mergeWeather(previous,{weather:incoming,metarValid:false,tafValid:true,modelValid:true,windValid:true,feedReached:true});
  assert.equal(current.currentWind,replacement);
  assert.deepEqual(current.currentWind,replacement);

  const staleObserved={...observed,observedAt:"2026-07-20T04:00:00.000Z"};
  const stalePrevious=weather({currentWind:staleObserved,lastRefreshAttemptIso:"2026-07-20T06:02:00.000Z"});
  const modelWind={directionType:"directional",directionDegrees:300,speedKt:15,gustKt:null,variableFromDegrees:null,variableToDegrees:null,source:"MODEL",observedAt:"2026-07-20T06:02:00.000Z",raw:"30015KT"};
  const staleResult=mergeWeather(stalePrevious,{weather:weather({currentWind:modelWind,lastRefreshAttemptIso:"2026-07-20T06:02:00.000Z"}),metarValid:true,tafValid:true,modelValid:true,windValid:false,feedReached:true});
  assert.equal(staleResult.currentWind.source,"MODEL");
  assert.equal(staleResult.currentWind.directionDegrees,300);
});

test("ATIS lightning remains independent of METAR validity and unreachable feeds use Ops Board unavailable handling",()=>{
  const prior=weather({currentLightning:{level:"none",source:"ops-feed",code:null,frequency:null,types:[],directions:[],awareness:null,tone:"green",flash:false,pulse:false}});
  const atisLightning={level:"station",source:"ops-feed",code:"TS",frequency:null,types:[],directions:[],awareness:"TS OVER FIELD",tone:"red",flash:true,pulse:false,sourceTime:"2026-07-20T06:01:00.000Z"};
  const reached=mergeWeather(prior,{weather:weather({currentLightning:atisLightning}),metarValid:false,tafValid:true,modelValid:true,windValid:true,feedReached:true});
  assert.equal(reached.currentLightning,atisLightning);
  const unreachable=mergeWeather(reached,{weather:weather(),metarValid:false,tafValid:false,modelValid:true,windValid:false,feedReached:false});
  assert.equal(unreachable.currentLightning.level,"none");
  assert.equal(unreachable.currentLightning.tone,"green");
  assert.equal(unreachable.currentLightning.flash,false);
  assert.equal(unreachable.currentLightning.pulse,false);
  assert.equal(unreachable.currentLightning.isUnavailable,true);
});

test("validated cache restores; malformed or partial cache cannot replace it",()=>{
  const snapshot=weather({ tafValidStartIso:"2026-07-20T00:00:00.000Z", tafValidEndIso:"2026-07-21T00:00:00.000Z", solarDays:[{date:"2026-07-20", sunriseLocal:"06:00", sunsetLocal:"20:00"}] });
  const raw=serializeWeatherCache(snapshot,"2026-07-20T06:02:00.000Z");
  assert.ok(raw);
  assert.equal(JSON.parse(raw).version,4);
  const displayNow = new Date("2026-07-20T06:02:00.000Z");
  const restored=restoreWeatherCache(raw, displayNow);
  assert.equal(restored?.metarObsIso,snapshot.metarObsIso);
  assert.deepEqual(restored?.currentWind,snapshot.currentWind);
  assert.equal(restored?.forecast[0].precipitationAgeMinutes,2);
  assert.equal(restored?.feedStatus,"DEGRADED");
  assert.equal(restored?.metarFetchStatus,"USED_LAST_GOOD");
  assert.equal(restored?.tafFetchStatus,"USED_LAST_GOOD");
  assert.equal(restoreWeatherCache("{bad", displayNow),null);
  assert.equal(restoreWeatherCache(JSON.stringify({version:1,savedAtIso:iso,weather:{condition:"clear", tafValidStartIso:"2026-07-20T00:00:00Z", tafValidEndIso:"2026-07-21T00:00:00Z", solarDays:[{date:"2026-07-20"}]}}), displayNow),null); // Still fails due to missing fields
  const malformed=JSON.parse(raw);malformed.weather.currentWind={...malformed.weather.currentWind,directionType:"variable",directionDegrees:180};
  assert.equal(restoreWeatherCache(JSON.stringify(malformed),displayNow),null);
  const legacy=JSON.parse(JSON.stringify(snapshot));legacy.windSpeedKt=6;legacy.windDirection="S";legacy.windDegrees=180;legacy.windGustKt=null;delete legacy.currentWind;delete legacy.operationalWeather;delete legacy.currentLightning;delete legacy.tafHazards;for(const f of legacy.forecast){f.precipitation=f.precipitationProbability;delete f.precipitationProbability;delete f.precipitationSource;delete f.precipitationValidTime;delete f.precipitationFetchedAt;delete f.precipitationAgeMinutes;delete f.operationalWeather;}
  const migrated=restoreWeatherCache(JSON.stringify({version:1,savedAtIso:iso,weather:legacy}), displayNow);
  assert.equal(migrated?.operationalWeather,null);assert.equal(migrated?.currentLightning.level,"none");assert.deepEqual(migrated?.tafHazards,[]);assert.equal(migrated?.forecast[0].operationalWeather,null);assert.equal(migrated?.currentWind.directionType,"directional");assert.equal(migrated?.currentWind.directionDegrees,180);assert.equal(migrated?.forecast[0].precipitationProbability,null);
  const legacyVrb=JSON.parse(JSON.stringify(legacy));legacyVrb.operationalWeather=null;legacyVrb.currentLightning={...snapshot.currentLightning};legacyVrb.tafHazards=[];for(const f of legacyVrb.forecast) f.operationalWeather=null;legacyVrb.windSpeedKt=8;legacyVrb.windDirection="VRB";legacyVrb.windDegrees=245;legacyVrb.windGustKt=16;
  const migratedVrb=restoreWeatherCache(JSON.stringify({version:3,savedAtIso:iso,weather:legacyVrb}),displayNow);
  assert.equal(migratedVrb?.currentWind.directionType,"variable");assert.equal(migratedVrb?.currentWind.directionDegrees,null);assert.equal(migratedVrb?.currentWind.speedKt,8);assert.equal(migratedVrb?.currentWind.gustKt,16);

  const stalePop=JSON.parse(raw);stalePop.weather.forecast[0].precipitationFetchedAt="2026-07-20T02:00:00.000Z";
  const stalePopRestored=restoreWeatherCache(JSON.stringify(stalePop),displayNow);
  assert.equal(stalePopRestored?.forecast[0].precipitationProbability,null);
  assert.equal(stalePopRestored?.forecast[0].precipitationSource,"Open-Meteo");
  assert.equal(stalePopRestored?.forecast[0].precipitationAgeMinutes,242);
});

class FakeTarget {
  constructor(){this.listeners=new Map();}
  addEventListener(name,fn){const set=this.listeners.get(name)||new Set();set.add(fn);this.listeners.set(name,set);}
  removeEventListener(name,fn){this.listeners.get(name)?.delete(fn);}
  fire(name){for(const fn of this.listeners.get(name)||[]) fn();}
  count(){return [...this.listeners.values()].reduce((n,set)=>n+set.size,0);}
}

test("one lifecycle owns initial, interval, focus, visibility, pageshow, online, and cleanup",()=>{
  const win=new FakeTarget(), doc=new FakeTarget();doc.visibilityState="visible";let intervalFn=null,cleared=false;win.setInterval=fn=>{intervalFn=fn;return 7;};win.clearInterval=id=>{assert.equal(id,7);cleared=true;};
  const reasons=[];const cleanup=installWeatherRefreshLifecycle(reason=>reasons.push(reason),120000,win,doc);
  assert.deepEqual(reasons,["initial"]);intervalFn();win.fire("focus");doc.fire("visibilitychange");win.fire("pageshow");win.fire("online");
  assert.deepEqual(reasons,["initial","interval","focus","visible","pageshow","online"]);
  cleanup();assert.equal(cleared,true);assert.equal(win.count()+doc.count(),0);
  win.fire("focus");assert.equal(reasons.length,6);
});

test("rapid wake events cancel and coalesce without overlapping requests",async()=>{
  let calls=0,active=0,maxActive=0;const resolvers=[];
  const coordinator=createRefreshCoordinator({
    fetcher:signal=>new Promise((resolve,reject)=>{calls++;active++;maxActive=Math.max(maxActive,active);const done=value=>{active--;resolve(value);};resolvers.push(done);signal.addEventListener("abort",()=>{active--;reject(new DOMException("aborted","AbortError"));},{once:true});}),
    onResult:()=>{},onError:()=>assert.fail("supersession is not a feed error"),timeoutMs:1000,
  });
  const first=coordinator.refresh("focus");void coordinator.refresh("visible");void coordinator.refresh("pageshow");
  await first;await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls,2);assert.equal(maxActive,1);resolvers.at(-1)("ok");await new Promise(resolve=>setImmediate(resolve));coordinator.stop();
});

test("timeout aborts, reports once, and stop prevents updates after unmount",async()=>{
  let errors=0,results=0,timedOut=false;
  const coordinator=createRefreshCoordinator({
    fetcher:signal=>new Promise((_,reject)=>signal.addEventListener("abort",()=>reject(new DOMException("aborted","AbortError")),{once:true})),
    onResult:()=>results++,onError:(_error,_reason,_at,timeout)=>{errors++;timedOut=timeout;},timeoutMs:5,
  });
  await coordinator.refresh("initial");assert.equal(errors,1);assert.equal(timedOut,true);assert.equal(results,0);
  void coordinator.refresh("focus");coordinator.stop();await new Promise(resolve=>setTimeout(resolve,10));assert.equal(errors,1);assert.equal(results,0);assert.equal(coordinator.isActive(),false);
});

test("protected clock, scene, precipitation, and service-worker invariants remain intact",()=>{
  const page=readFileSync(new URL("../app/page.tsx",import.meta.url),"utf8"), clock=readFileSync(new URL("../app/useClock.ts",import.meta.url),"utf8"), sw=readFileSync(new URL("../public/service-worker.js",import.meta.url),"utf8");
  assert.equal((page.match(/className="sky-base"/g)||[]).length,2);
  assert.equal((page.match(/<PrecipCanvas\b/g)||[]).length,1);
  assert.equal((page.match(/className="cloud-field"/g)||[]).length,1);
  assert.match(page,/const forecast:Forecast\[\]=\[0,1,2,3,4,5,6,7,8,9\]/);
  assert.match(page,/condition:metar\?\.condition\?\?model\.condition/);
  assert.doesNotMatch(clock,/from\s+["'][^"']*weather/i);
  const weatherBranch=sw.slice(sw.indexOf("if(url.hostname"),sw.indexOf("e.respondWith(fetch(e.request)"));
  assert.match(weatherBranch,/weather\.json/);assert.match(weatherBranch,/cache:\s*"no-store"/);assert.doesNotMatch(weatherBranch,/caches\.match|caches\.open/);
});

test("solar phase properly assigns based on debugExactTime local boundaries", () => {
  const page = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(page, /solarWindow\(now,local,weather\.solarDays/);
  assert.match(page, /phase=continuousSolar\?lighting\.phase:debugPhase\|\|\(debug\?\(debug==="night".*?\):solar\.phase\)/);
  assert.doesNotMatch(page, /solarPhase\(/);
});

test("debugExactTime activates without persisting to localStorage", () => {
  const page = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(page, /exact=q\.get\("debugExactTime"\)/);
  assert.match(page, /Number\(exact\)/);
  assert.doesNotMatch(page, /localStorage\.setItem\("debugExactTime"/);
});

test("failed wallpaper load does not replace active scene", () => {
  const page = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.match(page, /img\.decode\(\)\.then\(commit\)\.catch/);
  assert.match(page, /img\.onerror = \(\) => {/);
});

test("parseTimeMinutes correctly parses 24-hour AM times without adding 12 hours", () => {
  const page = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(page, /if\s*\(!pm\s*&&\s*!am\s*&&\s*h\s*<\s*7\)\s*h\s*\+=\s*12/);
  assert.match(page, /<SolarLunarInstrument solar=\{effSolar\} moon=\{moonInfo\}/);
});



test("future-dated METAR status uses the same five-minute tolerance as observation instruments",()=>{
  const now=Date.parse("2026-10-15T19:00:00Z");
  for(const futureMs of [0,1,5*60000]) assert.deepEqual(classifyMetarFreshness(new Date(now+futureMs).toISOString(),now),{state:"CURRENT",ageMinutes:0});
  for(const futureMs of [5*60000+1,6*60000,2*3600000]) assert.deepEqual(classifyMetarFreshness(new Date(now+futureMs).toISOString(),now),{state:"UNAVAILABLE",ageMinutes:null});
});


test("older valid METAR cannot roll current observations backward while equal-time corrections can",()=>{
  const current=weather({metarObsIso:"2026-10-16T12:54:00Z",description:"BROKEN CEILING",temperatureF:64,cloudCoverage:"BKN",cloudBaseFt:2300});
  const old=weather({metarObsIso:"2026-10-15T21:54:00Z",description:"FEW CLOUDS",temperatureF:90,lastRefreshAttemptIso:"2026-10-16T13:00:00Z"});
  const result={weather:old,metarValid:true,tafValid:true,modelValid:true,windValid:true,feedReached:true};
  const merged=mergeWeather(current,result);
  assert.equal(merged.metarObsIso,current.metarObsIso);assert.equal(merged.temperatureF,64);assert.equal(merged.cloudBaseFt,2300);
  assert.equal(merged.currentWind,old.currentWind);
  const corrected=mergeWeather(current,{...result,weather:{...old,metarObsIso:current.metarObsIso,description:"CORRECTED"}});
  assert.equal(corrected.description,"CORRECTED");
  const invalidFuture=mergeWeather({...current,metarObsIso:"2026-10-17T12:54:00Z"},result);
  assert.equal(invalidFuture.metarObsIso,old.metarObsIso);
});

test("a lagging snapshot cannot replace one field from a newer legacy cache",()=>{
  const current=weather({
    rawMetar:"SPECI COR KMEM 051303Z 00000KT 1/8SM R36L/0800V1400FT FG VV001",
    metarObsIso:"2026-12-05T13:03:00Z",
    currentOpsWeather:{updatedAt:"2026-12-05T13:07:00Z"},
    wxAlertText:"FG METAR",wxAlertVisible:true,
    rvrObservations:readRvrObservations(repositoryWeather),
    wxAlertSourceContext:{atisObservedAt:"2026-12-05T13:04:00Z"},
  });
  const legacyRegression=weather({
    metarObsIso:current.metarObsIso,rawMetar:repositoryWeather.metar,
    currentOpsWeather:{updatedAt:"2026-12-05T13:08:00Z"},lastRefreshAttemptIso:"2026-12-05T13:08:00Z",
    wxAlertSourceContext:current.wxAlertSourceContext,
  });
  const next=weather({
    metarObsIso:"2026-12-05T13:07:00Z",rawMetar:"METAR KMEM 051307Z 00000KT P6SM SKC",
    currentOpsWeather:{updatedAt:"2026-12-05T13:08:00Z"},
    lastRefreshAttemptIso:"2026-12-05T13:08:00Z",wxAlertSourceContext:current.wxAlertSourceContext,
    rvrObservations:[],currentWind:{...current.currentWind,source:"MODEL"},
  });
  const result={metarValid:true,tafValid:false,modelValid:true,windValid:false,feedReached:true,validatedOps:true};
  assert.equal(opsWeatherRegressed(current,legacyRegression,replayNow),true);
  const retained=mergeWeather(current,{...result,weather:legacyRegression,rejectOps:true});
  for(const key of ["rawMetar","currentOpsWeather","wxAlertText","rvrObservations","currentWind"])assert.equal(retained[key],current[key]);
  assert.equal(opsWeatherRegressed(current,next,replayNow),false);
  const accepted=mergeWeather(current,{...result,weather:next});
  assert.deepEqual(accepted.rvrObservations,[]);
  assert.equal(accepted.currentWind.source,"MODEL");
  assert.equal(accepted.wxAlertText,"");
});

test("model provenance survives independent model failure and is absent before first model sample",()=>{
  const previous=weather({modelObsIso:"2026-10-16T12:45:00Z"});
  const incoming=weather({modelObsIso:null,feelsLikeF:84,humidity:0});
  const result={weather:incoming,metarValid:true,tafValid:true,modelValid:false,windValid:true,feedReached:true};
  assert.equal(mergeWeather(previous,result).modelObsIso,previous.modelObsIso);
  assert.equal(mergeWeather(weather({modelObsIso:null}),result).modelObsIso,null);
  const page=readFileSync(new URL("../app/page.tsx",import.meta.url),"utf8");
  assert.match(page,/modelMetricsAvailable=!!weather.modelObsIso/);
  assert.match(page,/currentReadings\.feelsLike\?\.display/);
  assert.doesNotMatch(page,/weather\.feelsLikeF/);
  assert.match(page,/currentReadings\.humidity\?\?\(modelMetricsAvailable\?modelHumidity\(weather.humidity,weather.modelObsIso\):null\)/);
  assert.match(page,/humidity:modelHumidity\(j.current.relative_humidity_2m,currentIso\)\?\.value\?\?null/);
  const raw=serializeWeatherCache(weather({humidity:null,solarDays:[]}),"2026-07-20T06:02:00Z");
  assert.equal(JSON.parse(raw).weather.humidity,null);
  assert.equal(restoreWeatherCache(raw,new Date("2026-07-20T06:02:00Z")).humidity,null);
});

test("forecast wind is re-established by fresh TAF only, never restored or retained on failure",()=>{
  const forecastWind={directionType:"directional",directionDegrees:180,speedKt:12,gustKt:20,source:"TAF",sourceKind:"TAF_BASE",issueIso:"2026-07-20T05:00:00.000Z",validFromIso:"2026-07-20T06:00:00.000Z",validToIso:"2026-07-21T12:00:00.000Z",raw:"18012G20KT"};
  const previous=weather({solarDays:[{date:"2026-07-20",sunriseLocal:"06:00",sunsetLocal:"20:00"}]});
  previous.forecast=previous.forecast.map(row=>({...row,forecastWind}));
  const restored=restoreWeatherCache(serializeWeatherCache(previous,"2026-07-20T06:02:00Z"),new Date("2026-07-20T06:02:00Z"));
  assert.ok(restored);
  assert.equal(restored.forecast[0].forecastWind,null);
  assert.equal(restored.forecast[0].description,previous.forecast[0].description);
  assert.deepEqual(restored.currentWind,previous.currentWind);
  const incoming=weather();
  const failed=mergeWeather(previous,{weather:incoming,metarValid:true,tafValid:false,modelValid:true,windValid:true,feedReached:true});
  assert.equal(failed.forecast[0].forecastWind,null);
  assert.equal(failed.forecast[0].description,previous.forecast[0].description);
  const noRows=mergeWeather(previous,{weather:weather({forecast:[]}),metarValid:true,tafValid:true,modelValid:true,windValid:true,feedReached:true});
  assert.equal(noRows.forecast[0].forecastWind,null);
  const good=mergeWeather(restored,{weather:previous,metarValid:false,tafValid:true,modelValid:true,windValid:true,feedReached:true});
  assert.equal(good.forecast[0].forecastWind,forecastWind);
  // A malformed extension cannot poison normal cached weather or survive the restore.
  const corrupt=JSON.parse(serializeWeatherCache(previous,"2026-07-20T06:02:00Z"));
  corrupt.weather.forecast[0].forecastWind={directionType:"directional",speedKt:"bad"};
  assert.equal(restoreWeatherCache(JSON.stringify(corrupt),new Date("2026-07-20T06:02:00Z")).forecast[0].forecastWind,null);
});


test("canonical current JSON metrics are cleared on cache restore, including malformed extensions",()=>{
  const snapshot=weather({currentOpsWeather:{updatedAt:"2026-07-20T06:00:00Z",temperature:{value:17,direction:"up"}},solarDays:[{date:"2026-07-20",sunriseLocal:"06:00",sunsetLocal:"20:00"}]});
  const raw=serializeWeatherCache(snapshot,"2026-07-20T06:02:00Z");
  const restored=restoreWeatherCache(raw,new Date("2026-07-20T06:02:00Z"));
  assert.ok(restored);assert.equal(restored.currentOpsWeather,null);assert.equal(restored.temperatureF,snapshot.temperatureF);
  const corrupt=JSON.parse(raw);corrupt.weather.currentOpsWeather="untrusted cached extension";
  assert.equal(restoreWeatherCache(JSON.stringify(corrupt),new Date("2026-07-20T06:02:00Z")).currentOpsWeather,null);
});


const runwayFeed = {
  atisReportedArrRunways:"36R",atisReportedDepRunways:"36C",atisReportedClosedRunways:"18R / 36L",
  atisObservedZ:"2026-07-20T05:54:00Z",atisReportedLetter:"U",atisFetchStatus:"OK",atisSelectedSource:"ATIS_INFO_API",
};
test("weather merge retains latest ATIS independently of fresh or failed weather sources", () => {
  const prior = weather({runwayOperations:normalizeRunwayOperations(runwayFeed)});
  for (const [candidate,feedReached] of [[undefined,false],[normalizeRunwayOperations(null),true],[normalizeRunwayOperations({...runwayFeed,atisObservedZ:"2026-07-20T05:00:00Z"}),true]]) {
    const result = {weather:weather({runwayOperations:candidate}),metarValid:true,tafValid:true,modelValid:true,windValid:true,feedReached};
    const merged = mergeWeather(prior,result);
    assert.deepEqual(merged.runwayOperations.arrivals,["36R"]);
    assert.equal(merged.runwayOperations.atisObservedAt,prior.runwayOperations.atisObservedAt);
    assert.equal(resolveRunwayOperations(merged.runwayOperations,Date.parse(iso)).atisLastKnown,true);
  }
  const empty = normalizeRunwayOperations({...runwayFeed,atisObservedZ:"2026-07-20T05:59:00Z",atisReportedArrRunways:"--",atisReportedDepRunways:"--",atisReportedClosedRunways:"NONE"});
  const replacement = mergeWeather(prior,{weather:weather({runwayOperations:empty}),metarValid:false,tafValid:false,modelValid:false,windValid:false,feedReached:true});
  assert.deepEqual(replacement.runwayOperations.arrivals,[]);
  assert.deepEqual(replacement.runwayOperations.closed,[]);
  assert.equal(resolveRunwayOperations(replacement.runwayOperations,Date.parse(iso)).atisAvailable,true);
});

test("cache reload retains validated last-known ATIS without reviving unrelated current metrics", () => {
  const prior = weather({runwayOperations:normalizeRunwayOperations(runwayFeed),solarDays:[{date:"2026-07-20",sunriseLocal:"06:00",sunsetLocal:"20:00"}]});
  const raw = serializeWeatherCache(prior,"2026-07-20T06:02:00Z");
  const restored = restoreWeatherCache(raw,new Date("2026-07-20T11:00:00Z"));
  const operations = resolveRunwayOperations(restored.runwayOperations,new Date("2026-07-20T11:00:00Z"));
  assert.equal(operations.atisLastKnown,true);
  assert.equal(operations.atisAgeMinutes,306);
  assert.equal(operations.atisLetter,"U");
  assert.deepEqual(operations.runways.find(runway=>runway.id==="18L/36R").arrivals,["36R"]);
  assert.equal(restored.currentOpsWeather,null);
  const corrupt = JSON.parse(raw);
  corrupt.weather.runwayOperations.arrivals=["36R",{}];
  const safe = restoreWeatherCache(JSON.stringify(corrupt),new Date("2026-07-20T11:00:00Z"));
  assert.ok(safe);
  assert.equal(safe.runwayOperations,null);
  assert.equal(safe.temperatureF,prior.temperatureF);
});

test("ATIS-only cache restore survives local-day and TAF guards without weakening weather guards", () => {
  const prior = weather({runwayOperations:normalizeRunwayOperations(runwayFeed),solarDays:[{date:"2026-07-20",sunriseLocal:"06:00",sunsetLocal:"20:00"}]});
  const raw = serializeWeatherCache(prior,"2026-07-20T06:02:00Z");
  const tomorrow = new Date("2026-07-21T11:00:00Z");
  assert.equal(restoreWeatherCache(raw,tomorrow),null);
  const restored = restoreRunwayOperationsCache(raw,tomorrow);
  assert.equal(resolveRunwayOperations(restored,tomorrow).atisLastKnown,true);
  assert.equal(resolveRunwayOperations(restored,tomorrow).atisAgeMinutes,1746);
  const missingTaf = JSON.parse(raw);missingTaf.weather.tafValidStartIso=null;missingTaf.weather.tafValidEndIso=null;
  assert.equal(restoreWeatherCache(JSON.stringify(missingTaf),new Date("2026-07-20T11:00:00Z")),null);
  assert.ok(restoreRunwayOperationsCache(JSON.stringify(missingTaf),tomorrow));
  for (const invalid of [null,"{bad",JSON.stringify({...JSON.parse(raw),version:999}),JSON.stringify({...JSON.parse(raw),savedAtIso:"bad"}),JSON.stringify({...JSON.parse(raw),savedAtIso:"2026-07-22T00:00:00Z"}),JSON.stringify({...JSON.parse(raw),savedAtIso:"2026-07-20T04:00:00Z"})]) assert.equal(restoreRunwayOperationsCache(invalid,tomorrow),null);
});


// Current alert provenance has the same last-known boundary as the other observations.
import {resolveWeatherAlertPlacement} from '../app/weatherAlertPlacement.ts';
test('restored current alerts stay visibly retained until Ops fetch replaces source context',()=>{
 const current={displayText:'🌧️ RA ATIS',code:'RA',sources:['ATIS'],displayTone:'blue',pulse:false,flash:false};
 const context={atisObservedAt:'2026-07-20T06:00:00Z',atisStatus:'OK'};
 const fresh=weather({solarDays:[],wxPrimaryAlert:current,wxAlertText:current.displayText,wxAlertVisible:true,wxAlertTone:'blue',wxAlertSourceContext:context});
 const now=new Date('2026-07-20T06:02:00Z');
 const resolve=w=>resolveWeatherAlertPlacement(w.wxPrimaryAlert,w.wxSecondaryAlert,{text:w.wxAlertText,visible:w.wxAlertVisible},w.wxAlertSourceContext,now.getTime());
 const restored=restoreWeatherCache(serializeWeatherCache(fresh,now.toISOString()),now);
 assert.ok(restored);assert.equal(restored.wxAlertSourceContext.retained,true);assert.equal(resolve(restored).current[0].stale,true);
 assert.equal(resolve(restored).current[0].sourceTime,context.atisObservedAt);
 // Optional model failure may leave overall feed degraded, but a real Ops response
 // re-establishes only its own selected observation and clears the retained marker.
 const fetched=mergeWeather(restored,{weather:{...fresh,feedStatus:'DEGRADED'},feedReached:true,metarValid:true,tafValid:true,windValid:true,modelValid:false});
 assert.equal(fetched.wxAlertSourceContext.retained,undefined);assert.equal(resolve(fetched).current[0].stale,false);
});
test('old or malformed cache alert provenance is retained without crashing or inventing time',()=>{
 for(const context of [undefined,null,[],7]) {
  const fresh=weather({solarDays:[],wxPrimaryAlert:{displayText:'RA ATIS',sources:['ATIS']},wxAlertText:'RA ATIS',wxAlertVisible:true,wxAlertSourceContext:context});
  const now=new Date('2026-07-20T06:02:00Z');const restored=restoreWeatherCache(serializeWeatherCache(fresh,now.toISOString()),now);
  assert.ok(restored);const r=resolveWeatherAlertPlacement(restored.wxPrimaryAlert,null,{text:restored.wxAlertText},restored.wxAlertSourceContext,now.getTime());
  assert.equal(r.current[0].stale,true);assert.equal(r.current[0].sourceTime,null);
 }
});

test('repeat polls, failed model rows and reloads do not revive a superseded forecast',()=>{
 const prior=weather({rawTaf:'TAF KMEM 200500Z 2006/2112 18006KT P6SM SKC'});
 const next=weather({rawTaf:'TAF KMEM 201136Z 2012/2118 18006KT P6SM SKC',tafIssueIso:'2026-07-20T11:36:00Z',
   tafValidStartIso:'2026-07-20T12:00:00Z',tafValidEndIso:'2026-07-21T18:00:00Z'});
 const result={weather:next,tafValid:true,metarValid:true,modelValid:true,windValid:true,feedReached:true};
 prior.forecast=prior.forecast.map(row=>({...row,source:"TAF",description:"MIST"}));
 const accepted=mergeWeather(prior,{...result,weather:{...next,forecast:[]},modelValid:false});
 assert.deepEqual(accepted.forecast,[]);
 assert.equal(mergeWeather(accepted,result).rawTaf,next.rawTaf);
 const cached=restoreWeatherCache(serializeWeatherCache(accepted,iso),new Date());
 assert.equal(cached.rawTaf,next.rawTaf);
 assert.equal(mergeWeather(cached,{...result,weather:prior,tafValid:false}).rawTaf,next.rawTaf);
});

test("late TAF polls cannot replace the newer issue, its horizon, or a same-time correction",()=>{
  const current=weather({rawTaf:"TAF KMEM 201136Z 2012/2118 35003KT P6SM SCT250",tafIssueIso:"2026-07-20T11:36:00Z",
    tafValidStartIso:"2026-07-20T12:00:00Z",tafValidEndIso:"2026-07-21T18:00:00Z",tafHazards:[]});
  const older=weather({rawTaf:"TAF KMEM 200500Z 2006/2112 18006KT P6SM SKC",metarObsIso:"2026-07-20T06:05:00Z"});
  const result=(w,tafValid=true)=>({weather:w,tafValid,metarValid:true,modelValid:true,windValid:true,feedReached:true});
  const retained=mergeWeather(current,result(older));
  assert.equal(retained.rawTaf,current.rawTaf);
  assert.equal(retained.tafValidEndIso,current.tafValidEndIso);
  assert.equal(retained.metarObsIso,older.metarObsIso);
  assert.match(retained.tafFetchStatus,/RETAINED/);
  const correction={...current,rawTaf:"TAF COR KMEM 201136Z 2012/2118 35003KT 2SM OVC008"};
  assert.equal(mergeWeather(current,result(correction)).rawTaf,correction.rawTaf);
  assert.equal(mergeWeather(correction,result(current)).rawTaf,correction.rawTaf);
  const oldCancel={...older,rawTaf:"TAF AMD KMEM 200500Z 2006/2112 CNL"};
  assert.equal(mergeWeather(current,result(oldCancel,false)).rawTaf,current.rawTaf);
  const withdrawal={...current,rawTaf:"TAF KMEM 201200Z NIL",tafIssueIso:"2026-07-20T12:00:00Z",tafValidStartIso:null,tafValidEndIso:null};
  const cancelled=mergeWeather(correction,result(withdrawal,false));
  assert.equal(cancelled.rawTaf,withdrawal.rawTaf);
  assert.deepEqual(cancelled.forecast,[]);
  const reboot=restoreWeatherCache(serializeWeatherCache(cancelled,iso),new Date());
  assert.equal(mergeWeather(reboot,result(current)).rawTaf,withdrawal.rawTaf);
  const resumed={...current,rawTaf:"TAF AMD KMEM 201210Z 2012/2118 35003KT 2SM OVC008",tafIssueIso:"2026-07-20T12:10:00Z"};
  assert.equal(mergeWeather(cancelled,result(resumed)).rawTaf,resumed.rawTaf);
});
