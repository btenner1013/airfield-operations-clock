import { paintTurkey } from "./holiday/thanksgiving.mjs";
import { turkeyPlacement } from "./holidayPlacement";

export function drawThanksgiving(c: CanvasRenderingContext2D, w: number, h: number, t: number,
  reverse: boolean, night: boolean) {
  const {size, baseline, scale, left} = turkeyPlacement(w, h);
  c.save();
  c.translate(left, baseline);
  c.scale(scale, scale);
  paintTurkey(c, t, night, reverse, 0, size / scale);
  c.restore();
}
