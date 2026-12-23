// Original KMEM Thanksgiving artwork. HolidayCanvas supplies the drawing
// context, lower boundary and timing in place of the standalone player.
// A single deterministic pass, in 1280 x 720 design coordinates.
// The host selects direction, weather-independent illumination and elapsed seconds.
export function paintTurkey(c,t,night=false,reverse=false,ground=night?388:437,size=night?.546:.592){
 const {sin:S,cos:C,abs,max,min,exp,PI,hypot,sqrt,atan2}=Math,T=PI*2;
 const cl=x=>min(1,max(0,x)),step=(a,b,x=t)=>{let u=cl((x-a)/(b-a));return u*u*(3-2*u)},windowed=(a,b,d,e)=>step(a,b)*(1-step(d,e)),mix=(a,b,u)=>a+(b-a)*u;
 const ramp=(a,b,x=t)=>{let u=cl((x-a)/(b-a));return (b-a)*u*u*u*(1-.5*u)+max(0,x-b)};
 // Integrate the velocity changes so the horizontal motion stays continuous.
 const lift=4.05,land=5.59,age=t-land,d=max(0,age);
 function travel(x){return -85+104*x+131*ramp(2.05,lift,x)-59*ramp(lift,land,x)-176*ramp(land,6.42,x)+118*ramp(9.01,9.55,x)}
 const x=travel(t),y=ground,u=cl((t-lift)/(land-lift)),air=4*u*(1-u),fly=windowed(3.83,4.31,5.24,5.64);
 const run=windowed(1.86,3.48,3.95,4.24),walk=step(9,9.48),fuss=windowed(8,8.23,8.82,9.12);
 const stomp=step(8.73,9.67),sitting=windowed(5.35,5.62,7.16,7.96),stand=windowed(7.15,7.48,7.61,7.95);
 const sitback=windowed(4.98,5.63,6.46,7.76), flail=windowed(4.83,5.2,5.61,5.93);
 const flap=windowed(3.06,3.93,5.23,5.63),wave=T*(2.76*(t-3.15)+1.07*ramp(4.76,5.28)+.062*S(6*t));
 const bob=fuss*S(39*t),impact=age<0?0:exp(-6*d)*S(19*d);
 const phase=1.96*t+.96*ramp(1.89,3.99)-2.92*ramp(4.17,4.61)+2.12*ramp(8.98,9.38);
 const gait=phase*T,attitude=step(6.61,7.1),alarm=windowed(4.67,5.12,6.43,6.82);
 const stride=1-step(3.95,4.27)+step(9,9.45);
 const dip=windowed(3.52,3.85,3.92,4.12),push=windowed(7.05,7.4,7.55,7.97);
 const h=mix(70,36,sitting)+stride*(3.4+run*2.3)*C(2*gait)+3*bob-7*dip+10*flap*air*C(wave+.25)*.36-6*impact+3.1*stand;
 const alt=(night?26:36)*air,ang=.026*S(2*gait)*stride+.24*run-.12*fly-.37*sitback+.21*push+.15*stomp+.12*bob+.21*impact-.14*dip;
 const vY=-h-alt/size;
 const flex=1-.1*impact-.085*dip+.03*S(t*7)*sitting;
 if(x< -110||x>1400)return;
 c.save();if(reverse){c.translate(1280,0);c.scale(-1,1)}
 c.translate(x,y);c.scale(size,size);c.lineJoin='round';c.lineCap='round';
 const out='#230f1c',edge=night?'#ffe1a3':'#ffd084',warm='#f9ac4b';
 function grad(q,col){col.forEach((v,i)=>q.addColorStop(i/(col.length-1),v));return q}
 const g=(x,y,X,Y,...col)=>grad(c.createLinearGradient(x,y,X,Y),col);
 const r=(x,y,radius,...col)=>grad(c.createRadialGradient(x,y,0,x,y,radius),col);
 function p(path,fill,col=out,w=3){let v=new Path2D(path);if(fill){c.fillStyle=fill;c.fill(v)}if(col){c.strokeStyle=col;c.lineWidth=w;c.stroke(v)}}
 const f=(path,fill)=>p(path,fill,null),l=(path,color,w=2)=>p(path,0,color,w);
 function ov(x,y,w,h,fill,line=null,lw=2,rot=0){c.beginPath();c.ellipse(x,y,w,h,rot,0,T);if(fill){c.fillStyle=fill;c.fill()}if(line){c.strokeStyle=line;c.lineWidth=lw;c.stroke()}}
 function ln(x,y,xx,yy,color,w){c.strokeStyle=color;c.lineWidth=w;c.beginPath();c.moveTo(x,y);c.lineTo(xx,yy);c.stroke()}
 function spot(dx,dy){return [dx*C(ang)-dy*S(ang)*flex,dx*S(ang)+dy*C(ang)*flex+vY]}
 function body(){c.translate(0,vY);c.rotate(ang);c.scale(1,flex)}
 c.save();c.scale(1,.138);c.globalAlpha=(1-.65*air)*.95;
 ov(-2,0,96,93,r(-2,0,95,'#1b0c17e3','#160e1987','#170d1900'));c.restore();
 if(night)ov(0,vY-15,129,126,r(0,vY-15,124,'#ffb4523c','#ea84511b','#d3773000'));
 // Small scuffs follow the contact point rather than the sliding body.
 if(d>0&&d<1.43)for(let i=0;i<21;i++){
   let release=.61*i/21,a=(d-release)/(.45+.25*abs(S(i*41)));if(a<0||a>1)continue;
   let dx=(travel(land+release)-x)/size-21-a*(16+36*abs(S(i*11.5)));
   c.save();c.globalAlpha=(1-a)**1.55*(1-release)*.86;
   let sy=-4-a*(1-a)*(18+67*abs(C(i))),sz=2.8+a*15;
   ov(dx,sy,sz,sz*.77,r(dx,sy,sz,'#efcf9fef','#caa06b96','#ba975500'));c.restore()
 }
 // Each bar on the bronze fan follows the individual vane.
 c.save();body();c.translate(-36,-8);
 const spread=1-.5*run-.28*fly-.17*sitting+.084*S(32*t)*fuss;
 const swing=.035*S(7.4*t)+.07*C(2*gait-.64)*stride+.12*fly*S(wave-.8)+.29*bob+.29*impact;
 for(let i=0;i<13;i++){
  let j=(i-6)/6;
  let tilt=.70+spread*j*.79+swing+sitback*.014-.38*run-.24*fly+.04*fuss*S(47*t+3*i)+.29*stomp;
  let length=(76-13*j*j)*(1-.22*sitting);
  c.save();c.rotate(tilt);c.scale(length/76,.91-.19*run);
  const feather='M1 0 Q-14 -7 -56 -10 C-74 -13 -82 -10 -82 -2 Q-83 12 -65 11 Q-29 10 1 0Z';
  p(feather,g(-20,-9,-30,12,'#ac653e','#71331f','#3d1b21'),out,2.3);
  c.save();c.clip(new Path2D(feather));
  for(let k=0;k<6;k++)l('M'+(-31-k*7)+' -12q5 14 -1 24',k%2?'#5c241a':'#c1733e',2);
  f('M-77 -15Q-69 -4 -74 16L-58 13Q-53 1 -58 -14Z','#2a1821');
  f('M-91 -15H-77Q-70 -2 -76 14H-90Z',g(-83,0,-72,-2,'#fff6c4','#e2a463','#ce8044'));
  l('M0 0L-73 0','#f4bb775e',1.7);c.restore();
  l('M-80 5 Q-86 -5 -77 -9',edge,1.8);c.restore()
 }
 c.restore();
 // Stance holds the toes almost stationary. During the recovery arc the ankle folds.
 function leg(far){
  const off=far?.5:0;
  let foot=(phase+off+.25)%1,contact=.44-.11*run,airtime=cl((foot-contact)/(1-contact));
  const rate=1.96+.96*step(1.89,3.99)+.16*walk;
  const stepWidth=(104+131*step(2.05,4.05)*(1-walk)+14*walk)*contact/(rate*size);
  let strideX=foot<contact?.5-foot/contact:-.5+step(0,1,airtime),raise=S(PI*airtime);
  let fx=strideX*stepWidth-run*14*S(2*PI*airtime),fy=-2-raise*(14+10*run+6*stomp);
  let footAngle=raise*(.77*C(airtime*PI)-.22*stomp);
  const scramble=flail*S(23*t+off*PI*2);
  let [hx,hy]=spot(far?3:0,14);
  const tuck=windowed(3.91,4.20,5.55,5.76);
  const recovery=windowed(5.1,5.58,7.16,7.74);
  const legup=windowed(5.05,5.56,6.86,7.52);
  fx=mix(fx,-40+22*S(wave*.54+off*PI*2)+scramble*34,tuck);
  fy=mix(fy,hy+34+10*C(wave*.54+off*PI*2)+scramble*11,tuck);
  footAngle=mix(footAngle,.7+scramble*.63,tuck);
  fx=mix(fx,(far?45:57)+9*scramble+4*impact,recovery);
  fy=mix(fy,-alt/size-6-(far?13:0)-8*scramble-11*impact,legup);
  footAngle=mix(footAngle,-1.08-.19*S(6*t+off)-.3*scramble,legup);
  const level=windowed(6.99,7.32,7.67,8.05);
  fy=mix(fy,-3,level);fx=mix(fx,far?-14:21,level);
  footAngle=mix(footAngle,0,level);fy=min(fy,-1.8);
  const skin=far?'#b85432':'#ea7a36',it=far?'#de9254':'#ffd578';
  let kx=(hx+fx)*.5-17*(1-.5*recovery),ky=hy+(fy-hy)*.39+6*recovery;
  for(let [w,col] of [[11,out],[7,skin],[2.25,it]]){
    ln(hx,hy,kx,ky,col,w+1);ln(kx,ky,fx,fy,col,w);
  }
  ov(kx,ky,4,4,skin);ln(kx+2,ky+7,kx-5,ky+3,skin,2);
  c.save();c.translate(fx,fy);c.rotate(footAngle);
  for(let [a,b] of [[-8,0],[14,-3],[19,1],[12,3]]){
   ln(0,-1,a*.73,b-2,out,6.6);ln(a*.73,b-2,a,b,out,5);
   ln(0,-1,a*.73,b-2,skin,4.4);ln(a*.73,b-2,a,b,it,2.8)
  }
  c.restore()
 }
 leg(true);leg(false);
 function wing(far){
  c.save();body();c.translate(far?17:10,far?-15:-8);
  const open=flap*(far?.96:1)+.32*stand+.21*fuss;
  const w=wave+(far?.16:0);
  const stretch=.94-.13*S(w-.55), waved=1.26*C(w)-.09;
  let degrees=far?.84+.75*open*waved:-.34+.12*run+open*(waved+.08)-.04*sitting+.28*stand-.068*C(2*gait)*stride+.14*bob;
  if(far){c.scale(-1,1);c.rotate(-.21*ang)}else { const reach=-(vY-6)/(77+29*open);degrees=Math.max(degrees,-Math.asin(Math.min(.985,Math.max(.02,reach-.15)))-ang); }c.rotate(degrees);
  if(far)c.scale(.955*open,.91*open);
  else c.scale(1+.16*open,1-.15*open);
  // Primary feathers pivot beyond the wrist and trail the power stroke.
  c.save();c.translate(-26,0);c.rotate(open*(.28*S(w-.51)-.13));
  for(let i=0;i<9;i++){
    const j=i/8,ar=(j-.5)*(.45+.52*open);
    c.save();c.rotate(ar);c.scale((.54+.44*open)*(1-.28*j*j),.86+.15*open);
    p('M0 -3Q-33 -10 -53 -6C-72 -2 -67 6 -54 8Q-28 11 1 4Z',g(-30,-8,-30,9,'#f7e1c6','#744743','#321d23'),out,2.1);
    for(let k=0;k<4;k++)l('M'+(-55+k*10)+' -5l5 12',k%2?'#cf9665':'#f5deac',3.1);
    l('M-64 1Q-56 -10 -37 -6','#f9dea1',1.5);c.restore()
  }
  c.restore();
  p('M9 -13C-6 -30 -42 -19 -58 -4Q-39 11 -20 16C4 23 23 3 9 -13Z',g(-13,-21,-23,13,'#d2854e','#632521','#2c161e'),out,3.2);
  for(let i=0;i<5;i++){c.save();c.translate(2-i*6,-4-i*1.4);c.rotate(.18-i*.095);
    p('M4 -9 Q-13 -15 -28 -4 Q-15 12 2 8',g(-19,-8,-15,6,'#a96336','#5c3027','#341820'),'#db8853',1.6);c.restore()}
  f('M-47 -10Q-32 -23 -4 -17 C-16 -14 -17 -7 -33 -5Z','#cf7940');l('M-48 -9Q-21 -24 1 -17',edge,2.3);
  c.restore()
 }
 if(flap>.0001||stand>.0001||fuss>.0001)wing(true);
 c.save();body();
 const shape='M47 -12C48 10 32 37 4 38 C-34 39 -54 13 -61 -16 Q-43 -9 -55 -23 C-32 -39 11 -41 38 -33Z';
 p(shape,r(10,-25,61,'#98502a','#693220','#3b1e22','#271420'),out,4.4);
 c.save();c.clip(new Path2D(shape));
 for(let j=0;j<5;j++)for(let i=-3;i<4;i++){
   let x=14*i+(j%2)*7,y=22-j*12+3.1*C(i*.84);
   c.save();c.translate(x,y);c.rotate(-.12*x/10);
   p('M-10 -8C-11 7 -3 12 0 12 Q11 11 11 -7Z',g(0,-6,0,12,'#502025','#2f191d',j%2?'#79432d':'#315353','#271829'),'#28151d',1);
   l('M-9 4Q0 15 9 5',j%2?'#bf7545':'#ab6036',1.8);c.restore()
 }
 c.restore();l('M-56 -23 Q-20 -48 29 -32 M41 6Q33 28 8 36',edge,2.4);
 c.restore();wing(false);
 // A searching neck leads the body. The snood and wattles lag the head.
 const look=windowed(6.29,6.63,6.83,7.19),scan=windowed(1.12,1.4,1.75,2.21);
 const [nx,ny]=spot(28,-9);
 const hx=nx+14+20*run+22*fly-15*sitback-16*look+4*S(gait*2-.95)*stride+8*fuss*S(38*t-1.6)+15*stomp-6*scan;
 const hy=ny-46-9*scan-12*alarm+12*run+22*fly+9*air+7*stomp+12*look+6*push-5*stomp*C(2*gait-.5)+9*impact+3.2*C(t*4);
 const red=g(nx-17,0,nx+20,0,'#641729','#a81523','#ee3023','#a11521','#701427');
 const neck=`M${nx-19} ${ny-11} C${nx+7} ${ny-23} ${hx-22} ${hy+4} ${hx-17} ${hy-5} L${hx+16} ${hy+2} Q${nx+13} ${ny-19} ${nx+19} ${ny+13} C${nx+11} ${ny+30} ${nx-5} ${ny+14} ${nx-19} ${ny-11}Z`;
 p(neck,red,out,3.4);
 for(let i=0;i<6;i++){
  let a=i/6;ov(mix(nx+8,hx+4,a),mix(ny+6,hy+14,a),6,6.3,i%2?'#cd2225':'#ae1d27','#9e1826',.8)
 }
 c.save();c.translate(hx,hy);
 const nod=.073*C(gait*2-.65)*stride-.28*scan+.14*run-.18*alarm+.21*stomp+.12*S(40*t)*fuss+.50*look-.27*impact-.24*fly;
 c.rotate(nod);
 // Long cheek wattle.
 c.save();c.translate(12,6);c.rotate(.22+.22*run+.36*fly+.19*sitting+.12*C(2*gait)+.15*bob);
 p('M-8 -2 Q10 -4 9 8 C5 18 17 29 9 38 C-1 50 -10 35 -6 23 Q2 11 -8 4Z',g(-3,8,10,29,'#ff563e','#9d0d1f','#fa2827','#a7081e'),out,2.8);
 l('M9 34Q12 30 6 21','#fe8462',2.6);c.restore();
 p('M-15 10C-27 0 -20 -24 0 -23 Q20 -22 21 -3 L15 9 C7 16 -5 20 -15 10Z',r(9,-11,32,'#e4f7fe','#8ec7d9','#487592','#353354'),out,3.2);
 l('M-19 -6Q-13 -28 8 -20','#fff7d0',2);
 for(let i=0;i<7;i++){let a=i*.757;ov(-16+i,3+6*S(a),1.8,1.5,i%2?'#7ba1bf':'#cf626e')}
 // Beak opens on heaving breaths, then clamps decisively shut.
 const gape=(.23*run+.12*fly+.4*alarm+.14*sitting)*(.78+.21*S(t*12))*(1-attitude);
 c.save();c.translate(13,6);c.rotate(gape);
 p('M-3 -1L22 0 Q9 15 -4 6Z','#e99631',out,2.8);c.restore();
 p('M11 7 Q20 -16 34 -2 Q40 3 39 10 L32 6Z',g(19,-5,23,7,'#fff1ab','#ffc452','#d88626'),out,2.7);
 l('M24 -4Q31 -4 34 0',edge,2.3);
 ov(24,0,3.2,1.5,'#603120');
 const blink=windowed(.92,.98,1,1.07)+windowed(3.36,3.405,3.437,3.52)+windowed(5.52,5.61,5.86,6.02)+windowed(7.34,7.41,7.54,7.68)+windowed(8.05,8.24,8.8,8.98)+windowed(11.22,11.28,11.3,11.37);
 c.save();c.translate(5,-4);c.scale(1,1+.12*alarm-.21*attitude);
 if(blink<.97){
   c.save();c.scale(1,1-blink);
   ov(0,0,11,12,'#fff3ce',out,2.7);
   const pupil=3.4-7.7*look-2*alarm-1.8*stomp;
   ov(pupil,0,6.7,8.2,'#da7225','#461d1d',1);ov(pupil+.25,.3,4.5+1.01*alarm,6.5,'#180f19');
   ov(pupil+1.8,-3.1,2.2,2.4,'#fff');c.restore()
 }else l('M-9 -2 Q0 3 10 -2',out,3);
 c.save();c.translate(1,(-11-4*alarm+7*attitude+1.5*run)*(1-blink*.68));c.rotate(-.23*alarm+.34*attitude+.15*run);
 if(attitude>.001){c.globalAlpha*=attitude;f('M-12 0L-8 -8 Q6 -14 12 -3L12 0Z','#6999ad');c.globalAlpha/=attitude}
 l('M-12 -3 Q-5 -2 10 0',out,3.8);c.restore();c.restore();
 c.save();c.translate(13,-12);c.rotate(.21*fly+.21*C(2*gait)*stride+.42*bob);
 p('M-25 -4C-19 -16 -7 -14 1 -10Q8 -8 10 -3 C19 8 9 11 12 16 Q19 27 10 29 C-1 28 6 10 2 5 Q-6 -6 -25 -4Z',g(-7,-11,0,20,'#ff5436','#bc1124','#ff3029','#c30c1a'),out,2.5);
 l('M-17 -9Q-3 -15 5 -4 M9 20Q6 26 12 26','#ff9870',2.4);c.restore();
 c.restore();c.restore()
}
