const memphis = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Chicago", month: "numeric", day: "numeric",
});

/** Recurring February 1 00:00 through February 14 23:59:59 Memphis time. */
export function valentineInSeason(utcMs: number) {
  if (!Number.isFinite(utcMs) || Math.abs(utcMs) > 8.64e15) return false;
  const parts = memphis.formatToParts(utcMs);
  const part = (name: string) => Number(parts.find(p => p.type === name)?.value);
  return part("month") === 2 && part("day") <= 14;
}

export const valentinePassDurationMs = 13_278;
export function valentineWaitMs({ aircraftEligible, afterAircraft, continuing }: {
  aircraftEligible: boolean; afterAircraft: boolean; continuing: boolean;
}) {
  if (afterAircraft) return 950;
  if (aircraftEligible) return 32_000;
  return continuing ? 20_000 - valentinePassDurationMs : 8_000;
}
