// Artwork anchors only: a legible pole in the shared generic runway plate is
// not evidence of an installed or required obstruction light at KMEM.
export const obstructionPoles=[
  {x:276.5,y:471,d:1150}, {x:318.3,y:446.5,d:620}, {x:340.6,y:489,d:2080},
  {x:385.6,y:472,d:970}, {x:425.5,y:458,d:760},
  {x:1076.5,y:515,d:4350}, {x:1092.5,y:514,d:4050}, {x:1161.5,y:516,d:3950},
  {x:1203,y:501,d:2840}, {x:1257,y:506,d:2640}, {x:1298.5,y:503,d:2380},
  {x:1314,y:491.5,d:1770}, {x:1379.5,y:479.3,d:1130}, {x:1399.8,y:454,d:850},
  {x:1554.7,y:467,d:740}, {x:1604.5,y:467,d:810},
] as const;
type Pole={x:number;y:number;d:number};
type View={range:number;fog:boolean;wet:boolean;snow:boolean;darkness:number};
export function obstructionAppearance(p:Pole,view:View){
  const darkness=Math.max(0,Math.min(1,view.darkness));
  const transmission=Math.exp(-p.d/view.range);
  const haze=view.fog?1.45:view.wet||view.snow?1.16:1;
  const opacity=transmission*(.91+.09*darkness);
  if(opacity<.037)return null;
  const core=1.15+2.33*Math.exp(-p.d/1750);
  return {opacity,core,halo:core*(3.8+darkness*.65)*haze};
}

// Some night plates already have baked red bulbs; strengthen those exact
// pixels rather than adding a second core a few pixels away.
const photographed:Record<string,readonly (readonly [number,number]|null)[]>={
  "clear-night":[null,[325,449],null,[386,469],[430,458],null,null,[1155,507],[1203,500],[1257,504],[1299,501],[1313,491],null,[1401,453],[1560,469],[1606,464]],
  "fog-night":[null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null],
  "overcast-night":[null,[321,453],null,[387,476],[431,467],null,null,[1155,513],[1202,506],[1257,511],[1298,508],[1312,498],null,[1399,459],[1559,476],[1604,470]],
  "partly-cloudy-night":[null,null,[341,488],null,null,null,[1090,509],null,null,[1255,504],[1297,501],[1310,487],null,[1397,452],null,[1603,464]],
  "rain-night":[null,[325,451],null,[391,474],[430,462],null,null,null,[1202,501],[1257,506],[1298,502],[1313,493],null,[1401,454],[1559,470],[1605,464]],
  "snow-night":[null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null],
  "thunderstorm-night":[null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,[1602,466]],
};
export function obstructionAnchor(index:number,scene:string|undefined){
 const pole=obstructionPoles[index];
 const baked=scene?photographed[scene]?.[index]:null;
 return {x:baked?.[0]??pole.x,y:baked?.[1]??pole.y,baked:!!baked};
}
