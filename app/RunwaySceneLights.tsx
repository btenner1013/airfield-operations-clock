"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { edgeDistanceContrast, photoAmberEdgeShift, runwayArt, runwayArtCrop, runwayLampPosition, runwayLampProfile, screenLamps, type LampColor } from "./runwaySceneLights";
import "./runway-scene-lights.css";
import {obstructionAnchor, obstructionAppearance, obstructionPoles} from "./obstructionSceneLights";

const colors:Record<LampColor,[string,string]>={
  white:["#fffdf0","#fff4c9"], amber:["#ffe789","#ffb93f"], red:["#ff8271","#f04031"], green:["#a6ffe0","#35ed9d"],
};
const marker=(n:number)=>Number(n.toFixed(3));
export default function RunwaySceneLights(props:Parameters<typeof runwayLampProfile>[0]&{poleScene?:string;photoEdgeWeight?:number}){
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
    aria-hidden="true" focusable="false" data-runway-lighting={profile.mode}
    style={{"--scene-photo-edge-gain":marker(1-Math.max(0,Math.min(1,props.photoEdgeWeight??0))*(profile.fog?.78:1))} as CSSProperties}>
    <defs>
      {Object.entries(colors).map(([key,[core,halo]])=><radialGradient key={key} id={"scene-lamp-"+key}>
        <stop offset="0" stopColor={core} stopOpacity=".98"/><stop offset=".22" stopColor={halo} stopOpacity=".78"/>
        <stop offset=".52" stopColor={halo} stopOpacity=".25"/><stop offset="1" stopColor={halo} stopOpacity="0"/>
      </radialGradient>)}
      <radialGradient id="scene-pole-red">
        <stop offset="0" stopColor="#ff605e" stopOpacity=".92"/>
        <stop offset=".32" stopColor="#ff173d" stopOpacity=".65"/>
        <stop offset="1" stopColor="#ff0c31" stopOpacity="0"/>
      </radialGradient>
      <linearGradient id="scene-lamp-wet" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#fff8dc" stopOpacity=".6"/><stop offset=".32" stopColor="#fff3cd" stopOpacity=".25"/>
        <stop offset="1" stopColor="#ffd074" stopOpacity="0"/>
      </linearGradient>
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
    {screenLamps.map((l,i)=>{
      const p=runwayLampPosition(l);
      const transmission=Math.exp(-l.distance/profile.range)*profile.strength*(profile.fog?1.48:1);
      if(transmission<.045)return null;
      // Improve contrast where the runway is visible above the instrument rail,
      // without raising the far end out of the weather or changing lamp positions.
      const foreground=Math.max(0,1-l.distance/(profile.fog?3300:5100));
      const gain=1+(profile.fog?8.2:profile.snow?1.9:profile.wet?1.75:1.05)*foreground;
      const farEdge=edgeDistanceContrast(l,profile);
      const attenuation=Math.min(.99,transmission*gain*(l.kind==="tdz"?.92:1)*(1+.62*farEdge));
      const spacing=l.kind==="center"?p.depth*50/(l.distance+340):Infinity;
      const size=Math.min(3.25,Math.max(.32,.28+p.depth*.017),Math.max(.2,spacing*(profile.fog?.46:.27)))*(l.kind==="edge"?1.24:l.kind==="end"?.72:l.kind==="tdz"?.63:1)*(profile.fog?1.45:1);
      const brightSize=size*(1+foreground*(l.kind==="edge"?.37:.38)+.27*farEdge);
      const glow=brightSize*(3.15+profile.bloom)*(l.kind==="edge"?1.35:1);
      const fogGlow=profile.fog&&foreground>.12;
      const [color]=colors[l.color];
      const x=marker(p.x),y=marker(p.y);
      const amberShift=l.kind==="edge"&&l.color==="amber"?photoAmberEdgeShift(props.poleScene,x,y)*(props.photoEdgeWeight??0):0;
      return <g key={i} opacity={marker(attenuation)} data-lamp={l.kind} data-color={l.color} style={l.kind==="edge"?{"--scene-lamp-opacity":marker(attenuation),"--scene-amber-offset":marker(amberShift)+"px"} as CSSProperties:undefined} data-far-edge={farEdge>0?marker(farEdge):undefined}>
        {profile.wet&&l.kind!=="tdz"&&l.color==="white"&&l.distance<2600&&<ellipse cx={x} cy={marker(y+size*3)}
          rx={marker(size*.8)} ry={marker(size*4)} fill="url(#scene-lamp-wet)"/>}
        {l.kind==="edge"&&foreground>.20&&<ellipse cx={x} cy={marker(y+brightSize*.7)}
          rx={marker(glow*1.32)} ry={marker(glow*.47)} fill={`url(#scene-lamp-${l.color})`} opacity={profile.fog?".42":".72"}/>}
        {fogGlow&&<ellipse cx={x} cy={y} rx={marker(glow*1.36)} ry={marker(glow*1.02)} fill={`url(#scene-lamp-${l.color})`} opacity=".38"/>}
        <ellipse cx={x} cy={y} rx={marker(glow)} ry={marker(glow*.88)} fill={`url(#scene-lamp-${l.color})`}/>
        <ellipse cx={x} cy={y} rx={marker(brightSize)} ry={marker(brightSize*.82)} fill={color}/>
      </g>;
    })}
  </svg>;
}
