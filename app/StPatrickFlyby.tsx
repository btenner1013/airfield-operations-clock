import { stPatrickPose, stPatrickRainbowProgress } from "./stPatrickSeason";
import { leprechaunPlacement } from "./holidayPlacement";
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const ease = (n: number) => { const x = clamp(n); return x * x * (3 - 2 * x); };
const colors = ["#a956e4","#4e71f6","#41baf4","#3ee672","#f4e44c","#ffa53f","#ef4b54"];
// Deterministic small clovers, not additional coin particles: original GIF supplies the toss.
const clovers = Array.from({ length: 15 }, (_, i) => ({
  x: 55 + (i * 71 % 116), y: 58 + (i * 41 % 180), size: 6 + (i * 7 % 10), phase: i * 1.83
}));

export function drawPatrick(ctx: CanvasRenderingContext2D, w: number, h: number, t: number,
  mirrored: boolean, night: boolean, atlas: HTMLImageElement) {
  // The atlas includes transparent space under the boots. Rows 172–174 are the soles.
  const { scale, baseline: floor, stopShift } = leprechaunPlacement(w,h);
  const kx = w / 720, k = Math.min(w / 530, h / 275), oy = floor - 270 * k;
  ctx.save();
  if (mirrored) { ctx.translate(w,0); ctx.scale(-1,1); }
  const reveal = stPatrickRainbowProgress(t), fade = 1 - ease((t - 10.4) / 2.6);
  if (reveal > 0 && fade > 0) {
    ctx.save(); ctx.translate(w * .52, floor - 2.5*k);
    ctx.scale(Math.min(kx, k * 1.62),k);
    ctx.lineWidth = 4.2; ctx.lineCap = "round";
    ctx.globalAlpha = (night ? .88 : .81) * fade;
    ctx.shadowBlur = 2.6;
    for (const [i,c] of colors.entries()) {
      ctx.strokeStyle = c; ctx.shadowColor = c;
      const r = .922 + i * .016;
      ctx.beginPath(); ctx.ellipse(0,0,205*r,237*r,0,Math.PI,Math.PI + Math.PI*reveal); ctx.stroke();
    }
    ctx.restore();
  }
  const pose = stPatrickPose(t);
  if (t < 12.65) {
    // The exact source animation throws left. Reflect it relative to travel,
    // so the coins always fly toward the rainbow's center.
    const fw=284, fh=183, sx=(pose.frame%8)*fw, sy=Math.floor(pose.frame/8)*fh;
    // On stacked clocks the windsock shares the lower left corner. The
    // stationary toss belongs in the gap before the Julian date.
    const offset = stopShift * ease(t / 3.45) * (1 - ease((t - 7) / 5.65));
    ctx.save();ctx.translate(pose.x*kx + offset, floor); ctx.scale(-scale, scale);
    ctx.drawImage(atlas,sx,sy,fw,fh,-fw*.65,-174,fw,fh);
    ctx.restore();
  }
  clovers.forEach(({x,y,size,phase},i) => {
    const age = t - 5.65 - i*.08;
    if (age <= 0 || age >= 6.8) return;
    const aboveGround = y - 9*age;
    const alpha = clamp(age*2)*clamp((6.8-age)/1.2)*ease((aboveGround-size*.8)/8)*.92;
    if (alpha <= 0) return;
    ctx.save();
    ctx.translate((170+x+22*Math.sin(age*.6+phase))*kx,oy+(270-y+9*age)*k);
    ctx.scale(k,k); ctx.rotate(.35*Math.sin(age*1.5+phase));
    ctx.globalAlpha=alpha;ctx.strokeStyle="#398249";ctx.lineWidth=1.2;
    ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(size*.2,size*.6);ctx.stroke();
    ctx.fillStyle="#3bae54";
    for (const [lx,ly] of [[0,-.3],[-.27,.04],[.27,.04]]) {
      ctx.beginPath();ctx.ellipse(lx*size,ly*size,size*.23,size*.25,0,0,Math.PI*2);ctx.fill();
    }
    ctx.restore();
  });
  ctx.restore();
}
