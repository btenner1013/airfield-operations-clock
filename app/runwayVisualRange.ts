import { readWindShearAtis, type WindShearAtisInput } from "./windShear.ts";

type Source = "METAR" | "SPECI" | "ATIS";
type Reading = {runway:string;range:string};
export type RvrObservation = {source:Source;time:number;rows:Reading[];missing:boolean};
export type RvrInput = WindShearAtisInput & {metar?:string;metarObservedZ?:string;metarFetchStatus?:string};

export function parseRunwayVisualRange(report:string):Reading[] {
  const raw=report.toUpperCase();
  if(/\bRVRNO\b/.test(raw))return [];
  const body=raw.split(/\b(?:RMK|REMARKS|NOTICE TO AIRMEN|NOTAMS?)\b/)[0];
  const pattern=/(?:^|\s)R(0[1-9]|[12][0-9]|3[0-6])([LCR]?)\/([MP]?)(\d{4})(?:V([MP]?)(\d{4}))?FT(?:\/[UDN])?(?=\s|[.,;=]|$)/g;
  const format=(bound:string,value:string)=>(bound==="M"?"<":bound==="P"?">":"")+Number(value).toLocaleString("en-US");
  const rows=new Map<string,string>(), ambiguous=new Set<string>();
  for(const [,number,side,minBound,min,maxBound,max] of body.matchAll(pattern)){
    if(max!==undefined&&Number(min)>Number(max))continue;
    const runway=number+side;
    const range=format(minBound,min)+(max!==undefined?"–"+format(maxBound,max):"")+" FT";
    if(rows.has(runway)&&rows.get(runway)!==range)ambiguous.add(runway);
    rows.set(runway,range);
  }
  return [...rows].flatMap(([runway,range])=>ambiguous.has(runway)?[]:[{runway,range}]);
}

export function readRvrObservations(input:RvrInput):RvrObservation[] {
  const output:RvrObservation[]=[];
  const add=(source:Source,raw:string,time:number)=>output.push({source,time,rows:parseRunwayVisualRange(raw),missing:/\bRVRNO\b/i.test(raw)});
  const time=(value:string|undefined)=>{
    if(!value||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?Z$/.test(value))return NaN;
    const n=Date.parse(value);
    return Number.isFinite(n)&&new Date(n).toISOString().slice(0,16)===value.slice(0,16)?n:NaN;
  };
  if(input.metar?.trim()&&String(input.metarFetchStatus).toUpperCase()==="OK"){
    const head=/^(?:(METAR|SPECI)\s+)?KMEM\s+(\d{6})Z\b/i.exec(input.metar.trim()), at=time(input.metarObservedZ);
    if(head&&Number.isFinite(at)){
      const iso=new Date(at).toISOString();
      if(head[2]===iso.slice(8,10)+iso.slice(11,16).replace(":",""))add(head[1]?.toUpperCase()==="SPECI"?"SPECI":"METAR",input.metar,at);
    }
  }
  if(input.atisText?.trim()&&String(input.atisFetchStatus).toUpperCase()==="OK"){
    const atis=readWindShearAtis(input), at=time(input.atisObservedZ);
    if(atis?.current&&atis.ms===at)add("ATIS",input.atisText,at);
  }
  return output;
}

export function currentRvr(reports:RvrObservation[]|undefined,now:number) {
  const current=Array.isArray(reports)&&Number.isFinite(now)?reports.filter(r=>r&&Array.isArray(r.rows)&&Number.isFinite(r.time)&&
    now>=r.time-5*60000&&now-r.time<(r.source==="ATIS"?60:75)*60000):[];
  current.sort((a,b)=>b.time-a.time||Number(a.source==="ATIS")-Number(b.source==="ATIS"));
  const first=current[0];
  if(!first||first.missing)return [];
  const picked=first.rows.length?first:current.find(r=>r!==first&&!r.missing&&r.rows.length&&
    (r.time===first.time||first.source==="ATIS"&&r.source!=="ATIS"));
  return picked?.rows.map(r=>({...r,source:picked.source,time:picked.time}))??[];
}

/** Shorthand for a range from a reported value into the upper reporting bound. */
export function compactRvrRange(range:string):string {
  const repeatedUpperBound=/^([\d,]+)–>\1 FT$/.exec(range);
  return repeatedUpperBound?repeatedUpperBound[1]+"+ FT":range;
}
