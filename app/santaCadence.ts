export const santaPassDurationMs = 10_000;

export function santaWaitMs({aircraftEligible,afterAircraft,continuing}:{
  aircraftEligible:boolean;
  afterAircraft:boolean;
  continuing:boolean;
}) {
  if(afterAircraft)return 950;
  // Keep the regular aircraft's 15–30 s launch slot first when it can fly.
  if(aircraftEligible)return 32_000;
  // Start promptly, then target 20 seconds between solo pass starts.
  return continuing?20_000-santaPassDurationMs:8_000;
}
