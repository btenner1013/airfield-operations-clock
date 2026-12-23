// The C-17 already owns its launch timer. Observe it without reserving a
// slot or changing how often it flies. Use monotonic times for all delays.
export const handoffMs = 950;
export const initialWaitMs = 8_000;
export const shortestDepartureGapMs = 15_000;
export const availablePassMs = shortestDepartureGapMs - handoffMs - 300;

export function nextPassAt(now: number, eligible: boolean, departedAt: number | null,
  lastStart: number | null, cadence: number) {
  if (departedAt !== null) return departedAt + handoffMs;
  // No speculative timer here. Even a 30 s gap gets exactly one holiday pass.
  if (eligible) return null;
  return lastStart === null ? now + initialWaitMs : Math.max(now, lastStart + cadence);
}

export type Direction = 1 | -1;
export function nextDirection(previous: Direction | null): Direction {
  return previous === 1 ? -1 : 1;
}

export function playbackDuration(duration: number, eligible: boolean) {
  return eligible ? Math.min(duration, availablePassMs) : duration;
}
