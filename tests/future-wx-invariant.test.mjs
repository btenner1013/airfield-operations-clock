import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { buildFutureWxEvents, futureWxTime } from '../app/futureWxEvents.ts';
import { futureWxTimeline } from '../app/tafHandoff.ts';
import { parseForecastWindToken, resolveForecastWind } from '../app/forecastWind.ts';
import { golf, hotel } from './fixtures/taf-dec30.mjs';
import { selectOpsWeatherSources } from '../app/opsWeatherFeed.ts';
import { classifyTafFreshness } from '../app/weatherRefresh.ts';
import { dec23, dec24 } from './fixtures/future-wx-browser.mjs';

// Historical reports and the variations used in the original regressions.
// Fixed issue UTC prevents fixture drift when the date on a runner changes.
const history=JSON.parse(readFileSync(new URL('./fixtures/future-wx-history.json',import.meta.url),'utf8'));
const captured={raw:dec24.taf,issueIso:'2026-12-24T14:55Z'};
const rollovers=[
  {issueIso:'2026-12-31T23:44Z',raw:'TAF KMEM 312344Z 0100/0206 22014G23KT P6SM SCT020 TEMPO 0100/0104 2SM -SN OVC005 FM010230 32015G30KT P6SM BKN025 PROB40 TEMPO 0103/0105 1SM TSRA OVC005CB FM010605 27008KT P6SM SKC'},
  {issueIso:'2028-02-29T17:55Z',raw:'TAF KMEM 291755Z 2918/0124 18025KT P6SM BKN040 PROB30 2922/0102 2SM -RA BR FM010000 22006KT P6SM OVC007 FM011045 00000KT P6SM SKC'},
  {issueIso:'2026-03-08T05:42Z',raw:'TAF KMEM 080542Z 0806/0912 VRB06G15KT P6SM SCT030 FM080930 34010KT P6SM SCT070'},
  {issueIso:'2026-11-01T05:42Z',raw:'TAF KMEM 010542Z 0106/0212 20007KT 2SM BR OVC008 WS020/28050KT FM010730 32004KT P6SM BKN045'},
];
const zone='America/Chicago';
const vfr={available:true,category:'VFR',codes:[],wind:parseForecastWindToken('28013G24KT')};
const unknown={available:false,category:'VFR',codes:[]};
const restricted={available:true,category:'IFR',codes:['RA','BR']};
const flatten=rows=>rows.flatMap(r=>[r,...r.tempo??[],...r.chances??[]]);

test('matching observations cannot end a prevailing hazard, even with later competing storms',()=>{
  const from=Date.parse('2026-12-24T19:15Z'), to=Date.parse('2026-12-24T21:45Z');
  const cases=[
    ['28011G18KT P6SM FEW020',r=>r.windLabel==='280 @ 11 G18 kts'],
    ['23027KT P6SM SKC',r=>r.label==='HIGH WINDS'],
    ['18010KT P6SM SKC WS020/22050KT',r=>r.shearLabel==='220 @ 50 kts at 2,000 ft AGL'],
    ['28018G30KT 2SM -RA OVC006 WS015/24045KT',r=>r.codes.includes('-RA')&&r.windLabel.includes('G30')&&
       r.shearLabel.includes('240 @ 45')&&r.metrics.every(m=>m.category==='IFR')],
    ['VRB05KT 1/4SM FG VV002',r=>r.codes.includes('FG')&&r.metrics.every(m=>m.category==='LIFR')],
    ['00000KT 5SM BKN023',r=>r.metrics.every(m=>m.category==='MVFR')],
    ['18004KT P6SM -DZ BKN045',r=>r.codes.includes('-DZ')],
    ['20006KT 2SM -SN OVC012',r=>r.codes.includes('-SN')],
  ];
  for(const [body,verify] of cases){
    const raw='TAF KMEM 241455Z 2415/2518 17007KT P6SM SKC FM241915 '+body+
      ' FM242145 17007KT P6SM SKC PROB30 2422/2501 2SM TSRA BKN007CB FM250300 05020KT 1SM FZRA BKN008';
    const taf={...captured,raw};
    const w=futureWxTimeline(taf).prevailing[1].weather;
    const matching={...restricted,codes:w.codes,wind:parseForecastWindToken(body)};
    for(const at of [from-1,from,from+1,to-1,to,to+1]){
      const rows=flatten(render(taf,at,matching).rows);
      const hazard=rows.find(r=>r.start===from);
      if(at<to){
        assert.ok(hazard&&verify(hazard),body);
        assert.equal(hazard.until,to);
      }else assert.equal(hazard,undefined);
      assert.ok(rows.some(r=>r.codes.includes('TSRA')&&r.probability===30));
      assert.ok(rows.some(r=>r.codes.includes('FZRA')));
    }
  }
});

function render(taf,t,obs=vfr){
  return buildFutureWxEvents(futureWxTimeline(taf),t,obs,[],zone);
}

test('Dec 24 Quebec / 1654Z G24 never cancels 1455Z G20 and the lesser wind takes over at 1800L',()=>{
  const end=Date.parse('2026-12-25T00:00Z');
  for(const t of [Date.parse('2026-12-24T17:04Z'),end-1]){
    for(const obs of [vfr,unknown,restricted,{...vfr,wind:parseForecastWindToken('26012G20KT')}]){
      const {rows,empty}=render(captured,t,obs);
      assert.equal(empty,null);
      assert.deepEqual(rows.map(r=>[r.label,r.windLabel,r.stamp,r.until]),
        [['GUSTY WINDS','260 @ 12 G20 kts','09:00L–18:00L',end]]);
    }
  }
  for(const t of [end,end+1]){
    assert.equal(resolveForecastWind(futureWxTimeline(captured).windPeriods,t).raw,'24005KT');
    for(const obs of [vfr,unknown,restricted]){
      assert.deepEqual(render(captured,t,obs).rows.map(r=>r.label),[obs===vfr?'VFR CONTINUES':'VFR FORECAST']);
    }
  }
});

test('historical KMEM TAFs always produce one to three timed cards throughout validity',t=>{
  let checks=0, boundaries=0;
  assert.ok(history.length>=93);
  for(const taf of [...history,captured,...rollovers]){
    const tl=futureWxTimeline(taf);
    assert.ok(tl,taf.raw);
    const start=Math.min(Date.parse(tl.issueIso),Date.parse(tl.validStartIso)),end=Date.parse(tl.validEndIso);
    const groups=[...tl.prevailing,...tl.overlays];
    const edges=[...new Set([start,Date.parse(tl.issueIso),Date.parse(tl.validStartIso),end,...groups.flatMap(p=>[Date.parse(p.fromIso),Date.parse(p.toIso)])])].sort((a,b)=>a-b);
    boundaries+=edges.length;
    const samples=new Set(edges.flatMap((edge,i)=>[edge-1,edge,edge+1,i?Math.floor((edges[i-1]+edge)/2):edge]));
    for(const at of samples){
      const base=tl.prevailing.find(p=>Date.parse(p.fromIso)<=at&&at<Date.parse(p.toIso));
      const matching={...vfr,codes:base?.weather.codes??[],wind:resolveForecastWind(tl.windPeriods,at)};
      for(const obs of [vfr,unknown,restricted,matching]){
        const result=buildFutureWxEvents(tl,at,obs,[],zone);
        const id=taf.raw+' @ '+new Date(at).toISOString()+' '+JSON.stringify(obs);
        if(at<Date.parse(tl.issueIso)){
          assert.deepEqual(result.rows,[],id);
          assert.equal(result.empty,'FORECAST NOT YET VALID',id);
          continue;
        }
        if(at>=end){
          assert.deepEqual(result.rows,[],id);
          assert.equal(result.empty,'FORECAST UNAVAILABLE',id);
          continue;
        }
        if(at>=start){
          checks++;
          assert.ok(result.rows.length>0&&result.rows.length<=3,id);
          assert.equal(result.empty,null,id);
          assert.ok(base,id);
          // Every still-active prevailing gust must survive, including G16.
          if(matching.wind?.gustKt!=null)assert.ok(result.rows.some(r=>r.start<=at&&!r.conditional&&
            r.windLabel?.includes(' G'+Math.round(matching.wind.gustKt)+' kts')),id);
        }
        const rows=flatten(result.rows);
        assert.equal(new Set(rows.map(r=>r.id)).size,rows.length,id);
        for(const row of rows){
          assert.ok(row.label.trim()&&row.stamp.trim()&&!/UNAVAILABLE|NO SIGNIFICANT|NaN|undefined/.test(row.label),id);
          assert.ok(row.start>=start&&row.until<=end&&row.until>Math.max(at,row.start),id);
          if(row.label==='VFR CONTINUES')assert.ok(at>=start&&obs.available&&obs.category==='VFR',id);
          for(const child of [...row.tempo??[],...row.chances??[]]){
            assert.ok(child.conditional&&child.start>=row.start&&child.until<=row.until,id);
          }
        }
      }
    }
  }
  t.diagnostic(boundaries+' forecast boundaries, '+checks+' in-validity evaluations');
});

test('Dec 30 KMEM 1120Z immediately supersedes the 0901Z TEMPO on cold, warm and delayed feeds',()=>{
  const at=time=>Date.parse('2026-12-30T'+time+'Z');
  const first=selectOpsWeatherSources(golf,null,null,at('10:55:47')).taf;
  const prior=buildFutureWxEvents(first.timeline,at('10:55:47'),vfr,golf.wxAlerts,zone);
  assert.ok(flatten(prior.rows).some(r=>r.codes.includes('BR')&&r.start===at('10:00')&&r.until===at('14:00')));
  for(const t of ['11:45:47','11:55:34','11:59:59.999','12:00','12:05']){
    const time=at(t);
    for(const sources of [[hotel,null,null],[golf,hotel,null],[hotel,null,golf],[golf,null,hotel],[null,null,hotel]]){
      const {taf}=selectOpsWeatherSources(...sources,time);
      assert.equal(taf.raw,hotel.taf);
      assert.equal(taf.issue,at('11:20'));
      assert.equal(Date.parse(taf.times.validStartIso),at('12:00'));
      assert.equal(classifyTafFreshness(taf.times,time),'CURRENT');
      const selected=futureWxTimeline({raw:taf.raw,issueIso:taf.times.issueIso});
      assert.equal(resolveForecastWind(selected.windPeriods,time).raw,'07004KT');
      for(const obs of [vfr,unknown,restricted]){
        const {rows}=buildFutureWxEvents(selected,time,obs,golf.wxAlerts,zone);
        assert.deepEqual(rows.map(r=>r.label),[obs===vfr?'VFR CONTINUES':'VFR FORECAST']);
        assert.equal(rows[0].until,Date.parse('2026-12-31T18:00Z'));
      }
    }
  }
  const validEnd=Date.parse('2026-12-31T18:00Z');
  const {taf}=selectOpsWeatherSources(hotel,null,null,validEnd-1);
  assert.equal(resolveForecastWind(taf.timeline.windPeriods,at('23:59')).raw,'07004KT');
  assert.equal(resolveForecastWind(taf.timeline.windPeriods,at('23:59')+60000).raw,'14003KT');
  assert.equal(classifyTafFreshness(taf.times,validEnd),'EXPIRED');
  assert.deepEqual(buildFutureWxEvents(taf.timeline,validEnd,vfr,[],zone).rows,[]);
});

test('Dec 30 amendments, corrections and explicit changes keep separate clocks',()=>{
  const now=Date.parse('2026-12-30T11:55:34Z'), noon=Date.parse('2026-12-30T12:00Z');
  const amd={...hotel,taf:'TAF AMD KMEM 301140Z 3012/3016 09012KT P6SM SKC TEMPO 3012/3013 5SM BR BKN020 PROB30 3013/3015 2SM TSRA BKN008CB'};
  const cor={...amd,taf:amd.taf.replace('AMD','COR').replace('09012KT','10014G25KT')};
  const {taf}=selectOpsWeatherSources(amd,hotel,cor,now);
  assert.equal(taf.raw,cor.taf);
  const {rows}=buildFutureWxEvents(taf.timeline,now,vfr,[],zone);
  assert.ok(rows.length<=3);
  assert.ok(rows.some(r=>r.start===taf.issue&&r.windLabel?.includes('G25')));
  assert.ok(flatten(rows).some(r=>r.temporary&&r.start===noon&&r.until===noon+3600000));
  assert.ok(flatten(rows).some(r=>r.probability===30&&r.start===noon+3600000&&r.until===noon+3*3600000));
  assert.equal(selectOpsWeatherSources(hotel,cor,null,noon+4*3600000).taf,null);
});

test('Dec 23 replacement ends the old shear and retains both explicit probability windows',()=>{
  const prior={raw:dec23.taf,issueIso:'2026-12-23T05:22Z'};
  const next=history.find(r=>r.raw.startsWith('TAF KMEM 231139Z'));
  const start=Date.parse('2026-12-23T12:00Z');
  const issue=Date.parse(next.issueIso);
  assert.ok(flatten(render(prior,issue-1,restricted).rows).some(r=>r.shearLabel));
  for(const at of [issue,start-1,start,start+1]){
    const result=flatten(render(next,at,restricted).rows);
    assert.equal(result.some(r=>r.shearLabel),false);
    for(const [time,code] of [[12,'-SHRA'],[16,'-TSRA']]){
      assert.ok(result.some(r=>r.start===start+(time-12)*3600000&&r.probability===30&&r.codes.includes(code)),code);
    }
  }
});

test('conditional groups inherit the concurrent FM ceiling and preserve explicit wind, never remarks',()=>{
  const taf={issueIso:captured.issueIso,raw:'TAF KMEM 241455Z 2415/2518 18008KT P6SM BKN020 PROB40 TEMPO 2421/2502 24014G31KT 2SM -RA FM250000 21008KT P6SM OVC006 RMK FM250100 28030G45KT TSRA'};
  for(const [when,cig] of [['2026-12-24T23:59:59.999Z','2,000'],['2026-12-25T00:00Z','600']]){
    const at=Date.parse(when), rows=flatten(render(taf,at).rows);
    const row=rows.find(r=>r.temporary&&r.probability===40&&r.start<=at&&r.until>at);
    assert.equal(row.windLabel,'240 @ 14 G31 kts');
    assert.ok(row.detail.includes('CIG '+cig+' FT'));
    assert.ok(rows.every(r=>!r.windLabel?.includes('45')&&!r.codes.includes('TSRA')));
  }
  assert.ok(flatten(render(taf,Date.parse('2026-12-25T02:00Z')).rows).every(r=>!r.temporary));
});

test('Memphis distinguishes DST transition instants and UTC year and leap-day boundaries',()=>{
  const stamp=(a,b)=>futureWxTime(Date.parse(a),Date.parse(a),Date.parse(b),zone);
  assert.equal(stamp('2026-03-08T07:30Z','2026-03-08T08:30Z'),'01:30 CST–03:30 CDT');
  assert.equal(stamp('2026-11-01T06:30Z','2026-11-01T07:30Z'),'01:30 CDT–01:30 CST');
  assert.equal(futureWxTimeline(rollovers[0]).validStartIso,'2027-01-01T00:00:00.000Z');
  assert.equal(futureWxTimeline(rollovers[1]).validEndIso,'2028-03-02T00:00:00.000Z');
});
