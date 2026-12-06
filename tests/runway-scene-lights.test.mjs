import {test} from 'node:test';
import assert from 'node:assert/strict';
import {edgeDistanceContrast,runwayPattern,runwayLampPosition,runwayLampProfile,modelRunwayFt,screenLamps} from '../app/runwaySceneLights.ts';
test('edge spacing, caution colors and directional end/threshold cues',()=>{
 const lamps=runwayPattern(modelRunwayFt);
 const edges=lamps.filter(l=>l.kind==='edge'&&l.cross===1);
 assert.equal(edges[1].distance-edges[0].distance,200);
 assert.ok(edges.every(l=>l.color===(l.distance>=8_000?'amber':'white')));
 assert.ok(edges.every(r=>lamps.some(l=>l.kind==='edge'&&l.cross===-1&&l.distance===r.distance&&l.color===r.color)));
 assert.ok(lamps.filter(l=>l.kind==='threshold').every(l=>l.color==='green'));
 assert.ok(lamps.filter(l=>l.kind==='end').every(l=>l.color==='red'));
 assert.ok(screenLamps.every(l=>l.kind!=='threshold'));
 const short=runwayPattern(3_000).filter(l=>l.kind==='edge');
 assert.ok(short.every(l=>l.color===(l.distance>=1_500?'amber':'white')));
});
test('centerline spacing and color segments do not change with weather',()=>{
 const center=runwayPattern(modelRunwayFt).filter(l=>l.kind==='center');
 assert.equal(center[0].distance,75);
 assert.ok(center.slice(1).every((l,i)=>l.distance-center[i].distance===50));
 assert.ok(center.filter(l=>l.distance<7_000).every(l=>l.color==='white'));
 const mixed=center.filter(l=>l.distance>=7_000&&l.distance<9_000);
 assert.ok(mixed.slice(1).every((l,i)=>l.color!==mixed[i].color));
 assert.ok(center.filter(l=>l.distance>=9_000).every(l=>l.color==='red'));
 assert.ok(!runwayPattern(modelRunwayFt,false).some(l=>l.kind==='center'));
 const [near,far]=[center[0],center.at(-1)].map(runwayLampPosition);
 assert.equal(near.x,far.x);assert.ok(near.y>far.y);
});
test('only near lights survive dense fog; rain alone adds wet reflection; clear day does not activate overlay',()=>{
 const day={night:0,foggy:false,wet:false,snow:false,vis:10,intensity:'moderate'};
 const night=runwayLampProfile({...day,night:1});
 const fog=runwayLampProfile({...day,foggy:true,vis:.125});
 const rain=runwayLampProfile({...day,wet:true,vis:3});
 const snow=runwayLampProfile({...day,snow:true,vis:1});
 assert.equal(runwayLampProfile(day),null);assert.ok(night.range>rain.range&&rain.range>snow.range&&snow.range>fog.range);
 assert.ok(fog.bloom>rain.bloom);assert.ok(rain.wet);assert.ok(!snow.wet);
});

test('TDZ is optional and prints symmetrical steady white triples every 100 ft',()=>{
 const plain=runwayPattern(modelRunwayFt);
 assert.ok(!plain.some(l=>l.kind==='tdz'));
 const lamps=runwayPattern(modelRunwayFt,true,true).filter(l=>l.kind==='tdz');
 assert.equal(lamps.length,180);
 assert.equal(lamps[0].distance,100);assert.equal(lamps.at(-1).distance,3000);
 for(let d=100;d<=3000;d+=100){
  const pair=lamps.filter(l=>l.distance===d);
  assert.equal(pair.length,6);
  assert.ok(pair.every(l=>l.color==='white'&&pair.some(r=>r.cross===-l.cross)));
  assert.deepEqual(pair.filter(l=>l.cross>0).map(l=>Math.round(l.cross*75)),[36,41,46]);
 }
 assert.equal(runwayPattern(3200,true,true).filter(l=>l.kind==='tdz').at(-1).distance,1600);
});

test('clock light rules: quiet VFR day off, verified non-VFR day on, VFR phenomena on, night unconditional',()=>{
 const day={night:0,nightActive:false,foggy:false,wet:false,snow:false,vis:8,intensity:'moderate'};
 for(const category of ['VFR','UNAVAILABLE'])assert.equal(runwayLampProfile({...day,category}),null);
 for(const category of ['MVFR','IFR','LIFR'])assert.equal(runwayLampProfile({...day,category}).mode,'non-vfr');
 assert.equal(runwayLampProfile({...day,category:'VFR',observedWeather:true}).mode,'weather');
 assert.equal(runwayLampProfile({...day,category:'VFR',wet:true}).mode,'rain');
 assert.equal(runwayLampProfile({...day,category:'UNAVAILABLE',nightActive:true}).mode,'night');
});

test('TDZ center lamps converge through the nearest painted pair and use the image cover crop',async()=>{
 const {runwayArtCrop}=await import('../app/runwaySceneLights.ts');
 for(const [w,h] of [[1920,1080],[1536,864],[1440,900],[390,840],[2560,1080]]){
  for(const anchor of [.5,.62]){
   const crop=runwayArtCrop(w,h,anchor);
   for(const [side,paintX] of [[-1,708],[1,967]]){
    const lamp=runwayLampPosition({kind:'tdz',distance:3000,cross:side*41/75,color:'white'});
    const onPaint=839+(lamp.x-839)*(578-535)/(lamp.y-535);
    assert.ok(Math.abs(onPaint-paintX)<.001);
    assert.ok(Math.abs((lamp.x-crop.x)*crop.scale-(paintX-crop.x)*crop.scale)<8);
   }
  }
 }
});


test('distant edge cores gain contrast without adding lights or changing fog, rain, and snow',()=>{
 const day={night:0,nightActive:false,category:'MVFR',foggy:false,wet:false,snow:false,vis:8,intensity:'moderate'};
 const normal=runwayLampProfile(day);
 const edge=screenLamps.filter(l=>l.kind==='edge'&&l.cross===1);
 assert.equal(edge.at(-1).distance,9900);
 assert.equal(edgeDistanceContrast(edge.at(-1),normal),1);
 assert.equal(edgeDistanceContrast(edge.find(l=>l.distance===4300),normal),0);
 assert.equal(edgeDistanceContrast(lampAt(6000),normal)>0,true);
 function lampAt(d){return edge.find(l=>l.distance>=d);}
 assert.ok(screenLamps.filter(l=>l.kind!=='edge').every(l=>edgeDistanceContrast(l,normal)===0));
 for(const adverse of [{foggy:true,vis:.25},{wet:true},{snow:true},{vis:3}])
  assert.equal(edgeDistanceContrast(edge.at(-1),runwayLampProfile({...day,...adverse})),0);
});


test('far-end artwork lines the terminal amber pairs up with the red end row',()=>{
 const end=screenLamps.filter(l=>l.kind==='end').map(runwayLampPosition);
 assert.ok(end.every(l=>Math.abs(l.y-539)<.001));
 const right=screenLamps.filter(l=>l.kind==='edge'&&l.cross===1).map(runwayLampPosition);
 assert.ok(right.slice(1).every((lamp,i)=>lamp.y<right[i].y&&lamp.x<right[i].x));
 assert.ok(right.at(-1).y>539&&right.at(-1).y<539.2);
 assert.ok(Math.abs(right.at(-1).x-end.at(-1).x)<1);
 const near=runwayLampPosition({kind:'edge',distance:2900,cross:1,color:'white'});
 assert.equal(near.y,535+146000/(2900+290));
 const tdz=runwayLampPosition({kind:'tdz',distance:3000,cross:-41/75,color:'white'});
 assert.equal(tdz.y,535+146000/(3000+290));
});

test('obstruction markers keep artwork anchors and fade by distance, darkness and obscuration',async()=>{
 const {obstructionPoles,obstructionAppearance}=await import('../app/obstructionSceneLights.ts');
 assert.equal(obstructionPoles.length,16);
 assert.equal(new Set(obstructionPoles.map(p=>p.x)).size,16);
 const sorted=[...obstructionPoles].sort((l,r)=>l.d-r.d);
 const night={range:12000,darkness:1,fog:false,wet:false,snow:false};
 const near=obstructionAppearance(sorted[0],night),far=obstructionAppearance(sorted.at(-1),night);
 assert.ok(near.opacity>far.opacity&&near.core>far.core);
 const fog={...night,range:500,fog:true};
 const fogNear=obstructionAppearance(sorted[0],fog);
 assert.ok(fogNear.opacity<near.opacity&&fogNear.halo>near.halo);
 assert.equal(obstructionAppearance(sorted.at(-1),fog),null);
 const day=obstructionAppearance(sorted[0],{...night,darkness:0});
 assert.ok(day.opacity<near.opacity);
 assert.ok(day.opacity>.7&&day.halo>day.core*3);
});

test('new touchdown-only layout is paired, anchored to clear-night artwork, and discrete', async()=>{
 const {touchdownSceneBars,touchdownSceneAppearance}=await import('../app/touchdownSceneLights.ts');
 const b=touchdownSceneBars('clear-night');
 assert.equal(b.length,20);
 assert.deepEqual(b.slice(0,2).map(l=>[l.x,l.y]),[[708.5,578.5],[970,578.5]]);
 assert.ok(b.every(l=>l.bulbs.length===5&&l.bulbs[2]===l.x));
 assert.equal(b.reduce((n,l)=>n+l.bulbs.length,0),100);
 assert.deepEqual(b.slice(12,14).map(l=>[l.x,l.y]),[[786,555],[891,555]]);
 assert.deepEqual(b.slice(-2).map(l=>[l.x,l.y]),[[812,545.5],[863,545.5]]);
 assert.ok(b.every(l=>l.bulbs[1]-l.bulbs[0]>2*l.radius));
 assert.ok(b.filter(l=>l.side===1).every((l,i)=>l.y===b[i*2+1].y&&l.bulbs[4]<b[i*2+1].bulbs[0]));
 assert.ok(b.slice(2).every((l,i)=>l.y<b[i].y&&l.radius<b[i].radius));
 assert.equal(touchdownSceneBars('snow-night')[0].y,561);
 assert.ok(touchdownSceneAppearance(.9,650,false,true,false).opacity<touchdownSceneAppearance(.1,650,false,true,false).opacity);
 assert.equal(touchdownSceneAppearance(0,12000,false,false,false).opacity,1);
});

test('foreground rows add five lights per side ahead of the nearest registered paint',async()=>{
 const {foregroundTouchdownBars,touchdownSceneBars,daytimeEdgeLamps,showsDaytimeEdgeLights}=await import('../app/touchdownSceneLights.ts');
 const foreground=foregroundTouchdownBars('rain-day'), existing=touchdownSceneBars('rain-day');
 assert.equal(foreground.length,6);
 assert.ok(foreground.every(l=>l.y>existing[0].y&&l.bulbs.length===5));
 assert.deepEqual(foreground.filter(b=>b.side===1).map(b=>b.y),[607,597,583]);
 for(const scene of ['clear-day','overcast-day','rain-day','snow-day','fog-day','sunrise','sunset'])assert.equal(showsDaytimeEdgeLights(scene),true);
 for(const scene of ['clear-night','overcast-night','rain-night','fog-night',undefined])assert.equal(showsDaytimeEdgeLights(scene),false);
 const edge=daytimeEdgeLamps();
 assert.equal(edge.length,28);
 assert.ok(edge.every((l,i)=>l.y===edge[i^(1)].y&&Math.abs(l.x+edge[i^1].x-1678)<.001));
});

test('night glow only enhances unique registered light pixels on matching night plates', async()=>{
 const {nightRunwayArtworkLights}=await import('../app/nightRunwayArtworkLights.ts');
 for(const scene of ['clear','partly-cloudy','overcast','rain','fog','snow','thunderstorm']){
  assert.equal(nightRunwayArtworkLights(scene+'-day').length,0);
  const lamps=nightRunwayArtworkLights(scene+'-night');
  assert.ok(lamps.length>=10);
  assert.equal(new Set(lamps.map(([x,y])=>x+':'+y)).size, lamps.length);
  assert.ok(lamps.every(([x,y,r,t])=>x>=0&&x<1672&&y>=526&&y<=855&&r>0&&r<=3.3&&['w','a','r'].includes(t)));
 }
 assert.equal(nightRunwayArtworkLights().length,0);
});

test('observed visibility shortens reach without canceling stronger foreground lamp optics',async()=>{
 const {touchdownSceneAppearance}=await import('../app/touchdownSceneLights.ts');
 const base={night:1,nightActive:true,category:'IFR',foggy:false,wet:false,snow:false,intensity:'moderate'};
 const clear=runwayLampProfile({...base,vis:10}), low=runwayLampProfile({...base,vis:.25});
 assert.ok(low.range<clear.range);
 assert.ok(low.lampCoreScale>1&&low.lampHaloScale>1);
 const near=touchdownSceneAppearance(0,low.range,false,false,false);
 const far=touchdownSceneAppearance(.9,low.range,false,false,false);
 assert.ok(near.opacity>.70&&far.opacity<near.opacity*.25);
 const rain=runwayLampProfile({...base,wet:true,intensity:'heavy',vis:1.75});
 assert.ok(rain.lampHaloScale>clear.lampHaloScale);
 assert.ok(rain.range<clear.range);
 assert.ok(runwayLampProfile({...base,vis:0}).range<low.range);
})

test('projected centerline follows the artwork and retains white and far-end red fixtures', async()=>{
 const {daytimeCenterlineLamps}=await import('../app/runwaySceneLights.ts');
 for(const scene of ['clear-day','overcast-day','rain-day','thunderstorm-day','fog-day']){
  const lights=daytimeCenterlineLamps(scene)
  assert.ok(lights.length>35);
  assert.equal(lights[0].color,'white');
  assert.ok(lights.some(l=>l.color==='red'));
  assert.ok(lights.every((l,i)=>l.x>=839&&l.x<847&&l.y>=539&&l.y<=941&&(!i||lights[i-1].y-l.y>=1.35)));
  assert.ok(lights.every(l=>l.distance<7000?l.color==='white':l.distance<9000||l.color==='red'));
 }
});
