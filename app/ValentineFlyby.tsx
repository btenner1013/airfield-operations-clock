import { valentinePassDurationMs as passDuration } from "./valentineSeason";
import sequence from "./valentineAnimation.json";
import type { HolidayStage } from "./holidayPlacement";
type Sprite = [number, number, number];
type Frame = [Sprite[], Sprite | null];
type Smoke = [number, number, number, number, number];
type Atlas = { aircraft: HTMLImageElement; smoke: HTMLImageElement };

const frames = sequence.frames as Frame[];
const smoke = sequence.smoke as Smoke[];
const min = Math.min, max = Math.max;

export function drawValentine(ctx: CanvasRenderingContext2D, w: number, h: number, t: number,
  mirrored: boolean, night: boolean, atlas: Atlas, stage?: HolidayStage) {
    const rows = stage?.stacked;
    const base = min(w / 370, h / 264);
    // Both lobes crest at y=39. Put the banking jets between the clock
    // rows, reserving the remaining flight path for the diagonal pass.
    // Very short phones have more open sky above the first clock.
    const middle = rows ? (rows.dateBottom + rows.zuluTop) / 2 : 0;
    const fit = (h - middle) / 220;
    const between = rows && fit >= .8 * base;
    const k = between ? min(base, fit) : base;
    const peak = between ? middle : rows && stage ? (stage.clockTop - stage.headroom) * .58 : 43 * k;
    const yAt = (y: number) => peak + (y - 39) * k;
    const xAt = (x: number) => {
      const d = x - 360, a = Math.abs(d);
      if (a <= 124) return w / 2 + d * k;
      const coast = Math.min(1, (a - 124) / 236);
      const extra = w / 2 - 360 * k;
      return w / 2 + Math.sign(d) * (a * k + extra * (extra < 0 ? coast : coast * coast));
    };
    const fade = max(0, min(1, (passDuration / 1000 - t) / 2.4));
    for (const [at, x, y, i, third] of smoke) {
      if (t < at + .075) continue;
      const age = t - at;
      const baseX = third && mirrored ? 720 - x : x;
      const driftX = (mirrored && third ? -1 : 1) * (age * 2.4 + Math.sin(i * 1.38 + age) * min(2.2, age * .55));
      const driftY = -age * .68 - Math.cos(i * .91 + age * .28) * min(2.6, age * .61);
      const size = max(7, (3.8 + min(6.1, age * .85)) * 2) * k;
      ctx.globalAlpha = max(.47, 1 - age * .072) * fade;
      ctx.drawImage(atlas.smoke, (i % 11) * 50, night ? 50 : 0, 50, 50,
        xAt(baseX + driftX) - size / 2, yAt(y + driftY) - size / 2, size, size);
    }
    ctx.globalAlpha = 1;
    const [pair, third] = frames[min(frames.length - 1, Math.floor(t * sequence.fps))];
    const drawJet = ([x, y, index]: Sprite, reflect: boolean) => {
      const tile = sequence.tile, size = tile * k * (rows ? 1.18 : 1);
      const srcX = (index % sequence.columns) * tile, srcY = Math.floor(index / sequence.columns) * tile;
      ctx.save();
      ctx.translate(xAt(reflect ? 720 - x : x), yAt(y));
      if (reflect) ctx.scale(-1, 1);
      if (rows) {
        ctx.shadowColor = night ? "rgba(203,232,255,.9)" : "rgba(3,13,26,.85)";
        ctx.shadowBlur = 2.4 * k;
      }
      ctx.drawImage(atlas.aircraft, srcX, srcY, tile, tile, -size / 2, -size / 2, size, size);
      ctx.restore();
    };
    for (const jet of pair) drawJet(jet, false);
    if (third) drawJet(third, mirrored);
    ctx.globalAlpha = 1;
}
