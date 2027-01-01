"use client";

import { solarLighting, solarPhotoFilter } from "./solarTransition";
import { useSolarWallpaper } from "./useSolarWallpaper";
import { sourceOverOpacities } from "./solarWallpaper";
import { observedSceneWeather } from "./observedSceneWeather";
import { restoreReportedTemperature, validateReportedTemperature, lastTemperatureLabel } from "./reportedTemperature";
import { useEffect, useMemo, useRef, useState, useCallback, type CSSProperties } from "react";
import { useSystemClock, type ClockDebug } from "./useClock";
import { formatClockStatus } from "./clockSync";
import type { Intensity } from "./weatherFx";
import { buildWeatherEffects, type WeatherDemo } from "./weatherController";
import PrecipCanvas from "./PrecipCanvas";
import PreviewLab from "./PreviewLab";
import { NO_LIGHTNING, compactLightningDisplay, lightningForAnimation, lightningPlacement, parseCurrentLightning, type LightningLevel, type LightningReport, type LightningTone } from "./lightning";
import { useLightningScheduler } from "./useLightning";
import { applyStructuredTaf, extractAviationPhenomena, parseAviationSky, resolveOperationalWeather } from "./aviationWeatherPriority";
import { OUT_OF_ORDER_TAF, isCurrentObservedWind, withOptionalWeatherDeadline, classifyMetarFreshness, classifyPublishedMetarFreshness, classifyTafFreshness, createRefreshCoordinator, installWeatherRefreshLifecycle, mergeWeather, opsWeatherRegressed, parseMetarObservedAt, restoreRunwayOperationsCache, restoreWeatherCache, serializeWeatherCache } from "./weatherRefresh";
import { OPS_WEATHER_CACHE_KEY, readOpsWeatherFeeds, restoreOpsWeatherSnapshot, selectOpsWeatherSnapshot, type OpsBoardWeather } from "./opsWeatherFeed";
import { calculateBirdObservationAge, formatBwcCalendarStamp, parseAhasTimestampIso } from "./birdWatch";
import { compactRvrRange, currentRvr, readRvrObservations } from "./runwayVisualRange";
import "./clock-rvr.css";
import { readWindShearAtis, advanceWindShear, presentWindShear } from "./windShear";
import type { CloudCoverage, Forecast, SolarDay, Theme, Weather, WeatherFetchResult } from "./weatherTypes";
import { sceneFor, sceneForEffects, type SolarPhase } from "./wallpaper";
import HolidayDisplay from "./HolidayDisplay";
import { flybyPolicy } from "./flyby";
import { applyNwsPrecipitation, describePrecipitationSource, parseNwsHourlyPrecipitation } from "./nwsPrecipitation";
import { isLastKnownWind, parseStandardWind, resolveCurrentWind, windAtDisplayTime, type CurrentWindRecord } from "./currentWind";
import WindInstrument from "./WindInstrument";
import SceneryWindsock from "./SceneryWindsock";
import RunwayPlacement from "./RunwayPlacement";
import { markRunwayOperationsLastKnown } from "./runwayOperations";
import WeatherIcon, { WindDetailLabel, WindSymbol, squallPrecipitationCodes } from "./WeatherIcon";
import FutureWxCard from "./FutureWxCard";
import { futureWxTaf, futureWxTimeline } from "./tafHandoff";
import { readHourlyTemperatures, eventTemperatureF } from "./forecastTemperature";
import RunwaySceneLights from "./RunwaySceneLights";
import { buildFutureWxEvents, futureWxTime } from "./futureWxEvents";
import SolarLunarInstrument from "./SolarLunarInstrument";
import BirdWatchGlyph from "./BirdWatchGlyph";
import CurrentWeatherTrend from "./CurrentWeatherTrend";
import { hasCurrentFlightSources, modelHumidity, normalizeCurrentOpsWeather, resolveCurrentWeatherReadings, resolveDisplayTrends, resolveReportedFlight } from "./currentWeatherTrends";
import OperationalWarning from "./OperationalWarning";
import { resolveWeatherAlertPlacement } from "./weatherAlertPlacement";
import { describeForecastSources, formatForecastWind } from "./forecastPresentation";
import { currentWeatherPresentation, currentLightningPresentation, lightningReportForDisplay } from "./currentWeatherPresentation";
import { modelWeatherFromCode } from "./modelWeather";
import { resolveMoonPreview, showLunarInformation } from "./solarLunar";
import { formatForecastProbability, normalizeFutureSkyDisplay, normalizePrecipitationProbability } from "./futureWeather";
import { resolveLightningDisplay, resolveWxAlertDisplay } from "./alertPresentation";

import { flightCategoryDisplayColor, getFlightCategory, restrictiveReading, visualCloudCoverage } from "./currentSky";

type Phase = SolarPhase;
type DebugWindMode = "variable"|"calm"|"directional"|"gust"|"sector";
type DebugWxAlert = "none"|"info"|"caution"|"warning";
// Normalized scene object (Phase 2A): the single source of truth the renderer reads, kept
// deliberately separate from weather parsing so animation layers never re-parse METAR.
type SceneModel = { baseScene:string; cloudCoverage:CloudCoverage; cloudBaseFt:number|null; phenomena:string[]; intensity:"light"|"moderate"|"heavy"; vicinityOnly:boolean; windDirectionDeg:number|null; windSpeedKt:number; gustKt:number|null; visibilitySm:number|null; timePhase:Phase };

const CONFIG = { title:"AIRFIELD OPERATIONS", airportCode:"KMEM", locationName:"Memphis, Tennessee", latitude:35.0424, longitude:-89.9767, timeZone:"America/Chicago", weatherRefreshMinutes:2, opsBoardWeatherUrl:"https://btenner1013.github.io/kmem-ops-board/weather.json",
  // Gridpoint for the KMEM coordinates, resolved once because the field does not move.
  // Re-derive with: https://api.weather.gov/points/35.0424,-89.9767 -> properties.forecastHourly
  nwsHourlyUrl:"https://api.weather.gov/gridpoints/MEG/45,62/forecast/hourly" };
const FALLBACK_WIND:CurrentWindRecord={directionType:"calm",directionDegrees:null,speedKt:0,gustKt:null,variableFromDegrees:null,variableToDegrees:null,source:"MODEL",observedAt:null,raw:"00000KT"};
const FALLBACK: Weather = { temperatureF:84, feelsLikeF:84, condition:"neutral", description:"Weather unavailable", currentWind:FALLBACK_WIND, humidity:null, sunriseLocal:"--:--", sunsetLocal:"--:--", solarDays:[], observationTime:"", forecast:[], operationalWeather:null, currentLightning:{...NO_LIGHTNING}, tafHazards:[], wxAlertText:"", wxAlertTone:"none", wxAlertPulse:false, wxAlertFlash:false, wxAlertVisible:false, birdRisk:"UNAVAILABLE", birdBasis:"—", birdUpdated:"—", source:"MODEL", cloudCoverage:"CLR", cloudBaseFt:null, visibilitySm:null, phenomena:[], metarObsIso:null, tafIssueIso:null, tafValidStartIso:null, tafValidEndIso:null, metarFetchStatus:"UNKNOWN", tafFetchStatus:"UNKNOWN", bwcFetchStatus:"UNKNOWN", feedStatus:"DEGRADED", requestStatus:"IDLE", lastRefreshAttemptIso:null, lastRefreshSuccessIso:null, feedError:"NO DATA" };
const DEBUG_THEMES: Theme[] = ["clear","partly-cloudy","overcast","rain","heavy-rain","thunderstorm","fog","snow","night","sunrise","sunset"];

function parts(date:Date, zone:string) {
  return Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone:zone, hourCycle:"h23", weekday:"long", day:"2-digit", month:"short", year:"numeric", hour:"2-digit", minute:"2-digit", second:"2-digit", timeZoneName:"short" }).formatToParts(date).map(p=>[p.type,p.value]));
}
function dateLine(p:Record<string,string>) { return `${p.weekday.toUpperCase()} • ${p.day} ${p.month.toUpperCase()} ${p.year}`; }
function julian4(date:Date) {
  const p = parts(date, CONFIG.timeZone); const y=Number(p.year), m=Number(new Intl.DateTimeFormat("en-US",{timeZone:CONFIG.timeZone,month:"numeric"}).format(date)), d=Number(p.day);
  const doy=Math.floor((Date.UTC(y,m-1,d)-Date.UTC(y,0,0))/86400000);
  return `${y%10}${String(doy).padStart(3,"0")}`;
}
function getMoonPhase(date: Date): { phase: number; name: string } {
  // Calibrated to July 14, 2026 05:57 UTC New Moon (timeanddate.com Memphis baseline)
  const knownNewMoon = new Date(Date.UTC(2026, 6, 14, 5, 57));
  const synodicMonth = 29.53058867;
  const diffDays = (date.getTime() - knownNewMoon.getTime()) / 86400000;
  const phase = ((diffDays % synodicMonth) + synodicMonth) % synodicMonth;
  const norm = phase / synodicMonth;
  let name = "NEW MOON";
  if (norm >= 0.015 && norm < 0.235) name = "WAXING CRESCENT";
  else if (norm >= 0.235 && norm <= 0.255) name = "FIRST QUARTER";
  else if (norm > 0.255 && norm < 0.485) name = "WAXING GIBBOUS";
  else if (norm >= 0.485 && norm <= 0.515) name = "FULL MOON";
  else if (norm > 0.515 && norm < 0.735) name = "WANING GIBBOUS";
  else if (norm >= 0.735 && norm <= 0.755) name = "LAST QUARTER";
  else if (norm > 0.755 && norm < 0.985) name = "WANING CRESCENT";
  return { phase: norm, name };
}
function bearingToCardinal(deg:number):string { const pts=["N","NNE","NE","ENE","E","ESE","SE","SSE","S","SSW","SW","WSW","W","WNW","NW","NNW"]; return pts[Math.round(deg/22.5)%16]; }
function mapCode(code:number, _wind:number) {
  return modelWeatherFromCode(code);
}
function coverageFromCondition(c:Theme):CloudCoverage { return c==="overcast"?"OVC":c==="partly-cloudy"?"SCT":c==="clear"?"CLR":c==="fog"?"OVC":"BKN"; }
function phenomenaFromCondition(c:Theme):string[] { return c==="heavy-rain"?["+RA"]:c==="rain"?["RA"]:c==="snow"?["SN"]:c==="thunderstorm"?["TSRA"]:c==="fog"?["FG"]:[]; }
function deriveIntensity(phenomena:string[]):"light"|"moderate"|"heavy" {
  if(phenomena.some(p=>p.startsWith("+"))) return "heavy";
  const precip=phenomena.filter(p=>/(?:DZ|RA|SN|SG|PL|GR|GS|UP)/.test(p));
  if(!precip.length) return "light";
  return precip.every(p=>p.startsWith("-")||p.startsWith("VC"))?"light":"moderate";
}
// Assemble the normalized scene object from the resolved weather, active condition, and solar phase.
// `debug` forces phenomena to match the simulated condition so debug scenes animate correctly.
function buildScene(weather:Weather, condition:Theme, phase:Phase, debug:boolean):SceneModel {
  const live=weather.phenomena||[];
  const phenomena=debug||!live.length?phenomenaFromCondition(condition):live;
  const coverage=debug?coverageFromCondition(condition):(weather.cloudCoverage||"CLR");
  return { baseScene:sceneFor(condition,phase,coverage), cloudCoverage:coverage, cloudBaseFt:debug?null:(weather.cloudBaseFt??null), phenomena, intensity:deriveIntensity(phenomena), vicinityOnly:phenomena.length>0&&phenomena.every(p=>p.startsWith("VC")), windDirectionDeg:weather.currentWind.directionDegrees, windSpeedKt:weather.currentWind.speedKt, gustKt:weather.currentWind.gustKt, visibilitySm:debug?null:(weather.visibilitySm??null), timePhase:phase };
}
// --- Phase 2B cloud-motion helpers -----------------------------------------
// Depth tier from the reported ceiling: low clouds sit lower/darker/faster, high ones finer/slower.
function cloudTier(baseFt:number|null):"low"|"mid"|"high" { return baseFt==null?"mid":baseFt<=3000?"low":baseFt<=10000?"mid":"high"; }
// Turn METAR wind into a slowed drift vector for the cloud layers. Meteorological direction is where
// the wind comes FROM, so clouds travel toward the opposite bearing. nx is a horizontal sign (±1 tile
// per loop) so motion is always mostly lateral; ny (-1..1) adds a subtle vertical bias. Speed maps to
// a capped loop duration (seconds) — larger wind → shorter loop.
function cloudVector(dirDeg:number|null, speedKt:number, gustKt:number|null):{nx:number;ny:number;dur:number} {
  let nx:number, ny:number;
  if(dirDeg==null){ nx=1; ny=0; } // variable / unknown → gentle default drift, never randomized
  else { const to=(dirDeg+180)*Math.PI/180, dx=Math.sin(to), dy=-Math.cos(to);
    nx=dx<-1e-6?-1:1; ny=Math.max(-1,Math.min(1,Math.round(dy))); } // near-zero E/W (due N/S wind) → default east
  const s=Math.max(0,speedKt||0);
  let dur=s<=5?320:s<=15?220:s<=25?150:s<=40?100:78; // higher speed → shorter loop, capped at 40kt+
  if(gustKt&&gustKt>s) dur=Math.round(dur*(1-Math.min(0.12,(gustKt-s)/200))); // gusts nudge slightly faster
  return {nx,ny,dur};
}
function signedCelsius(token:string) { return token.startsWith("M")?-Number(token.slice(1)):Number(token); }
function cToF(c:number) { return Math.round((c*9/5)+32); }
function parseMetar(raw:string) {
  const sky=parseAviationSky(raw), operationalWeather=resolveOperationalWeather({text:raw,...sky,sourceKind:"METAR"}), currentLightning=parseCurrentLightning(raw), temp=raw.match(/\s(M?\d{2})\/(?:M?\d{2}|XX)\s/);
  return { condition:operationalWeather.condition, description:operationalWeather.label, operationalWeather, currentLightning, temperatureF:temp?cToF(signedCelsius(temp[1])):null };
}
// Open-Meteo unixtime values are absolute UTC seconds, so every timestamp converts on its
// own. A single utc_offset_seconds applied to the whole series silently shifts every hour
// after a DST transition, which the strict PoP period match then drops as unmatched.
function localClock(epochSeconds:number):string {
  if(!Number.isFinite(epochSeconds)) return "--:--";
  const date=new Date(Number(epochSeconds)*1000);
  if(!Number.isFinite(date.getTime())) return "--:--";
  const parts=Object.fromEntries(new Intl.DateTimeFormat("en-US",{timeZone:CONFIG.timeZone,hourCycle:"h23",hour:"2-digit",minute:"2-digit"}).formatToParts(date).map(x=>[x.type,x.value]));
  const hour=parts.hour==="24"?"00":parts.hour;
  return `${hour.padStart(2,"0")}:${parts.minute.padStart(2,"0")}`;
}
async function getModelWeather(signal?:AbortSignal):Promise<Weather> {
  const url=`https://api.open-meteo.com/v1/forecast?latitude=${CONFIG.latitude}&longitude=${CONFIG.longitude}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m&hourly=temperature_2m,weather_code,precipitation_probability&daily=sunrise,sunset&temperature_unit=fahrenheit&wind_speed_unit=kn&timezone=${encodeURIComponent(CONFIG.timeZone)}&forecast_days=2&timeformat=unixtime`;
  const r=await fetch(url,{signal}); if(!r.ok) throw new Error("weather"); const j=await r.json(); const mapped=mapCode(j.current.weather_code,j.current.wind_speed_10m);
  // The timezone parameter still anchors the daily blocks to local midnight; only the
  // timestamps themselves become absolute.
  const tm=(seconds:number)=>localClock(seconds), utcIso=(seconds:number)=>new Date(Number(seconds)*1000).toISOString();
  const start=Math.max(0,j.hourly.time.findIndex((t:number)=>t>=j.current.time));
  const fetchedAt=new Date().toISOString();
  const forecast:Forecast[]=[0,1,2,3,4,5,6,7,8,9].map(offset=>start+offset).filter(i=>i>=0&&i<j.hourly.time.length).map(i=>{const condition=mapCode(j.hourly.weather_code[i],0),validTime=utcIso(j.hourly.time[i]);return {time:tm(j.hourly.time[i]),iso:validTime,temperatureF:Math.round(j.hourly.temperature_2m[i]),...condition,precipitationProbability:normalizePrecipitationProbability(j.hourly.precipitation_probability[i]),precipitationSource:"Open-Meteo",precipitationValidTime:validTime,precipitationFetchedAt:fetchedAt,precipitationAgeMinutes:0,source:"MODEL",operationalWeather:null}});
  const windDegrees=Math.round(j.current.wind_direction_10m);
  const windSpeedKt=Math.round(j.current.wind_speed_10m), currentIso=utcIso(j.current.time), normalizedDirection=windDegrees===0?360:windDegrees;
  const modelWindToken=windSpeedKt===0?"00000KT":`${String(normalizedDirection).padStart(3,"0")}${String(windSpeedKt).padStart(2,"0")}KT`;
  const currentWind=parseStandardWind(modelWindToken,"MODEL",currentIso)??FALLBACK_WIND;
  const solarDays:SolarDay[]=j.daily.time.map((seconds:number,i:number)=>({date:dateKey(new Date(Number(seconds)*1000),CONFIG.timeZone),sunriseLocal:tm(j.daily.sunrise[i]),sunsetLocal:tm(j.daily.sunset[i])}));
  return {modelObsIso:currentIso,modelHourlyTemperatures:readHourlyTemperatures(j.hourly.time,j.hourly.temperature_2m),temperatureF:Math.round(j.current.temperature_2m),feelsLikeF:Math.round(j.current.apparent_temperature),...mapped,currentWind,humidity:modelHumidity(j.current.relative_humidity_2m,currentIso)?.value??null,sunriseLocal:solarDays[0]?.sunriseLocal||"--:--",sunsetLocal:solarDays[0]?.sunsetLocal||"--:--",solarDays,observationTime:currentIso,forecast,operationalWeather:null,currentLightning:{...NO_LIGHTNING},tafHazards:[],wxAlertText:"",wxAlertTone:"none",wxAlertPulse:false,wxAlertFlash:false,wxAlertVisible:false,birdRisk:"UNAVAILABLE",birdBasis:"—",birdUpdated:"—",source:"MODEL",cloudCoverage:coverageFromCondition(mapped.condition),cloudBaseFt:null,visibilitySm:null,phenomena:mapped.phenomena,metarObsIso:null,tafIssueIso:null,tafValidStartIso:null,tafValidEndIso:null,metarFetchStatus:"UNKNOWN",tafFetchStatus:"UNKNOWN",bwcFetchStatus:"UNKNOWN",feedStatus:"DEGRADED",requestStatus:"IDLE",lastRefreshAttemptIso:null,lastRefreshSuccessIso:null,feedError:null};
}
function upstreamStatus(value:string|undefined) { return (value||"UNKNOWN").trim().toUpperCase(); }
function resolveCurrentLightning(ops:OpsBoardWeather, metarFallback:LightningReport):LightningReport {
  const sev = ops.lightningSeverity?.toLowerCase();
  const levelMap:Record<string,LightningLevel>={none:"none",distant:"distant",vicinity:"vicinity",station:"station",active_field:"station",active:"station",warning:"station",severe:"severe"};
  if (sev && sev in levelMap) {
    const level=levelMap[sev];
    const opsSource=(ops.lightningSource||"").toUpperCase(), sourceTime=opsSource==="ATIS"?ops.atisObservedZ||null:ops.metarObservedZ||null;
    const lightningFetchStatus=opsSource==="ATIS"?ops.atisFetchStatus:ops.metarFetchStatus;
    const atisSource=opsSource==="ATIS";
    const isStale=atisSource ? ops.atisSourceIsCurrent===false||ops.lastKnownGoodUsed?.atis===true||lightningFetchStatus?.toUpperCase()!=="OK"
      : /STALE|LAST_GOOD/.test(String(lightningFetchStatus||"").toUpperCase());
    if (level === "none") return {...NO_LIGHTNING,source:"ops-feed",sourceTime,isStale,atisSource};
    const toneRaw=ops.lightningTone?.toLowerCase();
    const tone:LightningTone=toneRaw==="red"||toneRaw==="blue"||toneRaw==="green"||toneRaw==="yellow"?toneRaw:metarFallback.tone;
    const source="ops-feed" as const;
    const awareness = ops.lightning || metarFallback.awareness || ops.lightningLogText || (level === "vicinity" ? "⚡ VCTS 5-10 NM" : "⛈️ TS OVER FIELD");
    return {
      level,
      source,
      code: metarFallback.code || "TS",
      frequency: metarFallback.frequency,
      types: metarFallback.types,
      directions: metarFallback.directions,
      awareness,
      tone,
      flash:typeof ops.lightningFlash==="boolean"?ops.lightningFlash:metarFallback.flash,
      pulse:typeof ops.lightningPulse==="boolean"?ops.lightningPulse:metarFallback.pulse,
      isStale,atisSource,
      sourceTime
    };
  }
  return {...metarFallback,sourceTime:ops.metarObservedZ||null,isStale:/STALE|LAST_GOOD/.test(String(ops.metarFetchStatus||"").toUpperCase())};
}
async function getWeather(readRetained:()=>OpsBoardWeather|null,signal?:AbortSignal):Promise<WeatherFetchResult & {opsSnapshot?:OpsBoardWeather|null;delivery?:string}> {
  const feed=readOpsWeatherFeeds(CONFIG.opsBoardWeatherUrl,signal,readRetained);
  // NWS gridpoint PoP is preferred over the model's own: it is the product line the KMEM TAF
  // is written against. A failure here is not a weather failure, so it degrades to the
  // Open-Meteo PoP already on the rows rather than blanking the forecast card.
  const nws=withOptionalWeatherDeadline(optionalSignal=>fetch(CONFIG.nwsHourlyUrl,{signal:optionalSignal,headers:{Accept:"application/geo+json"}}).then(async response=>{
    if(!response.ok) throw new Error(`NWS HTTP ${response.status}`);
    return parseNwsHourlyPrecipitation(await response.json(),new Date().toISOString());
  }),signal);
  const [modelResult,feedResult,nwsResult]=await Promise.allSettled([withOptionalWeatherDeadline(optionalSignal=>getModelWeather(optionalSignal),signal),feed,nws]);
  if(signal?.aborted) throw new DOMException("Weather refresh aborted","AbortError");
  const modelValid=modelResult.status==="fulfilled", modelWeather=modelValid?modelResult.value:{...FALLBACK};
  const nwsSamples=nwsResult.status==="fulfilled"?nwsResult.value:[];
  const model=nwsSamples.length?{...modelWeather,forecast:applyNwsPrecipitation(modelWeather.forecast,nwsSamples)}:modelWeather;
  if(feedResult.status==="rejected")return {weather:{...model,feedStatus:"DEGRADED",feedError:"FEED FETCH FAILED"},metarValid:false,tafValid:false,modelValid,windValid:false,feedReached:false};
  const {pages,snapshot,ops:observation,retainedOps,feedReached,taf,feedError}=feedResult.value;
  const ops=retainedOps&&observation?{...observation,metarFetchStatus:"USED_LAST_GOOD",atisFetchStatus:"USED_LAST_GOOD",
    atisSourceIsCurrent:false,lastKnownGoodUsed:{...observation.lastKnownGoodUsed,atis:true,metar:true}}:observation;
  if(!ops)return {weather:{...model,feedStatus:"DEGRADED",feedError},metarValid:false,tafValid:false,modelValid,windValid:false,feedReached:false};
  const pagesFeed=pages??{};
  const rawMetar=ops.metar||"", reference=new Date();
  const metarSyntax=/^(?:(?:METAR|SPECI)\s+)?(?:COR\s+)?KMEM\s+(?:COR\s+)?\d{6}Z\b/i.test(rawMetar.trim());
  const metarObsIso=metarSyntax
    ? snapshot&&ops.metarObservedZ?new Date(ops.metarObservedZ).toISOString():parseMetarObservedAt(rawMetar,ops.metarObservedZ,reference)
    : null;
  const metarValid=metarObsIso!==null;
  const tafTimeline=taf?.timeline??null, tafValid=tafTimeline!==null;
  const tafProduct=tafTimeline&&model.forecast.length?applyStructuredTaf(model.forecast,tafTimeline,reference):null;
  const metar=metarValid?parseMetar(rawMetar):null, sky=metarValid?parseAviationSky(rawMetar):null, phenomena=metarValid?extractAviationPhenomena(rawMetar):null;
  const metarFetchStatus=ops.lastKnownGoodUsed?.metar?"USED_LAST_GOOD":upstreamStatus(ops.metarFetchStatus);
  const tafFetchStatus=taf?.status??"UNKNOWN", bwcFetchStatus=upstreamStatus(pagesFeed.bwcFetchStatus);
  const atisSourceIsCurrent=retainedOps||!feedReached||ops.lastKnownGoodUsed?.atis===true?false:ops.atisSourceIsCurrent;
  const currentWind=resolveCurrentWind({
    now:reference,
    atis:{text:ops.atisText||null,observedAt:ops.atisObservedZ||null,fetchStatus:ops.atisFetchStatus||null,
      ageMinutes:ops.atisAgeMinutes??null,sourceIsCurrent:atisSourceIsCurrent},
    metar:{text:rawMetar||null,observedAt:metarObsIso,fetchStatus:ops.metarFetchStatus||null,
      ageMinutes:ops.metarAgeMinutes??null,sourceIsCurrent:ops.lastKnownGoodUsed?.metar!==true}
  });
  const windValid=currentWind!==null;
  const healthy=feedReached&&!retainedOps&&metarValid&&tafValid&&metarFetchStatus==="OK"&&tafFetchStatus==="OK";
  const runwayOperations=feedResult.value.runwayOperations;
  const weather:Weather={
    ...model,
    rvrObservations:readRvrObservations(ops),currentOpsWeather:normalizeCurrentOpsWeather(ops),
    windShearCandidate:readWindShearAtis(ops),
    runwayOperations:feedReached&&!retainedOps?runwayOperations:markRunwayOperationsLastKnown(runwayOperations),
    temperatureF:metar?.temperatureF??model.temperatureF,condition:metar?.condition??model.condition,
    description:metar?.description??model.description,operationalWeather:metar?.operationalWeather??model.operationalWeather,
    currentLightning:metar?.currentLightning??model.currentLightning,currentWind:currentWind??model.currentWind,
    observationTime:currentWind?.observedAt??(metarValid?metarObsIso:model.observationTime),
    forecast:tafProduct?.forecast??model.forecast,tafHazards:tafProduct?.hazards??[],
    rawTaf:taf?.raw??null,
    wxAlertSourceContext:{
      retained:retainedOps||!feedReached,rawAtis:ops.atisText,rawMetar,atisSourceIsCurrent,
      metarObservedAt:ops.metarObservedZ,atisObservedAt:ops.atisObservedZ,
      metarStatus:ops.metarFetchStatus,atisStatus:ops.atisFetchStatus,
    },
    wxPrimaryAlert:ops.wxPrimaryAlert,wxSecondaryAlert:ops.wxSecondaryAlert,wxAlertText:ops.wxAlertText||"",
    wxAlertTone:ops.wxAlertTone||"none",wxAlertPulse:!!ops.wxAlertPulse,wxAlertFlash:!!ops.wxAlertFlash,wxAlertVisible:!!ops.wxAlertVisible,
    birdRisk:(pagesFeed.bwcAhasRisk||pagesFeed.bwc||"UNAVAILABLE").toUpperCase(),
    birdBasis:(pagesFeed.bwcBasedOn||"AHAS").toUpperCase(),birdUpdated:pagesFeed.bwcUpdatedZ||"—",
    source:metarValid?"METAR":"MODEL",cloudCoverage:sky?.cloudCoverage??model.cloudCoverage,
    cloudBaseFt:sky?sky.cloudBaseFt:model.cloudBaseFt,visibilitySm:sky?sky.visibilitySm:model.visibilitySm,
    phenomena:metarValid?(phenomena??[]):model.phenomena,metarObsIso,rawMetar:metarValid?rawMetar:null,
    tafIssueIso:taf?.times.issueIso??null,tafValidStartIso:tafTimeline?.validStartIso??null,tafValidEndIso:tafTimeline?.validEndIso??null,
    metarFetchStatus,tafFetchStatus,bwcFetchStatus,feedStatus:healthy?"OK":"DEGRADED",requestStatus:"IDLE",
    lastRefreshAttemptIso:null,lastRefreshSuccessIso:null,feedError:feedReached?(healthy?null:"UPSTREAM DEGRADED"):feedError,
  };
  // Keep forecast alerts tied to the selected issue, independently of the
  // observation snapshot, runway closures and Pages-only bird feed.
  const forecastFeed=tafValid&&tafFetchStatus==="OK"?taf?.data:undefined;
  weather.pagesAlerts={
    primary:forecastFeed?.wxPrimaryAlert,secondary:forecastFeed?.wxSecondaryAlert,
    legacy:{text:forecastFeed?.wxAlertText,tone:forecastFeed?.wxAlertTone,pulse:forecastFeed?.wxAlertPulse,
      flash:forecastFeed?.wxAlertFlash,visible:forecastFeed?.wxAlertVisible},
  };
  weather.currentLightning=resolveCurrentLightning({...ops,atisSourceIsCurrent},weather.currentLightning);
  const delivery=retainedOps?"saved":feedResult.value.downloaded===pages?"pages":"repository";
  return {weather,metarValid,tafValid,modelValid,windValid,feedReached,retainedOps,validatedOps:Boolean(snapshot),opsSnapshot:snapshot,delivery};
}
function isNightAt(time:string,sunrise:string,sunset:string) {
  const parse=(v:string)=>{
    const clean = v.replace(/[^0-9:]/g, "");
    const [h,m]=clean.split(":").map(Number);
    return Number.isFinite(h)&&Number.isFinite(m)?h*60+m:NaN;
  };
  let clock = NaN;
  if (time.includes("T") || time.includes("-")) {
    const d = new Date(time);
    if (Number.isFinite(d.getTime())) {
      const p = parts(d, CONFIG.timeZone);
      clock = Number(p.hour) * 60 + Number(p.minute);
    }
  }
  if (!Number.isFinite(clock)) {
    clock = parse(time);
  }
  const rise=parse(sunrise), set=parse(sunset);
  return Number.isFinite(clock) && Number.isFinite(rise) && Number.isFinite(set) && (clock < rise || clock > set);
}
function parseTimeMinutes(v: string | undefined): number {
  if (!v || v === "--:--") return 1211;
  const pm = /pm/i.test(v);
  const am = /am/i.test(v);
  const clean = v.replace(/(?:AM|PM|\s)/gi, "");
  const [hStr, mStr] = clean.split(":");
  let h = Number(hStr), m = Number(mStr || 0);
  if (!Number.isFinite(h)) return 1211;
  if (pm && h < 12) h += 12;
  if (am && h === 12) h = 0;
  return h * 60 + m;
}

function dateKey(date:Date,zone:string) { const p=Object.fromEntries(new Intl.DateTimeFormat("en-US",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(date).map(x=>[x.type,x.value])); return `${p.year}-${p.month.padStart(2,"0")}-${p.day.padStart(2,"0")}`; }
function solarWindow(now:Date,nowParts:Record<string,string>,days:SolarDay[],fallbackRise:string,fallbackSet:string) {
  const today=dateKey(now,CONFIG.timeZone), current=Number(nowParts.hour)*60+Number(nowParts.minute)+Number(nowParts.second||0)/60;
  const todayIndex=Math.max(0,days.findIndex(d=>d.date===today)), todaySolar=days[todayIndex]||{date:today,sunriseLocal:fallbackRise,sunsetLocal:fallbackSet};
  const todaySet=parseTimeMinutes(todaySolar.sunsetLocal), afterSunset=current>todaySet, selected=afterSunset?(days[todayIndex+1]||todaySolar):todaySolar;
  // Tomorrow supplies the next event captions and night endpoint, not today's day/night boundary.
  const rise=parseTimeMinutes(todaySolar.sunriseLocal), set=todaySet;
  const validSolarWindow=[todaySolar,selected].every(day=>
    [day.sunriseLocal,day.sunsetLocal].every(value=>typeof value==="string"&&/^(?:(?:[01]?\d|2[0-3]):[0-5]\d|(?:0?[1-9]|1[0-2]):[0-5]\d\s*(?:AM|PM))$/i.test(value.trim()))&&
    parseTimeMinutes(day.sunsetLocal)>parseTimeMinutes(day.sunriseLocal));
  
  const daylight = current >= rise && current <= set;
  const activeObject = daylight ? "sun" : "moon";
  
  let phase: "day" | "night" | "sunrise" | "sunset" = "day";
  if (current >= rise - 30 && current < rise + 60) phase = "sunrise";
  else if (current >= set - 60 && current < set + 30) phase = "sunset";
  else if (current < rise - 30 || current >= set + 30) phase = "night";
  
  const dayProgress=daylight&&set>rise?Math.max(0,Math.min(100,((current-rise)/(set-rise))*100)):0;
  let progress = dayProgress;
  const dayAngle = Math.PI - (dayProgress / 100) * Math.PI;
  let markerX=100+Math.cos(dayAngle)*88, markerY=76-Math.sin(dayAngle)*56;
  if(!daylight) {
    const nightStart = parseTimeMinutes((current < rise ? days[Math.max(0, todayIndex - 1)] : todaySolar)?.sunsetLocal || todaySolar.sunsetLocal);
    const nightEnd = 1440 + parseTimeMinutes(selected.sunriseLocal);
    const nightClock = current < rise ? current + 1440 : current;
    const nightRatio = Math.max(0, Math.min(1, (nightClock - nightStart) / (nightEnd - nightStart)));
    progress = Math.round(nightRatio * 100);
    const nightAngle = nightRatio * Math.PI;
    markerX = 100 + Math.cos(nightAngle) * 88;
    markerY = 76 + Math.sin(nightAngle) * 56;
  }
  const safeX = Number.isFinite(markerX) ? markerX : 100;
  const safeY = Number.isFinite(markerY) ? markerY : 40;
  return {phase, activeObject, sunrise:selected.sunriseLocal, sunset:selected.sunsetLocal, label:daylight?"DAYLIGHT":"MOON", daylight, progress:validSolarWindow?progress:NaN, markerX:safeX, markerY:safeY, isTomorrow:afterSunset};
}
function zStamp(value:string) {
  if (!value || value === "—") return "—";
  const match = value.match(/(?:\d{4}-\d{2}-(\d{2})[ T](\d{2}):(\d{2}))|(?:(\d{2})\/)?(\d{2})(\d{2})Z?/i);
  if (match) {
    if (match[1]) return `${match[1]}/${match[2]}${match[3]}Z`;
    if (match[5] && match[6]) return `${match[4] ? `${match[4]}/` : ""}${match[5]}${match[6]}Z`;
  }
  return value !== "—" ? value : "—";
}
function aviationStamp(value:string|null) { const time=value?Date.parse(value):NaN; if(!Number.isFinite(time)) return "—"; const d=new Date(time); return `${String(d.getUTCDate()).padStart(2,"0")}${String(d.getUTCHours()).padStart(2,"0")}${String(d.getUTCMinutes()).padStart(2,"0")}Z`; }

// Out of flow, hidden by default. Never reserve space or shrink the weather data.
function DewComfort({text}:{text:string}) {
  const ref=useRef<HTMLElement>(null);
  useEffect(()=>{
    const label=ref.current, cell=label?.parentElement;
    const value=cell?.querySelector("strong"), card=cell?.closest(".weather-card");
    if(!label||!value||!cell||!card||typeof ResizeObserver==="undefined") return;
    const fit=()=>{
      const slot=cell.getBoundingClientRect(), reading=value.getBoundingClientRect();
      label.style.top=(reading.bottom-slot.top)+"px";
      const box=label.getBoundingClientRect(), panel=card.getBoundingClientRect();
      label.toggleAttribute("data-fits",box.width>0 && box.height>0 &&
        box.width+2<=slot.width && label.scrollWidth<=label.clientWidth && box.bottom<=panel.bottom-1.9 &&
        box.left>=panel.left+1 && box.right<=panel.right-1);
    };
    const observer=new ResizeObserver(fit);
    for(const element of [label,value,cell,card]) observer.observe(element);
    fit();
    return ()=>observer.disconnect();
  },[text]);
  return <small className="dew-comfort" ref={ref}>{text}</small>;
}

export default function Home() {
  const [weather,setWeather]=useState<Weather>(FALLBACK); const weatherRef=useRef<Weather>(FALLBACK); const [debug,setDebug]=useState<Theme|null>(null); const [debugPhase,setDebugPhase]=useState<"day"|"night"|"sunrise"|"sunset"|null>(null); const [debugBird,setDebugBird]=useState<"LOW"|"MODERATE"|"SEVERE"|null>(null); const [debugMoon,setDebugMoon]=useState<string|null>(null);
  const [activeFlyby, setActiveFlyby] = useState<{ id: number; top: number; direction: "ltr" | "rtl"; duration: number; preview: boolean } | null>(null);
  const [debugFlybyEnabled, setDebugFlybyEnabled] = useState<boolean | null>(null);
  const [debugFlybyDir, setDebugFlybyDir] = useState<"ltr" | "rtl" | null>(null);
  const [debugCloud,setDebugCloud]=useState<CloudCoverage|null>(null); const [debugCloudBase,setDebugCloudBase]=useState<number|null>(null); const [debugWind,setDebugWind]=useState<number|null>(null); const [debugWindSpeed,setDebugWindSpeed]=useState<number|null>(null); const [debugWindMode,setDebugWindMode]=useState<DebugWindMode|null>(null); const [debugWxAlert,setDebugWxAlert]=useState<DebugWxAlert|null>(null); const [debugFutureWeather,setDebugFutureWeather]=useState(false); const [perf,setPerf]=useState<"full"|"low">("full");
  const [debugPhenomena,setDebugPhenomena]=useState<string|null>(null); const [debugIntensity,setDebugIntensity]=useState<Intensity|null>(null); const [debugVisibility,setDebugVisibility]=useState<number|null>(null); const [debugGust,setDebugGust]=useState<number|null>(null); const [reduced,setReduced]=useState(false); const [paneDrops,setPaneDrops]=useState<boolean|null>(null);
  const [showPreview,setShowPreview]=useState(false); const [showSim,setShowSim]=useState(false); const [debugLightning,setDebugLightning]=useState<string|null>(null); const mainRef=useRef<HTMLElement|null>(null);
  useEffect(()=>{ if(typeof matchMedia==="undefined") return; const mq=matchMedia("(prefers-reduced-motion: reduce)"); const on=()=>setReduced(mq.matches); on(); mq.addEventListener?.("change",on); return()=>mq.removeEventListener?.("change",on); },[]);
  const [aScene,setAScene]=useState("clear-night"); const [bScene,setBScene]=useState("clear-night"); const [active,setActive]=useState<"a"|"b">("a");
  const cfRef=useRef<{active:"a"|"b";a:string;b:string}>({active:"a",a:"clear-night",b:"clear-night"}); cfRef.current={active,a:aScene,b:bScene};
  const clockDebug=useMemo<ClockDebug|undefined>(()=>{ if(typeof location==="undefined") return undefined; const q=new URLSearchParams(location.search); const off=q.get("debugClockOffset"), chk=q.get("debugClockCheck"), exact=q.get("debugExactTime"); return { offsetMs: off!=null&&off!==""?Number(off):undefined, exact: exact!=null&&exact!==""?Number(exact):undefined, force:(chk==="offline"||chk==="stale"||chk==="warning")?chk:undefined }; },[]);
  const {now,status:clock}=useSystemClock(clockDebug);
  const shearClockRef=useRef(now.getTime()); shearClockRef.current=now.getTime();
  
  // Spawning controls for single C-17 photo flyby
  const activeFlybyRemovalRef = useRef<number | null>(null);
  // Read the latest eligibility inside the existing random launch timer.
  const flybyAllowedRef = useRef(false);
  const [flybySlot, setFlybySlot] = useState(0);
  
  const triggerSpawn = useCallback((forcedDir?: "ltr" | "rtl", preview=false) => {
    if (activeFlybyRemovalRef.current) window.clearTimeout(activeFlybyRemovalRef.current);
    const dir = forcedDir || debugFlybyDir || (Math.random() > 0.5 ? "ltr" : "rtl");
    const top = 9 + Math.random() * 7; // constrained to upper sky/header 9%-16%
    const duration = 9 + Math.random() * 4; // brisk 9s-13s transit
    const newId = Date.now();
    setActiveFlyby({ id: newId, top, direction: dir, duration, preview });
    activeFlybyRemovalRef.current = window.setTimeout(() => {
      setActiveFlyby(curr => (curr?.id === newId ? null : curr));
    }, duration * 1000);
  }, [debugFlybyDir]);

  useEffect(()=>{
    const q=new URLSearchParams(location.search), sim=q.get("debugWeather") as Theme|null, simPhase=q.get("debugTime"), simBird=q.get("debugBwc")?.toUpperCase(), simMoon=q.get("debugMoonPhase"); if(sim&&DEBUG_THEMES.includes(sim)) setDebug(sim); if(simPhase==="day"||simPhase==="night"||simPhase==="sunrise"||simPhase==="sunset") setDebugPhase(simPhase); if(simBird==="LOW"||simBird==="MODERATE"||simBird==="SEVERE") setDebugBird(simBird); if(simMoon) setDebugMoon(simMoon);
    if(q.has("debugWeather")||q.has("debugTime")||q.has("debugBwc")||q.has("debugMoonPhase")||q.has("sim")||q.has("demo")) setShowSim(true);
    const cc=q.get("debugCloud")?.toUpperCase().replace(/^SKC$/,"CLR"); if(cc&&["CLR","FEW","SCT","BKN","OVC","VV"].includes(cc)) setDebugCloud(cc as CloudCoverage);
    const cb=q.get("debugCloudBase"); if(cb!==null&&cb!=="") setDebugCloudBase(Number(cb));
    const wd=q.get("debugWind"); if(wd!==null&&wd!=="") setDebugWind(Number(wd));
    const ws=q.get("debugWindSpeed"); if(ws!==null&&ws!=="") setDebugWindSpeed(Number(ws));
    const windMode=q.get("debugWindMode"); if(windMode==="variable"||windMode==="calm"||windMode==="directional"||windMode==="gust"||windMode==="sector") setDebugWindMode(windMode);
    const wxAlert=q.get("debugWxAlert"); if(wxAlert==="none"||wxAlert==="info"||wxAlert==="caution"||wxAlert==="warning") setDebugWxAlert(wxAlert);
    if(q.get("debugFutureWeather")==="regression") setDebugFutureWeather(true);
    const pf=q.get("debugPerformance"); setPerf(pf==="low"?"low":"full");
    const ph=q.get("debugPhenomena"); if(ph!==null&&ph!=="") setDebugPhenomena(ph);
    const it=q.get("debugIntensity"); if(it==="light"||it==="moderate"||it==="heavy") setDebugIntensity(it);
    const vv=q.get("debugVisibility"); if(vv!==null&&vv!=="") setDebugVisibility(Number(vv));
    const gu=q.get("debugGust"); if(gu!==null&&gu!=="") setDebugGust(Number(gu));
    const rm=q.get("debugReducedMotion"); setReduced(rm==="1"?true:rm==="0"?false:matchMedia("(prefers-reduced-motion: reduce)").matches);
    if(q.get("previewWeatherFx")==="1"||q.get("weatherDemo")==="1") setShowPreview(true);
    const pd=q.get("debugPaneDrops"); if(pd==="on") setPaneDrops(true); else if(pd==="off") setPaneDrops(false);
    const ltg=q.get("debugLightning"); if(ltg) setDebugLightning(ltg);
    const fb=q.get("debugFlyby"); if(fb==="off") setDebugFlybyEnabled(false); else if(fb==="on") setDebugFlybyEnabled(true);
    const fbd=q.get("debugFlybyDir"); if(fbd==="ltr"||fbd==="rtl") setDebugFlybyDir(fbd);
    if(q.get("spawnFlyby")==="1") triggerSpawn((fbd==="ltr"||fbd==="rtl")?fbd:undefined,true);
    navigator.serviceWorker?.register("./service-worker.js").catch(()=>{});
  },[]);
  // Keep delivery timing out of the persistent cache. Wait for a visible
  // frame after React commits, ignoring superseded and restored snapshots.
  const pendingDisplay=useRef<{snapshot:OpsBoardWeather;delivery?:string;appliedZ:string}|null>(null);
  useEffect(()=>{
    const pending=pendingDisplay.current;
    if(!pending||weather.rawMetar!==pending.snapshot.metar)return;
    let id=requestAnimationFrame(()=>{id=requestAnimationFrame(()=>{
      if(pendingDisplay.current!==pending||document.hidden)return;
      pendingDisplay.current=null;
      const {snapshot:data,delivery,appliedZ}=pending;
      console.debug("KMEM WX display",{client:"Clock",delivery,appliedZ,displayZ:new Date().toISOString(),
        generatedZ:data.workflowMetadata?.lastWorkflowTimestampZ||data.allFeedsUpdatedZ,
        metarZ:data.metarObservedZ,atisZ:data.atisObservedZ,atis:data.atisReportIdentity});
    });});
    return ()=>cancelAnimationFrame(id);
  },[weather]);
  // Keep the accepted VIS and CEILING available during a timeout or offline reload.
  const [lastOpsReport,setLastOpsReport]=useState<Weather["currentOpsWeather"]>(null);
  // Weather refresh lifecycle — deliberately separate from the clock. One coordinator owns the
  // request, timeout, interval, wake listeners, supersession, cache, and unmount cleanup.
  useEffect(()=>{
    const commit=(next:Weather)=>{
      weatherRef.current=next;setWeather(next);
      if(next.currentOpsWeather)setLastOpsReport(next.currentOpsWeather);
    };
    let opsSnapshot:OpsBoardWeather|null=null;
    const readRetained=()=>{
      try {
        const stored=restoreOpsWeatherSnapshot(localStorage.getItem(OPS_WEATHER_CACHE_KEY));
        opsSnapshot=selectOpsWeatherSnapshot(opsSnapshot,stored);
      } catch {}
      return opsSnapshot;
    };
    try{
      const params = new URLSearchParams(window.location.search);
      const exact = params.get("debugExactTime");
      const displayNow = exact ? new Date(Number(exact)) : new Date();
      setLastOpsReport(normalizeCurrentOpsWeather(readRetained()));
      const rawCache=localStorage.getItem("kmem-weather");
      const cached=restoreWeatherCache(rawCache, displayNow);
      const retainedRunways=restoreRunwayOperationsCache(rawCache, displayNow);
      const lastReportedTemperature=restoreReportedTemperature(rawCache,displayNow.getTime());
      if(cached) {
        const atis=cached.wxAlertSourceContext;
        const currentWind=cached.currentWind.source==="ATIS"&&isLastKnownWind(atis?.atisStatus,atis?.atisSourceIsCurrent)
          ? resolveCurrentWind({now:displayNow,metar:{text:cached.rawMetar,observedAt:cached.metarObsIso,fetchStatus:cached.metarFetchStatus}})??FALLBACK_WIND
          : cached.currentWind;
        commit({...cached,currentWind,runwayOperations:retainedRunways,lastReportedTemperature});
      }
      else if(retainedRunways||lastReportedTemperature) commit({...weatherRef.current,currentOpsWeather:null,runwayOperations:retainedRunways,lastReportedTemperature});
    }catch{}
    const coordinator=createRefreshCoordinator<Awaited<ReturnType<typeof getWeather>>>({
      fetcher:signal=>getWeather(readRetained,signal),
      onAttempt:(_reason,atIso)=>commit({...weatherRef.current,requestStatus:"REFRESHING",lastRefreshAttemptIso:atIso,feedError:null}),
      onResult:(result,_reason,atIso)=>{
        const retained=readRetained();
        if(result.opsSnapshot&&selectOpsWeatherSnapshot(result.opsSnapshot,retained)!==result.opsSnapshot){
          void coordinator.refresh("superseded");
          return;
        }
        const prior=weatherRef.current, feedStatus=result.feedReached?result.weather.feedStatus:(navigator.onLine?"DEGRADED":"OFFLINE");
        const candidate={...result.weather,feedStatus,requestStatus:"IDLE" as const,lastRefreshAttemptIso:prior.lastRefreshAttemptIso,lastRefreshSuccessIso:prior.lastRefreshSuccessIso,feedError:result.feedReached?result.weather.feedError:(result.weather.feedError||"FEED UNREACHABLE")};
        const rejectOps=result.feedReached&&!retained&&opsWeatherRegressed(prior,candidate,Date.parse(atIso));
        const merged=mergeWeather(prior,{...result,weather:candidate,rejectOps});
        if(merged.feedStatus==="OK")merged.lastRefreshSuccessIso=atIso;
        const shearCandidate=result.feedReached&&!result.retainedOps&&!rejectOps ? merged.windShearCandidate??null : null;
        const shearNow=shearClockRef.current;
        // Render freshness against the synchronized display clock below.
        merged.windShearReport=advanceWindShear(prior.windShearReport??null,shearCandidate,shearNow);
        merged.windShearCandidate=shearCandidate;
        pendingDisplay.current=result.opsSnapshot&&!rejectOps&&!result.retainedOps&&result.opsSnapshot!==retained
          ?{snapshot:result.opsSnapshot,delivery:result.delivery,appliedZ:new Date().toISOString()}:null;
        commit(merged);
        if(result.opsSnapshot&&!rejectOps&&result.opsSnapshot!==retained){
          opsSnapshot=result.opsSnapshot;
          try{localStorage.setItem(OPS_WEATHER_CACHE_KEY,JSON.stringify(opsSnapshot));}catch{}
        }
        try{const stored=serializeWeatherCache(merged,atIso);if(stored)localStorage.setItem("kmem-weather",stored);}catch{}
      },
      onError:(_error,_reason,_atIso,timedOut)=>{ commit({...weatherRef.current,forecast:weatherRef.current.forecast.map(row=>({...row,forecastWind:null})),
        runwayOperations:markRunwayOperationsLastKnown(weatherRef.current.runwayOperations),currentOpsWeather:null,
        metarFetchStatus:"USED_LAST_GOOD",tafFetchStatus:"USED_LAST_GOOD",wxAlertSourceContext:{...weatherRef.current.wxAlertSourceContext,retained:true},
        requestStatus:"ERROR",feedStatus:navigator.onLine?"DEGRADED":"OFFLINE",feedError:timedOut?"REQUEST TIMEOUT":"REFRESH FAILED"}); },
      timeoutMs:12000
    });
    const removeLifecycle=installWeatherRefreshLifecycle(reason=>{void coordinator.refresh(reason);},CONFIG.weatherRefreshMinutes*60000);
    return()=>{removeLifecycle();coordinator.stop();};
  },[]);
  const windShear=presentWindShear(weather.windShearReport??null,weather.windShearCandidate??null,now.getTime(),weather.requestStatus==="ERROR"||weather.feedError==="RESTORED CACHE");
  const local=parts(now,CONFIG.timeZone), utc=parts(now,"UTC");
  const localTime=`${local.hour}:${local.minute}:${local.second}`, utcTime=`${utc.hour}:${utc.minute}:${utc.second}`;
  
  // Phase 1 - Unify solar calculations
  const solar=solarWindow(now,local,weather.solarDays||[],weather.sunriseLocal,weather.sunsetLocal);
  const continuousSolar=!debugPhase && (!debug || (debug!=="night"&&debug!=="sunrise"&&debug!=="sunset"&&typeof clockDebug?.exact==="number"));
  const lighting=solarLighting(now,CONFIG.latitude,CONFIG.longitude);
  const phase=continuousSolar?lighting.phase:debugPhase||(debug?(debug==="night"||debug==="sunrise"||debug==="sunset"?debug:"day"):solar.phase);
  
  const modelMetricsAvailable=!!weather.modelObsIso && classifyMetarFreshness(weather.modelObsIso,now.getTime()).state === "CURRENT";
  const metarFreshness=classifyMetarFreshness(weather.metarObsIso,now.getTime()), metarState=metarFreshness.state, metarAgeMin=metarFreshness.ageMinutes;
  const publishedMetarState=classifyPublishedMetarFreshness(weather.metarObsIso,weather.metarFetchStatus,now.getTime()).state;
  const sceneWeather=observedSceneWeather(weather,now.getTime());
  const observationCurrent=weather.feedStatus!=="OFFLINE"&&weather.requestStatus!=="ERROR"&&
    !weather.wxAlertSourceContext?.retained&&(sceneWeather!==weather||publishedMetarState==="CURRENT");
  const condition=debug&&!(["night","sunrise","sunset"] as Theme[]).includes(debug)?debug:sceneWeather!==weather?sceneWeather.condition:metarState==="CURRENT"?weather.condition:"neutral";
  const imageBase=process.env.NEXT_PUBLIC_BASE_PATH||"";
  const sceneModel=buildScene(sceneWeather,condition,phase,!!debug);
  // Phase 2B - effective cloud params (debug overrides win) feed the procedural cloud layers via CSS.
  const effCoverage=debugCloud||sceneModel.cloudCoverage;
  const visualCoverage=debugCloud||visualCloudCoverage(sceneModel.cloudCoverage,debug?[]:sceneWeather.operationalWeather?.cloudLayers);
  const effBase=debugCloudBase!=null?debugCloudBase:sceneModel.cloudBaseFt;
  const debugWindToken=debugWindMode?({variable:"VRB03KT",calm:"00000KT",directional:"21008KT",gust:"21008G18KT",sector:"21008KT 180V240"} as const)[debugWindMode]:null;
  const modeWind=debugWindToken?parseStandardWind(debugWindToken,"METAR",now.toISOString()):null;
  const numericWindOverride=debugWind!=null||debugWindSpeed!=null||debugGust!=null;
  const numericSpeed=debugWindSpeed??weather.currentWind.speedKt, numericDirection=debugWind??weather.currentWind.directionDegrees, numericGust=debugGust??weather.currentWind.gustKt;
  const numericWind:CurrentWindRecord|null=numericWindOverride?{
    directionType:numericSpeed===0?"calm":numericDirection===null?"variable":"directional",
    directionDegrees:numericSpeed===0?null:numericDirection,
    speedKt:numericSpeed,
    gustKt:numericSpeed===0?null:numericGust,
    variableFromDegrees:debugWind===null?weather.currentWind.variableFromDegrees:null,
    variableToDegrees:debugWind===null?weather.currentWind.variableToDegrees:null,
    source:"METAR",
    observedAt:now.toISOString(),
    raw:"DEBUG"
  }:null;
  const atisWindContext=weather.wxAlertSourceContext;
  const observedWind=windAtDisplayTime(weather.currentWind,{
    text:weather.rawMetar,observedAt:weather.metarObsIso,fetchStatus:weather.metarFetchStatus
  },now.getTime(),{
    text:atisWindContext?.rawAtis,observedAt:atisWindContext?.atisObservedAt,fetchStatus:atisWindContext?.atisStatus,
    sourceIsCurrent:atisWindContext?.retained?false:atisWindContext?.atisSourceIsCurrent
  })??FALLBACK_WIND;
  const effectiveWind=modeWind??numericWind??observedWind;
  const effWindDir=effectiveWind.directionDegrees;
  const effWindSpd=effectiveWind.speedKt;
  const effGust=effectiveWind.gustKt;
  const cloudVec=cloudVector(effWindDir,effWindSpd,effGust);
  const cloudTierV=cloudTier(effBase);
  const cloudStyle={ "--nx":cloudVec.nx, "--ny":cloudVec.ny, "--cloud-dur":cloudVec.dur } as unknown as CSSProperties;
  // Phase 2C — classify precipitation/obscuration from the scene object (or debug tokens) and build
  // the single-canvas particle spec. Reduced motion suppresses animated precipitation particles.
  const effPhenomena=debugPhenomena!=null?debugPhenomena.toUpperCase().split(/\s+/).filter(Boolean):sceneModel.phenomena;
  const effVisibility=debugVisibility!=null?debugVisibility:sceneModel.visibilitySm;
  const currentPresentation=currentWeatherPresentation({
    condition:sceneWeather!==weather ? sceneWeather.condition : metarState === "UNAVAILABLE" ? "neutral" : weather.condition,description:sceneWeather!==weather ? sceneWeather.description : metarState === "UNAVAILABLE" ? "OBSERVATION UNAVAILABLE" : weather.description,operationalWeather:sceneWeather.operationalWeather,
    simulated:Boolean((debug && !(["night","sunrise","sunset"] as Theme[]).includes(debug)) || debugPhenomena !== null || debugCloud !== null || debugCloudBase !== null || debugVisibility !== null || debugIntensity !== null),
    observationCurrent,
    phenomena:effPhenomena,coverage:effCoverage,ceiling:effBase,visibility:effVisibility,
  });
  const squallWeatherCodes=squallPrecipitationCodes(currentPresentation.condition,currentPresentation.codes);
  const currentSquallLabel=squallWeatherCodes&&currentPresentation.label.match(/\bSQUALLS?\b/i)?.[0];
  const secondarySquallLabel=squallWeatherCodes&&!currentSquallLabel&&currentPresentation.secondaryLabel?.match(/\bSQUALLS?\b/i)?.[0];
  const retainedTemperature=!currentPresentation.simulated&&clock.source!=="PREVIEW"?validateReportedTemperature(weather.lastReportedTemperature,now.getTime()):null;
  const currentReadings=resolveCurrentWeatherReadings(weather,now.getTime(),currentPresentation.simulated||clock.source==="PREVIEW",observedWind);
  const humidity=currentReadings.humidity??(modelMetricsAvailable?modelHumidity(weather.humidity,weather.modelObsIso):null);
  const lightning=currentLightningPresentation({preview:debugLightning,simulated:currentPresentation.simulated,phenomena:effPhenomena,live:weather.currentLightning});
  const visualLightning=lightningForAnimation(lightning,weather.metarObsIso,now.getTime());
  const lightningPoint=lightningPlacement(lightning),flashTest=debugLightning==="flash-test";
  const {fx,spec:fxSpec,obscuration,atmosphere}=buildWeatherEffects({
    phenomena:effPhenomena,coverage:visualCoverage,ceiling:effBase,visibility:effVisibility,
    windDirection:effWindDir,windSpeed:effWindSpd,gust:effGust,lightning:visualLightning,night:continuousSolar?lighting.night>=.5:phase==="night",
    quality:perf,reduced,intensity:debugIntensity,paneDrops,available:currentPresentation.simulated||condition!=="neutral",
  });

  // Solar phase (day, sunset, night, sunrise) strictly controls solar lighting.
  // High broken/overcast thin cirrus ceilings (effBase >= 12,000 FT) use the phase-appropriate
  // bright high-cloud / hazy night scene, reserving dark gloomy overcast scenes for genuinely low ceilings (< 5,000 FT).
  let visualBaseScene = currentPresentation.simulated ? sceneFor(currentPresentation.condition,phase,visualCoverage) : sceneModel.baseScene;
  const isHighCeiling = (effCoverage === "BKN" || effCoverage === "OVC") && (effBase === null || effBase >= 12000);
  const isSevereWx = ["rain", "heavy-rain", "thunderstorm", "fog", "snow"].includes(condition);
  if (isHighCeiling && !isSevereWx && visualBaseScene.startsWith("overcast-")) {
    visualBaseScene = sceneFor("partly-cloudy", phase, effCoverage);
  }

  const scene=sceneForEffects(visualBaseScene,obscuration.type,effVisibility,phase,effCoverage);
  const resolveSolarScene=(targetPhase:SolarPhase)=>{
    let base=currentPresentation.simulated?sceneFor(currentPresentation.condition,targetPhase,visualCoverage):buildScene(sceneWeather,condition,targetPhase,!!debug).baseScene;
    if(isHighCeiling&&!isSevereWx&&base.startsWith("overcast-"))base=sceneFor("partly-cloudy",targetPhase,effCoverage);
    return sceneForEffects(base,obscuration.type,effVisibility,targetPhase,effCoverage);
  };
  const solarLayers=useSolarWallpaper([
    {scene:resolveSolarScene("night"),weight:lighting.night},
    {scene:resolveSolarScene(lighting.rising?"sunrise":"sunset"),weight:lighting.warm},
    {scene:resolveSolarScene("day"),weight:lighting.day},
  ],imageBase,continuousSolar,now.getTime());
  const solarAlphas=sourceOverOpacities(solarLayers.map(layer=>layer.weight));
  const solarFilter=solarPhotoFilter(condition,lighting);
  const solarReady=continuousSolar&&solarLayers.length>0;
  const displayLightning=lightningReportForDisplay(lightning,weather.metarObsIso,now.getTime());
  const lightningDisplay=resolveLightningDisplay({text:lightning.awareness?compactLightningDisplay(lightning.awareness):"NONE",level:lightning.level,tone:lightning.tone,pulse:lightning.pulse,flash:lightning.flash,isStale:displayLightning.isStale,isUnavailable:lightning.isUnavailable,sourceTime:displayLightning.sourceTime,reducedMotion:reduced});
  const debugAlert=debugWxAlert?({
    none:{text:"NONE",tone:"none",pulse:false,flash:false,visible:false},
    info:{text:"🌧️ VCSH PSBL 29 JUL 05–06Z",tone:"blue",pulse:false,flash:false,visible:true},
    caution:{text:"🌫️ FOG PSBL 05 AUG 22–23Z",tone:"yellow",pulse:true,flash:false,visible:true},
    warning:{text:"⛈️ TSRA WARNING 05 AUG 21–22Z",tone:"red",pulse:false,flash:true,visible:true}
  } as const)[debugWxAlert]:null;
  const alertInput=debugAlert??{text:weather.wxAlertText,tone:weather.wxAlertTone,pulse:weather.wxAlertPulse,flash:weather.wxAlertFlash,visible:weather.wxAlertVisible};
  const futureAlertInput=!debugAlert&&weather.pagesAlerts?weather.pagesAlerts.legacy:alertInput;
  const alertDisplay=resolveWxAlertDisplay({...futureAlertInput,reducedMotion:reduced});
  const placedAlerts=resolveWeatherAlertPlacement(debugAlert?null:weather.wxPrimaryAlert,debugAlert?null:weather.wxSecondaryAlert,{...alertInput,reducedMotion:reduced},weather.feedStatus==="OFFLINE"?{...weather.wxAlertSourceContext,retained:true}:weather.wxAlertSourceContext,now.getTime());
  const forecastAlertRecords=weather.pagesAlerts?[weather.pagesAlerts.primary,weather.pagesAlerts.secondary]:[weather.wxPrimaryAlert,weather.wxSecondaryAlert];
  const forecastAlerts=!debugAlert&&weather.pagesAlerts
    ? resolveWeatherAlertPlacement(forecastAlertRecords[0],forecastAlertRecords[1],{...futureAlertInput,reducedMotion:reduced},undefined,now.getTime()).future
    : placedAlerts.future;
  // Never mix live current hazards into a simulated Current Weather instrument.
  const currentAlertSegments=currentPresentation.simulated&&!debugAlert?[]:placedAlerts.current;
  const alertSegments=!debugAlert&&weather.tafFetchStatus===OUT_OF_ORDER_TAF?[]:forecastAlerts;
  const regressionForecast:Forecast[]=[
    ["2026-08-05T20:00:00.000Z",82,"P6SM FEW060",0],
    ["2026-08-06T00:00:00.000Z",79,"P6SM SKC",0],
    ["2026-08-06T04:00:00.000Z",76,"P6SM SKC",0],
    ["2026-08-06T16:00:00.000Z",86,"P6SM FEW045",35]
  ].map(([iso,temperatureF,raw,precipitationProbability])=>{
    const sky=parseAviationSky(String(raw)), operationalWeather=resolveOperationalWeather({text:String(raw),...sky,sourceKind:"TAF_FM"});
    return {time:String(iso).slice(11,16),iso:String(iso),temperatureF:Number(temperatureF),condition:operationalWeather.condition,description:operationalWeather.label,precipitationProbability:Number(precipitationProbability),precipitationSource:"Open-Meteo",precipitationValidTime:String(iso),precipitationFetchedAt:"2026-08-05T19:00:00.000Z",precipitationAgeMinutes:0,source:"TAF" as const,operationalWeather};
  });
  const displayForecast=debugFutureWeather?regressionForecast:weather.forecast;
  useLightningScheduler(mainRef,visualLightning,reduced,flashTest);
  const sceneStyle={...cloudStyle,"--solar-photo-filter":solarFilter,"--obsc-opacity":obscuration.density,"--obsc-horizon":obscuration.horizon,"--obsc-veil":obscuration.veil,"--obsc-duration":`${obscuration.duration}s`,"--obsc-direction":obscuration.direction,"--lightning-x":`${lightningPoint.x}%`,"--lightning-y":`${lightningPoint.y}%`} as unknown as CSSProperties;
  
  // Crossfade the wallpaper between two ping-pong layers using a race-safe state machine.
  // We preload the incoming image and swap only after a successful load. A decode rejection is
  // not a load failure in every browser, so it still commits the loaded image; the cancellation
  // guard prevents stale callbacks from superseding newer scene requests.
  useEffect(() => {
    const { active: ac, a, b } = cfRef.current;
    const currentScene = ac === "a" ? a : b;
    if (currentScene === scene) return;
    
    let cancelled = false;
    const img = new Image();
    img.decoding = "async";
    
    const commit = () => {
      if (cancelled) return;
      if (cfRef.current.active === "a") {
        setBScene(scene);
        setActive("b");
      } else {
        setAScene(scene);
        setActive("a");
      }
    };
    
    img.onload = () => {
      if (cancelled) return;
      if (img.decode) {
        img.decode().then(commit).catch(commit);
      } else {
        commit();
      }
    };
    img.onerror = () => {
      // Failed to load, keep current scene visible and do nothing
    };
    img.src = `${imageBase}/assets/backgrounds/${scene}.png`;
    
    return () => { cancelled = true; };
  }, [scene, imageBase]);
  
  let effSolar = { ...solar };
  if (effSolar.daylight) {
    const dayAngle = Math.PI - (effSolar.progress / 100) * Math.PI;
    effSolar.markerX = 100 + Math.cos(dayAngle) * 88;
    effSolar.markerY = 76 - Math.sin(dayAngle) * 56;
  } else {
    const nightAngle = (effSolar.progress / 100) * Math.PI;
    effSolar.markerX = 100 + Math.cos(nightAngle) * 88;
    effSolar.markerY = 76 + Math.sin(nightAngle) * 56;
  }

  if (debugPhase) {
    if (debugPhase === "sunrise") effSolar = { ...solar, daylight: true, activeObject: "sun", progress: 5 };
    else if (debugPhase === "sunset") effSolar = { ...solar, daylight: true, activeObject: "sun", progress: 95 };
    else if (debugPhase === "day") effSolar = { ...solar, daylight: true, activeObject: "sun", progress: 50 };
    else if (debugPhase === "night") effSolar = { ...solar, daylight: false, activeObject: "moon", progress: 50 };

    if (effSolar.daylight) {
      const dayAngle = Math.PI - (effSolar.progress / 100) * Math.PI;
      effSolar.markerX = 100 + Math.cos(dayAngle) * 88;
      effSolar.markerY = 76 - Math.sin(dayAngle) * 56;
    } else {
      const nightAngle = (effSolar.progress / 100) * Math.PI;
      effSolar.markerX = 100 + Math.cos(nightAngle) * 88;
      effSolar.markerY = 76 + Math.sin(nightAngle) * 56;
    }
  }
  // Observation freshness (from actual METAR obs time) is tracked separately from feed-fetch health.

  const tafState=classifyTafFreshness({issueIso:weather.tafIssueIso,validStartIso:weather.tafValidStartIso,validEndIso:weather.tafValidEndIso},now.getTime());
  const ageStr=metarAgeMin!=null?(metarAgeMin<60?`${metarAgeMin}M`:`${Math.floor(metarAgeMin/60)}H${metarAgeMin%60}M`):"—";
  const feed=weather.feedStatus;
  const wxClass=publishedMetarState!=="CURRENT"?"warn":feed==="OK"?"ok":feed==="OFFLINE"?"off":"chk";
  const metarDiagnostic=publishedMetarState==="UNAVAILABLE"?"METAR UNAVAILABLE":`METAR ${aviationStamp(weather.metarObsIso)} · AGE ${ageStr} · ${publishedMetarState}`;
  const eventTaf=useMemo(()=>futureWxTimeline(futureWxTaf(weather.rawTaf,weather.tafIssueIso)),
    [weather.rawTaf,weather.tafIssueIso]);
  const tafDiagnostic=tafState==="UNAVAILABLE"?"TAF UNAVAILABLE":`TAF ${aviationStamp(weather.tafIssueIso)} · ${tafState==="CURRENT"?`VALID TO ${aviationStamp(weather.tafValidEndIso)}`:tafState}`;
  const feedDiagnostic=feed==="OK"?`FEED OK · UPDATED ${aviationStamp(weather.lastRefreshSuccessIso)}`:`FEED ${feed} · LAST OK ${aviationStamp(weather.lastRefreshSuccessIso)}`;
  // PoP silently falls back to the model when the pinned gridpoint stops answering, so the
  // source is stated here rather than leaving a quiet downgrade invisible on the board.
  const popDiagnostic=describePrecipitationSource(weather.forecast);
  const birdRisk=debugBird||weather.birdRisk;
  const birdClass=/SEVERE|HIGH/.test(birdRisk)?"severe":/MODERATE/.test(birdRisk)?"moderate":/LOW/.test(birdRisk)?"low":"unknown", birdStamp=zStamp(weather.birdUpdated);
  const clockText=formatClockStatus(clock);
  const clockClass=clock.state==="OK"?"ok":clock.state==="OFFLINE"?"off":clock.state==="CHECK"?"chk":"warn";
  const flightCat = currentReadings.usesOps
    ? getFlightCategory(currentReadings.visibility?.value??null,currentReadings.ceiling?.value.kind==="height"?currentReadings.ceiling.value.feet:null,currentReadings.ceiling?.value.kind==="height"?"BKN":"CLR",!!currentReadings.ceiling&&!!currentReadings.visibility)
    : getFlightCategory(effVisibility, effBase, effCoverage, currentPresentation.simulated || (metarState === "CURRENT" && !!weather.operationalWeather && weather.operationalWeather.skyCondition !== "unavailable"));
  const observedLightingWeather=currentPresentation.simulated||
    (feed!=="OFFLINE"&&weather.requestStatus!=="ERROR"&&(metarState==="CURRENT"||sceneWeather!==weather));
  const lightingFog=observedLightingWeather&&!fx.obscurationVicinity&&/fog|mist/.test(obscuration.type);
  const lightingWet=observedLightingWeather&&fx.liquidPresent&&!fx.vicinityLiquid;
  const lightingSnow=observedLightingWeather&&[fx.precip,fx.secondaryPrecip].some((kind,i)=>/snow|ice-crystals/.test(kind)&&!(i?fx.secondaryPrecipVicinity:fx.precipVicinity));
  const lightingPhenomena=observedLightingWeather&&(
    (fx.precip!=="none"&&!fx.precipVicinity)||(fx.secondaryPrecip!=="none"&&!fx.secondaryPrecipVicinity)||
    (obscuration.type!=="none"&&!fx.obscurationVicinity)||effPhenomena.some(code=>/^[+-]?TS/.test(code)));
  const rvr=feed!=="OFFLINE"&&weather.requestStatus!=="ERROR"&&!currentPresentation.simulated
    ?currentRvr(weather.rvrObservations,now.getTime()):[];
  // Keep the stricter operational category above for forecasts and lighting.
  const displayedReport=!currentPresentation.simulated&&clock.source!=="PREVIEW"
    ?resolveReportedFlight(weather.currentOpsWeather??lastOpsReport,now.getTime(),weather):null;
  const reportedVisibility=displayedReport?.visibility;
  const currentTrends=resolveDisplayTrends(weather.currentOpsWeather??lastOpsReport,now.getTime(),displayedReport,
    currentReadings.temperature,retainedTemperature);
  const displayCategory=displayedReport?.category??flightCat;
  const flightDisplayColor=flightCategoryDisplayColor(displayCategory);
  const fallbackReadingIsCurrent=currentPresentation.simulated||observedLightingWeather&&currentPresentation.condition!=="neutral";
  const reportedCeiling=displayedReport?.ceiling;
  const ceilingRestriction=restrictiveReading("ceiling",displayedReport
    ?reportedCeiling?.value.kind==="height"?reportedCeiling.value.feet:null
    :fallbackReadingIsCurrent&&["BKN","OVC","VV"].includes(effCoverage)?effBase:null);
  const visibilityRestriction=restrictiveReading("visibility",displayedReport
    ?reportedVisibility?.value??null
    :fallbackReadingIsCurrent?effVisibility:null,reportedVisibility?.display[0]);
  const readout=(label:string,restriction:ReturnType<typeof restrictiveReading>)=>restriction
    ?<span className="current-flight-restriction" data-category={restriction.category} style={{color:restriction.color}}
      title={restriction.category}>{label}</span>:label;
  const wxEvents=buildFutureWxEvents(eventTaf,now.getTime(),{
    codes:currentPresentation.codes,
    category:flightCat.cat,
    wind:!currentPresentation.simulated&&observationCurrent&&isCurrentObservedWind(effectiveWind,now.toISOString())?effectiveWind:null,
    available:!currentPresentation.simulated&&observationCurrent&&currentPresentation.condition!=="neutral"
  }, weather.tafFetchStatus==="OK"&&feed!=="OFFLINE"?forecastAlertRecords:[],CONFIG.timeZone);
  const { eligible: flybyAllowed, paused: flybyPaused } = flybyPolicy({
    category: !displayedReport ? flightCat.cat : hasCurrentFlightSources(weather,now.getTime()) ? displayCategory.cat : "UNAVAILABLE",
    automaticPassActive: !!activeFlyby && !activeFlyby.preview && debugFlybyEnabled !== true,
    reducedMotion: reduced,
    currentAtis: weather.wxAlertSourceContext?.atisSourceIsCurrent === true,
    alerts: currentAlertSegments, windShear,
    lightning: { ...lightningDisplay, level: lightning.level },
  });
  useEffect(()=>{ flybyAllowedRef.current = flybyAllowed; },[flybyAllowed]);
  useEffect(() => {
    if (debugFlybyEnabled === false || flybyPaused) {
      if (activeFlybyRemovalRef.current !== null) window.clearTimeout(activeFlybyRemovalRef.current);
      activeFlybyRemovalRef.current = null;
      setActiveFlyby(null);
      return;
    }
    if (activeFlyby) return;

    const delayMs = 15000 + Math.random() * 15000;
    const timerId = window.setTimeout(() => {
      if (debugFlybyEnabled === true || flybyAllowedRef.current) triggerSpawn();
      else setFlybySlot(slot => slot + 1);
    }, delayMs);
    return () => window.clearTimeout(timerId);
  }, [activeFlyby, debugFlybyEnabled, flybyPaused, triggerSpawn, flybySlot]);
  useEffect(() => {
    if (!activeFlyby) return;
    const screen = mainRef.current;
    const layer = screen?.querySelector<HTMLElement>(".air-traffic");
    const sky = layer?.parentElement;
    const diagram = screen?.querySelector(".runway-placement");
    const image = layer?.querySelector(".c17-photo-container");
    if (!layer || !sky || !diagram || !image) return;
    const position = () => {
      // In the stacked phone layout the runway occupies the normal flight
      // path. Move the track below it without touching the launch or speed.
      const stacked = getComputedStyle(diagram).position === "relative";
      const width = image.getBoundingClientRect().width;
      const edge = diagram.getBoundingClientRect().bottom - sky.getBoundingClientRect().top;
      // The source photos have about 18% of their width in clear space
      // above the fuselage. The existing altitude varies by 9–16%.
      layer.style.top = stacked ? (edge - width * .24) + "px" : "";
      layer.style.height = stacked ? width * .85 + "px" : "";
    };
    const observer = new ResizeObserver(position);
    for (const node of [diagram, image, sky]) observer.observe(node);
    position();
    return () => observer.disconnect();
  }, [activeFlyby]);
  const moonInfo = useMemo(() => resolveMoonPreview(getMoonPhase(now), debugMoon), [now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), debugMoon]);

  const applyWeatherDemo=(demo:WeatherDemo)=>{
    setDebug(demo.condition);setDebugCloud(demo.coverage);setDebugCloudBase(demo.coverage==="CLR"?null:demo.coverage==="SCT"?6000:1800);
    setDebugPhenomena(demo.phenomena);setDebugIntensity(null);setDebugVisibility(demo.visibility);
    setDebugWind(250);setDebugWindSpeed(demo.speed);setDebugGust(demo.gust??demo.speed);setDebugWindMode(null);setDebugLightning(demo.lightning);
    setShowSim(true);
  };
  const activeWallpaper=active==="a"?aScene:bScene;
  const poleScene=solarReady?[...solarLayers].sort((l,r)=>r.weight-l.weight)[0]?.scene:activeWallpaper;
  return <main ref={mainRef} className={`display theme-${condition} phase-${phase}`} style={sceneStyle} data-solar-lighting={solarReady?"continuous":"legacy"} data-solar-elevation={continuousSolar?lighting.elevation?.toFixed(3):undefined} data-solar-day={continuousSolar?lighting.day.toFixed(4):undefined} data-solar-warm={continuousSolar?lighting.warm.toFixed(4):undefined} data-solar-night={continuousSolar?lighting.night.toFixed(4):undefined} data-wallpaper-scene={activeWallpaper} data-wallpaper-requested={scene} data-lightning-level={lightning.level} data-lightning-source={lightning.source} data-lightning-frequency={lightning.frequency||"none"} data-lightning-direction={lightning.directions.join("-")||"none"} data-lightning-types={lightning.types.join(",")||"none"} data-lightning-reduced={reduced?"1":"0"}
    data-weather-renderer="cinematic" data-coverage={visualCoverage} data-tier={cloudTierV}
    data-perf={perf} data-performance={perf} data-reduced-motion={reduced?"1":"0"}
    data-precip-type={fx.precip} data-secondary-precip-type={fx.secondaryPrecip} data-precip-intensity={fx.intensity}
    data-vicinity={fx.vicinity?"1":"0"} data-visibility={effVisibility??"unknown"}
    data-obscuration={obscuration.type} data-obscuration-density={obscuration.density.toFixed(2)}
    data-obscuration-horizon={obscuration.horizon.toFixed(2)} data-obscuration-veil={obscuration.veil.toFixed(2)}
    data-active-obscuration-layers={obscuration.layers} data-obscuration-direction={obscuration.direction}
    data-winddir={effWindDir??"VRB"} data-wind={effWindSpd} data-nx={atmosphere.windX.toFixed(2)} data-ny={atmosphere.windY.toFixed(2)}>
    <div className="sky" aria-hidden="true">{solarReady&&<div className="solar-wallpaper-stack">{solarLayers.map((layer,index)=><i key={layer.src} className="solar-wallpaper-plate" data-scene={layer.scene} data-weight={layer.weight.toFixed(5)} style={{backgroundImage:`url(${layer.src})`,opacity:solarAlphas[index]}}/>)}</div>}<i className="sky-base" style={{backgroundImage:`url(${imageBase}/assets/backgrounds/${aScene}.png)`,opacity:active==="a"?1:0}}/><i className="sky-base" style={{backgroundImage:`url(${imageBase}/assets/backgrounds/${bScene}.png)`,opacity:active==="b"?1:0}}/><i className="cloud-field"><i className="cloud-layer cl-high"/><i className="cloud-layer cl-mid"/><i className="cloud-layer cl-low"/></i><RunwaySceneLights poleScene={poleScene} nightActive={phase==="night"} night={continuousSolar?lighting.night:phase==="night"?1:0}
      category={observedLightingWeather?flightCat.cat:"UNAVAILABLE"} observedWeather={lightingPhenomena}
      foggy={lightingFog} wet={lightingWet} snow={lightingSnow} vis={observedLightingWeather?effVisibility:null} intensity={fx.intensity}/><PrecipCanvas solarLayers={solarReady?solarLayers:undefined} solarFilter={solarReady?solarFilter:undefined} nightStrength={continuousSolar?lighting.night:undefined} warmStrength={continuousSolar?lighting.warm:undefined} phase={phase} spec={fxSpec} atmosphere={atmosphere} backgroundSrc={`${imageBase}/assets/backgrounds/${activeWallpaper}.png`} paused={false} night={phase==="night"}/><i className="obscuration-field"><b/><b/><b/></i>{activeFlyby && !flybyPaused && debugFlybyEnabled !== false && (<i className="air-traffic"><span className={`flyby flyby-${activeFlyby.direction}`} key={activeFlyby.id} style={{top:`${activeFlyby.top}%`,animationDuration:`${activeFlyby.duration}s`}}><span className="c17-photo-container"><img src={`${imageBase}/assets/c17-source-${activeFlyby.direction}.png`} alt="C-17 Globemaster III" className="c17-photo-img" /><span className="c17-photo-lights"><i className="beacon-tail-red"/><i className="beacon-belly-red"/><i className="nav-port-red"/><i className="nav-starboard-green"/><i className="strobe-wing-white port"/><i className="strobe-wing-white starboard"/></span></span></span></i>)}<i className="lightning-layer"><i className="lightning-glow"/><i className="lightning-horizon-glow"/><i className="lightning-bolt-overlay" style={{backgroundImage:`url(${imageBase}/lightning-bolt-isolated.png)`}}/></i><i className="pavement-reflection"/></div>
    <SceneryWindsock wind={observedWind} nowMs={now.getTime()} reduced={reduced} />
    <div className="shade"/>
    <HolidayDisplay now={now.getTime()} imageBase={imageBase} night={phase==="night"}
      enabled={!reduced&&clock.source!=="SYSTEM CLOCK"&&(clock.source!=="PREVIEW"||clock.estimatedOffsetMs!==null)}
      aircraft={activeFlyby} allowPasses={debugFlybyEnabled!==false}
      aircraftEligible={!flybyPaused&&(debugFlybyEnabled===true||(debugFlybyEnabled!==false&&flybyAllowed))} />
    <div className="burn-shift">
      <header><div className="brand"><img className="brand-logo" src={`${imageBase}/assets/patch-155.png`} alt="155 Patch" /><div><strong>164AW Airfield Management</strong><small>KMEM - FREDERICK W. SMITH INTERNATIONAL - MEMPHIS, TN</small></div></div><RunwayPlacement snapshot={weather.runwayOperations} nowMs={now.getTime()} /></header>
      <section className="clocks" aria-label="Local and Zulu clocks">
        <article className="clock local"><div className="clock-head"><span>LOCAL</span></div><time>{localTime}</time><div className="clock-foot"><strong>{local.timeZoneName||"LOCAL"}</strong><span>{dateLine(local)}</span></div></article>
        <article className="clock zulu"><div className="clock-head"><span>ZULU</span></div><time>{utcTime}<em>Z</em></time><div className="clock-foot"><strong>UTC</strong><span>{dateLine(utc)}</span></div></article>
        <div className="header-date julian-date"><strong>JULIAN {julian4(now)}</strong></div>
      </section>
      <section className="info">
        <article className="sun-card panel">
          <div className="panel-title"><span>{showLunarInformation(effSolar) ? "SOLAR / LUNAR" : "SOLAR"}</span><b>LOCAL</b></div>
          <SolarLunarInstrument solar={effSolar} moon={moonInfo} />
        </article>
        <article className="weather-card panel">
          <div className="panel-title">
            <span>{currentPresentation.simulated ? "PREVIEW WEATHER" : currentReadings.usesOps ? "CURRENT WEATHER" : metarState === "STALE" ? "LAST OBSERVATION" : "CURRENT WEATHER"}</span>
            <b className={`metar-title-badge health-${feed !== "OK" ? (feed === "OFFLINE" ? "unavailable" : "stale") : currentReadings.feedDelayed ? "stale" : publishedMetarState.toLowerCase()}`}>
              {currentPresentation.simulated ? "SIMULATED" : feed !== "OK" ? `METAR FEED ${feed}` : currentReadings.feedDelayed ? "FEED DELAYED" : `METAR ${publishedMetarState}`}
            </b>
          </div>
          <div className="current-weather-instrument">
            <div className="current-weather-hero">
              <strong className="current-temperature" title={currentReadings.temperature?.title??(retainedTemperature?`Last reported actual temperature; ${retainedTemperature.source} ${retainedTemperature.observedAt}`:undefined)}>{(currentReadings.usesOps||retainedTemperature) ? currentReadings.temperature?.display??(retainedTemperature?String(Math.round(retainedTemperature.celsius*9/5+32)):"--") : !currentPresentation.simulated && metarState === "UNAVAILABLE" ? "--" : weather.temperatureF ?? "--"}°<small>F</small><CurrentWeatherTrend metric="temperature" comparison={currentTrends.temperature} available={!!(currentReadings.temperature||retainedTemperature)} /></strong>
              <span className="current-weather-glyph"><WeatherIcon condition={currentPresentation.condition} codes={squallWeatherCodes??currentPresentation.codes} night={!effSolar.daylight || phase === "night"} /></span>
            </div>
            {!currentPresentation.simulated&&clock.source!=="PREVIEW"&&!currentReadings.temperature&&(currentReadings.usesOps||retainedTemperature)&&<small className="temperature-last-report" style={{display:"block",fontSize:"0.55rem",lineHeight:1.3,color:"#efc677"}}>{retainedTemperature?lastTemperatureLabel(retainedTemperature,now.getTime()):"Awaiting first temperature report"}</small>}
            <b className="current-condition">{currentSquallLabel?<WindDetailLabel text={currentPresentation.label} detail={currentSquallLabel} />:currentPresentation.label}{currentPresentation.secondaryLabel && <span className="weather-modifier"> · {secondarySquallLabel?<WindDetailLabel text={currentPresentation.secondaryLabel} detail={secondarySquallLabel} />:currentPresentation.secondaryLabel}</span>}</b>
            {!!rvr.length&&<div className="clock-rvr" style={{color:flightDisplayColor}} data-reduced={reduced} role="status" aria-atomic="true">
              <b className="clock-rvr-label"><i className="clock-rvr-dot" aria-hidden="true"/>RVR{rvr.length===1?" · "+rvr[0].runway:""}</b>
              {rvr.map(r=><span key={r.runway} className="clock-rvr-reading" title={r.source+" "+new Date(r.time).toISOString().slice(11,16)+"z · "+r.range}>{rvr.length>1?r.runway+" · ":""}{compactRvrRange(r.range)}</span>)}
            </div>}
            <div className="current-weather-stats" data-dew-point={!!currentReadings.dewPoint||undefined}>
              <div><span>FEELS LIKE</span><strong title={currentReadings.feelsLike?.title}>{currentReadings.feelsLike?.display??"—"}°F</strong></div>
              <div><span>HUMIDITY</span><strong title={humidity?.title} aria-label={humidity?`${humidity.display}% · ${humidity.title}`:undefined}>{humidity?.display??"—"}%</strong></div>
              {currentReadings.dewPoint&&<div className="current-dew-point"><span>DEW PT</span><strong title={currentReadings.dewPoint.title}>{currentReadings.dewPoint.display}</strong>{currentReadings.comfort&&<DewComfort text={currentReadings.comfort}/>}</div>}
              <div className="current-ceiling"><span>CEILING</span><strong title={currentReadings.ceiling?.title??reportedCeiling?.title}>{readout(displayedReport ? reportedCeiling?.display??"UNAVAILABLE" : currentPresentation.condition === "neutral" || (!currentPresentation.simulated && (!sceneWeather.operationalWeather || sceneWeather.operationalWeather.skyCondition === "unavailable")) ? "UNAVAILABLE" : effCoverage && ["BKN","OVC","VV"].includes(effCoverage) ? effBase !== null ? `${effCoverage} ${effBase.toLocaleString()} FT` : "UNAVAILABLE" : "UNL",ceilingRestriction)}<CurrentWeatherTrend metric="ceiling" comparison={currentTrends.ceiling} available={!!reportedCeiling} /></strong></div>
            </div>
            {currentAlertSegments.map((alert,index)=>(
              <OperationalWarning key={index} kind="weather" placement={alert.scope} segments={[alert]} text={alert.text} tone={alert.colorClass.slice(6)}
                pulse={alert.shouldPulse} flash={alert.shouldFlash} stale={alert.stale||feed==="OFFLINE"} sourceTime={alert.sourceTime}
                sourceStamp={aviationStamp(alert.sourceTime)} feedStatus={feed} preview={Boolean(debugAlert)} />
            ))}
            {/* Lightning retains its own source/timing and any distinct location details. No report means no row. */}
            {lightningDisplay.severity!=="none"&&(
              <OperationalWarning kind="current" text={lightningDisplay.text} tone={lightningDisplay.colorClass.replace("lightning-", "")}
                pulse={lightningDisplay.shouldPulse} flash={lightningDisplay.shouldFlash} stale={lightningDisplay.isStale}
                sourceTime={lightningDisplay.sourceTime} sourceStamp={aviationStamp(lightningDisplay.sourceTime)} preview={lightning.source === "debug"} />
            )}
          </div>
        </article>
        <article className="wind-card panel">
          <div className="panel-title"><span><WindSymbol className="wind-label-symbol" />WIND & FLIGHT CAT</span></div>
          <div className="wind-main-stacked">
            <WindInstrument wind={effectiveWind} nowMs={now.getTime()} reduced={reduced} />
            {windShear&&<div className="wind-shear-strip" role="status" aria-atomic="true" data-stale={windShear.stale} data-microburst={windShear.microburst} title={`${windShear.stale?"Last reported ":""}${windShear.microburst?"Microburst":"Wind shear"} ${windShear.alertOnly?"alert":"advisory"} · ATIS ${windShear.letter}${windShear.stale?" stale":""}`}>
              <strong>{!windShear.microburst&&<WindSymbol className="wind-label-symbol" />}{windShear.microburst?"MICROBURST":"WIND SHEAR"} {windShear.alertOnly?"ALERT":"ADV"}</strong><small>{windShear.stale?`ATIS ${windShear.letter} STALE`:`ATIS ${windShear.letter}`}</small>
            </div>}
            <div className="wind-flight-meta-centered">
              <span className="flight-cat-pill" style={{ borderColor: flightDisplayColor, color: flightDisplayColor, background: `${flightDisplayColor}22` }}>{displayCategory.cat}</span>
              <span className="wind-vis-tag">VIS <strong title={reportedVisibility?.title}>{readout(displayedReport ? reportedVisibility?.display??"— SM" : `${effVisibility ?? "—"} SM`,visibilityRestriction)}<CurrentWeatherTrend metric="visibility" comparison={currentTrends.visibility} available={!!reportedVisibility} /></strong></span>
            </div>
          </div>
        </article>
        <article className={`bird-card panel risk-${birdClass}`}>
          <div className="panel-title"><span>BIRD WATCH</span><b>AHAS</b></div>
          <div className="bird-watch-instrument">
            <div className="bird-watch-reading">
              <span className="bird-watch-label">CONDITION</span>
              <div className="bird-condition-row">
                <BirdWatchGlyph />
                <strong className="bird-severity">{birdRisk}</strong>
              </div>
            </div>
            {(() => {
              const bwcIso = parseAhasTimestampIso(weather.birdUpdated, now);
              const calendarStampStr = formatBwcCalendarStamp(bwcIso, birdStamp);
              const ageStr = bwcIso ? calculateBirdObservationAge(bwcIso, now) : "";
              return (
                <div className="bird-watch-update">
                  <div className="bird-observation-age" data-age-state={!ageStr ? "unavailable" : ageStr.startsWith("FUTURE OBS") ? "future" : "elapsed"}>
                    <span className="bird-watch-label">OBSERVATION AGE</span>
                    <div className="bird-age">{ageStr || "AGE UNAVAILABLE"}</div>
                  </div>
                  <div className="bird-timestamp">{calendarStampStr}</div>
                </div>
              );
            })()}
          </div>
        </article>
        {!debugFutureWeather&&!debugAlert ? (
          <FutureWxCard rows={wxEvents.rows} empty={wxEvents.empty} recoveryStatus={wxEvents.recoveryStatus}
            temperatureAt={row=>eventTemperatureF(weather.modelHourlyTemperatures,weather.modelObsIso,row,now.getTime())}
            retained={wxEvents.rows.length>0&&(weather.tafFetchStatus!=="OK"||feed==="OFFLINE")} nightAt={iso=>isNightAt(iso,solar.sunrise,solar.sunset)} />
        ) : (() => {
          const hasHazard=alertSegments.length>0;
          const hazardTone=alertDisplay.colorClass.replace("alert-","");
          // Strictly filter Future Weather to upcoming future hours (iso > now). Only display pure future blocks (1, 2, or 3).
          const displayList = displayForecast.filter(f => {
            const t = new Date(f.iso).getTime();
            return f.time !== "NOW" && Number.isFinite(t) && (debugFutureWeather||t > now.getTime());
          });

          const seenLabels = new Set<string>();
          const uniqueList = displayList.filter(f => {
            const d = new Date(f.iso);
            const label = Number.isFinite(d.getTime()) ? d.toISOString() : f.time;
            if (seenLabels.has(label)) return false;
            seenLabels.add(label);
            return true;
          });

          const forecastSource=describeForecastSources(uniqueList.slice(0, 3));
          return (
            <article className={`forecast-card panel ${hasHazard ? "has-taf-hazard" : ""}`}>
              <div className="panel-title">
                <span>FUTURE WEATHER <small>UPCOMING · MEMPHIS LOCAL</small></span>
                <b className="forecast-source-badge" title={forecastSource.detail}>{forecastSource.label}</b>
              </div>
              {hasHazard && (
                <OperationalWarning kind="weather" placement="forecast" segments={alertSegments} text={alertDisplay.text} icon={alertDisplay.icon} tone={hazardTone}
                  pulse={alertDisplay.shouldPulse} flash={alertDisplay.shouldFlash} preview={Boolean(debugAlert)} feedStatus={feed} />
              )}
          <div className="forecast-list">
            {(() => {
              if (!displayForecast.length) return <div className="forecast-empty">FORECAST UNAVAILABLE</div>;
              
              if (!uniqueList.length) return <div className="forecast-empty">NO UPCOMING FORECAST SLOTS</div>;

              return uniqueList.slice(0, 3).map((f, i) => {
                const d = new Date(f.iso);
                const timeLabel = Number.isFinite(d.getTime()) ? futureWxTime(d.getTime(),now.getTime(),undefined,CONFIG.timeZone) : f.time;
                const skyDisplay=normalizeFutureSkyDisplay(f.operationalWeather?{
                  skyCondition:f.operationalWeather.skyCondition,
                  skyCoverage:f.operationalWeather.skyCoverage,
                  cloudCoverage:f.operationalWeather.cloudCoverage,
                  cloudBaseFt:f.operationalWeather.cloudBaseFt,
                  cloudLayers:f.operationalWeather.cloudLayers
                }:{skyCoverage:coverageFromCondition(f.condition),cloudBaseFt:null});
                // Each of the three rows uses the phenomenon's aviation short form
                // ("LT TSTMS WITH RAIN"); the long label belongs to the wider Current Weather card.
                const conditionLabel=f.operationalWeather?(f.operationalWeather.code?`${f.operationalWeather.shortLabel}${f.operationalWeather.secondaryLabel ? ` · ${f.operationalWeather.secondaryLabel}` : ""}`:skyDisplay.headline):f.description;
                const precipText=formatForecastProbability(f.operationalWeather?.probability,f.precipitationProbability);
                const cigText=skyDisplay.detail;
                const forecastWind=formatForecastWind(f,weather,Date.now());
                const showForecastWind=!f.operationalWeather?.temporary&&!f.operationalWeather?.probability;

                return (
                  <div key={`${f.time}-${i}`} className="forecast-item-tile" data-category={f.operationalWeather?.category || "unknown"}>
                    <time className="forecast-time">{timeLabel}</time>
                    <span className="forecast-icon"><WeatherIcon condition={f.condition} codes={f.operationalWeather?.codes ?? f.phenomena} night={isNightAt(f.iso || f.time, solar.sunrise, solar.sunset)} /></span>
                    <div className="forecast-content-col">
                      <b className="forecast-condition">{conditionLabel}</b>
                      <span className="forecast-meta-detail"><span className="forecast-probability">{precipText}</span>{cigText && <span>{cigText}</span>}</span>
                      {showForecastWind&&<span className="forecast-wind" data-state={forecastWind.state} title={forecastWind.detail}><span className="forecast-wind-label">WIND</span><b>{forecastWind.text}</b></span>}
                    </div>
                    <strong className="forecast-temp">{f.temperatureF}°<small>F</small></strong>
                  </div>
                );
              });
            })()}
          </div>
        </article>
      );
    })()}
      </section>
      <footer>
        <span className={`clock-status clock-${clockClass}`}><i/> {clockText}</span>
        <span className={`wx-diagnostics clock-status clock-${wxClass}`}><i/><span>{metarDiagnostic}</span><span>{tafDiagnostic}</span><span>{feedDiagnostic}</span><span>{popDiagnostic}</span></span>
        <span>PRESS F11 FOR FULL SCREEN</span>
      </footer>
    </div>
    <PreviewLab active={showPreview} paneDrops={paneDrops} onPaneToggle={setPaneDrops} onWeatherDemo={applyWeatherDemo} quality={perf} onQuality={setPerf}/>
  </main>;
}
