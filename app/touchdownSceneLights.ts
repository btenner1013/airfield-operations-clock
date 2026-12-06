// Visual register for the generic wallpaper, not a surveyed KMEM installation.
const paintedBars=[[578.5,708.5,970],[555,786,891],[545.5,812,863]] as const;
const paintShift:Record<string,number>={
  "overcast-night":5.5,"rain-night":-1,"snow-night":-17.5,
  "fog-day":-.5,"thunderstorm-day":7,
};
export function touchdownSceneBars(scene?:string){
  const shift=scene?paintShift[scene]??0:0;
  return Array.from({length:10},(_,i)=>{
    // Match the three visible paint pairs exactly. Intermediate light rows
    // follow the same track, narrowing and crowding toward the horizon.
    const [near,far,u]=i<=6
      ?[paintedBars[0],paintedBars[1],(i/6)/(.73+.27*i/6)]
      :[paintedBars[1],paintedBars[2],((i-6)/3)/(.83+.17*(i-6)/3)];
    const y=near[0]+(far[0]-near[0])*u, receding=(paintedBars[0][0]-y)/33;
    const spread=7.2-4.8*receding, radius=1.44-.83*receding;
    return ([1,2] as const).map(side=>{
      const x=near[side]+(far[side]-near[side])*u;
      return {i,side,y:y+shift,x,radius,receding,bulbs:[-2,-1,0,1,2].map(n=>x+n*spread)};
    });
  }).flat();
}
export function touchdownSceneAppearance(receding:number,range:number,wet:boolean,fog:boolean,snow:boolean){
  const transmission=wet||fog||snow||range<12000?Math.exp(-(220+1800*receding)/range):1;
  return {opacity:(1-.60*receding)*transmission,haloScale:fog?3.45:wet||snow?2.75:1.95};
}

// Extend toward the camera without shifting the rows already registered to the paint.
export function foregroundTouchdownBars(scene?:string){
  const shift=scene?paintShift[scene]??0:0;
  return [607,597,583].flatMap((y,index)=>{
    const z=y-578.5, scale=(y-535)/(578.5-535);
    const radius=1.44*Math.sqrt(scale), spread=7.2*scale;
    return ([1,2] as const).map(side=>{
      const x=side===1?708.5-3.30*z:970+3.36*z;
      return {i:-3+index,side,x,y:y+shift,radius,receding:0,bulbs:[-2,-1,0,1,2].map(n=>x+n*spread)};
    });
  });
}

// The scene profile gates weather/night activation before this point.
// Use the aligned synthetic edge row on daylight plates only. The night
// artwork already contains edge fixtures; don't draw a duplicate row.
export function showsDaytimeEdgeLights(scene?:string){
  return !!scene&&(scene.endsWith("-day")||scene==="sunrise"||scene==="sunset");
}

export function daytimeEdgeLamps(){
  const stations=[656,625,602,586,574,565,559,554,550,547,545,543,541,539];
  return stations.flatMap((y,i)=>[-1,1].map(side=>{
    const depth=y-535, x=839+side*5.55*depth;
    return {x,y:y+.65,radius:Math.min(1.9,.62+.013*depth),receding:i/(stations.length-1)};
  }).filter(l=>l.x>0&&l.x<1672));
}
