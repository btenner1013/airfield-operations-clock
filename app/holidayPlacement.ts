// Use the live bottom of the header and top of the instruments. A small
// safety margin covers the clock's independent burn-in shift between resizes.
export function holidayBounds(width: number, headerBottom: number, panelTop: number) {
  if (![width, headerBottom, panelTop].every(Number.isFinite) || width <= 0) return null;
  const top = Math.max(0, Math.ceil(headerBottom) + 2);
  const bottom = Math.floor(panelTop) - Math.max(7, Math.min(20, Math.ceil(width * .008)));
  if (bottom - top < 36) return null;
  return { top, height: bottom - top, width: Math.floor(width) };
}

// Anchor the lowest visible foot, ignoring transparent padding. Takeoff,
// landing and ground movement all reference the same line.
export function groundPlacement(w: number, h: number, width: number, height: number,
  footY: number, maxWidth: number, maxHeight: number) {
  const scale = Math.min(w * maxWidth / width, h * maxHeight / height);
  const baseline = h - Math.max(2, Math.ceil(h * .009));
  return { scale, baseline, top: baseline - footY * scale };
}

export function leprechaunPlacement(w: number, h: number) {
  // The smallest stacked layout has little space between Zulu and the fold.
  // On a wide TV the header and digits use less of the screen. Cap by width
  // as well as height so the figure never grows to fill that extra sky.
  const short = w < 620 && h < 300;
  const width = short ? .226 : w >= 1100 ? .15 : .345;
  const stopShift = short ? 0 : w * .072 * Math.max(0, Math.min(1, (610 - w) / 200));
  return { ...groundPlacement(w, h, 284, 183, 174, width, .425), stopShift };
}

// The source path spans x = -85 to 1400. Preserve its timing while providing
// enough run-in and run-out for the larger relative size on narrow phones.
export function turkeyPlacement(w: number, h: number) {
  const size = Math.min(h * .33 / 166, w * (w < 650 ? .225 : .126) / 218);
  const scale = Math.max(w / 1280, (w + 270 * size) / 1450);
  // The original shadow extends 13 logical units below the toes.
  const baseline = h - Math.ceil(14 * size) - 2;
  return {size, baseline, scale, left: (w - 1280 * scale) / 2};
}

export function easterPlacement(w: number, h: number, stage: HolidayStage) {
  // The original cross spans y=235..405. The birds launch at its centre
  // and climb to the top of the original 1280-wide sky.
  const bottom = h * (stage.stacked ? .82 : .87);
  const scale = Math.min(w / (stage.stacked ? 830 : 1190), h * .46 / 170,
    (bottom + stage.headroom - 6) / 411);
  return {scale, left:w / 2 - 640 * scale, top:bottom - 405 * scale};
}

export function halloweenPlacement(w:number, h:number, night:boolean) {
  // The witch and bat formations occupy a narrow band in the original.
  const scale = Math.min(w / 1280, h / 259);
  const center = Math.min(h * .73, h - 113 * scale - 3);
  return {scale, left:w / 2 - 640 * scale, top:center - (night ? 335 : 365) * scale};
}

export type HolidayStage = {
  headroom: number;
  clockTop: number;
  clockBottom?: number;
  zuluFootBottom?: number;
  obstacles: { left: number; right: number; bottom: number }[];
  stacked?: {localBottom:number; dateTop:number; dateBottom:number; zuluTop:number; zuluBottom:number};
};

export function yearPlacement(w: number, stage: HolidayStage) {
  const limit = stage.clockTop - 5;
  const stacked = stage.headroom > w * .34;
  let size = w * (stacked ? .45 : .20);
  let ceiling = 5;
  for (const obstacle of stage.obstacles) {
    const gap = 2 * Math.max(0, obstacle.left - w / 2, w / 2 - obstacle.right) - 14;
    if (gap >= .135 * w) size = Math.min(size, gap);
    else if (gap < size) ceiling = Math.max(ceiling, obstacle.bottom + 4);
  }
  const space = Math.max(1, limit - ceiling);
  size = Math.min(size, space / .305);
  // Leave room for the highest ember after the break, even on a TV with a
  // relatively short header. The assembled year stays above the digits.
  size = Math.min(size, limit / .48);
  const center = Math.min(limit - size * .15,
    Math.max(ceiling + size * .15, stage.headroom * .78, size * .32));
  return { size, top: center - stage.headroom };
}
