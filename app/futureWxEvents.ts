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
const severe=(c:string)=>/^(?:[+-]|VC)?(?:TS|FC|SQ|FZ(?:RA|DZ|UP|FG)|PL|DS|SS|VA)|(?:GR|GS)/.test(c);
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
    const shear=r.code==="LLWS";
    if(forecastWxAlertWithinHorizon(r,now)&&(codes.length||shear))return {start,end,codes,shear,group:typeof r.tafGroupType==="string"?r.tafGroupType.toUpperCase():""};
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

const byStart=(a:FutureWxEvent,b:FutureWxEvent)=>a.start-b.start||Number(!!a.conditional)-Number(!!b.conditional);
const children=(row:FutureWxEvent)=>[...(row.tempo??[]),...(row.chances??[])];
const urgent=(row:FutureWxEvent)=>!!row.shearLabel||row.codes.some(severe)||row.tone==="red"&&!!row.windSignificant||
  row.metrics?.some(m=>m.category==="LIFR")===true;

// Group only windows that actually fit their prevailing parent. A child
// keeps its own timing, conditional marker, metrics and explicit wind.
function selectForecastTiles(rows:FutureWxEvent[],now:number,belowVfr:boolean,escalations:Set<string>,repeats:Set<string>) {
  rows.sort(byStart);
  const firstRecovery=belowVfr?rows.find(r=>r.recoveryCategory):null;
  const firstVfr=belowVfr?rows.find(r=>r.recoveryCategory==="VFR"):null;
  const limit=3;
  const priority=(r:FutureWxEvent)=>{
    if(r.start<=now||children(r).some(c=>c.start<=now))return 0;
    if(r.boardTop||r.shearLabel||r.codes.some(severe)||children(r).some(urgent))return 1;
    // Retain near-term conditional restrictions ahead of distant recovery
    // when their own wind/ceiling parent also competes for space.
    if(r.start<=now+3*hour&&[r,...children(r)].some(c=>c.conditional&&c.start<=now+3*hour&&
       c.metrics?.some(m=>rank[m.category]>=2)))return 2;
    if(r===firstVfr||escalations.has(r.id)||r.windSignificant&&r.tone==="red")return 2;
    if(r===firstRecovery||urgent(r)||r.windSignificant&&r.codes.length)return 3;
    if(repeats.has(r.id))return 6;
    if(r.codes.length||r.conditional||r.windSignificant||r.metrics?.some(m=>m.category==="IFR"||m.category==="MVFR"))return 4;
    return 5;
  };
  const order=(a:FutureWxEvent,b:FutureWxEvent)=>priority(a)-priority(b)||byStart(a,b);
  const ranked=[...rows].sort(order);
  // Only group under pressure. Keep independent windows as their own
  // tiles when all material conditions fit. No cross-FM extrapolation.
  for(const child of [...ranked]){
    if(ranked.length<=limit)break;
    if(!child.conditional||child.shearLabel)continue;
    const parent=ranked.find(r=>!r.conditional&&r.start<=child.start&&r.until>=child.until&&
      !children(r).length&&(r.windSignificant||r.codes.length||r.shearLabel||r.metrics?.some(m=>rank[m.category]>=1)));
    if(!parent)continue;
    const childIndex=ranked.indexOf(child), parentIndex=ranked.indexOf(parent);
    if(childIndex>=limit&&parentIndex>=limit)continue;
    if(childIndex<limit&&parentIndex<limit&&priority(ranked[limit])>3)continue;
    if(parentIndex<limit&&childIndex<limit&&!child.codes.some(thunder)&&
       !parent.windSignificant&&!parent.codes.length)continue;
    if(childIndex<limit&&parentIndex>=limit&&!parent.windSignificant&&!parent.codes.length)continue;
    if(childIndex<limit&&parentIndex>=limit&&child.codes.some(thunder)&&
       !escalations.has(parent.id)&&!parent.codes.length&&!parent.shearLabel)continue;
    if(child.probability!==undefined)addChance(parent,child);
    else (parent.tempo??=[]).push(child);
    parent.boardTop ||= child.boardTop;
    ranked.splice(childIndex,1);
    ranked.sort(order);
  }
  return ranked.slice(0,limit).sort(byStart);
}

export function buildFutureWxEvents(timeline:TafTimeline|null,now:number,observed:Observation={codes:[],available:false},boardAlerts:readonly unknown[]=[],timeZone="UTC"):Output {
  if(!timeline||!Number.isFinite(now))return {rows:[],empty:"FORECAST UNAVAILABLE"};
  // NWSI 10-813 §4.10. The initial group applies on issue. Once the
  // printed period starts, keep its usual tile stamps and alert boundaries.
  const issue=Date.parse(timeline.issueIso), nominal=Date.parse(timeline.validStartIso);
  const validEnd=Date.parse(timeline.validEndIso);
  if(now<issue)return {rows:[],empty:"FORECAST NOT YET VALID"};
  const validStart=now<nominal?issue:nominal;
  if(validStart>=validEnd||now>=validEnd||!Number.isFinite(validStart)||!Number.isFinite(validEnd))return {rows:[],empty:"FORECAST UNAVAILABLE"};
  const horizon=Math.min(validEnd,now+24*hour), rows:FutureWxEvent[]=[];
  const prevailing=timeline.prevailing.filter(p=>Date.parse(p.toIso)>validStart);
  const windAt=(t:number)=>resolveForecastWind(timeline.windPeriods,t);
  const currentVfr=observed.available&&observed.category==="VFR";
  const currentBelowVfr=observed.available&&observed.category!==undefined&&rank[observed.category]>=1;
  const observedRank=currentBelowVfr?rank[observed.category!]:-1;
  const activePeriod=now>=validStart?prevailing.find(p=>isTafPeriodActive(p,now)):undefined;
  const activeForecastCategory=activePeriod?quality(activePeriod.weather,activePeriod.raw):"UNAVAILABLE";
  // Resolve conditional omissions against the actual concurrent FM, never
  // against the observation or a parent from the other side of a boundary.
  const slices=timeline.overlays.flatMap(p=>prevailing.flatMap(base=>{
    const from=Math.max(Date.parse(p.fromIso),Date.parse(base.fromIso),validStart);
    const to=Math.min(Date.parse(p.toIso),Date.parse(base.toIso),validEnd);
    if(!(from<to))return [];
    const fromIso=new Date(from).toISOString(),toIso=new Date(to).toISOString();
    return [{...p,fromIso,toIso,id:p.fromIso===fromIso&&p.toIso===toIso?p.id:p.id+"@"+base.id}];
  }));
  const candidates=[...prevailing,...slices];
  const boardTop=boardForecastSelection(boardAlerts,now);
  const tempoParents=new Map<string,string>();
  const gustEscalations=new Set<string>(), repeats=new Set<string>();
  const fogCode=(c:string)=>/^(?:VC|MI|PR|BC|FZ)?FG$|^BR$/.test(c);
  for(const t of slices) {
    if(!t.weather.temporary||t.weather.probability!==null||Date.parse(t.toIso)<=now||Date.parse(t.fromIso)>=horizon)continue;
    const base=prevailing.find(p=>Date.parse(p.fromIso)<=Date.parse(t.fromIso)&&Date.parse(p.toIso)>=Date.parse(t.toIso));
    if(!base||llws(t.raw))continue;
    // Keep a temporary restriction with concurrent gusts. Its clock
    // still ends at the TEMPO boundary, independently of the wind.
    if(!t.weather.codes.length&&!parseForecastWindToken(t.raw)&&
       windHeadline(windAt(Date.parse(t.fromIso)))&&isTafPeriodActive(t,now)&&
       rank[quality({...withInheritedSky(t.weather,base.weather),
         visibilitySm:t.weather.visibilitySm??base.weather.visibilitySm},t.weather.visibilitySm===null?base.raw:t.raw)]>=1){
      tempoParents.set(t.id,base.id);
      continue;
    }
    if(!base.weather.codes.some(fogCode)||!t.weather.codes.length||!t.weather.codes.every(fogCode))continue;
    const overlay=withInheritedSky(t.weather,base.weather), visibility=t.weather.visibilitySm??base.weather.visibilitySm;
    const baseVis=visForCategory(base.raw,base.weather.visibilitySm), nextVis=visForCategory(t.weather.visibilitySm===null?base.raw:t.raw,visibility);
    if((nextVis!==null&&(baseVis===null||nextVis<baseVis))||
      (overlay.ceilingFt!==null&&(base.weather.ceilingFt===null||overlay.ceilingFt<base.weather.ceilingFt)))tempoParents.set(t.id,base.id);
  }
  for(const p of candidates) {
    const start=Math.max(Date.parse(p.fromIso),validStart), end=Math.min(validEnd,Date.parse(p.toIso));
    if(!(start<end&&start<horizon&&end>now))continue;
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
    const gustPresent=wind?.gustKt!=null;
    const priorWind=windAt(overlay?Math.max(start,now):start-1);
    const gustEscalates=!overlay&&start>now&&
      (priorWind?.gustKt??0)>=GUSTY_WIND_KT&&(wind?.gustKt??0)-(priorWind?.gustKt??0)>=5;
    const shear=llws(p.raw), lowShear=!!shear;
    const categoryChange=category!=="UNAVAILABLE"&&prevCat!=="UNAVAILABLE"&&category!==prevCat;
    const ceilingDrop=w.ceilingFt!==null && w.ceilingFt<=3000 && (prior?.ceilingFt==null||prior.ceilingFt-w.ceilingFt>=500);
    const visDrop=vis!==null && (prior?.visibilitySm??0)-vis>=3;
    const sigWeather=codes.some(c=>!lesser(c)) || (codes.length>0&&(rank[category]>=1 || visDrop));
    const active=start<=now;
    // A new prevailing group can end a storm, not just change its wind.
    // Don't announce an end if a TEMPO/PROB storm still spans this boundary.
    const stormEnds=!active&&!overlay&&!!prior?.codes.some(thunder)&&!codes.some(thunder)&&
      !timeline.overlays.some(group=>isTafPeriodActive(group,start)&&group.weather.codes.some(thunder));
    const endsLabel=stormEnds?(prior!.codes.some(code=>/^[+-]?TS/.test(code))?"TSTMS END":"VICINITY TSTMS END"):"";
    // Eligibility comes from the forecast alone. Observations qualify the
    // recovery language; they cannot end a valid TAF wind, precip or restriction.
    const restricted=rank[category]>=1;
    const improvement=!active&&!overlay&&category!=="UNAVAILABLE"&&(
      (prior&&rank[prevCat]>rank[category]&&(category==="VFR"||currentBelowVfr&&rank[category]<observedRank))||
      (!prior&&currentBelowVfr&&rank[category]<observedRank));
    const recoveryCategory=improvement&&(!currentVfr||!!windTitle&&!!windHeadline(priorWind)&&!stormEnds)?category:undefined;
    const returning=!!base&&rank[prevCat]>=1&&(!isTafPeriodActive(base,now)||currentBelowVfr);
    const explicitConditional=overlay&&(!!wind||!!p.weather.codes.length||
      p.weather.visibilitySm!==null||p.weather.skyCondition!=="unavailable"||/\bNSW\b/.test(p.raw));
    const groupMatches=!boardTop?.group||
      (/^PROB(30|40)/.test(boardTop.group)?boardTop.group.startsWith("PROB"+p.weather.probability):
        boardTop.group==="TEMPO"?p.weather.temporary:!overlay);
    const boardMatch=!!boardTop&&groupMatches&&boardTop.start<=start&&boardTop.end>=end&&
      (boardTop.shear?lowShear:boardTop.codes.every(code=>p.weather.codes.includes(code)))&&
      (overlay||boardTop.start===start);
    const anchors=[...tempoParents.values()].includes(p.id);
    if(!(explicitConditional||sigWeather||lowShear||restricted||windTitle||gustPresent||stormEnds||boardMatch||
         anchors||recoveryCategory||!active&&(ceilingDrop||visDrop)))continue;
    const improvementLabel=recoveryCategory==="VFR"?(returning?"VFR RETURNS":"VFR FORECAST"):
      recoveryCategory?recoveryCategory+" EXPECTED":"";
    const recovery=recoveryCategory==="VFR";
    const high=codes.some(severe)||(wind?.gustKt??0)>=40||windTitle==="HIGH WINDS"||lowShear;
    const metrics=futureWxMetrics(rawVis,vis,w.ceilingFt,w.ceilingUnlimited);
    const limitingMetrics=restricted
      ?metrics.filter(metric=>metric.category===category).map(metric=>metric.kind==="CIG"?"CEILING":"VISIBILITY"):[];
    const restriction=limitingMetrics.length?category+" "+limitingMetrics.join(" & "):"";
    const stormEndHeadline=endsLabel&&!codes.length&&!lowShear;
    const headlineQualifier=improvementLabel||restriction;
    const regularLabel=stormEndHeadline?[endsLabel,headlineQualifier].filter(Boolean).join(" · "):codes.length?futureWxLabel(boardMatch&&!boardTop!.shear?boardTop!.codes:codes):
      lowShear?"LOW-LEVEL WIND SHEAR":improvementLabel||restriction||
      windTitle||(gustPresent?"GUSTY WINDS":visDrop?"VISIBILITY CHANGE":ceilingDrop?"CEILING CHANGE":
        explicitConditional?(category==="VFR"?"VFR FORECAST":wind?"WIND":""):"");
    const primaryLabel=regularLabel;
    const combineWind=!!windTitle&&!codes.length&&!lowShear&&!stormEndHeadline&&
      (!!restriction||!!improvementLabel);
    const label=combineWind?primaryLabel+" + "+windTitle:primaryLabel;
    if(!label)continue;
    const tone:FutureWxTone=overlay?"amber":high?"red":category==="LIFR"?"magenta":recovery?"green":sigWeather?"blue":category==="IFR"?"red":category==="MVFR"?"blue":windTitle||gustPresent?"amber":"neutral";
    if(gustEscalates)gustEscalations.add(p.id);
    // Adjacent FM segments remain independent. De-prioritize a repeat
    // only under capacity pressure, never suppress the active segment.
    if(!active&&!overlay&&!recoveryCategory&&!gustEscalates&&!boardMatch&&
       !categoryChange&&!ceilingDrop&&!visDrop&&sameCodes(codes,prior?.codes??[])&&
       !lowShear&&!llws(base?.raw??"")&&windHeadline(priorWind)===windTitle&&
       (wind?.gustKt??0)<=(priorWind?.gustKt??0)&&(wind?.speedKt??0)<=(priorWind?.speedKt??0))
      repeats.add(p.id);
    const detail:string[]=[];
    if(p.weather.probability!==null)detail.push("PROB"+p.weather.probability);
    if(p.weather.temporary)detail.push("TEMPO");
    const remainingCodes=boardMatch&&!boardTop!.shear?codes.filter(code=>!boardTop!.codes.includes(code)):[];
    if(remainingCodes.length)detail.push(futureWxLabel(remainingCodes));
    // Do not borrow the prevailing surface wind for a conditional forecast.
    const windLabel=wind?windText(wind):"";
    if(endsLabel&&!stormEndHeadline)detail.push(endsLabel);
    if(improvementLabel&&primaryLabel!==improvementLabel&&!stormEndHeadline)detail.push(improvementLabel);
    else if(!improvementLabel&&rank[category]>=1&&primaryLabel!==restriction&&!(stormEndHeadline&&restriction))detail.push(category);
    detail.push(...metrics.map(metric=>metric.text));
    const showWindow=overlay||active||lowShear||codes.some(severe)||combineWind&&!!restriction||
      (!!windTitle&&!!llws(base?.raw??"")&&label===windTitle);
    rows.push({id:p.id,start,until:end,stamp:futureWxTime(start,now,showWindow?end:undefined,timeZone),probability:p.weather.probability??undefined,
      label:(p.weather.probability!==null?"PSBL ":"")+label,detail:detail.join(" · "),tone,codes,
      theme:codes.length?w.condition:w.skyCondition==="cloud-layer"?"partly-cloudy":w.skyCondition==="clear"?"clear":"overcast",windIcon:label==="GUSTY WINDS"||!!windTitle&&(label===windTitle||combineWind),
      conditional:overlay,temporary:p.weather.temporary,boardTop:boardMatch,metrics,recoveryCategory,windLabel,shearLabel:shear?shearText(shear):undefined,windSignificant:!!windTitle});
  }
  // A nested TEMPO retains its time and any metrics that differ from the base.
  for(const [childId,baseId] of tempoParents) {
    const child=rows.find(r=>r.id===childId), base=rows.find(r=>r.id===baseId);
    if(!child||!base||children(base).length)continue;
    const metrics=child.metrics?.filter(m=>!base.metrics?.some(b=>b.kind===m.kind&&b.text===m.text));
    (base.tempo??=[]).push({...child,metrics});
    base.boardTop ||= child.boardTop;
    rows.splice(rows.indexOf(child),1);
  }
  // Keep a later-starting chance of thunderstorms within its prevailing
  // vicinity-thunderstorm window or a wind-shear window. Same-start rain/mist
  // can share a strengthening-wind tile. Never fold across an FM boundary.
  for(const child of [...rows]) {
    if(child.probability===undefined||child.shearLabel)continue;
    const thunderChance=child.codes.some(code=>/^[+-]?TS/.test(code));
    const parent=rows.find(row=>!row.conditional&&row.until>=child.until&&(
      thunderChance&&(row.start<child.start||!!row.shearLabel&&row.start===child.start)&&(row.codes.includes("VCTS")||row.shearLabel)||
      simpleRainChance(child)&&row.start===child.start&&gustEscalations.has(row.id)
    ));
    if(!parent||children(parent).length)continue;
    addChance(parent,child);
    rows.splice(rows.indexOf(child),1);
  }
  // A return after a future dip must never displace the dip itself while
  // prevailing VFR is already forecast. An unobserved forecast still gets
  // its existing recovery status on the header.
  const protectRecovery=currentBelowVfr&&activeForecastCategory!=="VFR";
  const chosen=selectForecastTiles(rows,now,protectRecovery,gustEscalations,repeats);
  const nextVfr=chosen.find(r=>r.recoveryCategory==="VFR");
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
  const laterVfr=currentBelowVfr&&!nextVfr?prevailing.find((p,i)=>{
    const start=Date.parse(p.fromIso), end=Date.parse(p.toIso);
    const prior=prevailing[i-1];
    return start>now&&start<validEnd&&end>start&&quality(p.weather,p.raw)==="VFR"&&
      (!prior||(Date.parse(prior.toIso)===start&&rank[quality(prior.weather,prior.raw)]>=1));
  }):undefined;
  const laterVfrStatus=laterVfr?"VFR FORECAST "+futureWxTime(Date.parse(laterVfr.fromIso),now,undefined,timeZone):null;
  const noVfrEta=showTempoForecast?null:missed?"NO NEW VFR ETA":"NO VFR ETA";
  const recoveryStatus=currentBelowVfr?[missed,nextVfr?null:laterVfrStatus??noVfrEta].filter(Boolean).join(" · "):"";
  const recovery=recoveryStatus?{recoveryStatus}:{};
  const missedVfrPeriod=currentBelowVfr&&activeForecastCategory==="VFR"?activePeriod:undefined;
  if(chosen.length)return {rows:chosen,empty:null,...recovery};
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
        windHeadline(windAt(Math.max(from,startTime)))||windAt(Math.max(from,startTime))?.gustKt!=null)return false;
      covered=Math.max(covered,to);
      return true;
    })&&covered>=endTime&&
      timeline.overlays.filter(p=>Date.parse(p.toIso)>startTime&&Date.parse(p.fromIso)<endTime).every(p=>
        !p.weather.codes.length&&!llws(p.raw)&&!windHeadline(parseForecastWindToken(p.raw))&&parseForecastWindToken(p.raw)?.gustKt==null&&
        (p.weather.visibilitySm===null||(visForCategory(p.raw,p.weather.visibilitySm)??0)>5)&&
        (!p.weather.ceilingCoverage||(p.weather.ceilingFt??0)>3000));
  };
  // A missed VFR forecast can fill an empty panel only if VFR is already in
  // effect in the TAF and the whole remainder is quiet through expiry.
  const quietEnd=isQuietThrough(validEnd)?validEnd:horizon<validEnd&&isQuietThrough(horizon)?horizon:null;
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
  // A partial or non-quiet forecast can still supply verified information.
  // Limit this summary to the contiguous known group. Never fill a gap or
  // infer clear skies from an omitted ceiling, wind or visibility.
  const period=activePeriod??prevailing.find(p=>isTafPeriodActive(p,quietStart));
  if(period&&now>=validStart){
    const w=period.weather, category=quality(w,period.raw);
    const wind=windAt(quietStart), start=Math.max(validStart,Date.parse(period.fromIso));
    const until=Math.min(validEnd,Date.parse(period.toIso));
    const metrics=futureWxMetrics(period.raw,w.visibilitySm,w.ceilingFt,w.ceilingUnlimited)
      .filter(m=>m.category!=="UNAVAILABLE");
    const label=w.codes.length?futureWxLabel(w.codes):category!=="UNAVAILABLE"?
      category+(currentVfr&&category==="VFR"?" CONTINUES":" FORECAST"):
      wind?"WIND":metrics.map(m=>m.kind==="CIG"?"CEILING":"VISIBILITY").join(" & ");
    if(label&&until>quietStart)return {rows:[{id:period.id,start,until,stamp:futureWxTime(start,now,until,timeZone),
      label,detail:metrics.map(m=>m.text).join(" · "),metrics,windLabel:wind?windText(wind):"",
      codes:w.codes,theme:w.condition,tone:category==="VFR"?"green":"neutral",windIcon:label==="WIND"}],empty:null,...recovery};
  }
  return {rows:[],empty:now<validStart?"FORECAST NOT YET VALID":"FORECAST UNAVAILABLE",...recovery};
}
