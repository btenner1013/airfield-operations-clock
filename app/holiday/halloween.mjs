// KMEM halloween V2. HolidayCanvas provides the drawing context and clock.
// Painted contours and articulated flight rig. Right-facing, origin at the rider.
function drawWitch(c,t,night,bank=0){
 const {PI,sin:S,cos:C,abs,max,min,pow}=Math;
 const K='#160d26', A='#28112d',D='#30142f',gold='#ffbc35',light='#fff9af', rim=night?'#ffeec3':'#ffc16d',cool=night?'#d3bfff':'#9b70ce';
 const path=d=>new Path2D(d);
 function p(d,f,s=K,w=2.8){const v=path(d);if(f){c.fillStyle=f;c.fill(v)}if(s&&w>0){c.lineWidth=w;c.strokeStyle=s;c.stroke(v)}}
 const l=(d,s,w=2)=>p(d,null,s,w),f=(d,a)=>p(d,a,null);
 function oval(x,y,w,h,color,stroke,lw=1.8,rot=0){c.beginPath();c.ellipse(x,y,w,h,rot,0,PI*2);if(color){c.fillStyle=color;c.fill()}if(stroke){c.strokeStyle=stroke;c.lineWidth=lw;c.stroke()}}
 function gradient(g,a){a.forEach((color,i)=>g.addColorStop(i/(a.length-1),color));return g}
 const g=(x,y,X,Y,...a)=>gradient(c.createLinearGradient(x,y,X,Y),a);
 function gl(x,y,r,col){oval(x,y,r,r,gradient(c.createRadialGradient(x,y,0,x,y,r),col))}
 function star(x,y,r,color,dim=.35){f('M'+x+' '+(y-r)+'l'+(r*dim)+' '+r*(1-dim)+' '+(r*(1-dim))+' '+(r*dim)+' '+(-r*(1-dim))+' '+(r*dim)+' '+(-r*dim)+' '+r*(1-dim)+' '+(-r*dim)+' '+(-r*(1-dim))+' '+(-r*(1-dim))+' '+(-r*dim)+' '+(r*(1-dim))+' '+(-r*dim)+'Z',color)}
 const brass=(x,y,X,Y)=>g(x,y,X,Y,'#ffea7e','#f5941c','#9d390e','#fb9e32');
 const violet=(x,y,X,Y)=>g(x,y,X,Y,'#8b52ca','#4b237f','#261239','#130e24');
 const air=S(4.87*t), fling=S(6.2*t+.4), sweep=S(3.15*t-.3);
 const dress=violet(-9,-7,8,43);
 c.save();c.lineJoin='round';c.lineCap='round';
 // Far boot and kicking rear leg.
 function leg(x,y,s,a,far){
 c.save(); c.translate(x,y);c.rotate(a);c.scale(s,s);
 const pale=far?'#ffc460':'#ffbb39';
 p('M2 -8 Q13 1 3 9 L-50 24 -56 7Z',g(-32,4,-28,21,'#ffefac',pale,'#bd491d'));
 for(let i=0;i<4;i++){c.save();c.translate(-i*13-2,i*3.6);p('M0 -6 Q6 3 4 11 L-3 13 Q-2 3 -7 -4Z',K,null);c.restore()}
 p('M-40 0 Q-60 11 -75 6 L-73 14 Q-63 15 -63 23 Q-66 39 -78 37 Q-88 34 -79 26 Q-94 28 -91 40 Q-87 56 -57 43 L-31 24 Q-44 14 -40 0Z',g(-76,7,-66,47,'#582468','#160e2b','#100b20','#57255c'));
 l('M-91 38 Q-87 55 -58 41 L-39 28',cool,2.6);
 p('M-49 4 L-39 2 Q-40 16 -31 22 L-39 28 Q-50 18 -49 4Z',brass(-46,5,-40,26),K,1.7);
 p('M-50 13L-40 10 -36 17 -46 21Z','#ffce45','#351531',1.4);l('M-46 15L-42 14',K,2.8);
 c.restore()
 }
 leg(35,38,.84,-.13+.13*S(3.2*t),true);
 // The shaft rises to a slightly crooked end. The lantern swings from a hinged hook.
 const shaft='M-124 55 Q-42 44 45 29 Q90 22 132 14 C151 8 166 13 178 4 Q188 7 182 14 C167 23 154 19 138 24 Q54 42 -124 64Z';
 p(shaft,g(130,12,133,27,'#f9a042','#ad4a1b','#612025','#431628'),K,3.8);
 l('M-119 56 Q-2 41 91 23 L137 14 Q163 11 176 7',rim,2.6);
 l('M42 34Q111 20 144 16 M-101 58L-71 54','#cf702a',1.7);
 for(let i=0;i<4;i++)l('M'+(147+i*4)+' 14l2 5',i%2?gold:'#452034',3);
 c.save();c.translate(157,18);c.rotate(.32+.225*S(t*3.84+1.12)-bank*.5);
 oval(0,9,5.3,9.2,null,K,3);l('M-5 11Q-5 1 1 0',gold,1.6);
 const fire=1+.08*S(t*9)+.06*S(t*17);
 gl(0,30,(night?51:34)*fire,['#fffa83ed','#ffa11283','#ff72033b','#fb400000']);
 p('M-11 23L-8 43 8 43 11 23Z',g(-6,25,7,42,'#ff8000','#ffff98','#fd7400'),K,3.5);
 oval(0,34,3.3,6.5*fire,'#fffeda');
 l('M-5 23L-4 41 M5 23 L4 41','#a24511',1.6);
 p('M-14 23L-5 14 5 14 14 23ZM-10 42L10 42 5 47 -5 47Z',brass(0,13,0,25),K,2.5);
 l('M-11 22L-4 16 4 16M-9 43H7',light,1.95);
 gl(0,33,19*fire,['#fffcbaba','#ff900054','#ff710000']);c.restore();
 // Curved sheaf, individual split twigs and copper binding.
 c.save();c.translate(-107,57);c.rotate(-.12+.045*S(6.6*t));
 const b='M-5 -8 C-29 -14 -43 -35 -97 -28 Q-82 -23 -80 -19 Q-95 -19 -103 -14 L-91 -9 L-108 -5 Q-93 1 -92 3 L-105 10 L-91 13 L-101 24 Q-81 18 -77 21 L-87 32 C-60 33 -47 20 -29 18 L-1 9Z';
 p(b,g(-30,-29,-39,28,'#ffc954','#ec7423','#a33e1a','#74251c','#e9711e'),K,3.8);
 for(let i=0;i<19;i++){
 const q=i/18,d=53*q-25,e=-90+12*S(i*13)+5*C(i*2.5);l('M-9 '+(q*14-7)+' Q-50 '+(d+S(i)*6)+' '+e+' '+(d+2*S(i*12)),['#ffd95a','#6b2224','#ee8524','#ffb02d','#a63316'][i%5],i%3===0?2.7:1.45)}
 l('M-109 -27Q-80 -42 -40 -20 M-102 28Q-78 28 -60 22',rim,2.1);
 for(let i=0;i<3;i++){c.save();c.translate(-i*7,0);c.scale(1,1+i*.125);
 p('M0 -10Q-4 1 0 10L-8 11Q-13 0 -8 -11Z',brass(0,-11,0,11),K,2);
 l('M-7 -8L-3 -8',light,2);c.restore()}
 c.restore();
 // Second arm behind the leaning rider.
 p('M26 -4 C54 1 65 5 79 11 L110 12 111 27 75 30 23 16Z',violet(69,1,69,28));
 p('M100 15Q104 4 114 9Q123 7 127 17L124 23 121 21Q119 31 114 25Q108 31 105 24L99 23Z',g(110,8,111,26,'#d9fc83','#8dc538','#487e42'));
 l('M121 20L119 15 M114 23L113 17 M107 24L106 18','#38512f',1.9);
 // Dress, front knee and foot.
 p('M-40 12 C-13 2 26 17 40 29 Q52 40 39 55 L8 62 -22 41 -56 38Z',dress);
 leg(38,52,1.04,.04+.13*S(3.2*t+1.28),false);
 p('M-10 -16 Q22 -23 38 -13 L28 1 16 15 Q38 13 49 32 Q55 43 44 58 Q35 57 21 52 C7 47 0 73 -27 58 C-37 49 -43 48 -62 50 L-53 39 -77 41 C-49 28 -45 2 -10 -16Z',g(-8,-3,23,62,'#693582','#250e3c','#582570','#180e2c'),K,3.5);
 f('M-49 40 Q-29 8 24 22 Q-2 25 -9 38 C-10 26 -25 25 -49 40 M6 54Q32 24 38 53Q24 42 6 54','#7b399a');
 l('M-58 48 Q-40 45 -28 55 Q-16 65 -1 56 Q24 42 34 49 L44 54 Q55 39 42 28',cool,2.5);
 l('M-9 55Q25 35 39 49 M-29 51Q-15 50 10 32','#b655a1',1.7);
 // Ragged velvet cloak. Different points on the hem lag the shoulder.
 const tail=sweep*11+fling*7, billow=11*S(t*5.1+2), up=7*S(t*6.1+4);
 const cape=`M26 -18 C-38 -37 -73 ${billow-18} -120 ${-18+tail} Q-149 ${-21+tail} -177 ${-39+tail} Q-158 ${-10+tail} -129 ${-3+tail} L-144 ${1+tail} L-128 ${7+tail} Q-149 ${10+tail} -163 ${30+tail} C-128 ${12+tail} -106 ${36+billow} -80 ${24+billow} L-89 ${36+billow} Q-64 23 -50 25 L-58 34 C-24 34 1 20 21 6Z`;
 p(cape,g(-76,-25,-83,30,'#9b60d1','#482363','#211329','#140b1a','#77336c'),K,3.6);
 f(`M17 -12 C-41 -20 -107 ${25+billow} -156 ${-21+tail} Q-119 ${2+billow} -79 ${-8+billow} Q-123 ${12+billow} -109 ${12+tail} C-78 ${11+billow} -5 11 17 -12`,'#160b21');
 f(`M-151 ${23+tail} C-121 ${-1+tail} -68 ${39+billow} -13 -2 Q-63 ${35+billow} -92 ${16+billow} Q-95 ${28+billow} -101 ${24+billow} Q-125 ${13+tail} -151 ${23+tail}`,'#b52c44');
 l(`M-171 ${-34+tail}C-113 ${19+tail} -100 ${-33+billow} -14 -19 M-158 ${26+tail}Q-130 ${8+tail} -105 ${24+billow}`,cool,2.8);
 l(`M-140 ${37+tail} C-123 ${22+tail} -110 ${44+billow} -80 ${30+billow}`,'#37142c',2.7);
 // Neck, shawl, angular arms and long fingers.
 p('M1 -10 L31 -42 56 -20 26 5Z',g(36,-24,46,-7,'#253c42','#638043','#9cb34a'));
 p('M12 -32 Q26 1 49 -6 L33 12 7 7 -10 -20Z','#470d21');
 p('M16 -12 C32 -5 36 14 51 17 L78 17 76 38 45 41 37 35 38 44 C21 36 -10 22 -11 1 Q-8 -12 16 -12Z',violet(25,1,12,37),K,3.2);
 f('M-5 -1 Q6 -10 16 -2 L33 19 Q20 8 -1 9Z','#75439c');
 f('M-5 11 Q20 20 23 13 Q30 30 47 30 L75 23 73 36 42 37Z',K);
 l('M-6 9 Q-4 24 32 38 M47 39 L69 34',cool,1.8);
 p('M64 16L75 14 78 36 65 39Z',brass(63,13,64,38));
 p('M73 17L84 12 94 12 100 19 99 29 95 35 93 27 90 34 86 36 86 29 82 35 79 36 79 29 73 27Z',g(80,12,87,35,'#d2f771','#8db755','#395847'),K,2.55);
 l('M94 27L94 21 90 17 M86 29 L87 23 84 18 M80 28L79 23','#345340',1.5);
 l('M80 34L80 38 M87 34L88 36 M96 32L97 35',K,2.4);
 // Scraggly silver hair streams past the cloak.
 c.save();c.translate(35,-13+1.8*S(t*4));c.rotate(-.075+.064*S(3.6*t)-bank*.38);c.translate(-35,13);
 const hair=g(-30,-58,-24,0,'#c5bdf1','#776394','#2a153c','#ad8db5','#422850');
 const hairShape=`M48 -65 C7 -78 -17 ${up-51} -59 ${-44+billow} C-95 ${-37+billow} -113 ${-56+tail} -158 ${-41+tail} Q-126 ${-42+tail} -102 ${-27+tail} L-123 ${-26+tail} C-85 ${-8+billow} -70 ${-23+billow} -30 ${-18+up} L-57 ${-9+up} Q-28 ${-3+up} -2 -14 L-12 -5 Q28 -7 45 -22Z`;
 p(hairShape,hair,K,3.2);
 for(let i=0;i<9;i++){
 const a=S(t*5+i*.37),sy=-55+i*4,ey=sy+11+tail+5*S(t*7+i*.6),xx=-155+8*i+22*S(i*8);
 l(`M29 ${sy} C-19 ${sy-23+a*14} -39 ${sy+37+billow} -86 ${sy+13+billow} Q-120 ${ey-16+14*a} ${xx} ${ey}`,['#f4e6ff','#352438','#97779d','#e6cad1','#412659'][i%5],i%2?1.6:2.6)
 }
 // Hooked profile, hollow cheek, elongated lower jaw.
 const skin=g(19,-34,88,-20,'#285750','#689652','#b6d950','#e7f070');
 const profile='M22 -53 C31 -85 77 -81 79 -53 L77 -44 C87 -31 106 -23 105 -16 Q104 -8 95 -9 Q101 -18 84 -17 L76 -20 80 -13 76 -11 80 -8 72 -1 Q79 0 88 -4 Q88 6 78 11 Q69 15 54 5 L33 -13 L29 -20 L20 -32Z';
 p(profile,skin,K,3.3);
 f('M25 -38 Q53 -37 50 -22 L63 -28 62 -19 51 -21 54 -14 Q30 -6 34 -20 L29 -20Z','#37614b');
 f('M22 -52L78 -58 77 -44 Q63 -52 53 -41 L48 -37 41 -33 49 -26 44 -26 38 -37 29 -32Z','#274441');
 p('M34 -39 Q20 -41 9 -49 Q14 -30 29 -24 L36 -26Z','#86a951',K,2.5);
 f('M16 -42Q28 -38 31 -32L28 -30Z','#3a4340');
 // High dark orbital ridge with luminous yellow-orange slit eye.
 p('M40 -45 Q57 -50 68 -37 L75 -40 73 -33 Q68 -20 56 -26 L44 -33 51 -32Z','#161022',null);
 const blink=1-.95*pow(max(0,C(2.16*t-.76)),135);
 c.save();c.translate(61,-32);c.scale(1,blink);
 gl(2,-1,16,['#ffb40bb0','#ffab0061','#ffc40800']);
 p('M-11 -7Q-3 -3 10 -3Q4 12 -11 -7Z','#fff673','#10091a',1.6);
 oval(4,-.4,3.3,4.4,'#ff5b00');oval(4,-.4,1.15,4.1,K);oval(3,-1.6,1,1,light);gl(3,0,18,['#ffff6888','#ff7a004a','#ff5f0000']); c.restore();
 l('M43 -46Q54 -43 69 -37 L75 -41',K,4.5);
 l('M50 -48Q63 -47 69 -41 M39 -37L47 -35 M41 -31L48 -30 M77 -39Q80 -30 96 -23','#346047',1.9);
 f('M54 -22L46 -27Q33 -26 39 -19L48 -16 47 -20Z','#b8cb65');
 f('M70 -20 Q73 -27 80 -19L87 -17 Q77 -16 76 -19 Q73 -16 70 -20','#2c3d36');
 l('M82 -35 Q90 -27 101 -21 M76 9 Q84 5 85 1',light,2.1);
 oval(91,-27,2.1,2.1,'#667441',K,1.3);
 // A crooked row of teeth. The hinged grin opens unevenly.
 const jaw=1.9*S(t*9.3)+1.2*S(t*11.5);
 const grin=`M44 -18 Q56 -7 78 -14 L76 -9 79 -7 Q64 ${6+jaw} 44 -18Z`;
 p(grin,'#290d21','#1c1020',2.2);
 f('M49 -14L55 -12 56 -8Z M55 -12L61 -11 60 -6Z M62 -11L67 -11 66 -7Z M69 -11L74 -12 71 -6Z M74 -12L78 -13 76 -10Z','#fffbc2');
 f(`M61 ${-5+jaw*.4}L64 -6 65 ${-3+jaw*.56} 67 -6 69 ${-3+jaw*.55} 71 -6 73 ${-4+jaw*.4}L76 -7 74 ${-3+jaw*.3}Q69 ${jaw-1} 61 ${-5+jaw*.4}`,'#e9d398');
 l('M42 -20L42 -16 M47 -13Q52 -4 69 4 M64 6L69 8','#43623c',1.55);
 oval(28,-19,4.8,7.9,null,'#5b2023',4.7);oval(28,-19,4.8,7.9,null,gold,2.6);
 // Wind-bent hat with a brass crescent brooch.
 c.save();c.translate(33,-55);c.rotate(.032*S(5.4*t));c.translate(-33,55);
 const wv=fling*5;
 p(`M-35 -53 Q-35 -85 -60 ${-98+wv} C-74 ${-106+wv} -108 ${-84+wv} -122 ${-104+wv} Q-99 ${-95+wv} -72 ${-115+wv} Q-42 ${-132+wv} 5 -104 L2 -110 24 -102 Q48 -98 68 -62Z`,violet(-17,-116,-9,-61),K,3.4);
 l(`M-117 ${-102+wv} C-84 ${-85+wv} -64 ${-141+wv} -1 -108 Q47 -98 57 -76`,cool,3);
 f(`M-38 ${-110+wv}Q-15 -103 13 -82L-22 -85 27 -70 -22 -63 -27 -93 -60 ${-111+wv} -32 ${-103+wv}Z`,'#21142d');
 l('M-29 -78Q8 -97 24 -87 M25 -99Q37 -90 40 -85','#9555ae',1.6);
 p('M-31 -74Q21 -71 57 -87L67 -68 Q18 -50 -32 -57Z',g(-30,-70,63,-75,'#470e31','#d12732','#7c1233'),K,3);
 l('M-27 -73Q17 -70 57 -86','#fc7d36',2);
 p('M20 -78L43 -85 49 -66 24 -61Z',brass(22,-81,30,-61),K,2.4);
 p('M27 -75L39 -79 42 -70 30 -67Z','#431120',K,1.2);l('M45 -76L36 -73',gold,2.5);
 const brim='M-104 -78 C-38 -55 35 -46 94 -80 Q123 -95 125 -80 Q118 -55 61 -51 Q-24 -34 -80 -54 Q-99 -62 -104 -78Z';
 p(brim,g(9,-75,13,-41,'#ac70cc','#5a3086','#22132f','#120a1b'),K,3.7);
 f('M-71 -57Q-4 -48 56 -59Q87 -66 112 -78Q104 -62 56 -55 C-10 -42 -46 -49 -71 -57','#170c21');
 l('M-102 -76Q-43 -52 4 -58 Q60 -59 94 -78 Q119 -91 122 -80',cool,2.8);
 l('M73 -64 Q105 -75 118 -83',rim,2.4);
 c.restore();c.restore();c.restore()
}

function drawPumpkin(ctx,x,y,width,roll,yaw,style,t,night) {
  const c=ctx, s=style%3, pi=Math.PI, sin=Math.sin, cos=Math.cos;
  const fire=.916+.039*sin(19*t+3*s)+.032*cos(10.8*t+4*s)+.013*sin(28*t+2*s);
  const gradient=(g,stops)=>{for(const [x,color] of stops)g.addColorStop(x,color);return g};
  const linear=(x,y,a,b,stops)=>gradient(c.createLinearGradient(x,y,a,b),stops);
  const radial=(x,y,r,stops)=>gradient(c.createRadialGradient(x,y,0,x,y,r),stops);
  const begin=(x,y)=>{c.beginPath();c.moveTo(x,y)};
  const line=(x,y)=>c.lineTo(x,y);
  const curve=(...p)=>c.bezierCurveTo(...p);
  const arc=(...p)=>c.quadraticCurveTo(...p);
  const fill=(color)=>{c.fillStyle=color;c.fill()};
  const stroke=(color,w)=>{c.strokeStyle=color;c.lineWidth=w;c.stroke()};
  const oval=(x,y,w,h,color,a=0)=>{c.beginPath();c.ellipse(x,y,w,h,a,0,2*pi);fill(color)};
  c.save();
  c.translate(x,y);c.rotate(roll);c.scale(width/100,width/100);
  c.lineJoin='round';c.lineCap='round';
  c.save();
  c.globalAlpha*=fire*(night?1:.53);
  c.fillStyle=radial(0,1,80,[[0,'#ffb635'],[.45,'#ff8c0db5'],[.61,'#ff81084a'],[1,'#ff700000']]);
  c.fillRect(-80,-80,160,162);
  c.restore();
  // Knotted stem and curled tendril.
  c.save();
  c.translate(2*sin(yaw),0);c.scale(cos(yaw)*(s===2?-1:1),1);
  begin(4,-35);curve(10,-49,22,-47,20,-53);curve(18,-59,11,-48,16,-51);
  stroke('#29192b',3.2);stroke('#999434',1.5);
  begin(-8,-31);curve(-3,-43,-9,-52,-16,-53);line(-12,-59);curve(2,-57,4,-41,10,-32);c.closePath();
  stroke('#361729',5);
  fill(linear(-9,-42,4,-46,[[0,'#51502a'],[.34,'#939034'],[.58,'#bdb647'],[.77,'#727026'],[1,'#38422b']]));
  begin(-13,-54);line(-11,-57);arc(-5,-55,-2,-50);stroke('#fff68c',1.7);
  begin(1,-35);arc(3,-47,-7,-53);stroke('#2a3827',1.5);
  c.restore();
  begin(0,-35);
  curve(7,-40,16,-41,22,-36);curve(39,-39,51,-18,49,1);
  curve(49,19,39,33,28,32);curve(20,40,11,37,8,36);arc(5,39,0,39);
  arc(-5,39,-8,36);curve(-11,37,-20,40,-28,32);curve(-39,33,-49,19,-49,1);
  curve(-51,-18,-39,-39,-22,-36);curve(-16,-41,-7,-40,0,-35);
  c.closePath();
  stroke(night?'#ffd674':'#ffe2a681',night?6.9:6.5);
  stroke('#38142a',4.4);
  fill(linear(0,-40,0,39,[[0,'#e54a07'],[.19,'#ff9820'],[.43,'#ff7b08'],[.68,'#eb4403'],[.89,'#bd2504'],[1,'#771921']]));
  c.save();c.clip();
  // Ribs follow the surface as the head turns.
  for(let k=-4;k<=4;k++){
    const a=k*.62+yaw;
    if(Math.abs(a)>1.56)continue;
    const u=sin(a);
    c.save();c.globalAlpha*=Math.min(1,cos(a)*3);
    begin(11*u,-36);curve(57*u,-45,57*u,42,11*u,38);
    stroke('#73201822',7.5);stroke('#7f16132e',3.4);stroke('#78121b50',1.25);
    const w=cos(a);
    begin(11*u+3*w,-36);curve(54*u+5*w,-44,56*u+4*w,38,11*u+3*w,37);
    stroke('#ffd76544',4.1*w);
    c.restore();
  }
  c.fillStyle=radial(-5,-13,54,[[0,'#ffbb3000'],[.6,'#f06b0400'],[.86,'#7a0a1352'],[1,'#460a1b9e']]);
  c.fillRect(-51,-41,102,83);
  begin(-46,-9);curve(-45,-26,-30,-36,-24,-33);arc(-11,-41,-3,-35);
  stroke('#ffbc39',3.8);
  begin(-43,-19);arc(-38,-30,-30,-31);stroke('#fff38a',2.5);
  begin(-20,-34);arc(-16,-37,-10,-36);stroke('#fff470',2.35);
  begin(22,-33);arc(37,-34,44,-13);stroke('#ffac37',1.8);
  begin(44,12);arc(37,28,29,28);stroke('#ff8e0f',1.45);
  begin(-39,20);arc(-26,36,-13,33);stroke('#ff6714',1.35);
  // Cylindrical projection for the cutouts, with a slight upturn at the sides.
  const co=cos(yaw),si=sin(yaw);
  const uv=(a,b)=>{
    const px=co*a + si*Math.sqrt(Math.max(0,46*46-a*a-b*b*.9));
    return [px,b+(a*a-px*px)*.0017];
  };
  const cut=(points)=>{
    for(let i=0;i<points.length;i+=2){
      const p=uv(points[i],points[i+1]);
      if(i===0)begin(...p);else line(...p);
    }c.closePath();
  };
  const eyes=[
    [6,-9,32,-21,28,-8,24,-4,18,-3,12,-4],
    [8,-4,23,-21,31,-3,21,-5,20,-9,16,-9,15,-5],
    [6,-15,18,-20,31,-19,26,-6,20,-2,12,-4],
  ][s];
  const mouths=[
    [-34,3,-25,9,-18,11,-17,16,-10,17,-10,12,3,13,3,17,9,17,10,12,22,10,34,3,27,17,18,22,16,19,11,20,11,25,-4,27,-4,22,-11,22,-12,25,-23,20,-30,13],
    [-33,5,-22,11,-8,13,-8,18,-1,18,0,13,13,12,13,16,19,15,20,10,33,5,24,19,7,27,6,22,-1,22,-2,27,-15,25,-27,17],
    [-35,2,-26,10,-19,8,-13,16,-6,11,1,17,8,10,15,14,22,7,27,9,34,2,29,15,19,22,16,19,8,27,1,23,-6,28,-14,21,-21,23,-30,15],
  ][s];
  const shapes=[eyes,eyes.map((v,i)=>i%2?v:-v),[-5,6,0,-2,5,6],mouths];
  for(let i=0;i<shapes.length;i++){
    const a=shapes[i],w=i===2?4:6.6;
    cut(a);
    stroke('#ffad28b5',w+2);
    stroke('#4e101c',w);stroke('#220e20',w*.69);
    fill('#85200a');
    c.save();
    c.globalAlpha*=fire;
    fill(linear(0,i===3?7:-17,0,i===3?27:4,[[0,'#ffba22'],[.48,'#fffa8a'],[.78,'#fffcd4'],[1,'#ffbd23']]));
    c.restore();
  }
  c.restore();
  c.restore();
}

// Input time is the elapsed time in this pass, independent of wall time.
export function halloween(ctx,t,night,reverse=night){
 const c=ctx,{sin:S,cos:C,PI,abs,max,min,pow}=Math,tau=PI*2;
 const clamp=u=>min(1,max(0,u)),smooth=(a,b,x)=>{let u=clamp((x-a)/(b-a));return u*u*(3-2*u)},lerp=(a,b,u)=>a+(b-a)*u;
 const rand=i=>{let a=S(i*992.7129+42.865)*4512.571;return a-Math.floor(a)};
 const spark=(x,y,r,color)=>{c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,tau);c.fill()};
 function halo(x,y,r,color,k=1){if(k<=.001||r<.1)return;
 const grad=c.createRadialGradient(x,y,0,x,y,r);grad.addColorStop(0,color+'ff');grad.addColorStop(.36,color+'79');grad.addColorStop(1,color+'00');
 c.save();c.globalAlpha*=clamp(k);c.fillStyle=grad;c.fillRect(x-r,y-r,2*r,2*r);c.restore()}
 function trace(x,y,X,Y,col,w){c.lineWidth=w;c.strokeStyle=col;c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.stroke()}
 function flitter(x,y,r,s){c.save();c.translate(x,y);c.rotate(s);c.scale(r,r*1.42);c.beginPath();for(let i=0;i<8;i++){let rad=i%2?.22:1;c.lineTo(C(PI*i/4)*rad,S(PI*i/4)*rad)} c.closePath();c.fillStyle='#fffea1';c.fill();c.restore()}
 // Shoulders carry the wing, wrists fold on recovery, then the long digits open in order.
 function bat(x,y,size,id,bank,phase,fire){
 if(size<.8||x<-40||x>1320)return;
 let a=S(phase),tip=S(phase-.88),lift=C(phase);
 c.save();c.translate(x,y);c.rotate(bank);c.scale(size/60,size/60);
 const light=night?'#cbb3fe':'#281131';
 for(let side of [-1,1]){
 c.save();c.scale(side*(1+side*.28*S(bank)),1);
 const elbow=10.2+2.2*C(phase),ey=-6-9*a,
 wrist=19.8-3.6*a*a+lift*3,wy=-6-a*15,
 end=31.5-6.2*a*a+3*lift,ty=1-13*a-8*tip;
 c.beginPath();c.moveTo(2,-2);c.quadraticCurveTo(elbow*.72,ey+1,elbow,ey);
 c.lineTo(wrist,wy);c.quadraticCurveTo(wrist+7,wy+1,end,ty);
 c.quadraticCurveTo(end-9,ty-3,wrist+.4,wy+14);
 c.quadraticCurveTo(wrist-6,wy+7,elbow-1,ey+14);
 c.quadraticCurveTo(elbow-5,ey+10,1.2,7);c.closePath();
 c.fillStyle=fire>.42?'#5f132a':'#24122f';c.fill();
 c.strokeStyle=night?'#bc8cfc':'#150c20';c.lineWidth=night?2.4:2;c.stroke();
 c.beginPath();c.moveTo(1,-2);c.lineTo(elbow,ey);c.lineTo(wrist,wy);
 c.quadraticCurveTo(wrist+6,wy+.2,end,ty);c.lineWidth=3.2;c.strokeStyle='#0c0713';c.stroke();
 c.beginPath();c.moveTo(wrist,wy);c.lineTo(wrist+.4,wy+14);c.moveTo(wrist,wy);c.lineTo(elbow-1,ey+14);
 c.lineWidth=1.4;c.strokeStyle=fire>.35?'#ffa548':'#85406f';c.stroke();
 c.beginPath();c.moveTo(3,-4);c.lineTo(elbow,ey-1);c.lineTo(wrist,wy-1);c.lineTo(end,ty-1);
 c.lineWidth=night?2.1:1;c.strokeStyle=fire>.35?'#ffed80':night?'#d9c4ff':'#743561';c.stroke();
 c.restore()}
 c.beginPath();c.moveTo(-4,-10);c.lineTo(0,-6);c.lineTo(4,-10);c.bezierCurveTo(6,-3,5,4,0,10);c.bezierCurveTo(-5,4,-6,-3,-4,-10);c.closePath();c.fillStyle='#100b19';c.fill();
 for(let s of [-1,1])spark(2.15*s,-2,1.45,night?'#ffb133':'#ff5a15');
 c.restore();
 }
 const flat=night?335:365;
 function pose(s){
 const x=-153+151*s+6*S(2.22*s);
 let middle=Math.exp(-(((x-640)/155)**2));
 let y=flat+(night?8:11)*S(2.2*s-1.4)+4*C(4.15*s)-middle*(night?14:13)+7*S(1.1*s);
 const angle=.083*C(2.2*s-1.4)-.059*S(4.15*s)+.032*C(1.1*s)-.04;
 const screenX=reverse?1280-x:x;
 const zone=(l,r)=>smooth(l-86,l+4,screenX)*smooth(r+90,r,screenX);
 let text=Math.max(zone(35,115),zone(365,681),zone(960,1250));
 const scale=(night?.469:.509)+.017*S(s*1.58-2)+.012*S(.78*s)-(night?.028:.012)*text;
 const minY=(night?293:319)+(122+55*angle)*scale;
 y=lerp(y,minY+2.5*S(s*2.42)+.55,text*.88);
 const cap=(night?401:446)-scale*(98+Math.max(0,-angle*165))-4;
 y=Math.min(y,cap);

 return {x,y,angle,scale}
 }
 function wand(s){let {x,y,angle:a,scale:k}=pose(s);return [x+(-190*C(a)-74*S(a))*k,y+(74*C(a)-190*S(a))*k]}
 c.save();c.lineJoin='round';c.lineCap='round';
 if(reverse){c.translate(1280,0);c.scale(-1,1)}
 const {x,y,angle,scale}=pose(t);
 // Cinders spring from the brush, curl in the wake and expire.
 for(let i=0;i<106;i++){
 const life=.39+.83*rand(4*i+19),age=(t+13*rand(6*i+8))%life,u=age/life;
 const [bx,by]=wand(t-age),xx=bx-u*(56+45*rand(i)),yy=by+u*(S(i*17)*21-10)-18*u*u+6*S(6*t-i)*u;
 if(xx<-10||xx>1290)continue;
 c.save();c.globalAlpha=clamp(1-u*u)*.92;let r=(.6+1.5*rand(i*2+6))*(1-.55*u);
 let green=i%6===1;
 halo(xx,yy,6*r,green?'#7bed61':'#ff5704',.68);
 if(i%14===0)flitter(xx,yy,2*r+.5,t*.8);else spark(xx,yy,r,green?'#dfff81':i%3?'#ffdc43':'#ffffc3');c.restore()
 }
 // successive vortices pull the animals into the face before releasing them.
 const events=[[4.61,207,night?342:367,0],[7.04,485,night?339:379,2],[10.33,987,night?342:376,1]];
 function vortex(tt){
 let e=events.reduce((a,b)=>abs(a[0]-tt)<abs(b[0]-tt)?a:b);
 const [tick,bx,by,style]=e,dt=tt-tick,hue=style===2?-1:1;
 const gather=smooth(-1.18,-.18,dt)*(1-smooth(.52,1.15,dt)), lock=smooth(-.48,-.07,dt)*(1-smooth(.41,.8,dt));
 return {dt,bx,by:by+4*S(4*dt),style,hue,gather,lock,w:((night?99:112)+(style===2?4:0))*(1+.045*S(4.8*dt))}
 }
 const {dt,bx,by,style,hue,gather,lock,w}=vortex(t);
 if(gather>.002){
 halo(bx,by,w*1.2,'#7d36ba',gather*(night?.32:.56));halo(bx,by,w*.9,'#fa4903',gather*.67);
 c.save();c.globalAlpha=gather*(1-.79*lock);
 for(let i=0;i<5;i++){
 c.beginPath();const q=hue*t*6.1+i*1.256;
 c.ellipse(bx,by,w*(.5+.077*C(t*6+i)),.38*w,.13*S(t*3),q,q+.85);
 c.lineWidth=1.85;c.strokeStyle=i%2?'#ffb735':'#fcb584';c.stroke();
 }
 c.restore();
 }
 // Each animal owns its frequency, flock slot, and target on the carved silhouette.
 const count=37;
 for(let i=0;i<count;i++){
 const free=i>28,ix=rand(i*19+57),
 lag=free?.85+ix*.62:1.25+ix*1.98, leader=pose(t-lag);
 let tx=leader.x+15*S(4*t+i*2.4)+18*S(1.81*t+i*4)-12,ty=flat+30*S(i*11.6+2.2*t)+15*C(i+.79*t)+6*S(t*4.1+i*2);
 const phase=(3.4+1.7*rand(i*9+13))*tau*t+3*i+.65*S(i+2.5*t);
 let alpha=1,bk=.32*S(2.4*t+i*1.72)+.12*C(t*6+i);
 let width=(free?18:21)+12*rand(i*8+17)+3*C(i+3.1*t),shine=0;
 if(!free&&gather>0){
 let a=i*2.39996+hue*(dt<0?-5.5*dt*dt:6.5*max(0,dt-.31)**2);
 let k=(1-.56*lock)*(.35+.52*rand(i*3+131));
 if(i<15)k=.53+.06*C(t*6+i);
 let dx=bx+w*k*C(a),dy=by+w*k*.68*S(a);
 if(dt>.38){
 const burst=1.38*smooth(.4,1.21,dt);dx+=burst*C(a)*62;dy+=burst*S(a)*33;
 }
 let alphaG=gather;
 if(dt<0)alphaG=pow(gather,1+.36*C(i*7));else alphaG=pow(gather,1+.3*S(i*6));
 tx=lerp(tx,dx,alphaG);ty=lerp(ty,dy,alphaG);
 bk+=alphaG*(1-lock)*.9*C(a);alpha=1-lock;
 width*=1-.53*lock;shine=alphaG;
 }
 if(alpha>.001){c.save();c.globalAlpha*=alpha;
 if(shine>0)halo(tx,ty,width*.66,'#ff6b00',smooth(.1,.5,shine)*shine*.77);
 bat(tx,ty,width,i,bk,phase,shine);c.restore()}
 }
 if(gather>.002){
 if(lock>.001){
 c.save();c.globalAlpha=lock;
 drawPumpkin(c,bx,by,w*(.67+.33*lock),.075*hue*S(5*dt),-.185*hue*S(4.75*dt),style,t,night);
 c.restore()
 }
 for(let i=0;i<73;i++){
 const a=i*2.4+dt*(2.45+rand(i)*1.5)*hue,r=w*(.48+.12*rand(i)+.61*(1-lock)*rand(i+5)),xx=bx+r*C(a),yy=by+.78*r*S(a),br=1.1+.75*C(i+t*11);
 c.save();c.globalAlpha*=gather*(1-.72*lock)*(.81+.17*C(t*5+i));
 halo(xx,yy,br*4,'#ff5500',.98);trace(xx,yy,xx+br*4*S(a)*hue,yy-br*3*C(a)*hue,'#ffc655',br*1.3);spark(xx,yy,br,'#ffe391');c.restore()
 }
 }
 if(x>-134&&x<1430){
 c.save();c.translate(x,y);c.rotate(angle);c.scale(scale,scale);
 halo(-5,0,185,night?'#9e62ff':'#a34d93',night?.43:.18);
 halo(-166,61,53,'#ff8516',night?.51:.34);
 drawWitch(c,t,night,angle);
 c.restore()
 }
 c.restore()
}
