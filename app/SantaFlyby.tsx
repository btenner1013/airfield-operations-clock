"use client";
import { useEffect, useRef, useState } from "react";
import { drawSleighTeam } from "./santaSleighArt";
import "./santa-flyby.css";

type Direction="ltr"|"rtl";
type Aircraft={id:number;top:number;direction:Direction};
type Sleigh={direction:Direction;top:number};
const waitAfterPlane=950;
const waitWithoutPlane=32000; // Give the regular 15–30 s aircraft slot first priority.
const defaultTop=12.5; // Midpoint of the C-17’s 9–16% lane.
const passDuration=10000; // Fits within the existing aircraft scheduler's minimum 15 s gap.
const alternate=(direction:Direction):Direction=>direction==="ltr"?"rtl":"ltr";

export default function SantaFlyby({aircraft,enabled}:{aircraft:Aircraft|null;enabled:boolean}) {
  const previous=useRef<Aircraft|null>(null);
  const lastTop=useRef(defaultTop);
  const lastDirection=useRef<Direction|null>(null);
  const canvas=useRef<HTMLCanvasElement>(null);
  const [sleigh,setSleigh]=useState<Sleigh|null>(null);

  useEffect(()=>{
    const departed=previous.current;
    previous.current=enabled?aircraft:null;
    if(!enabled||aircraft){
      setSleigh(null);
      if(!enabled){
        lastDirection.current=null;
        lastTop.current=defaultTop;
      }else if(aircraft){
        lastTop.current=aircraft.top;
      }
      return;
    }
    if(sleigh)return;

    let pending:number|undefined;
    const cancel=()=>window.clearTimeout(pending);
    const queue=(delay:number)=>{
      cancel();
      if(document.hidden)return;
      const queuedAt=performance.now();
      pending=window.setTimeout(()=>{
        if(document.hidden)return;
        // No catch-up flyby from a delayed background timer.
        if(performance.now()-queuedAt>delay+1400){
          queue(waitWithoutPlane);
          return;
        }
        const direction=alternate(lastDirection.current??departed?.direction??"rtl");
        lastDirection.current=direction;
        setSleigh({direction,top:lastTop.current});
      },delay);
    };
    const onVisibility=()=>queue(waitWithoutPlane);
    queue(departed?waitAfterPlane:waitWithoutPlane);
    document.addEventListener("visibilitychange",onVisibility);
    return ()=>{
      cancel();
      document.removeEventListener("visibilitychange",onVisibility);
    };
  },[aircraft,enabled,sleigh]);

  useEffect(()=>{
    if(!enabled||aircraft||!sleigh)return;
    const el=canvas.current;
    const ctx=el?.getContext("2d");
    if(!el||!ctx)return;
    const started=performance.now();
    let frame=0, lastDraw=-Infinity;
    const sign=sleigh.direction==="ltr"?1:-1;
    const stop=()=>setSleigh(null);
    const hide=()=>{if(document.hidden)stop();};
    const draw=(now:number)=>{
      if(now-started>=passDuration||document.hidden)return stop();
      if(now-lastDraw>=1000/30-1){
        lastDraw=now;
        ctx.clearRect(0,0,el.width,el.height);
        drawSleighTeam(ctx,sign===1?8:468,61,1,sign,(now-started)/1000);
      }
      frame=requestAnimationFrame(draw);
    };
    frame=requestAnimationFrame(draw);
    const deadline=window.setTimeout(stop,passDuration+100);
    document.addEventListener("visibilitychange",hide);
    return ()=>{
      cancelAnimationFrame(frame);
      window.clearTimeout(deadline);
      document.removeEventListener("visibilitychange",hide);
    };
  },[aircraft,enabled,sleigh]);

  if(!enabled||aircraft||!sleigh)return null;
  return <i className="santa-flight-layer" aria-hidden="true">
    <canvas ref={canvas} width={476} height={130}
      className="santa-flight" data-direction={sleigh.direction} style={{top:sleigh.top+"%",animationDuration:passDuration+"ms"}} />
  </i>;
}
