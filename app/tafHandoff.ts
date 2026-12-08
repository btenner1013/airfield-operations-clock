import { parseStructuredTaf, type TafTimeline } from "./aviationWeatherPriority.ts";

export type FutureWxTaf = { raw:string; issueIso:string };

export function futureWxTaf(raw:unknown,issueIso:unknown):FutureWxTaf|null {
  if(typeof raw!=="string"||raw.length>18000||/\b(?:BECMG|NIL|CNL)\b/i.test(raw)||
     typeof issueIso!=="string"||!Number.isFinite(Date.parse(issueIso)))return null;
  return {raw,issueIso};
}

function decode(taf:FutureWxTaf|null|undefined):TafTimeline|null {
  const checked=futureWxTaf(taf?.raw,taf?.issueIso);
  if(!checked)return null;
  const timeline=parseStructuredTaf(checked.raw,new Date(checked.issueIso));
  if(!timeline||Date.parse(timeline.issueIso)!==Date.parse(checked.issueIso))return null;
  // Some display paths use the base group from issue time. Future WX must
  // use the actual validity boundary, not an early issuance time.
  const start=Date.parse(timeline.validStartIso);
  return {...timeline,prevailing:timeline.prevailing.filter(p=>Date.parse(p.toIso)>start)
    .map(p=>Date.parse(p.fromIso)<start?{...p,fromIso:timeline.validStartIso}:p)};

}

export function retainPriorFutureWxTaf(current:FutureWxTaf|null,candidates:readonly (FutureWxTaf|null|undefined)[]):FutureWxTaf|null {
  if(!current)return null;
  const next=decode(current);
  if(!next)return null;
  const start=Date.parse(next.validStartIso), issue=Date.parse(next.issueIso);
  let retained:FutureWxTaf|null=null, latest=-Infinity;
  for(const candidate of candidates){
    if(!candidate||candidate.raw===current.raw)continue;
    const timeline=decode(candidate);
    const time=Date.parse(timeline?.issueIso??"");
    // Save only a report that was valid when its replacement was issued.
    if(timeline&&time<issue&&time>latest&&Date.parse(timeline.validStartIso)<=issue&&Date.parse(timeline.validStartIso)<start&&
       Date.parse(timeline.validEndIso)>issue){
      retained=candidate;
      latest=time;
    }
  }
  return retained;
}

export function futureWxTimeline(current:FutureWxTaf|null,prior:FutureWxTaf|null|undefined,now:number):TafTimeline|null {
  const next=decode(current);
  if(!next||now>=Date.parse(next.validStartIso))return next;
  const previous=decode(prior);
  if(!previous||Date.parse(previous.issueIso)>=Date.parse(next.issueIso)||
     now<Date.parse(previous.validStartIso)||now>=Date.parse(previous.validEndIso))return next;
  const start=next.validStartIso;
  // Don't claim coverage across a gap. While the earlier report is still
  // valid, stop its summary at its own expiry instead.
  if(Date.parse(previous.validEndIso)<Date.parse(start))return previous;
  const clip=<P extends {fromIso:string;toIso:string}>(periods:P[])=>periods
    .filter(period=>Date.parse(period.fromIso)<Date.parse(start))
    .map(period=>({...period,toIso:Date.parse(period.toIso)>Date.parse(start)?start:period.toIso}));
  const earlier=<P extends {fromIso:string;toIso:string;id:string}>(periods:P[])=>clip(periods)
    .map(period=>({...period,id:"prior-"+period.id}));
  // The new report controls from its first valid instant, including hazards.
  return {...next,validStartIso:previous.validStartIso,
    prevailing:[...earlier(previous.prevailing),...next.prevailing],
    overlays:[...earlier(previous.overlays),...next.overlays],
    windPeriods:[...clip(previous.windPeriods??[]),...(next.windPeriods??[])]};
}
