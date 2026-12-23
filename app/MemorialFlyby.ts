import { drawFlight, drawFlag } from "./holiday/memorial.mjs";
import type { HolidayStage } from "./holidayPlacement";

export const memorialImages = ["memorial/mustangs-day.webp", "memorial/mustangs-night.webp"];

function smooth(value: number) {
  const p = Math.max(0, Math.min(1, value));
  return p * p * (3 - 2 * p);
}

export function drawMemorial(c: CanvasRenderingContext2D, w: number, h: number, t: number,
  reverse: boolean, night: boolean, images: HTMLImageElement[], stage: HolidayStage) {
  if (!(t >= 0 && t < 20.5)) return;
  const top = stage.headroom;
  const stacked = !!stage.stacked || top > w * .34;
  c.save();
  if (t < 8.5) {
    // All source exposures fit within 426 px either side of the centerline
    // and 506 px below the top. Leave the original formation intact. On tall
    // screens lift it from the runway so it does not start behind the header.
    // The original crop reaches y=0 on the climb, so finish the lift before
    // that frame and align the master to the real screen edge.
    const scale = Math.min(w / (stacked ? 952 : 1920), (top + h) / 540);
    const lift = Math.max(0, (top + h) * .93 - scale * 506) * (1 - smooth(t / 5.6));
    // A close rim follows only the silhouette. Canvas shadows are in backing
    // pixels and must stay narrow even on small, high-density phone screens.
    const density = Math.abs(c.getTransform().a);
    c.shadowBlur = Math.max(1.25, Math.min(4, scale * 3.6)) * density;
    c.shadowColor = night ? "rgba(217,236,255,.94)" : "rgba(249,252,255,.96)";
    c.translate(w / 2 - 960 * scale, lift - top);
    c.scale(scale, scale);
    const plates = { day: images[0], night: images[1] };
    if (stacked) {
      // On phones the route crosses the tinted runway diagram. Light both
      // edges of the wings without moving or enlarging the exposure.
      c.shadowOffsetY = -density;
      drawFlight(c, plates, t, reverse, night);
      c.shadowOffsetY = density;
    }
    drawFlight(c, plates, t, reverse, night);
  } else {
    // The original staff spans y=334..1080 and is independent of the
    // approach direction. Keep the cloth and finial inside the usable sky.
    const age = t - 8.5;
    const room = h - (stage.zuluFootBottom ?? h);
    const fit = Math.min((h - 3) / 760, w * (stacked ? .315 : .19) / 375);
    // During the long hold the top of the flag waves about 470 source
    // pixels above the base. A scrolled or unusually short phone may have
    // no gap here. In that case keep the tribute behind the clock text.
    const scale = room > 88 ? Math.min(fit, (room - 5) / 490) : fit;
    const staffX = Math.min(w * (1290 / 1920), w * .965 - 380 * scale);
    c.translate(staffX - 1290 * scale, h - 2 - 1080 * scale);
    c.scale(scale, scale);
    c.beginPath();
    c.rect(0, 0, 1920, 1080);
    c.clip();
    c.globalAlpha *= smooth(age / .567) * (1 - smooth((age - 11.15) / .85));
    drawFlag(c, age, .35);
  }
  c.restore();
}
