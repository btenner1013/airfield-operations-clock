import { parseStructuredTaf, type TafTimeline } from "./aviationWeatherPriority.ts";

export type FutureWxTaf = { raw:string; issueIso:string };

export function futureWxTaf(raw:unknown,issueIso:unknown):FutureWxTaf|null {
  if(typeof raw!=="string"||raw.length>18000||/\b(?:BECMG|NIL|CNL)\b/i.test(raw)||
     typeof issueIso!=="string"||!Number.isFinite(Date.parse(issueIso)))return null;
  return {raw,issueIso};
}

export function futureWxTimeline(taf:FutureWxTaf|null):TafTimeline|null {
  const checked=futureWxTaf(taf?.raw,taf?.issueIso);
  if(!checked)return null;
  const timeline=parseStructuredTaf(checked.raw,new Date(checked.issueIso));
  if(!timeline||Date.parse(timeline.issueIso)!==Date.parse(checked.issueIso))return null;
  // NWSI 10-813 §4.10. A newly issued KMEM TAF supersedes the previous
  // report immediately. Keep its coded dates and all explicit group windows.
  return timeline;
}
