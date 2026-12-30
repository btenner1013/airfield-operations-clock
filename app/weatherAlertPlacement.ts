import { resolveWxAlertDisplay, type WxAlertDisplay, type WxAlertDisplayInput } from "./alertPresentation.ts";
import { isOperationalAtisAge } from "./atisAge.ts";

export type WeatherAlertScope = "current" | "forecast" | "unverified";
export type WeatherAlertSourceContext = {
  retained?: boolean;
  rawAtis?: string | null; rawMetar?: string | null;
  atisSourceIsCurrent?: boolean;
  metarObservedAt?: string | null; atisObservedAt?: string | null;
  metarStatus?: string | null; atisStatus?: string | null;
};
export type PlacedWeatherAlert = WxAlertDisplay & {
  scope: WeatherAlertScope;
  sourceTime: string | null;
  observationSource: "ATIS" | "METAR" | null;
  presentationText: string;
  stale: boolean;
};
const text = (value: unknown): string => typeof value === "string" ? value.trim() : "";
const record = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const sources = (value: unknown): string[] => (Array.isArray(value) ? value : [value]).flatMap(value => text(value).toUpperCase().split(/[\s,/]+/)).filter(Boolean);

/** Scope follows evidence, never primary/secondary position or alert severity/color.
 * Contradictory and manual records remain visible without being called current or forecast. */
export function weatherAlertScope(value: unknown, message: string): WeatherAlertScope {
  const alert = record(value), labels = sources(alert.sources), upper = message.toUpperCase();
  if (labels.some(source => source === "MANUAL" || source === "DEBUG")) return "unverified";
  const forecast = labels.some(source => /^TAF(?:_|$)/.test(source)) || text(alert.severity).toLowerCase() === "forecast" ||
    Boolean(text(alert.tafWindow) || text(alert.tafStartIso) || text(alert.tafEndIso)) ||
    /\b(?:TAF|PSBL|FORECAST|TEMPO|BECMG|PROB\d{2})\b|\b\d{2}(?::?\d{2})?\s*[-–]\s*\d{2}(?::?\d{2})?Z\b/.test(upper);
  // NOW inside PSBL NOW-04Z is a forecast window, never an observed condition.
  const observed = labels.some(source => source === "METAR" || source === "ATIS" || source === "SPECI") || /\b(?:METAR|ATIS)\b/.test(upper) || !forecast && /\bNOW\b|\bOVER FIELD\b/.test(upper);
  return observed === forecast ? "unverified" : forecast ? "forecast" : "current";
}

function observation(alert: Record<string, unknown>, display: WxAlertDisplay, scope: WeatherAlertScope, context: WeatherAlertSourceContext, nowMs: number): Pick<PlacedWeatherAlert, "sourceTime" | "stale" | "observationSource"> {
  if (scope !== "current") return { sourceTime: null, stale: false, observationSource: null };
  // The visible suffix identifies Ops' chosen source when both candidates are listed.
  const suffix = display.text.toUpperCase().match(/\b(ATIS|METAR|SPECI)\s*$/)?.[1];
  const listed = sources(alert.sources);
  const source = suffix === "ATIS" ? "ATIS" : suffix === "METAR" || suffix === "SPECI" ? "METAR" :
    listed.includes("ATIS") ? "ATIS" : listed.includes("METAR") || listed.includes("SPECI") ? "METAR" : null;
  const candidate = source === "ATIS" ? context.atisObservedAt : source === "METAR" ? context.metarObservedAt : null;
  const raw = text(candidate);
  const status = source === "ATIS" ? context.atisStatus : source === "METAR" ? context.metarStatus : null;
  const validTime = raw && /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?Z$/.test(raw) && Number.isFinite(Date.parse(raw)) ? raw : null;
  const sourceTime = validTime && new Date(validTime).toISOString().slice(0,16) === validTime.replace(" ","T").slice(0,16) ? validTime : null;
  const age = sourceTime ? (nowMs - Date.parse(sourceTime)) / 60000 : NaN;
  const stale = context.retained === true || /STALE|LAST_GOOD|ERROR|FAILED|UNAVAILABLE/.test(text(status).toUpperCase()) ||
    (source === "ATIS" ? !isOperationalAtisAge(age) || context.atisSourceIsCurrent === false || text(status).toUpperCase() !== "OK"
      : Number.isFinite(age) && (age < -5 || age >= 75));
  return { sourceTime, stale, observationSource: source };
}

const currentPrecipLabels: Record<string, string> = {
  "-RA": "LIGHT RAIN", RA: "RAIN", "+RA": "HEAVY RAIN",
  "-SHRA": "LIGHT RAIN SHOWERS", SHRA: "RAIN SHOWERS", "+SHRA": "HEAVY RAIN SHOWERS",
  "-DZ": "LIGHT DRIZZLE", DZ: "DRIZZLE", "+DZ": "HEAVY DRIZZLE",
};

// Preserve drizzle and mist from the same selected observation, not remarks or a forecast.
function observedDrizzleMistLabel(code: string, report: unknown, observedAt: unknown){
  if(!/^(?:BR|[+-]?DZ)$/.test(code) || typeof report!=="string")return "";
  const iso=typeof observedAt==="string"?observedAt.replace(" ","T"):"";
  const stamp=iso.match(/^\d{4}-\d{2}-(\d{2})T(\d{2}):(\d{2})/);
  if(!stamp)return "";
  const body=report.toUpperCase().split(/\b(?:RMK|REMARKS|ILS|VISUAL|NOTICE|A\d{4}|Q\d{4})\b/)[0];
  const heading=body.match(/^\s*(?:(?:METAR|SPECI)\s+)?(?:KMEM\s+|(?:K?MEM\s+)?(?:D-)?ATIS\s+INFO(?:RMATION)?\s+[A-Z]+\s+)(\d{4,6})Z\b/);
  if(!heading||heading[1]!==stamp.slice(heading[1].length===4?2:1).join(""))return "";
  const dz=body.match(/(?:^|\s)([+-]?DZ)(?=\s|$)/)?.[1];
  if(!dz||!/(?:^|\s)BR(?=\s|$)/.test(body))return "";
  return (dz==="-DZ"?"LT ":dz==="+DZ"?"HVY ":"")+"DRIZZLE + MIST";
}

function boardAlertText(alert: Record<string, unknown>, display: WxAlertDisplay, scope: WeatherAlertScope,
  obs: Pick<PlacedWeatherAlert, "sourceTime" | "stale" | "observationSource">, context: WeatherAlertSourceContext, nowMs: number): string {
  const body = display.text.replace(/\bTAF\b/gi, "").replace(/\s+/g, " ").trim().toUpperCase();
  const code = text(alert.code).toUpperCase();
  if (scope === "forecast") {
    const window = text(alert.tafWindow);
    return code && window ? `PSBL ${code} ${window.toUpperCase().replace(/-/g, "–")}` : body;
  }
  if (scope !== "current" || !obs.observationSource) return body;
  const observedCode = /^[+-]?[A-Z]{2,8}(?:\/[+-]?[A-Z]{2,8})*$/.test(code) ? code.replace(/\//g, " / ") : "";
  const trimmed = observedCode || body.replace(/\s+(?:ATIS|METAR|SPECI)\s*$/, "");
  const named = observedCode ? [...new Set(text(alert.label).toUpperCase().split(/\s+\/\s+/).map(value => value.trim()).filter(Boolean))].join(" / ") : "";
  const label = named || (Object.hasOwn(currentPrecipLabels, code) ? currentPrecipLabels[code] : trimmed.replace(/\bNOW\b/g, "").trim());
  const isAtis = obs.observationSource === "ATIS";
  const status = isAtis ? context.atisStatus : context.metarStatus;
  const elapsed = obs.sourceTime ? (nowMs - Date.parse(obs.sourceTime)) / 60000 : NaN;
  const onField = observedCode && code.split("/").every(token => !/^[-+]?(?:VC|RE|LLWS)/.test(token));
  const now = onField && label && !obs.stale && text(status).toUpperCase() === "OK"
    && (isAtis ? context.atisSourceIsCurrent === true && isOperationalAtisAge(elapsed) : elapsed >= -5 && elapsed < 75);
  const mixed = observedDrizzleMistLabel(code, isAtis ? context.rawAtis : context.rawMetar, obs.sourceTime);
  const plain = mixed || ({BR:"MIST","-DZ":"LT DRIZZLE",DZ:"DRIZZLE","+DZ":"HVY DRIZZLE"} as Record<string,string>)[code];
  return now ? `${plain || observedCode} NOW` : mixed || label;
}

/** Move already-selected Ops hazards; do not recalculate severity, source priority, or TAF windows.
 * Legacy summaries are split only at their explicit summary separators. Unclassified text stays
 * in Current Weather as a neutral, time-unverified report, never masquerading as a forecast. */
export function resolveWeatherAlertPlacement(primary: unknown, secondary: unknown, legacy: WxAlertDisplayInput,
  context: WeatherAlertSourceContext = {}, nowMs = Date.now()): { current: PlacedWeatherAlert[]; future: PlacedWeatherAlert[] } {
  const result: { current: PlacedWeatherAlert[]; future: PlacedWeatherAlert[] } = { current: [], future: [] };
  if (legacy.visible === false) return result;
  const selected: PlacedWeatherAlert[] = [];
  const add = (input: WxAlertDisplayInput, value: unknown) => {
    const display = resolveWxAlertDisplay(input);
    if (display.severity === "none") return;
    const scope = weatherAlertScope(value, display.text);
    const alert = record(value);
    const sourceContext = record(context);
    const observed = observation(alert, display, scope, sourceContext, nowMs);
    selected.push({ ...display, scope, ...observed, presentationText: boardAlertText(alert, display, scope, observed, sourceContext, nowMs) });
  };
  for (const value of [primary, secondary]) {
    const alert = record(value), message = text(alert.displayText) || text(alert.text);
    if (!message) continue;
    add({ text: message, tone: text(alert.displayTone), code: text(alert.code), category: text(alert.category),
      sources: sources(alert.sources), pulse: typeof alert.pulse === "boolean" ? alert.pulse : null,
      flash: typeof alert.flash === "boolean" ? alert.flash : null, reducedMotion: legacy.reducedMotion }, value);
  }
  const structured = [...selected];
  const summary = text(legacy.text).replace(/^WX\s+ALERT\s*\|\s*/i, "").split(/\s*(?:→|\|)\s*/).filter(Boolean);
  for (const message of summary) {
    const normalized = resolveWxAlertDisplay({ text: message }).text;
    // Same-hazard summaries can abbreviate the forecast to "PSBL <window>".
    if (structured.some(display => display.text === normalized || /^PSBL\s/.test(normalized) && display.scope === "forecast" && display.text.endsWith(normalized))) continue;
    if (structured.length && structured.every(display => normalized.includes(display.text))) continue;
    // Older same-code summaries omit the second hazard. Preserve that relationship when
    // separating the panels, using only an explicit code already present in the source.
    const first = selected.find(display => display.scope === "current");
    const explicitCode = [primary, secondary].map(record).find(alert => weatherAlertScope(alert, text(alert.displayText) || text(alert.text)) === "current")?.code;
    const codePattern = /^[+-]?(?:TSRA|TSGR|TS|VCTS|VCSH|SHRA|FZRA|FZDZ|FZFG|RA|DZ|SN|SG|PL|GR|GS|FU|VA|HZ|FG|BR|SQ|FC|LLWS)$/;
    const candidate = text(explicitCode) || first?.text.split(/\s+/)[0] || "";
    const inherited = /^PSBL\s/.test(normalized) && codePattern.test(candidate) ? `${candidate} ${normalized}` : message;
    add({ ...legacy, text: inherited }, null);
  }
  for (const display of selected) {
    const group = display.scope === "forecast" ? result.future : result.current;
    if (!group.some(existing => existing.text === display.text && existing.colorClass === display.colorClass && existing.shouldPulse === display.shouldPulse && existing.shouldFlash === display.shouldFlash)) group.push(display);
  }
  return result;
}
