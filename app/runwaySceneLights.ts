// Illustrative instrument-runway pattern, not surveyed KMEM lighting or actual lighting status.
// FAA AIM §2-1-4 & §2-1-5; FAA PCG Airport Lighting; AC 150/5340-30J.
export const modelRunwayFt=10_000;
export type LampColor="white"|"amber"|"red"|"green";
export type GeometryLamp={kind:"edge"|"center"|"tdz"|"end"|"threshold"; distance:number; cross:number; color:LampColor};
const within=(n:number,s:number,e:number)=>n>=s&&n<=e;
export function runwayPattern(length:number,centerline=true,touchdownZone=false):GeometryLamp[]{
  if(!Number.isFinite(length)||length<200)return [];
  const lamps:GeometryLamp[]=[];
  // Equally spaced paired edge lights, no more than 200 feet apart.
  const edgeCount=Math.ceil(length/200);
  for(let i=0;i<edgeCount;i++){
    const d=(i+.5)*length/edgeCount;
    const color=length-d<=Math.min(2_000,length/2)?"amber":"white";
    for(const cross of [-1,1])lamps.push({kind:"edge",distance:d,cross,color});
  }
  // Alternation runs red/white toward the last all-red segment.
  if(centerline)for(let d=75,i=0;d<=length-75;d+=50,i++){
    const remaining=length-d;
    const color=remaining<=1000?"red":remaining<=3000&&i%2===0?"red":"white";
    lamps.push({kind:"center",distance:d,cross:0,color});
  }
  // Figure A-35: three in-pavement fixtures per bar, viewed from the
  // landing threshold. The opposite end’s directional bars face away.
  if(touchdownZone)for(let d=100;d<=Math.min(3000,length/2);d+=100){
    for(const side of [-1,1])for(const feet of [36,41,46]){
      lamps.push({kind:"tdz",distance:d,cross:side*feet/75,color:"white"});
    }
  }
  for(let i=0;i<=10;i++){
    const cross=(i-5)/5;
    lamps.push({kind:"end",distance:length,cross,color:"red"});
    lamps.push({kind:"threshold",distance:0,cross,color:"green"});
  }
  return lamps;
}
export const runwayArt={width:1672,height:941,vanishingX:839,vanishingY:535} as const;
// Image-space centers measured from the closest visible pair on the
// shared runway plate. The other weather plates use the same runway crop.
const nearTouchdownPaint={left:708,right:967,y:578} as const;
const paintedFarEndY=539;
const farProjectionStart=3000;
const nominalDepth=(distance:number)=>146_000/(distance+290);
function runwayArtDepth(distance:number){
  const depth=nominalDepth(distance);
  const start=nominalDepth(farProjectionStart), finish=nominalDepth(modelRunwayFt);
  const t=Math.max(0,Math.min(1,(start-depth)/(start-finish)));
  // Fit the far edge and red end row to the visible pavement on the generic
  // photo. Keep the near runway/TDZ geometry and modeled spacing unchanged.
  return depth-(runwayArt.vanishingY+finish-paintedFarEndY)*t*t*(3-2*t);
}
export function runwayLampPosition(lamp:GeometryLamp){
  const depth=runwayArtDepth(lamp.distance);
  const y=runwayArt.vanishingY+depth;
  if(lamp.kind==="tdz"){
    const edge=lamp.cross<0?nearTouchdownPaint.left:nearTouchdownPaint.right;
    const paintDepth=nearTouchdownPaint.y-runwayArt.vanishingY;
    const along=(edge-runwayArt.vanishingX)/paintDepth;
    const spread=(Math.abs(lamp.cross)-41/75)*5.16*Math.sign(lamp.cross);
    return {x:runwayArt.vanishingX+(along+spread)*depth,y,depth};
  }
  return {x:runwayArt.vanishingX+lamp.cross*5.16*depth,y,depth};
}
export function runwayArtCrop(width:number,height:number,vertical:number){
  if(!(width>0&&height>0&&Number.isFinite(width)&&Number.isFinite(height)))return null;
  const scale=Math.max(width/runwayArt.width,height/runwayArt.height);
  const w=width/scale,h=height/scale;
  return {x:(runwayArt.width-w)/2,y:(runwayArt.height-h)*vertical,w,h,scale};
}
type Weather={night:number;nightActive?:boolean;category?:"VFR"|"MVFR"|"IFR"|"LIFR"|"UNAVAILABLE";
  observedWeather?:boolean;foggy:boolean;wet:boolean;snow:boolean;vis:number|null;intensity:"light"|"moderate"|"heavy"};
export function runwayLampProfile(w:Weather){
  const night=Math.max(0,Math.min(1,w.night));
  const restricted=w.category==="MVFR"||w.category==="IFR"||w.category==="LIFR";
  const wet=w.wet, snow=w.snow, fog=w.foggy;
  const weather=!!w.observedWeather||wet||snow||fog;
  const nightOn=w.nightActive??night>=.16;
  if(!nightOn&&!restricted&&!weather)return null;
  const vis=w.vis!==null&&Number.isFinite(w.vis)&&w.vis>0?w.vis:null;
  const severity=w.intensity==="heavy"?.72:w.intensity==="light"?1.18:1;
  const range=fog?Math.max(490,Math.min(5100,(vis??.5)*5280*.9)):
    snow?Math.max(1000,Math.min(6300,(vis??2)*5280*.55))*severity:
    wet?Math.max(1600,Math.min(8000,(vis??3)*5280*.55))*severity:
    restricted&&vis!==null&&vis<=5?Math.max(2200,Math.min(10000,vis*3600)):12000;
  // This is an illustrative exposure setting, not the real HIRL intensity step.
  return {range,wet,fog,snow,clearDistance:(vis??0)>5, mode:fog?"fog":snow?"snow":wet?"rain":restricted?"non-vfr":weather?"weather":"night",
    strength:restricted?1.18:weather?1.04:.78+night*.18,
    bloom:fog?2.6:snow?2.05:wet?1.8:restricted?1.8:1.35};
}
// Preserve visibility attenuation in obscuration. Only resolve distant edge
// lights a little more strongly when the artwork shows the full runway.
export function edgeDistanceContrast(lamp:GeometryLamp,profile:NonNullable<ReturnType<typeof runwayLampProfile>>){
  if(lamp.kind!=="edge"||profile.fog||profile.wet||profile.snow||!profile.clearDistance)return 0;
  const t=Math.max(0,Math.min(1,(lamp.distance-4300)/5000));
  return t*t*(3-2*t);
}
const screenLamps=runwayPattern(modelRunwayFt,true,true).filter(l=>{
  const {x,y}=runwayLampPosition(l);
  // Near threshold green faces the approach, behind this viewpoint.
  return l.kind!=="threshold"&&within(x,-12,1684)&&within(y,535,953);
});
export {screenLamps};

// Edge-light centerlines measured from the night artwork near the far end.
// Coordinates are in the source image, so zoom and crop do not move the overlay
// independently of the wallpaper. Fog/thunderstorm artwork has no clean rail.
const photoAmberRail:Record<string,readonly [number,number,number]> = {
  "clear-night":[535,534,.246],
  "partly-cloudy-night":[538,539,.247],
  "overcast-night":[541,541,.235],
  "rain-night":[536,536,.231],
  "snow-night":[516,517,.213],
};
export function photoAmberEdgeShift(scene:string|undefined,x:number,y:number){
  const rail=scene?photoAmberRail[scene]:undefined;
  if(!rail)return 0;
  const dx=x-runwayArt.vanishingX;
  return rail[dx<0?0:1]+(Math.abs(dx)-22)*rail[2]-y;
}
