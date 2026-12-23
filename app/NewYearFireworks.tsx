"use client";

import { useMemo } from "react";
import HolidayCanvas, { type Paint } from "./HolidayCanvas";
import { yearPlacement, type HolidayStage } from "./holidayPlacement";
import { createNewYearSky } from "./holiday/fireworks.mjs";
import { burstDuration, fireworksCadenceMs, type FireworksMode } from "./newYearFireworks.ts";

type Mode = Exclude<FireworksMode, "off">;

function layout(w: number, h: number, stage: HolidayStage) {
  const height = stage.headroom + h;
  // A portrait runway diagram fills most of the header. Keep the rockets
  // below it while the gold digits use the gap just above the first time.
  const top = stage.stacked ? stage.headroom + .04*h : .09*height;
  const bottom = stage.stacked ? stage.headroom + .56*h
    : Math.max(top + .09*height, Math.min(stage.clockTop - 5, .47*height));
  const base = stage.stacked ? stage.headroom + .86*h
    : Math.min(.64*height, bottom + .164*height);
  const panel = stage.obstacles.find(box => box.left > .6*w);
  const right = !stage.stacked && panel ? panel.left - 8 : .987*w;
  // With side-by-side clocks the ZULU heading is near the centreline.
  // Leave it room even on a shallow landscape phone.
  const digits = yearPlacement(w, stage.stacked ? stage : {...stage, clockTop:stage.clockTop - 15});
  // The approved four numeral paths span 3.56 times their height.
  const yearHeight = digits.size / 3.68;
  const yearY = stage.headroom + digits.top;
  return {width:w, height, top, bottom, base, right, yearHeight, yearY};
}

// The Clock supplies both the season and elapsed time. No second timer or
// wall-clock lookup, including when the user returns to a suspended tab.
export function makePyro(year: number | null, mode: Mode, night: boolean): Paint {
  const july = year === null;
  const midnight = !july && mode === "midnight";
  const period = fireworksCadenceMs(night, midnight ? "midnight" : "regular");
  let context: CanvasRenderingContext2D | undefined;
  let paint: ReturnType<typeof createNewYearSky> | undefined;
  let stageRef: HolidayStage | undefined;
  let frame: ReturnType<typeof layout>;
  let fade: CanvasGradient;

  return (ctx,w,h,seconds,stage) => {
    if (!Number.isFinite(seconds) || seconds < 0) return;
    if (!paint || context !== ctx) {
      context = ctx;
      // July uses its own seeded red, white and blue show with no numerals.
      paint = createNewYearSky(ctx,year ?? 0,night,midnight,july);
      stageRef = undefined;
    }
    ctx.save();
    ctx.translate(0,-stage.headroom);
    if (stageRef !== stage || frame.width !== w || frame.height !== h + stage.headroom) {
      stageRef = stage;
      frame = layout(w,h,stage);
      fade = ctx.createLinearGradient(0,frame.bottom - 8,0,frame.base);
      fade.addColorStop(0,"rgba(0,0,0,0)");
      fade.addColorStop(.63,"rgba(0,0,0,.79)");
      fade.addColorStop(1,"rgba(0,0,0,1)");
    }
    // Include the previous volley at t=0 so the first frame, a resume and
    // the loop boundary all have the same continuously falling sparks.
    const elapsed = (seconds * 1000) % (4 * period);
    const cycle = Math.floor(elapsed / period), age = elapsed % period;
    if (age + period < burstDuration) paint(frame,(age + period)/1000,(cycle + 3)%4);
    paint(frame,age/1000,cycle);
    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = fade;
    ctx.fillRect(0,Math.floor(frame.bottom - 8),w,frame.height);
    ctx.restore();
  };
}

export default function NewYearFireworks({mode,night,year}: {mode:Mode;night:boolean;year:number|null}) {
  const paint = useMemo(() => makePyro(year,mode,night), [year,mode,night]);
  return <HolidayCanvas name={year === null ? "july" : "new-year"} throughHeader paint={paint} />;
}
