import { isOperationalAtisAge } from "./atisAge.ts";

export type WindShearAtisInput = {
  atisText?:string; atisObservedZ?:string; atisReportedLetter?:string;
  atisReportIdentity?:string; atisFetchStatus?:string; atisSourceIsCurrent?:boolean;
  lastKnownGoodUsed?:{atis?:boolean}; allFeedsUpdatedZ?:string; lastUpdatedZ?:string;
  workflowMetadata?:{lastWorkflowTimestampZ?:string};
};
export type WindShearReport = { ms:number; letter:string; active:boolean; microburst?:boolean; alertOnly?:boolean; current:boolean; publishedMs?:number };

// Use the same generation as the validated Ops snapshot solely to order
// revisions of the same header. It never sets the age of an advisory.
function publishedTime(data:WindShearAtisInput|undefined):number|undefined {
  const time=(value?:string)=>typeof value==="string"&&/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?Z$/.test(value)
    ?Date.parse(value.replace(" ","T")):NaN;
  const minute=time(data?.allFeedsUpdatedZ||data?.lastUpdatedZ);
  if(!Number.isFinite(minute))return undefined;
  const precise=time(data?.workflowMetadata?.lastWorkflowTimestampZ);
  return Math.floor(precise/60000)===Math.floor(minute/60000)?precise:minute;
}

// These displays mirror the KMEM D-ATIS statement; gusts, TAF WS groups and
// equipment notices do not imply an active advisory.
export function readWindShearAtis(data:WindShearAtisInput|null|undefined):WindShearReport|null {
  const text=String(data?.atisText??"").trim().toUpperCase();
  const header=text.match(/^(?:K?MEM\s+)?(?:D-)?ATIS\s+INFO(?:RMATION)?\s+([A-Z])\s+(\d{4})Z\b/);
  const observed=String(data?.atisObservedZ??"");
  if(!header||!/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(observed))return null;
  const ms=Date.parse(observed);
  if(!Number.isFinite(ms)||new Date(ms).toISOString().slice(11,16).replace(":","")!==header[2])return null;
  const letter=header[1];
  const reported=String(data?.atisReportedLetter??"").trim().toUpperCase();
  const identity=String(data?.atisReportIdentity??"").trim().toUpperCase();
  if((reported&&reported!==letter)||(identity&&identity!==letter+":"+header[2]+"Z"))return null;
  const status=String(data?.atisFetchStatus??"").toUpperCase();
  const current=data?.atisSourceIsCurrent===true&&data.lastKnownGoodUsed?.atis!==true&&status==="OK";
  // Short codes count only as part of an explicit advisory or runway alert.
  const windCode=String.raw`(?:WIND[- ]?SHEAR|LLWS|L\s*/\s*L\s*WS|WSA|W\s*/\s*S|WS)`;
  const microCode=String.raw`(?:MICRO[- ]?(?:BURSTS?|BRSTS?|BSTS?|B)|MBST|MBA|M\s*/\s*B|MB)`;
  const hazard=windCode+"|"+microCode;
  const prefix=String.raw`(?:^|[.;!]|\n)\s*(?:LOW[- ]LEVEL\s+)?`;
  const advisory=new RegExp(prefix+"("+hazard+")"+String.raw`(?:\s*(?:/|&|\bAND\b)\s*(`+hazard+String.raw`))?\s+(?:ADVISOR(?:Y|IES)|ADVYS?|ADZYS?|ADVS?)(?:\s+(?:IS|ARE))?\s+(?:IN\s+)?(?:EFFECT|EFCT|EFF)\b`,"g");
  const ribbonAdvisory=new RegExp(prefix+String.raw`(WSA|MBA)(?:\s+(?:IS|ARE))?\s+IN\s+(?:EFFECT|EFCT|EFF)\b`,"g");
  let active=false, microburst=false, windAlert=false, microAlert=false;
  const isMicro=new RegExp("^"+microCode+"$");
  for(const pattern of [advisory,ribbonAdvisory])for(const match of text.matchAll(pattern)){
    for(const item of [match[1],match[2]]){
      if(!item)continue;
      if(isMicro.test(item))microburst=true;else active=true;
    }
  }
  const runway=String.raw`(?:(?:RWY|RUNWAY)\s+\d{1,2}[LCR]?\s*(?:ARR(?:IVAL)?|DEP(?:ARTURE)?)|\d{1,2}[LCR]?[AD])`;
  const spoken=new RegExp(prefix+"(?:"+runway+String.raw`[,]?\s+)?(`+hazard+String.raw`)\s+AL(?:E)?RTS?(?=\s*(?:[,.;!]|\d|$))`,"g");
  const ribbon=new RegExp(prefix+runway+String.raw`[,]?\s+(WSA|MBA)\s+\d{1,2}\s*K(?:T|TS)?\s*(?:[+\-−]|(?:GAIN|LOSS)\b)`,"g");
  for(const pattern of [spoken,ribbon])for(const match of text.matchAll(pattern)){
    if(isMicro.test(match[1]))microAlert=true;else windAlert=true;
  }
  const alertOnly=microburst||microAlert ? !microburst : windAlert&&!active;
  active=active||windAlert;
  microburst=microburst||microAlert;
  const signoff=text.match(/\b(?:ADVS|ADVISE)(?:\s+(?:ON\s+)?INITIAL\s+CONTACT)?\s(?:THAT\s+)?YOU\s+HAVE\s+INFO(?:RMATION)?\s+([A-Z])(?:[.\s]|$)/);
  // An incomplete negative must not clear a prior positive.
  if(!active&&!microburst&&!((signoff?.[1]===letter)||/\bNO\s+(?:LOW[- ]LEVEL\s+)?(?:WIND[- ]?SHEAR|MICRO[- ]?BURSTS?)\s+ADVISOR(?:Y|IES)\s+IN\s+EFFECT\b/.test(text)))return null;
  return {ms,letter,active,microburst,alertOnly,current,publishedMs:publishedTime(data??undefined)};
}

export function advanceWindShear(previous:WindShearReport|null, candidate:WindShearReport|null, nowMs:number):WindShearReport|null {
  if(!candidate||!Number.isFinite(nowMs)||candidate.ms>nowMs+5*60000)return previous;
  const fresh=candidate.current&&isOperationalAtisAge((nowMs-candidate.ms)/60000);
  if(!previous)return candidate.active||candidate.microburst||fresh?candidate:null;
  if(candidate.ms<previous.ms)return previous;
  if(candidate.ms===previous.ms){
    const advance=(candidate.letter.charCodeAt(0)-previous.letter.charCodeAt(0)+26)%26;
    const delta=(candidate.publishedMs??NaN)-(previous.publishedMs??NaN);
    if(advance>13||delta<0)return previous;
    const changed=candidate.active!==previous.active||!!candidate.microburst!==!!previous.microburst||!!candidate.alertOnly!==!!previous.alertOnly;
    if(advance===0&&changed&&!(delta>0))return previous;
  }
  if(!fresh)return previous;
  return candidate;
}

export function presentWindShear(report:WindShearReport|null, candidate:WindShearReport|null, nowMs:number, unreachable=false) {
  if(!report?.active&&!report?.microburst)return null;
  const stale=unreachable||!candidate?.current||candidate.ms!==report.ms||candidate.letter!==report.letter||
    (report.microburst?!candidate.microburst:!candidate.active)||!isOperationalAtisAge((nowMs-report.ms)/60000);
  return {letter:report.letter, stale, microburst:report.microburst===true, alertOnly:report.alertOnly===true};
}
