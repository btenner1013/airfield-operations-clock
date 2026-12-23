import type { Theme } from "./weatherTypes";
import { extractAviationPhenomena, isTafPeriodActive, resolvePhenomenaLabels, withInheritedSky, type OperationalWeather, type TafTimeline, type TafTimelinePeriod } from "./aviationWeatherPriority.ts";
import { getFlightCategory } from "./currentSky.ts";
import { parseForecastWindToken, resolveForecastWind, type ParsedForecastWind } from "./forecastWind.ts";

export type FutureWxTone = "blue"|"amber"|"red"|"magenta"|"green"|"neutral";
type RestrictiveCategory = "MVFR"|"IFR"|"LIFR";
type ForecastMetric = { kind:"VIS"|"CIG"; text:string; category:RestrictiveCategory|"VFR"|"UNAVAILABLE" };
export type FutureWxEvent = { id:string; start:number; stamp:string; label:string; detail:string; tone:FutureWxTone; codes:string[]; theme:Theme; windIcon:boolean; conditional?:boolean; temporary?:boolean; boardTop?:boolean; windLabel?:string; windSignificant?:boolean; shearLabel?:string; metrics?:ForecastMetric[]; tempo?:FutureWxEvent[]; chances?:FutureWxEvent[]; probability?:number; recoveryCategory?:Exclude<ReturnType<typeof quality>,"UNAVAILABLE">; quietSummary?:boolean; stampNote?:string; } & {until:number};
const hour=3600000;
const thunder=(code:string)=>/^(?:[+-]|VC)?TS/.test(code);
const simpleRain=(codes:string[])=>codes.some(code=>/^[+-]?(?:RA|SHRA)$/.test(code))&&
  codes.every(code=>/^[+-]?(?:RA|SHRA)$|^BR$/.test(code));
const simpleRainChance=(row:FutureWxEvent)=>row.probability!==undefined&&!row.windLabel&&simpleRain(row.codes);
function addChance(parent:FutureWxEvent,child:FutureWxEvent){
  (parent.chances??=[]).push(child);
  parent.boardTop ||= child.boardTop;
}
const severe=(c:string)=>/^(?:[+-]|VC)?(?:TS|FC|SQ|FZ(?:RA|DZ|UP)|DS|SS|VA)|(?:GR|GS)/.test(c);
const lesser=(c:string)=>/^(?:BR|HZ|DU|SA|PY|PO|DRDU|DRSA)$/.test(c);
const visMatch=(raw:string)=>raw.match(/(?:^|\s)([PM]?)(?:(\d+)\s+)?(\d+)(?:\/(\d+))?SM(?=\s|[=.,;]|$)/);
const visForCategory=(raw:string,vis:number|null)=>{
  if(vis===null)return null;
  const bound=visMatch(raw)?.[1];
  return Math.max(0,vis+(bound==="M"?-1e-6:bound==="P"?1e-6:0));
};
const quality=(w:OperationalWeather,raw="")=>getFlightCategory(visForCategory(raw,w.visibilitySm),w.ceilingFt,w.skyCoverage).cat;
const rank={VFR:0,MVFR:1,IFR:2,LIFR:3,UNAVAILABLE:-1} as const;
const forecastTimeFormatters=new Map<string,Intl.DateTimeFormat>();
function forecastTimeParts(ms:number,timeZone:string) {
  let formatter=forecastTimeFormatters.get(timeZone);
  if(!formatter){
    formatter=new Intl.DateTimeFormat("en-US",{timeZone,year:"numeric",month:"short",day:"2-digit",
      hour:"2-digit",minute:"2-digit",hourCycle:"h23",timeZoneName:"short"});
    forecastTimeFormatters.set(timeZone,formatter);
  }
  return Object.fromEntries(formatter.formatToParts(ms).map(p=>[p.type,p.value]));
}
export function futureWxTime(ms:number,now:number,end?:number,timeZone="UTC") {
  const a=forecastTimeParts(ms,timeZone), n=forecastTimeParts(now,timeZone);
  const b=end===undefined?null:forecastTimeParts(end,timeZone);
  const day=(d:typeof a)=>[d.year,d.month,d.day].join("-");
  const date=(d:typeof a)=>d.day+" "+d.month.toUpperCase();
  const offsetChanges=!!b&&a.timeZoneName!==b.timeZoneName;
  const hm=(d:typeof a)=>d.hour+":"+d.minute+(timeZone==="UTC"?"z":offsetChanges?" "+d.timeZoneName:"L");
  if(b&&day(a)!==day(b))return date(a)+" "+hm(a)+"–"+date(b)+" "+hm(b);
  return (day(a)!==day(n)?date(a)+" ":"")+hm(a)+(b?"–"+hm(b):"");
}
const sameCodes=(a:string[],b:string[])=>[...a].sort().join(" ")===[...b].sort().join(" ");
const HIGH_WIND_KT=25, GUSTY_WIND_KT=20;
const windHeadline=(w:ParsedForecastWind|null)=>!w?"":w.speedKt>=HIGH_WIND_KT?"HIGH WINDS":
  (w.gustKt??0)>=GUSTY_WIND_KT?"GUSTY WINDS":"";
function windHazardIncreases(a:ParsedForecastWind|null,b:ParsedForecastWind|null,gustStep=8) {
  if(!b||!windHeadline(b))return false;
  if(!a||!windHeadline(a))return true;
  const g=b.gustKt??0, old=a.gustKt??0;
  return (b.speedKt>=HIGH_WIND_KT&&(a.speedKt<HIGH_WIND_KT||b.speedKt-a.speedKt>=10)) ||
    (g>=GUSTY_WIND_KT&&(old<GUSTY_WIND_KT||g-old>=gustStep||old<40&&g>=40));
}
const windText=(w:ParsedForecastWind)=>w.directionType==="calm"?"CALM WIND":
  (w.directionDegrees===null?"VRB":String(w.directionDegrees).padStart(3,"0"))+" @ "+
  String(Math.round(w.speedKt)).padStart(2,"0")+(w.gustKt===null?"":" G"+Math.round(w.gustKt))+" kts";
export function futureWxLabel(codes:string[]) {
  const words=resolvePhenomenaLabels(codes);
  return [words.label,words.secondaryLabel].filter(Boolean).join(" & ")
    .replace(/\b(LIGHT|HEAVY) THUNDERSTORMS WITH (RAIN|SNOW)\b/g,"THUNDERSTORMS WITH $1 $2")
    // In an unqualified storm group, never imply the thunderstorm itself has precipitation intensity.
    .replace(/\b(?:LIGHT|HEAVY) THUNDERSTORMS\b/g,"THUNDERSTORMS")
    .replace(/\bTHUNDERSTORMS\b/g,"TSTMS")
    .replace(/\bAND\b/g,"&").replace(/ · /g," & ");
}
const reportVis=(raw:string,num:number)=>{
  const fraction=visMatch(raw);
  if(!fraction)return String(+num.toFixed(2));
  const [,ineq,whole,numer,denom]=fraction;
  const glyph=denom?({"1/4":"¼","1/2":"½","3/4":"¾"}[numer+"/"+denom]??numer+"/"+denom):numer;
  return (ineq==="M"?"<":ineq==="P"?">":"")+(whole?whole+" ":"")+glyph;
};
export function futureWxMetrics(raw:string,vis:number|null,ceiling:number|null,ceilingUnlimited=false):ForecastMetric[] {
  const visCat=getFlightCategory(visForCategory(raw,vis),null,"CLR").cat;
  const cigCat=getFlightCategory(10,ceiling,ceiling===null?"CLR":"BKN").cat;
  const items:ForecastMetric[]=[{kind:"CIG",text:"CIG "+(ceiling===null
    ?ceilingUnlimited?"UNL":"N/A":ceiling.toLocaleString("en-US")+" FT"),
    category:ceiling===null?(ceilingUnlimited?"VFR":"UNAVAILABLE"):cigCat}];
  if(vis!==null)items.push({kind:"VIS",text:/\bCAVOK\b/.test(raw)?"VIS ≥10 KM":"VIS "+reportVis(raw,vis)+" SM",category:visCat});
  return items;
}
const llws=(raw:string)=>raw.match(/(?:^|\s)WS(\d{3})\/(\d{3})(\d{2,3})KT(?=\s|[=.,;]|$)/);
const shearText=(group:RegExpMatchArray)=>group[2]+" @ "+group[3]+" kts at "+(Number(group[1])*100).toLocaleString("en-US")+" ft AGL";
type Output={rows:FutureWxEvent[];empty:string|null;recoveryStatus?:string};
type Observation = { codes:string[]; available:boolean; category?:ReturnType<typeof quality>; wind?:ParsedForecastWind|null };
// Mirrors the publisher's UTC start-window rule; never infer dates from PSBL text.
function forecastWxAlertWithinHorizon(alert: Record<string,unknown>, nowMs: number) {
  const parse = (value: unknown) => {
    const iso = typeof value === "string" ? value : "";
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(iso)) return NaN;
    const ms = Date.parse(iso);
    return Number.isFinite(ms) && new Date(ms).toISOString().slice(0,19) === iso.slice(0,19) ? ms : NaN;
  };
  const start = parse(alert.tafStartIso), end = parse(alert.tafEndIso);
  const extended = String(alert.code || "").split("/").some(part =>
    /^(?:TS[A-Z]*|FZ[A-Z]*|VCTS|FG|LLWS|PL|GR|GS|VA|FC|SQ)$/.test(part.trim().toUpperCase().replace(/^[+-]/, "")));
  return Number.isFinite(nowMs) && end > Math.max(start, nowMs) &&
    start <= nowMs + (extended ? 6 : 3) * 3600000;
}

function boardForecastSelection(records:readonly unknown[],now:number) {
  for (const raw of records) {
    if(!raw||typeof raw!=="object")continue;
    const r=raw as Record<string,unknown>;
    if(!Array.isArray(r.sources)||r.sources.length!==1||r.sources[0]!=="TAF"||!["forecast","forecast_info"].includes(String(r.severity))||
       typeof r.code!=="string"||typeof r.tafStartIso!=="string"||typeof r.tafEndIso!=="string")continue;
    const start=Date.parse(r.tafStartIso),end=Date.parse(r.tafEndIso),codes=extractAviationPhenomena(r.code);
    if(forecastWxAlertWithinHorizon(r,now)&&codes.length)return {start,end,codes,group:typeof r.tafGroupType==="string"?r.tafGroupType.toUpperCase():""};
  }
  return null;
}

function vfrForecastAfterTempo(timeline:TafTimeline,active:TafTimelinePeriod,now:number,horizon:number,timeZone:string):FutureWxEvent|null {
  const conditionalCategory=(period:TafTimelinePeriod,base:TafTimelinePeriod)=>{
    const weather=withInheritedSky(period.weather,base.weather);
    const visibilitySm=period.weather.visibilitySm;
    return quality({...weather,visibilitySm:visibilitySm??base.weather.visibilitySm},visibilitySm===null?base.raw:period.raw);
  };
  const tempoEnds=timeline.overlays.filter(period=>period.weather.temporary&&period.weather.probability===null&&
    isTafPeriodActive(period,now)&&rank[conditionalCategory(period,active)]>=1)
    .map(period=>Date.parse(period.toIso)).sort((a,b)=>a-b);
  for(const start of new Set(tempoEnds)){
    if(start>=horizon)break;
    const base=timeline.prevailing.find(period=>isTafPeriodActive(period,start));
    if(!base||quality(base.weather,base.raw)!=="VFR"||base.weather.codes.some(severe)||llws(base.raw))continue;
    const end=Date.parse(base.toIso);
    // Conditional visibility and sky inherit from the prevailing group at the boundary.
    const restrictions=timeline.overlays.filter(period=>Date.parse(period.toIso)>start&&Date.parse(period.fromIso)<end&&
      (rank[conditionalCategory(period,base)]>=1||period.weather.codes.some(severe)||llws(period.raw)));
    if(restrictions.some(period=>isTafPeriodActive(period,start)))continue;
    const until=Math.min(end,...restrictions.map(period=>Date.parse(period.fromIso)));
    const metrics=futureWxMetrics(base.raw,base.weather.visibilitySm,base.weather.ceilingFt,base.weather.ceilingUnlimited);
    return {id:"tempo-vfr-forecast",start,until,stamp:futureWxTime(start,now,undefined,timeZone),label:"VFR FORECAST",
      detail:metrics.map(metric=>metric.text).join(" · "),tone:"green",codes:[],metrics,windIcon:false,
      theme:base.weather.skyCondition==="cloud-layer"?"partly-cloudy":base.weather.skyCondition==="clear"?"clear":"overcast"};
  }
  return null;
}

export function buildFutureWxEvents(timeline:TafTimeline|null,now:number,observed:Observation={codes:[],available:false},boardAlerts:readonly unknown[]=[],timeZone="UTC"):Output {
  if(!timeline||!Number.isFinite(now))return {rows:[],empty:"FORECAST UNAVAILABLE"};
  const validStart=Date.parse(timeline.validStartIso), validEnd=Date.parse(timeline.validEndIso);
  if(now>=validEnd||!Number.isFinite(validStart)||!Number.isFinite(validEnd))return {rows:[],empty:"FORECAST UNAVAILABLE"};
  const horizon=Math.min(validEnd,now+24*hour), rows:FutureWxEvent[]=[];
  const windContinuations:FutureWxEvent[]=[];
  const prevailing=timeline.prevailing.filter(p=>Date.parse(p.toIso)>validStart);
  const windAt=(t:number)=>resolveForecastWind(timeline.windPeriods,t);
  const currentVfr=observed.available&&observed.category==="VFR";
  const currentBelowVfr=observed.available&&observed.category!==undefined&&rank[observed.category]>=1;
  const observedRank=currentBelowVfr?rank[observed.category!]:-1;
  const activePeriod=prevailing.find(p=>isTafPeriodActive(p,now));
  const activeForecastCategory=activePeriod?quality(activePeriod.weather,activePeriod.raw):"UNAVAILABLE";
  // Preview the first upcoming wind regime even if similarly gusty winds
  // are already forecast in the active group. Later like-for-like groups
  // do not create more wind-only tiles simply because the direction shifts.
  const firstUpcomingPrevailing=prevailing.find(p=>Date.parse(p.fromIso)>now);
  const candidates=[...prevailing,...timeline.overlays];
  const boardTop=boardForecastSelection(boardAlerts,now);
  const tempoParents=new Map<string,string>();
  const gustEscalations=new Set<string>(), replaceableRecaps=new Set<string>();
  const repeatedGustPreviews=new Set<string>();
  const fogCode=(c:string)=>/^(?:VC|MI|PR|BC|FZ)?FG$|^BR$/.test(c);
  for(const t of timeline.overlays) {
    if(!t.weather.temporary||t.weather.probability!==null||Date.parse(t.toIso)<=now||Date.parse(t.fromIso)>=horizon)continue;
    const base=prevailing.find(p=>Date.parse(p.fromIso)<=Date.parse(t.fromIso)&&Date.parse(p.toIso)>=Date.parse(t.toIso));
    if(!base||!base.weather.codes.some(fogCode)||!t.weather.codes.length||!t.weather.codes.every(fogCode))continue;
    const overlay=withInheritedSky(t.weather,base.weather), visibility=t.weather.visibilitySm??base.weather.visibilitySm;
    const baseVis=visForCategory(base.raw,base.weather.visibilitySm), nextVis=visForCategory(t.weather.visibilitySm===null?base.raw:t.raw,visibility);
    if((nextVis!==null&&(baseVis===null||nextVis<baseVis))||
      (overlay.ceilingFt!==null&&(base.weather.ceilingFt===null||overlay.ceilingFt<base.weather.ceilingFt)))tempoParents.set(t.id,base.id);
  }
  for(const p of candidates) {
    const start=Math.max(Date.parse(p.fromIso),validStart), end=Date.parse(p.toIso);
    if(start>=horizon||end<=now||!Number.isFinite(start))continue;
    const overlay=p.weather.temporary||p.weather.probability!==null;
    const base=prevailing.find(x=>x!==p && isTafPeriodActive(x,overlay?Math.max(start,now):start-1));
    const prior=base?.weather, w=overlay?withInheritedSky(p.weather,prior):p.weather;
    const codes=overlay&&!p.weather.codes.length&&!/\bNSW\b/.test(p.raw)?prior?.codes??[]:p.weather.codes;
    // Use base values only where a conditional group omitted them. FM is a full replacement.
    const vis=overlay?w.visibilitySm??prior?.visibilitySm??null:w.visibilitySm;
    const rawVis=overlay&&p.weather.visibilitySm===null?base?.raw??"":p.raw;
    const category=quality({...w,visibilitySm:vis},rawVis), prevCat=prior?quality(prior,base?.raw):"UNAVAILABLE";
    const wind=overlay?parseForecastWindToken(p.raw):windAt(Math.max(start,now));
    const windTitle=windHeadline(wind);
    const priorWind=windAt(overlay?Math.max(start,now):start-1);
    // Compare forecast-to-forecast swings more closely than forecast-to-observation.
    const gustEscalates=!overlay&&start>now&&
      (priorWind?.gustKt??0)>=GUSTY_WIND_KT&&(wind?.gustKt??0)-(priorWind?.gustKt??0)>=5;
    const windIncrease=windHazardIncreases(priorWind,wind)||gustEscalates;
    const upcomingWindPreview=!!windTitle&&!overlay&&p===firstUpcomingPrevailing;
    // U.S. non-convective LLWS is a prevailing forecast, not a TEMPO/PROB wind.
    const shear=overlay?null:llws(p.raw), prevShear=llws(base?.raw??"");
    const lowShear=!!shear, shearChange=lowShear&&shear?.[0].trim()!==prevShear?.[0].trim();
    const categoryChange=category!=="UNAVAILABLE"&&prevCat!=="UNAVAILABLE"&&category!==prevCat;
    const ceilingDrop=w.ceilingFt!==null && w.ceilingFt<=3000 && (prior?.ceilingFt==null||prior.ceilingFt-w.ceilingFt>=500);
    const visDrop=vis!==null && (prior?.visibilitySm??0)-vis>=3;
    const sigWeather=codes.some(c=>!lesser(c)) || (codes.length>0&&(rank[category]>=1 || visDrop));
    const weatherChange=sigWeather&&!sameCodes(codes,prior?.codes??[]);
    const observedOngoing=observed.available&&sameCodes(observed.codes,codes)&&prevailing
      .filter(x=>Date.parse(x.toIso)>now&&Date.parse(x.fromIso)<start).every(x=>sameCodes(x.weather.codes,codes));
    const active=start<=now;
    // A new prevailing group can end a storm, not just change its wind.
    // Don't announce an end if a TEMPO/PROB storm still spans this boundary.
    const stormEnds=!active&&!overlay&&!!prior?.codes.some(thunder)&&!codes.some(thunder)&&
      !timeline.overlays.some(group=>isTafPeriodActive(group,start)&&group.weather.codes.some(thunder));
    const endsLabel=stormEnds?(prior!.codes.some(code=>/^[+-]?TS/.test(code))?"TSTMS END":"VICINITY TSTMS END"):"";
    // An MVFR-to-VFR handoff does not end an already-previewed wind hazard.
    // Keep that gust forecast even while a current surface wind is unavailable.
    const retainHandoffWind=category==="VFR"&&rank[prevCat]>=1&&!!windHeadline(windAt(start-1));
    const activeWindChange=active&&!overlay&&(!!observed.wind||retainHandoffWind)&&
      windHazardIncreases(observed.wind??null,wind);
    const displayWindChange=active&&!overlay?activeWindChange:windIncrease||upcomingWindPreview;
    const moreRestrictiveThanObserved=observed.available&&observed.category&&observed.category!=="UNAVAILABLE"
      ? rank[category]>=1&&rank[category]>rank[observed.category] : rank[category]>=2;
    const retainUnconfirmedWindDip=active&&!overlay&&category==="MVFR"&&!!windTitle&&!codes.length&&!lowShear&&
      (!observed.available||!observed.category||observed.category==="UNAVAILABLE")&&
      !!firstUpcomingPrevailing&&Date.parse(firstUpcomingPrevailing.fromIso)===end&&end<horizon&&
      quality(firstUpcomingPrevailing.weather,firstUpcomingPrevailing.raw)==="VFR"&&
      !firstUpcomingPrevailing.weather.codes.length&&!llws(firstUpcomingPrevailing.raw)&&!!windHeadline(windAt(end));
    // A new ETA requires a future prevailing transition, not the already-valid
    // forecast or a conditional (TEMPO/PROB) window.
    const forecastReturnWithWind=!active&&!overlay&&category==="VFR"&&rank[prevCat]>=1&&
      !!windTitle&&!!windHeadline(windAt(start-1))&&!codes.length&&!lowShear&&!stormEnds;
    // An elapsed forecast start is not proof the lower category occurred.
    const unconfirmedActiveDip=forecastReturnWithWind&&!!base&&isTafPeriodActive(base,now)&&!currentBelowVfr;
    const recoveryCategory=!active&&!overlay&&(!currentVfr||forecastReturnWithWind)&&category!=="UNAVAILABLE"&&(
      (prior&&rank[prevCat]>rank[category]&&(category==="VFR"||currentBelowVfr&&rank[category]<observedRank))||
      (!prior&&currentBelowVfr&&rank[category]<observedRank)
    )?category:undefined;
    let include=overlay
      ? weatherChange||windIncrease||shearChange||categoryChange&&rank[category]>rank[prevCat]||ceilingDrop||visDrop
      : active
        ? sigWeather&&!observedOngoing || lowShear ||
          moreRestrictiveThanObserved || retainUnconfirmedWindDip || activeWindChange
        : weatherChange&&!observedOngoing || displayWindChange || shearChange || categoryChange || ceilingDrop || visDrop;
    const groupMatches=!boardTop?.group||
      (/^PROB(30|40)/.test(boardTop.group)?boardTop.group.startsWith("PROB"+p.weather.probability):
        boardTop.group==="TEMPO"?p.weather.temporary:!overlay);
    const boardMatch=!!boardTop&&groupMatches&&boardTop.start===start&&boardTop.codes.every(code=>p.weather.codes.includes(code))&&
      (overlay?boardTop.end===end:boardTop.end>=end);
    include ||= stormEnds || boardMatch || !!recoveryCategory;
    // A conditional group may omit sky/vis. Do not generate an event just because
    // the inherited restrictive ceiling happens to already be in effect.
    if(overlay&&include&&!p.weather.codes.length&&!windIncrease&&!lowShear&&!categoryChange&&!visDrop&&!p.weather.ceilingCoverage) include=false;
    // Open conditional windows stay forecasts. Stop repeating an already reported
    // condition unless this window also forecasts distinctly worse weather.
    if(overlay&&active&&observed.available&&sameCodes(observed.codes,codes)&&
      rank[category]<=rank[observed.category??category]&&!lowShear&&!windHazardIncreases(observed.wind??null,wind)) include=false;
    const nests=tempoParents.has(p.id);
    const anchors=[...tempoParents.values()].includes(p.id);
    const regularEvent=include||nests||anchors;
    // Surface significant wind that outlasts shear in a spare tile. A normal
    // event still takes precedence when the three-tile timeline is full.
    const windAfterShear=!active&&!overlay&&!!prevShear&&!lowShear&&!codes.length&&!!windTitle;
    if(!regularEvent&&!windAfterShear)continue;
    const improvementLabel=forecastReturnWithWind?(unconfirmedActiveDip?"VFR FORECAST":"VFR RETURNS"):recoveryCategory?recoveryCategory+" EXPECTED":"";
    const recovery=recoveryCategory==="VFR";
    const high=codes.some(severe)||(wind?.gustKt??0)>=40||windTitle==="HIGH WINDS"||lowShear;
    const metrics=futureWxMetrics(rawVis,vis,w.ceilingFt,w.ceilingUnlimited);
    const limitingMetrics=rank[category]>=1&&(categoryChange||ceilingDrop||visDrop||stormEnds||(active&&!overlay&&(moreRestrictiveThanObserved||retainUnconfirmedWindDip)))
      ?metrics.filter(metric=>metric.category===category).map(metric=>metric.kind==="CIG"?"CEILING":"VISIBILITY"):[];
    const restriction=limitingMetrics.length?category+" "+limitingMetrics.join(" & "):"";
    const stormEndHeadline=endsLabel&&!codes.length&&!lowShear;
    const headlineQualifier=improvementLabel||restriction;
    const regularLabel=stormEndHeadline?[endsLabel,headlineQualifier].filter(Boolean).join(" · "):codes.length?futureWxLabel(boardMatch?boardTop!.codes:codes):
      lowShear?"LOW-LEVEL WIND SHEAR":improvementLabel||restriction||
      (visDrop?"VISIBILITY CHANGE":ceilingDrop?"CEILING CHANGE":displayWindChange?windTitle:"");
    const windContinuation=windAfterShear&&(!regularEvent||!regularLabel);
    const primaryLabel=windContinuation?windTitle:regularLabel;
    const combineWind=!!windTitle&&!codes.length&&!lowShear&&!stormEndHeadline&&
      !windContinuation&&(!!restriction||forecastReturnWithWind);
    const label=combineWind?primaryLabel+" + "+windTitle:primaryLabel;
    if(!label)continue;
    const tone:FutureWxTone=overlay?"amber":high?"red":category==="LIFR"?"magenta":recovery?"green":sigWeather?"blue":category==="IFR"?"red":category==="MVFR"?"blue":displayWindChange||windContinuation?"amber":"neutral";
    if(gustEscalates)gustEscalations.add(p.id);
    if(upcomingWindPreview&&windTitle==="GUSTY WINDS"&&!windIncrease&&!codes.length&&!lowShear&&
       !categoryChange&&!ceilingDrop&&!visDrop&&!stormEnds&&!boardMatch&&!recoveryCategory&&
       (wind?.gustKt??0)<=(priorWind?.gustKt??0))repeatedGustPreviews.add(p.id);
    if(active&&!overlay&&currentBelowVfr&&sigWeather&&rank[category]>=1&&!moreRestrictiveThanObserved&&
       !windTitle&&!lowShear&&!boardMatch&&!codes.some(severe))replaceableRecaps.add(p.id);
    const detail:string[]=[];
    if(p.weather.probability!==null)detail.push("PROB"+p.weather.probability);
    if(p.weather.temporary)detail.push("TEMPO");
    const remainingCodes=boardMatch?codes.filter(code=>!boardTop!.codes.includes(code)):[];
    if(remainingCodes.length)detail.push(futureWxLabel(remainingCodes));
    // Do not borrow the prevailing surface wind for a conditional forecast.
    const windLabel=wind?windText(wind):"";
    if(endsLabel&&!stormEndHeadline)detail.push(endsLabel);
    if(improvementLabel&&primaryLabel!==improvementLabel&&!stormEndHeadline)detail.push(improvementLabel);
    else if(!improvementLabel&&rank[category]>=1&&primaryLabel!==restriction&&!(stormEndHeadline&&restriction))detail.push(category);
    detail.push(...metrics.map(metric=>metric.text));
    const showWindow=overlay||active||lowShear||codes.some(severe)||combineWind&&!!restriction||windAfterShear&&label===windTitle;
    const targetRows=windContinuation?windContinuations:rows;
    targetRows.push({id:p.id,start,until:end,stamp:futureWxTime(start,now,showWindow?end:undefined,timeZone),probability:p.weather.probability??undefined,
      label:(p.weather.probability!==null?"PSBL ":"")+label,detail:detail.join(" · "),tone,codes,
      theme:codes.length?w.condition:w.skyCondition==="cloud-layer"?"partly-cloudy":w.skyCondition==="clear"?"clear":"overcast",windIcon:!!windTitle&&(label===windTitle||combineWind),
      conditional:overlay,temporary:p.weather.temporary,boardTop:boardMatch,metrics,recoveryCategory,windLabel,shearLabel:shear?shearText(shear):undefined,windSignificant:!!windTitle});
  }
  // Keep a fog TEMPO with its baseline rather than taking a second tile.
  for(const [childId,baseId] of tempoParents) {
    const child=rows.find(r=>r.id===childId), base=rows.find(r=>r.id===baseId);
    if(!child||!base)continue;
    const metrics=child.metrics?.filter(m=>!base.metrics?.some(b=>b.kind===m.kind&&b.text===m.text));
    (base.tempo??=[]).push({...child,metrics});
    base.boardTop ||= child.boardTop;
    rows.splice(rows.indexOf(child),1);
  }
  // Keep a later-starting chance of thunderstorms within its prevailing
  // vicinity-thunderstorm window or a wind-shear window. Same-start rain/mist
  // can share a strengthening-wind tile. Never fold across an FM boundary.
  for(const child of [...rows]) {
    if(child.probability===undefined)continue;
    const thunderChance=child.codes.some(code=>/^[+-]?TS/.test(code));
    const parent=rows.find(row=>!row.conditional&&row.until>=child.until&&(
      thunderChance&&(row.start<child.start||!!row.shearLabel&&row.start===child.start)&&(row.codes.includes("VCTS")||row.shearLabel)||
      simpleRainChance(child)&&row.start===child.start&&gustEscalations.has(row.id)
    ));
    if(!parent)continue;
    addChance(parent,child);
    rows.splice(rows.indexOf(child),1);
  }
  // Keep a confirmed recovery on the timeline until something actually changes.
  // Adjacent quiet FM groups at the same category are one category window;
  // a cloud-layer-only FM does not end today's recovery or start a new one.
  const activeIndex=prevailing.findIndex(p=>isTafPeriodActive(p,now));

  if(activePeriod&&!activePeriod.weather.codes.length&&!llws(activePeriod.raw)){
    const category=quality(activePeriod.weather,activePeriod.raw);
    if(category!=="UNAVAILABLE"){
      const quietSame=(p:typeof activePeriod)=>quality(p.weather,p.raw)===category&&!p.weather.codes.length&&!llws(p.raw);
      let first=activeIndex, last=activeIndex;
      while(first>0&&prevailing[first-1].toIso===prevailing[first].fromIso&&quietSame(prevailing[first-1]))first--;
      const before=prevailing[first-1];
      const beganWithRecovery=!!before&&before.toIso===prevailing[first].fromIso&&rank[quality(before.weather,before.raw)]>rank[category];
      const existing=rows.find(r=>r.id===activePeriod.id);
      const confirmedImprovement=category!=="VFR"&&observed.available&&observed.category===category&&beganWithRecovery&&!existing;
      if(confirmedImprovement){
        // Any surfaced weather/wind/conditional event marks the end of the quiet card.
        const nextEvent=rows.reduce((earliest,r)=>r.start>now?Math.min(earliest,r.start):earliest,horizon);
        while(last+1<prevailing.length&&prevailing[last].toIso===prevailing[last+1].fromIso&&
          Date.parse(prevailing[last+1].fromIso)<nextEvent&&quietSame(prevailing[last+1]))last++;
        const start=Math.max(validStart,Date.parse(prevailing[first].fromIso));
        const until=Math.min(Date.parse(prevailing[last].toIso),nextEvent,horizon);
        const stats=prevailing.slice(activeIndex,last+1).map(p=>futureWxMetrics(p.raw,p.weather.visibilitySm,p.weather.ceilingFt,p.weather.ceilingUnlimited));
        const metrics=stats[0].map(metric=>stats.every(state=>state.some(m=>m.kind===metric.kind&&m.text===metric.text&&m.category===metric.category))
          ?metric:{...metric,text:metric.kind+" VARIES",category:"UNAVAILABLE" as const});
        const tone:FutureWxTone=category==="MVFR"?"blue":category==="IFR"?"red":"magenta";
        const summary={id:activePeriod.id,start,until,stamp:futureWxTime(start,now,until,timeZone),
          label:category+" CONTINUES",detail:metrics.map(m=>m.text).join(" · "),
          tone,codes:[],theme:activePeriod.weather.skyCondition==="clear"?"clear" as const:"overcast" as const,
          windIcon:false,metrics};
        rows.push(summary);
      }
    }
  }
  // This is a timeline, not a hazard leaderboard. The separate WX ALERT
  // still surfaces qualifying hazards even when they fall past the third tile.
  const byStart=(a:FutureWxEvent,b:FutureWxEvent)=>a.start-b.start||Number(!!a.conditional)-Number(!!b.conditional);
  rows.sort(byStart);
  const chosen=rows.slice(0,3);
  // Reserve room for the first improvement and the first actual future VFR
  // transition without creating a fourth tile. Keep whatever survives chronological.
  const nextVfr=rows.find(r=>r.recoveryCategory==="VFR");
  const nextImprovement=currentBelowVfr?rows.find(r=>!!r.recoveryCategory):undefined;
  const mustKeep=[...new Set([nextImprovement,currentBelowVfr?nextVfr:undefined].filter((r):r is FutureWxEvent=>!!r))];
  for(const row of mustKeep){
    if(chosen.includes(row))continue;
    const replaced=chosen.map(r=>!mustKeep.includes(r)).lastIndexOf(true);
    if(replaced>=0)chosen[replaced]=row;
  }
  // With a full panel, trade an already-underway non-severe recap for a
  // distinct upcoming gust escalation. Don't displace improvements or hazards.
  for(const row of rows){
    if(!gustEscalations.has(row.id)||chosen.includes(row))continue;
    const recap=chosen.findIndex(r=>replaceableRecaps.has(r.id)&&!mustKeep.includes(r)&&!r.boardTop&&!r.tempo?.length&&!r.chances?.length);
    if(recap>=0)chosen[recap]=row;
  }
  // Make room for the next storm by grouping showers or dropping a
  // repeated gust preview. Never move a later storm ahead of a VFR return.
  const storm=rows.find(r=>r.codes.some(thunder)||r.chances?.some(c=>c.codes.some(thunder)));
  if(storm&&!chosen.includes(storm)&&(!nextVfr||storm.start<nextVfr.start)){
    const canHost=(p:FutureWxEvent,child:FutureWxEvent)=>!p.conditional&&!p.tempo?.length&&!p.chances?.length&&
      p.start<=child.start&&p.until>=child.until;
    for(const [index,row] of chosen.entries()){
      if(mustKeep.includes(row)||row.tempo?.length||row.chances?.length)continue;
      if(simpleRainChance(row)){
        // Keep the chance's own restrictions under matching rain or an
        // exactly coincident wind forecast. Never cross an FM boundary.
        const parent=chosen.find(p=>canHost(p,row)&&(sameCodes(p.codes,row.codes)||
            !p.codes.length&&p.windSignificant&&p.start===row.start&&p.until===row.until));
        if(!parent)continue;
        addChance(parent,row);
      }else if(!repeatedGustPreviews.has(row.id)||row.start!==storm.start||row.until!==storm.until)continue;
      chosen[index]=storm;
      break;
    }
    // If every tile still matters, show the probability within its own
    // rain or wind period, preserving any strengthening surface wind.
    if(!chosen.includes(storm)&&storm.probability!==undefined){
      const parent=chosen.find(p=>canHost(p,storm)&&(simpleRain(p.codes)||!p.codes.length&&p.windSignificant));
      if(parent)addChance(parent,storm);
    }
  }
  chosen.push(...windContinuations.sort(byStart).slice(0,3-chosen.length));
  // The end of an active TEMPO can preview prevailing VFR, without an observed
  // recovery or a new prevailing TAF transition. Use only spare tile capacity.
  const tempoForecast=chosen.length<3&&currentBelowVfr&&activePeriod&&activeForecastCategory==="VFR"
    ?vfrForecastAfterTempo(timeline,activePeriod,now,horizon,timeZone):null;
  const showTempoForecast=tempoForecast!==null&&!chosen.some(row=>row.recoveryCategory==="VFR"&&row.start===tempoForecast.start);
  if(showTempoForecast)chosen.push(tempoForecast);
  chosen.sort(byStart);
  const missed=currentBelowVfr&&activeForecastCategory!=="UNAVAILABLE"&&rank[activeForecastCategory]<observedRank
    ?activeForecastCategory+" NOT OBSERVED":null;
  // The tile horizon does not limit a header-only ETA. Use a future
  // prevailing transition, not a TEMPO/PROB or a continuation of missed VFR.
  const laterVfr=currentBelowVfr&&!nextVfr&&horizon<validEnd?prevailing.find((p,i)=>{
    const start=Date.parse(p.fromIso), end=Date.parse(p.toIso);
    const prior=prevailing[i-1];
    return start>=horizon&&start<validEnd&&end>start&&quality(p.weather,p.raw)==="VFR"&&
      (!prior||(Date.parse(prior.toIso)===start&&rank[quality(prior.weather,prior.raw)]>=1));
  }):undefined;
  const laterVfrStatus=laterVfr?"VFR FORECAST "+futureWxTime(Date.parse(laterVfr.fromIso),now,undefined,timeZone):null;
  const noVfrEta=showTempoForecast?null:missed?"NO NEW VFR ETA":"NO VFR ETA";
  const recoveryStatus=currentBelowVfr?[missed,nextVfr?null:laterVfrStatus??noVfrEta].filter(Boolean).join(" · "):"";
  const recovery=recoveryStatus?{recoveryStatus}:{};
  const missedVfrPeriod=currentBelowVfr&&activeForecastCategory==="VFR"?activePeriod:undefined;
  if(chosen.length||recoveryStatus&&!missedVfrPeriod)return {rows:chosen,empty:null,...recovery};
  // No quiet tile can cover a gap, hide a conditional hazard, or imply
  // that a restrictive observation has already improved.
  const quietStart=Math.max(validStart,now);
  const isQuietThrough=(endTime:number,startTime=quietStart)=>{
    if(endTime<=startTime)return false;
    let covered=startTime;
    const remaining=prevailing.filter(p=>Date.parse(p.toIso)>startTime&&Date.parse(p.fromIso)<endTime);
    return remaining.length>0&&remaining.every(p=>{
      const from=Date.parse(p.fromIso), to=Date.parse(p.toIso);
      if(!Number.isFinite(from)||!Number.isFinite(to)||from>covered||
        quality(p.weather,p.raw)!=="VFR"||p.weather.codes.length||llws(p.raw)||
        windHeadline(windAt(Math.max(from,startTime))??parseForecastWindToken(p.raw)))return false;
      covered=Math.max(covered,to);
      return true;
    })&&covered>=endTime&&!boardTop&&
      !windHeadline(observed.available?observed.wind??null:null)&&!(observed.available&&observed.codes.some(c=>!lesser(c)))&&
      timeline.overlays.filter(p=>Date.parse(p.toIso)>startTime&&Date.parse(p.fromIso)<endTime).every(p=>
        !p.weather.codes.length&&!llws(p.raw)&&!windHeadline(parseForecastWindToken(p.raw))&&
        (p.weather.visibilitySm===null||(visForCategory(p.raw,p.weather.visibilitySm)??0)>5)&&
        (!p.weather.ceilingCoverage||(p.weather.ceilingFt??0)>3000));
  };
  // A missed VFR forecast can fill an empty panel only if VFR is already in
  // effect in the TAF and the whole remainder is quiet through expiry.
  const quietEnd=isQuietThrough(validEnd)?validEnd:!missedVfrPeriod&&horizon<validEnd&&isQuietThrough(horizon)?horizon:null;
  if(quietEnd!==null) {
    const groupStart=missedVfrPeriod?Math.max(validStart,Date.parse(missedVfrPeriod.fromIso)):quietStart;
    const summaryStart=isQuietThrough(quietStart,groupStart)?groupStart:quietStart;
    const end=forecastTimeParts(quietEnd,timeZone), start=forecastTimeParts(summaryStart,timeZone);
    const zoneChanged=start.timeZoneName!==end.timeZoneName;
    const time=(p:typeof end)=>p.hour+":"+p.minute+(timeZone==="UTC"?"z":zoneChanged?" "+p.timeZoneName:"L");
    const crossesDate=start.year!==end.year||start.month!==end.month||start.day!==end.day;
    const dated=(p:typeof end)=>p.day+" "+p.month.toUpperCase()+" "+time(p);
    return {rows:[{id:"quiet",quietSummary:true,start:summaryStart,until:quietEnd,stamp:crossesDate?dated(start):time(start)+"–"+time(end),
      stampNote:crossesDate?"TO "+dated(end):undefined,
      label:currentVfr&&now>=validStart?"VFR CONTINUES":"VFR FORECAST",
      detail:"No significant weather",tone:"green",codes:[],theme:"clear",windIcon:false}],empty:null,...recovery};
  }
  if(recoveryStatus)return {rows:[],empty:null,...recovery};
  return {rows:[],empty:now<validStart?"FORECAST NOT YET VALID":"NO SIGNIFICANT CHANGE IN WINDOW"};
}
