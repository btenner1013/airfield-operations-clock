// All motion is evaluated at the display timestamp. A dropped frame never changes
// the age of a particle or leaves an old trail painted into the next frame.

const { cos, sin, min, max, exp, PI, sqrt } = Math;
const tau = PI * 2;
const unit = (x) => min(1, max(0, x));
const ease = (x) => { const p = unit(x); return p*p*(3-2*p); };
const lerp = (a, b, t) => a + (b-a)*t;

function randomSeries(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const colors = {
  gold: ["#ffac32","#fff0b2","#c05909"],
  pearl:["#ffefc5","#fffef2","#dd9345"],
  rose: ["#ff3069","#ffbdd1","#d10b40"],
  aqua: ["#2fcaff","#beffff","#005fea"],
  jade: ["#30efac","#d6ffcc","#007e65"],
  iris: ["#af78ff","#f6d6ff","#7020e8"],
  red:   ["#ff254b","#ffebee","#bf0026"],
  silver:["#e3eeff","#ffffff","#455f8e"],
  blue:  ["#467fff","#def8ff","#1632af"],
  coral:["#ff5138","#ffdbc3","#ec300e"],
};

const schemes= [
  ["rose","aqua","gold","iris"],
  ["jade","gold","rose","aqua"],
  ["aqua","coral","pearl","jade"],
  ["iris","jade","coral","rose"],
];
const julyPalettes= [
  ["red","blue","silver","blue","red","blue","silver","red","silver","silver"],
  ["blue","red","blue","silver","red","blue","red","silver","blue","red"],
  ["silver","silver","red","blue","red","blue","blue","red","silver","silver"],
  ["red","blue","silver","red","red","blue","blue","silver","silver","red"]
];
const accentPalettes= [
  ["aqua","coral","gold","rose"],
  ["rose","iris","jade","pearl"],
  ["gold","aqua","iris","coral"],
  ["coral","pearl","aqua","jade"]
];

const choreography= [
  ["chrysanthemum","peony","saturn","willow"],
  ["willow","saturn","chrysanthemum","palm"],
  ["saturn","willow","peony","chrysanthemum"],
  ["peony","chrysanthemum","palm","willow"],
];

// Four shorter satellite breaks leave space for the larger, longer tails.
const accents= [
  ["peony","palm","saturn","chrysanthemum"],
  ["saturn","peony","chrysanthemum","palm"],
  ["peony","willow","chrysanthemum","saturn"],
  ["chrysanthemum","peony","palm","willow"]
];
function sprite(color, haze) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const c = canvas.getContext("2d");
  if (!c) return canvas;
  const g = c.createRadialGradient(32,32,0,32,32,32);
  g.addColorStop(0, color + (haze ? "d0" : "ff"));
  g.addColorStop(.14, color + (haze ? "b0" : "9b"));
  g.addColorStop(.39, color + (haze ? "76" : "39"));
  g.addColorStop(.72, color + (haze ? "25" : "0b"));
  g.addColorStop(1, color + "00");
  c.fillStyle = g;
  c.fillRect(0,0,64,64);
  return canvas;
}

// Evenly sampled curves keep the year legible independent of browser fonts.
// After the initial point, each group of four supplies a control point and endpoint.
const numerals= {
  "0":[33,0, 1,0,1,50, 1,100,33,100, 65,100,65,50, 65,0,33,0],
  "1":[12,20, 32,8,37,0, 37,50,37,100],
  "2":[2,21, 9,0,33,0, 64,0,64,26, 64,42,46,58, 20,80,1,100, 32,100,67,100],
  "3":[2,12, 14,0,34,0, 63,0,63,24, 63,45,33,47, 66,48,66,72, 66,100,33,100, 11,100,0,85],
  "4":[52,100, 52,50,52,0, 30,29,0,69, 33,69,69,69],
  "5":[62,0, 33,0,9,0, 7,21,5,46, 19,39,33,39, 66,39,66,69, 66,100,32,100, 11,100,0,86],
  "6":[58,7, 51,0,37,0, 1,0,1,58, 1,100,34,100, 66,100,66,70, 66,42,37,42, 14,42,2,62],
  "7":[0,0, 33,0,67,0, 29,55,17,100],
  "8":[33,46, 3,42,3,23, 3,0,33,0, 63,0,63,23, 63,42,33,46, 0,51,0,73, 0,100,33,100, 66,100,66,73, 66,51,33,46],
  "9":[8,93, 15,100,29,100, 65,100,65,42, 65,0,32,0, 0,0,0,30, 0,58,29,58, 52,58,64,38],
};

function sparksForYear(year) {
  const rand = randomSeries(year);
  return [...String(year)].map(digit => {
    const path = numerals[digit] ?? numerals["0"];
    const dots= [];
    let x=path[0], y=path[1], carry=0;
    for (let i=2; i<path.length; i+=4) {
      const x0=x, y0=y;
      for (let j=1; j<=50; j++) {
        const u=j/50, v=1-u;
        const x1=v*v*x0+2*v*u*path[i]+u*u*path[i+2];
        const y1=v*v*y0+2*v*u*path[i+1]+u*u*path[i+3];
        carry += Math.hypot(x1-x,y1-y);
        x=x1; y=y1;
        if (carry<2.12) continue;
        carry-=2.12;
        dots.push({x:(x-33)/100,y:y/100-.5,p:rand()*tau,seed:rand(),side:rand()-.5});
      }
    }
    return dots;
  });
}

// A spherical shell has a dense outer rim and a few foreshortened stars
// crossing its center. The secondary break follows a different distribution.
function shell(kind, seed, small, accent) {
  const rand = randomSeries(seed);
  const ring=kind==="saturn", willow=kind==="willow", palm=kind==="palm";
  const count = accent ? (palm ? 15 : 44) : small ? 64 : ring ? 68 : palm ? 25 : willow ? 88 : 116;
  const inner = accent ? 9 : small ? 10 : ring ? 59 : 32;
  const tilt=rand()*.98-.49, a0=rand()*tau;
  return Array.from({length:count+inner}, (_,i) => {
    const core=i>=count;
    const z=rand()*2-1, planar=sqrt(max(0,1-z*z));
    const angle=a0+((ring||palm)&&!core?i*tau/count:i*2.399963)+(.5-rand())*(ring ? .022:.19);
    const outer=core? .41+.13*rand() : ring?1: willow ? .88+.24*rand():.92+.16*rand();
    const radius=outer*(ring&&!core?1:palm&&!core ? .79+.23*rand():planar);
    const x=cos(angle)*radius, y=sin(angle)*radius*(ring&&!core ? .61:1);
    return {
      dx:x*cos(tilt)-y*sin(tilt),dy:x*sin(tilt)+y*cos(tilt),
      delay:(core ? .115:0)+rand()*.039,
      life: (accent?1.65:small?1.98:willow?2.55:palm?2.11:core?1.48:2.05)*(.78+rand()*.32),
      phase:rand()*tau, glint:rand(), bend:(rand()-.5)*.21,
      speed:2.65+rand()*.74, core, hot:i%5===0, depth:.72+.28*rand()
    };
  });
}

export function createNewYearSky(ctx, year, night, midnight, july4=false) {
  const sprites = new Map();
  function glow(color, x,y,r,a,haze=false) {
    if (a<.004 || r<.1) return;
    const id=color+(haze?"h":"s");
    let tile=sprites.get(id);
    if (!tile) { tile=sprite(color,haze); sprites.set(id,tile); }
    ctx.globalAlpha=unit(a);
    ctx.drawImage(tile,x-r,y-r,2*r,2*r);
  }
  const numbers=july4 ? [] : sparksForYear(year);
  const volleys=choreography.map((types,v) => [...types,"willow","willow",...accents[v]].map((kind,i)=>({
    kind, sparks:shell(kind,year+3983*v+i*167,i>=4,i>=6)
  })));
  const smoke=night?"#727792":"#6a7a91";
  const white=july4?"#ffffff":"#fffbdc", gold=colors.gold[0];
  const strokes=Array.from({length:12},()=>[]);
  let scale=1;
  function spark(x,y,r,a,color){
    if(a<.03)return;
    ctx.globalAlpha=unit(a);
    ctx.fillStyle=color;
    ctx.fillRect(x-r,y-r,2*r,2*r);
  }
  function lift(x,y,base,drift,t,duration,c,fine=false){
    if(t<0||t>duration+1.52)return;
    const tip=unit(t/duration), travel=1-(1-tip)**1.52;
    const hx=x-drift*(1-travel)+drift*.18*sin(PI*tip);
    const hy=lerp(base,y,travel);
    const bright=min(1,tip*6)*(fine ? .72:1);
    const heat=night?c:july4?"#41559c":colors.gold[2];
    for(let i=0;i<=22;i++){
      const p=i/22,age=t-p*duration;
      if(age<0||age>1.52)continue;
      const u=1-(1-p)**1.52;
      const px=x-drift*(1-u)+drift*.18*sin(PI*p);
      const py=lerp(base,y,u);
      const w=(3.7+age*(5+3*(1-p)))*scale;
      glow(smoke,px+age*scale*(7+2*sin(i*1.35)),py-age*scale*4,w*1.65,(night ? .115:.17)*(1-age/1.52)**1.4*(fine ? .5:1),true);
    }
    if(t>=duration)return;
    const length=base-y;
    for(let i=1;i<=24;i++){
      const back=i*.0095;
      if(back>t)break;
      const u=(t-back)/duration, f=1-(1-u)**1.52;
      const px=x-drift*(1-f)+drift*.18*sin(PI*u);
      const py=base-length*f;
      const b=(1-i/25)**1.45*bright;
      const flicker=sin((t-back)*264.4+drift);
      if(i<12){
        glow(heat,px,py,scale*(8-i*.39),.47*b);
        spark(px,py,scale*1.17,b,white);
      }
      spark(px+flicker*i*scale*.31,py+i*scale*.34,scale*(.88+.6*flicker*flicker),b,c);
    }
    glow(heat,hx,hy,scale*19,bright*.83);
    glow(white,hx,hy,scale*6,bright);
    spark(hx,hy,scale*1.52,bright,white);
  }

  // A batch per trail brightness and color keeps canvas state changes bounded.
  function burst(x,y,r,age,style,v,idx) {
    if(age<0||age>2.86)return;
    const {kind,sparks}=volleys[v][idx];
    const willow=kind==="willow", palm=kind==="palm", ring=kind==="saturn";
    const small=idx>3;
    const [primary,highlight,shade]=colors[style];
    const hue=july4&&!night&&style==="blue"?"#294cff":primary;
    const secondary=july4?(style==="silver"?(v%2?"red":"blue"):"silver"):"gold";
    const second=style==="gold"?colors.pearl[0]:colors[secondary][0];
    const air=1-exp(-age*3.8);
    const flash=exp(-age*9);
    const fog=exp(-age*1.87);
    const span=small ? .76:1;
    if(!night)glow("#102439",x,y,r*(.83+air*.76),(.44*air+.13)*(1-ease((age-1)/1.47)),true);
    glow(hue,x,y,r*(.63+air*.81),(.42*flash+.21*fog)*span,true);
    for(let i=0;i<7;i++){
      const a=i*2.399+v, drift=air*r*(.08+i*.047);
      const sx=x+cos(a)*drift+age*scale*6,sy=y+sin(a)*drift-age*scale*4;
      glow(i%3===0?hue:smoke,sx,sy,(.22+.16*age)*r,(night ? .165:.21)*fog,true);
    }
    glow(hue,x,y,r*.49,flash*.93);
    glow(white,x,y,r*.29,flash);
    for(const list of strokes)list.length=0;
    const gravity=(willow ? .146:palm ? .118:.104)*r;
    for(const p of sparks){
      const a=age-p.delay;
      if(a<=0||a>=p.life)continue;
      const f=a/p.life;
      const twinkle=.5+.5*sin(p.phase+18*a+8*p.glint*a);
      const power=(1-ease((f-.46)/.54))*(1-.22*f)*p.depth;
      const flick=(.98-.43*ease((f-.33)/.45)*(1-twinkle));
      const alpha=power*flick;
      if(alpha<.021)continue;
      const tail=min(a,(p.core ? .166:willow ? .57:palm ? .42:ring ? .154:kind==="peony" ? .197:.311)*(.62+p.glint*.68));
      const u=1-exp(-a*p.speed);
      const u0=1-exp(-(a-tail)*p.speed);
      const bend=p.bend*r;
      const vx=p.dx*r,vy=p.dy*r;
      const dx=6*scale;
      const px=x+vx*u+bend*u*u+dx*a;
      const py=y+vy*u+gravity*a*a;
      const prev=a-tail;
      const tx=x+vx*u0+bend*u0*u0+dx*prev;
      const ty=y+vy*u0+gravity*prev*prev;
      const family=p.core||p.hot?1:0;
      const color=family?second:hue;
      const hot=p.hot||p.glint>.79;
      const level=alpha<.24?0:alpha<.56?1:2;
      const bin=family*3+level;
      const mid=a-tail*.47, um=1-exp(-mid*p.speed);
      const mx=x+vx*um+bend*um*um+dx*mid,my=y+vy*um+gravity*mid*mid;
      strokes[bin].push(tx,ty,mx,my);
      strokes[6+bin].push(mx,my,px,py);
      const pointScale=scale*(small ? .94:1)*(hot?1.31:1.09);
      if(!night)glow(family?colors[secondary][2]:shade,px,py,pointScale*5.9,alpha*.92);
      glow(color,px,py,pointScale*(hot?11.6:8.4),alpha*(night ? .94:.75));
      spark(px,py,pointScale*(.85+.52*twinkle),alpha*1.22,hot?white:family?colors[secondary][1]:highlight);
      if((willow||palm||p.glint>.66)&&a>.08){
        const density=willow||palm?6:3;
        for(let j=1;j<=density;j++){
          const q=j/(density+1),time=a-(tail+.19)*q;
          if(time<=0)continue;
          const b=1-exp(-time*p.speed);
          const glint=.5+.5*cos(p.phase+j*13.48+a*17);
          const ex=x+vx*b+bend*b*b+dx*time+q*scale*3*sin(j*2.45+p.phase);
          const ey=y+vy*b+gravity*time*time+gravity*q*q*.115;
          spark(ex,ey,pointScale*(.47+.58*glint),alpha*(1-.56*q)*glint,glint>.8?white:color);
        }
      }
    }
    for(let i=0;i<strokes.length;i++){
      const list=strokes[i];if(!list.length)continue;
      const family=(i%6)>=3;
      const level=[.135,.42,.84][i%3];
      const opacity=level*(i<6 ? .44:.94);
      ctx.beginPath();
      for(let j=0;j<list.length;j+=4){ctx.moveTo(list[j],list[j+1]);ctx.lineTo(list[j+2],list[j+3]);}
      const width=scale*(i<6 ? .94:1.48)*(palm?1.58:small ? .85:1)*(night?1:1.16);
      ctx.strokeStyle=night?(family?second:hue):(family?colors[secondary][2]:shade);
      ctx.lineWidth=width*(night?3.25:2.68);ctx.globalAlpha=opacity*(night ? .23:.68);ctx.stroke();
      ctx.lineWidth=width;ctx.strokeStyle=family?second:hue;ctx.globalAlpha=opacity;ctx.stroke();
    }
  }

  function finale(center,y,size,t,base) {
    if(t<-.76||t>3.57)return;
    const point=max(.85,size*.0168);
    for(let i=0;i<numbers.length;i++){
      const cx=center+size*(i-1.5)*.965;
      const a=t-i*.071;
      lift(cx,y,base,size*(i-1.5)*.66,a+.69,.69,gold,true);
      if(a<=0||a>3.28)continue;
      const flare=exp(-a*8);
      const opacity=ease(a*5)*(1-ease((a-2.13)/1.11));
      const spread=1-(1-unit(a/.55))**3;
      const fall=max(0,a-1.94);
      if(!night)glow("#1d1420",cx,y,size*1.03,.60*opacity,true);
      glow(gold,cx,y,size*(.51+.38*spread),.21*opacity+.59*flare,true);
      glow(white,cx,y,size*.44,flare);
      // Each ascending shell breaks into a ring of hot fragments around its digit.
      // A second break sends the strokes outward before the next volley peaks.
      if(a<1.29){
        const air=1-exp(-3.95*a);
        for(let j=0;j<31;j++){
          const u=j*2.399963+i*.79;
          const ray=size*(.50+.29*(.5+.5*cos(u*9.37)));
          const start=max(0,a-.105-.06*sin(u*7.7));
          const reach=ray*air, tail=ray*(1-exp(-3.95*start));
          const h=cos(u),v=sin(u);
          const x=cx+h*reach, ry=y+v*reach+size*.17*a*a;
          const light=(1-ease((a-.12)/.96))*(.69+.25*sin(17*a+u));
          if(light<.012)continue;
          ctx.beginPath();ctx.moveTo(cx+h*tail,y+v*tail+size*.17*start*start);ctx.lineTo(x,ry);
          ctx.lineWidth=point*.84;ctx.globalAlpha=light*.8;ctx.strokeStyle=j%4?gold:white;ctx.stroke();
          glow(gold,x,ry,point*5,light);
          spark(x,ry,point*.79,light,white);
        }
      }
      for(const dot of numbers[i]){
        const {p,seed,side}=dot;
        const drift=max(0,fall-.37*seed);
        const flicker=.5+.5*sin(p+7.4*t+seed*8*t);
        const scatter=(1-spread)*size*.22;
        const release=(1-exp(-drift*3.4))*(.33+.58*seed);
        const px=cx+size*(dot.x*spread+side*.035+sin(t*4+p)*.004+drift*side*.32+release*(dot.x*1.42+.32*cos(p)))+scatter*cos(p);
        const py=y+size*(dot.y*spread+(seed-.5)*.032+drift*drift*(.16+seed*.39)+release*(dot.y*1.07+.31*sin(p)))+scatter*sin(p);
        const alpha=opacity*(.67+.33*flicker)*(1-ease(drift*.81));
        if(!night)glow("#592006",px,py,point*4.2,alpha*.94);
        glow(seed<.42?"#ff8118":"#ffd354",px,py,point*(4.2+flicker*2.1),alpha);
        spark(px,py,point*(.64+.59*flicker),alpha*(night?1.27:1.4),seed<.27?"#ffb431":"#ffed9d");
        if(flicker>.785)glow(white,px,py,point*2.4,alpha);
        if(seed>.92&&flicker>.865){
          const shine=alpha*ease((flicker-.865)/.135);
          glow(white,px,py,point*7,shine*.82);
          ctx.globalAlpha=shine*.86;
          ctx.fillStyle=white;
          ctx.fillRect(px-point*3.2,py-point*.21,point*6.4,point*.42);
          ctx.fillRect(px-point*.21,py-point*4.4,point*.42,point*8.8);
        }
        if(seed>.75&&fall>0){
          spark(px+side*fall*size*.14,py+fall*size*seed*.19,point*.55,alpha*flicker,white);
        }
      }
    }
  }

  // Each star opens out of one comet. Art is made of moving embers, without
  // a text layer. A silver rim keeps blue sparks visible on a bright sky.
  const stars = july4 ? Array.from({length:3},(_,i)=>{
    const random=randomSeries(2271+i);
    const corners=Array.from({length:10},(_,k)=>{
      const a=k*PI/5-PI/2, length=k%2===0?1:.411;
      return {x:cos(a)*length,y:sin(a)*length};
    });
    return Array.from({length:i===1?164:114},(_,k)=>{
      const n=k*10/(i===1?164:114),j=Math.floor(n);
      const a=corners[j],b=corners[(j+1)%10];
      return {x:lerp(a.x,b.x,n-j),y:lerp(a.y,b.y,n-j),
        phase:random()*tau,heat:random(),speed:.75+.48*random()};
    });
  }):[];
  function salute(center,y,size,t,base,variant){
    if(t<-.76||t>3.55)return;
    const glowSize=max(.88,size*.016);
    for(let i=0;i<stars.length;i++){
      const side=i-1;
      const a=t-(side? .165:0);
      const cx=center+size*side*1.16,cy=y+(side ? .085:.015)*size;
      const r=size*(side ? .46:.68);
      const key=side===0?"silver":side<0?"red":"blue";
      const [color,light,shadow]=colors[key];
      lift(cx,cy,base,side*size*.76,a+.69,.69,color,true);
      if(a<=0||a>3.26)continue;
      const spread=1-(1-unit(a/.62))**3;
      const flare=exp(-a*7);
      const brightness=ease(a*6)*(1-ease((a-2.01)/1.19));
      if(!night)glow("#071733",cx,cy,r*1.6,.56*brightness,true);
      glow(color,cx,cy,r*1.49,(.29*brightness+.54*flare),true);
      glow(white,cx,cy,r*.81,flare);
      // A second, circular burst expands beyond the points of the star.
      const n=side?21:39;
      for(let j=0;j<n;j++){
        const angle=tau*j/n+.11*variant;
        const dr=r*(1.27+.18*sin(j*16.3));
        const rad=dr*(1-exp(-3.85*a)),tail=dr*(1-exp(-3.85*max(0,a-.16)));
        const hf=1-ease((a-.27)/1.08);
        if(hf<.01)break;
        const u=cos(angle),v=sin(angle);
        const x=cx+u*rad,yy=cy+v*rad+r*.15*a*a;
        ctx.globalAlpha=hf*.88;ctx.strokeStyle=j%3?color:white;ctx.lineWidth=glowSize;
        ctx.beginPath();ctx.moveTo(cx+u*tail,cy+v*tail+r*.15*max(0,a-.16)**2);ctx.lineTo(x,yy);ctx.stroke();
        glow(color,x,yy,glowSize*6,hf*.73);
        spark(x,yy,glowSize,hf,white);
      }
      for(const dot of stars[i]){
        const u=dot.phase;
        const fall=max(0,a-1.86-.265*dot.heat);
        const fly=(1-exp(-3.2*fall))*r*dot.speed;
        const flicker=.5+.5*cos(11*a*dot.speed+u);
        const jitter=(.019+.2*(1-spread))*r;
        const x=cx+r*dot.x*spread+cos(u)*jitter+fly*(dot.x*.42+cos(u)*.65);
        const py=cy+r*dot.y*spread+sin(u)*jitter+fly*(dot.y*.35+sin(u)*.62)+r*.75*fall*fall;
        const alpha=brightness*(.69+.31*flicker);
        const core=glowSize*(.91+.42*flicker);
        if(!night)glow(shadow,x,py,core*4.8,alpha);
        glow(color,x,py,core*5.44,alpha);
        spark(x,py,core,alpha*1.28,dot.heat>.48?light:color);
        if(dot.heat>.8)glow(white,x,py,core*3.13,alpha*flicker);
      }
    }
  }

  return function draw(frame,seconds,cycle) {
    if(seconds<0||seconds>7.05)return;
    const {width:w,height:h,top,bottom,right,base,yearHeight,yearY}=frame;
    const band=max(40,bottom-top), y=top+band*.50;
    const narrow=w<720 || h>w;
    scale=max(.68,min(1.75,w/1680,h/905));
    const r=max(12,min(w*.089,h*.132,band*.78,(y-.132*band-3)/1.35));
    const left=max(w*.16,r*1.18);
    const east=min(w*.815,right-r*.84);
    const span=max(w*.36,east-left);
    const center=w*.5;
    const variation=cycle%4;
    const palette=schemes[variation], flip=cycle%2===1;
    const x=(fraction)=>left+span*(flip?1-fraction:fraction);
    const events=[
      [0, -.045, 1.04, 0, .858],
      [1, .02, .91, .42, .889],
      [.36, -.132, .80, .96, .933],
      [.715,.048,1.01,1.442,.86],
      [.021,.065,.88,2.907,.832],
      [.993,.03,.86,3.07,.819],
      // Additional paired shells fit between the original six launches.
      [.172, .125,.59,.765,.736],
      [.895,-.121,.62,1.96,.773],
      [.205,-.10,.63,2.493,.767],
      [.76, .117,.57,3.756,.744],
    ];
    ctx.save();
    ctx.lineCap="round";
    for(let i=0;i<events.length;i++){
      const [f,height,size,start,delay]=events[i];
      const small=i>3;
      let at=x(f);
      // Keep the last two small bursts to either side of the numerals.
      if(i===8||i===9){
        const leftSide=(i===8)!==flip;
        at=leftSide?min(center-2.39*yearHeight,left+span*.209):max(center+2.31*yearHeight,east-span*.14);
        at=max(.08*w,min(right-.62*r,at));
      }
      const level=y+height*band;
      const hue=july4?julyPalettes[variation][i]:i>=6?accentPalettes[variation][i-6]:
        small?(midnight&&i===4?"pearl":!night&&i===5?"rose":"gold"):palette[i];
      const elapsed=seconds-start;
      const drift=(at-w*.441)*.17+r*.099*sin(4.8*i+cycle*.91);
      lift(at,level,base,drift,elapsed,delay,colors[hue][0],small);
      burst(at,level,r*size*(midnight?1.064:1),elapsed-delay,hue,variation,i);
    }
    if((midnight||july4)&&!narrow){
      for(let j=0;j<5;j++){
        const side=j-2;
        lift(left+span*(.5+side*.194),y+band*(.07+Math.abs(side)*.065),base,
          side*span*.159,seconds-2.38-Math.abs(side)*.057,.878,july4?colors[side<0?"red":side>0?"blue":"silver"][0]:colors.pearl[0],true);
      }
    }
    if(july4)salute(center,yearY,yearHeight,seconds-3.476,base,variation);
    else finale(center,yearY,yearHeight,seconds-3.476,base);
    ctx.restore();
  };
}
