import { paintVeterans, veteranMode } from "./holiday/veterans.mjs";
import type { HolidayStage } from "./holidayPlacement";

// V2 has distinct bank angles, navigation lights and propeller frames for
// each approach. The atlas names do not correspond directly to illumination.
export function veteranImages(night: boolean, reverse: boolean): string[] {
  const stem = "holidays/vets-" + veteranMode(night, reverse);
  return [stem + "-0.webp", stem + "-1.webp"];
}

export function drawVeterans(c: CanvasRenderingContext2D, w: number, h: number, t: number,
  reverse: boolean, night: boolean, images: HTMLImageElement[], stage: HolidayStage) {
  if (w <= 0 || h <= 0 || !Number.isFinite(t) || t < 0 || images.length !== 2) return;
  const stem = "vets-" + veteranMode(night, reverse);
  const sheets = { [stem + "-0"]: images[0], [stem + "-1"]: images[1] };
  c.save();
  if (t < 10) {
    // Across all four original paths, aircraft occupy y=20..209 in a
    // 1280-wide frame. Use the lane between the two clocks when stacked.
    const scale = Math.min(w / 1280, (h + stage.headroom - 4) / 189);
    const center = stage.stacked
      ? (stage.stacked.dateBottom + stage.stacked.zuluTop) / 2
      : h * .65;
    const top = Math.max(2 - stage.headroom, Math.min(h - 2 - 189 * scale, center - 94.5 * scale));
    c.translate((w - 1280 * scale) / 2, top - 20 * scale);
    c.scale(scale, scale);
  } else {
    // Full staff stays at x=860 in both directions. Fit the 500-unit pole
    // to the available sky and clip the cloth at ground level as it rises.
    const baseline = h - 2;
    // The shortest portrait layouts have no runway between Zulu and the
    // viewport edge. Put the cloth between the clocks there instead.
    const gap = stage.stacked ? baseline - stage.stacked.zuluBottom : 0;
    const height = stage.stacked
      ? gap >= 90 ? gap - 36 : baseline - stage.stacked.dateBottom - 5
      : baseline - ((stage.clockBottom ?? stage.headroom + h * .54) - stage.headroom) - 3;
    const scale = Math.min(w / 970, Math.max(.2 * h, height) / 500);
    c.beginPath();
    c.rect(0, -stage.headroom, w, baseline + stage.headroom);
    c.clip();
    c.translate(w * 860 / 1280 - 860 * scale, baseline - 720 * scale);
    c.scale(scale, scale);
  }
  paintVeterans(c, t, night, reverse, sheets);
  c.restore();
}
