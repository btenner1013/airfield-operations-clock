"use client";
import { useEffect, useRef, useState } from "react";
import { runwayArt, runwayArtCrop, runwayLampProfile } from "./runwaySceneLights";
import "./runway-scene-lights.css";
import {obstructionAnchor, obstructionAppearance, obstructionPoles} from "./obstructionSceneLights";

const marker=(n:number)=>Number(n.toFixed(3));
export default function RunwaySceneLights(props:Parameters<typeof runwayLampProfile>[0]&{poleScene?:string}){
  const profile=runwayLampProfile(props);
  const svg=useRef<SVGSVGElement>(null);
  const [viewBox,setViewBox]=useState<string|null>(null);
  useEffect(()=>{
    const el=svg.current, base=el?.parentElement?.querySelector(".sky-base");
    if(!el||!base){setViewBox(null);return;}
    const matchCrop=()=>{
      const legacy=el.closest(".display")?.getAttribute("data-solar-lighting")==="legacy";
      if(!legacy){setViewBox(null);return;}
      const y=getComputedStyle(base).backgroundPositionY;
      const anchor=y.endsWith("%")?Number.parseFloat(y)/100:.5;
      const b=el.getBoundingClientRect(),crop=runwayArtCrop(b.width,b.height,anchor);
      setViewBox(crop?[crop.x,crop.y,crop.w,crop.h].join(" "):null);
    };
    const resize=new ResizeObserver(matchCrop);
    resize.observe(el);matchCrop();
    return ()=>resize.disconnect();
  },[!!profile]);
  if(!profile)return null;
  return <svg ref={svg} className="runway-scene-lights" viewBox={viewBox??`0 0 ${runwayArt.width} ${runwayArt.height}`} preserveAspectRatio={viewBox?"none":"xMidYMid slice"}
    aria-hidden="true" focusable="false" data-runway-lighting={profile.mode}>
    <defs>
      <radialGradient id="scene-pole-red">
        <stop offset="0" stopColor="#ff605e" stopOpacity=".92"/>
        <stop offset=".32" stopColor="#ff173d" stopOpacity=".65"/>
        <stop offset="1" stopColor="#ff0c31" stopOpacity="0"/>
      </radialGradient>
    </defs>
    {obstructionPoles.map((pole,i)=>{
      const light=obstructionAppearance(pole,{...profile,darkness:props.night});
      if(!light)return null;
      const anchor=obstructionAnchor(i,props.poleScene);
      return <g key={"pole"+i} data-scene-pole={i+1} opacity={marker(light.opacity)}>
        <circle cx={anchor.x} cy={anchor.y} r={marker(light.halo)} fill="url(#scene-pole-red)"/>
        {!anchor.baked&&<><circle cx={anchor.x} cy={anchor.y} r={marker(light.core)} fill="#ff1646"/>
        <circle cx={anchor.x} cy={anchor.y} r={marker(light.core*.42)} fill="#ffd4c5"/></>}
      </g>;
    })}
  </svg>;
}
