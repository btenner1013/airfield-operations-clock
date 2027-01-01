import { parseAviationSky, type AviationSky } from "./aviationWeatherPriority.ts";
import { ATIS_OPERATIONAL_MINUTES } from "./atisAge.ts";
import { reportedFlightCategory } from "./currentSky.ts";
import { parseMetarObservedAt } from "./weatherRefresh.ts";
import type { Weather } from "./weatherTypes";
import { comfortLabel, feelsLike } from "./thermalComfort.ts";
import type { ReportedTemperature } from "./reportedTemperature";

export type TrendDirection = "up" | "down" | "steady";
export type CurrentTrendMetric = "ceiling" | "visibility" | "temperature";
export type TrendComparison = { direction:TrendDirection; referenceAt:string; updatedAt:string; lookbackHours:3 };
export type CeilingReading = { kind:"unlimited" } | { kind:"height"; feet:number };
type ObservationSource = "METAR" | "ATIS";
type SourceEvidence = { source:ObservationSource; observedAt:string|null; status:string|null; rejected:boolean; reportedAgeMinutes:number|null; ageValid:boolean };
type ReportedMetric<T> = { value:T|null; display:string|null; source:SourceEvidence|null; direction:TrendDirection|null };
type RetainedVisibility = { value:number; display:string; source:ObservationSource; observedAt:string };
export type CurrentOpsWeatherSnapshot = {
  updatedAt:string|null; referenceAt:string|null; lookbackHours:number|null; referenceSource:string|null; sampleCount:number|null;
  ceiling:ReportedMetric<CeilingReading>; visibility:ReportedMetric<number>; temperature:ReportedMetric<number>; dewPoint:ReportedMetric<number>;
  atisSky?:AviationSky|null;
  visibilityLastKnown?:RetainedVisibility|null;
};
export type CurrentWeatherTrends = Record<CurrentTrendMetric,TrendComparison|null>;
type CurrentReading<T> = { value:T; display:string; title:string };
export type CurrentWeatherReadings = {
  humidity:CurrentReading<number>|null;
  comfort:ReturnType<typeof comfortLabel>; feelsLike:ReturnType<typeof feelsLike>|null;
  usesOps:boolean; feedDelayed:boolean; ceiling:CurrentReading<CeilingReading>|null; visibility:CurrentReading<number>|null; temperature:CurrentReading<number>|null; dewPoint:CurrentReading<number>|null; trends:CurrentWeatherTrends;
};

// Two normal ten-minute updater cadences. A delay affects freshness, not
// the historical comparison attached to a displayed observation.
export const OPS_CURRENT_JSON_MAX_AGE_MINUTES = 20;
// Display evidence and C-17 eligibility have separate lifetimes. This does
// not authorize runway, wind, alert or current observation use after cutoff.
const SOURCE_MAX_AGE_MINUTES = { METAR:75, ATIS:90 };
const CURRENT_VISIBILITY_MAX_AGE_MINUTES = { METAR:55, ATIS:ATIS_OPERATIONAL_MINUTES };
const ATIS_UNLIMITED_MAX_AGE_MINUTES = ATIS_OPERATIONAL_MINUTES;
const object = (value:unknown):Record<string,unknown> => value!==null&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:{};
const string = (value:unknown):string|null => typeof value==="string"&&value.trim()?value.trim():null;
const number = (value:unknown):number|null => typeof value==="number"&&Number.isFinite(value)?value:null;
const inRange = (value:unknown,min:number,max:number):number|null => { const n=number(value);return n!==null&&n>=min&&n<=max?n:null; };
const emptyTrends = ():CurrentWeatherTrends => ({ceiling:null,visibility:null,temperature:null});

/** These feed fields are explicitly UTC. Reject ambiguous local dates and normalized invalid days. */
function timestamp(value:unknown):string|null {
  const text=string(value)?.replace(" ","T");
  if(!text||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?Z$/.test(text)) return null;
  const ms=Date.parse(text);
  if(!Number.isFinite(ms)) return null;
  const iso=new Date(ms).toISOString();
  return iso.slice(0,16)===text.slice(0,16)?iso:null;
}

/** Use only the upstream direction; unknown or contradictory symbol/text never means steady. */
export function normalizeReportedTrend(symbol:unknown,text:unknown):TrendDirection|null {
  const symbols:Record<string,TrendDirection>={"↑":"up","▲":"up","↓":"down","▼":"down","→":"steady","►":"steady","▶":"steady"};
  const words:Record<string,TrendDirection>={RISING:"up",FALLING:"down",STEADY:"steady"};
  const a=symbols[string(symbol)||""],b=words[string(text)?.toUpperCase()||""];
  return a&&b&&a===b?a:null;
}

function sourceEvidence(data:Record<string,unknown>,selected:unknown):SourceEvidence|null {
  if(selected!=="METAR"&&selected!=="ATIS") return null;
  const prefix=selected.toLowerCase(),lastGood=object(data.lastKnownGoodUsed);
  const reportedAge=data[`${prefix}AgeMinutes`];
  const ageValid=reportedAge===undefined||number(reportedAge)!==null&&Number(reportedAge)>=0;
  return {
    source:selected,observedAt:timestamp(data[`${prefix}ObservedZ`]),status:string(data[`${prefix}FetchStatus`])?.toUpperCase()||null,
    rejected:lastGood[prefix]===true||(selected==="ATIS"&&data.atisSourceIsCurrent===false)||!ageValid,
    reportedAgeMinutes:number(reportedAge),ageValid,
  };
}

function visibilityDisplay(value:number|null,raw:unknown):string|null {
  if(value===null) return null;
  if(raw===undefined) return `${value} SM`;
  const display=string(raw)?.toUpperCase(),match=display?.match(/^([PM]?)(?:(\d+)\s+)?(\d+(?:\.\d+)?)(?:\/(\d+))?\s*SM$/);
  if(!match||match[4]==="0"||match[2]&&!match[4]) return null;
  const displayed=match[4]?Number(match[2]||0)+Number(match[3])/Number(match[4]):Number(match[3]);
  return displayed===value?display!:null;
}

function normalizeRetainedVisibility(raw:unknown):RetainedVisibility|null {
  const reading=object(raw), value=inRange(reading.value,0,100);
  const display=visibilityDisplay(value,string(reading.display)), observedAt=timestamp(reading.observedZ);
  const source=reading.source;
  return value!==null&&display&&observedAt&&(source==="ATIS"||source==="METAR")?{value,display,source,observedAt}:null;
}

function matchingMetarBody(raw:string|null,observedAt:string|null) {
  if(!raw||!observedAt) return null;
  const core=raw.toUpperCase().replace(/\s+/g," ").trim().split(/\sRMK(?:\s|$)/)[0].replace(/=$/,"");
  if(!/^(?:(?:METAR|SPECI)\s+)?(?:COR\s+)?KMEM\s+(?:COR\s+)?\d{6}Z\b/.test(core)) return null;
  return parseMetarObservedAt(core,undefined,new Date(observedAt))===observedAt?core:null;
}

function confirmedMetarUnlimited(core:string|null):boolean {
  if(!core)return false;
  // Upstream null means either unlimited or missing. Never infer unlimited from
  // missing/malformed layers, even when another token happens to say CLR.
  if(core.split(/\s+/).some(token=>/^(?:BKN|OVC|VV)/.test(token)||
    /^(?:FEW|SCT)/.test(token)&&!/^(?:FEW|SCT)\d{3}(?:CB|TCU)?$/.test(token)||
    /^(?:CLR|SKC|NSC|NCD|CAVOK)/.test(token)&&!/^(?:CLR|SKC|NSC|NCD|CAVOK)$/.test(token))) return false;
  return parseAviationSky(core).ceilingUnlimited;
}

function selectedAtisWeatherBody(data:Record<string,unknown>,source:SourceEvidence|null):string|null {
  if(!source?.observedAt) return null;
  const raw=string(data.atisText)?.toUpperCase().replace(/\s+/g," ");
  const header=raw?.match(/^(?:K?MEM|MEMPHIS(?: INTL)?)\s+(?:(?:ARR(?:IVAL)?|DEP(?:ARTURE)?)\s+)?(?:D-)?ATIS\s+(?:(?:ARR(?:IVAL)?|DEP(?:ARTURE)?)\s+)?INFO(?:RMATION)?\s+([A-Z])\s+(\d{4})Z\b/);
  if(!raw||!header) return null;
  const [prefix,letter,hhmm]=header;
  if(hhmm!==source.observedAt.slice(11,16).replace(":","")) return null;
  if(data.atisReportedLetter!=null&&string(data.atisReportedLetter)?.toUpperCase()!==letter) return null;
  if(data.atisReportIdentity!=null&&string(data.atisReportIdentity)?.toUpperCase()!==`${letter}:${hhmm}Z`) return null;

  // This decision belongs to the selected ATIS weather body. Relay notices,
  // approach text, and appended copies of METAR are outside that observation.
  return raw.slice(prefix.length).split(/\b(?:A\d{4}|ALTIMETER|RMKS?|REMARKS?|NOTAMS?|NOTICE|TEXT FOR ATIS|SEND KMEM|METAR|SPECI|ADVISE|ADVS|ILS|VISUAL APPROACH|RUNWAY|RWY|RY)\b/)[0]
    .replace(/\b(FEW|SCT|BKN|OVC|VV)\s+(\d{3}(?:CB|TCU)?)(?![\w/])/g,"$1$2");
}

function confirmedAtisUnlimited(data:Record<string,unknown>,body:string|null):boolean {
  if(data.atisCeilingFt!==null||!body) return false;
  const clearText=/\b(?:SKY CLEAR|CEILING (?:IS )?UNLIMITED)\b/g;
  const sky=body.replace(clearText,"");
  if(/\b(?:BKN|OVC|VV)[A-Z0-9/]*\b|\b(?:BROKEN|OVERCAST|VERTICAL VISIBILITY|CEILING|OBSCUR[A-Z]*)\b/.test(sky)) return false;
  const tokens=sky.split(/[\s.,;=]+/);
  const skyToken=/^(?:(?:FEW|SCT)\d{3}(?:CB|TCU)?|CLR|SKC|NSC|NCD|CAVOK)$/;
  if(tokens.some(token=>/^(?:FEW|SCT|CLR|SKC|NSC|NCD|CAVOK)|^\/{3,}$/.test(token)&&!skyToken.test(token))) return false;
  return clearText.test(body)||parseAviationSky(sky).ceilingUnlimited;
}

/** Keep the selected JSON values and their arrows together; do not redo best-observation selection. */
export function normalizeCurrentOpsWeather(payload:unknown):CurrentOpsWeatherSnapshot|undefined {
  const data=object(payload);
  const keys=["ceilingFt","ceilingDisplay","visibilitySm","visibilityDisplay","tempC","obsFieldSources","ceilingTrend","ceilingTrendText","visibilityTrend","visibilityTrendText","tempTrend","tempTrendText","trendLookbackHours","trendReferenceSource","trendReferenceTimestampZ","trendSampleCount"];
  if(!keys.some(key=>Object.prototype.hasOwnProperty.call(data,key))) return undefined;
  const sources=object(data.obsFieldSources);
  let ceilingValue:CeilingReading|null=null,ceilingSource=sourceEvidence(data,sources.ceiling),ceilingDisplay:string|null=null;
  const atisBody=ceilingSource?.source==="ATIS"?selectedAtisWeatherBody(data,ceilingSource):null;
  const currentAtis=data.atisSourceIsCurrent===true&&ceilingSource?.status==="OK";
  const feet=inRange(data.ceilingFt,0,100000);
  if(feet!==null&&Number.isInteger(feet)) {
    const label=string(data.ceilingDisplay);
    if((label===null&&data.ceilingDisplay===undefined)||label?.replace(/,/g,"").toUpperCase()===`${feet} FT`) {
      ceilingValue={kind:"height",feet};ceilingDisplay=`${feet.toLocaleString("en-US")} FT`;
    }
  } else if(data.ceilingFt===null&&/^UNL(?:IMITED)?(?:\s*\(UNL\))?$/i.test(string(data.ceilingDisplay)||"")) {
    if(sources.ceiling==="ATIS"&&confirmedAtisUnlimited(data,atisBody)) {
      ceilingValue={kind:"unlimited"};ceilingDisplay="UNL";
      if(ceilingSource&&!currentAtis)ceilingSource.rejected=true;
    } else if((sources.ceiling==="METAR"||sources.ceiling==="NONE"&&data.atisCeilingFt==null)&&data.metarCeilingFt==null&&
        confirmedMetarUnlimited(matchingMetarBody(string(data.metar),timestamp(data.metarObservedZ)))) {
      ceilingValue={kind:"unlimited"};ceilingDisplay="UNL";ceilingSource=sourceEvidence(data,"METAR");
    }
  }
  const sourceCeiling=ceilingSource?data[`${ceilingSource.source.toLowerCase()}CeilingFt`]:undefined;
  if(sourceCeiling!==undefined&&ceilingValue?.kind==="height"&&sourceCeiling!==ceilingValue.feet) ceilingValue=null;
  // Unlimited alone verifies the ceiling, but supplies no cloud coverage.
  const decodedAtis=currentAtis&&atisBody&&ceilingValue?parseAviationSky(atisBody.replace(/\bSKY CLEAR\b/g,"CLR")):null;
  const atisSky=decodedAtis&&(ceilingValue?.kind==="unlimited"?decodedAtis.ceilingUnlimited:decodedAtis.ceilingFt===ceilingValue?.feet)
    ?decodedAtis:null;
  const visibilitySource=sourceEvidence(data,sources.visibility),visibilityValue=inRange(data.visibilitySm,0,100);
  let visDisplay=visibilityDisplay(visibilityValue,data.visibilityDisplay);
  const sourceVisibility=visibilitySource?data[`${visibilitySource.source.toLowerCase()}VisibilitySm`]:undefined;
  if(sourceVisibility!==undefined&&sourceVisibility!==visibilityValue) visDisplay=null;
  return {
    updatedAt:timestamp(data.allFeedsUpdatedZ),referenceAt:timestamp(data.trendReferenceTimestampZ),lookbackHours:number(data.trendLookbackHours),referenceSource:string(data.trendReferenceSource),sampleCount:number(data.trendSampleCount),
    ceiling:{value:ceilingValue,display:ceilingDisplay,source:ceilingSource,direction:normalizeReportedTrend(data.ceilingTrend,data.ceilingTrendText)},atisSky,
    visibility:{value:visibilityValue,display:visDisplay,source:visibilitySource,direction:normalizeReportedTrend(data.visibilityTrend,data.visibilityTrendText)},
    visibilityLastKnown:normalizeRetainedVisibility(data.visibilityLastKnown),
    temperature:{value:inRange(data.tempC,-100,60),display:null,source:sourceEvidence(data,sources.tempDp),direction:normalizeReportedTrend(data.tempTrend,data.tempTrendText)},
    dewPoint:{value:inRange(data.dewpointC,-100,60),display:null,source:sourceEvidence(data,sources.tempDp),direction:null},
  };
}

function isCurrent(time:string|null,nowMs:number,maxMinutes:number):boolean {
  const age=time?(nowMs-Date.parse(time))/60000:NaN;
  return Number.isFinite(age)&&age>=-5&&age<maxMinutes;
}
function usableSource(source:SourceEvidence|null,updatedAt:string,nowMs:number,maxAgeMinutes?:number):source is SourceEvidence {
  if(!source||source.rejected||!source.status||!["OK","WARN_SOURCE"].includes(source.status)) return false;
  const maximum=maxAgeMinutes??SOURCE_MAX_AGE_MINUTES[source.source];
  if(source.reportedAgeMinutes!==null&&source.reportedAgeMinutes>=maximum) return false;
  return isCurrent(source.observedAt,nowMs,maximum)&&Date.parse(source.observedAt!)<=Date.parse(updatedAt)+5*60000;
}
function validReference(snapshot:CurrentOpsWeatherSnapshot):boolean {
  if(snapshot.lookbackHours!==3||snapshot.referenceSource!=="3HR_HISTORY"||!snapshot.referenceAt||!snapshot.updatedAt||snapshot.sampleCount===null||!Number.isInteger(snapshot.sampleCount)||snapshot.sampleCount<1) return false;
  const elapsed=Date.parse(snapshot.updatedAt)-Date.parse(snapshot.referenceAt);
  // allFeedsUpdatedZ is minute-precision; the updater reference retains seconds.
  return elapsed>0&&elapsed<=3*3600000+60000;
}

function reportedComparison(snapshot:CurrentOpsWeatherSnapshot,metric:CurrentTrendMetric):TrendComparison|null {
  const direction=snapshot[metric].direction;
  if(!direction||!validReference(snapshot))return null;
  return {direction,referenceAt:snapshot.referenceAt!,updatedAt:snapshot.updatedAt!,lookbackHours:3};
}

function reportedSource(source:SourceEvidence|null,latest:number,nowMs:number):source is SourceEvidence {
  return !!source?.ageValid&&
    /^(?:OK|WARN_SOURCE|STALE_SOURCE|USED_LAST_GOOD|WARN_LAST_GOOD|STALE_LAST_GOOD)$/.test(source.status??"")&&
    isCurrent(source.observedAt,nowMs,Infinity)&&Date.parse(source.observedAt!)<=latest;
}

/** VIS, CEILING and the category use the same dated, validated observation fields. */
export function resolveReportedFlight(snapshot:CurrentOpsWeatherSnapshot|null|undefined,nowMs:number,
    legacy?:Pick<Weather,"source"|"rawMetar"|"metarObsIso">) {
  let visibility:CurrentReading<number>|null=null,ceiling:CurrentReading<CeilingReading>|null=null;
  if(snapshot&&isCurrent(snapshot.updatedAt,nowMs,Infinity)) {
    const latest=Date.parse(snapshot.updatedAt!)+5*60000;
    const validTime=(time:string|null)=>isCurrent(time,nowMs,Infinity)&&Date.parse(time!)<=latest;
    const {value,display,source}=snapshot.visibility;
    const retained=snapshot.visibilityLastKnown;
    if(value!==null&&display&&reportedSource(source,latest,nowMs)) {
      visibility={value,display,title:`${source.source} ${source.observedAt}`};
    } else if(retained&&validTime(retained.observedAt)&&Date.parse(retained.observedAt)<=Date.parse(snapshot.updatedAt!)) {
      visibility={value:retained.value,display:retained.display,title:`${retained.source} ${retained.observedAt}`};
    }
    const sky=snapshot.ceiling;
    if(sky.value&&sky.display&&reportedSource(sky.source,latest,nowMs)) {
      ceiling={value:sky.value,display:sky.display,title:`${sky.source.source} ${sky.source.observedAt}`};
    }
  } else if(!snapshot&&legacy?.source==="METAR") {
    // Older installations can have only the dated raw METAR. Never fill omissions in a selected snapshot from it.
    const observedAt=timestamp(legacy.metarObsIso);
    const body=matchingMetarBody(string(legacy.rawMetar),observedAt);
    if(body&&isCurrent(observedAt,nowMs,Infinity)) {
      const sky=parseAviationSky(body);
      const token=body.match(/(?:^|\s)([PM]?(?:\d+ )?\d+(?:\/\d+)?)SM(?:\s|$)/)?.[1];
      const value=inRange(sky.visibilitySm,0,99),display=visibilityDisplay(value,token?token+" SM":null);
      if(value!==null&&display)visibility={value,display,title:"METAR "+observedAt};
      const title="METAR "+observedAt;
      if(sky.ceilingFt!==null)ceiling={value:{kind:"height",feet:sky.ceilingFt},
        display:`${sky.ceilingCoverage} ${sky.ceilingFt.toLocaleString("en-US")} FT`,title};
      else if(confirmedMetarUnlimited(body))ceiling={value:{kind:"unlimited"},display:"UNL",title};
    }
  }
  const category=reportedFlightCategory(visibility?.value??null,ceiling?.value.kind==="height"?ceiling.value.feet:null,
    ceiling?.value.kind==="unlimited",visibility?.display[0]);
  return {visibility,ceiling,category};
}

/** Display the comparison made when the observation was published. It
 * never extends the lifetime of an operational reading or a flyby. */
export function resolveDisplayTrends(snapshot:CurrentOpsWeatherSnapshot|null|undefined, nowMs:number,
    flight:ReturnType<typeof resolveReportedFlight>|null, currentTemperature:CurrentWeatherReadings["temperature"],
    retainedTemperature:ReportedTemperature|null):CurrentWeatherTrends {
  const trends=emptyTrends();
  if(!flight||!snapshot||!isCurrent(snapshot.updatedAt,nowMs,Infinity))return trends;
  const latest=Date.parse(snapshot.updatedAt!)+5*60000;
  const {visibility,ceiling,temperature}=snapshot;
  // visibilityLastKnown and the temperature cache can belong to a different
  // report. Never attach the new report's comparison to a separate fallback.
  if(flight.visibility&&flight.visibility.value===visibility.value&&flight.visibility.display===visibility.display&&
      reportedSource(visibility.source,latest,nowMs))trends.visibility=reportedComparison(snapshot,"visibility");
  if(flight.ceiling&&flight.ceiling.display===ceiling.display&&reportedSource(ceiling.source,latest,nowMs))
    trends.ceiling=reportedComparison(snapshot,"ceiling");
  const sameTemperature=currentTemperature?currentTemperature.value===temperature.value:
    retainedTemperature&&retainedTemperature.celsius===temperature.value&&
    retainedTemperature.source===temperature.source?.source&&retainedTemperature.observedAt===temperature.source.observedAt;
  if(sameTemperature&&reportedSource(temperature.source,latest,nowMs))
    trends.temperature=reportedComparison(snapshot,"temperature");
  return trends;
}

/** A pass needs both selected fields inside their own source lifetimes.
 * Do not promote a saved report or visibilityLastKnown, or apply the shorter
 * trend/operational windows to a decorative aircraft. */
export function hasCurrentFlightSources(weather:Weather,nowMs:number):boolean {
  if(weather.requestStatus==="ERROR"||weather.feedStatus==="OFFLINE"||weather.wxAlertSourceContext?.retained)return false;
  const snapshot=weather.currentOpsWeather;
  if(snapshot===undefined)return weather.source==="METAR"&&["OK","WARN_SOURCE"].includes(weather.metarFetchStatus)&&
    isCurrent(weather.metarObsIso,nowMs,SOURCE_MAX_AGE_MINUTES.METAR);
  if(!snapshot||!isCurrent(snapshot.updatedAt,nowMs,Infinity))return false;
  return [snapshot.visibility,snapshot.ceiling].every(metric=>metric.value!==null&&!!metric.display&&
    usableSource(metric.source,snapshot.updatedAt!,nowMs)&&
    (metric.source.source!=="ATIS"||weather.wxAlertSourceContext?.atisSourceIsCurrent===true));
}

// Preserve a missing sample through cache round trips. Legacy snapshots used
// zero as a placeholder (including Math.round(null)), so it has no provenance.
export function modelHumidity(raw:unknown,observedAt:unknown):CurrentReading<number>|null {
  const rh=inRange(raw,0,100), at=timestamp(observedAt);
  if(rh===null||!at||Math.round(rh)===0) return null;
  const value=Math.round(rh);
  return {value,display:String(value),title:`Open-Meteo model ${at}`};
}

/** Recheck generation and each selected observation on every render, including after sleep. */
export function resolveCurrentWeatherReadings(weather:Weather,nowMs:number,simulated=false,wind=weather.currentWind):CurrentWeatherReadings {
  const snapshot=weather.currentOpsWeather,result:CurrentWeatherReadings={usesOps:!simulated&&snapshot!==undefined,feedDelayed:false,ceiling:null,visibility:null,temperature:null,dewPoint:null,humidity:null,comfort:null,feelsLike:null,trends:emptyTrends()};
  if(simulated||!snapshot||weather.requestStatus==="ERROR"||weather.feedStatus==="OFFLINE") return result;
  // Missing/malformed/future generations are not evidence. An older generation can
  // still contain a current METAR/ATIS; never renew that observation's own age.
  if(!isCurrent(snapshot.updatedAt,nowMs,Infinity)) return result;
  result.feedDelayed=!isCurrent(snapshot.updatedAt,nowMs,OPS_CURRENT_JSON_MAX_AGE_MINUTES);
  const updatedAt=snapshot.updatedAt!;
  const read=<T>(metric:ReportedMetric<T>,name:string,display:string|null,maxAgeMinutes?:number):CurrentReading<T>|null=>{
    if(metric.value===null||display===null||!usableSource(metric.source,updatedAt,nowMs,maxAgeMinutes)) return null;
    return {value:metric.value,display,title:`Ops JSON ${name}; ${metric.source.source} ${metric.source.observedAt} (${metric.source.status}); JSON updated ${updatedAt}`};
  };
  const atisUnlimited=snapshot.ceiling.source?.source==="ATIS"&&snapshot.ceiling.value?.kind==="unlimited";
  result.ceiling=read(snapshot.ceiling,"ceiling",snapshot.ceiling.display,atisUnlimited?ATIS_UNLIMITED_MAX_AGE_MINUTES:undefined);
  const visibility=snapshot.visibility, visibilitySource=visibility.source;
  if(visibilitySource?.status==="OK") {
    result.visibility=read(visibility,"visibility",visibility.display,CURRENT_VISIBILITY_MAX_AGE_MINUTES[visibilitySource.source]);
  }
  const temp=snapshot.temperature.value;
  result.temperature=read(snapshot.temperature,"actual temperature",temp===null?null:String(Math.round(temp*9/5+32)));
  const dewPoint=snapshot.dewPoint;
  if(dewPoint?.value!=null) result.dewPoint=read(dewPoint,"dew point",String(Math.round(dewPoint.value*9/5+32))+"°F");
  // Use the selected tempDp pair before rounding to Fahrenheit. Retained
  // temperature and the longer ATIS display lifetime cannot renew humidity.
  const source=snapshot.temperature.source;
  const t=inRange(result.temperature?.value,-100,60),td=inRange(result.dewPoint?.value,-100,60);
  const context=weather.wxAlertSourceContext;
  if(t!==null&&source?.observedAt&&!context?.retained&&
     (source.source!=="ATIS"||context?.atisSourceIsCurrent!==false&&usableSource(source,updatedAt,nowMs,ATIS_OPERATIONAL_MINUTES))) {
    let rh:number|null=null;
    if(td!==null&&td<=t&&source.source===dewPoint.source?.source&&source.observedAt===dewPoint.source.observedAt&&
       (source.source!=="ATIS"||usableSource(dewPoint.source,updatedAt,nowMs,ATIS_OPERATIONAL_MINUTES))) {
      // Magnus saturation vapor pressure ratio over water.
      const exponent=(c:number)=>17.625*c/(243.04+c);
      rh=100*Math.exp(exponent(td)-exponent(t));
      const value=Math.round(rh);
      result.humidity={value,display:String(value),title:`Calculated from ${source.source} ${source.observedAt}`};
      result.comfort=comfortLabel(td*9/5+32);
    }
    result.feelsLike=feelsLike(t*9/5+32,rh,wind,context,source.observedAt,nowMs);
  }
  for(const metric of ["ceiling","visibility","temperature"] as const) {
    if(result[metric]&&!result.feedDelayed)result.trends[metric]=reportedComparison(snapshot,metric);
  }
  return result;
}
