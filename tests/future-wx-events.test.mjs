import assert from 'node:assert/strict';
import test from 'node:test';
import { buildFutureWxEvents, futureWxLabel, futureWxTime } from '../app/futureWxEvents.ts';
import { parseStructuredTaf } from '../app/aviationWeatherPriority.ts';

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
  assert.match(rows[1].detail,/170 @ 14 G22 kts.*CIG 3,000 FT/);
  assert.equal(rows[2].stamp,'04 DEC 00:00z–06:00z');
  assert.equal(rows[2].tone,'amber');
  assert.match(rows[2].detail,/PROB30/);
});
test('an explicit dry FM never inherits the rain icon',()=>{
 const rows=talk(base+' FM031130 16008KT 5SM -SHRA BKN060 FM031730 24018G32KT P6SM SKC').rows;
 assert.equal(rows.length,2);
 assert.deepEqual(rows[1].codes,[]);
 assert.equal(rows[1].stamp,'17:30z');
 assert.match(rows[1].detail,/240 @ 18 G32 kts/);
});
test('a wind-only change in VFR gets a wind icon',()=>{
 const [row]=talk(base+' FM031730 24018G32KT P6SM SKC').rows;
 assert.equal(row.windIcon,true);
 assert.equal(row.label,'WIND CHANGE');
});
test('quiet clear vs cloudy VFR produce one summary without inventing clear',()=>{
 const clear=talk(base+' FM031530 15010KT P6SM SKC').rows;
 assert.equal(clear.length,1);
 assert.equal(clear[0].label,'CLEAR');
 assert.equal(clear[0].stamp,'VFR THROUGH 04 DEC 03:00z');
 const cloudy=talk('16006KT P6SM BKN080 FM031530 15010KT P6SM BKN090').rows;
 assert.equal(cloudy[0].label,'NO SIGNIFICANT CHANGES');
 assert.equal(cloudy[0].theme,'overcast');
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
 assert.equal(rows.length,1);
 assert.equal(rows[0].label,'PSBL TSTMS WITH RAIN');
 assert.equal(rows[0].stamp,'00:00z–06:00z');
});
test('an active conditional window does not repeat the identical reported storm',()=>{
 const rows=talk(base+' PROB30 0306/0309 2SM TSRA BKN025CB','2026-12-03T06:15Z',{available:true,codes:['TSRA']}).rows;
 assert.equal(rows.length,0);
});
test('familiar hazards, category change, return to VFR and priority cap',()=>{
 const rows=talk(base+' FM030530 15010KT 4SM -RA OVC008 FM030800 15010KT P6SM OVC040 FM031000 26025G55KT 1/4SM +TSRAGR OVC006CB FM031300 02012KT 1SM FZRAPL OVC006 FM031700 03010KT 1/4SM FZFG VV002').rows;
 assert.equal(rows.length,3);
 assert.deepEqual(rows.map(r=>r.tone),['red','red','magenta']);
 assert.match(rows[0].label,/HEAVY RAIN & HAIL/);
 assert.match(rows[1].label,/FREEZING RAIN & ICE PELLETS/);
 const recover=talk('16008KT 4SM -RA OVC008 FM031700 18010KT P6SM BKN040').rows;
 assert.equal(recover.at(-1).label,'VFR RETURNS');
});
test('dates, minutes, month rollover, expired and unknown never become clear',()=>{
 assert.equal(futureWxTime(now('2026-12-31T23:30Z'),now(),now('2027-01-01T03:00Z')),'31 DEC 23:30z–01 JAN 03:00z');
 assert.equal(talk(base,'2026-12-04T06:00Z').empty,'FORECAST UNAVAILABLE');
 assert.equal(talk('16006KT').empty,'NO SIGNIFICANT CHANGE IN WINDOW');
 assert.equal(talk(base,'2026-12-02T23:45Z').empty,'FORECAST NOT YET VALID');
});
test('wind shear is not mistaken for surface wind or buried by a routine sky change',()=>{
 const [row]=talk(base+' FM030800 16006KT P6SM SCT060 WS020/21050KT').rows;
 assert.equal(row.label,'LOW-LEVEL WIND SHEAR');
 assert.equal(row.tone,'red');
 assert.doesNotMatch(row.detail,/50 KT/);
});

test('a forecast IFR ceiling remains visible when the window is open but observed VFR persists',()=>{
 const result=talk(base+' FM030100 16006KT P6SM OVC008','2026-12-03T03:00Z',{available:true,codes:[],category:'VFR'});
 assert.equal(result.rows[0].label,'IFR');
 assert.match(result.rows[0].detail,/CIG 800 FT/);
});

test('wind uses padded speed, normal direction text, and a separated capital gust separator and kts',()=>{
 const synthetic=base+' FM031730 04009G23KT P6SM SKC FM032030 VRB12G35KT P6SM SKC';
 const {rows}=talk(synthetic);
 assert.equal(rows[0].detail.split(' · ')[0],'040 @ 09 G23 kts');
 assert.equal(rows[1].detail.split(' · ')[0],'VRB @ 12 G35 kts');
});
