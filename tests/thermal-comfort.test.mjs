import test from 'node:test';
import assert from 'node:assert/strict';
import { comfortLabel, heatIndexF, windChillF } from '../app/thermalComfort.ts';
import { normalizeCurrentOpsWeather, resolveCurrentWeatherReadings, resolveReportedFlight } from '../app/currentWeatherTrends.ts';
import { parseStandardWind, resolveCurrentWind } from '../app/currentWind.ts';

const at='2026-12-31T16:54:00.000Z', earlier='2026-12-31T16:29:00.000Z';
const close=(result,expected)=>assert.ok(Number.isFinite(result)&&Math.abs(result-expected)<.0001,`${result} vs ${expected}`);
function replay(opts={}){
  const {fields={},age=10,from="ATIS",context={},state={},token="17010G25KT",adjust,preview=false}=opts;
  const currentOpsWeather=normalizeCurrentOpsWeather({
    obsFieldSources:{tempDp:from},allFeedsUpdatedZ:"2026-12-31 16:56Z",
    atisSourceIsCurrent:true,atisObservedZ:at,atisFetchStatus:"OK",metarObservedZ:at,metarFetchStatus:"OK",
    tempC:35,dewpointC:26,...fields
  });
  adjust?.(currentOpsWeather);
  const wind=parseStandardWind(token,from,at);
  const weather={currentOpsWeather,currentWind:wind,requestStatus:"IDLE",feedStatus:"OK",
    wxAlertSourceContext:{atisSourceIsCurrent:true,atisStatus:"OK",atisObservedAt:at,metarStatus:"OK",metarObservedAt:at,...context},
    modelObsIso:at,humidity:15,feelsLikeF:78,...state};
  return resolveCurrentWeatherReadings(weather,Date.parse(at)+age*60000,preview,
    Object.hasOwn(opts,"wind")?opts.wind:wind);
}
// 025bf7ebc082eba5ecf8325d487b9f96bd1eeac7 with only publisher sky selection corrected.
// Preserve the split rather than substituting the METAR from the following cycle.
test("Jan 1 Kilo 0904Z keeps 0854 sky and wind and rejects a conflicting 33 F model",()=>{
  const now=Date.parse("2027-01-01T09:04:00Z");
  const data={
    metar:"METAR KMEM 010754Z 17004KT 10SM OVC045 08/M03 A3017 RMK AO2 SLP216 T00831028 $",
    atisText:"MEM ATIS INFO K 0854Z. 18004KT 10SM FEW050 BKN250 08/M02 A3016 (THREE ZERO ONE SIX) RMK AO2 SLP213 T00781017 50001.",
    atisReportIdentity:"K:0854Z",atisReportedLetter:"K",atisSourceIsCurrent:true,
    metarObservedZ:"2027-01-01T07:54:00Z",atisObservedZ:"2027-01-01T08:54:00Z",
    allFeedsUpdatedZ:"2027-01-01 08:55Z",metarFetchStatus:"WARN_SOURCE",atisFetchStatus:"OK",
    metarAgeMinutes:62,atisAgeMinutes:1,tempC:8,dewpointC:-2,visibilitySm:10,visibilityDisplay:"10 SM",
    obsFieldSources:{ceiling:"ATIS",tempDp:"ATIS",visibility:"ATIS",wind:"ATIS"},
    metarCeilingFt:4500,atisCeilingFt:25000,ceilingFt:25000,ceilingDisplay:"25000 FT",
    ceilingTrend:"↑",ceilingTrendText:"RISING",trendLookbackHours:3,trendReferenceSource:"3HR_HISTORY",
    trendSampleCount:21,trendReferenceTimestampZ:"2027-01-01T06:05:49Z"
  };
  const currentWind=resolveCurrentWind({now,
    atis:{text:data.atisText,observedAt:data.atisObservedZ,fetchStatus:"OK",sourceIsCurrent:true},
    metar:{text:data.metar,observedAt:data.metarObservedZ,fetchStatus:data.metarFetchStatus}});
  const currentOpsWeather=normalizeCurrentOpsWeather(data);
  const weather={currentOpsWeather,currentWind,feelsLikeF:33,humidity:64,modelObsIso:"2027-01-01T09:00:00Z",
    wxAlertSourceContext:{atisSourceIsCurrent:true,atisStatus:"OK",atisObservedAt:data.atisObservedZ},
    feedStatus:"DEGRADED",requestStatus:"IDLE"};
  const r=resolveCurrentWeatherReadings(weather,now);
  const flight=resolveReportedFlight(currentOpsWeather,now);
  assert.equal(currentWind.source,"ATIS");
  assert.equal(currentWind.speedKt,4);
  assert.equal(r.temperature.display,"46");
  assert.equal(r.dewPoint.display,"28°F");
  assert.equal(r.feelsLike.display,"44");
  assert.match(r.feelsLike.title,/Wind chill/);
  assert.equal(r.humidity.value,49);
  assert.equal(r.comfort,null);
  assert.equal(r.ceiling.display,"25,000 FT");
  assert.equal(r.trends.ceiling.direction,"up");
  assert.equal(currentOpsWeather.atisSky.ceilingFt,25000);
  assert.equal(flight.ceiling.display,r.ceiling.display);
  assert.equal(flight.category.cat,"VFR");
  assert.equal(flight.visibility.display,"10 SM");
});
const cold={tempC:40/9,dewpointC:-3};
test("comfort uses unrounded Fahrenheit boundaries, never humidity percentage",()=>{
  for (const [f,expected] of [[64.999,null],[65,"HUMID"],[69.999,"HUMID"],[70,"MUGGY"],
    [74.999,"MUGGY"],[75,"VERY MUGGY"],[80,"VERY MUGGY"],[null,null],[Infinity,null],[NaN,null]]) {
    assert.equal(comfortLabel(f),expected);
    if(Number.isFinite(f))assert.equal(replay({fields:{dewpointC:(f-32)*5/9}}).comfort,expected);
  }
  assert.equal(replay({fields:{tempC:16,dewpointC:16}}).comfort,null);
});
test("NWS averaged screen and Rothfusz regression with both corrections",()=>{
  close(heatIndexF(95,60),113.0903083);
  close(heatIndexF(100,10),94.12248266);
  close(heatIndexF(81,95),90.7931815);
  close(heatIndexF(86,100),111.8495241);
  close(heatIndexF(79,100),83.80052814);
  assert.equal(heatIndexF(80,40),null);
  assert.equal(heatIndexF(79,90),null);
  for(const rh of [undefined,null,NaN,-1,0,101])assert.equal(heatIndexF(95,rh),null);
});
test("hot observed pair wins over a conflicting model on both sources",()=>{
  for(const from of ["ATIS","METAR"]){
    const r=replay({from});
    assert.equal(r.humidity.display,'60');
    assert.equal(r.comfort,'VERY MUGGY');
    assert.equal(r.feelsLike.display,'113');
    assert.match(r.feelsLike.title,/Heat index/);
    assert.equal(r.dewPoint.display,'79°F');
  }
  assert.equal(replay({fields:{tempC:32,dewpointC:20}}).feelsLike.display,"93"); // full precision 93.487
});
test("heat calculation works with no model and at saturation",()=>{
  const r=replay({fields:{tempC:27,dewpointC:27},state:{modelObsIso:null,humidity:null}});
  assert.equal(r.humidity.value,100);
  assert.equal(r.feelsLike.display,"91");
  assert.equal(r.comfort,"VERY MUGGY");
});
test("wind chill uses exact mph threshold and Fahrenheit, sustained kt only",()=>{
  close(windChillF(40,10*1852/1609.344),33.02994886);
  assert.equal(windChillF(50,3),null);
  assert.ok(Number.isFinite(windChillF(50,3.01)));
  assert.equal(windChillF(50.01,40),null);
  for(const s of [0,-1,NaN,null,Infinity])assert.equal(windChillF(30,s),null);
  for(const token of ["17010G25KT","17010KT","VRB10KT"]) {
    const r=replay({token,fields:cold});
    assert.equal(r.feelsLike.display,"33");
    assert.match(r.feelsLike.title,/Wind chill/);
  }
  assert.equal(replay({fields:{tempC:10,dewpointC:null},token:"17006KT"}).feelsLike.display,"47");
  assert.equal(replay({fields:cold,token:"17003KT"}).feelsLike.display,"38");
});
test("calm, two knots, missing wind and mild air return the actual temperature",()=>{
  for(const token of ["00000KT","17002G15KT","bad"])assert.equal(replay({fields:cold,token}).feelsLike.display,"40");
  assert.equal(replay({fields:{tempC:16,dewpointC:3}}).feelsLike.display,"61");
});
test("missing, inverted, invalid or mixed pairs never use model RH for heat or comfort",()=>{
  for(const options of [{fields:{dewpointC:null}},{fields:{dewpointC:36}},{fields:{dewpointC:"26"}},
    {fields:{dewpointC:NaN}},{adjust:s=>{s.dewPoint.source.observedAt=earlier;}},
    {adjust:s=>{s.dewPoint.source.source="METAR";}}]){
    const r=replay(options);
    assert.equal(r.comfort,null);
    assert.equal(r.humidity,null);
    assert.equal(r.feelsLike.display,"95");
    assert.match(r.feelsLike.title,/Air temperature/);
  }
});
test("model, mismatched, expired and untrusted winds cannot contribute",()=>{
  const base=parseStandardWind("17010KT","METAR",at);
  for(const wind of [null,{...base,source:"MODEL"},{...base,observedAt:earlier},
    {...base,speedKt:NaN},{...base,speedKt:-1}])assert.equal(replay({fields:cold,wind}).feelsLike.display,"40");
  for(const context of [{metarStatus:'USED_LAST_GOOD'},{metarObservedAt:earlier},{metarStatus:'ERROR'}])
    assert.equal(replay({fields:cold,wind:base,context}).feelsLike.display,"40");
  assert.equal(replay({fields:cold,wind:base}).feelsLike.display,"33");
  assert.equal(replay({fields:cold,from:'METAR',age:60,wind:{...base,source:"ATIS"}}).feelsLike.display,"40");
});
test("missing, rejected, stale or offline temp cannot create comfort or feels-like",()=>{
  for(const opt of [{fields:{tempC:null}},{fields:{tempC:NaN}},{fields:{atisSourceIsCurrent:false}},
    {fields:{lastKnownGoodUsed:{atis:true}}},{fields:{atisFetchStatus:'ERROR'}},{context:{retained:true}},
    {state:{requestStatus:"ERROR"}},{state:{feedStatus:"OFFLINE"}},{preview:true},
    {age:60},{age:75,from:"METAR"},{fields:{atisAgeMinutes:60}},{fields:{metarAgeMinutes:75},from:"METAR"}]){
    assert.equal(replay(opt).comfort,null);
    assert.equal(replay(opt).feelsLike,null);
  }
  assert.equal(replay({age:59}).feelsLike.display,"113");
  assert.equal(replay({from:"METAR",age:74}).feelsLike.display,"113");
});
