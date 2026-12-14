import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseRunwayVisualRange,readRvrObservations,currentRvr,compactRvrRange} from '../app/runwayVisualRange.ts';
const time=Date.parse('2026-12-05T13:00:00Z');
const source={
 metar:'METAR KMEM 051154Z 00000KT 1/8SM R36L/1200V1400FT FG VV001 A3008',
 metarObservedZ:'2026-12-05T11:54:00Z',metarFetchStatus:'WARN_SOURCE',
 atisText:'MEM ATIS INFO N 1254Z. 00000KT 1/8SM R36L/1000V1400FT FG VV001 A3010. ADVS YOU HAVE INFO N.',
 atisObservedZ:'2026-12-05T12:54:00Z',atisReportIdentity:'N:1254Z',atisFetchStatus:'OK',atisSourceIsCurrent:true};
test('ATIS wins with latest explicit RVR despite degraded METAR',()=>{
 assert.deepEqual(currentRvr(readRvrObservations(source),time),[{runway:'36L',range:'1,000–1,400 FT',source:'ATIS',time:Date.parse(source.atisObservedZ)}]);
 assert.deepEqual(currentRvr(readRvrObservations(source),time+54*60000),[]);
 for(const fix of [{atisSourceIsCurrent:false},{atisReportIdentity:'M:1254Z'},{atisText:source.atisText.replace('1000V1400FT','1200V0900FT')},{atisText:source.atisText.replace('FG','FG RVRNO')}])assert.deepEqual(currentRvr(readRvrObservations({...source,...fix}),time),[]);
});
test('SPECI source label and bounds survive decoding; stale whole readings vanish',()=>{
 const a=readRvrObservations({metar:'SPECI KMEM 051253Z R09/M0600VP3000FT R36L/P6000FT RMK R36R/1200FT',metarObservedZ:'2026-12-05T12:53Z',metarFetchStatus:'OK'});
 assert.deepEqual(currentRvr(a,time).map(r=>[r.source,r.runway,r.range]),[['SPECI','09','<600–>3,000 FT'],['SPECI','36L','>6,000 FT']]);
 assert.deepEqual(currentRvr(a,time+70*60000),[]);
 assert.deepEqual(parseRunwayVisualRange('R36L/1200FT R36L/1500FT R36R/1300FT'),[{runway:'36R',range:'1,300 FT'}]);
});

test('clock shortens a repeated upper-bound range without changing source values or other ranges',()=>{
 const reading=parseRunwayVisualRange('R36L/6000VP6000FT')[0];
 assert.equal(reading.range,'6,000–>6,000 FT');
 assert.equal(compactRvrRange(reading.range),'6,000+ FT');
 for(const other of ['>6,000 FT','1,200–1,400 FT','<600–>3,000 FT','6,000–6,000 FT','6,000–>6,500 FT'])assert.equal(compactRvrRange(other),other);
});

test('matches Board: older lower METAR wins for 36L, distinct ATIS runways survive',()=>{
 const mixed={...source,metarFetchStatus:'OK',metarObservedZ:'2026-12-05T12:53Z',
  metar:'SPECI KMEM 051253Z 00000KT 1/8SM R36L/0800V1500FT FG VV001',
  atisText:source.atisText.replace('FG','R36R/1800FT FG')};
 const observed=currentRvr(readRvrObservations(mixed),time);
 assert.deepEqual(observed,[
  {runway:'36L',range:'800–1,500 FT',source:'SPECI',time:Date.parse(mixed.metarObservedZ)},
  {runway:'36R',range:'1,800 FT',source:'ATIS',time:Date.parse(mixed.atisObservedZ)}
 ]);
});

test('matches Board: source omission does not mask other valid reading; stale and invalid reports stay out',()=>{
 const metar={...source,metar:'METAR KMEM 051253Z R36L/0800FT',metarObservedZ:'2026-12-05T12:53Z',metarFetchStatus:'OK'};
 for (const atisText of [source.atisText.replace(' R36L/1000V1400FT',''),source.atisText.replace('FG','FG RVRNO'),source.atisText.replace('HAVE INFO N','HAVE INFO M')]){
  const [only]=currentRvr(readRvrObservations({...metar,atisText}),time);
  assert.equal(only?.source,'METAR');
 }
 assert.deepEqual(currentRvr(readRvrObservations(metar),time+75*60000),[]);
 assert.deepEqual(parseRunwayVisualRange('R36L/1500V0800FT R36L/1200FT R36R/1300FT'),[{runway:'36R',range:'1,300 FT'}]);
});

test('matches Board: on equal floors below beats exact, exact beats above',()=>{
 const build=(left,right)=>({...source,metar:'METAR KMEM 051253Z '+left,metarObservedZ:'2026-12-05T12:53Z',metarFetchStatus:'OK',atisText:source.atisText.replace('R36L/1000V1400FT',right)});
 for(const [left,right,expected] of [['R36L/M1000FT','R36L/1000FT','<1,000 FT'],['R36L/1000FT','R36L/P1000FT','1,000 FT'],['R36L/1000FT','R36L/1000FT','1,000 FT']]){
  assert.equal(currentRvr(readRvrObservations(build(left,right)),time)[0]?.range,expected);
 }
});
