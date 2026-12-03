import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync,readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { compactLightningDisplay,createLightningScheduler,lightningAnimationEligible,lightningForAnimation,lightningQuietRange,parseCurrentLightning } from "../app/lightning.ts";
import { resolveLightningDisplay } from "../app/alertPresentation.ts";

const metar=body=>parseCurrentLightning(`METAR KMEM 201853Z 18008KT 10SM ${body} 30/20 A2992`);

test("METAR body thunderstorm levels follow operational precedence",()=>{
  assert.equal(metar("VCTS SCT040CB").level,"vicinity");
  assert.equal(metar("TS BKN030CB").level,"station");
  assert.equal(metar("TSRA BKN030CB").level,"station");
  assert.equal(metar("-TSRA BKN030CB").level,"station");
  assert.equal(metar("+TSRA BKN015CB").level,"severe");
  assert.equal(metar("TSSN BKN020CB").level,"station");
  assert.equal(metar("TSGR BKN020CB").level,"station");
  assert.equal(metar("+TSGS BKN015CB").level,"severe");
});

test("rain, showers, hail, pellets and convective clouds do not invent lightning",()=>{
  for(const body of ["RA BKN030","SHRA BKN030","VCSH SCT040","GR BKN030","GS BKN030","PL BKN030","SCT040CB","BKN030TCU"]) assert.equal(metar(body).level,"none",body);
});

test("explicit lightning remarks parse frequency, type, distance and direction",()=>{
  const occasional=metar("SCT040 RMK OCNL LTGIC DSNT NE AND NW");
  assert.equal(occasional.level,"distant");assert.equal(occasional.source,"metar-remarks");assert.equal(occasional.code,"LTGIC");assert.equal(occasional.frequency,"occasional");assert.deepEqual(occasional.types,["IC"]);assert.deepEqual(occasional.directions,["NE","NW"]);assert.equal(occasional.awareness,"OCNL LTGIC DSNT NE–NW");assert.equal(occasional.tone,"yellow");assert.equal(occasional.flash,false);assert.equal(occasional.pulse,true);
  const frequent=metar("SCT040 RMK FRQ LTGCG DSNT W");
  assert.equal(frequent.level,"distant");assert.equal(frequent.frequency,"frequent");assert.deepEqual(frequent.types,["CG"]);assert.deepEqual(frequent.directions,["W"]);assert.equal(frequent.awareness,"FRQ LTGCG DSNT W");
  assert.equal(metar("SCT040 RMK CB DSNT NE").level,"none");
});

test("body evidence outranks remarks and remarks never weaken it",()=>{
  const report=metar("+TSRA BKN015CB RMK OCNL LTGIC DSNT NE");
  assert.equal(report.level,"severe");assert.equal(report.source,"metar-body");assert.equal(report.code,"+TSRA");
});

test("lightning text presentation matches Ops Board tone and motion rules",()=>{
  const field=metar("TSRA BKN030CB"),vicinity=metar("VCTS SCT040CB"),distant=metar("SCT040 RMK FRQ LTGCG DSNT W");
  assert.deepEqual({tone:field.tone,flash:field.flash,pulse:field.pulse},{tone:"red",flash:true,pulse:false});
  assert.deepEqual({tone:vicinity.tone,flash:vicinity.flash,pulse:vicinity.pulse},{tone:"yellow",flash:false,pulse:true});
  assert.deepEqual({tone:distant.tone,flash:distant.flash,pulse:distant.pulse},{tone:"yellow",flash:false,pulse:true});
});

test("clock labels distant lightning explicitly without changing nearby wording",()=>{
  assert.equal(compactLightningDisplay("⚡ DSNT S 10-30 NM"),"LTNG DSNT S");
  assert.equal(compactLightningDisplay("⚡ DSNT NE AND NW 10-30 NM"),"LTNG DSNT NE/NW");
  assert.equal(compactLightningDisplay("OCNL LTGIC DSNT NE–NW"),"LTNG DSNT NE/NW");
  assert.equal(compactLightningDisplay("LTG DSNT S"),"LTNG DSNT S");
  assert.equal(compactLightningDisplay("⚡ DSNT E/S/NW"),"LTNG DSNT E/S/NW");
  assert.equal(compactLightningDisplay("LTG DSNT"),"LTNG DSNT");
  assert.equal(compactLightningDisplay("DSNT LTNG E / W"),"LTNG DSNT E/W");
  assert.equal(compactLightningDisplay("⚡ DSNT NW-NE"),"LTNG DSNT NW-NE");
  assert.equal(compactLightningDisplay("LTNG DSNT E/S"),"LTNG DSNT E/S");
  assert.equal(compactLightningDisplay("⚡ VCTS 5-10 NM"),"⚡ VCTS");
  assert.equal(compactLightningDisplay("⛈️ TS OVER FIELD"),"⛈️ TS OVR FIELD");
  assert.equal(compactLightningDisplay("⛈️ TSRA ACTIVE NOW"),"⛈️ TSRA ACTIVE");
});

test("observed thunderstorms and explicit distant lightning own their separate animation levels",()=>{
  assert.equal(lightningAnimationEligible(metar("TS BKN030CB")),true);
  assert.equal(lightningAnimationEligible(metar("TSRA BKN030CB")),true);
  assert.equal(lightningAnimationEligible(metar("+TSRA BKN015CB")),true);
  assert.equal(lightningAnimationEligible(metar("VCTS SCT040CB")),true);
  assert.equal(lightningAnimationEligible(metar("SCT040 RMK FRQ LTGCG DSNT W")),true);
  assert.equal(lightningAnimationEligible(metar("SCT040 RMK LTGCG OHD")),false);
  assert.equal(lightningAnimationEligible({...metar("TSRA BKN030CB"),source:"none"}),false);
});

test("the live ops feed animates an observed field thunderstorm the same as a direct METAR",()=>{
  // The board's normal path relays METAR/ATIS lightning through the ops feed, so a
  // TS over the field must animate rather than only render the awareness row.
  const feed=(over,level="station")=>({...metar(over),source:"ops-feed",level});
  assert.equal(lightningAnimationEligible(feed("TS BKN030CB")),true);
  assert.equal(lightningAnimationEligible(feed("TSRA BKN030CB")),true);
  assert.equal(lightningAnimationEligible(feed("VCTS SCT040CB","vicinity")),true);
  // Distant feed reports receive restrained cloud flicker; overhead remarks alone do not imply TS.
  assert.equal(lightningAnimationEligible(feed("SCT040 RMK FRQ LTGCG DSNT W","distant")),true);
  assert.equal(lightningAnimationEligible(feed("SCT040 RMK LTGCG OHD")),false);
  assert.equal(lightningAnimationEligible({...feed("TS BKN030CB"),level:"none"}),false);
});

test("quiet ranges remain irregular, level-specific, and operationally restrained",()=>{
  assert.deepEqual(lightningQuietRange("distant"),[20000,45000]);assert.deepEqual(lightningQuietRange("vicinity"),[10000,25000]);assert.deepEqual(lightningQuietRange("station"),[3000,7000]);assert.deepEqual(lightningQuietRange("severe"),[2000,4500]);
});

class FakeTimers {
  now=0;next=1;tasks=new Map();
  set=(fn,delay)=>{const id=this.next++;this.tasks.set(id,{at:this.now+delay,fn});return id;};
  clear=id=>this.tasks.delete(id);
  advance(ms){const target=this.now+ms;while(true){const ready=[...this.tasks.entries()].filter(([,v])=>v.at<=target).sort((a,b)=>a[1].at-b[1].at)[0];if(!ready)break;this.now=ready[1].at;this.tasks.delete(ready[0]);ready[1].fn();}this.now=target;}
}
class FakeVisibility {
  visibilityState="visible";listeners=new Set();
  addEventListener=(name,fn)=>{if(name==="visibilitychange")this.listeners.add(fn);};
  removeEventListener=(name,fn)=>{if(name==="visibilitychange")this.listeners.delete(fn);};
  fire(){for(const fn of this.listeners)fn();}
}
const station=metar("TS BKN030CB");

test("distant lightning flickers softly at restrained intervals, never draws bolts, and cancels cleanly",()=>{
  const timers=new FakeTimers(),visibility=new FakeVisibility(),states=[];
  const distant=metar("SCT040 RMK FRQ LTGCG DSNT W");
  const scheduler=createLightningScheduler(distant,{random:()=>0,setTimer:timers.set,clearTimer:timers.clear,visibilityTarget:visibility,onState:s=>states.push({...s,at:timers.now})});
  scheduler.start();timers.advance(19999);assert.ok(states.every(s=>s.pulse===0));
  timers.advance(1);assert.equal(states.at(-1).pulse,1);
  timers.advance(500);assert.deepEqual(states.filter(s=>s.pulse>0).map(s=>s.pulse),[1,2]);
  assert.ok(states.every(s=>!s.bolt));assert.equal(scheduler.pendingCount(),1);
  visibility.visibilityState="hidden";visibility.fire();assert.equal(scheduler.pendingCount(),0);
  scheduler.stop();assert.equal(visibility.listeners.size,0);
  for(const frequency of [null,"occasional","frequent","continuous"]) assert.deepEqual(lightningQuietRange("distant",frequency),[20000,45000]);
});

test("stale, unavailable, model-like or reduced-motion distant lightning never animates",()=>{
  const distant=metar("SCT040 RMK LTG DSNT NE");
  for(const report of [{...distant,isStale:true},{...distant,isUnavailable:true},{...distant,source:"none"}]) assert.equal(lightningAnimationEligible(report),false);
  const timers=new FakeTimers(),states=[];
  const scheduler=createLightningScheduler(distant,{reduced:true,setTimer:timers.set,clearTimer:timers.clear,onState:s=>states.push(s)});
  scheduler.start();timers.advance(120000);assert.equal(scheduler.pendingCount(),0);assert.ok(states.every(s=>!s.active&&!s.bolt&&s.pulse===0));scheduler.stop();
});

test("one scheduler cancels hidden timers and restores only a future cluster",()=>{
  const timers=new FakeTimers(),visibility=new FakeVisibility(),states=[];
  const scheduler=createLightningScheduler(station,{random:()=>0,setTimer:timers.set,clearTimer:timers.clear,visibilityTarget:visibility,onState:s=>states.push(s)});
  scheduler.start();assert.equal(scheduler.pendingCount(),1);assert.equal(visibility.listeners.size,1);assert.equal(states.at(-1).pulse,0);
  visibility.visibilityState="hidden";visibility.fire();assert.equal(scheduler.pendingCount(),0);assert.equal(states.at(-1).active,false);
  visibility.visibilityState="visible";visibility.fire();assert.equal(scheduler.pendingCount(),1);assert.equal(states.at(-1).pulse,0);
  timers.advance(2999);assert.equal(states.at(-1).pulse,0);timers.advance(1);assert.equal(states.at(-1).pulse,1);
  scheduler.stop();assert.equal(scheduler.pendingCount(),0);assert.equal(visibility.listeners.size,0);assert.equal(scheduler.isStopped(),true);
});

test("flash test is deterministic, bounded to two pulses, and does not repeat",()=>{
  const timers=new FakeTimers(),visibility=new FakeVisibility(),states=[];
  const scheduler=createLightningScheduler(station,{flashTest:true,setTimer:timers.set,clearTimer:timers.clear,visibilityTarget:visibility,onState:s=>states.push(s)});
  scheduler.start();timers.advance(650);timers.advance(500);
  const pulses=states.filter(s=>s.pulse>0);assert.deepEqual(pulses.map(s=>s.pulse),[1,2]);assert.equal(pulses[0].bolt,true);assert.equal(scheduler.pendingCount(),0);scheduler.stop();
});

test("reduced motion suppresses timers, animated pulses, bolts, and listeners",()=>{
  const timers=new FakeTimers(),visibility=new FakeVisibility(),states=[];
  const scheduler=createLightningScheduler(station,{reduced:true,setTimer:timers.set,clearTimer:timers.clear,visibilityTarget:visibility,onState:s=>states.push(s)});
  scheduler.start();assert.equal(scheduler.pendingCount(),0);assert.equal(visibility.listeners.size,0);assert.ok(states.every(s=>s.pulse===0&&!s.bolt));scheduler.stop();
});

test("integration keeps current lightning on METAR authority and TAF forecast-only",()=>{
  const page=readFileSync(new URL("../app/page.tsx",import.meta.url),"utf8"),hook=readFileSync(new URL("../app/useLightning.ts",import.meta.url),"utf8"),css=readFileSync(new URL("../app/lightning.css",import.meta.url),"utf8"),layout=readFileSync(new URL("../app/layout.tsx",import.meta.url),"utf8");
  assert.match(page,/currentLightning=parseCurrentLightning\(raw\)/);assert.doesNotMatch(page,/parseCurrentLightning\(rawTaf\)/);assert.match(page,/currentLightning:metar\?\.currentLightning\?\?model\.currentLightning/);
  assert.equal((page.match(/useLightningScheduler\(mainRef/g)||[]).length,1);assert.doesNotMatch(hook,/requestAnimationFrame|setInterval/);assert.match(hook,/visibilityTarget:document/);
  assert.doesNotMatch(css,/@keyframes/);assert.match(css,/\.lightning-awareness\{[^}]*font-family:Arial,sans-serif!important/);assert.match(css,/\.lightning-awareness\{[^}]*animation:none!important/);assert.match(css,/\.lightning-awareness\.alert-pulse\{animation:opsAlertPulse \.95s/);assert.match(css,/\.lightning-awareness\.alert-flash\{animation:opsAlertFlash 1s/);assert.ok(layout.lastIndexOf('".\/lightning.css"')>layout.lastIndexOf('".\/clock.css"'));
  assert.doesNotMatch(page,/taf-hazard-band[^\n]+style=\{\{[^}]*#ffcc00/);assert.match(page,/tone=\{hazardTone\}/);
  const roots=[new URL("../app",import.meta.url),new URL("../public",import.meta.url)];const source=[];for(const root of roots)for(const file of readdirSync(root)){if(/\.(?:ts|tsx|css|json|js)$/.test(file))source.push(readFileSync(join(fileURLToPath(root),file),"utf8"));}
  const forbidden=["manual","alert.json"].join("_");const closure=["FLT","LINE","CLOSED"].join(" ");assert.ok(source.every(text=>!text.includes(forbidden)&&!text.includes(closure)));
});

test("a quiet lightning report renders no awareness row at all",()=>{
  const page=readFileSync(new URL("../app/page.tsx",import.meta.url),"utf8");
  // The row is an exception line: "NONE" must never occupy space in Current Weather.
  assert.match(page,/\{lightningDisplay\.severity!=="none"&&\(\s*<OperationalWarning kind="current"/);
  assert.equal(resolveLightningDisplay({text:null,level:"none",tone:"green"}).severity,"none");
  assert.equal(resolveLightningDisplay({text:"⚡ DSNT NE",level:"distant",tone:"yellow"}).severity,"caution");
  assert.equal(resolveLightningDisplay({text:"⛈️ TS OVR FIELD",level:"station",tone:"red"}).severity,"warning");
});


test("cached lightning expires visually during a sustained feed outage without mutating labels",()=>{
  const now=Date.parse("2026-10-15T12:00:00Z");
  const report={...station,sourceTime:"2026-10-15T10:44:00Z",isStale:false};
  assert.equal(lightningForAnimation(report,null,now).isStale,true);
  assert.equal(report.isStale,false);
  assert.equal(lightningForAnimation({...report,sourceTime:"2026-10-15T11:30:00Z"},null,now).isStale,false);
  assert.equal(lightningForAnimation({...report,sourceTime:null},"2026-10-15T11:30:00Z",now).isStale,false);
  assert.equal(lightningForAnimation({...report,sourceTime:null},null,now).isStale,true);
  assert.equal(lightningForAnimation({...report,source:"debug"},null,now).isStale,false);
});


test("even continuous severe animation keeps at most two pulse onsets in any second",()=>{
  const timers=new FakeTimers(),events=[];
  const report={...metar("+TSRA BKN015CB"),frequency:"continuous"};
  const scheduler=createLightningScheduler(report,{random:()=>0,setTimer:timers.set,clearTimer:timers.clear,onState:s=>{if(s.pulse>0)events.push(timers.now);}});
  scheduler.start();timers.advance(60000);scheduler.stop();
  assert.ok(events.length>20);
  for(const at of events)assert.ok(events.filter(t=>t>=at&&t<at+1000).length<=2);
  assert.equal(timers.tasks.size,0);
});

test("live field storms show a more reliable, longer first bolt without affecting VCTS",()=>{
  for(const [body,delay,bolt] of [["TS BKN030CB",6200,true],["TSRA BKN030CB",6200,true],["+TSRA BKN015CB",4000,true],["VCTS SCT040CB",22000,false]]) {
    const timers=new FakeTimers(),states=[];
    const scheduler=createLightningScheduler(metar(body),{random:()=>.8,setTimer:timers.set,clearTimer:timers.clear,onState:s=>states.push(s)});
    scheduler.start();timers.advance(delay-1);assert.equal(states.at(-1).pulse,0,body);
    timers.advance(1);assert.equal(states.at(-1).pulse,1,body);assert.equal(states.at(-1).bolt,bolt,body);
    timers.advance(bolt?186:141);assert.equal(states.at(-1).pulse,1,body);
    timers.advance(1);assert.equal(states.at(-1).pulse,0,body);scheduler.stop();
  }
});
