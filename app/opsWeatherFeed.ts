import { selectWeatherSnapshot, WEATHER_REPOSITORY_URL } from "./weather-snapshot.js";
import { withOptionalWeatherDeadline } from "./weatherRefresh.ts";

export type OpsBoardWeather = {
  metar?:string;
  taf?:string;
  atisText?:string;
  atisSourceIsCurrent?:boolean;
  lastKnownGoodUsed?:{atis?:boolean;metar?:boolean};
  atisReportedLetter?:string;
  atisReportIdentity?:string;
  atisFetchStatus?:string;
  atisObservedZ?:string;
  atisAgeMinutes?:number;
  metarFetchStatus?:string;
  tafFetchStatus?:string;
  metarObservedZ?:string;
  metarAgeMinutes?:number;
  bwc?:string;
  bwcAhasRisk?:string;
  bwcBasedOn?:string;
  bwcUpdatedZ?:string;
  bwcFetchStatus?:string;
  lightning?:string;
  lightningSeverity?:string;
  lightningTone?:string;
  lightningFlash?:boolean;
  lightningPulse?:boolean;
  lightningSource?:string;
  lightningLogText?:string;
  wxPrimaryAlert?:unknown;
  wxSecondaryAlert?:unknown;
  wxAlertText?:string;
  wxAlertTone?:string;
  wxAlertPulse?:boolean;
  wxAlertFlash?:boolean;
  wxAlertVisible?:boolean;
};

export const OPS_WEATHER_CACHE_KEY = "kmem-clock-ops-snapshot";

export function selectOpsWeatherSnapshot(current:OpsBoardWeather|null,candidate:OpsBoardWeather|null,nowMs=Date.now()):OpsBoardWeather|null {
  return selectWeatherSnapshot(current,candidate,nowMs) as OpsBoardWeather|null;
}

function isOpsBoardWeather(value:unknown):value is OpsBoardWeather {
  if(!value||typeof value!=="object"||Array.isArray(value))return false;
  const data=value as Record<string,unknown>;
  if(typeof data.metar!=="string"&&typeof data.taf!=="string")return false;
  return ["metar","taf","atisText","atisObservedZ","metarObservedZ","atisFetchStatus","metarFetchStatus",
    "tafFetchStatus","bwc","bwcAhasRisk","bwcBasedOn","bwcUpdatedZ","bwcFetchStatus","lightning","lightningSeverity",
    "lightningTone","lightningSource","lightningLogText","wxAlertText","wxAlertTone"]
    .every(key=>data[key]==null||typeof data[key]==="string");
}

export function restoreOpsWeatherSnapshot(raw:string|null, nowMs=Date.now()):OpsBoardWeather|null {
  if(!raw)return null;
  try {
    const data:unknown=JSON.parse(raw);
    return isOpsBoardWeather(data)&&selectWeatherSnapshot(null,data,nowMs)===data?data:null;
  } catch { return null; }
}

async function fetchOps(url:string, cacheKey:string, signal:AbortSignal):Promise<OpsBoardWeather> {
  const response=await fetch(`${url}?v=${cacheKey}`,{cache:"no-store",signal});
  if(!response.ok)throw new Error(`FEED HTTP ${response.status}`);
  const data:unknown=await response.json();
  if(!isOpsBoardWeather(data))throw new Error("MALFORMED FEED");
  return data;
}

export async function readOpsWeatherFeeds(pagesUrl:string,signal?:AbortSignal) {
  const cacheKey=`${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const [pagesResult,repoResult]=await Promise.allSettled([
    withOptionalWeatherDeadline(s=>fetchOps(pagesUrl,cacheKey,s),signal,10_000),
    withOptionalWeatherDeadline(s=>fetchOps(WEATHER_REPOSITORY_URL,cacheKey,s),signal,3_000),
  ]);
  if(signal?.aborted)throw new DOMException("Weather refresh aborted","AbortError");
  const pages=pagesResult.status==="fulfilled"?pagesResult.value:null;
  const repo=repoResult.status==="fulfilled"?repoResult.value:null;
  const downloaded=selectOpsWeatherSnapshot(pages,repo);
  const error=pagesResult.status==="rejected"?pagesResult.reason:null;
  return {pages,downloaded,feedError:error instanceof Error?error.message:"FEED FETCH FAILED"};
}
