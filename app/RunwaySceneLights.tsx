"use client";
import { useEffect, useRef, useState } from "react";
import { daytimeCenterlineLamps, runwayArt, runwayArtCrop, runwayLampProfile } from "./runwaySceneLights";
import "./runway-scene-lights.css";
import {daytimeEdgeLamps,foregroundTouchdownBars,showsDaytimeEdgeLights,touchdownSceneAppearance,touchdownSceneBars} from "./touchdownSceneLights";
import {nightRunwayArtworkLights} from "./nightRunwayArtworkLights";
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
    aria-hidden="true" focusable="false" data-runway-lighting={profile.mode} data-lighting-night={props.night>=.6?"1":undefined}>
    <defs>
      <radialGradient id="scene-pole-red">
        <stop offset="0" stopColor="#ff9d72" stopOpacity=".96"/>
        <stop offset=".20" stopColor="#ff694e" stopOpacity=".98"/>
        <stop offset=".43" stopColor="#ff4336" stopOpacity=".62"/>
        <stop offset=".73" stopColor="#ff2638" stopOpacity=".21"/>
        <stop offset="1" stopColor="#ff2638" stopOpacity="0"/>
      </radialGradient>
      <radialGradient id="scene-pole-lens">
        <stop offset="0" stopColor="#fff4dd" stopOpacity="1"/>
        <stop offset=".31" stopColor="#ffddbd" stopOpacity=".96"/>
        <stop offset=".59" stopColor="#ff714d" stopOpacity=".66"/>
        <stop offset="1" stopColor="#ff463a" stopOpacity="0"/>
      </radialGradient>
      <radialGradient id="scene-touchdown-white">
        <stop offset="0" stopColor="#fffdf7" stopOpacity="1"/>
        <stop offset=".26" stopColor="#fff8dc" stopOpacity=".74"/>
        <stop offset=".57" stopColor="#fff2ce" stopOpacity=".29"/>
        <stop offset="1" stopColor="#fff2ce" stopOpacity="0"/>
      </radialGradient>
      <radialGradient id="scene-runway-baked-warm">
        <stop offset="0" stopColor="#fff2d4" stopOpacity="1"/>
        <stop offset=".37" stopColor="#ffdba0" stopOpacity=".59"/>
        <stop offset="1" stopColor="#ffb46c" stopOpacity="0"/>
      </radialGradient>
    </defs>
    {obstructionPoles.map((pole,i)=>{
      const light=obstructionAppearance(pole,{...profile,darkness:props.night});
      if(!light)return null;
      const anchor=obstructionAnchor(i,props.poleScene);
      return <g key={"pole"+i} data-scene-pole={i+1} opacity={marker(light.opacity)}>
        <circle cx={anchor.x} cy={anchor.y} r={marker(light.halo*profile.lampHaloScale)} fill="url(#scene-pole-red)"/>
        {/* Baked bulbs use their registered center too: brighten the
            existing bulb, never draw a second point beside it. */}
        <circle data-pole-bulb-rim="" cx={anchor.x} cy={anchor.y} r={marker(light.core*1.86)} fill="url(#scene-pole-lens)"/>
        <ellipse data-pole-bulb-core="" cx={anchor.x} cy={anchor.y} rx={marker(light.core*1.08)} ry={marker(light.core*.90)} fill="#fff5df"/>
      </g>;
    })}
    {nightRunwayArtworkLights(props.poleScene).map(([x,y,radius,tint],i)=>{
      const receding=1-Math.min(1,Math.max(0,(y-535)/115));
      const opacity=(profile.fog||profile.snow||profile.wet ? .78 : .88)
        *Math.exp(-(100+850*receding)/profile.range);
      const centerline=Math.abs(x-(props.poleScene==="fog-night"?832:840))<8;
      return <g key={`baked-${i}`} data-baked-centerline={centerline?"":undefined}><circle data-baked-runway-glow="" cx={x} cy={y}
        r={marker(radius*(profile.fog?4.6:3.85)*profile.lampHaloScale)} opacity={marker(opacity)}
        fill={`url(#${tint==="r"?"scene-pole-red":tint==="a"?"scene-runway-baked-warm":"scene-touchdown-white"})`}/>
        {centerline&&<ellipse cx={x} cy={y} rx={marker(Math.min(radius*1.07,2.3))} ry={marker(Math.min(radius*.9,1.9))}
          opacity={marker(opacity)} fill={tint==="r"?"#ff5d51":tint==="a"?"#fff0d0":"#fffbea"}/>}
      </g>;
    })}
    {showsDaytimeEdgeLights(props.poleScene)&&daytimeCenterlineLamps(props.poleScene).map((lamp,i)=>{
      const opacity=Math.exp(-(65+.62*lamp.distance)/profile.range);
      if(opacity<.035)return null;
      const red=lamp.color==="red";
      const radius=lamp.radius*profile.lampCoreScale;
      return <g key={`center-${i}`} data-scene-centerline={lamp.color} opacity={marker(opacity)}>
        <circle cx={marker(lamp.x)} cy={marker(lamp.y)} r={marker(lamp.radius*1.92*profile.lampHaloScale)}
          fill={red?"url(#scene-pole-red)":"url(#scene-touchdown-white)"}/>
        <ellipse cx={marker(lamp.x)} cy={marker(lamp.y)} rx={marker(radius)} ry={marker(radius*.71)}
          fill={red?"#ff5147":"#fffbea"}/>
      </g>;
    })}
    {showsDaytimeEdgeLights(props.poleScene)&&daytimeEdgeLamps().map((lamp,i)=>{
      const opacity=(profile.wet||profile.fog||profile.snow ? .84 : 1)*Math.exp(-(140+1800*lamp.receding)/profile.range);
      return <g key={"daytime-edge-"+i} data-daytime-edge={i} opacity={marker(opacity)}>
        <circle cx={marker(lamp.x)} cy={marker(lamp.y)} r={marker(lamp.radius*(profile.fog?4.2:3.3)*profile.lampHaloScale)} fill="url(#scene-touchdown-white)"/>
        <ellipse cx={marker(lamp.x)} cy={marker(lamp.y)} rx={marker(lamp.radius*1.20*profile.lampCoreScale)} ry={marker(lamp.radius*.94*profile.lampCoreScale)} fill="#fffbea"/>
      </g>;
    })}
    {[...foregroundTouchdownBars(props.poleScene),...touchdownSceneBars(props.poleScene)].map(bar=>{
      const light=touchdownSceneAppearance(bar.receding,profile.range,profile.wet,profile.fog,profile.snow);
      if(light.opacity<.025)return null;
      return <g key={`tdz-${bar.side}-${bar.i}`} data-scene-tdz={bar.i+1} data-tdz-side={bar.side} data-tdz-foreground={bar.i<0?bar.i:undefined} opacity={marker(light.opacity)}>
        {bar.bulbs.map((x,i)=><g key={i}>
          <circle cx={marker(x)} cy={marker(bar.y)} r={marker(bar.radius*light.haloScale*1.32*profile.lampHaloScale)} fill="url(#scene-touchdown-white)"/>
          <ellipse cx={marker(x)} cy={marker(bar.y)} rx={marker(bar.radius*1.18*profile.lampCoreScale)} ry={marker(bar.radius*.93*profile.lampCoreScale)} fill="#fffbea"/>
        </g>)}
      </g>;
    })}
  </svg>;
}
