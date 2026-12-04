// Side profile points face right; a single reflection keeps Rudolph in front going both ways.
export function drawSleighTeam(ctx:CanvasRenderingContext2D,x:number,y:number,scale:number,direction:1|-1,t:number) {
  const dark='#251622', gold='#f3c96f', gold2='#895425';
  const path=(d:string,fill:string|CanvasGradient|null,stroke?:string|null,width=1.5)=>{
    const p=new Path2D(d);
    if(fill){ctx.fillStyle=fill;ctx.fill(p);}
    if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke(p);}
  };
  const ellipse=(x:number,y:number,rx:number,ry:number,fill:string|CanvasGradient,rotate=0,stroke:string|null=null)=>{
    ctx.beginPath();ctx.ellipse(x,y,rx,ry,rotate,0,Math.PI*2);
    ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=1.4;ctx.stroke();}
  };
  function leg(x:number,y:number,phase:number,rest:number,near:boolean) {
    const wave=Math.sin(phase), curl=Math.cos(phase);
    const a=rest+.86*wave, b=a+(.65+.9*Math.max(curl,0)) * (x<0?1:-1);
    const kx=x+Math.sin(a)*11, ky=y+Math.cos(a)*11;
    const fx=kx+Math.sin(b)*12, fy=ky+Math.cos(b)*12;
    path('M'+x+' '+y+' Q'+(x+Math.sin(a)*5)+' '+(y+Math.cos(a)*5)+' '+kx+' '+ky+' L'+fx+' '+fy,null,near?'#ad6640':'#4d2c34',near?3.8:3.2);
    path('M'+fx+' '+fy+' l3 -1',null,near?'#2d2030':'#291820',3.7);
  }
  function deer(index:number,dx:number,dy:number,lead:boolean) {
    const phase=t*Math.PI*2*2.35-index*.82;
    const bob=Math.cos(phase)*2.1;
    ctx.save();ctx.translate(dx,dy+bob);ctx.rotate(Math.sin(phase)*.07-.10);
    leg(-11,7,phase+1.5,-.25,false);leg(12,7,phase+3.9,.23,false);
    path('M-18 -3 Q-28 -12 -29 -8 Q-27 -1 -20 2 Z','#7e4640',dark,1.15);
    const coat=ctx.createLinearGradient(0,-13,0,11);coat.addColorStop(0,'#eba975');coat.addColorStop(.53,'#a96040');coat.addColorStop(1,'#633746');
    path('M-20 -3 C-17 -11 -3 -12 8 -8 Q15 -10 17 -18 L22 -24 Q23 -28 29 -28 L37 -25 L44 -23 Q46 -20 43 -16 L33 -14 Q28 -11 24 -13 L22 -2 Q20 6 13 8 L-9 10 Q-21 8 -20 -3 Z',coat,dark,1.45);
    path('M21 -15 Q25 -13 34 -15 L40 -17 Q36 -13 29 -13 L22 -7 Z','#e9b284');
    path('M23 -20 Q14 -25 15 -31 Q22 -33 26 -26 Z','#c47d50',dark,1.15);
    path('M27 -26 Q23 -32 24 -43 M24 -34 Q16 -35 17 -42 M25 -37 Q31 -40 30 -45 M31 -26 Q34 -33 33 -40 M33 -34 L38 -38',null,'#e0b185',1.75);
    path('M12 -7 Q18 -2 22 -3',null,'#682644',3.7);
    path('M0 -8 Q4 4 2 9',null,lead?'#a52844':'#813043',2.2);
    ellipse(34,-23,.95,1.2,'#1d1824');
    ellipse(16,-4,1.2,1.45,gold);
    leg(-11,7,phase,-.20,true);leg(13,7,phase+2.3,.13,true);
    if(lead){
      const p=.91+.09*Math.sin(t*2.8);
      const halo=ctx.createRadialGradient(44,-20,2,44,-20,19);
      halo.addColorStop(0,'rgba(255,81,101,'+(.87*p)+')');
      halo.addColorStop(.34,'rgba(255,32,64,'+(.53*p)+')');
      halo.addColorStop(1,'rgba(255,30,66,0)');
      ellipse(44,-20,19,19,halo);
      ellipse(44,-20,4.1,3.4,'#ff274f');ellipse(45,-21,2.0,1.55,'#fff2ec');
    } else {ellipse(43,-20,2.2,1.78,'#342130');}
    ctx.restore();
  }
  ctx.save();ctx.translate(x,y);ctx.scale(scale*direction,scale);
  const float=Math.sin(t*3.8)*3;
  ctx.translate(0,float);ctx.rotate(Math.sin(t*2.2)*.025);
  // Sleigh, harness and team are a single moving formation.
  ctx.lineJoin='round';ctx.lineCap='round';
  path('M87 4 Q117 19 146 5 Q173 9 210 -3 Q238 7 272 1 Q302 7 340 -7 Q366 -1 405 -10',null,'#382734',3.1);
  path('M87 3 Q117 18 146 4 Q173 8 210 -4 Q238 6 272 0 Q302 6 340 -8 Q366 -2 405 -11',null,'#e4bd75',1.45);
  // Sleigh rails, present sack, Santa silhouette and scrolling body.
  path('M25 31 L35 51 M94 27 L84 51',null, gold2,4.5);
  path('M12 49 Q69 61 108 44 Q119 40 119 34 Q118 27 112 31',null,dark,6.8);
  path('M12 48 Q69 59 108 43 Q119 39 119 33 Q118 28 112 31',null,gold,3.8);
  path('M22 17 Q12 11 12 0 Q11 -11 23 -12 Q37 -19 54 -9 L59 16 Z','#536c56','#172936',2);
  path('M17 -7 Q26 -13 42 -10 M28 -12 L27 -17 M31 -13 L34 -16',null,'#bcab72',1.7);
  path('M61 12 L63 -4 Q66 -13 77 -14 Q88 -12 91 -3 L93 12 Z','#b83850','#4c2339',1.7);
  ellipse(80,-17,8.6,10,'#edba97',0,'#71434b');
  path('M81 -17 Q88 -17 90 -13 Q88 -4 76 -7 Q72 -10 73 -15 Q76 -11 81 -17 Z','#e9eef8','#9696ae',1.2);
  path('M70 -23 Q70 -36 80 -37 Q86 -36 87 -29 L94 -35 Q93 -24 88 -20 Z','#cf414d','#66283b',1.7);
  path('M70 -22 Q80 -25 88 -21',null,'#f1eef3',4);
  ellipse(94,-35,3.3,3.3,'#fff0ed');
  path('M79 -3 L88 3 L97 2',null,'#d54454',6);
  path('M94 2 L99 2',null,'#f2eef7',3);
  const sled=ctx.createLinearGradient(0,3,0,41);sled.addColorStop(0,'#b62947');sled.addColorStop(1,'#511f39');
  path('M10 5 Q19 16 45 15 L88 13 Q100 11 105 3 Q110 -4 115 0 Q118 5 112 13 Q102 34 75 38 Q37 45 17 32 Z',sled,dark,2.1);
  path('M12 6 Q23 17 45 17 L88 15 Q104 13 113 1 M20 28 Q53 39 84 30 Q99 26 105 18',null,gold,2.65);
  path('M36 28 q8 -6 16 0 q6 4 13 0 M74 25 l5 -3',null,'#d9965d',1.1);
  [[144,6],[208,0],[272,5],[336,-4],[403,-6]].forEach(([dx,dy],i)=>deer(i,dx,dy,i===4));
  ctx.restore();
}
