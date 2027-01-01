import { isCurrentWindAge, type CurrentWindRecord } from "./currentWind.ts";
import type { WeatherAlertSourceContext } from "./weatherAlertPlacement.ts";

// Subjective dew-point bands for the Current Weather panel only.
export function comfortLabel(dewF:number | null) {
  if (dewF === null || !Number.isFinite(dewF) || dewF < 65) return null;
  return dewF >= 75 ? "VERY MUGGY" : dewF >= 70 ? "MUGGY" : "HUMID";
}

// https://www.weather.gov/ctp/heat
// Shade and light wind. Screen with the averaged simple estimate before
// applying the Rothfusz regression. Keep full precision until rendering.
export function heatIndexF(t:number, rh:number):number | null {
  if (!Number.isFinite(t) || !Number.isFinite(rh) || rh <= 0 || rh > 100) return null;
  const simple = .5 * (t + 61 + (t-68)*1.2 + rh*.094);
  if ((simple+t)/2 < 80) return null;
  let hi = -42.379 + 2.04901523*t + 10.14333127*rh - .22475541*t*rh
    - .00683783*t*t - .05481717*rh*rh + .00122874*t*t*rh
    + .00085282*t*rh*rh - .00000199*t*t*rh*rh;
  if (rh < 13 && t >= 80 && t <= 112) {
    hi -= (13-rh)/4 * Math.sqrt((17-Math.abs(t-95))/17);
  } else if (rh > 85 && t >= 80 && t <= 87) {
    hi += (rh-85)/10 * (87-t)/5;
  }
  return hi;
}

// https://www.weather.gov/safety/cold-faqs
export function windChillF(t:number, mph:number):number | null {
  if (!Number.isFinite(t) || !Number.isFinite(mph) || t > 50 || mph <= 3) return null;
  return 35.74 + .6215*t + (.4275*t-35.75)*Math.pow(mph,.16);
}

function simultaneousWind(wind:CurrentWindRecord | null, context:WeatherAlertSourceContext | undefined,
                          observedAt:string, nowMs:number):number | null {
  if (!wind || wind.source === "MODEL" || context?.retained || !Number.isInteger(wind.speedKt) || wind.speedKt < 0) return null;
  const at = Date.parse(observedAt);
  if (Date.parse(wind.observedAt ?? "") !== at || !isCurrentWindAge(wind.source,(nowMs-at)/60000)) return null;
  const atis = wind.source === "ATIS";
  const status = atis ? context?.atisStatus : context?.metarStatus;
  const time = atis ? context?.atisObservedAt : context?.metarObservedAt;
  if (Date.parse(time ?? "") !== at || (atis ? context?.atisSourceIsCurrent !== true || status !== "OK"
                                            : status !== "OK" && status !== "WARN_SOURCE")) return null;
  return wind.speedKt * (1852/1609.344);
}

// Inputs are validated, current readings. Never substitute model RH or gusts.
export function feelsLike(tF:number, observedRH:number | null, wind:CurrentWindRecord | null,
                          context:WeatherAlertSourceContext | undefined, observedAt:string, nowMs:number) {
  const hi = observedRH === null ? null : heatIndexF(tF,observedRH);
  const mph = simultaneousWind(wind,context,observedAt,nowMs);
  const chill = mph === null ? null : windChillF(tF,mph);
  const method = hi !== null ? "Heat index (shade, light wind)" :
    chill !== null ? "Wind chill (sustained wind)" : "Air temperature";
  return {display:String(Math.round(hi ?? chill ?? tF)),title:method+" · "+observedAt};
}
