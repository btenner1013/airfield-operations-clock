export const presentLifetime=2.85;
export const santaDropSchedule = [
  {at: 3.55, size: 16, color: "#d62d42", ribbon: "#ffe085", spin: 4.1, drift: 58},
  {at: 3.66, size: 13, color: "#0c9a73", ribbon: "#fff1a0", spin: -5.3, drift: 22},
  {at: 3.85, size: 16, color: "#426fce", ribbon: "#fff3bf", spin: 6.2, drift: 71},
  {at: 3.94, size: 12, color: "#eeab25", ribbon: "#5d2542", spin: -4.4, drift: 37},
  {at: 4.17, size: 16, color: "#c33dae", ribbon: "#ffe694", spin: 3.7, drift: 30},
  {at: 4.34, size: 13, color: "#cf5624", ribbon: "#fff1ab", spin: -3.2, drift: 62},
] as const;

export function paintFallingPresent(
  ctx: CanvasRenderingContext2D, spec: typeof santaDropSchedule[number], age: number,
  x: number, y: number, sign: number, sizeFactor: number,
) {
  const {size, color, ribbon, spin, drift} = spec;
  ctx.save();
  const opening=.33, underCanopy=Math.max(0,age-opening);
  const descent=age<opening?90*age**2:90*opening**2+72*underCanopy;
  const swing=underCanopy>0?Math.sin(underCanopy*3.6+spin)*Math.min(7,underCanopy*18):0;
  ctx.translate(x + sign * (drift * (1 - Math.exp(-age * 1.65))+swing), y + descent);
  ctx.scale(sizeFactor, sizeFactor);
  ctx.globalAlpha = Math.min(1, Math.max(0, (presentLifetime - age) / .56));
  if(underCanopy>0){
    const inflate=Math.min(1,underCanopy/.26);
    ctx.save();
    ctx.rotate(sign*swing*.024);
    ctx.scale(inflate,inflate);
    ctx.lineJoin="round";
    ctx.lineWidth=1.6;
    ctx.strokeStyle="#211426";
    for(const side of [-1,1]){
      ctx.beginPath();ctx.moveTo(4*side,-5);ctx.lineTo(16*side,-23);ctx.stroke();
      ctx.strokeStyle="#fff6db";ctx.lineWidth=.84;
      ctx.stroke();ctx.strokeStyle="#211426";ctx.lineWidth=1.6;
    }
    const canopy=new Path2D("M-17 -23 C-15 -43 15 -43 17 -23 Q11 -28 6 -23 Q0 -27 -6 -23 Q-12 -27 -17 -23Z");
    ctx.fillStyle="#fff7dc";ctx.fill(canopy);
    ctx.fillStyle=color;
    ctx.fill(new Path2D("M0 -38 Q-7 -35 -7 -24 Q0 -27 7 -24 Q7 -35 0 -38Z"));
    ctx.stroke(canopy);
    ctx.restore();
  }
  ctx.rotate(sign * (underCanopy>0?swing*.032:age*spin*.6));
  ctx.fillStyle = color;
  ctx.strokeStyle = "#211426";
  ctx.lineJoin = "round";
  ctx.lineWidth = 2.4;
  ctx.fillRect(-size / 2, -size / 2, size, size);
  ctx.strokeRect(-size / 2, -size / 2, size, size);
  ctx.fillStyle = "#ffffff42";
  ctx.fillRect(-size / 2 + 1, -size / 2 + 1, size - 2, size * .29);
  ctx.fillStyle = ribbon;
  ctx.fillRect(-1.5, -size / 2, 3, size);
  ctx.fillRect(-size / 2, -.7, size, 2.6);
  ctx.strokeStyle = ribbon;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(0, -size / 2);
  ctx.bezierCurveTo(-8, -size / 2 - 3, -4, -size / 2 - 8, 0, -size / 2);
  ctx.bezierCurveTo(5, -size / 2 - 8, 9, -size / 2 - 3, 0, -size / 2);
  ctx.stroke();
  ctx.restore();
}
