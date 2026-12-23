// Logical coordinates for the 476 x 130 flyby. Only the complete team is reflected.
const artPaths = new Map<string,Path2D>();
function artPath(d:string){
  let p=artPaths.get(d);
  if(!p){ p=new Path2D(d); artPaths.set(d,p); }
  return p;
}
function sledPose(t:number){
  return {y:2.6*Math.sin(2.55*t)+1.5*Math.sin(1.1*t), a:.033*Math.sin(2.4*t-.6)};
}
export function santaSackAnchor(t:number,direction:1|-1){
  const {y,a}=sledPose(t);
  return {x:(direction===1?8:468)+direction*(25*Math.cos(a)+21*Math.sin(a)),y:61+y+25*Math.sin(a)-21*Math.cos(a)};
}

export function drawSleighTeam(ctx:CanvasRenderingContext2D,x:number,y:number,scale:number,direction:1|-1,t:number) {
  const {sin,cos,PI}=Math;
  const ink="#341e2b", tan="#f9c67c", gold="#ffce5e", snow="#fff9e4";
  type Paint=string|CanvasGradient;
  function path(d:string,fill:Paint|null,stroke?:Paint,width=1.45){
    const p=artPath(d);
    if(fill){ctx.fillStyle=fill;ctx.fill(p);}
    if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke(p);}
  }
  function line(c:Paint,w:number,...p:number[]){
    ctx.beginPath();ctx.moveTo(p[0],p[1]);
    for(let i=2;i<p.length;i+=2)ctx.lineTo(p[i],p[i+1]);
    ctx.strokeStyle=c;ctx.lineWidth=w;ctx.stroke();
  }
  function oval(x:number,y:number,rx:number,ry:number,c:Paint,a=0){
    ctx.beginPath();ctx.ellipse(x,y,rx,ry,a,0,2*PI);ctx.fillStyle=c;ctx.fill();
  }
  function grad(top:number,bottom:number,...tones:string[]){
    const g=ctx.createLinearGradient(0,top,0,bottom);
    tones.forEach((color,i)=>g.addColorStop(i/(tones.length-1),color));return g;
  }
  function halo(x:number,y:number,r:number,red=false){
    const g=ctx.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,red?'#ff2649ec':'#ffe397df');g.addColorStop(.3,red?'#ff172b88':'#fba73767');
    g.addColorStop(1,red?'#ff092400':'#ffc02c00');oval(x,y,r,r,g);
  }
  function twinkle(x:number,y:number,r:number,c:string){
    ctx.save();ctx.translate(x,y);ctx.scale(r,r);
    path('M0 -1 Q.08 -.08 .75 0 Q.08 .08 0 1 Q-.08 .08 -.75 0 Q-.08 -.08 0 -1Z',c);ctx.restore();
  }
  function parcel(x:number,y:number,a:number,c:string){
    ctx.save();ctx.translate(x,y);ctx.rotate(a);
    path('M-7 0H7V-13H-7Z',c,ink,1);line(gold,2,0,0,0,-13);line(gold,1.65,-7,-10,7,-10);
    path('M0 -13C-9 -12 -5 -22 0 -13C6 -21 9 -12 0 -13',null,gold,1.35);ctx.restore();
  }
  const metal=grad(3,49,'#fff7c2','#f0a13b','#a64b1b','#ffe98c');
  function sled(){
    // Curved runner, brass struts, and the load of parcels.
    path('M24 26 Q42 48 27 51 M90 28 Q82 45 98 47',null,ink,6);
    path('M24 26 Q42 48 27 51 M90 28 Q82 45 98 47',null,metal,3.65);
    const runner='M7 47 Q25 56 80 51 C107 49 125 38 122 30 Q119 23 114 29 Q111 33 116 34';
    path(runner,null,ink,6.7);path(runner,null,'#e58c24',4.1);
    path('M8 46 Q25 55 80 50 C105 48 125 36 121 29 Q118 24 115 29',null,'#fff1a3',1.85);
    path('M7 12 Q0 -9 21 -17 Q11 -23 17 -26 L27 -24 Q39 -27 36 -19 L31 -16 Q54 -14 52 12Z',grad(-24,14,'#4bb581','#12634e','#133441'),ink,1.8);
    path('M17 -16L32 -16M22 -16Q17 -14 14 -7',null,gold,1.8);
    parcel(42,-8,.17,'#a53b7a');parcel(22,6,-.24,'#249eb9');parcel(36,7,.14,'#df3e29');
    // Santa's head, hat and waving hand have separate pivots.
    ctx.save();ctx.translate(76,0);ctx.rotate(.059*sin(3*t));
    path('M-26 15 Q-30 -12 -12 -18 Q13 -26 26 8 L24 17Z',grad(-19,18,'#ff6447','#de172c','#860a2e'),ink,1.7);
    path('M-22 5 Q-5 11 15 7',null,'#46182a',5.8);
    ctx.save();ctx.translate(-15,-6);ctx.rotate(-.46+.28*sin(6.2*t));
    line(ink,13,0,1,0,-21);line('#e82637',10.1,0,1,0,-21);
    oval(0,-27,6.4,7.9,ink);oval(0,-27,5.55,7,'#164941');oval(5,-26,2.9,3.8,'#186b58',.45);
    line(snow,5.7,-4.5,-20,4.2,-20);ctx.restore();
    ctx.save();ctx.translate(2,-25);ctx.rotate(.103*sin(3.36*t)-.04);
    path('M-12 -4 Q-10 -14 3 -12 Q15 -13 14 2 Q19 5 15 11 L-8 10 Q-16 8 -12 -4Z','#ffc3a0',ink,1.6);
    path('M-14 -5 C-21 3 -15 14 -9 16 C-8 22 0 22 3 20 Q9 23 13 17 Q21 17 20 10 Q23 6 15 5 Q9 9 4 6 Q-7 10 -8 -5Z',grad(0,22,'#fffdf1','#fff9de','#b8cfe4'),ink,1.25);
    oval(10,7,4.9,3,'#68263b');oval(11,8,2.7,1.6,'#de6b6c');
    oval(5,4,6,2.6,snow,-.28);oval(15,4,4.4,2.3,snow,.46);
    oval(5,-2,1.55,2,ink);oval(5.55,-2.5,.58,.64,'#fff');oval(-1,1,3.8,2.1,'#fd8577');
    path('M1 -5 Q5 -8 8 -6',null,snow,2.35);
    oval(14,.3,4.63,3.45,'#e5645c');oval(13,-.4,3.7,2.55,'#ff9485');oval(14,-1.3,1.1,.6,snow);
    path('M-14 -6 Q-15 -22 -3 -24 C6 -26 13 -20 14 -10 Q-3 -13 -14 -6Z','#e82c38',ink,1.7);
    ctx.save();ctx.translate(-7,-21);ctx.rotate(sin(5.2*t)*.27);
    path('M11 0Q-2 -10 -19 3Q-8 0 -4 7Z','#d92137');oval(-19,3,4.8,4.9,snow);ctx.restore();
    path('M-14 -5 Q-1 -12 14 -9',null,ink,8);
    path('M-14 -5 Q-1 -12 14 -9',null,snow,6.25);
    ctx.restore();
    line(ink,11,12,-5,20,-2,28,-7);line('#e92332',8.5,12,-5,20,-2,28,-7);
    line(snow,4.8,22,-8,26,-2);oval(29,-8,5.4,4.65,'#206250',-.5);
    ctx.restore();
    // Lacquered body, brass rim and painted ornament.
    path('M5 -2 Q11 0 16 5 Q26 13 73 13 Q99 13 105 1 C116 -18 129 -2 116 8 Q111 31 88 37 C65 43 35 42 16 32 Q5 25 5 -2Z',grad(1,41,'#ff5143','#e71a32','#911035','#500c2d'),ink,2.35);
    const top='M5 -2 Q11 0 16 5 Q26 13 73 13 Q99 13 105 1 C116 -18 129 -2 116 8 Q110 31 88 37 C65 43 35 42 16 32';
    path(top,null,metal,3.35);
    path('M8 0 Q19 14 58 12 M99 8 C107 6 110 -9 118 -5',null,'#fffaaf',1.35);
    path('M13 17 C13 28 32 34 36 27 Q37 23 32 24 M105 15 C97 29 76 35 74 26 Q75 22 80 23 M41 26 L47 26 M64 26 L70 26',null,gold,1.85);
    twinkle(55.5,26,9.4,gold);twinkle(55.5,26,5.3,snow);
    halo(115,0,11);oval(115,0,2.6,2.7,snow);
    twinkle(93,35,2+2.6*(1+sin(t*4.6)),snow);
  }
  const getDeer=(i:number)=>{
    const phase=t*PI*2*1.61-i*.72;
    return {phase,x:156+i*64.2+1.18*sin(phase),y:2.5-i*1.55+3.1*sin(t*2.54-i*.76)+2.2*cos(phase)};
  };
  function deer(i:number){
    const pos=getDeer(i),lead=i===4;
    const p=pos.phase, coat=grad(-17,10,lead?'#ffca7b':'#e7ad71',i%2?'#a7542b':'#bd6532','#632b2a');
    ctx.save();ctx.translate(pos.x,pos.y);ctx.rotate(-.073+.073*sin(p));
    // Opposed upper limbs, folding lower limbs, then small pasterns and hooves.
    function leg(front:boolean,near:boolean){
      const a=p+(front?0:.43)+(near?0:.88);
      const d=front?1:-1, hip=d*10;
      const ext=.5+.5*cos(a);
      const k=.72*cos(a)+.12*sin(a)+(front?.51:.28);
      const h=k+(front?-1:1)*(.09+1.06*(1-ext));
      const kx=hip+d*sin(k)*10,ky=4+cos(k)*10;
      const fx=kx+d*sin(h+.24)*10,fy=ky+cos(h+.24)*10;
      const toeX=fx+d*(1+2*ext),toeY=fy+2.8-1.7*ext;
      const color=near?'#c17740':'#613126';
      line('#392027',4.1,hip,4,kx,ky,fx,fy,toeX,toeY);
      line(color,3.03,hip,4,kx,ky,fx,fy,toeX,toeY);
      line(near?'#ab532c':'#62322a',5.65,hip,3,kx*.6+hip*.4,ky*.6+1.6);
      line(near?tan:'#bc8460',2.8,fx,fy,toeX,toeY);
      line('#241528',3.75,toeX,toeY,toeX+1.95,toeY+1.6);
    }
    leg(true,false);leg(false,false);
    ctx.save();ctx.translate(-15,-3);ctx.rotate(.32*sin(p));
    path('M1 1 Q-8 -1 -11 -8 Q-3 -10 2 -3Z',snow,ink,1.25);
    path('M1 1 Q-8 -1 -11 -8 Q-6 -3 2 -3Z','#98512f');ctx.restore();
    path('M-18 0 C-18 -13 -4 -11 7 -9 Q11 -9 17 -21 L26 -14 Q23 -6 19 3 C15 10 -2 11 -12 8 Q-18 6 -18 0Z',coat,ink,1.55);
    path('M-17 -1 Q-13 -10 -7 -8 L-13 0Z','#fff5d5');
    path('M-7 7Q9 5 14 2L20 -14L26 -14Q22 11 3 9Z','#fce3ad');
    ctx.save();ctx.translate(18,-16);ctx.rotate(.10*cos(p-.6));
    path('M2 -6 Q-3 -12 -8 -10 Q-8 -4 -2 -2Z','#ac653f',ink,1);
    const antlers='M4 -7 Q-4 -11 -5 -24 M-4 -16 Q-13 -14 -15 -22 M-8 -16 L-11 -25 M-5 -20 Q0 -20 0 -27 M8 -8 Q2 -16 5 -23 M4 -16 Q11 -17 12 -23';
    path(antlers,null,ink,3.1);path(antlers,null,'#ffce84',1.82);
    path('M-4 -1 Q-4 -11 5 -11 Q10 -12 13 -6 L20 -4 Q24 3 13 4 Q4 7 1 4Z',coat,ink,1.35);
    path('M6 2 Q12 -4 20 -3 Q21 3 14 3 Q8 6 6 2Z','#fbe3b7');
    oval(8,-5,1.63,1.98,ink);oval(8.5,-5.55,.55,.75,snow);
    path('M12 1Q14 3 16 1',null,ink,.89);
    if(lead){
      halo(20,-2,14+1.3*cos(t*3.8),true);
      oval(20,-2,4.5,3.94,'#fb1231');oval(21,-3,2.5,1.83,'#fffbd2');
    }else oval(20,-2,2.55,2.16,ink);
    ctx.restore();
    leg(false,true);leg(true,true);
    path('M-4 -9 L-2 8 M-3 1 Q8 1 17 -6',null,ink,3.4);
    path('M-4 -9 L-2 8 M-3 1 Q8 1 17 -6',null,'#d42d2d',1.83);
    path('M11 -10 L22 -5',null,ink,5.5);path('M11 -10 L22 -5',null,'#ed2130',3.85);
    for(let j=0;j<3;j++)oval(12+j*4.15,-9+j*1.88,1.25,1.24,snow);
    oval(18,-1,2.8,3,'#96511f');oval(18,-1.63,2.55,2.46,gold);oval(18,-2.4,.86,.79,snow);
    ctx.restore();
  }
  ctx.save();ctx.translate(x,y);ctx.scale(direction*scale,scale);
  ctx.lineJoin='round';ctx.lineCap='round';
  const pose=sledPose(t);
  for(let n=0;n<55;n++){
    const age=(t*.91+n*.618)%1, i=n%5, origin=getDeer(i);
    const u=.5+.5*sin(n*13.74+t*9.8);
    ctx.globalAlpha=(1-age)*(.52+.48*u);
    const tx=origin.x-age*134,ty=origin.y+22+age*(9+17*sin(n*2.387));
    if(n%5===1)twinkle(tx,ty,1.5+u*2.5,snow);
    else oval(tx,ty,.55+u*.8,.55+u*.8,n%3?gold:snow);
  }
  ctx.globalAlpha=1;
  // Two unbroken reins follow each collar rather than sliding past the animals.
  for(const side of [0,1]){
    let a=105,b=pose.y-8+105*pose.a;
    ctx.beginPath();ctx.moveTo(a,b);
    for(let i=0;i<5;i++){
      const q=getDeer(i),u=q.x+13,v=q.y-8+side*2.7;
      ctx.quadraticCurveTo((a+u)/2,(b+v)/2+8+side*2+1.2*sin(4*t-i),u,v);a=u;b=v;
    }
    ctx.lineWidth=2.35;ctx.strokeStyle=ink;ctx.stroke();
    ctx.lineWidth=1.1;ctx.strokeStyle=side?'#db8f30':gold;ctx.stroke();
  }
  ctx.save();ctx.translate(0,pose.y);ctx.rotate(pose.a);sled();ctx.restore();
  for(let i=0;i<5;i++)deer(i);
  ctx.restore();
}
