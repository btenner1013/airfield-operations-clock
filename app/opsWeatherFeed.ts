import { selectWeatherSnapshot, WEATHER_REPOSITORY_URL } from "./weather-snapshot.js";
import { parseStructuredTaf } from "./aviationWeatherPriority.ts";
import { parseTafTimes, tafRevisionRank, withOptionalWeatherDeadline } from "./weatherRefresh.ts";
import { futureWxTaf, retainPriorFutureWxTaf } from "./tafHandoff.ts";
import { OPS_CURRENT_JSON_MAX_AGE_MINUTES } from "./currentWeatherTrends.ts";
import { selectRunwayOperations } from "./runwayOperations.ts";

export type OpsBoardWeather = {
  metar?:string;
  taf?:string;
  atisText?:string;
  atisSourceIsCurrent?:boolean;
  lastKnownGoodUsed?:{atis?:boolean;metar?:boolean;taf?:boolean};
  allFeedsUpdatedZ?:string;
  lastUpdatedZ?:string;
  workflowMetadata?:{lastWorkflowTimestampZ?:string};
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
  const startZ=new Date().toISOString(),delivery=url===WEATHER_REPOSITORY_URL?"repository":"pages";
  try {
    const response=await fetch(`${url}?v=${cacheKey}`,{cache:"no-store",signal});
    if(!response.ok)throw new Error(`FEED HTTP ${response.status}`);
    const data:unknown=await response.json();
    if(!isOpsBoardWeather(data))throw new Error("MALFORMED FEED");
    console.debug("KMEM WX fetch",{client:"Clock",delivery,startZ,endZ:new Date().toISOString(),
      generatedZ:data.workflowMetadata?.lastWorkflowTimestampZ||data.allFeedsUpdatedZ,
      metarZ:data.metarObservedZ,atisZ:data.atisObservedZ,atis:data.atisReportIdentity});
    return data;
  } catch(error) {
    console.debug("KMEM WX fetch failed",{client:"Clock",delivery,startZ,endZ:new Date().toISOString()});
    throw error;
  }
}

function publicationTime(data:OpsBoardWeather) {
  const timestamp=data.allFeedsUpdatedZ||data.lastUpdatedZ;
  const minute=typeof timestamp==="string"?Date.parse(timestamp.replace(" ","T")):NaN;
  const precise=Date.parse(data.workflowMetadata?.lastWorkflowTimestampZ||"");
  return Math.floor(minute/60000)===Math.floor(precise/60000)?precise:minute;
}

// Order TAFs by the report itself. A newer JSON publication may carry an older
// TAF, and an older publication can still have the best matching observation.
function readTaf(data:OpsBoardWeather,nowMs:number,retained:boolean) {
  const raw=data.taf?.trim();
  if(!raw||raw.length>18000)return null;
  const text=raw.toUpperCase().replace(/\s+/g," ").replace(/=$/,"").trim();
  const body=text.match(/^TAF(?: (?:AMD|COR))? KMEM \d{2}(?:[01]\d|2[0-3])[0-5]\dZ (.+)$/)?.[1];
  if(!body||/\b(?:TAF|BECMG|UNAVAILABLE|ERROR)\b|\b[A-Z][A-Z0-9]{3} \d{6}Z\b/.test(body))return null;
  const terminal=/^(?:\d{4}\/\d{4} )?(?:CNL|NIL)$/.test(body);
  if(!terminal&&(!/^\d{4}\/\d{4} .+/.test(body)||/\b(?:CNL|NIL)\b/.test(body)))return null;
  const published=publicationTime(data);
  // Anchor DDHHMMZ to the snapshot month so an old cache cannot renew itself.
  const reference=new Date(Number.isFinite(published)?published:nowMs);
  const times=parseTafTimes(raw,reference);
  const issue=Date.parse(times.issueIso??"");
  if(!Number.isFinite(issue)||issue>Math.min(reference.getTime(),nowMs)+5*60000)return null;
  if(/^\d{4}\//.test(body)&&(!times.validStartIso||!times.validEndIso))return null;
  const timeline=terminal?null:parseStructuredTaf(raw,reference);
  if(!terminal&&(!timeline||Date.parse(timeline.validEndIso)<=nowMs||
    Date.parse(timeline.validStartIso)-issue>72*3600000||
    !timeline.prevailing.length||timeline.prevailing.some(p=>p.weather.skyCondition==="unavailable"&&
      p.weather.visibilitySm===null&&!p.weather.codes.length)))return null;
  const delayed=nowMs-published>=OPS_CURRENT_JSON_MAX_AGE_MINUTES*60000;
  const status=retained||delayed||data.lastKnownGoodUsed?.taf?"USED_LAST_GOOD":
    data.tafFetchStatus?.trim().toUpperCase()||"UNKNOWN";
  return {data,raw,times,timeline,issue,published,status,rank:tafRevisionRank(raw)};
}

export function selectOpsWeatherSources(pages:OpsBoardWeather|null,repo:OpsBoardWeather|null,
    retained:OpsBoardWeather|null,nowMs=Date.now()) {
  // A legacy Pages response has no canonical field map. Never use the legacy
  // path to reinstate a modern snapshot that failed validation.
  const validPages=selectOpsWeatherSnapshot(null,pages,nowMs);
  const validRepo=selectOpsWeatherSnapshot(null,repo,nowMs);
  const legacy=pages&&!("obsFieldSources" in pages)&&!("obsSource" in pages)?pages:null;
  const downloaded=selectOpsWeatherSnapshot(validPages,validRepo,nowMs);
  const cached=selectOpsWeatherSnapshot(null,retained,nowMs);
  const snapshot=selectOpsWeatherSnapshot(cached,downloaded,nowMs);
  // Equal-rank polls keep the retained object by identity. A matching live
  // publication confirms it again, unlike a delayed or failed response.
  const retainedOps=!!snapshot&&snapshot===retained&&![validPages,validRepo].some(data=>data&&
    publicationTime(data)===publicationTime(snapshot)&&data.metar===snapshot.metar&&data.atisText===snapshot.atisText);
  const ops=snapshot??legacy;
  // A first refresh after a reload can have a newer observation but a missing
  // forecast. The cached TAF is still useful even if its observations lost.
  const livePages=validPages??legacy;
  const forecasts=[
    livePages&&readTaf(livePages,nowMs,false),
    validRepo&&readTaf(validRepo,nowMs,false),
    cached&&readTaf(cached,nowMs,true),
  ].filter(f=>f!==null).sort((a,b)=>b.issue-a.issue||b.rank-a.rank||
    Number(b.status==="OK")-Number(a.status==="OK")||b.published-a.published);
  const taf=forecasts[0]??null;
  const priorFutureWxTaf=taf?.timeline&&Date.parse(taf.timeline.validStartIso)>nowMs
    ?retainPriorFutureWxTaf(futureWxTaf(taf.raw,taf.times.issueIso),
      forecasts.slice(1).map(f=>futureWxTaf(f.raw,f.times.issueIso))):null;
  const runwayOperations=selectRunwayOperations(ops,livePages,validRepo,nowMs);
  return {pages,downloaded,snapshot,ops,runwayOperations,taf,priorFutureWxTaf,retainedOps,feedReached:!!(downloaded||legacy)};
}

export async function readOpsWeatherFeeds(pagesUrl:string,signal?:AbortSignal,readRetained?:()=>OpsBoardWeather|null) {
  const cacheKey=`${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const [pagesResult,repoResult]=await Promise.allSettled([
    withOptionalWeatherDeadline(s=>fetchOps(pagesUrl,cacheKey,s),signal,10_000),
    withOptionalWeatherDeadline(s=>fetchOps(WEATHER_REPOSITORY_URL,cacheKey,s),signal,3_000),
  ]);
  if(signal?.aborted)throw new DOMException("Weather refresh aborted","AbortError");
  const pages=pagesResult.status==="fulfilled"?pagesResult.value:null;
  const repo=repoResult.status==="fulfilled"?repoResult.value:null;
  const error=pagesResult.status==="rejected"?pagesResult.reason:null;
  return {...selectOpsWeatherSources(pages,repo,readRetained?.()??null),
    feedError:error instanceof Error?error.message:"FEED FETCH FAILED"};
}
