// Visual register for the generic wallpaper, not a surveyed KMEM installation.
const paintedBars=[[578.5,708.5,970],[555,786,891],[545.5,812,863]] as const;
const paintShift:Record<string,number>={
  "overcast-night":5.5,"rain-night":-1,"snow-night":-17.5,
  "fog-day":-.5,"thunderstorm-day":7,
};
export function touchdownSceneBars(scene?:string){
  const shift=scene?paintShift[scene]??0:0;
  return Array.from({length:10},(_,i)=>{
    const t=i/9, receding=t/(.67+.33*t), y=578.5-33*receding;
    const [near,far]=y>=555?[paintedBars[0],paintedBars[1]]:[paintedBars[1],paintedBars[2]];
    const u=(near[0]-y)/(near[0]-far[0]);
    const spread=5.8-3.9*receding, radius=1.55-.90*receding;
    return ([1,2] as const).map(side=>{
      const x=near[side]+(far[side]-near[side])*u;
      return {i,side,y:y+shift,x,radius,receding,bulbs:[x-spread,x,x+spread]};
    });
  }).flat();
}
export function touchdownSceneAppearance(receding:number,range:number,wet:boolean,fog:boolean,snow:boolean){
  const transmission=wet||fog||snow?Math.exp(-(220+1800*receding)/range):1;
  return {opacity:(1-.60*receding)*transmission,haloScale:fog?3.65:wet||snow?2.95:2.55};
}
