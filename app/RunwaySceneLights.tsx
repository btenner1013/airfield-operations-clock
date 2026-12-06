"use client";
import { useEffect, useRef, useState } from "react";
import { runwayArt, runwayArtCrop, runwayLampProfile } from "./runwaySceneLights";
import "./runway-scene-lights.css";
import {daytimeEdgeLamps,foregroundTouchdownBars,showsDaytimeEdgeLights,touchdownSceneAppearance,touchdownSceneBars} from "./touchdownSceneLights";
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
        <stop offset="0" stopColor="#ffe5c9" stopOpacity="1"/>
        <stop offset=".22" stopColor="#ff514b" stopOpacity=".92"/>
        <stop offset=".53" stopColor="#ff2042" stopOpacity=".44"/>
        <stop offset="1" stopColor="#ff0c31" stopOpacity="0"/>
      </radialGradient>
      <radialGradient id="scene-touchdown-white">
        <stop offset="0" stopColor="#fff7db" stopOpacity=".72"/>
        <stop offset=".38" stopColor="#fff7db" stopOpacity=".36"/>
        <stop offset="1" stopColor="#fff7db" stopOpacity="0"/>
      </radialGradient>
    </defs>
    {obstructionPoles.map((pole,i)=>{
      const light=obstructionAppearance(pole,{...profile,darkness:props.night});
      if(!light)return null;
      const anchor=obstructionAnchor(i,props.poleScene);
      return <g key={"pole"+i} data-scene-pole={i+1} opacity={marker(light.opacity)}>
        <circle cx={anchor.x} cy={anchor.y} r={marker(light.halo)} fill="url(#scene-pole-red)"/>
        {/* Baked bulbs use their registered center too: brighten the
            existing bulb, never draw a second point beside it. */}
        <circle data-pole-bulb-rim="" cx={anchor.x} cy={anchor.y} r={marker(light.core*.91)} fill="#ff6556"/>
        <circle data-pole-bulb-core="" cx={anchor.x} cy={anchor.y} r={marker(light.core*.69)} fill="#fff5df"/>
      </g>;
    })}
    {showsDaytimeEdgeLights(props.poleScene)&&daytimeEdgeLamps().map((lamp,i)=>{
      const opacity=(profile.wet||profile.fog||profile.snow ? .84 : 1)*Math.exp(-(140+1800*lamp.receding)/profile.range);
      return <g key={"daytime-edge-"+i} data-daytime-edge={i} opacity={marker(opacity)}>
        <circle cx={marker(lamp.x)} cy={marker(lamp.y)} r={marker(lamp.radius*(profile.fog?3.25:2.75))} fill="url(#scene-touchdown-white)"/>
        <ellipse cx={marker(lamp.x)} cy={marker(lamp.y)} rx={marker(lamp.radius)} ry={marker(lamp.radius*.78)} fill="#fffbea"/>
      </g>;
    })}
    {[...foregroundTouchdownBars(props.poleScene),...touchdownSceneBars(props.poleScene)].map(bar=>{
      const light=touchdownSceneAppearance(bar.receding,profile.range,profile.wet,profile.fog,profile.snow);
      if(light.opacity<.025)return null;
      return <g key={`tdz-${bar.side}-${bar.i}`} data-scene-tdz={bar.i+1} data-tdz-side={bar.side} data-tdz-foreground={bar.i<0?bar.i:undefined} opacity={marker(light.opacity)}>
        {bar.bulbs.map((x,i)=><g key={i}>
          <circle cx={marker(x)} cy={marker(bar.y)} r={marker(bar.radius*light.haloScale)} fill="url(#scene-touchdown-white)"/>
          <ellipse cx={marker(x)} cy={marker(bar.y)} rx={marker(bar.radius)} ry={marker(bar.radius*.77)} fill="#fffbea"/>
        </g>)}
      </g>;
    })}
  </svg>;
}
