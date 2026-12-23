// KMEM easter V2. HolidayCanvas provides the drawing context and clock.
// A 1280 x 720 logical scene. The supplied image is the transparent cross.png.
function drawCross(c,t,night,crossImage){
 const {cos,sin,min,max}=Math;
 const smooth=x=>{x=max(0,min(1,x));return x*x*(3-2*x)};
 const a=smooth((t-.4)/3.4)*smooth((15-t)/3.8);
 if(a<=0)return;
 const g=a*c.globalAlpha,pulse=.98+.022*cos(t*1.12-.72)+.016*sin(t*.68);
 const x=640,y=347;
 c.save();
 c.translate(x,y);
 function grad(colors){
    const r=c.createRadialGradient(0,0,0,0,0,1);
    for(const [p,col] of colors)r.addColorStop(p,col);
    return r;
 }
 function halo(px,py,rx,ry,alpha,fill){
    c.save();
    c.globalAlpha=g*alpha;
    c.translate(px,py);c.scale(rx,ry);
    c.fillStyle=fill;c.fillRect(-1,-1,2,2);
    c.restore();
 }
 const ambient=grad([[0,'#ffe7ac'],[.17,'#ffdc90eb'],[.34,'#ffd588af'],[.54,'#ffcc783d'],[.76,'#ffcc7810'],[1,'#ffcc7800']]);
 const radiance=grad([[0,'#ffffe9'],[.16,'#fff7dacf'],[.55,'#ffe7a646'],[1,'#ffd77800']]);
 const ray=grad([[0,'#fffce8'],[.26,'#fff0c8cd'],[.58,'#ffe3a33e'],[1,'#ffdc9000']]);
 halo(0,0,night?361:318,night?326:289,(night?.57:.38)*pulse,ambient);
 halo(0,-13,160*pulse,163*pulse,night?.45:.65,radiance);
 halo(0,42,216,23,night?.105:.092,radiance);
 // The beams brighten and ebb independently as the aureole gathers.
 const angles=[-.018,.63,1.24,1.83,2.49,2.94,3.41,4.08,4.82,5.53,6.02];
 for(let i=0;i<angles.length;i++){
    const length=182+48*cos(i*2.375)+34*sin(.47*t+i*1.58);
    const strength=(.68+.18*sin(t*.67+i*2.26)+.14*cos(t*1.1+i*1.7))*(night?1:.91);
    const angle=angles[i]+.013*sin(t*.55+2*i);
    c.save();c.rotate(angle);
    const thickness=1+.26*sin(t*.85+i);
    halo(.49*length,0,.66*length,18*thickness,.133*strength,ray);
    halo(.23*length,0,.58*length,7*thickness,.158*strength,ray);
    if(i%3===1)halo(.37*length,0,.61*length,1.99*thickness,.060*strength,ray);
    c.restore();
 }
 halo(0,0,58,57,night?.36:.47,radiance);
 const shade=grad([[0,'#3f2318bf'],[.44,'#46281a69'],[1,'#52361500']]);
 halo(0,53.2,27,2.8,.74,shade);
 c.globalAlpha=g;c.imageSmoothingEnabled=true;
 c.imageSmoothingQuality='medium';
 c.drawImage(crossImage,-64,235-y,128,170);
 c.restore();
}

/**
 * Place one white dove from the 96-pose orthographic flight study in dove.png.
 * Phase 0 = raised wings, phase PI = low stroke. Length and angles in device
 * pixels and radians. A positive pitch raises the head in either direction.
 * Lighting is baked into the pearl-white feather meshes for both sky values.
 */
function drawDove(c,x,y,length,dir,phase,bank,pitch,night,images){
  const frame=(Math.round(phase*(48/Math.PI))%96+96)%96;
  const scale=length/204;
  if(!(scale>0))return;
  c.save();
  c.translate(x,y);
  c.scale(dir<0?-scale:scale,scale);
  // Only the visible component of roll is in the plane of the image.
  c.rotate(-pitch-Math.atan(.421*Math.sin(bank)));
  c.imageSmoothingEnabled=true;
  c.imageSmoothingQuality='medium';
  c.drawImage(images,320*(frame%12),456*Math.floor(frame/12),320,456,-160,-228,320,456);
  c.restore();
}

export function paintEaster(c,t,night,wood,feathers){
 const {sin:S,cos:C,exp,min,max,PI}=Math, TAU=PI*2;
 const eased=u=>{u=min(1,max(0,u));return u*u*(3-2*u)};
 drawCross(c,t,night,wood);
 // Direction, cruise speed, overall climb, initial climb, length at closest approach, wingbeat.
 const flock=[[-1,68.3,23.2,33,82,1.51],[1,67.5,21.4,44,84,1.64],[-1,59.7,13.1,6,68,1.72],[1,57.1,14.5,5,73,1.59],[-1,50,25.1,33,61,1.81]];
 for(let i=4;i>=0;i--){
 const a=t-2.45-.45*i;
 if(a<0||a>10.65)continue;
 const [d,v,climb,arc,l,freq]=flock[i],z=i*1.84+.41,wind=.93*a+z;
 const u=eased(a/7.8),span=(.328+.672*u)*l*(1+.036*S(.91*a+z)),launch=1-exp(-1.2*a);
 const px=640+d*(v*(a-.42*(1-exp(-a)))+launch*(6.1*S(wind)+3.1*S(.52*a+z)));
 const glide=(a,start,len)=>{let u=Math.min(len,Math.max(0,a-start));return u/2-len*Math.sin(TAU*u/len)/(2*TAU)};
 const beats=freq*(a-.85*glide(a,2.30+i*.14,1.11)-.76*glide(a,5.12+i*.12,1.02)-.81*glide(a,7.85-z*.07,.93))+.073*S(1.62*a+i)+i*.439;
 const phase=TAU*beats;
 const slow=launch*(9*S(a*.975+z)+6.15*C(.64*a+z));
 const py=347-climb*a-arc*(1-exp(-.84*a))+slow+span*(.042*C(phase-.72)+.012*S(2*phase-.57));
 const bank=(.12*S(.81*a+z)+.063*S(1.22*a+i))*(i%2?-1:1);
 const pitch=.12*exp(-2*a)+.062*C(a*1.23+z)+.025*S(phase-1)+.055*(climb/22-1);
 c.save();c.globalAlpha*=eased(a/.39)*eased((10.65-a)/1.05)*eased((15-t)/.45);
 drawDove(c,px,py,span,d,phase,bank,pitch,night,feathers);
 c.restore()
 }
}
