// Current-METAR lightning awareness and the single cancellable visual scheduler.
// TAF/model products deliberately never enter this module.
import { isOperationalAtisAge } from "./atisAge.ts";

export type LightningLevel = "none"|"distant"|"vicinity"|"station"|"severe";
export type LightningSource = "none"|"metar-body"|"metar-remarks"|"ops-feed"|"debug";
export type LightningFrequency = "occasional"|"frequent"|"continuous"|null;
export type LightningDirection = "N"|"NE"|"E"|"SE"|"S"|"SW"|"W"|"NW";
export type LightningTone = "green"|"blue"|"yellow"|"red";
export type LightningReport = {
  level:LightningLevel;
  source:LightningSource;
  code:string|null;
  frequency:LightningFrequency;
  types:string[];
  directions:LightningDirection[];
  awareness:string|null;
  tone:LightningTone;
  flash:boolean;
  pulse:boolean;
  isStale?:boolean;
  isUnavailable?:boolean;
  sourceTime?:string|null;
  atisSource?:boolean;
};

export const NO_LIGHTNING:LightningReport={level:"none",source:"none",code:null,frequency:null,types:[],directions:[],awareness:null,tone:"green",flash:false,pulse:false};

const DIRECTIONS=new Set<LightningDirection>(["N","NE","E","SE","S","SW","W","NW"]);
const FREQUENCY:Record<string,LightningFrequency>={OCNL:"occasional",FRQ:"frequent",CONS:"continuous"};
const FREQUENCY_CODE:Record<Exclude<LightningFrequency,null>,string>={occasional:"OCNL",frequent:"FRQ",continuous:"CONS"};

// Keep the clock label compact, but name distant lightning explicitly.
export function compactLightningDisplay(value:string|null|undefined):string {
  let text=String(value||"").trim();
  text=text.replace(/TS\s+OVER\s+FIELD/ig,"TS OVR FIELD");
  text=text.replace(/THUNDERSTORM\s+OVER\s+FIELD/ig,"TS OVR FIELD");
  text=text.replace(/TSRA\s+ACTIVE\s+NOW/ig,"TSRA ACTIVE");
  text=text.replace(/\bVCTS\s+\d+(?:-\d+)?\s*NM\b/ig,"VCTS");
  text=text.replace(/\bDSNT\s+([A-Z]{1,3}(?:\s*(?:-|\/|AND)\s*[A-Z]{1,3})*)\s+\d+(?:-\d+)?\s*NM(?:\s*CB)?\b/ig,(_,direction:string)=>{
    const compactDirection=String(direction)
      .replace(/\bAND\b/ig,"/")
      .replace(/\s*\/\s*/g,"/")
      .replace(/\s*-\s*/g,"-")
      .replace(/\s+/g," ")
      .trim();
    return `DSNT ${compactDirection}`;
  });
  text=text.replace(/\s+\d+(?:-\d+)?\s*NM(?:\s*CB)?\b/ig,"");
  text=text.replace(/\bDSNT\s+(?:LIGHTNING|LTNG|LTG)\b/ig,"DSNT");
  text=text.replace(/\s+/g," ").trim().toUpperCase();
  const distant=text.match(/\bDSNT(?:\s+([NSEW]{1,2}(?:\s*(?:-|\/|–|AND)\s*[NSEW]{1,2})*))?\b/i);
  if(distant) {
    const direction=String(distant[1]||"")
      .replace(/\bAND\b/ig,"/")
      .replace(/\s*\/\s*/g,"/")
      .replace(/\s*–\s*/g,"/")
      .replace(/\s*-\s*/g,"-")
      .trim();
    return `LTNG DSNT${direction?` ${direction}`:""}`;
  }
  if(/\bVCTS\b/i.test(text)) return "⚡ VCTS";
  return text;
}

function cleanTokens(text:string):string[]{return text.toUpperCase().replace(/=/g," ").split(/\s+/).map(v=>v.replace(/^[,.;]+|[,.;]+$/g,"")).filter(Boolean);}
function bodyReport(code:string,level:"vicinity"|"station"|"severe"):LightningReport {
  const field=level==="station"||level==="severe";
  return {level,source:"metar-body",code,frequency:null,types:[],directions:[],awareness:level==="vicinity"?"⚡ VCTS 5-10 NM":`⛈️ TS OVER FIELD`,tone:field?"red":"yellow",flash:field,pulse:!field};
}
function directionText(values:LightningDirection[]):string{return values.length<2?(values[0]||""):values.join("–");}

export function parseCurrentLightning(rawMetar:string):LightningReport {
  if (/^\s*TAF\b/i.test(rawMetar || "")) return {...NO_LIGHTNING};
  const upper=(rawMetar||"").toUpperCase();
  const split=upper.split(/\sRMK\s/,2), body=split[0]||"", remarks=split[1]||"", bodyTokens=cleanTokens(body);
  const bodyThunder=bodyTokens.filter(token=>/^[+-]?TS(?:RA|SN|PL|GR|GS|UP){0,3}$/.test(token));
  const severe=bodyThunder.find(token=>token.startsWith("+"));
  if(severe) return bodyReport(severe,"severe");
  if(bodyThunder.length) return bodyReport(bodyThunder[0],"station");
  const vicinity=bodyTokens.find(token=>/^VCTS(?:RA|SN|PL|GR|GS|UP){0,3}$/.test(token));
  if(vicinity) return bodyReport(vicinity,"vicinity");

  const remarkTokens=cleanTokens(remarks), lightningIndex=remarkTokens.findIndex(token=>/^LTG(?:IC|CC|CG|CA)*$/.test(token));
  if(lightningIndex<0) return {...NO_LIGHTNING};
  const lightningTokens=remarkTokens.filter(token=>/^LTG(?:IC|CC|CG|CA)*$/.test(token));
  const types=[...new Set(lightningTokens.flatMap(token=>token.slice(3).match(/IC|CC|CG|CA/g)||[]))];
  const nearby=remarkTokens.slice(Math.max(0,lightningIndex-3),lightningIndex+7), frequencyKey=nearby.find(token=>token in FREQUENCY), frequency=frequencyKey?FREQUENCY[frequencyKey]:null;
  const directions:LightningDirection[]=[];
  for(const token of remarkTokens.slice(lightningIndex+1,lightningIndex+9)) {
    if(DIRECTIONS.has(token as LightningDirection)){if(!directions.includes(token as LightningDirection)) directions.push(token as LightningDirection);continue;}
    if(["AND","DSNT","VC","OHD","OCNL","FRQ","CONS"].includes(token)||/^LTG/.test(token)) continue;
    break;
  }
  const location=nearby.includes("DSNT")?"DSNT":nearby.includes("VC")?"VC":nearby.includes("OHD")?"OHD":null;
  const level:LightningLevel=location==="DSNT"?"distant":location==="VC"?"vicinity":"station";
  const typeText=types.length?`LTG${types.join("")}`:"LTG", prefix=frequency?`${FREQUENCY_CODE[frequency]} `:"", dir=directionText(directions);
  return {level,source:"metar-remarks",code:typeText,frequency,types,directions,awareness:`${prefix}${typeText}${location?` ${location}`:""}${dir?` ${dir}`:""}`,tone:"yellow",flash:false,pulse:true};
}

const DEBUG_METARS:Record<string,string>={
  "none":"METAR KMEM 201853Z 18008KT 10SM SCT040 30/20 A2992",
  "distant-ocnl-ic":"METAR KMEM 201853Z 18008KT 10SM SCT040 30/20 A2992 RMK OCNL LTGIC DSNT NE AND NW",
  "distant-frq-cg":"METAR KMEM 201853Z 18008KT 10SM SCT040 30/20 A2992 RMK FRQ LTGCG DSNT W",
  "vcts":"METAR KMEM 201853Z 18008KT 10SM VCTS SCT040CB 30/20 A2992",
  "ts":"METAR KMEM 201853Z 18008KT 5SM TS BKN030CB 30/20 A2992",
  "tsra":"METAR KMEM 201853Z 18008KT 3SM TSRA BKN030CB 30/20 A2992",
  "severe":"METAR KMEM 201853Z 22022G38KT 1SM +TSRA BKN015CB 30/20 A2992",
  "tsgr":"METAR KMEM 201853Z 22018G30KT 2SM TSGR BKN020CB 28/20 A2992",
  "reduced":"METAR KMEM 201853Z 18008KT 3SM TSRA BKN030CB 30/20 A2992",
  "flash-test":"METAR KMEM 201853Z 18008KT 5SM TS BKN030CB 30/20 A2992",
};

export function debugLightningReport(key:string|null):LightningReport|null {
  if(!key||!(key in DEBUG_METARS)) return null;
  return {...parseCurrentLightning(DEBUG_METARS[key]),source:"debug"};
}

export function lightningPlacement(report:LightningReport):{x:number;y:number} {
  if (report.level === "distant") return { x: 68, y: 66 };
  if (report.level === "vicinity") return { x: 45, y: 40 };
  return { x: 62, y: 32 };
}

export type LightningVisualState={active:boolean;pulse:0|1|2;bolt:boolean;cluster:number};
type TimerHandle=ReturnType<typeof setTimeout>;
type VisibilityTarget={visibilityState:string;addEventListener:(name:string,handler:()=>void)=>void;removeEventListener:(name:string,handler:()=>void)=>void};
export type LightningSchedulerOptions={
  reduced?:boolean;flashTest?:boolean;random?:()=>number;
  setTimer?:(callback:()=>void,delayMs:number)=>TimerHandle;clearTimer?:(handle:TimerHandle)=>void;
  visibilityTarget?:VisibilityTarget;onState:(state:LightningVisualState)=>void;
};
export type LightningScheduler={start:()=>void;stop:()=>void;pendingCount:()=>number;isStopped:()=>boolean};

export function lightningQuietRange(level:LightningLevel, frequency:LightningFrequency=null):[number,number] {
  let range:[number,number] = level==="distant"?[20000,45000]:level==="vicinity"?[10000,25000]:level==="station"?[3000,7000]:level==="severe"?[2000,4500]:[0,0];
  // Distant activity stays occasional visually, even when the report says FRQ/CONS.
  if(level==="distant") return range;
  // Shorten time between clusters, not the spacing between flashes within a cluster.
  const quietFloor=level==="station"||level==="severe"?1200:0;
  if(frequency==="frequent"||frequency==="continuous") {
    const factor=frequency==="frequent"?0.45:0.22;
    return range.map(ms=>Math.max(quietFloor,Math.round(ms*factor))) as [number,number];
  }
  return range;
}

/** Current observed thunderstorms animate near the field; explicit distant lightning
 * receives only a restrained cloud flicker. TAF/model products never qualify. */
export function lightningAnimationEligible(report:LightningReport):boolean {
  if(report.isStale||report.isUnavailable) return false;
  if(report.level==="distant") {
    return ((report.source==="metar-remarks"||report.source==="debug")&&/^LTG/.test(report.code||"")) || report.source==="ops-feed";
  }
  if(report.source!=="metar-body"&&report.source!=="debug"&&report.source!=="ops-feed") return false;
  if(report.level==="none") return false;
  return /^(?:VCTS|[+-]?TS)/.test(report.code||"");
}

/** Visual freshness only: cached storm reports must not flash indefinitely after an outage. */
export function lightningForAnimation(report:LightningReport, fallbackObservation:string|null, nowMs:number):LightningReport {
  if(report.source==="debug"||report.level==="none") return report;
  const source=report.sourceTime?Date.parse(report.sourceTime):NaN;
  const observed=Number.isFinite(source)?source:!report.atisSource&&fallbackObservation?Date.parse(fallbackObservation):NaN;
  const stale=report.atisSource?!isOperationalAtisAge((nowMs-observed)/60000):
    !Number.isFinite(observed)||!Number.isFinite(nowMs)||nowMs-observed>75*60000||observed-nowMs>5*60000;
  return stale?{...report,isStale:true}:report;
}

export function createLightningScheduler(report:LightningReport,options:LightningSchedulerOptions):LightningScheduler {
  const random=options.random||Math.random,setTimer=options.setTimer||setTimeout,clearTimer=options.clearTimer||clearTimeout,target=options.visibilityTarget;
  const animationEligible=lightningAnimationEligible(report);
  const pending=new Set<TimerHandle>();let stopped=false,started=false,cluster=0;
  const visible=()=>!target||target.visibilityState==="visible";
  const emit=(active:boolean,pulse:0|1|2=0,bolt=false)=>options.onState({active,pulse,bolt,cluster});
  const later=(callback:()=>void,delay:number)=>{let handle:TimerHandle;handle=setTimer(()=>{pending.delete(handle);callback();},delay);pending.add(handle);return handle;};
  const clearAll=()=>{for(const handle of pending)clearTimer(handle);pending.clear();};
  const scheduleQuiet=()=>{if(stopped||!animationEligible||options.reduced||!visible())return;const [min,max]=lightningQuietRange(report.level,report.frequency);later(runCluster,min+Math.round(random()*(max-min)));};
  const runCluster=()=>{
    if(stopped||!visible()){emit(false);return;} cluster++;
    const doublePulse=options.flashTest||random()<(report.level==="distant"?.25:report.level==="vicinity"?.52:report.level==="station"?.68:.85);
    const boltEligible=report.level==="station"||report.level==="severe";
    const bolt=boltEligible&&(options.flashTest||random()<(report.level==="severe"?.98:.9));
    const firstDuration=options.flashTest?115:(bolt?135:90)+Math.round(random()*65);
    const secondStart=options.flashTest?235:firstDuration+95+Math.round(random()*85);
    const secondDuration=options.flashTest?110:70+Math.round(random()*75);
    emit(true,1,bolt);later(()=>emit(true,0,false),firstDuration);
    if(doublePulse){later(()=>emit(true,2,bolt&&(report.level==="severe"||report.level==="station")),secondStart);later(()=>emit(true,0,false),secondStart+secondDuration);}
    later(()=>{emit(true,0,false);if(!options.flashTest)scheduleQuiet();},doublePulse?secondStart+secondDuration+110:firstDuration+110);
  };
  const onVisibility=()=>{clearAll();emit(false);if(visible()&&!stopped)scheduleQuiet();};
  return {
    start:()=>{if(started)return;started=true;stopped=false;emit(animationEligible&&!options.reduced);if(!animationEligible||options.reduced)return;target?.addEventListener("visibilitychange",onVisibility);if(visible()) options.flashTest?later(runCluster,650):scheduleQuiet();},
    stop:()=>{if(stopped)return;stopped=true;clearAll();target?.removeEventListener("visibilitychange",onVisibility);emit(false);},
    pendingCount:()=>pending.size,isStopped:()=>stopped,
  };
}
