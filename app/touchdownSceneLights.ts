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
  const transmission=wet||fog||snow?Math.exp(-(220+1800*receding)/range):1;
  return {opacity:(1-.60*receding)*transmission,haloScale:fog?3.45:wet||snow?2.75:1.95};
}
