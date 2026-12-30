// KMEM display policy, independent of the sender's update schedule. A letter
// change, correction, download or re-publication never renews the weather time.
// Keep the existing clock-skew tolerance. Source validation is still required.
export const ATIS_OPERATIONAL_MINUTES = 60;

export function isOperationalAtisAge(ageMinutes: number): boolean {
  return Number.isFinite(ageMinutes) && ageMinutes >= -5 && ageMinutes < ATIS_OPERATIONAL_MINUTES;
}
