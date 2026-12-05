"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { drawSleighTeam } from "./santaSleighArt";
import { santaPassDurationMs as passDuration, santaWaitMs } from "./santaCadence";
import "./santa-flyby.css";
import { paintFallingPresent, santaDropSchedule } from "./santaPresentArt";

type Direction="ltr"|"rtl";
type Aircraft={id:number;top:number;direction:Direction};
type Sleigh={direction:Direction;top:number;spills:boolean};
const defaultTop=12.5; // Midpoint of the C-17’s 9–16% lane.
const alternate=(direction:Direction):Direction=>direction==="ltr"?"rtl":"ltr";

export default function SantaFlyby({aircraft,aircraftEligible,enabled}:{aircraft:Aircraft|null;aircraftEligible:boolean;enabled:boolean}) {
  const previous=useRef<Aircraft|null>(null);
  const lastTop=useRef(defaultTop);
  const lastDirection=useRef<Direction|null>(null);
  const canvas=useRef<HTMLCanvasElement>(null);
  const giftCanvas=useRef<HTMLCanvasElement>(null);
  const passes=useRef(0);
  const [sleigh,setSleigh]=useState<Sleigh|null>(null);

  useEffect(()=>{
    const departed=previous.current;
    previous.current=enabled?aircraft:null;
    if(!enabled||aircraft){
      setSleigh(null);
      if(!enabled){
        lastDirection.current=null;
        passes.current=0;
        lastTop.current=defaultTop;
      }else if(aircraft){
        lastTop.current=aircraft.top;
      }
      return;
    }
    if(sleigh)return;

    let pending:number|undefined;
    const cancel=()=>window.clearTimeout(pending);
    const regularWait=(continuing:boolean)=>santaWaitMs({aircraftEligible,afterAircraft:false,continuing});
    const queue=(delay:number)=>{
      cancel();
      if(document.hidden)return;
      const queuedAt=performance.now();
      pending=window.setTimeout(()=>{
        if(document.hidden)return;
        // No catch-up flyby from a delayed background timer.
        if(performance.now()-queuedAt>delay+1400){
          queue(regularWait(false));
          return;
        }
        const direction=alternate(lastDirection.current??departed?.direction??"rtl");
        lastDirection.current=direction;
        setSleigh({direction,top:lastTop.current,spills:passes.current++%3===0});
      },delay);
    };
    const onVisibility=()=>queue(regularWait(false));
    queue(departed?santaWaitMs({aircraftEligible,afterAircraft:true,continuing:false}):regularWait(lastDirection.current!==null));
    document.addEventListener("visibilitychange",onVisibility);
    return ()=>{
      cancel();
      document.removeEventListener("visibilitychange",onVisibility);
    };
  },[aircraft,aircraftEligible,enabled,sleigh]);

  useEffect(()=>{
    if(!enabled||aircraft||!sleigh)return;
    const el=canvas.current;
    const ctx=el?.getContext("2d");
    if(!el||!ctx)return;
    const layout=el.closest(".display");
    const lane=el.parentElement;
    const header=layout?.querySelector(".burn-shift > header");
    const place=()=>{
      if(lane&&header)el.style.setProperty("--santa-mobile-top",Math.max(0,header.getBoundingClientRect().bottom-lane.getBoundingClientRect().top-el.offsetHeight*.32)+"px");
    };
    const resize=typeof ResizeObserver!=="undefined"&&header?new ResizeObserver(place):null;
    if(header)resize?.observe(header);
    resize?.observe(el);
    window.addEventListener("resize",place);
    place();
    const started=performance.now();
    let frame=0, lastDraw=-Infinity;
    const sign=sleigh.direction==="ltr"?1:-1;
    const gifts=giftCanvas.current;
    const giftCtx=gifts?.getContext("2d");
    const released: {x:number;y:number}[]=[];
    let settling=true;
    const drawGifts=(t:number)=>{
      if(!gifts||!giftCtx||!lane||!settling||t<3.5)return;
      const bounds=lane.getBoundingClientRect();
      const w=Math.round(bounds.width), h=Math.round(bounds.height);
      if(gifts.width!==w||gifts.height!==h){
        gifts.width=w; gifts.height=h; released.length=0;
      }
      giftCtx.clearRect(0,0,w,h);
      if(t>santaDropSchedule[santaDropSchedule.length-1].at+1.72){settling=false;return;}
      santaDropSchedule.forEach((spec,i)=>{
        const age=t-spec.at;
        if(age<0||age>=1.72)return;
        if(!released[i]){
          const sleighRect=el.getBoundingClientRect(), k=sleighRect.width/el.width;
          const sackX=sign===1?33:443;
          released[i]={x:sleighRect.left-bounds.left+sackX*k,y:sleighRect.top-bounds.top+46*k};
        }
        const {x,y}=released[i];
        paintFallingPresent(giftCtx,spec,age,x,y,sign,w<700?.84:1.13);
      });
    };
    const stop=()=>setSleigh(null);
    const hide=()=>{if(document.hidden)stop();};
    const draw=(now:number)=>{
      if(now-started>=passDuration||document.hidden)return stop();
      if(now-lastDraw>=1000/30-1){
        lastDraw=now;
        ctx.clearRect(0,0,el.width,el.height);
        const t=(now-started)/1000;
        drawSleighTeam(ctx,sign===1?8:468,61,1,sign,t);
        drawGifts(t);
      }
      frame=requestAnimationFrame(draw);
    };
    frame=requestAnimationFrame(draw);
    const deadline=window.setTimeout(stop,passDuration+100);
    document.addEventListener("visibilitychange",hide);
    return ()=>{
      resize?.disconnect();
      window.removeEventListener("resize",place);
      cancelAnimationFrame(frame);
      window.clearTimeout(deadline);
      document.removeEventListener("visibilitychange",hide);
    };
  },[aircraft,enabled,sleigh]);

  if(!enabled||aircraft||!sleigh)return null;
  // Sit above weather and its scrim but below the actual instruments.
  // The aircraft remains in the sky layer and keeps its original behavior.
  const display=document.querySelector(".display");
  if(!display)return null;
  return createPortal(<i className="santa-flight-layer" aria-hidden="true">
    {sleigh.spills&&<canvas ref={giftCanvas} className="santa-gift-layer" />}
    <canvas ref={canvas} width={476} height={130}
      className="santa-flight" data-direction={sleigh.direction} style={{top:sleigh.top+"%",animationDuration:passDuration+"ms"}} />
  </i>, display);
}
