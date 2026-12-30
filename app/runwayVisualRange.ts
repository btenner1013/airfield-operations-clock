import { readWindShearAtis, type WindShearAtisInput } from "./windShear.ts";
import { ATIS_OPERATIONAL_MINUTES } from "./atisAge.ts";

type Source = "METAR" | "SPECI" | "ATIS";
type Reading = {runway:string;range:string};
type ParsedReading = Reading & {low:number;bound:string};
export type RvrObservation = {source:Source;time:number;rows:ParsedReading[]};
export type RvrInput = WindShearAtisInput & {metar?:string;metarObservedZ?:string;metarFetchStatus?:string};

function readRvrGroups(report:string):ParsedReading[] {
  const raw=report.toUpperCase();
  if(/\bRVRNO\b/.test(raw))return [];
  const body=raw.split(/\b(?:RMK|REMARKS|NOTICE TO AIRMEN|NOTAMS?)\b/)[0];
  const pattern=/(?:^|\s)R(0[1-9]|[12][0-9]|3[0-6])([LCR]?)\/([MP]?)(\d{4})(?:V([MP]?)(\d{4}))?FT(?:\/[UDN])?(?=\s|[.,;=]|$)/g;
  const format=(bound:string,value:string)=>(bound==="M"?"<":bound==="P"?">":"")+Number(value).toLocaleString("en-US");
  const rows=new Map<string,ParsedReading>(), ambiguous=new Set<string>();
  for(const [,number,side,minBound,min,maxBound,max] of body.matchAll(pattern)){
    const runway=number+side;
    if(max!==undefined&&Number(min)>Number(max)){
      ambiguous.add(runway);
      continue;
    }
    const range=format(minBound,min)+(max!==undefined?"–"+format(maxBound,max):"")+" FT";
    if(rows.has(runway)&&rows.get(runway)?.range!==range)ambiguous.add(runway);
    rows.set(runway,{runway,range,low:Number(min),bound:minBound});
  }
  return [...rows.values()].filter(r=>!ambiguous.has(r.runway));
}

export function parseRunwayVisualRange(report:string):Reading[] {
  return readRvrGroups(report).map(({runway,range})=>({runway,range}));
}

export function readRvrObservations(input:RvrInput):RvrObservation[] {
  const output:RvrObservation[]=[];
  const add=(source:Source,raw:string,time:number)=>output.push({source,time,rows:readRvrGroups(raw)});
  const time=(value:string|undefined)=>{
    if(!value||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?Z$/.test(value))return NaN;
    const n=Date.parse(value);
    return Number.isFinite(n)&&new Date(n).toISOString().slice(0,16)===value.slice(0,16)?n:NaN;
  };
  if(input.metar?.trim()&&String(input.metarFetchStatus).toUpperCase()==="OK"){
    const head=/^(?:(METAR|SPECI)\s+)?(?:COR\s+)?KMEM\s+(?:COR\s+)?(\d{6})Z\b/i.exec(input.metar.trim()), at=time(input.metarObservedZ);
    if(head&&Number.isFinite(at)){
      const iso=new Date(at).toISOString();
      if(head[2]===iso.slice(8,10)+iso.slice(11,16).replace(":",""))add(head[1]?.toUpperCase()==="SPECI"?"SPECI":"METAR",input.metar,at);
    }
  }
  if(input.atisText?.trim()&&String(input.atisFetchStatus).toUpperCase()==="OK"){
    const atis=readWindShearAtis(input), at=time(input.atisObservedZ);
    const signoffs=input.atisText.matchAll(/\b(?:ADVS|ADVISE)(?:\s+(?:ON\s+)?INITIAL\s+CONTACT)?\s+(?:THAT\s+)?YOU\s+HAVE\s+INFO(?:RMATION)?\s+([A-Z])\b/gi);
    if(atis?.current&&atis.ms===at&&Array.from(signoffs).every(m=>m[1].toUpperCase()===atis.letter))add("ATIS",input.atisText,at);
  }
  return output;
}

export function currentRvr(reports:RvrObservation[]|undefined,now:number) {
  const current=Array.isArray(reports)&&Number.isFinite(now)?reports.filter(r=>r&&Array.isArray(r.rows)&&Number.isFinite(r.time)&&
    now>=r.time-5*60000&&now-r.time<(r.source==="ATIS"?ATIS_OPERATIONAL_MINUTES:75)*60000):[];
  // Same conservative, per-runway selection as the Ops Board. Keep the
  // complete range and timestamp from the winning report, not mixed endpoints.
  const boundRank:Record<string,number>={M:0,"":1,P:2};
  const candidates=current.flatMap(({source,time,rows})=>rows.map(row=>({...row,source,time})));
  candidates.sort((a,b)=>a.low-b.low||boundRank[a.bound]-boundRank[b.bound]||b.time-a.time||
    Number(a.source==="ATIS")-Number(b.source==="ATIS")||a.runway.localeCompare(b.runway));
  const perRunway=new Map<string,Reading & {source:Source;time:number}>();
  for(const {runway,range,source,time} of candidates)if(!perRunway.has(runway))perRunway.set(runway,{runway,range,source,time});
  return [...perRunway.values()];
}

/** Shorthand for a range from a reported value into the upper reporting bound. */
export function compactRvrRange(range:string):string {
  const repeatedUpperBound=/^([\d,]+)–>\1 FT$/.exec(range);
  return repeatedUpperBound?repeatedUpperBound[1]+"+ FT":range;
}
