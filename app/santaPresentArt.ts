export const presentLifetime=2.85;
export const santaDropSchedule = [
  {at: 3.55, size: 16, color: "#d62d42", ribbon: "#ffe085", spin: 4.1, drift: 58},
  {at: 3.66, size: 13, color: "#0c9a73", ribbon: "#fff1a0", spin: -5.3, drift: 22},
  {at: 3.85, size: 16, color: "#426fce", ribbon: "#fff3bf", spin: 6.2, drift: 71},
  {at: 3.94, size: 12, color: "#eeab25", ribbon: "#5d2542", spin: -4.4, drift: 37},
  {at: 4.17, size: 16, color: "#c33dae", ribbon: "#ffe694", spin: 3.7, drift: 30},
  {at: 4.34, size: 13, color: "#cf5624", ribbon: "#fff1ab", spin: -3.2, drift: 62},
] as const;

// Chutes share the clock's time base. The opening sail slows the parcel
// continuously and its lines pivot at the load so the gift never detaches.
export function paintFallingPresent(
  ctx: CanvasRenderingContext2D, spec: typeof santaDropSchedule[number], age: number,
  x: number, y: number, sign: number, sizeFactor: number,
) {
  if(age<0 || age>=presentLifetime)return;
  const {size,color,ribbon,spin,drift}=spec;
  const index=santaDropSchedule.indexOf(spec);
  const fall=.36, free=Math.min(age,fall), floating=Math.max(0,age-fall);
  const ease=(n:number)=>{const u=Math.max(0,Math.min(1,n));return u*u*(3-2*u);};
  const open=ease(floating/.38);
  const swing=Math.sin(floating*3.35+spin*.75)*open;
  const descent=178*free*free+61*floating+(356*fall-61)*(1-Math.exp(-7*floating))/7;
  // Fan out in release order so the two close pairs don't stack on landing.
  const spread=(index-2.5)*(sizeFactor>1.1?35:23)*ease(age/1.15);
  const displacement=51*(1-Math.exp(-2.4*age))+spread+5*swing+drift*.07*open;
  ctx.save();
  ctx.translate(x+sign*displacement,y+descent);
  ctx.scale(sizeFactor,sizeFactor);
  ctx.lineJoin="round";ctx.lineCap="round";
  ctx.globalAlpha=ease(age/.09)*ease((presentLifetime-age)/.6);
  const rim="#311b32";
  if(floating>0){
    ctx.save();ctx.rotate(-sign*swing*.155);
    ctx.scale(open*(1+.082*Math.sin(floating*9.6)*Math.exp(-floating*1.6)),ease(floating/.27));
    for(const layer of [0,1]){
      ctx.beginPath();
      for(const z of [-16,-6,6,16]){ctx.moveTo(Math.sign(z)*4,-4);ctx.lineTo(z,-22);}
      ctx.strokeStyle=layer?"#fff3cf":rim;ctx.lineWidth=layer?.87:1.82;ctx.stroke();
    }
    ctx.beginPath();ctx.moveTo(-17,-22);
    ctx.bezierCurveTo(-15,-43,15,-43,17,-22);
    for(const a of [17,5.68,-5.64])ctx.quadraticCurveTo(a-5.66,-26,a-11.33,-22);
    ctx.closePath();
    const silk=ctx.createLinearGradient(0,-38,0,-22);
    silk.addColorStop(0,"#fffdfa");silk.addColorStop(.63,"#fff3d7");silk.addColorStop(1,"#cf9f6f");
    ctx.fillStyle=silk;ctx.fill();ctx.strokeStyle=rim;ctx.lineWidth=1.36;ctx.stroke();
    ctx.beginPath();ctx.moveTo(0,-37.8);ctx.quadraticCurveTo(-6,-35,-6,-22);
    ctx.quadraticCurveTo(0,-26,6,-22);ctx.quadraticCurveTo(6,-35,0,-37.8);
    ctx.fillStyle=color;ctx.fill();
    ctx.beginPath();ctx.moveTo(-14,-26);ctx.quadraticCurveTo(-13,-32,-6,-35);
    ctx.lineWidth=1.1;ctx.strokeStyle="#ffffffce";ctx.stroke();
    ctx.restore();
  }
  ctx.rotate(sign*(spin*age*.61*(1-open)+swing*.19));
  const h=size/2;
  ctx.lineWidth=1.9;ctx.strokeStyle=rim;ctx.fillStyle=color;
  ctx.fillRect(-h,-h,size,size);ctx.strokeRect(-h,-h,size,size);
  ctx.fillStyle="#28152c52";ctx.fillRect(-h,h-3,size,3);
  ctx.fillStyle=color;ctx.fillRect(-h-.85,-h,size+1.7,4);ctx.strokeRect(-h-.85,-h,size+1.7,4);
  ctx.fillStyle="#ffffff5c";ctx.fillRect(-h,-h+.45,size,1.3);
  ctx.fillStyle=ribbon;ctx.fillRect(-1.54,-h,3.08,size);
  ctx.fillRect(-h,-.1,size,2.23);
  ctx.beginPath();ctx.moveTo(0,-h);
  ctx.bezierCurveTo(-9,-h-1,-4,-h-9,0,-h);ctx.bezierCurveTo(4,-h-9,9,-h-1,0,-h);
  ctx.strokeStyle=ribbon;ctx.lineWidth=1.9;ctx.stroke();
  ctx.restore();
}
