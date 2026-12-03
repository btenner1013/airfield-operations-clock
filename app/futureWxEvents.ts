import type { Theme } from "./weatherTypes";
import { isTafPeriodActive, resolvePhenomenaLabels, withInheritedSky, type OperationalWeather, type TafTimeline } from "./aviationWeatherPriority.ts";
import { getFlightCategory } from "./currentSky.ts";
import { parseForecastWindToken, resolveForecastWind, type ParsedForecastWind } from "./forecastWind.ts";

export type FutureWxTone = "blue"|"amber"|"red"|"magenta"|"green"|"neutral";
export type FutureWxEvent = { id:string; start:number; stamp:string; label:string; detail:string; tone:FutureWxTone; codes:string[]; theme:Theme; windIcon:boolean; priority:number };
const hour=3600000;
const severe=(c:string)=>/^(?:[+-]|VC)?(?:TS|FC|SQ|FZ(?:RA|DZ|UP)|DS|SS|VA)|(?:GR|GS)/.test(c);
const lesser=(c:string)=>/^(?:BR|HZ|DU|SA|PY|PO|DRDU|DRSA)$/.test(c);
const quality=(w:OperationalWeather)=>getFlightCategory(w.visibilitySm,w.ceilingFt,w.skyCoverage).cat;
const rank={VFR:0,MVFR:1,IFR:2,LIFR:3,UNAVAILABLE:-1} as const;
const toDay=(d:Date)=>d.toISOString().slice(0,10);
const showDate=(d:Date)=>new Intl.DateTimeFormat("en-GB",{day:"2-digit",month:"short",timeZone:"UTC"}).format(d).toUpperCase();
export function futureWxTime(ms:number,now:number,end?:number) {
  const a=new Date(ms), b=end===undefined?null:new Date(end), n=new Date(now);
  const hm=(d:Date)=>d.toISOString().slice(11,16)+"z";
  if(b&&toDay(a)!==toDay(b))return showDate(a)+" "+hm(a)+"–"+showDate(b)+" "+hm(b);
  return (toDay(a)!==toDay(n)?showDate(a)+" ":"")+hm(a)+(b?"–"+hm(b):"");
}
const sameCodes=(a:string[],b:string[])=>[...a].sort().join(" ")===[...b].sort().join(" ");
const directionDelta=(a:number|null,b:number|null)=>a===null||b===null?0:Math.min(Math.abs(a-b),360-Math.abs(a-b));
function windChanged(a:ParsedForecastWind|null,b:ParsedForecastWind|null) {
  if(!b)return false;
  const g=b.gustKt??0, old=a?.gustKt??0;
  return (g>=20&&(old<20||Math.abs(g-old)>=8||old<40&&g>=40)) ||
    (b.speedKt>=20&&(!a||a.speedKt<20||Math.abs(b.speedKt-a.speedKt)>=10)) ||
    (!!a&&b.speedKt>=12&&(directionDelta(a.directionDegrees,b.directionDegrees)>=45||a.directionType!==b.directionType));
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
  const fraction=raw.match(/(?:^|\s)([PM]?)(?:(\d+)\s+)?(\d+)(?:\/(\d+))?SM(?=\s|[=.,;]|$)/);
  if(!fraction)return String(+num.toFixed(2));
  const [,ineq,whole,numer,denom]=fraction;
  const glyph=denom?({"1/4":"¼","1/2":"½","3/4":"¾"}[numer+"/"+denom]??numer+"/"+denom):numer;
  return (ineq==="M"?"<":ineq==="P"?">":"")+(whole?whole+" ":"")+glyph;
};
const llws=(raw:string)=>/(?:^|\s)WS\d{3}\/\d{5,6}KT(?=\s|[=.,;]|$)/.test(raw);
type Output={rows:FutureWxEvent[];empty:string|null};
type Observation = { codes:string[]; available:boolean; category?:ReturnType<typeof quality>; wind?:ParsedForecastWind|null };
export function buildFutureWxEvents(timeline:TafTimeline|null,now:number,observed:Observation={codes:[],available:false}):Output {
  if(!timeline||!Number.isFinite(now))return {rows:[],empty:"FORECAST UNAVAILABLE"};
  const validStart=Date.parse(timeline.validStartIso), validEnd=Date.parse(timeline.validEndIso);
  if(now>=validEnd||!Number.isFinite(validStart)||!Number.isFinite(validEnd))return {rows:[],empty:"FORECAST UNAVAILABLE"};
  const horizon=Math.min(validEnd,now+24*hour), rows:FutureWxEvent[]=[];
  const prevailing=timeline.prevailing.filter(p=>Date.parse(p.toIso)>validStart);
  const windAt=(t:number)=>resolveForecastWind(timeline.windPeriods,t);
  const candidates=[...prevailing,...timeline.overlays];
  for(const p of candidates) {
    const start=Math.max(Date.parse(p.fromIso),validStart), end=Date.parse(p.toIso);
    if(start>=horizon||end<=now||!Number.isFinite(start))continue;
    const overlay=p.weather.temporary||p.weather.probability!==null;
    const base=prevailing.find(x=>x!==p && isTafPeriodActive(x,overlay?Math.max(start,now):start-1));
    const prior=base?.weather, w=overlay?withInheritedSky(p.weather,prior):p.weather;
    const codes=overlay&&!p.weather.codes.length&&!/\bNSW\b/.test(p.raw)?prior?.codes??[]:p.weather.codes;
    // Use base values only where a conditional group omitted them. FM is a full replacement.
    const vis=overlay?w.visibilitySm??prior?.visibilitySm??null:w.visibilitySm;
    const category=quality({...w,visibilitySm:vis}), prevCat=prior?quality(prior):"UNAVAILABLE";
    const wind=overlay?parseForecastWindToken(p.raw):windAt(Math.max(start,now));
    const windChange=windChanged(windAt(overlay?Math.max(start,now):start-1),wind);
    const lowShear=llws(p.raw), prevShear=llws(base?.raw??"");
    const categoryChange=category!=="UNAVAILABLE"&&prevCat!=="UNAVAILABLE"&&category!==prevCat;
    const ceilingDrop=w.ceilingFt!==null && w.ceilingFt<=3000 && (prior?.ceilingFt==null||prior.ceilingFt-w.ceilingFt>=500);
    const visDrop=vis!==null && (prior?.visibilitySm??0)-vis>=3;
    const sigWeather=codes.some(c=>!lesser(c)) || (codes.length>0&&(rank[category]>=1 || visDrop));
    const weatherChange=sigWeather&&!sameCodes(codes,prior?.codes??[]);
    const observedOngoing=observed.available&&sameCodes(observed.codes,codes)&&prevailing
      .filter(x=>Date.parse(x.toIso)>now&&Date.parse(x.fromIso)<start).every(x=>sameCodes(x.weather.codes,codes));
    const active=start<=now;
    const activeWindChange=active&&!overlay&&!!observed.wind&&windChanged(observed.wind,wind);
    const displayWindChange=active&&!overlay?activeWindChange:windChange;
    let include=overlay
      ? weatherChange||windChange||lowShear&&!prevShear||categoryChange&&rank[category]>rank[prevCat]||ceilingDrop||visDrop
      : active
        ? sigWeather&&!observedOngoing || lowShear ||
          (observed.available&&observed.category&&observed.category!=="UNAVAILABLE"
            ? rank[category]>=1&&rank[category]>rank[observed.category] : rank[category]>=2) || activeWindChange
        : weatherChange&&!observedOngoing || windChange || lowShear&&!prevShear || categoryChange || ceilingDrop || visDrop;
    // A conditional group may omit sky/vis. Do not generate an event just because
    // the inherited restrictive ceiling happens to already be in effect.
    if(overlay&&include&&!p.weather.codes.length&&!windChange&&!lowShear&&!categoryChange&&!visDrop&&!p.weather.ceilingCoverage) include=false;
    // Open conditional windows stay forecasts. Stop repeating an already reported
    // condition unless this window also forecasts distinctly worse weather.
    if(overlay&&active&&observed.available&&sameCodes(observed.codes,codes)&&
      rank[category]<=rank[observed.category??category]&&!lowShear&&!windChanged(observed.wind??null,wind)) include=false;
    if(!include)continue;
    const recovery=!overlay&&category==="VFR"&&categoryChange&&!sigWeather&&!lowShear;
    const high=codes.some(severe)||(wind?.gustKt??0)>=40||lowShear;
    const tone:FutureWxTone=overlay?"amber":high?"red":category==="LIFR"?"magenta":recovery?"green":sigWeather?"blue":category==="IFR"?"red":category==="MVFR"||displayWindChange?"amber":"neutral";
    const label=codes.length?futureWxLabel(codes):recovery?"VFR RETURNS":lowShear?"LOW-LEVEL WIND SHEAR":category!=="UNAVAILABLE"&&(categoryChange||ceilingDrop||visDrop)?category:displayWindChange?"WIND CHANGE":"WEATHER CHANGE";
    const detail:string[]=[];
    if(p.weather.probability!==null)detail.push("PROB"+p.weather.probability);
    if(p.weather.temporary)detail.push("TEMPO");
    if(wind&&(displayWindChange||(wind.gustKt??0)>=20))detail.push(windText(wind));
    if(lowShear&&codes.length)detail.push("LOW-LEVEL WIND SHEAR");
    if(category!=="UNAVAILABLE"&&category!=="VFR"&&category!==label)detail.push(category);
    if(vis!==null&&(vis<=6||recovery||visDrop))detail.push("VIS "+reportVis(overlay&&p.weather.visibilitySm===null?base?.raw??"":p.raw,vis)+" SM");
    if(w.ceilingFt!==null&&(w.ceilingFt<=3000||recovery))detail.push("CIG "+w.ceilingFt.toLocaleString("en-US")+" FT");
    rows.push({id:p.id,start,stamp:futureWxTime(start,now,overlay||active?end:undefined),
      label:(p.weather.probability!==null?"PSBL ":"")+label,detail:detail.join(" · "),tone,codes,
      theme:codes.length?w.condition: w.skyCondition==="clear"?"clear":"overcast",windIcon:!codes.length&&displayWindChange&&!lowShear&&!ceilingDrop&&!categoryChange,
      priority:high?100:category==="LIFR"?90:category==="IFR"?80:overlay?60:50});
  }
  // Keep warnings from being buried by filler, but render selected blocks chronologically.
  const chosen=rows.sort((a,b)=>b.priority-a.priority||a.start-b.start).slice(0,3).sort((a,b)=>a.start-b.start||Number(a.label.startsWith("PSBL"))-Number(b.label.startsWith("PSBL")));
  if(chosen.length)return {rows:chosen,empty:null};
  const remaining=prevailing.filter(p=>Date.parse(p.toIso)>now&&Date.parse(p.fromIso)<horizon);
  if(now>=validStart&&remaining.length&&remaining.every(p=>quality(p.weather)==="VFR")&&
    timeline.overlays.filter(p=>Date.parse(p.toIso)>now&&Date.parse(p.fromIso)<horizon).every(p=>!p.weather.codes.length&&!llws(p.raw)&&
      (p.weather.visibilitySm===null||p.weather.visibilitySm>5)&&
      (!p.weather.ceilingCoverage||p.weather.ceilingFt!==null&&p.weather.ceilingFt>3000))) {
    const clear=remaining.every(p=>p.weather.skyCondition==="clear"&&!p.weather.codes.length);
    return {rows:[{id:"quiet",start:now,stamp:"VFR THROUGH "+futureWxTime(horizon,now),label:clear?"CLEAR":"NO SIGNIFICANT CHANGES",
      detail:"",tone:"green",codes:[],theme:clear?"clear":"overcast",windIcon:false,priority:0}],empty:null};
  }
  return {rows:[],empty:now<validStart?"FORECAST NOT YET VALID":"NO SIGNIFICANT CHANGE IN WINDOW"};
}
