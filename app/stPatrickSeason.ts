const memphis = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "numeric", day: "numeric" });
export const stPatrickPassDurationMs = 13_000;
function localDate(utcMs: number) {
  if (!Number.isFinite(utcMs) || Math.abs(utcMs) > 8.64e15) return null;
  const p = memphis.formatToParts(utcMs);
  const value = (name: string) => Number(p.find(part => part.type === name)?.value);
  return { month: value("month"), day: value("day") };
}
export function stPatrickInSeason(utcMs: number): boolean {
  const d = localDate(utcMs);
  return Boolean(d && d.month === 3 && d.day >= 1 && d.day <= 17);
}
export function stPatrickCadenceMs(utcMs: number): number {
  const d = localDate(utcMs);
  return d?.month === 3 && d.day === 17 ? 20_000 : 25_000;
}
export function stPatrickWaitMs({ aircraftEligible, afterAircraft, continuing, cadence }: {
  aircraftEligible: boolean; afterAircraft: boolean; continuing: boolean; cadence: number;
}) {
  if (afterAircraft) return 950;
  if (aircraftEligible) return 32_000;
  return continuing ? Math.max(0, cadence - stPatrickPassDurationMs) : 8_000;
}
export function stPatrickPose(t: number) {
  // Same source frames and timing as the approved preview; 50 FPS coin-toss loop.
  if (t < 3.45) return { x: -90 + 260 * t / 3.45, frame: 60, walking: true };
  if (t < 7) return { x: 170, frame: t < 6.65 ? (48 + Math.round((t - 3.45) * 50)) % 160 : 48, walking: false };
  if (t < 12.65) return { x: 170 + 640 * (t - 7) / 5.65, frame: 60, walking: true };
  return { x: 810, frame: 60, walking: false };
}
export function stPatrickRainbowProgress(t: number): number {
  const u = Math.max(0, Math.min(1, (t - 5.65) / 1.9));
  return u * u * (3 - 2 * u);
}
