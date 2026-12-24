import assert from 'node:assert/strict';
import test from 'node:test';
import { buildFutureWxEvents, futureWxLabel, futureWxTime, futureWxMetrics } from '../app/futureWxEvents.ts';
import { parseStructuredTaf } from '../app/aviationWeatherPriority.ts';
import { parseForecastWindToken, resolveForecastWind } from '../app/forecastWind.ts';
import { futureWxTimeline } from '../app/tafHandoff.ts';

const now=(s='2026-12-03T03:00Z')=>Date.parse(s);
const talk=(body,time,observed)=>{
  const n=now(time);
  return buildFutureWxEvents(parseStructuredTaf('TAF KMEM 022337Z 0300/0406 '+body,new Date(n)),n,observed);
};
const base='16006KT P6SM SKC';
const actual='16006KT P6SM BKN250 FM031500 15010KT P6SM BKN100 FM031900 15010KT 5SM -SHRA OVC070 FM040000 17014G22KT 5SM -SHRA OVC030 PROB30 0400/0406 4SM TSRA OVC015CB';

test('approved KMEM example keeps showers, gusty showers and conditional thunderstorms chronologically',()=>{
  const {rows}=talk(actual);
  assert.deepEqual(rows.map(r=>r.label),['LIGHT RAIN SHOWERS','LIGHT RAIN SHOWERS','PSBL TSTMS WITH RAIN']);
  assert.deepEqual(rows.map(r=>r.codes),[['-SHRA'],['-SHRA'],['TSRA']]);
  assert.equal(rows[1].windIcon,false);
  assert.equal(rows[1].windLabel,'170 @ 14 G22 kts');
  assert.match(rows[1].detail,/CIG 3,000 FT/);
  assert.equal(rows[2].stamp,'04 DEC 00:00z–06:00z');
  assert.equal(rows[2].tone,'amber');
  assert.match(rows[2].detail,/PROB30/);
});
test('an explicit dry FM never inherits the rain icon',()=>{
 const rows=talk(base+' FM031130 16008KT 5SM -SHRA BKN060 FM031730 24018G32KT P6SM SKC').rows;
 assert.equal(rows.length,2);
 assert.deepEqual(rows[1].codes,[]);
 assert.equal(rows[1].stamp,'17:30z');
 assert.equal(rows[1].windLabel,'240 @ 18 G32 kts');
});
test('gusty winds in VFR get a wind icon',()=>{
 const [row]=talk(base+' FM031730 24018G32KT P6SM SKC').rows;
 assert.equal(row.windIcon,true);
 assert.equal(row.label,'GUSTY WINDS');
});
test('the reported KMEM 19:00 local tile calls 22-kt gusts gusty winds',()=>{
 const n=Date.parse('2026-12-06T22:00Z');
 const taf='TAF KMEM 062041Z 0621/0724 22011G23KT P6SM SCT100 FM070100 27013G22KT P6SM SKC FM070400 32015G22KT P6SM BKN022 FM070800 35013G20KT P6SM BKN018 FM071300 01011KT P6SM SKC';
 const rows=buildFutureWxEvents(parseStructuredTaf(taf,new Date(n)),n,{available:true,category:'VFR',codes:[]},[],'America/Chicago').rows;
 assert.deepEqual(rows.map(r=>[r.stamp,r.label]),[['15:00L\u201319:00L','GUSTY WINDS'],['19:00L','GUSTY WINDS'],['06 DEC 22:00L–07 DEC 02:00L','MVFR CEILING + GUSTY WINDS']]);
 assert.equal(rows[1].windLabel,'270 @ 13 G22 kts');
 assert.equal(rows[0].windIcon,true);
});
test('a direction-only shift without significant wind gets no tile',()=>{
 const rows=talk('18015KT P6SM SKC FM030700 28015KT P6SM SKC',undefined,{available:true,category:'VFR',codes:[]}).rows;
 assert.deepEqual(rows.map(r=>r.label),['VFR CONTINUES']);
});
test('high sustained winds get their own label, and a later turn gets its own exact interval',()=>{
 const rows=talk(base+' FM030700 27025KT P6SM SKC FM031200 33025KT P6SM SKC').rows;
 assert.deepEqual(rows.map(r=>r.label),['HIGH WINDS','HIGH WINDS']);
 assert.equal(rows[0].windLabel,'270 @ 25 kts');
 assert.equal(rows[1].windLabel,'330 @ 25 kts');
 assert.equal(rows[0].until,rows[1].start);
 assert.equal(rows[0].tone,'red');
});
test('quiet VFR without an available observation is a forecast, not a claim of continuity',()=>{
 for(const body of [base,'16006KT P6SM BKN080 FM031530 15010KT P6SM BKN090']){
  const {rows,empty}=talk(body);
  assert.equal(empty,null);
  assert.equal(rows.length,1);
  assert.equal(rows[0].label,'VFR FORECAST');
  assert.equal(rows[0].detail,'No significant weather');
  assert.equal(rows[0].stamp,'03 DEC 03:00z');
  assert.equal(rows[0].stampNote,'TO 04 DEC 06:00z');
 }
});
test('mixed and thunder intensity stay readable and never rate the storm by rain intensity',()=>{
 assert.equal(futureWxLabel(['-RA','BR']),'LIGHT RAIN & MIST');
 assert.equal(futureWxLabel(['FZRAPL']),'FREEZING RAIN & ICE PELLETS');
 assert.equal(futureWxLabel(['RASN']),'RAIN & SNOW');
 assert.equal(futureWxLabel(['-TSRA']),'TSTMS WITH LIGHT RAIN');
 assert.equal(futureWxLabel(['+TSRAGR']),'TSTMS WITH HEAVY RAIN & HAIL');
});
test('the thunderstorm conditional window stays PSBL after it opens',()=>{
 const rows=talk(actual,'2026-12-04T00:30Z',{available:true,codes:['-SHRA']}).rows;
 assert.deepEqual(rows.map(r=>r.label),['LIGHT RAIN SHOWERS','PSBL TSTMS WITH RAIN']);
 assert.equal(rows[0].windLabel,'170 @ 14 G22 kts');
 assert.equal(rows[1].stamp,'00:00z\u201306:00z');
});
test('an active conditional window survives an identical reported storm',()=>{
 const rows=talk(base+' PROB30 0306/0309 2SM TSRA BKN025CB','2026-12-03T06:15Z',{available:true,codes:['TSRA']}).rows;
 assert.deepEqual(rows.map(r=>[r.probability,r.codes,r.until]),[[30,['TSRA'],now('2026-12-03T09:00Z')]]);
});
test('familiar hazards, category change, return to VFR and chronological cap',()=>{
 const rows=talk(base+' FM030530 15010KT 4SM -RA OVC008 FM030800 15010KT P6SM OVC040 FM031000 26025G55KT 1/4SM +TSRAGR OVC006CB FM031300 02012KT 1SM FZRAPL OVC006 FM031700 03010KT 1/4SM FZFG VV002').rows;
 assert.equal(rows.length,3);
 assert.deepEqual(rows.map(r=>r.tone),['red','red','red']);
 assert.match(rows[0].label,/HEAVY RAIN & HAIL/);
 assert.match(rows[1].label,/FREEZING RAIN & ICE PELLETS/);
 assert.equal(rows[2].label,'FREEZING FOG');
 assert.deepEqual(rows.map(r=>r.start),[10,13,17].map(h=>now('2026-12-03T'+h+':00Z')));
 const recover=talk('16008KT 4SM -RA OVC008 FM031700 18010KT P6SM BKN040').rows;
 assert.equal(recover.at(-1).label,'VFR FORECAST');
});
test('dates, minutes, month rollover, expired and unknown never become clear',()=>{
 assert.equal(futureWxTime(now('2026-12-31T23:30Z'),now(),now('2027-01-01T03:00Z')),'31 DEC 23:30z–01 JAN 03:00z');
 assert.equal(talk(base,'2026-12-04T06:00Z').empty,'FORECAST UNAVAILABLE');
 assert.deepEqual(talk('16006KT').rows.map(r=>[r.label,r.windLabel,r.metrics]),[['WIND','160 @ 06 kts',[]]]);
 assert.equal(talk('16006KT','2026-12-02T23:45Z').empty,'FORECAST NOT YET VALID');
});
test('wind shear is not mistaken for surface wind or buried by a routine sky change',()=>{
 const [row]=talk(base+' FM030800 16006KT P6SM SCT060 WS020/21050KT').rows;
 assert.equal(row.label,'LOW-LEVEL WIND SHEAR');
 assert.equal(row.tone,'red');
 assert.doesNotMatch(row.detail,/50 KT/);
});

test('a forecast IFR ceiling remains visible when the window is open but observed VFR persists',()=>{
 const result=talk(base+' FM030100 16006KT P6SM OVC008','2026-12-03T03:00Z',{available:true,codes:[],category:'VFR'});
 assert.equal(result.rows[0].label,'IFR CEILING');
 assert.match(result.rows[0].detail,/CIG 800 FT/);
});

test('wind uses padded speed, normal direction text, and a separated capital gust separator and kts',()=>{
 const synthetic=base+' FM031730 04009G23KT P6SM SKC FM032030 VRB12G35KT P6SM SKC';
 const {rows}=talk(synthetic);
 assert.equal(rows[0].windLabel,'040 @ 09 G23 kts');
 assert.equal(rows[1].windLabel,'VRB @ 12 G35 kts');
});

const newer='16005KT P6SM BKN250 FM031500 15010KT P6SM SCT040 BKN100 FM032000 14010KT 5SM -SHRA SCT015 OVC035 PROB30 0320/0402 3SM TSRA BR OVC015CB FM040200 14014G22KT 4SM -SHRA BR OVC009 WS020/16040KT FM040600 17015G24KT 4SM -SHRA BR OVC005 WS020/18050KT PROB30 0406/0412 2SM TSRA BR OVC005CB';
const sharedStorm={severity:'forecast',sources:['TAF'],code:'TSRA',tafGroupType:'PROB30',tafStartIso:'2026-12-03T20:00:00Z',tafEndIso:'2026-12-04T02:00:00Z'};
const fromBoard=(taf,alerts,instant='2026-12-03T07:00:00Z')=>buildFutureWxEvents(parseStructuredTaf(taf,new Date(instant)),Date.parse(instant),{available:true,codes:[]},alerts);
test('matching Board alert keeps its identity beside prevailing showers at the same time',()=>{
 const rows=fromBoard('TAF KMEM 030532Z 0306/0412 '+newer,[sharedStorm],'2026-12-03T14:00:00Z').rows;
 const storm=rows[0].chances[0];
 assert.deepEqual([rows[0].label,storm.label],['LIGHT RAIN SHOWERS','PSBL TSTMS WITH RAIN']);
 assert.ok(rows[1].shearLabel&&rows[2].shearLabel);
 assert.equal(rows[0].start,storm.start);
 assert.equal(storm.stamp,'03 DEC 20:00z–04 DEC 02:00z');
 assert.match(storm.detail,/PROB30 · MIST/);
 assert.equal(storm.tone,'amber');
 assert.equal(storm.boardTop,true);
 assert.equal(rows[0].windLabel,'140 @ 10 kts');
 assert.equal(rows[0].windSignificant,false);
 assert.equal(storm.windLabel,'');
 assert.equal(rows.length,3);
});
test('an observed or mismatched Board alert cannot replace a verified forecast row',()=>{
 const taf='TAF KMEM 030532Z 0306/0412 '+newer;
 for(const wrong of [{...sharedStorm,sources:['ATIS']},{...sharedStorm,tafEndIso:'2026-12-04T01:00:00Z'},{...sharedStorm,tafGroupType:'PROB40'}]){
   assert.ok(fromBoard(taf,[wrong],'2026-12-03T14:00:00Z').rows.every(r=>!r.boardTop));
 }
});
test('conditional wind is shown only when it is explicitly forecast',()=>{
 const taf='TAF KMEM 030532Z 0306/0412 16005KT P6SM BKN250 PROB30 0318/0322 3SM TSRA BKN015CB FM032000 22012KT P6SM SCT030';
 assert.equal(fromBoard(taf,[]).rows.find(r=>r.conditional).windLabel,'');
 assert.equal(fromBoard(taf.replace('3SM TSRA','23020G32KT 3SM TSRA'),[]).rows.find(r=>r.conditional).windLabel,'230 @ 20 G32 kts');
});

test('visible ceiling and visibility retain independent categories',()=>{
 const map=(raw,vis,cig,unl)=>futureWxMetrics(raw,vis,cig,unl).map(({kind,text,category})=>[kind,text,category]);
 assert.deepEqual(map('3SM',3,3200),[['CIG','CIG 3,200 FT','VFR'],['VIS','VIS 3 SM','MVFR']]);
 assert.deepEqual(map('4SM',4,900),[['CIG','CIG 900 FT','IFR'],['VIS','VIS 4 SM','MVFR']]);
 assert.deepEqual(map('1/4SM',.25,1700),[['CIG','CIG 1,700 FT','MVFR'],['VIS','VIS ¼ SM','LIFR']]);
 assert.deepEqual(map('P6SM',6,200),[['CIG','CIG 200 FT','LIFR'],['VIS','VIS >6 SM','VFR']]);
 assert.deepEqual(map('',null,null),[['CIG','CIG N/A','UNAVAILABLE']]);
 assert.deepEqual(map('P6SM SCT015',6,null,true),[['CIG','CIG UNL','VFR'],['VIS','VIS >6 SM','VFR']]);
 assert.deepEqual(map('CAVOK',10,null,true),[['CIG','CIG UNL','VFR'],['VIS','VIS ≥10 KM','VFR']]);
});
test('metric boundaries and qualified visibility trigger the correct color',()=>{
 assert.deepEqual(futureWxMetrics('5SM',5,3000).map(m=>m.category),['MVFR','MVFR']);
 assert.deepEqual(futureWxMetrics('1SM',1,500).map(m=>m.category),['IFR','IFR']);
 assert.deepEqual(futureWxMetrics('M1SM',1,1000).map(m=>m.category),['MVFR','LIFR']);
 assert.deepEqual(futureWxMetrics('M3SM',3,499).map(m=>m.category),['LIFR','IFR']);
 assert.deepEqual(futureWxMetrics('P5SM',5,3001).map(m=>m.category),['VFR','VFR']);
});
test('hazard rows distinguish unavailable and unlimited ceilings',()=>{
 assert.match(talk(base+' FM031430 14008KT 1/2SM FG VV///').rows[0].detail,/CIG N\/A · VIS ½ SM/);
 assert.match(talk(base+' PROB30 0318/0322 3SM TSRA').rows[0].detail,/CIG UNL · VIS 3 SM/);
});

test('a distant Board hazard loses alert pinning but remains in the forecast',()=>{
 const taf='TAF KMEM 030532Z 0306/0412 '+newer;
 const rows=fromBoard(taf,[sharedStorm],'2026-12-03T13:59:59Z').rows;
 assert.ok(rows.flatMap(r=>[r,...r.chances??[]]).some(row=>row.codes.includes('TSRA')));
 assert.ok(rows.every(row=>!row.boardTop));
});
test('the Dec 4 planning timeline retains overnight mist and the half-mile fog window',()=>{
 const taf='TAF KMEM 041124Z 0412/0518 19006KT P6SM SCT008 OVC016 TEMPO 0412/0416 BKN008 FM041600 22011G18KT P6SM SCT015 BKN025 FM042100 21010KT P6SM BKN040 FM050000 19005KT P6SM SCT040 BKN250 FM050600 19005KT 3SM BR SCT002 TEMPO 0509/0512 1/2SM FG VV002 FM051200 22003KT P6SM BKN015';
 const mist={severity:'forecast_info',sources:['TAF'],code:'BR',tafGroupType:'FM',tafStartIso:'2026-12-05T06:00:00Z',tafEndIso:'2026-12-05T12:00:00Z'};
 const rows=fromBoard(taf,[mist],'2026-12-04T21:01:00Z').rows;
 assert.ok(rows.some(row=>row.codes.includes('BR')&&row.stamp==='05 DEC 06:00z'));
 const fog=rows.flatMap(row=>row.tempo??[]).find(row=>row.codes.includes('FG'));
 assert.ok(fog);
 assert.equal(fog.stamp,'05 DEC 09:00z–12:00z');
 assert.match(fog.detail,/VIS ½ SM/);
 assert.ok(rows.every(row=>!row.boardTop));
});

test('KMEM 16:17Z screenshot names the MVFR ceiling, not a generic weather change',()=>{
 const n=now('2026-12-04T16:17Z');
 const taf='TAF KMEM 041439Z 0415/0518 19006KT P6SM SCT008 BKN015 FM041600 22011G18KT P6SM SCT015 BKN025 FM042100 21010KT P6SM BKN040 FM050000 19005KT P6SM SCT040 BKN250 FM050600 19005KT 3SM BR SCT002 TEMPO 0509/0512 1/2SM FG VV002 FM051200 22003KT P6SM BKN015';
 const rows=buildFutureWxEvents(parseStructuredTaf(taf,new Date(n)),n,{available:true,codes:[],category:'VFR'}).rows;
 assert.deepEqual(rows.map(r=>r.label),['MVFR CEILING','MIST','MVFR CEILING']);
 assert.equal(rows[1].tempo[0].label,'FOG');
 assert.deepEqual(rows[0].metrics.map(m=>[m.text,m.category]),[['CIG 2,500 FT','MVFR'],['VIS >6 SM','VFR']]);
 assert.equal(rows[0].stamp,'16:00z–21:00z');
 assert.equal(rows[0].windLabel,'220 @ 11 G18 kts');
 assert.equal(rows[0].windIcon,false);
});
test('unnamed restrictions identify only the metrics that drive the worst category',()=>{
 assert.equal(talk(base+' FM031700 16006KT 2SM BKN020').rows[0].label,'IFR VISIBILITY');
 assert.equal(talk(base+' FM031700 16006KT 4SM BKN020').rows[0].label,'MVFR CEILING & VISIBILITY');
 assert.equal(talk('16006KT 10SM SKC FM031700 16006KT 6SM SKC').rows[0].label,'VISIBILITY CHANGE');
});

test('Dec 5 shows the quarter-mile TEMPO and prioritizes storms while retaining the VFR time',()=>{
 const taf='TAF KMEM 050903Z 0509/0612 VRB03KT 3SM BR BKN005 FM051000 25004KT 2SM BR BCFG BKN003 OVC010 TEMPO 0510/0514 1/4SM FG VV003 FM051600 17003KT P6SM SCT004 BKN015 FM051800 16005KT P6SM SCT015 BKN040 OVC200 FM060300 13007KT P6SM BKN200 PROB30 0603/0606 4SM -TSRA BKN050CB FM060700 15012G20KT 4SM TSRA SCT015CB BKN040';
 const time=now('2026-12-05T11:34Z'), tl=parseStructuredTaf(taf,new Date(time));
 const {rows,recoveryStatus}=buildFutureWxEvents(tl,time,{available:true,codes:['BR','BCFG'],category:'LIFR'});
 assert.deepEqual(rows.map(r=>r.label),['MIST & PATCHES OF FOG','PSBL TSTMS WITH LIGHT RAIN','TSTMS WITH RAIN']);
 assert.equal(recoveryStatus,'VFR FORECAST 18:00z');
 const [fog]=rows;
 const earlier=parseStructuredTaf(taf.split(' PROB30')[0],new Date(time));
 const [,mvfr,vfr]=buildFutureWxEvents(earlier,time,{available:true,codes:['BR','BCFG'],category:'LIFR'}).rows;
 assert.equal(mvfr.label,'MVFR EXPECTED');
 assert.equal(vfr.label,'VFR RETURNS');
 assert.equal(fog.stamp,'10:00z–16:00z');
 assert.deepEqual(fog.metrics.map(m=>[m.text,m.category]),[['CIG 300 FT','LIFR'],['VIS 2 SM','IFR']]);
 assert.equal(fog.tempo[0].stamp,'10:00z–14:00z');
 assert.deepEqual(fog.tempo[0].metrics.map(m=>[m.text,m.category]),[['VIS ¼ SM','LIFR']]);
 assert.equal(mvfr.stamp,'16:00z');
 assert.equal(mvfr.tone,'blue');
 assert.equal(vfr.stamp,'18:00z');
 assert.equal(vfr.tone,'green');
 const stormRows=buildFutureWxEvents(tl,now('2026-12-05T18:05Z'),{available:true,codes:[],category:'VFR'}).rows;
 const [possible,storms]=stormRows;
 assert.equal(possible.probability,30);
 assert.equal(possible.stamp,'06 DEC 03:00z–06:00z');
 assert.equal(storms.stamp,'06 DEC 07:00z–12:00z');
 assert.equal(storms.windLabel,'150 @ 12 G20 kts');
 assert.deepEqual(storms.metrics.map(m=>[m.text,m.category]),[['CIG 4,000 FT','VFR'],['VIS 4 SM','MVFR']]);
 assert.ok(buildFutureWxEvents(tl,now('2026-12-05T14:00Z')).rows.every(r=>!r.tempo?.length));
});

test('Dec 5 1128Z retains active fog and nests the later thunderstorm chance without losing recovery',()=>{
 const taf='TAF KMEM 051128Z 0512/0618 25004KT 2SM BR BCFG BKN004 TEMPO 0512/0515 1/4SM FG VV003 FM051500 17003KT P6SM SCT004 SCT015 FM051700 16005KT P6SM SCT015 BKN040 OVC200 FM060100 13007KT P6SM -SHRA VCTS SCT035CB BKN200 PROB30 0602/0606 3SM -TSRA BKN035CB FM060700 15012G20KT 4SM TSRA SCT008 OVC015CB FM061700 20014G22KT P6SM SCT020';
 const time=now('2026-12-05T13:00Z'), tl=parseStructuredTaf(taf,new Date(time));
 const {rows,recoveryStatus}=buildFutureWxEvents(tl,time,{available:true,codes:['BR','BCFG'],category:'LIFR'});
 assert.equal(rows.length,3);
 const [fog,nearby,storm]=rows;
 assert.equal(fog.stamp,'12:00z–15:00z');
 assert.equal(fog.metrics[0].text,'CIG 400 FT');
 assert.equal(fog.tempo[0].metrics.find(m=>m.kind==='VIS').text,'VIS ¼ SM');
 assert.equal(recoveryStatus,'VFR FORECAST 15:00z');
 assert.equal(storm.label,'TSTMS WITH RAIN');
 assert.equal(nearby.stamp,'06 DEC 01:00z–07:00z');
 assert.deepEqual(nearby.codes,['-SHRA','VCTS']);
 assert.equal(nearby.chances[0].probability,30);
 assert.equal(nearby.chances[0].stamp,'06 DEC 02:00z–06:00z');
 assert.equal(nearby.chances[0].tone,'amber');
 const [,storms]=buildFutureWxEvents(tl,now('2026-12-05T15:30Z'),{available:true,codes:[],category:'VFR'}).rows;
 assert.equal(storms.stamp,'06 DEC 07:00z–17:00z');
 assert.equal(storms.label,'TSTMS WITH RAIN');
 assert.equal(storms.windLabel,'150 @ 12 G20 kts');
 const crossing=parseStructuredTaf(taf.replace('PROB30 0602/0606','PROB30 0602/0608'),new Date(time));
 assert.deepEqual(buildFutureWxEvents(crossing,time).rows.flatMap(row=>row.chances??[]).map(r=>r.stamp),
   ['06 DEC 02:00z\u201307:00z','06 DEC 07:00z\u201308:00z']);
});

test('Dec 5 1502Z replays the observed IFR while the VFR forecast is already valid',()=>{
 const taf='TAF KMEM 051502Z 0515/0618 25004KT 4SM BR OVC002 FM051600 17003KT P6SM SCT004 SCT015 FM051800 16005KT P6SM SCT015 BKN040 OVC200 FM060100 13007KT P6SM -SHRA VCTS SCT035CB BKN200 PROB30 0602/0606 3SM -TSRA BKN035CB FM060700 15012G20KT 4SM TSRA SCT008 OVC015CB FM061700 20014G22KT P6SM SCT020';
 const n=now('2026-12-05T16:50Z'), tl=parseStructuredTaf(taf,new Date(n));
 const observed={available:true,category:'IFR',codes:[]};
 const {rows,recoveryStatus}=buildFutureWxEvents(tl,n,observed);
 assert.equal(recoveryStatus,'VFR NOT OBSERVED · VFR FORECAST 06 DEC 17:00z');
 assert.deepEqual(rows.map(r=>r.stamp),['06 DEC 01:00z–07:00z','06 DEC 07:00z–17:00z']);
 assert.ok(rows.every(r=>!r.recoveryCategory));
 const confirmed=buildFutureWxEvents(tl,now('2026-12-05T18:10Z'),{...observed,category:'VFR'});
 assert.deepEqual(confirmed.rows.map(r=>r.stamp),[...rows.map(r=>r.stamp),'06 DEC 17:00z']);
 assert.equal(confirmed.rows[2].label,'TSTMS END');
 assert.equal(confirmed.recoveryStatus,undefined);
 assert.equal(buildFutureWxEvents(tl,n,{...observed,available:false}).recoveryStatus,undefined);
});

test('already-valid improvements have no new ETA, and conditional recovery is not a prevailing forecast',()=>{
 const observed={available:true,category:'LIFR',codes:[]};
 const n='2026-12-03T04:00Z';
 assert.equal(talk('16006KT P6SM BKN015',n,observed).recoveryStatus,'MVFR NOT OBSERVED · NO NEW VFR ETA');
 assert.equal(talk('16006KT P6SM BKN006',n,observed).recoveryStatus,'IFR NOT OBSERVED · NO NEW VFR ETA');
 const temporary=talk('16006KT 1/4SM OVC003 TEMPO 0305/0307 P6SM SKC',n,observed);
 assert.deepEqual(temporary.rows.map(r=>[r.label,r.conditional,r.recoveryCategory]),
   [['LIFR CEILING & VISIBILITY',false,undefined],['VFR FORECAST',true,undefined]]);
 assert.equal(temporary.recoveryStatus,'NO VFR ETA');
 assert.match(talk('16006KT 2SM OVC008 FM030900 15008KT P6SM -RA BKN060',n,observed).rows.at(-1).detail,/VFR RETURNS/);
 const missedVfr=talk('16006KT P6SM SKC',n,observed);
 assert.equal(missedVfr.recoveryStatus,'VFR NOT OBSERVED · NO NEW VFR ETA');
 assert.deepEqual(missedVfr.rows.map(r=>[r.label,r.recoveryCategory]),[['VFR FORECAST',undefined]]);
});

test('Dec 5 22:31Z screenshot: correct neutral mismatch and three chronologically ordered storm tiles',()=>{
 const taf='TAF KMEM 051739Z 0518/0624 17005KT P6SM OVC040 FM060100 13006KT P6SM -SHRA VCTS SCT035CB BKN200 PROB30 0602/0606 3SM -TSRA BKN035CB FM060700 16012G20KT 5SM -TSRA SCT008 OVC015CB FM061700 21014G22KT P6SM OVC020';
 const n=now('2026-12-05T22:31Z');
 const {rows,recoveryStatus}=buildFutureWxEvents(parseStructuredTaf(taf,new Date(n)),n,{available:true,category:'MVFR',codes:[]});
 assert.equal(recoveryStatus,'VFR NOT OBSERVED · NO NEW VFR ETA');
 assert.deepEqual(rows.map(r=>r.stamp),['06 DEC 01:00z–07:00z','06 DEC 07:00z–17:00z','06 DEC 17:00z']);
 assert.equal(rows[0].chances[0].probability,30);
 assert.equal(rows[2].label,'TSTMS END · MVFR CEILING');
 assert.match(rows[2].detail,/CIG 2,000 FT/);
 assert.ok(rows.every(r=>r.tone!=='green'));
});

test('display the first real step and VFR ETA without dropping the active hazard',()=>{
 const n='2026-12-03T03:10Z', obs={available:true,category:'LIFR',codes:[]};
 const {rows,recoveryStatus}=talk('16006KT 1/4SM FG VV002 FM030600 16006KT 2SM OVC006 FM031100 16006KT 4SM BR OVC015 FM031500 16006KT P6SM SCT030',n,obs);
 assert.deepEqual(rows.map(r=>r.recoveryCategory),[undefined,'IFR','VFR']);
 assert.deepEqual(rows.map(r=>r.stamp),['00:00z–06:00z','06:00z','15:00z']);
 assert.equal(recoveryStatus,undefined);
});

test('no VFR tile when observed VFR, with later restrictions still on the timeline',()=>{
 const taf='16006KT 2SM OVC008 FM030400 16006KT P6SM SKC FM030500 16006KT P6SM SCT015 TEMPO 0306/0308 3SM BR BKN018 FM031000 16006KT 4SM -SHRA BKN020 FM031700 16006KT P6SM SCT040';
 const rows=talk(taf,'2026-12-03T05:30Z',{available:true,category:'VFR',codes:[]}).rows;
 assert.deepEqual(rows.map(r=>r.stamp),['06:00z–08:00z','10:00z']);
 assert.equal(rows[0].conditional,true);
});

test('observed VFR gets a single quiet tile, but genuine hazards replace it',()=>{
 const obs={available:true,category:'VFR',codes:[]};
 assert.deepEqual(talk(base,undefined,obs).rows.map(r=>[r.label,r.tone,r.quietSummary]),[['VFR CONTINUES','green',true]]);
 const rows=talk(base+' FM030400 16006KT 3SM BR BKN018 FM030700 17014G28KT P6SM BKN070',undefined,obs).rows;
 assert.equal(rows.at(-1).label,'GUSTY WINDS');
 assert.doesNotMatch(rows.at(-1).detail,/VFR (?:FORECAST|RETURNS)/);
});

test('quiet forecast uses a Memphis range through expiration, with the ending local date',()=>{
 const n=now('2026-12-09T00:30Z');
 const taf=parseStructuredTaf('TAF KMEM 082334Z 0900/0912 16006KT P6SM SCT075 FM090400 22006KT P6SM SCT090',new Date(n));
 const obs={available:true,category:'VFR',codes:[]};
 const {rows:[r]}=buildFutureWxEvents(taf,n,obs,[],'America/Chicago');
 assert.equal(r.stamp,'08 DEC 18:30L');
 assert.equal(r.stampNote,'TO 09 DEC 06:00L');
 assert.equal(r.until,now('2026-12-09T12:00Z'));
 assert.equal(r.start,n);
 assert.equal(buildFutureWxEvents(taf,r.until,obs).empty,'FORECAST UNAVAILABLE');
 const withGap={...taf,prevailing:[taf.prevailing[0]]};
 assert.deepEqual(buildFutureWxEvents(withGap,n,obs).rows.map(r=>[r.label,r.until]),[['VFR CONTINUES',now('2026-12-09T04:00Z')]]);
});

test('quiet 30-hour KMEM TAF runs to Memphis midnight, not 24 hours ahead',()=>{
 const n=now('2026-12-08T00:56Z');
 const obs={available:true,category:'VFR',codes:[]};
 const taf='TAF KMEM 072320Z 0800/0906 02004KT P6SM SKC FM081500 03004KT P6SM SCT250 FM090000 06004KT P6SM BKN250';
 const preview=(tail='')=>buildFutureWxEvents(parseStructuredTaf(taf+tail,new Date(n)),n,obs,[],'America/Chicago').rows[0];
 assert.equal(preview().stamp,'07 DEC 18:56L');
 assert.equal(preview().stampNote,'TO 09 DEC 00:00L');
 assert.equal(preview().until,now('2026-12-09T06:00Z'));
 assert.equal(preview(' PROB30 0903/0906 3SM TSRA').until,n+24*3600000);
 assert.equal(preview(' FM090200 06004KT 2SM BR OVC008').until,n+24*3600000);
});

test('0255Z KMEM TAF uses validity end, not FM090000 or a rolling 24 hours',()=>{
 const n=now('2026-12-08T03:28Z');
 const taf=parseStructuredTaf('TAF KMEM 080255Z 0803/0906 02004KT P6SM SKC FM081500 03004KT P6SM SCT250 FM090000 06004KT P6SM BKN250',new Date(n));
 const obs={available:true,category:'VFR',codes:[]};
 const get=(t)=>buildFutureWxEvents(taf,t,obs,[],'America/Chicago').rows[0];
 const r=get(n);
 assert.equal(r.stamp,'07 DEC 21:28L');
 assert.equal(r.stampNote,'TO 09 DEC 00:00L');
 assert.equal(r.until,now('2026-12-09T06:00Z'));
 assert.equal(get(n+60000).until,r.until);
});

test('quiet tile cannot hide tempo, probability, or shear; a missed VFR forecast stays labeled forecast',()=>{
 const obs={available:true,category:'VFR',codes:[]};
 for(const [tail,headline] of [
   [' TEMPO 0306/0308 BKN008','IFR CEILING'],
   [' PROB30 0306/0308 P6SM VCTS','PSBL TSTMS IN THE VICINITY'],
   [' WS020/25045KT','LOW-LEVEL WIND SHEAR']]){
  const {rows}=talk(base+tail,undefined,obs);
  assert.ok(rows.some(r=>r.label===headline),tail+': '+rows.map(r=>r.label));
  assert.ok(rows.every(r=>!r.quietSummary));
 }
 const lower=talk(base,undefined,{...obs,category:'IFR'});
 assert.match(lower.recoveryStatus,/VFR NOT OBSERVED/);
 assert.deepEqual(lower.rows.map(r=>[r.label,r.quietSummary]),[['VFR FORECAST',true]]);
 assert.equal(talk(base+' PROB30 0403/0406 3SM TSRA',undefined,obs).rows[0].label,'VFR CONTINUES');
});

const dec17GustTaf='TAF KMEM 171728Z 1718/1824 30011G20KT P6SM SCT025 SCT040 TEMPO 1718/1719 BKN027 FM172100 31009KT P6SM FEW060 FM180000 33005KT P6SM SKC FM180400 04004KT P6SM SKC';
const dec17Mvfr={available:true,category:'MVFR',codes:[],wind:parseForecastWindToken('32011G19KT')};
const dec17GustEvents=(time='2026-12-17T18:39Z',raw=dec17GustTaf,observed=dec17Mvfr)=>{
 const n=now(time);
 return buildFutureWxEvents(parseStructuredTaf(raw,new Date(n)),n,observed,[],'America/Chicago');
};

test('Dec 17 18:39Z: show VFR forecast at the active TEMPO end alongside the remaining gusts',()=>{
 const result=dec17GustEvents();
 assert.equal(result.recoveryStatus,'VFR NOT OBSERVED');
 assert.deepEqual(result.rows.map(r=>[r.stamp,r.label,r.windLabel,r.recoveryCategory]),[
  ['12:00L–15:00L','GUSTY WINDS','300 @ 11 G20 kts',undefined],
  ['13:00L','VFR FORECAST',undefined,undefined],
 ]);
 const outlook=result.rows[1];
 assert.equal(outlook.start,now('2026-12-17T19:00Z'));
 assert.equal(outlook.until,result.rows[0].until);
 assert.equal(outlook.detail,'CIG UNL · VIS >6 SM');
 assert.equal(outlook.theme,'partly-cloudy');
 assert.equal(outlook.quietSummary,undefined);
 assert.equal(dec17GustEvents('2026-12-17T18:59Z').rows[1].start,outlook.start);
 const atEnd=dec17GustEvents('2026-12-17T19:00Z');
 assert.deepEqual(atEnd.rows.map(r=>r.label),['GUSTY WINDS']);
 assert.equal(atEnd.recoveryStatus,'VFR NOT OBSERVED · NO NEW VFR ETA');
 const observedVfr=dec17GustEvents(undefined,undefined,{...dec17Mvfr,category:'VFR'});
 assert.deepEqual(observedVfr.rows.map(r=>r.label),['GUSTY WINDS']);
 assert.deepEqual(observedVfr.rows[0].tempo.map(t=>[t.label,t.stamp]),[['MVFR CEILING','12:00L\u201313:00L']]);
 assert.equal(observedVfr.recoveryStatus,undefined);
});

test('a TEMPO end only previews VFR with a prevailing VFR forecast and no overlapping restriction',()=>{
 const extra=(group)=>dec17GustEvents(undefined,dec17GustTaf.replace('FM172100',group+' FM172100'));
 const withLaterTempo=extra('TEMPO 1718/1720 BKN010');
 assert.equal(withLaterTempo.rows.find(r=>r.label==='VFR FORECAST')?.start,now('2026-12-17T20:00Z'));
 for(const group of ['PROB30 1719/1720 BKN008','PROB30 1719/1720 P6SM TSRA SCT040CB','TEMPO 1719/1720 4SM','FM171900 33005KT P6SM BKN015']){
  assert.ok(extra(group).rows.every(r=>r.label!=='VFR FORECAST'),group);
 }
 const chanceOnly=dec17GustEvents(undefined,dec17GustTaf.replace('TEMPO','PROB30 TEMPO'));
 assert.ok(chanceOnly.rows.every(r=>r.label!=='VFR FORECAST'));
 const brokenVfr=dec17GustEvents(undefined,dec17GustTaf.replace('SCT025 SCT040','BKN040'));
 assert.equal(brokenVfr.rows.find(r=>r.label==='VFR FORECAST')?.theme,'overcast');
});

test('a forecast at a TEMPO boundary does not displace ranked forecast events',()=>{
 const taf=dec17GustTaf.replace('33005KT P6SM SKC','33005KT 3SM -RA OVC008')
  .replace('04004KT P6SM SKC','04004KT 1SM +SN VV002');
 const result=dec17GustEvents(undefined,taf);
 assert.deepEqual(result.rows.map(r=>r.label),['GUSTY WINDS','LIGHT RAIN','HEAVY SNOW']);
 assert.equal(result.recoveryStatus,'VFR NOT OBSERVED · NO NEW VFR ETA');
});

test('Dec 17 21:04Z: observed MVFR gets the already-valid VFR forecast through TAF expiry',()=>{
 const raw='TAF KMEM 172050Z 1721/1824 31009KT P6SM FEW030 BKN060 FM180000 33005KT P6SM SKC FM180400 04004KT P6SM SKC';
 const n=now('2026-12-17T21:04Z');
 const observed={available:true,category:'MVFR',codes:[]};
 const timeline=parseStructuredTaf(raw,new Date(n));
 const render=(at=n,obs=observed,taf=timeline)=>buildFutureWxEvents(taf,at,obs,[],'America/Chicago');
 const result=render();
 assert.equal(result.recoveryStatus,'VFR NOT OBSERVED · NO NEW VFR ETA');
 assert.deepEqual(result.rows.map(r=>[r.label,r.stamp,r.stampNote,r.until,r.recoveryCategory]),[
  ['VFR FORECAST','17 DEC 15:00L','TO 18 DEC 18:00L',now('2026-12-19T00:00Z'),undefined],
 ]);
 assert.equal(render(n+60000).rows[0].start,now('2026-12-17T21:00Z'));
 assert.equal(render(n,{...observed,category:'VFR'}).rows[0].label,'VFR CONTINUES');
 assert.deepEqual(render(now('2026-12-19T00:00Z')),{rows:[],empty:'FORECAST UNAVAILABLE'});
 const lateHazard=parseStructuredTaf(raw+' PROB30 1822/1824 3SM TSRA BKN008CB',new Date(n));
 assert.deepEqual(render(n,observed,lateHazard).rows.map(r=>[r.label,r.until]),[['VFR FORECAST',n+24*3600000]]);
 const earlyHazard=parseStructuredTaf(raw.replace('FM180000','PROB30 1721/1722 3SM TSRA BKN008CB FM180000'),new Date(n));
 const afterHazard=now('2026-12-17T22:04Z');
 assert.equal(render(afterHazard,observed,earlyHazard).rows[0].start,afterHazard);
});

test('observed rain or gusts cannot cancel an active forecast or override a quiet TAF',()=>{
 const obs={available:true,category:'VFR',codes:['-RA']};
 assert.deepEqual(talk('16006KT P6SM -RA BKN080',undefined,obs).rows.map(r=>r.label),['LIGHT RAIN']);
 const wind=resolveForecastWind(parseStructuredTaf('TAF KMEM 022337Z 0300/0406 16018G25KT P6SM SKC',new Date(now())).windPeriods,now());
 assert.ok(wind);
 assert.deepEqual(talk('16018G25KT P6SM SKC',undefined,{...obs,codes:[],wind}).rows.map(r=>r.windLabel),['160 @ 18 G25 kts']);
 assert.deepEqual(talk(base,undefined,{...obs,codes:[],wind}).rows.map(r=>r.label),['VFR CONTINUES']);
});

test('with below-VFR observations, the next VFR return remains within the chronological three-tile cap',()=>{
 const taf='16006KT 1/2SM FG OVC003 FM030400 16006KT 2SM -RA OVC008 FM030500 19012G22KT 3SM -RA BKN018 FM030600 16006KT 2SM -SN OVC007 FM030700 16006KT P6SM SCT040';
 const rows=talk(taf,undefined,{available:true,category:'LIFR',codes:['FG']}).rows;
 assert.equal(rows.length,3);
 assert.equal(rows.at(-1).label,'VFR RETURNS');
 assert.deepEqual(rows.map(r=>r.stamp),['00:00z\u201304:00z','04:00z','07:00z']);
});

test('Dec 5 1739Z puts storm ending and remaining MVFR ceiling ahead of the wind shift',()=>{
 const taf='TAF KMEM 051739Z 0518/0624 17005KT P6SM OVC040 FM060100 13006KT P6SM -SHRA VCTS SCT035CB BKN200 PROB30 0602/0606 3SM -TSRA BKN035CB FM060700 16012G20KT 5SM -TSRA SCT008 OVC015CB FM061700 21014G22KT P6SM OVC020';
 const n=now('2026-12-05T19:07Z');
 const rows=buildFutureWxEvents(parseStructuredTaf(taf,new Date(n)),n,{available:true,category:'VFR',codes:[]}).rows;
 assert.equal(rows.length,3);
 assert.equal(rows[2].label,'TSTMS END · MVFR CEILING');
 assert.equal(rows[2].windLabel,'210 @ 14 G22 kts');
 assert.equal(rows[2].stamp,'06 DEC 17:00z');
 assert.match(rows[2].detail,/CIG 2,000 FT/);
 assert.equal(rows[2].tone,'blue');
 assert.equal(rows[2].windIcon,false);
});

test('storm end matters without a wind shift and is withheld while an overlay storm continues',()=>{
 const before='16006KT P6SM -TSRA OVC015CB FM030800 16006KT P6SM OVC018';
 assert.equal(talk(before).rows.at(-1).label,'TSTMS END · MVFR CEILING');
 const crossing='16006KT 4SM -TSRA OVC015CB FM030800 16006KT P6SM OVC018 TEMPO 0307/0309 2SM TSRA OVC012CB';
 assert.ok(talk(crossing).rows.every(row=>!row.label.includes('TSTMS END')));
});

test('wind shear identifies aloft wind separately and changes with each FM group',()=>{
 const {rows}=talk('14010KT P6SM OVC035 FM030400 14010KT P6SM OVC035 WS020/17045KT FM030900 14010KT P6SM OVC035 WS020/19050KT FM031700 14010KT P6SM OVC035');
 assert.deepEqual(rows.map(r=>[r.stamp,r.label,r.windLabel,r.shearLabel]),[
  ['04:00z–09:00z','LOW-LEVEL WIND SHEAR','140 @ 10 kts','170 @ 45 kts at 2,000 ft AGL'],
  ['09:00z–17:00z','LOW-LEVEL WIND SHEAR','140 @ 10 kts','190 @ 50 kts at 2,000 ft AGL']]);
});

const dec16ShearTaf='TAF KMEM 161131Z 1612/1718 17004KT P6SM SKC FM161600 18010G16KT P6SM SKC FM170300 17011G20KT P6SM FEW250 WS020/19045KT FM170600 18015G22KT P6SM SCT035 BKN050 WS020/21045KT FM171000 23012G20KT P6SM BKN035';
const dec16Rows=(raw=dec16ShearTaf)=>{
 const t=now('2026-12-16T12:35Z');
 return buildFutureWxEvents(parseStructuredTaf(raw,new Date(t)),t,{available:true,category:'VFR',codes:[]},[],'America/Chicago').rows;
};

test('the Dec 16 KMEM forecast uses the open slot for gusts after the two shear windows',()=>{
 const rows=dec16Rows();
 assert.deepEqual(rows.map(r=>[r.stamp,r.label,r.windLabel,r.shearLabel]),[
   ['16 DEC 21:00L–17 DEC 00:00L','LOW-LEVEL WIND SHEAR','170 @ 11 G20 kts','190 @ 45 kts at 2,000 ft AGL'],
   ['17 DEC 00:00L–04:00L','LOW-LEVEL WIND SHEAR','180 @ 15 G22 kts','210 @ 45 kts at 2,000 ft AGL'],
   ['17 DEC 04:00L–12:00L','GUSTY WINDS','230 @ 12 G20 kts',undefined],
 ]);
 assert.equal(rows[2].windIcon,true);
 assert.equal(rows[2].tone,'amber');
});

test('minor gusts use only spare capacity and preserve exact forecast speeds',()=>{
 const full=dec16Rows(dec16ShearTaf+' FM171200 23012G20KT 2SM -RA BKN008');
 assert.deepEqual(full.map(r=>r.label),['LOW-LEVEL WIND SHEAR','LOW-LEVEL WIND SHEAR','LIGHT RAIN']);
 const weaker=dec16Rows(dec16ShearTaf.replace('23012G20KT','23012G19KT'));
 assert.deepEqual(weaker.map(r=>r.label),['GUSTY WINDS','LOW-LEVEL WIND SHEAR','LOW-LEVEL WIND SHEAR']);
 assert.equal(weaker[0].windLabel,'180 @ 10 G16 kts');
 assert.equal(weaker[0].windSignificant,false);
});

test('Dec 6 KMEM forecast keeps both shear windows and a wind-free PROB30 inside the first one',()=>{
 const t='2026-12-06T02:20:00Z';
 const raw='TAF KMEM 060147Z 0602/0706 20005KT 6SM -SHRA BKN025 OVC040 FM060400 14010KT 6SM -SHRA SCT015 OVC035 WS020/17045KT PROB30 0605/0609 4SM TSRA BKN015CB FM060900 18014G24KT 3SM TSRA BKN008 OVC015CB WS020/19050KT FM061700 21014G25KT P6SM OVC018 FM062300 24013G21KT P6SM SCT025 FM070300 28010KT P6SM BKN025';
 const timeline=parseStructuredTaf(raw,new Date(t));
 const {rows}=buildFutureWxEvents(timeline,Date.parse(t),{available:true,category:'VFR',codes:['RA','BR']});
 assert.equal(rows.length,3);
 assert.deepEqual(rows.slice(1).map(r=>[r.stamp,r.windLabel,r.shearLabel]),[
   ['04:00z–09:00z','140 @ 10 kts','170 @ 45 kts at 2,000 ft AGL'],
   ['09:00z–17:00z','180 @ 14 G24 kts','190 @ 50 kts at 2,000 ft AGL'],
 ]);
 assert.equal(rows[1].chances[0].stamp,'05:00z–09:00z');
 assert.equal(rows[1].chances[0].windLabel,'');
 assert.equal(rows[1].chances[0].shearLabel,undefined);
});

test('Memphis wall time uses local dates, not UTC dates, and handles both DST transitions', () => {
 const local=(start,current,end)=>futureWxTime(now(start),now(current),end?now(end):undefined,'America/Chicago');
 assert.equal(local('2026-12-06T04:00Z','2026-12-05T22:00Z','2026-12-06T05:00Z'),'22:00L–23:00L');
 assert.equal(local('2026-12-06T05:30Z','2026-12-06T04:00Z','2026-12-06T06:30Z'),'05 DEC 23:30L–06 DEC 00:30L');
 assert.equal(local('2026-07-01T12:00Z','2026-07-01T10:00Z'),'07:00L');
 assert.equal(local('2026-03-08T07:59Z','2026-03-08T07:00Z','2026-03-08T08:00Z'),'01:59 CST–03:00 CDT');
 assert.equal(local('2026-11-01T06:30Z','2026-11-01T05:00Z','2026-11-01T07:30Z'),'01:30 CDT–01:30 CST');
});

test('Dec 6 KMEM TAF shows shear in Memphis time and clears it at the replacing FM group', () => {
 const taf='TAF KMEM 060856Z 0609/0712 17014G24KT 6SM -RA BR SCT009 BKN040 WS020/19045KT FM061000 20015G26KT 3SM TSRA BKN008CB OVC015CB FM061300 21018G28KT P6SM OVC018 FM062300 24013G21KT P6SM SCT025 FM070500 28012KT P6SM BKN025 FM070800 33010KT P6SM BKN020';
 const read=(time)=>buildFutureWxEvents(parseStructuredTaf(taf,new Date(time)),now(time),{available:true,codes:[],category:'MVFR'},[],'America/Chicago').rows;
 const active=read('2026-12-06T09:59:59Z').find(row=>row.shearLabel);
 assert.equal(active?.stamp,'03:00L–04:00L');
 assert.equal(active?.windLabel,'170 @ 14 G24 kts');
 assert.equal(active?.shearLabel,'190 @ 45 kts at 2,000 ft AGL');
 assert.ok(read('2026-12-06T10:00Z').every(row=>!row.shearLabel));
});

test('KMEM early TAF handoff keeps VFR, then switches to the new expiry on time',()=>{
 const prior={raw:'TAF KMEM 080520Z 0806/0912 03003KT P6SM SKC FM090000 04005KT P6SM FEW150',issueIso:'2026-12-08T05:20Z'};
 const next={raw:'TAF KMEM 081136Z 0812/0918 35003KT P6SM SCT250 FM090300 VRB03KT P6SM BKN100',issueIso:'2026-12-08T11:36Z'};
 const obs={available:true,category:'VFR',codes:[]};
 const rows=(t,a=prior,product=next)=>buildFutureWxEvents(futureWxTimeline(product,a,now(t)),now(t),obs,[],'America/Chicago').rows;
 const [before]=rows('2026-12-08T11:48Z');
 assert.equal(before.label,'VFR CONTINUES');
 assert.equal(before.stamp,'08 DEC 05:48L');
 assert.equal(before.stampNote,'TO 09 DEC 12:00L');
 const [cold]=rows('2026-12-08T11:48Z',null);
 assert.equal(cold.label,'VFR FORECAST');
 assert.equal(cold.stamp,'08 DEC 06:00L');
 const [at]=rows('2026-12-08T12:00Z');
 assert.equal(at.label,'VFR CONTINUES');
 assert.equal(at.stamp,'08 DEC 06:00L');
 const hazardous={...next,raw:next.raw.replace('P6SM SCT250','2SM TSRA OVC008')};
 assert.ok(rows('2026-12-08T11:48Z',prior,hazardous).some(r=>r.codes.includes('TSRA')&&r.start===now('2026-12-08T12:00Z')));
 const priorHazard={...prior,raw:prior.raw.replace('P6SM SKC','P6SM SKC TEMPO 0810/0814 2SM TSRA OVC008')};
 assert.ok(rows('2026-12-08T11:48Z',priorHazard).some(r=>r.codes.includes('TSRA')&&r.until===now('2026-12-08T12:00Z')));
 const gap={...prior,raw:prior.raw.replace('0806/0912','0806/0811').split(' FM')[0]};
 assert.equal(rows('2026-12-08T11:48Z',gap)[0].label,'VFR FORECAST');
 assert.equal(futureWxTimeline({...next,raw:'TAF AMD KMEM 081136Z 0812/0918 CNL'},prior,now('2026-12-08T11:48Z')),null);
});

test('KMEM Dec 9 forecast combines the ceiling and gusts and shows VFR recovery with continued gusts',()=>{
 const taf='TAF KMEM 091739Z 0918/1024 23006KT P6SM FEW100 BKN150 FM100200 22004KT P6SM FEW200 FM101400 27015G25KT P6SM BKN025 FM101900 29015G30KT P6SM BKN040 FM102200 30015G30KT P6SM FEW050 SCT150';
 const rowsAt=time=>{
   const n=now(time);
   return buildFutureWxEvents(parseStructuredTaf(taf,new Date(n)),n,{available:true,category:'VFR',codes:[]},[],'America/Chicago').rows;
 };
 const early=rowsAt('2026-12-09T18:00Z');
 assert.deepEqual(early.map(r=>r.label),['MVFR CEILING + GUSTY WINDS']);
 const rows=rowsAt('2026-12-09T19:01Z');
 assert.deepEqual(rows.map(r=>r.label),['MVFR CEILING + GUSTY WINDS','VFR RETURNS + GUSTY WINDS']);
 assert.deepEqual(rows.map(r=>r.stamp),['10 DEC 08:00L–13:00L','10 DEC 13:00L']);
 assert.deepEqual(rows.map(r=>r.windLabel),['270 @ 15 G25 kts','290 @ 15 G30 kts']);
 assert.deepEqual(rows.map(r=>r.detail),['CIG 2,500 FT · VIS >6 SM','CIG 4,000 FT · VIS >6 SM']);
 assert.deepEqual(rows.map(r=>r.tone),['blue','green']);
 assert.deepEqual(rows.map(r=>r.windIcon),[true,true]);
});

test('Dec 10 rollover keeps forecast MVFR visible and labels VFR as forecast until a restriction is observed',()=>{
 const taf='TAF KMEM 101457Z 1015/1118 25008KT P6SM FEW035 FEW080 FM101700 30018G27KT P6SM BKN027 FM102100 30015G23KT P6SM SCT035 FM110100 31008KT P6SM SKC FM110500 28004KT P6SM SKC FM111500 21006KT P6SM SKC';
 const rowsAt=(time,available,category)=>{
  const n=now(time);
  return buildFutureWxEvents(parseStructuredTaf(taf,new Date(n)),n,{available,category,codes:[]},[],'America/Chicago').rows;
 };
 assert.deepEqual(rowsAt('2026-12-10T16:59Z',true,'VFR').map(r=>r.label),['MVFR CEILING + GUSTY WINDS','VFR RETURNS + GUSTY WINDS']);
 for(const available of [true,false]){
  const rows=rowsAt('2026-12-10T17:16Z',available,'VFR');
  assert.deepEqual(rows.map(r=>[r.stamp,r.label]),[['11:00L–15:00L','MVFR CEILING + GUSTY WINDS'],['15:00L','VFR FORECAST + GUSTY WINDS']]);
 }
 assert.equal(rowsAt('2026-12-10T17:16Z',true,'MVFR').at(-1).label,'VFR RETURNS + GUSTY WINDS');
});

test('KMEM Dec 10 keeps forecast gusts visible across the 22Z handoff and clears them at 01Z',()=>{
 const taf='TAF KMEM 101720Z 1018/1124 30016G24KT P6SM BKN030 FM102200 30014G20KT P6SM SCT035 FM110100 30008KT P6SM SKC FM110500 28004KT P6SM SKC FM111500 20006KT P6SM SKC';
 const eventAt=(time,observation)=>{
  const n=now(time);
  return buildFutureWxEvents(parseStructuredTaf(taf,new Date(n)),n,observation,[],'America/Chicago');
 };
 const stale={available:false,codes:[]};
 const fresh={available:true,category:'VFR',codes:[]};
 const wind=(speedKt,gustKt)=>({directionType:'fixed',directionDegrees:300,speedKt,gustKt});
 const at='2026-12-10T22:00Z';
 for(const obs of [stale,fresh,{...fresh,wind:wind(13,null)},{...fresh,wind:wind(13,19)}]){
  const result=eventAt(at,obs);
  assert.deepEqual(result.rows.map(r=>[r.stamp,r.label,r.windLabel]),[['16:00L–19:00L','GUSTY WINDS','300 @ 14 G20 kts']]);
  assert.equal(result.empty,null);
 }
 for(const gust of [20,25]){
  const result=eventAt(at,{...fresh,wind:wind(14,gust)});
   assert.deepEqual(result.rows.map(r=>r.windLabel),['300 @ 14 G20 kts']);
 }
 const prior=eventAt('2026-12-10T21:59Z',fresh);
 assert.deepEqual(prior.rows.map(r=>r.label),['MVFR CEILING + GUSTY WINDS','VFR FORECAST + GUSTY WINDS']);
 for(const [obs,label] of [[stale,'VFR FORECAST'],[{...fresh,wind:wind(8,null)},'VFR CONTINUES']]){
  const result=eventAt('2026-12-11T01:00Z',obs);
  assert.deepEqual(result.rows.map(r=>r.label),[label]);
  assert.equal(result.rows[0].until,now('2026-12-12T00:00Z'));
 }
});

test('Dec 13 2320Z: an out-of-window prevailing VFR ETA belongs in the Memphis header only',()=>{
 const raw='TAF KMEM 132320Z 1400/1506 08006KT 6SM -RA BR OVC007 FM140300 06007KT 5SM -RA BR OVC005 FM140900 01009KT 5SM -RA BR OVC003 FM141800 33009KT 6SM -RA BR OVC005 FM150400 33007KT P6SM SCT005';
 const n=now('2026-12-14T00:38Z'), timeline=parseStructuredTaf(raw,new Date(n));
 const obs={available:true,category:'IFR',codes:['-RA']};
 const render=(at, observation=obs, forecast=timeline)=>buildFutureWxEvents(forecast,at,observation,[],'America/Chicago');
 const expected='VFR FORECAST 14 DEC 22:00L';
 const outside=render(n);
 assert.equal(outside.recoveryStatus,expected);
 assert.deepEqual(outside.rows,render(n,obs,parseStructuredTaf(raw.replace('FM150400 33007KT P6SM SCT005','FM150400 33009KT 6SM -RA BR OVC005'),new Date(n))).rows);
 assert.equal(outside.rows.length,3);
 assert.equal(render(now('2026-12-14T04:00Z')).recoveryStatus,expected);
 const inside=render(now('2026-12-14T04:01Z'));
 assert.equal(inside.recoveryStatus,undefined);
 assert.equal(inside.rows.filter(r=>r.recoveryCategory==='VFR').length,1);
 assert.equal(inside.rows.find(r=>r.recoveryCategory==='VFR').stamp,'14 DEC 22:00L');
 assert.equal(render(n,{...obs,category:'VFR'}).recoveryStatus,undefined);
 assert.equal(render(n,{...obs,available:false}).recoveryStatus,undefined);
 assert.equal(render(now('2026-12-15T04:01Z')).recoveryStatus,'VFR NOT OBSERVED · NO NEW VFR ETA');
});

test('out-of-window conditional VFR and a continuation of missed VFR never count as recovery',()=>{
 const n=now('2026-12-14T00:38Z'), obs={available:true,category:'IFR',codes:[]};
 const run=body=>buildFutureWxEvents(parseStructuredTaf('TAF KMEM 132320Z 1400/1506 '+body,new Date(n)),n,obs);
 assert.equal(run('08006KT 3SM OVC007 TEMPO 1504/1506 P6SM SKC').recoveryStatus,'NO VFR ETA');
 assert.equal(run('08006KT P6SM SCT007 FM150400 33007KT P6SM SCT005').recoveryStatus,'VFR NOT OBSERVED · NO NEW VFR ETA');
});

test('Dec 14 live TAF protects the 16:00 G25 increase and 21:00 VFR in three chronological tiles',()=>{
 const n=Date.parse('2026-12-14T06:39Z');
 const taf='TAF KMEM 140546Z 1406/1512 05006KT 4SM -RA BR BKN005 OVC010 FM140800 01009KT 3SM -RA BR OVC003 FM141800 33012G20KT 5SM -SHRA BR OVC005 FM142200 33015G25KT P6SM OVC005 PROB30 1422/1503 5SM -RA BR FM150300 33007KT P6SM SCT005 FM150900 30005KT P6SM SCT025 SCT250';
 const result=buildFutureWxEvents(parseStructuredTaf(taf,new Date(n)),n,{available:true,category:'LIFR',codes:['RA','BR']},[],'America/Chicago');
 assert.deepEqual(result.rows.map(r=>[new Date(r.start).toISOString(),r.windLabel]),[
  ['2026-12-14T06:00:00.000Z','050 @ 06 kts'],['2026-12-14T22:00:00.000Z','330 @ 15 G25 kts'],['2026-12-15T03:00:00.000Z','330 @ 07 kts']]);
 const [,peak,recovery]=result.rows;
 assert.equal(peak.chances.length,1);
 assert.equal(peak.chances[0].probability,30);
 assert.equal(peak.chances[0].stamp,'16:00L–21:00L');
 assert.equal(peak.chances[0].windLabel,'');
 assert.equal(recovery.label,'VFR RETURNS');
});

test('a gust escalation does not displace an underway thunderstorm',()=>{
 const rows=talk('04005KT 4SM TSRA OVC007 FM030800 33012G20KT 5SM -SHRA BR OVC005 FM031200 33015G25KT P6SM OVC005 FM031700 33007KT P6SM SCT005',undefined,{available:true,category:'LIFR',codes:['RA','BR']}).rows;
 assert.equal(rows.length,3);
 assert.ok(rows[0].codes.includes('TSRA'));
 assert.equal(rows[2].label,'VFR RETURNS');
});

test('KMEM midnight VFR recovery with SCT020 keeps its forecast time and uses partly-cloudy artwork',()=>{
  const n=Date.parse('2026-12-14T18:18Z');
  const raw='TAF KMEM 141734Z 1418/1524 35007KT 4SM -RA BR OVC005 FM142100 34014G23KT P6SM OVC007 FM150200 34011KT P6SM OVC010 FM150600 32005KT P6SM SCT020 FM151500 28008KT P6SM SCT035';
  const observed={available:true,category:'IFR',codes:['-DZ','BR'],wind:{direction:330,speedKt:13,gustKt:22}};
  const {rows}=buildFutureWxEvents(parseStructuredTaf(raw,new Date(n)),n,observed,[],'America/Chicago');
  const recovery=rows.find(row=>row.recoveryCategory==='VFR');
  assert.ok(recovery);
  assert.equal(recovery.stamp,'15 DEC 00:00L');
  assert.equal(recovery.label,'VFR RETURNS');
  assert.equal(recovery.theme,'partly-cloudy');
  assert.deepEqual(recovery.codes,[]);
});

test('forecast recovery artwork distinguishes scattered and broken and does not override reported weather',()=>{
  for(const [sky,theme] of [['FEW020','partly-cloudy'],['SCT020','partly-cloudy'],['BKN060','overcast'],['OVC060','overcast'],['SKC','clear']]){
    const {rows}=talk('16006KT 4SM OVC006 FM030700 16006KT P6SM '+sky,undefined,{available:true,category:'IFR',codes:[]});
    assert.equal(rows.find(row=>row.recoveryCategory==='VFR')?.theme,theme,sky);
  }
  const {rows}=talk('16006KT 4SM OVC006 FM030700 16006KT 6SM -SHRA SCT020',undefined,{available:true,category:'IFR',codes:[]});
  const rainy=rows.find(row=>row.codes.includes('-SHRA'));
  assert.equal(rainy?.theme,'rain');
});

// 08:56Z publication, 23 Dec 2026. The 08:54Z observation was MVFR with no precipitation.
const dec23Taf='TAF KMEM 230522Z 2306/2412 16014G23KT P6SM -SHRA SCT008 OVC014 WS020/18040KT '+
  'PROB30 2308/2311 4SM -SHRA OVC008 FM231400 20014G22KT P6SM SCT008 OVC012 '+
  'PROB30 2314/2318 5SM -TSRA BKN008CB FM231800 23017G26KT P6SM SCT025 '+
  'FM232200 27019G27KT P6SM BKN025 FM240600 30017G27KT P6SM SCT025';
function dec23Rows(utc,raw=dec23Taf){
  const n=now('2026-12-23T'+utc+'Z');
  const obs={available:true,category:'MVFR',codes:[],wind:parseForecastWindToken('19008G20KT')};
  const alerts=[{code:'LLWS',sources:['TAF'],severity:'forecast',tafGroupType:'PREVAILING',
    tafStartIso:'2026-12-23T06:00:00Z',tafEndIso:'2026-12-23T14:00:00Z'}];
  return buildFutureWxEvents(parseStructuredTaf(raw,new Date(n)),n,obs,alerts,'America/Chicago').rows;
}

test('Dec 23 03:04L keeps shear, the PROB30 storm and noon VFR with separate shower restrictions',()=>{
  const rows=dec23Rows('09:04');
  assert.deepEqual(rows.map(r=>r.stamp),['00:00L–08:00L','08:00L–12:00L','12:00L']);
  const [shear,storm,recovery]=rows;
  assert.equal(shear.shearLabel,'180 @ 40 kts at 2,000 ft AGL');
  assert.equal(shear.windLabel,'160 @ 14 G23 kts');
  assert.deepEqual(shear.chances.map(c=>[c.stamp,c.codes,c.detail]),[
    ['02:00L–05:00L',['-SHRA'],'PROB30 · IFR · CIG 800 FT · VIS 4 SM']]);
  assert.equal(storm.label,'PSBL TSTMS WITH LIGHT RAIN');
  assert.equal(storm.probability,30);
  assert.equal(storm.detail,'PROB30 · IFR · CIG 800 FT · VIS 5 SM');
  assert.equal(storm.windLabel,'');
  assert.equal(recovery.label,'VFR RETURNS + GUSTY WINDS');
  assert.equal(recovery.windLabel,'230 @ 17 G26 kts');
});

test('Dec 23 storm stays visible after the shower chance ends, then expires exactly at noon',()=>{
  for(const time of ['11:00','13:59','14:00','17:59','18:00']){
    const rows=dec23Rows(time);
    assert.ok(rows.length<=3);
    assert.equal(rows.filter(r=>r.codes.includes('-TSRA')).length,time<'18:00'?1:0,time);
    assert.ok(!rows.some(r=>r.chances?.length));
    if(time<'14:00'){
      assert.ok(rows[0].shearLabel);
      assert.equal(rows[1].stamp,'08:00L–12:00L');
      assert.equal(rows[2].recoveryCategory,'VFR');
    }else assert.ok(!rows.some(r=>r.shearLabel));
  }
});

test('ordinary shower windows retain their tiles without a competing storm, and stronger gusts stay protected',()=>{
  const noStorm=dec23Taf.replace('PROB30 2314/2318 5SM -TSRA BKN008CB ','');
  assert.deepEqual(dec23Rows('09:04',noStorm).map(r=>r.stamp),['00:00L–08:00L','02:00L–05:00L','12:00L']);
  assert.equal(dec23Rows('11:00',noStorm)[1].windLabel,'200 @ 14 G22 kts');
  const stronger=dec23Rows('11:00',dec23Taf.replace('G22KT','G35KT'))[1];
  assert.equal(stronger.windLabel,'200 @ 14 G35 kts');
  assert.deepEqual(stronger.chances[0].codes,['-TSRA']);
});

test('storm priority never moves a shower chance across an FM boundary or pulls a later storm ahead of recovery',()=>{
  const laterStorm=dec23Taf.replace('PROB30 2314/2318 5SM -TSRA BKN008CB ','')
    .replace('FM232200','PROB30 2319/2321 5SM -TSRA BKN008CB FM232200');
  for(const raw of [dec23Taf.replace('2308/2311','2308/2315'),laterStorm]){
    const rows=dec23Rows('09:04',raw);
    assert.equal(rows.length,3);
    const chance=rows[0].chances[0];
    assert.deepEqual(chance.codes,['-SHRA']);
    assert.equal(chance.probability,30);
    assert.ok(chance.until<=rows[0].until);
    const recovery=rows.find(r=>r.recoveryCategory==='VFR');
    const storm=rows.find(r=>r.codes.includes('-TSRA'));
    assert.equal(recovery.start,now('2026-12-23T18:00Z'));
    assert.equal(storm.start,now(raw===laterStorm?'2026-12-23T19:00Z':'2026-12-23T14:00Z'));
  }
});

test('Dec 23 1139Z update pairs the shower chance with its exact gust window to show the later storm',()=>{
  const n=now('2026-12-23T12:09Z');
  const raw='TAF KMEM 231139Z 2312/2418 18012G20KT P6SM SCT008 OVC015 PROB30 2312/2315 5SM -SHRA BKN008 '+
    'FM231500 22015G23KT P6SM -SHRA SCT010 OVC015 PROB30 2316/2319 5SM -TSRA BKN010CB '+
    'FM231900 24017G26KT P6SM BKN025 FM232200 27019G27KT P6SM BKN035 TEMPO 2400/2404 BKN025 FM240600 29012KT P6SM SCT025';
  const obs={available:true,category:'VFR',codes:[],wind:parseForecastWindToken('18014KT')};
  const alerts=[{code:'-SHRA',sources:['TAF'],severity:'forecast_info',tafGroupType:'PROB30',
    tafStartIso:'2026-12-23T12:00:00Z',tafEndIso:'2026-12-23T15:00:00Z'}];
  const rows=buildFutureWxEvents(parseStructuredTaf(raw,new Date(n)),n,obs,alerts,'America/Chicago').rows;
  assert.deepEqual(rows.map(r=>r.stamp),['06:00L–09:00L','09:00L','10:00L–13:00L']);
  assert.equal(rows[0].boardTop,true);
  assert.equal(rows[0].chances[0].detail,'PROB30 · IFR · CIG 800 FT · VIS 5 SM');
  assert.equal(rows[1].windLabel,'220 @ 15 G23 kts');
  assert.deepEqual(rows[2].codes,['-TSRA']);
  assert.equal(rows[2].detail,'PROB30 · MVFR · CIG 1,000 FT · VIS 5 SM');

  // Matching wind and missing wind both leave the prevailing forecast intact.
  for(const wind of [parseForecastWindToken('18012G20KT'),null]){
    const changed={...obs,category:'MVFR',wind};
    const after=buildFutureWxEvents(parseStructuredTaf(raw,new Date(n)),n,changed,alerts,'America/Chicago').rows;
    assert.deepEqual(after.map(r=>r.stamp),['06:00L–09:00L','09:00L','16:00L']);
    assert.equal(after[0].windLabel,'180 @ 12 G20 kts');
    assert.equal(after[0].chances[0].probability,30);
    assert.equal(after[1].windLabel,'220 @ 15 G23 kts');
    assert.deepEqual(after[1].chances.map(c=>[c.stamp,c.codes,c.probability]),[['10:00L–13:00L',['-TSRA'],30]]);
    assert.equal(after[2].recoveryCategory,'VFR');
  }
});
