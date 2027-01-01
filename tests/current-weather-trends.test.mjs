import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ts from 'typescript';
import {normalizeCurrentOpsWeather,normalizeReportedTrend,resolveCurrentWeatherReadings,resolveDisplayTrends,resolveReportedFlight} from '../app/currentWeatherTrends.ts';
import {getFlightCategory,restrictiveReading} from '../app/currentSky.ts';
import {mergeWeather} from '../app/weatherRefresh.ts';
const now=Date.parse('2026-10-16T22:56:00Z');
function payload(overrides={}) {
 return {
  allFeedsUpdatedZ:'2026-10-16 22:55Z',trendLookbackHours:3,trendReferenceSource:'3HR_HISTORY',trendReferenceTimestampZ:'2026-10-16T19:55:42Z',trendSampleCount:22,
  metar:'METAR KMEM 162154Z 35011G20KT 10SM BKN065 17/03 A3025',metarObservedZ:'2026-10-16T21:54:00Z',metarFetchStatus:'WARN_SOURCE',metarAgeMinutes:62,
  atisObservedZ:'2026-10-16T22:54:00Z',atisFetchStatus:'OK',atisAgeMinutes:2,atisSourceIsCurrent:true,lastKnownGoodUsed:{metar:false,atis:false},
  obsFieldSources:{ceiling:'METAR',visibility:'ATIS',tempDp:'ATIS'},ceilingFt:6500,ceilingDisplay:'6500 FT',metarCeilingFt:6500,atisCeilingFt:null,
  visibilitySm:10,visibilityDisplay:'10 SM',metarVisibilitySm:10,atisVisibilitySm:10,tempC:17,
  ceilingTrend:'↓',ceilingTrendText:'FALLING',visibilityTrend:'→',visibilityTrendText:'STEADY',tempTrend:'▲',tempTrendText:'RISING',...overrides,
 };
}
const weather=(data=payload(),overrides={})=>({currentOpsWeather:normalizeCurrentOpsWeather(data),requestStatus:'IDLE',feedStatus:'DEGRADED',...overrides});
const read=(data=payload(),at=now,overrides={})=>resolveCurrentWeatherReadings(weather(data,overrides),at);
const reported=(data=payload(),at=now)=>resolveReportedFlight(normalizeCurrentOpsWeather(data),at);
const directions=t=>Object.fromEntries(Object.entries(t.trends).map(([k,v])=>[k,v?.direction??null]));
const none={ceiling:null,visibility:null,temperature:null};
const expected={ceiling:'down',visibility:'steady',temperature:'up'};
const fields=r=>({ceiling:r.ceiling?.display??null,visibility:r.visibility?.display??null,temperature:r.temperature?.display??null});

test('initial successful JSON snapshot shows canonical readings and reported trends without any session baseline',()=>{
 const current=read();
 assert.deepEqual(fields(current),{ceiling:'6,500 FT',visibility:'10 SM',temperature:'63'});
 assert.deepEqual(directions(current),expected);assert.equal(current.usesOps,true);
 assert.equal(current.trends.ceiling.referenceAt,'2026-10-16T19:55:42.000Z');
 assert.match(current.ceiling.title,/METAR.*WARN_SOURCE/);assert.match(current.temperature.title,/ATIS/);
 assert.deepEqual(directions(read()),expected); // unchanged fetches retain the JSON direction
});

test('canonical actual readings override divergent METAR and rounded/model values without changing the weather engine',()=>{
 const data=payload({visibilitySm:2,visibilityDisplay:'2 SM',atisVisibilitySm:2,tempC:19,ceilingFt:900,ceilingDisplay:'900 FT',atisCeilingFt:900,obsFieldSources:{ceiling:'ATIS',visibility:'ATIS',tempDp:'ATIS'}});
 const source=weather(data,{temperatureF:80,feelsLikeF:999,visibilitySm:10,cloudBaseFt:6500,cloudCoverage:'BKN',source:'METAR'}),copy=structuredClone(source);
 const r=resolveCurrentWeatherReadings(source,now);
 assert.equal(r.temperature.display,'66');assert.equal(r.visibility.value,2);assert.equal(r.ceiling.value.feet,900);
 assert.deepEqual(directions(r),expected);assert.deepEqual(source,copy);
 assert.equal(getFlightCategory(r.visibility.value,r.ceiling.value.feet,'BKN',true).cat,'IFR');
});

test('symbol/text validation accepts upstream arrow variants, never manufactures a steady default',()=>{
 for(const [symbols,text,direction] of [[['↑','▲'],'RISING','up'],[['↓','▼'],'FALLING','down'],[['→','►','▶'],'STEADY','steady']]) for(const symbol of symbols) assert.equal(normalizeReportedTrend(symbol,text),direction);
 for(const args of [[null,'STEADY'],['','STEADY'],['?','STEADY'],['→',null],['▲','FALLING'],['→','N/A'],[0,0],['up','RISING']]) assert.equal(normalizeReportedTrend(...args),null);
 const r=read(payload({ceilingTrend:'?',visibilityTrendText:undefined,tempTrendText:'FALLING'}));
 assert.deepEqual(directions(r),none);assert.deepEqual(fields(r),fields(read()));
});

test('bad or fallback trend reference suppresses arrows, while independently valid current values remain',()=>{
 for(const overrides of [{trendReferenceSource:'LAST_GOOD_FALLBACK'},{trendReferenceSource:undefined},{trendLookbackHours:undefined},{trendLookbackHours:'3'},{trendLookbackHours:6},{trendReferenceTimestampZ:'LAST_GOOD_FALLBACK'},{trendReferenceTimestampZ:undefined},{trendReferenceTimestampZ:'2026-10-16T22:56:00Z'},{trendReferenceTimestampZ:'2026-10-16T19:50:00Z'},{trendSampleCount:0},{trendSampleCount:2.5},{trendSampleCount:'22'}]) {
  const r=read(payload(overrides));assert.deepEqual(directions(r),none,JSON.stringify(overrides));assert.deepEqual(fields(r),fields(read()));
 }
 // The updater uses the oldest available sample inside the 3-hour window, not necessarily three hours ago.
 assert.deepEqual(directions(read(payload({trendReferenceTimestampZ:'2026-10-16T22:45:42Z',trendSampleCount:1}))),expected);
});

test('generation age is rechecked on ticks and frozen JSON cannot renew observations',()=>{
 const w=weather(payload({metarObservedZ:'2026-10-16T22:54:00Z',metarAgeMinutes:2}));
 assert.deepEqual(directions(resolveCurrentWeatherReadings(w,Date.parse('2026-10-16T23:14:59.999Z'))),expected);
 const delayed=resolveCurrentWeatherReadings(w,Date.parse('2026-10-16T23:15:00Z'));
 assert.deepEqual(fields(delayed),fields(read()));assert.equal(delayed.feedDelayed,true);
 assert.deepEqual(directions(delayed),none); // delayed JSON cannot advertise a current trend
 assert.deepEqual(fields(resolveCurrentWeatherReadings(w,Date.parse('2026-10-17T00:24:00Z'))),none);
 for(const updated of [undefined,'bad','2026-10-16T22:55:00','2026-02-30T22:55:00Z','2026-10-16T23:01:00.001Z']) assert.deepEqual(fields(read(payload({allFeedsUpdatedZ:updated}))),none,String(updated));
 assert.deepEqual(directions(read(payload({allFeedsUpdatedZ:'2026-10-16T23:01:00Z',trendReferenceTimestampZ:'2026-10-16T20:05:00Z'}))),expected);
});

test('hard stale boundaries keep current readings and trends separate from reported visibility',()=>{
 const data=payload({metarObservedZ:'2026-10-16T21:41:00.001Z',metarAgeMinutes:74,atisObservedZ:'2026-10-16T21:26:00.001Z',atisAgeMinutes:89,atisFetchStatus:'WARN_SOURCE'});
 assert.deepEqual(directions(read(data)),{...expected,visibility:null});
 assert.equal(reported(data).visibility?.display,'10 SM');
 assert.deepEqual(fields(read({...data,metarObservedZ:'2026-10-16T21:41:00Z'})),{ceiling:null,visibility:null,temperature:'63'});
 assert.deepEqual(fields(read({...data,atisObservedZ:'2026-10-16T21:26:00Z'})),{ceiling:'6,500 FT',visibility:null,temperature:null});
 for(const status of ['STALE_SOURCE','ERROR','USED_LAST_GOOD','UNKNOWN',undefined]) {
  assert.equal(read(payload({metarFetchStatus:status})).ceiling,null);
  assert.equal(read(payload({atisFetchStatus:status})).temperature,null);
 }
 for(const overrides of [{metarAgeMinutes:75},{metarAgeMinutes:-1},{metarAgeMinutes:'62'},{lastKnownGoodUsed:{metar:true}},{metarObservedZ:undefined},{metarObservedZ:'2026-10-16T23:02:00Z'}]) assert.equal(read(payload(overrides)).ceiling,null);
 for(const overrides of [{atisAgeMinutes:90},{atisSourceIsCurrent:false},{lastKnownGoodUsed:{atis:true}},{atisObservedZ:'invalid'}]) assert.equal(read(payload(overrides)).temperature,null);
 assert.equal(read(payload({metarObservedZ:'2026-10-16T20:54:00Z'})).temperature.display,'63');
});

test('Whiskey visibility is current while its degraded METAR and retained readings keep their original times',()=>{
 const at=Date.parse('2026-12-18T03:04:00Z');
 const snapshot=payload({
  allFeedsUpdatedZ:'2026-12-18T02:55:00Z',
  metarObservedZ:'2026-12-18T01:54:00Z',metarAgeMinutes:62,metarFetchStatus:'WARN_SOURCE',
  atisObservedZ:'2026-12-18T02:54:00Z',atisAgeMinutes:2,atisFetchStatus:'OK',atisSourceIsCurrent:true,
  obsFieldSources:{ceiling:'NONE',visibility:'ATIS',tempDp:'ATIS'},
  visibilitySm:10,visibilityDisplay:'10 SM',atisVisibilitySm:10,metarVisibilitySm:8,
 });
 const current=read(snapshot,at);
 assert.equal(current.visibility?.display,'10 SM');
 assert.match(current.visibility.title,/ATIS 2026-12-18T02:54:00/);
 assert.equal(reported(snapshot,at).visibility.display,'10 SM');
 const older={...snapshot,obsFieldSources:{...snapshot.obsFieldSources,visibility:'METAR'},visibilitySm:8,visibilityDisplay:'8 SM'};
 assert.equal(read(older,at).visibility,null);
 assert.match(reported(older,at).visibility?.title,/METAR 2026-12-18T01:54:00/);
 assert.equal(reported(older,at).visibility?.display,'8 SM');
 assert.equal(read(older,at).trends.visibility,null);
 const retained={...snapshot,atisFetchStatus:'WARN_LAST_GOOD',lastKnownGoodUsed:{atis:true},atisSourceIsCurrent:false};
 assert.equal(read(retained,at).visibility,null);
 assert.equal(reported(retained,at).visibility?.display,'10 SM');
 assert.equal(reported({...retained,atisAgeMinutes:-1},at).visibility,null);
 assert.equal(reported(snapshot,Date.parse('2026-12-18T03:54:00Z')).visibility?.display,'10 SM');
});

test('Dec 22 2356Z Bravo stays VIS 10 SM / VFR, then Charlie takes over before the new METAR',()=>{
 const stamp=Date.parse('2026-12-22T23:56:00Z'), bravoTime='2026-12-22T22:54:00Z',charlieTime='2026-12-22T23:54:00Z';
 const bravo=payload({
  allFeedsUpdatedZ:'2026-12-22 23:45Z',
  metar:'METAR KMEM 222254Z 12008KT 10SM BKN045 OVC050 16/10 A2971 RMK AO2 PK WND 15029/2201 DZB12E29 SLP058 P0000 T01610100 $',
  atisText:'MEM ATIS INFO B 2254Z. 12008KT 10SM BKN045 OVC050 16/10 A2971 (TWO NINER SEVEN ONE)',
  metarObservedZ:bravoTime,atisObservedZ:bravoTime,atisReportedLetter:'B',atisReportIdentity:'B:2254Z',
  metarFetchStatus:'OK',metarAgeMinutes:52,atisAgeMinutes:52,
  obsFieldSources:{visibility:'ATIS',ceiling:'ATIS'},metarCeilingFt:4500,atisCeilingFt:4500,ceilingFt:4500,ceilingDisplay:'4500 FT',
 });
 const charlie={...bravo,allFeedsUpdatedZ:'2026-12-22 23:55Z',
  metarFetchStatus:'WARN_SOURCE',metarAgeMinutes:62,atisAgeMinutes:2,
  atisText:'MEM ATIS INFO C 2354Z. 13015G21KT 10SM OVC060 17/09 A2969 (TWO NINER SIX NINER).',
  atisObservedZ:charlieTime,atisReportedLetter:'C',atisReportIdentity:'C:2354Z',
  atisCeilingFt:6000,obsFieldSources:{visibility:'ATIS',ceiling:'METAR'}};
 const matched={...charlie,allFeedsUpdatedZ:'2026-12-23 00:05Z',
  metar:'METAR KMEM 222354Z 13015G21KT 10SM OVC060 17/09 A2969 RMK AO2 SLP052 60002 T01670094 10183 20150 58016 $',
  metarObservedZ:charlieTime,metarFetchStatus:'OK',metarAgeMinutes:12,atisAgeMinutes:12,
  metarCeilingFt:6000,ceilingFt:6000,ceilingDisplay:'6000 FT',obsFieldSources:bravo.obsFieldSources};
 assert.equal(read(bravo,stamp).visibility,null);
 assert.equal(read(bravo,stamp).trends.visibility,null);
 for(const [snapshot,at,source,height] of [[bravo,stamp,bravoTime,4500],[charlie,stamp+60000,charlieTime,4500],[matched,stamp+600000,charlieTime,6000]]) {
  const row=reported(snapshot,at);
  assert.equal(row.visibility.display,'10 SM');
  assert.equal(row.visibility.title,'ATIS '+new Date(source).toISOString());
  assert.equal(row.category.cat,'VFR');
  assert.equal(read(snapshot,at).ceiling.value.feet,height);
 }
 assert.equal(read(charlie,stamp+60000).visibility.display,'10 SM');
 const recovery={...charlie,visibilitySm:2,atisVisibilitySm:2,visibilityDisplay:'2 SM'};
 assert.equal(reported(recovery,stamp+60000).category.cat,'IFR');
});

test('aged observations keep all four category colors without reactivating trends, even offline',()=>{
 const later=now+6*3600000;
 for(const [vis,display,feet,expected] of [[10,'10 SM',4500,'VFR'],[10,'10 SM',3000,'MVFR'],[5,'5 SM',4500,'MVFR'],
  [2,'2 SM',4500,'IFR'],[10,'10 SM',500,'IFR'],[0.5,'1/2 SM',4500,'LIFR'],[10,'10 SM',400,'LIFR'],
  [0,'0 SM',4500,'LIFR'],[1,'M1 SM',4500,'LIFR'],[5,'P5 SM',4500,'VFR']]) {
  const stale=payload({metarFetchStatus:'STALE_SOURCE',atisFetchStatus:'STALE_LAST_GOOD',atisSourceIsCurrent:false,lastKnownGoodUsed:{atis:true},
   visibilitySm:vis,visibilityDisplay:display,atisVisibilitySm:vis,ceilingFt:feet,ceilingDisplay:feet+' FT',metarCeilingFt:feet});
  for(const status of [{},{feedStatus:'OFFLINE'},{requestStatus:'ERROR'}]) {
   const w=weather(stale,status),row=resolveReportedFlight(w.currentOpsWeather,later),current=resolveCurrentWeatherReadings(w,later);
   assert.equal(row.visibility.display,display);
   assert.equal(row.category.cat,expected);
   assert.equal(row.category.color,getFlightCategory({LIFR:0,IFR:2,MVFR:4,VFR:10}[expected],null,'CLR').color);
   assert.deepEqual(fields(current),none);
   assert.deepEqual(directions(current),none);
  }
 }
});

test('missing, malformed and future fields never imply clear skies or good visibility',()=>{
 const noVis=payload({visibilitySm:null,visibilityDisplay:'--',atisVisibilitySm:null});
 const noSky=payload({ceilingFt:null,ceilingDisplay:'UNL',metarCeilingFt:null,metar:'METAR KMEM 162154Z 10SM BKN///'});
 for(const data of [noVis,noSky,{...noVis,metarCeilingFt:900,ceilingFt:900,ceilingDisplay:'900 FT'},
  {...noSky,visibilitySm:2,visibilityDisplay:'2 SM',atisVisibilitySm:2},
  payload({metarFetchStatus:'ERROR'}),payload({atisFetchStatus:'ERROR'}),payload({metarCeilingFt:500}),
  payload({atisVisibilitySm:8}),payload({visibilityDisplay:'6 SM'}),payload({atisObservedZ:'2026-10-16T23:05:00Z'}),
  payload({allFeedsUpdatedZ:'2026-10-16T23:05:00Z'}),{},null]){
  assert.equal(reported(data).category.cat,'UNAVAILABLE');
 }
 assert.equal(reported(noVis).visibility,null);
 assert.equal(reported(noSky).visibility.display,'10 SM');
 assert.equal(reported({...noSky,visibilitySm:0.5,visibilityDisplay:'1/2 SM',atisVisibilitySm:0.5}).category.cat,'LIFR');
 assert.equal(reported({...noVis,ceilingFt:400,ceilingDisplay:'400 FT',metarCeilingFt:400}).category.cat,'LIFR');
});

test('a dated legacy METAR can supply the display only when no selected Ops snapshot exists',()=>{
 const legacy={source:'METAR',rawMetar:'METAR KMEM 162154Z 12008KT 1 1/2SM BKN045 OVC050 16/10 A2971',metarObsIso:'2026-10-16T21:54:00Z'};
 const replay=(changes={},snapshot=null)=>resolveReportedFlight(snapshot,now+3600000,{...legacy,...changes});
 assert.equal(replay().visibility.display,'1 1/2 SM');
 assert.equal(replay().category.cat,'IFR');
 assert.equal(replay({rawMetar:'METAR KMEM 162154Z 12008KT 10SM SCT045'}).category.cat,'VFR');
 assert.equal(replay({rawMetar:'METAR KMEM 162154Z 12008KT 10SM FEW012 BKN///'}).category.cat,'UNAVAILABLE');
 for(const changes of [{source:'MODEL'},{metarObsIso:'2026-10-16T21:55:00Z'},
  {rawMetar:'METAR KJFK 162154Z 12008KT 10SM CLR'},{rawMetar:'METAR KMEM 162154Z 12008KT CLR RMK 10SM'}]) {
  assert.equal(replay(changes).visibility,null);
  assert.equal(replay(changes).category.cat,'UNAVAILABLE');
 }
 const missing=normalizeCurrentOpsWeather(payload({visibilitySm:null,visibilityDisplay:'--'}));
 assert.equal(replay({},missing).visibility,null);
 assert.equal(replay({},missing).category.cat,'UNAVAILABLE');
});

test('a separately retained visibility survives omitted fields without becoming a current observation',()=>{
 const observedZ='2026-10-16T21:54:00Z';
 const visibilityLastKnown={value:8,display:'8 SM',source:'METAR',observedZ};
 const data=payload({visibilitySm:null,visibilityDisplay:'--',
  obsFieldSources:{ceiling:'METAR',visibility:'NONE',tempDp:'ATIS'},visibilityLastKnown});
 const r=read(data);
 assert.equal(r.visibility,null);
 assert.deepEqual(reported(data).visibility,{value:8,display:'8 SM',title:'METAR 2026-10-16T21:54:00.000Z'});
 assert.equal(reported(data).category.cat,'VFR');
 assert.equal(r.trends.visibility,null);
 for(const invalid of [{...visibilityLastKnown,display:'6 SM'},{...visibilityLastKnown,source:'MODEL'},
  {...visibilityLastKnown,observedZ:'2026-10-16T22:56:00Z'},{...visibilityLastKnown,observedZ:'2026-10-16T23:10:00Z'}]) {
  assert.equal(reported({...data,visibilityLastKnown:invalid}).visibility,null);
 }
 assert.equal(reported(payload({visibilityLastKnown})).visibility.display,'10 SM');
});

test('missing, malformed, or source-incompatible values hide independently and never borrow a METAR number',()=>{
 for(const overrides of [{ceilingFt:undefined},{ceilingFt:'6500'},{ceilingFt:NaN},{ceilingFt:-1},{ceilingFt:6500.5},{ceilingDisplay:'UNL'},{metarCeilingFt:2500},{obsFieldSources:{ceiling:'UNKNOWN',visibility:'ATIS',tempDp:'ATIS'}}]) assert.equal(read(payload(overrides)).ceiling,null,JSON.stringify(overrides));
 for(const overrides of [{visibilitySm:undefined},{visibilitySm:'10'},{visibilitySm:Infinity},{visibilitySm:-1},{visibilityDisplay:'8 SM'},{visibilityDisplay:'1 10 SM'},{atisVisibilitySm:8},{obsFieldSources:{ceiling:'METAR',visibility:'NONE',tempDp:'ATIS'}}]) assert.equal(read(payload(overrides)).visibility,null,JSON.stringify(overrides));
 for(const overrides of [{tempC:undefined},{tempC:'17'},{tempC:NaN},{tempC:Infinity},{tempC:80},{obsFieldSources:{ceiling:'METAR',visibility:'ATIS',tempDp:'NONE'}}]) assert.equal(read(payload(overrides)).temperature,null,JSON.stringify(overrides));
 for(const [value,display] of [[1.5,'1 1/2 SM'],[.25,'M1/4 SM'],[6,'P6 SM']]) assert.equal(read(payload({visibilitySm:value,visibilityDisplay:display,atisVisibilitySm:value})).visibility.display,display);
 const mismatch=read(payload({ceilingFt:1000,ceilingDisplay:'1000 FT'}));assert.equal(mismatch.ceiling,null);assert.equal(mismatch.trends.ceiling,null);
});

test('JSON null ceiling needs explicit current METAR unlimited evidence; missing sky never becomes UNL or VFR',()=>{
 const data=payload({ceilingFt:null,ceilingDisplay:'UNL',metarCeilingFt:null,obsFieldSources:{ceiling:'NONE',visibility:'ATIS',tempDp:'ATIS'}});
 for(const sky of ['CLR','SKC','FEW005 SCT070']) {
  const r=read({...data,metar:`METAR KMEM 162154Z 35010KT 10SM ${sky} 17/03 A3025`});
  assert.deepEqual(r.ceiling.value,{kind:'unlimited'});assert.equal(r.ceiling.display,'UNL');assert.equal(r.trends.ceiling?.direction,'down');
  assert.equal(getFlightCategory(r.visibility.value,null,'CLR',true).cat,'VFR');
 }
 for(const sky of ['', 'BKN///','VV///','CLR BKNABC','SCT///','CLR SCT///','FEW005 SCTABC','BKN065']) {
  const r=read({...data,metar:`METAR KMEM 162154Z 35010KT 10SM ${sky} 17/03 A3025`});
  assert.equal(r.ceiling,null,sky);assert.equal(r.trends.ceiling,null);
  assert.equal(getFlightCategory(r.visibility.value,null,'CLR',!!r.ceiling).cat,'UNAVAILABLE');
 }
 for(const overrides of [{metarCeilingFt:6500},{atisCeilingFt:900}]) assert.equal(read({...data,metar:'METAR KMEM 162154Z 10SM CLR 17/03 A3025',...overrides}).ceiling,null);
 assert.equal(read({...data,metar:'METAR KJFK 162154Z 10SM CLR 17/03 A3025'}).ceiling,null);
 assert.equal(read({...data,metar:'METAR KMEM 162254Z 10SM CLR 17/03 A3025'}).ceiling,null);
 assert.equal(read({...data,metar:'METAR KMEM 162154Z 10SM CLR 17/03 A3025',metarFetchStatus:'STALE_SOURCE'}).ceiling,null);
});

const papaNow=Date.parse('2026-12-15T10:56:00Z');
const papaAtis=sky=>`MEM ATIS INFO P 1054Z. 24003KT 10SM ${sky} 00/M01 A2997. ILS APCH IN USE RY 36C. ADVS YOU HAVE INFO P`;
const papaCeiling=payload({
 allFeedsUpdatedZ:'2026-12-15 10:55Z',
 metar:'METAR KMEM 150954Z 29004KT 10SM FEW015 BKN200 01/M01 A2996 RMK AO2 SLP147 T00061006 $',
 metarObservedZ:'2026-12-15T09:54:00Z',metarAgeMinutes:62,metarFetchStatus:'WARN_SOURCE',metarCeilingFt:20000,
 atisText:papaAtis('FEW047 FEW200'),atisObservedZ:'2026-12-15T10:54:00Z',atisReportedLetter:'P',atisReportIdentity:'P:1054Z',
 ceilingFt:null,ceilingDisplay:'UNL',atisCeilingFt:null,
 obsFieldSources:{wind:'ATIS',altimeter:'ATIS',ceiling:'ATIS',visibility:'ATIS',tempDp:'ATIS'},tempC:0,dewpointC:-1,
});

test('Papa FEW-only ATIS uses the published unlimited ceiling alongside the retained BKN200 METAR',()=>{
 const baseline=read({...papaCeiling,ceilingFt:20000,ceilingDisplay:'20000 FT',obsFieldSources:{...papaCeiling.obsFieldSources,ceiling:'METAR'}},papaNow);
 assert.equal(baseline.ceiling.display,'20,000 FT');
 assert.match(baseline.ceiling.title,/METAR 2026-12-15T09:54:00.000Z \(WARN_SOURCE\)/);
 const accepted=read(papaCeiling,papaNow);
 assert.deepEqual(accepted.ceiling.value,{kind:'unlimited'});
 assert.equal(accepted.ceiling.display,'UNL');
 assert.match(accepted.ceiling.title,/ATIS 2026-12-15T10:54:00.000Z \(OK\)/);
 assert.equal(getFlightCategory(accepted.visibility.value,null,'CLR',true).cat,'VFR');
 for(const metric of ['visibility','temperature','dewPoint']) assert.deepEqual(accepted[metric],baseline[metric]);
 assert.deepEqual(read({...papaCeiling,metarCeilingFt:null},papaNow).ceiling,accepted.ceiling);
});

test('only sky evidence in the matching ATIS weather body establishes selected unlimited ceiling',()=>{
 for(const sky of ['FEW047 SCT200','FEW 047','CLR','SKC','NSC','NCD','SKY CLEAR','CEILING IS UNLIMITED']) {
  assert.equal(read({...papaCeiling,atisText:papaAtis(sky)},papaNow).ceiling?.display,'UNL',sky);
 }
 for(const variant of ['MEM DEP ATIS','MEM ARR ATIS','MEM ATIS ARRIVAL']) {
  assert.equal(read({...papaCeiling,atisText:papaAtis('FEW047').replace('MEM ATIS',variant)},papaNow).ceiling?.display,'UNL',variant);
 }
 for(const sky of ['', 'FEW047 BKN200','FEW047 OVC///','VV/// FEW047','FEW047 SCT///','CLR///','FEW047 BROKEN','FEW047 SKY OBSCURED','FEW047 ///','NO CEILING','NO CEILING DATA','NO CEILING REPORTED']) {
  assert.equal(read({...papaCeiling,atisText:papaAtis(sky)},papaNow).ceiling,null,sky);
 }
 for(const atisText of [
  'MEM ATIS INFO P 1054Z. 24003KT 10SM 00/M01 A2997. NOTICE TO AIRMEN. FEW047.',
  'MEM ATIS INFO P 1054Z. 24003KT 10SM 00/M01. RMK CLR.',
  'MEM ATIS INFO P 1054Z. 24003KT 10SM. METAR KMEM 151054Z 24003KT 10SM CLR.',
  papaAtis('FEW047').replace('1054Z','0954Z'),
  papaAtis('FEW047').replace('MEM ATIS','BNA ATIS'),
 ]) assert.equal(read({...papaCeiling,atisText},papaNow).ceiling,null,atisText);
 for(const override of [{atisReportedLetter:'O'},{atisReportIdentity:'P:0954Z'},{atisCeilingFt:20000},{atisCeilingFt:undefined},{ceilingDisplay:undefined},{obsFieldSources:{...papaCeiling.obsFieldSources,ceiling:'NONE'}}]) {
  assert.equal(read({...papaCeiling,...override},papaNow).ceiling,null,JSON.stringify(override));
 }
});

test('ATIS unlimited expires at its observation age and preserves other ATIS metrics on the existing limit',()=>{
 for(const override of [
  {atisSourceIsCurrent:false},{atisSourceIsCurrent:undefined},{atisFetchStatus:'WARN_SOURCE'},{atisFetchStatus:'ERROR'},
  {atisFetchStatus:'USED_LAST_GOOD'},{lastKnownGoodUsed:{atis:true}},{atisAgeMinutes:60},{atisAgeMinutes:-1},{atisAgeMinutes:'2'},
  {atisObservedZ:'2026-12-16T10:54:00Z'},{atisObservedZ:'2026-12-15T10:54:00'},
 ]) assert.equal(read({...papaCeiling,...override},papaNow).ceiling,null,JSON.stringify(override));
 assert.equal(read(papaCeiling,Date.parse('2026-12-15T11:53:59.999Z')).ceiling?.display,'UNL');
 const expired=read(papaCeiling,Date.parse('2026-12-15T11:54:00Z'));
 assert.equal(expired.ceiling,null);
 assert.equal(expired.visibility,null);
 assert.equal(reported(papaCeiling,Date.parse('2026-12-15T11:54:00Z')).visibility?.display,'10 SM');
 assert.equal(expired.temperature?.display,'32');
 for(const status of [{requestStatus:'ERROR'},{feedStatus:'OFFLINE'}]) assert.equal(read(papaCeiling,papaNow,status).ceiling,null);
});

test('reported unlimited sky stays visible with its original observation time after expiry',()=>{
 const at=papaNow+5*3600000;
 for(const data of [papaCeiling,{...papaCeiling,atisSourceIsCurrent:false,atisFetchStatus:'WARN_LAST_GOOD'}]){
  assert.equal(reported(data,at).category.cat,'VFR');
  assert.deepEqual(reported(data,at).ceiling,{value:{kind:'unlimited'},display:'UNL',title:'ATIS 2026-12-15T10:54:00.000Z'});
  assert.equal(read(data,at).ceiling,null);
  assert.equal(read(data,at).visibility,null);
  assert.equal(reported({...data,atisText:papaAtis('BKN///')},at).category.cat,'UNAVAILABLE');
 }
});

test('current selected dew point is Fahrenheit and absent on missing, stale, offline, or simulated inputs',()=>{
 for(const [c,f] of [[12,54],[0,32],[-5,23],[-40,-40]]) {
  const r=read(payload({dewpointC:c}));
  assert.equal(r.dewPoint.display,f+'°F');
  assert.match(r.dewPoint.title,/ATIS/);
 }
 const metar=read(payload({dewpointC:3,obsFieldSources:{tempDp:'METAR'}}));
 assert.equal(metar.dewPoint.display,'37°F');
 assert.match(metar.dewPoint.title,/METAR/);
 for(const dewpointC of [null,undefined,'12',99,NaN]) assert.equal(read(payload({dewpointC})).dewPoint,null);
 for(const options of [{atisAgeMinutes:90},{atisFetchStatus:'USED_LAST_GOOD'},{atisSourceIsCurrent:false},{lastKnownGoodUsed:{atis:true}}])
  assert.equal(read(payload({dewpointC:12,...options})).dewPoint,null);
 assert.equal(read(payload({dewpointC:12}),now,{feedStatus:'OFFLINE'}).dewPoint,null);
 assert.equal(resolveCurrentWeatherReadings(weather(payload({dewpointC:12})),now,true).dewPoint,null);
});
test('legacy fallback is only for the entirely absent extension; partial payload/cache/error/demo do not invent arrows',()=>{
 assert.equal(normalizeCurrentOpsWeather({metar:'METAR KMEM'}),undefined);
 assert.equal(read({metar:'METAR KMEM'}).usesOps,false);
 assert.equal(read({ceilingFt:undefined}).usesOps,true);
 assert.equal(read({trendReferenceSource:'3HR_HISTORY'}).usesOps,true);
 assert.deepEqual(fields(read({ceilingFt:undefined})),none);
 const cache=resolveCurrentWeatherReadings({currentOpsWeather:null},now);assert.equal(cache.usesOps,true);assert.deepEqual(directions(cache),none);
 for(const overrides of [{requestStatus:'ERROR'},{feedStatus:'OFFLINE'}]) assert.deepEqual(fields(read(payload(),now,overrides)),none);
 assert.deepEqual(directions(read(payload(),now,{requestStatus:'REFRESHING'})),expected);
 const demo=resolveCurrentWeatherReadings(weather(),now,true);assert.equal(demo.usesOps,false);assert.deepEqual(directions(demo),none);
 assert.deepEqual(directions(read()),expected); // recovery establishes the first live result immediately
});

test('merge handles the complete canonical snapshot independently of retained METAR values',()=>{
 const prior={...weather(),forecast:[],metarObsIso:'2026-10-16T22:54:00Z',temperatureF:60,cloudBaseFt:3000,birdRisk:'LOW'};
 const next={...weather(payload({tempC:19})),forecast:[],metarObsIso:'2026-10-16T21:54:00Z',temperatureF:80,cloudBaseFt:6500,birdRisk:'LOW',lastRefreshAttemptIso:'2026-10-16T22:56:00Z'};
 const flags={metarValid:true,tafValid:true,modelValid:true,windValid:true,feedReached:true};
 const merged=mergeWeather(prior,{weather:next,...flags});assert.equal(merged.temperatureF,60);assert.equal(merged.currentOpsWeather,next.currentOpsWeather);assert.equal(resolveCurrentWeatherReadings(merged,now).temperature.display,'66');
 const failed=mergeWeather(prior,{weather:next,...flags,feedReached:false});assert.equal(failed.currentOpsWeather,null);
 const legacy={...next};delete legacy.currentOpsWeather;assert.equal(mergeWeather(prior,{weather:legacy,...flags}).currentOpsWeather,undefined);
});

test('lagging CDN JSON cannot roll a known canonical generation backwards, including its arrows',()=>{
 const prior={...weather(payload({allFeedsUpdatedZ:'2026-10-16T23:00:00Z',trendReferenceTimestampZ:'2026-10-16T20:05:00Z',tempC:18,tempTrend:'▼',tempTrendText:'FALLING'})),forecast:[],birdRisk:'LOW'};
 const incoming={...weather(),forecast:[],birdRisk:'LOW',lastRefreshAttemptIso:'2026-10-16T23:01:00Z'};
 const flags={metarValid:true,tafValid:true,modelValid:true,windValid:true,feedReached:true};
 const merged=mergeWeather(prior,{weather:incoming,...flags});
 assert.equal(merged.currentOpsWeather,prior.currentOpsWeather);
 const r=resolveCurrentWeatherReadings(merged,Date.parse('2026-10-16T23:01:00Z'));assert.equal(r.temperature.display,'64');assert.equal(r.trends.temperature.direction,'down');
 const delayed=resolveCurrentWeatherReadings(merged,Date.parse('2026-10-16T23:20:00Z'));
 assert.equal(delayed.temperature.display,'64');assert.equal(delayed.feedDelayed,true);
 assert.equal(delayed.trends.temperature,null);
 const fresh={...incoming,currentOpsWeather:normalizeCurrentOpsWeather(payload({allFeedsUpdatedZ:'2026-10-16T23:02:00Z',tempC:19,trendReferenceTimestampZ:'2026-10-16T20:05:00Z'}))};
 assert.equal(mergeWeather(merged,{weather:fresh,...flags}).currentOpsWeather,fresh.currentOpsWeather);
 const corrected={...incoming,currentOpsWeather:normalizeCurrentOpsWeather(payload({allFeedsUpdatedZ:'2026-10-16T23:00:00Z',tempC:19}))};
 assert.equal(mergeWeather(merged,{weather:corrected,...flags}).currentOpsWeather,corrected.currentOpsWeather);
 const badFuture={...prior,currentOpsWeather:{...prior.currentOpsWeather,updatedAt:'2026-10-17T23:00:00Z'}};
 assert.equal(mergeWeather(badFuture,{weather:incoming,...flags}).currentOpsWeather,incoming.currentOpsWeather);
});

const require=createRequire(import.meta.url),source=readFileSync(new URL('../app/CurrentWeatherTrend.tsx',import.meta.url),'utf8'),mod={exports:{}};
new Function('require','module','exports',ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText)(require,mod,mod.exports);
test('small accessible triangles retain colors and describe JSON-window/reference provenance honestly',()=>{
 const css=readFileSync(new URL('../app/information-bar.css',import.meta.url),'utf8');
 for(const metric of ['ceiling','visibility','temperature'])for(const [direction,symbol] of [['up','▲'],['down','▼'],['steady','▶']]) {
  const html=renderToStaticMarkup(React.createElement(mod.exports.default,{metric,comparison:{direction,referenceAt:'2026-10-16T19:55:42Z',updatedAt:'2026-10-16T22:55:00Z',lookbackHours:3}}));
  assert.ok(html.includes(symbol));assert.ok(html.includes(`data-tone="${direction}"`));assert.match(html,/role="img" aria-label="/);assert.match(html,/Ops JSON reported 3-hour-window trend/);assert.match(html,/reference sample/);assert.doesNotMatch(html,/previous METAR|consecutive/);
 }
 for(const metric of ['ceiling','visibility','temperature']) assert.equal(renderToStaticMarkup(React.createElement(mod.exports.default,{metric,comparison:null})), '');
 for(const [tone,color]of [['up','#72dbbd'],['down','#ff7676'],['steady','#ffd07a'],['neutral','#c5d7e3']])assert.ok(css.includes(`.current-wx-trend[data-tone="${tone}"] { color: ${color}; }`));
});

// Weather and history fields from 58a4fcc1, followed by 4220b896 after the missed publish.
const dec29 = payload({
 allFeedsUpdatedZ:'2026-12-29 15:15Z',trendReferenceTimestampZ:'2026-12-29T12:15:52Z',
 atisObservedZ:'2026-12-29T14:54:00Z',atisAgeMinutes:22,atisLetter:'B',
 metar:'METAR KMEM 291454Z 00000KT 10SM SCT020 BKN032 BKN080 04/01 A3015 RMK AO2 SLP210 T00390011 53026 $',
 metarObservedZ:'2026-12-29T14:54:00Z',metarAgeMinutes:22,metarFetchStatus:'OK',
 obsFieldSources:{ceiling:'ATIS',visibility:'ATIS',tempDp:'ATIS'},
 ceilingFt:3200,ceilingDisplay:'3200 FT',atisCeilingFt:3200,metarCeilingFt:3200,tempC:4,
});
function panel(data,stamp,overrides={},fallback){
 const at=Date.parse('2026-12-29T'+stamp+'Z'),w=weather(data,overrides),snapshot=w.currentOpsWeather;
 const flight=resolveReportedFlight(snapshot,at),current=resolveCurrentWeatherReadings(w,at);
 const retained=fallback??retainReportedTemperature(null,w,at);
 const trends=resolveDisplayTrends(snapshot,at,flight,current.temperature,retained);
 const marks=Object.fromEntries(Object.entries(trends).map(([metric,comparison])=>{
  const available=!!(metric==='temperature'?current.temperature||retained:flight[metric]);
  const html=renderToStaticMarkup(React.createElement(mod.exports.default,{metric,comparison,available}));
  return [metric,html.match(/>([▲▼▶▷])<\/i>/)?.[1]??null];
 }));
 return {current,trends,marks,flight};
}

test('Dec 29 15:15Z snapshot keeps triangles at 20 minutes, at the VIS age cutoff, and after an offline resume',()=>{
 for(const stamp of ['15:34:59','15:35:00','15:36:45','15:54:00','16:24:00']){
  const view=panel(dec29,stamp);
  assert.deepEqual(view.marks,{ceiling:'▼',visibility:'▶',temperature:'▲'},stamp);
  assert.equal(view.current.feedDelayed,stamp!=='15:34:59');
  assert.equal(view.trends.ceiling.updatedAt,'2026-12-29T15:15:00.000Z');
  assert.equal(view.trends.temperature.referenceAt,'2026-12-29T12:15:52.000Z');
  if(stamp>='15:54:00')assert.equal(view.current.visibility,null);
 }
 const offline=panel(dec29,'17:00:00',{requestStatus:'ERROR',feedStatus:'OFFLINE'});
 assert.deepEqual(fields(offline.current),none);
 assert.deepEqual(directions(offline),expected);
 const next=panel({...dec29,atisLetter:'C',allFeedsUpdatedZ:'2026-12-29 15:35Z',
  trendReferenceTimestampZ:'2026-12-29T12:35:53Z'},'15:38:28');
 assert.deepEqual(directions(next),expected);
 assert.equal(next.current.feedDelayed,false);
 assert.equal(next.trends.temperature.updatedAt,'2026-12-29T15:35:00.000Z');
});

test('new valid comparisons replace the previous directions, while missing history never implies steady',()=>{
 const changed=panel({...dec29,ceilingTrend:'↑',ceilingTrendText:'RISING',tempTrend:'▼',tempTrendText:'FALLING'},'15:36:00');
 assert.deepEqual(changed.marks,{ceiling:'▲',visibility:'▶',temperature:'▼'});
 for(const invalid of [{trendReferenceSource:'LAST_GOOD_FALLBACK'},{trendReferenceTimestampZ:null},{trendSampleCount:0}]){
  assert.deepEqual(panel({...dec29,...invalid},'15:36:00').marks,{ceiling:'▷',visibility:'▷',temperature:'▷'});
 }
 assert.deepEqual(panel({...dec29,tempTrendText:'FALLING'},'15:36:00').marks,{ceiling:'▼',visibility:'▶',temperature:'▷'});
 assert.deepEqual(panel({...dec29,ceilingFt:null,visibilitySm:null,tempC:null},'15:36:00').marks,none);
});

test('a different retained report never inherits a trend from a matching numeric value',()=>{
 const data={...dec29,atisFetchStatus:'FAILED',visibilityLastKnown:{value:10,display:'10 SM',source:'METAR',observedZ:'2026-12-29T13:54:00Z'}};
 const prior={source:'METAR',celsius:4,observedAt:'2026-12-29T13:54:00.000Z',reportedAt:'2026-12-29T14:05:00.000Z'};
 const view=panel(data,'16:30:00',{},prior);
 assert.deepEqual(view.marks,{ceiling:null,visibility:'▷',temperature:'▷'});
 assert.equal(panel(dec29,'16:30:00',{},prior).marks.temperature,'▷');
 const snapshot=normalizeCurrentOpsWeather(dec29);
 assert.deepEqual(resolveDisplayTrends(snapshot,now,null,null,null),none);
});

test('page uses JSON readouts and observed wind for feels-like without changing METAR sky or forecast winds',()=>{
 const page=readFileSync(new URL('../app/page.tsx',import.meta.url),'utf8');
 assert.match(page,/currentOpsWeather:normalizeCurrentOpsWeather\(ops\)/);
 assert.doesNotMatch(page,/advanceCurrentTrendHistory|setCurrentTrendHistory|currentTrendClockRef/);
 assert.match(page,/resolveCurrentWeatherReadings\(weather,now.getTime\(\),currentPresentation.simulated\|\|clock.source==="PREVIEW",observedWind\)/);
 assert.match(page,/currentReadings\.usesOps \? "CURRENT WEATHER"/);
 assert.equal((page.match(/<CurrentWeatherTrend /g)||[]).length,3);
 assert.match(page,/resolveDisplayTrends\(weather\.currentOpsWeather\?\?lastOpsReport,now.getTime\(\),displayedReport/);
 assert.match(page,/current-temperature[^\n]*currentReadings.temperature\?\.display/);
 assert.match(page,/current-ceiling[^\n]*reportedCeiling\?\.display/);
 assert.match(page,/resolveReportedFlight\(weather\.currentOpsWeather\?\?lastOpsReport,now\.getTime\(\),weather\)/);
 assert.match(page,/wind-vis-tag">VIS [^\n]*reportedVisibility\?\.display/);
 assert.match(page,/flight-cat-pill[^\n]*\{displayCategory\.cat\}/);
 assert.doesNotMatch(page,/VIS LAST KNOWN|data-vis-last-known/);
 assert.doesNotMatch(readFileSync(new URL('../app/wind-compass.css',import.meta.url),'utf8'),/data-vis-last-known/);
 assert.match(page,/getFlightCategory\(currentReadings.visibility\?\.value/);
 assert.match(page,/buildFutureWxEvents\(eventTaf[^;]*category:flightCat\.cat/);
 assert.match(page,/flybyPolicy\(\{\s*category: [^\n]*hasCurrentFlightSources\(weather,now.getTime\(\)\) \? displayCategory\.cat : "UNAVAILABLE"/);
 assert.match(page,/observedLightingWeather\?flightCat\.cat:"UNAVAILABLE"/);
 for(const label of ['FEELS LIKE','HUMIDITY']) assert.doesNotMatch(page.match(new RegExp('<div><span>'+label+'[\\s\\S]*?<\\/div>'))?.[0]||'',/CurrentWeatherTrend/);
 assert.doesNotMatch(page.slice(page.indexOf('className="forecast-card')),/CurrentWeatherTrend/);
 assert.match(page,/condition:metar\?\.condition\?\?model\.condition/);
 assert.match(page,/forecastWind:null/);
 const cache=readFileSync(new URL('../app/weatherRefresh.ts',import.meta.url),'utf8');assert.match(cache,/return \{\.\.\.candidate,currentOpsWeather:null/);
});


test('temperature triangle scales with the reading without changing other metric arrows',()=>{
 const css=readFileSync(new URL('../app/information-bar.css',import.meta.url),'utf8');
 assert.match(css,/\.current-temperature \.current-wx-trend \{ font-size: \.5em; vertical-align: \.1em; margin-left: \.16em; \}/);
 assert.match(css,/\.current-wx-trend \{[^}]*font-size: \.8em;/);
 for(const temperature of [63,100,-5,-40,-100]) for(const direction of ['up','steady','down']) {
  const arrow=React.createElement(mod.exports.default,{metric:'temperature',comparison:{direction,referenceAt:'2026-10-16T19:55:42Z',updatedAt:'2026-10-16T22:55:00Z',lookbackHours:3}});
  const html=renderToStaticMarkup(React.createElement('strong',{className:'current-temperature'},String(temperature),'°',React.createElement('small',null,'F'),arrow));
  assert.match(html,/<small>F<\/small><i class="current-wx-trend"/);
  assert.ok(html.includes(`data-tone="${direction}"`));
 }
});


test('November 1 regression: delayed Pages JSON keeps independently current observed temperature, not feels-like',()=>{
 const data=payload({allFeedsUpdatedZ:'2026-11-01 08:05Z',metarObservedZ:'2026-11-01T07:54:00Z',atisObservedZ:'2026-11-01T07:54:00Z',metarAgeMinutes:12,atisAgeMinutes:12,tempC:17});
 const at=Date.parse('2026-11-01T08:29:00Z');
 const r=read(data,at,{feelsLikeF:99});
 assert.equal(r.temperature.display,'63');assert.equal(r.feedDelayed,true);
 assert.match(r.temperature.title,/actual temperature; ATIS 2026-11-01T07:54/);
 assert.deepEqual(directions(r),none);
 // Fetching the same JSON again never renews the ATIS observation.
 assert.equal(read(data,Date.parse('2026-11-01T09:24:00Z')).temperature,null);
 const fresh=read({...data,allFeedsUpdatedZ:'2026-11-01 08:25Z',trendReferenceTimestampZ:'2026-11-01T05:35:49Z'},at);
 assert.equal(fresh.feedDelayed,false);assert.equal(fresh.temperature.display,'63');assert.equal(fresh.trends.temperature.direction,'up');
});

test('delayed JSON preserves zero/negative temperatures, but rejects missing, malformed, stale or failed source data',()=>{
 const delayed=payload({allFeedsUpdatedZ:'2026-10-16 22:35Z',metarObservedZ:'2026-10-16T22:30:00Z',atisObservedZ:'2026-10-16T22:30:00Z'});
 for(const [tempC,display] of [[0,'32'],[-10,'14'],[-40,'-40'],[17,'63']]) {
  const r=read({...delayed,tempC});assert.equal(r.temperature.display,display);assert.equal(r.feedDelayed,true);assert.equal(r.trends.temperature,null);
 }
 for(const tempC of [undefined,null,'17',NaN,Infinity,80]) assert.equal(read({...delayed,tempC}).temperature,null);
 for(const overrides of [{atisFetchStatus:'ERROR'},{atisSourceIsCurrent:false},{lastKnownGoodUsed:{atis:true}},{atisAgeMinutes:90},{atisObservedZ:'2026-10-16T21:26:00Z'},{atisObservedZ:'2026-10-16T23:02:00Z'},{allFeedsUpdatedZ:'bad'},{allFeedsUpdatedZ:'2026-10-16T23:02:00Z'}]) assert.equal(read({...delayed,...overrides}).temperature,null);
 for(const state of [{requestStatus:'ERROR'},{feedStatus:'OFFLINE'}]) assert.equal(read(delayed,now,state).temperature,null);
});

test('weather card explicitly marks the delayed JSON while preserving feels-like display',()=>{
 const page=readFileSync(new URL('../app/page.tsx',import.meta.url),'utf8');
 assert.match(page,/currentReadings.feedDelayed \? "FEED DELAYED"/);
 assert.match(page,/currentReadings.feedDelayed \? "stale"/);
 assert.match(page,/FEELS LIKE<\/span><strong title=\{currentReadings\.feelsLike\?\.title\}>\{currentReadings\.feelsLike\?\.display\?\?"—"\}/);
});

test('ATIS temperature priority and restrictive METAR visibility remain exactly as selected by Ops Board',()=>{
 const data=payload({tempC:17,visibilitySm:2,visibilityDisplay:'2 SM',metarVisibilitySm:2,atisVisibilitySm:6,
  metar:'METAR KMEM 162254Z 35011G20KT 2SM BKN065 17/03 A3025',metarObservedZ:'2026-10-16T22:54:00Z',metarFetchStatus:'OK',metarAgeMinutes:2,
  obsFieldSources:{ceiling:'METAR',visibility:'METAR',tempDp:'ATIS'}});
 const r=read(data,now,{temperatureF:80,feelsLikeF:99});
 assert.equal(r.temperature.display,'63');assert.match(r.temperature.title,/ATIS/);
 assert.equal(r.visibility.display,'2 SM');assert.match(r.visibility.title,/METAR/);
});

// Actual-temperature retention is intentionally separate from model metrics and TAF/cache expiry.
import {validateReportedTemperature,retainReportedTemperature,restoreReportedTemperature,lastTemperatureLabel} from '../app/reportedTemperature.ts';
const actualReport={celsius:17,source:'ATIS',observedAt:'2026-10-31T23:54:00.000Z',reportedAt:'2026-11-01T00:05:00.000Z'};
const retentionNow=Date.parse('2026-11-01T08:45:00Z');
function reportWeather(overrides={}) {
 return {currentOpsWeather:normalizeCurrentOpsWeather(payload({allFeedsUpdatedZ:'2026-11-01 00:05Z',atisObservedZ:'2026-10-31T23:54:00Z',atisAgeMinutes:11,tempC:17,...overrides}))};
}

test('last actual temperature retains Celsius and original source timestamps across day/month rollover',()=>{
 const report=retainReportedTemperature(null,reportWeather(),retentionNow);
 assert.deepEqual(report,actualReport);
 for(const at of [retentionNow,Date.parse('2026-11-02T02:00:00Z'),Date.parse('2027-01-01T02:00:00Z')]) {
  assert.deepEqual(validateReportedTemperature(report,at),actualReport);
  assert.deepEqual(retainReportedTemperature(report,{currentOpsWeather:null},at),actualReport);
 }
 assert.match(lastTemperatureLabel(report,retentionNow),/LAST ATIS 312354Z.*531M OLD.*STALE/);
 assert.equal(Math.round(report.celsius*9/5+32),63);
});

test('retention never borrows model, feels-like, or default zero and accepts actual zero/negative readings',()=>{
 const modelOnly={temperatureF:84,feelsLikeF:99,currentOpsWeather:undefined};
 assert.equal(retainReportedTemperature(null,modelOnly,retentionNow),null);
 assert.deepEqual(retainReportedTemperature(actualReport,modelOnly,retentionNow),actualReport);
 for(const [tempC,fahrenheit] of [[0,32],[-10,14],[-40,-40],[17,63]]) {
  const r=retainReportedTemperature(null,reportWeather({tempC}),retentionNow);
  assert.equal(r.celsius,tempC);assert.equal(Math.round(r.celsius*9/5+32),fahrenheit);
 }
 for(const tempC of [undefined,null,'17',NaN,Infinity,80,-101]) assert.equal(retainReportedTemperature(null,reportWeather({tempC}),retentionNow),null);
});

test('newer actual report replaces retained reading, older reports do not roll it back, same-time correction is allowed',()=>{
 const newer=reportWeather({allFeedsUpdatedZ:'2026-11-01 08:40Z',atisObservedZ:'2026-11-01T08:30:00Z',tempC:18});
 const r=retainReportedTemperature(actualReport,newer,retentionNow);
 assert.equal(r.celsius,18);assert.equal(r.observedAt,'2026-11-01T08:30:00.000Z');
 assert.deepEqual(retainReportedTemperature(r,reportWeather({tempC:0}),retentionNow),r);
 const corrected=retainReportedTemperature(r,reportWeather({allFeedsUpdatedZ:'2026-11-01 08:42Z',atisObservedZ:'2026-11-01T08:30:00Z',tempC:19}),retentionNow);
 assert.equal(corrected.celsius,19);assert.equal(corrected.observedAt,r.observedAt);
});

test('last actual report restores independently of expired TAF/full cache and calendar rollover',()=>{
 for(const version of [1,2,3,4]) {
  const raw=JSON.stringify({version,savedAtIso:'2026-11-01T00:06:00Z',weather:{lastReportedTemperature:actualReport,tafValidEndIso:'2026-11-01T01:00:00Z'}});
  assert.deepEqual(restoreReportedTemperature(raw,retentionNow),actualReport);
 }
 const legacy=JSON.stringify({version:4,savedAtIso:'2026-11-01T00:06:00Z',weather:reportWeather()});
 assert.deepEqual(restoreReportedTemperature(legacy,retentionNow),actualReport);
 const noActual=JSON.stringify({version:4,savedAtIso:'2026-11-01T00:06:00Z',weather:{temperatureF:84,feelsLikeF:99}});
 assert.equal(restoreReportedTemperature(noActual,retentionNow),null);
 for(const raw of [null,'{bad}',JSON.stringify({version:99,savedAtIso:'2026-11-01T00:06:00Z',weather:{lastReportedTemperature:actualReport}}),JSON.stringify({version:4,savedAtIso:'2026-11-02T00:06:00Z',weather:{lastReportedTemperature:actualReport}})]) assert.equal(restoreReportedTemperature(raw,retentionNow),null);
});

test('retained report rejects malformed dates, untrusted sources, future observations and nonfinite now',()=>{
 for(const change of [{source:'MODEL'},{source:'UNKNOWN'},{celsius:null},{celsius:'17'},{celsius:NaN},{celsius:Infinity},{observedAt:'2026-02-30T23:54:00Z'},{reportedAt:'2026-02-30T23:54:00Z'},{observedAt:'2026-11-01T00:54:00'},{observedAt:'bad'},{reportedAt:'bad'},{observedAt:'2026-11-02T00:00:00Z'},{reportedAt:'2026-11-02T00:00:00Z'},{observedAt:'2026-11-01T00:11:00Z'}]) assert.equal(validateReportedTemperature({...actualReport,...change},retentionNow),null,JSON.stringify(change));
 for(const at of [NaN,Infinity,-Infinity]) assert.equal(validateReportedTemperature(actualReport,at),null,String(at));
});

test('weather merge retains only the actual report on feed failure then updates it on recovery',()=>{
 const flags={metarValid:false,tafValid:false,modelValid:true,windValid:false,feedReached:false};
 const prior={...weather(),lastReportedTemperature:actualReport,forecast:[],birdRisk:'LOW'};
 const incoming={...weather(),temperatureF:84,feelsLikeF:99,forecast:[],birdRisk:'LOW',lastRefreshAttemptIso:'2026-11-01T08:45:00Z'};
 const failed=mergeWeather(prior,{weather:incoming,...flags});
 assert.deepEqual(failed.lastReportedTemperature,actualReport);assert.equal(failed.currentOpsWeather,null);
 const recovered=mergeWeather(failed,{weather:{...incoming,...reportWeather({allFeedsUpdatedZ:'2026-11-01 08:40Z',atisObservedZ:'2026-11-01T08:30:00Z',tempC:18})},...flags,feedReached:true});
 assert.equal(recovered.lastReportedTemperature.celsius,18);
});

test('display uses retained actual temperature even without a canonical snapshot and does not convert twice',()=>{
 const page=readFileSync(new URL('../app/page.tsx',import.meta.url),'utf8');
 const expression=page.match(/<strong className="current-temperature"[^>]*>\{([^\n]+?)\}°<small>/)?.[1];
 assert.ok(expression,'actual temperature rendering expression is present');
 const render=new Function('currentReadings','retainedTemperature','currentPresentation','metarState','weather',`return (${expression});`);
 for(const usesOps of [true,false]) for(const metarState of ['CURRENT','STALE','UNAVAILABLE']) {
  const display=render({usesOps,temperature:null},actualReport,{simulated:false},metarState,{temperatureF:84,feelsLikeF:99});
  assert.equal(String(display),'63',`${usesOps}/${metarState}`);
 }
 assert.equal(String(render({usesOps:true,temperature:{display:'66'}},actualReport,{simulated:false},'CURRENT',{temperatureF:84,feelsLikeF:99})),'66');
 assert.equal(String(render({usesOps:true,temperature:null},null,{simulated:false},'UNAVAILABLE',{temperatureF:84,feelsLikeF:99})),'--');
});

test('cold start can retain a structurally valid stale/last-good actual report without inventing a current reading',()=>{
 for(const status of ['OK','WARN_SOURCE','STALE_SOURCE','USED_LAST_GOOD','STALE']) {
  const w=reportWeather({atisFetchStatus:status,atisSourceIsCurrent:false,lastKnownGoodUsed:{atis:true},atisAgeMinutes:531});
  assert.deepEqual(retainReportedTemperature(null,w,retentionNow),actualReport,status);
  assert.equal(resolveCurrentWeatherReadings({...w,requestStatus:'IDLE',feedStatus:'DEGRADED'},retentionNow).temperature,null);
 }
 for(const atisFetchStatus of ['ERROR','UNKNOWN','',undefined]) assert.equal(retainReportedTemperature(null,reportWeather({atisFetchStatus}),retentionNow),null);
 for(const atisAgeMinutes of [-1,'11',NaN,Infinity]) assert.equal(retainReportedTemperature(null,reportWeather({atisAgeMinutes}),retentionNow),null,String(atisAgeMinutes));
});

test('current ceiling and visibility each earn only their own restriction color',()=>{
 const show=(metric,value,qualifier)=>restrictiveReading(metric,value,qualifier);
 assert.deepEqual(show('visibility',3),{category:'MVFR',color:'#60a5fa'});
 assert.deepEqual(show('ceiling',800),{category:'IFR',color:'#f87171'});
 assert.deepEqual(show('ceiling',400),{category:'LIFR',color:'#ff33ff'});
 assert.equal(show('visibility',6),null);
 assert.equal(show('ceiling',3500),null);
 assert.equal(show('visibility',null),null);
 assert.equal(show('ceiling',null),null);
 assert.equal(show('visibility',3,'M').category,'IFR');
 assert.equal(show('visibility',5,'P'),null);
});
