import type { LightningDisplay } from "./alertPresentation";
import type { LightningLevel } from "./lightning";
import type { PlacedWeatherAlert } from "./weatherAlertPlacement";

type FlybyConditions = {
  category: string;
  reducedMotion: boolean;
  currentAtis: boolean;
  alerts: readonly Pick<PlacedWeatherAlert, "scope" | "severity" | "observationSource" | "sourceTime" | "stale">[];
  lightning: Pick<LightningDisplay, "sourceTime" | "isStale" | "isUnavailable"> & { level: LightningLevel };
  windShear: { stale: boolean } | null;
};

const nearbyLightning = new Set<LightningLevel>(["vicinity", "station", "severe"]);

export function flybyPolicy({ category, reducedMotion, currentAtis, alerts, lightning, windShear }: FlybyConditions) {
  const weatherWarning = alerts.some(alert => alert.scope === "current" && alert.severity === "warning" &&
    !!alert.sourceTime && !alert.stale && (alert.observationSource !== "ATIS" || currentAtis));
  const lightningWarning = !!lightning.sourceTime && !lightning.isStale && !lightning.isUnavailable && nearbyLightning.has(lightning.level);
  const paused = reducedMotion || weatherWarning || lightningWarning || (!!windShear && !windShear.stale);

  return { eligible: category === "VFR" && !paused, paused };
}
