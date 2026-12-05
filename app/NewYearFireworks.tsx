"use client";
import { useEffect, useRef } from "react";
import { burstDuration, fireworksCadenceMs, fireworksPalette, type FireworksMode } from "./newYearFireworks";
import "./new-year-fireworks.css";

const seeds=Array.from({length:64},(_,i)=>{
  const jitter=Math.sin((i+4)*277.7)*1384.31;
  return {angle:i*2.39996,speed:.47+(jitter-Math.floor(jitter))*.55,peak:i%3===0};
});
function smokeTexture(night:boolean) {
  const sprite=document.createElement("canvas");sprite.width=64;sprite.height=64;
  const mask=sprite.getContext("2d");if(!mask)return sprite;
  const gradient=mask.createRadialGradient(32,32,2,32,32,32);
  gradient.addColorStop(0,night?"rgba(153,166,191,.92)":"rgba(119,129,144,1)");
  gradient.addColorStop(.45,night?"rgba(118,126,148,.57)":"rgba(178,185,192,.75)");
  gradient.addColorStop(.75,night?"rgba(110,119,141,.22)":"rgba(208,215,218,.38)");
  gradient.addColorStop(1,"rgba(210,216,219,0)");
  mask.fillStyle=gradient;mask.fillRect(0,0,64,64);return sprite;
}
type SmokeTrail={texture:HTMLCanvasElement;groundY:number};
function rocket(ctx:CanvasRenderingContext2D,x:number,y:number,scale:number,t:number,primary:string,secondary:string,dim:boolean,turn:number,shape:"peony"|"ring"|"willow"="peony",smoke?:SmokeTrail) {
  if(t<0||t>3.52)return;
  const launch=.85;
  const base=smoke?Math.max(y+scale*1.65,smoke.groundY):y+scale*1.65;
  const trajectory=(p:number)=>{
    const rise=1-(1-p)**1.48;
    return {x:x-scale*.27*(1-rise)+Math.sin(p*Math.PI)*scale*.095,y:base-(base-y)*rise};
  };
  ctx.save();
  if(smoke){
    // Each puff is created at a point along the launch path, then expands and drifts.
    for(let i=0;i<29;i++){
      const p=i/28, age=t-p*launch;
      if(age<0||age>2.7)continue;
      const p0=trajectory(p), spread=2.6+age*(3.7+(1-p)*2.4);
      const puffX=p0.x+age*(4.9+Math.sin(i*1.71)*2.7);
      const puffY=p0.y-age*(2.2+(1-p)*2.1);
      ctx.globalAlpha=(dim?.22:.56)*(1-age/2.7)**1.52*(.65+(i%5)*.07);
      ctx.drawImage(smoke.texture,puffX-spread,puffY-spread,spread*2,spread*2);
    }
    const age=t-launch;
    if(age>0&&age<2.2){
      for(let i=0;i<8;i++){
        const a=i*2.39996, spread=6+age*8;
        const sx=x+Math.cos(a)*age*scale*.24+age*7,sy=y+Math.sin(a)*age*scale*.17-age*3;
        ctx.globalAlpha=(dim?.09:.23)*(1-age/2.2)**1.6;
        ctx.drawImage(smoke.texture,sx-spread,sy-spread,spread*2,spread*2);
      }
    }
  }
  if(t<launch){
    const p=t/launch,head=trajectory(p),tail=trajectory(Math.max(0,p-.045));
    ctx.lineCap="round";
    ctx.globalAlpha=.35*Math.min(1,p*5);ctx.strokeStyle=primary;ctx.lineWidth=Math.max(6,scale/13);
    ctx.beginPath();ctx.moveTo(tail.x,tail.y);ctx.lineTo(head.x,head.y);ctx.stroke();
    ctx.strokeStyle=primary;ctx.lineWidth=Math.max(dim?2:2.8,scale/34);
    ctx.globalAlpha=.86*Math.min(1,p*4)*(1-p*.30);
    ctx.beginPath();ctx.moveTo(tail.x,tail.y);ctx.lineTo(head.x,head.y);ctx.stroke();
    ctx.fillStyle="#fff5db";
    ctx.beginPath();ctx.arc(head.x,head.y,dim?1.7:2.2,0,Math.PI*2);ctx.fill();
    ctx.restore();return;
  }
  const age=(t-launch)/(3.52-launch);
  const fade=(1-age)**1.12*Math.min(1,age*11);
  for(const [index,{angle,speed,peak}] of seeds.entries()){
    if(shape==="ring"&&index>=42)break;
    const ring=shape==="ring",willow=shape==="willow";
    const a=(ring?index*Math.PI*2/42:angle)+turn, dx=Math.cos(a), dy=Math.sin(a)*(ring?.78:1);
    const r=(1-Math.exp(-age*3.15))*scale*(ring?.86:willow?speed*.86:speed);
    const px=x+dx*r, py=y+dy*r+scale*(willow?1.02:.46)*age**2;
    const tail=(willow?.30:ring?.07:.10+.12*speed)*(1+.75*age)*r;
    const tipY=py-dy*tail-(willow?scale*.29*age:0);
    ctx.lineCap="round";
    // Small contrast stroke, not a screen-wide glow or flash.
    if(!dim){
      ctx.globalAlpha=fade*.81;ctx.strokeStyle="#16263d";ctx.lineWidth=Math.max(4,scale*.064);
      ctx.beginPath();ctx.moveTo(px-dx*tail,tipY);ctx.lineTo(px,py);ctx.stroke();
    }
    ctx.globalAlpha=fade*(dim?.31:.30);ctx.strokeStyle=primary;
    ctx.lineWidth=Math.max(4.9,scale*.072);
    ctx.beginPath();ctx.moveTo(px-dx*tail,tipY);ctx.lineTo(px,py);ctx.stroke();
    ctx.globalAlpha=fade;ctx.strokeStyle=peak?secondary:primary;
    ctx.lineWidth=Math.max(dim?1.55:2.25,scale*(peak?.037:.025));
    ctx.beginPath();ctx.moveTo(px-dx*tail,tipY);ctx.lineTo(px,py);ctx.stroke();
    if(peak){
      ctx.globalAlpha=Math.min(1,fade*1.24);ctx.fillStyle="#fff8ed";
      ctx.beginPath();ctx.arc(px,py,Math.max(1.36,scale*.021),0,Math.PI*2);ctx.fill();
    }
  }
  ctx.restore();
}

type SparkPoint={x:number;y:number;digit:number;phase:number};
function yearPoints(year:number):SparkPoint[]{
  const bitmap=document.createElement("canvas");
  bitmap.width=300;bitmap.height=100;
  const mask=bitmap.getContext("2d",{willReadFrequently:true});
  if(!mask)return [];
  mask.font="900 79px system-ui,sans-serif";
  mask.textAlign="center";mask.textBaseline="middle"; mask.fillStyle="#fff";
  [...String(year)].forEach((digit,i)=>mask.fillText(digit,(i+.5)*75,49));
  const data=mask.getImageData(0,0,bitmap.width,bitmap.height).data;
  const points:SparkPoint[]=[];
  for(let y=9;y<91;y+=4)for(let x=9;x<291;x+=4){
    if(data[(y*300+x)*4+3]<140)continue;
    points.push({x:x/300-.5,y:(y-50)/300,digit:Math.floor(x/75),phase:((x*71+y*17)%101)/101});
  }
  return points;
}

function finale(ctx:CanvasRenderingContext2D,points:SparkPoint[],center:number,y:number,width:number,t:number,night:boolean){
  if(t<0||t>3.8)return;
  ctx.save();
  for(const s of points){
    const elapsed=t-s.digit*.105;
    if(elapsed<.17)continue;
    const phase=Math.max(0,elapsed-.17);
    const converge=Math.min(1,phase/.67), move=1-(1-converge)**2;
    const fade=Math.min(1,phase*4)*Math.max(0,1-Math.max(0,phase-1.9)/1.55);
    const fromX=(s.digit+.5)/4-.5;
    const flutter=Math.sin(s.phase*17+elapsed*5)*.002;
    const drift=Math.max(0,phase-1.9);
    const px=center+width*(fromX+(s.x-fromX)*move+flutter);
    const py=y+width*(s.y*move+drift**2*.019);
    const alpha=fade*(.65+.25*Math.sin(s.phase*27+elapsed*2)**2);
    const radius=Math.max(.98,width/166);
    ctx.fillStyle="#ffb54d";ctx.globalAlpha=alpha*(night?.34:.30);
    ctx.beginPath();ctx.arc(px,py,radius*2.05,0,Math.PI*2);ctx.fill();
    if(!night){
      ctx.fillStyle="#422317";ctx.globalAlpha=alpha*.74;
      ctx.beginPath();ctx.arc(px,py,radius+.55,0,Math.PI*2);ctx.fill();
    }
    ctx.fillStyle=s.phase>.50?"#ffdd78":s.phase>.15?"#ffab44":"#fff0b8";ctx.globalAlpha=Math.min(1,alpha*1.19);
    ctx.beginPath();ctx.arc(px,py,radius,0,Math.PI*2);ctx.fill();
  }
  ctx.restore();
}

export default function NewYearFireworks({mode,night,year}:{mode:FireworksMode;night:boolean;year:number|null}){
  const ref=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    if(mode==="off"||year===null||!ref.current)return;
    const el=ref.current,ctx=el.getContext("2d");
    if(!ctx)return;
    let w=0,h=0,dpr=1,frame=0,began=0,last=-Infinity;
    const period=fireworksCadenceMs(night,mode);
    const points=yearPoints(year);
    const smoke=smokeTexture(night);
    const clear=()=>ctx.clearRect(0,0,w,h);
    function measure(){
      const b=el!.getBoundingClientRect();w=b.width;h=b.height;
      dpr=Math.min(window.devicePixelRatio||1,1.5);
      el!.width=Math.max(1,Math.round(w*dpr));el!.height=Math.max(1,Math.round(h*dpr));
      ctx!.setTransform(dpr,0,0,dpr,0,0);
    }
    function sequence(elapsed:number,session:number){
        const t=elapsed/1000, flip=session%2===0, narrow=w<650;
        const radius=Math.max(26,Math.min(w*.086,h*.113,108))*(night?1.07:1);
        const left=narrow?.17:.19,right=narrow?.83:.81;
        const firstX=w*(flip?right:left), secondX=w*(flip?left:right);
        const y=h*(narrow?.22:.20);
        const daylight=["#ff751f","#ffe373","#f94f82","#ffb2bd","#086bea","#43c3ff"];
        const palette=night?fireworksPalette:daylight;
        const color=(offset:number)=>palette[((session-1)*2+offset)%palette.length];
        const trail={texture:smoke,groundY:h*(narrow?.43:.55)};
        rocket(ctx!,firstX,y,radius,t,color(0),color(1),night,session*.2,"peony",trail);
        rocket(ctx!,secondX,h*(narrow?.30:.235),radius*.78,t-.53,color(2),color(3),night,-session*.24,"peony",trail);
        rocket(ctx!,w*(flip?.65:.37),h*(narrow?.27:.18),radius*.84,t-1.02,
          night?"#a7a0ff":"#ff875f","#fff0ab",night,session*.11,"ring",trail);
        rocket(ctx!,w*(flip?.30:.69),h*(narrow?.34:.25),radius*1.02,t-1.63,
          "#ffc860","#fff0b4",night,session*.17,"willow",trail);
        const range=Math.min(w*.63,h*.49,368), baseline=h*(narrow?.192:.204);
        const finaleSeconds=t-3.26;
        for(let i=0;i<4;i++){
          const dx=(i+.5)/4-.5;
          rocket(ctx!,w*.5+dx*range,baseline,range*.105,finaleSeconds+.51-i*.105,
            i%2?"#ffcb60":"#ff9d51","#fff0b4",night,i*.37);
        }
        finale(ctx!,points,w*.5,baseline,range,finaleSeconds,night);
    }
    function draw(ts:number){
      if(document.hidden)return;
      if(ts-last>=1000/30-1){
        last=ts;clear();
        const elapsed=Math.max(0,ts-began), cycle=Math.floor(elapsed/period);
        const phase=elapsed%period;
        if(cycle>0&&phase+period<burstDuration)sequence(phase+period,cycle);
        sequence(phase,cycle+1);
      }
      frame=requestAnimationFrame(draw);
    }
    function syncVisibility(){
      cancelAnimationFrame(frame);clear();
      if(!document.hidden){
        began=performance.now();last=-Infinity;
        frame=requestAnimationFrame(draw);
      }
    }
    const observer=typeof ResizeObserver!=="undefined"?new ResizeObserver(measure):null;
    observer?.observe(el);
    window.addEventListener("resize",measure);
    document.addEventListener("visibilitychange",syncVisibility);
    measure();syncVisibility();
    return ()=>{
      cancelAnimationFrame(frame);clear();
      observer?.disconnect();
      window.removeEventListener("resize",measure);
      document.removeEventListener("visibilitychange",syncVisibility);
    };
  },[mode,night,year]);
  if(mode==="off"||year===null)return null;
  return <canvas ref={ref} className="new-year-fireworks" aria-hidden="true" data-fireworks-mode={mode} data-fireworks-year={year}/>;
}
