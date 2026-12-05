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
  ctx.translate(x + sign * drift * (1 - Math.exp(-age * 1.65)), y - 20 * age + 108 * age * age);
  ctx.rotate(sign * (0.2 + age * spin));
  ctx.scale(sizeFactor, sizeFactor);
  ctx.globalAlpha = Math.min(1, Math.max(0, (1.72 - age) / .43));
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
