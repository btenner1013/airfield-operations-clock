export type WindShearAtisInput = {
  atisText?:string; atisObservedZ?:string; atisReportedLetter?:string;
  atisReportIdentity?:string; atisFetchStatus?:string; atisSourceIsCurrent?:boolean;
};
export type WindShearReport = { ms:number; letter:string; active:boolean; current:boolean };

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
  const current=data?.atisSourceIsCurrent===true&&(status==="OK"||status==="USED_LAST_GOOD");
  const active=/(?:^|[.;!])\s*(?:LOW[- ]LEVEL\s+)?WIND[- ]?SHEAR\s+(?:ADVISOR(?:Y|IES)|ADZYS|ADVS)(?:\s+(?:IS|ARE))?\s+IN\s+(?:EFFECT|EFCT)\b/.test(text);
  const signoff=text.match(/\b(?:ADVS|ADVISE)(?:\s+(?:ON\s+)?INITIAL\s+CONTACT)?\s(?:THAT\s+)?YOU\s+HAVE\s+INFO(?:RMATION)?\s+([A-Z])(?:[.\s]|$)/);
  // An incomplete negative must not clear a prior positive.
  if(!active&&!((signoff?.[1]===letter)||/\bNO\s+(?:LOW[- ]LEVEL\s+)?WIND[- ]?SHEAR\s+ADVISOR(?:Y|IES)\s+IN\s+EFFECT\b/.test(text)))return null;
  return {ms,letter,active,current};
}

export function advanceWindShear(previous:WindShearReport|null, candidate:WindShearReport|null, nowMs:number):WindShearReport|null {
  if(!candidate||!Number.isFinite(nowMs)||candidate.ms>nowMs+5*60000)return previous;
  const fresh=candidate.current&&nowMs-candidate.ms<60*60000;
  if(!previous)return candidate.active||fresh?candidate:null;
  if(candidate.ms<previous.ms)return previous;
  if(candidate.ms===previous.ms&&(candidate.letter!==previous.letter||candidate.active!==previous.active))return previous;
  if(!candidate.active&&!fresh)return previous;
  return candidate;
}

export function presentWindShear(report:WindShearReport|null, candidate:WindShearReport|null, nowMs:number, unreachable=false) {
  if(!report?.active)return null;
  const stale=unreachable||!candidate?.current||candidate.ms!==report.ms||candidate.letter!==report.letter||
    !candidate.active||!Number.isFinite(nowMs)||nowMs<report.ms-5*60000||nowMs-report.ms>=60*60000;
  return {letter:report.letter, stale};
}
