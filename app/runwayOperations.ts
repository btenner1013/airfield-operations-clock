import { ATIS_OPERATIONAL_MINUTES, isOperationalAtisAge } from "./atisAge.ts";

/** Reported operations only: wind never selects a runway. */
export type RunwayEnd = "18R" | "36L" | "18C" | "36C" | "18L" | "36R" | "09" | "27";
export const MEM_RUNWAYS = [
  { id: "18R/36L", ends: ["18R", "36L"] },
  { id: "18C/36C", ends: ["18C", "36C"] },
  { id: "18L/36R", ends: ["18L", "36R"] },
  { id: "09/27", ends: ["09", "27"] },
] as const;
export const ATIS_OPERATIONS_CURRENT_MINUTES = ATIS_OPERATIONAL_MINUTES;
export const NOTAM_OPERATIONS_CURRENT_MINUTES = 90;
export type RunwayClosure = Readonly<{
  ends: readonly RunwayEnd[];
  effectiveStart: string | null;
  effectiveEnd: string | null;
}>;
export type RunwayOperationsSnapshot = Readonly<{
  arrivals: readonly RunwayEnd[];
  departures: readonly RunwayEnd[];
  closed: readonly RunwayEnd[];
  reopened: readonly RunwayEnd[];
  atisObservedAt: string | null;
  atisLetter: string | null;
  atisReportValid: boolean;
  atisFetchStatus: string | null;
  atisSource: string | null;
  atisSourceRejected: boolean;
  closures: readonly RunwayClosure[];
  notamAcquiredAt: string | null;
  notamFetchStatus: string | null;
  notamSource: string | null;
}>;
export type ResolvedRunway = Readonly<{
  id: string;
  ends: readonly RunwayEnd[];
  state: "closed" | "active" | "reported-open" | "unknown";
  arrivals: readonly RunwayEnd[];
  departures: readonly RunwayEnd[];
  closureSources: readonly ("ATIS" | "NOTAM")[];
  closureUncertain: boolean;
}>;
export type ResolvedRunwayOperations = Readonly<{
  runways: readonly ResolvedRunway[];
  atisCurrent: boolean;
  atisAvailable: boolean;
  atisLastKnown: boolean;
  atisAgeMinutes: number | null;
  atisObservedAt: string | null;
  atisLetter: string | null;
  atisSource: string | null;
  notamsCurrent: boolean;
}>;

const string = (value: unknown): string | null => typeof value === "string" && value.trim() ? value.trim() : null;
const object = (value: unknown): Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const END_SET = new Set<string>(MEM_RUNWAYS.flatMap(runway => [...runway.ends]));
// These statuses describe a real report, including upstream retained reports.
// Failed/no-data/unknown-time responses must never replace a validated report.
const ATIS_REPORT_STATUSES = new Set(["OK", "WARN_SOURCE", "STALE_SOURCE", "USED_LAST_GOOD", "WARN_LAST_GOOD", "STALE_LAST_GOOD"]);
const ATIS_FIELDS = ["atisReportedArrRunways", "atisReportedDepRunways", "atisReportedClosedRunways"] as const;
const atisSourceValid = (value: string | null): boolean => !!value && !/^(?:NONE|UNKNOWN|UNAVAILABLE|--|N\/A)$/i.test(value);
const atisLetter = (value: unknown): string | null => typeof value === "string" && /^[A-Z]$/i.test(value.trim()) ? value.trim().toUpperCase() : null;

/** Explicit empty fields are meaningful; missing or malformed fields are not. */
function reportedRunwayEnds(value: unknown): RunwayEnd[] | null {
  if (value === null) return [];
  if (Array.isArray(value)) {
    if (!value.every(item => typeof item === "string")) return null;
    const groups = value.map(item => reportedRunwayEnds(item));
    return groups.every(group => group !== null) ? [...new Set(groups.flat())] as RunwayEnd[] : null;
  }
  if (typeof value !== "string") return null;
  const text = value.trim().toUpperCase();
  // The publisher emits -- for an unreported ARR/DEP and NONE for no closure.
  if (!text || text === "--" || text === "NONE") return [];
  if (!/^(?:18[CLR]|36[CLR]|0?9|27)(?:[\s/,]+(?:18[CLR]|36[CLR]|0?9|27))*$/.test(text)) return null;
  return normalizeRunwayEnds(text);
}

export function normalizeRunwayEnds(value: unknown): RunwayEnd[] {
  const text = Array.isArray(value) ? value.filter(item => typeof item === "string").join(" / ") : string(value) || "";
  const tokens = text.toUpperCase().match(/\b(?:18[CLR]|36[CLR]|0?9|27)\b/g) || [];
  return [...new Set(tokens.map(token => token === "9" ? "09" : token).filter(token => END_SET.has(token)))] as RunwayEnd[];
}

/** Convert feed UTC timestamps without using the browser's local timezone. */
function timestamp(value: unknown): string | null {
  let text = string(value);
  if (!text) return null;
  if (/^\d{12}$/.test(text)) text = `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}T${text.slice(8, 10)}:${text.slice(10, 12)}:00Z`;
  else text = text.replace(" ", "T");
  if (!/(?:Z|[+-]\d{2}:\d{2})$/i.test(text)) return null;
  const ms = Date.parse(text);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function explicitAtisRunwayStates(data: Record<string, unknown>, observedAt: string | null) {
  const text = (string(data.atisText) || "").toUpperCase();
  const header = text.match(/^(?:K?MEM\s+)?(?:D-)?ATIS\s+INFO(?:RMATION)?\s+([A-Z])\s+(\d{4})Z\b/);
  const letter = atisLetter(data.atisReportedLetter);
  const identity = string(data.atisReportIdentity)?.toUpperCase();
  if (!header || !letter || header[1] !== letter ||
      observedAt?.slice(11, 16).replace(":", "") !== header[2] ||
      (identity && identity !== `${letter}:${header[2]}Z`)) return { opened: [], closed: [] };
  const runway = String.raw`(?:18[CLR]|36[CLR]|0?9|27)`;
  const declared = (states: string) => normalizeRunwayEnds(Array.from(
    text.matchAll(new RegExp(
      String.raw`(?:^|[.;!])\s*(?:RY|RYS|RWYS?|RUNWAYS?)\s+(`+runway+String.raw`(?:\s*(?:[/,]|\bAND\b)\s*`+runway+String.raw`)*)\s+(?:(?:IS|ARE|HAS|HAVE)\s+)?(?:NOW\s+)?(?:`+states+String.raw`)(?=\s*(?:[.;!]|$))`,"g",
    )), match => match[1],
  ));
  return { opened: declared("OPEN|REOPENED"), closed: declared("CLSD|CLOSED") };
}

type RunwayNotams = Pick<RunwayOperationsSnapshot, "closures" | "notamAcquiredAt" | "notamFetchStatus" | "notamSource">;

// Match the publisher's local and series identifiers, including unpadded forms.
function notamId(value: unknown): string | null {
  const match = string(value)?.toUpperCase().match(/\b([A-Z])\s*(\d{1,4})\s*\/\s*(\d{2})\b|\b(\d{1,2})\s*\/\s*(\d{3})\b/);
  if (!match) return null;
  return match[1] ? match[1] + match[2].padStart(4, "0") + "/" + match[3] : match[4].padStart(2, "0") + "/" + match[5];
}

const actionTargets = ["cancelsNotam", "cancelledNotam", "canceledNotam", "cancellationTarget", "cancelTarget",
  "replacesNotam", "replacedNotam", "replacementTarget", "replaceTarget", "previousNotam"];
function noticeText(record: Record<string, unknown>): string {
  return [record.text, record.rawText, record.displayText, record.fullText, record.notamText,
    record.message, record.body, record.plainLanguage, record.description].map(string).join(" ");
}

// NOTAMC and NOTAMR may be in a different list from the original closure.
// Never apply an action across two independently acquired bundles.
function inactiveNotams(data: Record<string, unknown>) {
  const targets = new Set<string>(), cancellations = new Set<unknown>();
  for (const group of [data, data.notamData, data.faa, data.nms, data.daip]) {
    for (const [key, records] of Object.entries(object(group))) {
      if (!Array.isArray(records) || !/(?:notams|^items)$/i.test(key)) continue;
      for (const item of records) {
        const record = object(item);
        const text = string(item) || noticeText(record);
        const action = string(record.notamType || record.action || record.operation);
        if (/^(?:C|NOTAMC|CANCEL|CANCELED|CANCELLED|CANCELLATION)$/i.test(action || "") || /\bNOTAM\s*C\b/i.test(text)) cancellations.add(item);
        const raw = text.match(/\bNOTAM\s*[CR]\b\s*(?:OF\s+)?([A-Z]\s*\d{1,4}\s*\/\s*\d{2}|\d{1,2}\s*\/\s*\d{3})\b/i);
        const target = actionTargets.map(field => notamId(record[field])).find(Boolean) || notamId(raw?.[1]);
        if (target) targets.add(target);
      }
    }
  }
  return { targets, cancellations };
}

function effectiveTime(value: unknown): string | null {
  const compact = string(value)?.match(/^(\d{10}|\d{12})Z?(?:\s*EST)?$/i);
  if (!compact) return timestamp(value);
  const digits = compact[1].length === 10 ? "20" + compact[1] : compact[1];
  const iso = timestamp(digits);
  return iso?.slice(0, 16).replace(/\D/g, "") === digits ? iso : null;
}

function runwayNotams(payload: unknown): RunwayNotams {
  const data = object(payload), records = data.runwayClosureNotams;
  const { targets, cancellations } = inactiveNotams(data);
  const closures: RunwayClosure[] = [];
  let valid = Array.isArray(records) &&
    (data.runwayClosureNotamCount == null || data.runwayClosureNotamCount === records.length) &&
    (data.milNotamRawStatus == null || string(data.milNotamRawStatus)?.toUpperCase() === "SUCCESS");
  for (const item of Array.isArray(records) ? records : []) {
    const record = object(item);
    const id = notamId(record.number || record.id || record.notamNumber || record.accountId || record.notamId);
    if (cancellations.has(item) || (id && targets.has(id))) continue;
    // Only runway closure clauses, never equipment or taxiway references.
    const clauses = noticeText(record).matchAll(/\b(?:RYS?|RWYS?|RUNWAYS?)\s+((?:18[CLR]|36[CLR]|0?9|27)(?:(?:\s*(?:[/,]|\bAND\b)\s*|\s+)(?:18[CLR]|36[CLR]|0?9|27))*)\s+(?:CLSD|CLOSED)\b/gi);
    const ends = normalizeRunwayEnds(Array.from(clauses, match => match[1]));
    if (!ends.length) { valid = false; continue; }
    const start = effectiveTime(record.effectiveStart || record.start || record.validFrom || record.effectiveFrom);
    const end = effectiveTime(record.effectiveEnd || record.end || record.validTo || record.effectiveTo);
    const bounded = start && end && start < end;
    if (!bounded) valid = false;
    closures.push({ ends, effectiveStart: bounded ? start : null, effectiveEnd: bounded ? end : null });
  }
  return {
    closures, notamAcquiredAt: timestamp(data.milNotamUpdatedZ),
    notamFetchStatus: valid ? string(data.milNotamFetchStatus) : null,
    notamSource: string(data.milNotamSource),
  };
}

export function normalizeRunwayOperations(payload: unknown, notamPayload: unknown = payload): RunwayOperationsSnapshot {
  const data = object(payload);
  const lastGood = object(data.lastKnownGoodUsed);
  const fields = ATIS_FIELDS.map(key => Object.hasOwn(data, key) ? reportedRunwayEnds(data[key]) : null);
  const observedAt = timestamp(data.atisObservedZ), status = string(data.atisFetchStatus), source = string(data.atisSelectedSource);
  const explicit = explicitAtisRunwayStates(data, observedAt);
  return {
    arrivals: fields[0] || [],
    departures: fields[1] || [],
    closed: [...new Set([...(fields[2] || []), ...explicit.closed])],
    reopened: explicit.opened,
    atisObservedAt: observedAt,
    atisLetter: atisLetter(data.atisReportedLetter) || atisLetter(data.atisLetter),
    atisReportValid: fields.every(field => field !== null) && !!observedAt && ATIS_REPORT_STATUSES.has(status?.toUpperCase() || "") && atisSourceValid(source),
    atisFetchStatus: status,
    atisSource: source,
    // Freshness flags affect the label, not whether reported operations survive.
    atisSourceRejected: data.atisSourceIsCurrent === false || lastGood.atis === true,
    ...runwayNotams(notamPayload),
  };
}

function current(time: string | null, status: string | null, source: string | null, now: number, kind: "ATIS" | "NOTAM"): boolean {
  if (status?.toUpperCase() !== "OK" || !source || /CACHE|STALE|LAST.?KNOWN|FALLBACK/i.test(source)) return false;
  const age = time ? (now - Date.parse(time)) / 60000 : NaN;
  return kind === "ATIS" ? isOperationalAtisAge(age) : age >= -5 && age <= NOTAM_OPERATIONS_CURRENT_MINUTES;
}

function currentNotams(bundle: RunwayNotams, now: number): boolean {
  return current(bundle.notamAcquiredAt, bundle.notamFetchStatus, bundle.notamSource, now, "NOTAM");
}

function possibleClosures(a: RunwayNotams | null | undefined, b: RunwayNotams): RunwayClosure[] {
  return [...new Map([...(a?.closures || []), ...b.closures].map(closure => [JSON.stringify(closure), closure])).values()];
}

/** Compare the independent NOTAM acquisition, never the weather publication time. */
export function selectRunwayOperations(ops: unknown, pages: unknown, validRepo: unknown, now: number): RunwayOperationsSnapshot {
  const primary = normalizeRunwayOperations(ops, pages);
  if (!validRepo) return primary;
  const repo = runwayNotams(validRepo);
  const pagesOK = currentNotams(primary, now), repoOK = currentNotams(repo, now);
  if (repoOK && (!pagesOK || repo.notamAcquiredAt! > primary.notamAcquiredAt!)) return { ...primary, ...repo };
  if (pagesOK) return primary;
  // Neither feed is trusted to reopen a runway. Carry only possible conflicts.
  return { ...primary, closures: possibleClosures(primary, repo), notamFetchStatus: "UNCONFIRMED" };
}

function validEndArray(value: unknown): value is RunwayEnd[] {
  return Array.isArray(value) && value.every(end => typeof end === "string" && END_SET.has(end));
}

function usableAtis(snapshot: RunwayOperationsSnapshot | null | undefined, now: number): snapshot is RunwayOperationsSnapshot {
  if (!snapshot || snapshot.atisReportValid !== true || !validEndArray(snapshot.arrivals) || !validEndArray(snapshot.departures) || !validEndArray(snapshot.closed)) return false;
  const observed = timestamp(snapshot.atisObservedAt);
  return !!observed && Number.isFinite(now) && Date.parse(observed) <= now + 5 * 60000 &&
    ATIS_REPORT_STATUSES.has(snapshot.atisFetchStatus?.toUpperCase() || "") && atisSourceValid(snapshot.atisSource);
}

/** Keep the report identity and timestamp unchanged when a refresh cannot confirm it. */
export function markRunwayOperationsLastKnown(snapshot: RunwayOperationsSnapshot | null | undefined): RunwayOperationsSnapshot | null {
  return snapshot ? { ...snapshot, atisSourceRejected: true, notamFetchStatus: "UNCONFIRMED" } : null;
}

/** Replace ATIS atomically and monotonically, independently of incoming NOTAMs. */
export function mergeRunwayOperations(previous: RunwayOperationsSnapshot | null | undefined, incoming: RunwayOperationsSnapshot | null | undefined, now: number, feedReached = true, acceptAtis = true): RunwayOperationsSnapshot | null {
  if (!previous && !incoming) return null;
  const priorValid = usableAtis(previous, now), nextValid = feedReached && acceptAtis && usableAtis(incoming, now);
  let base = incoming || normalizeRunwayOperations(null);
  if (!feedReached || !currentNotams(base, now)) {
    // A failed/unconfirmed NOTAM response cannot silently reopen a conflicting
    // runway. Keep possible closures until a current source replaces the set.
    base = { ...base, closures: possibleClosures(previous, base), notamAcquiredAt: previous?.notamAcquiredAt ?? null,
      notamSource: previous?.notamSource ?? null, notamFetchStatus: "UNCONFIRMED" };
  } else if (previous?.notamAcquiredAt && Date.parse(previous.notamAcquiredAt) <= now + 5 * 60000 &&
      Date.parse(previous.notamAcquiredAt) > Date.parse(base.notamAcquiredAt!)) {
    // A lagging refresh may advance ATIS while regressing the closure list.
    // Keep the newer bundle's own age and status, even after a cache restore.
    base = { ...base, closures: previous.closures, notamAcquiredAt: previous.notamAcquiredAt,
      notamSource: previous.notamSource, notamFetchStatus: previous.notamFetchStatus };
  }
  if (nextValid && (!priorValid || Date.parse(incoming.atisObservedAt!) >= Date.parse(previous.atisObservedAt!))) return base;
  if (!priorValid) return feedReached && acceptAtis ? base : { ...base, atisReportValid: false };
  // Never reuse the previous ATIS's NOTAM acquisition time for a new response.
  return {
    ...base,
    arrivals: previous.arrivals, departures: previous.departures, closed: previous.closed, reopened: previous.reopened || [],
    atisObservedAt: previous.atisObservedAt, atisLetter: previous.atisLetter,
    atisReportValid: true, atisFetchStatus: previous.atisFetchStatus,
    atisSource: previous.atisSource, atisSourceRejected: true,
  };
}

/** Local storage is untrusted: validate this extension independently of weather. */
export function restoreRunwayOperations(value: unknown, now: number): RunwayOperationsSnapshot | null {
  const data = object(value);
  if (data.atisReportValid !== true || typeof data.atisSourceRejected !== "boolean" ||
      !(data.atisLetter === null || atisLetter(data.atisLetter) === data.atisLetter) ||
      !(data.reopened === undefined || validEndArray(data.reopened)) ||
      !Array.isArray(data.closures) || !data.closures.every(value => {
        const closure = object(value);
        return validEndArray(closure.ends) && closure.ends.length > 0 &&
          (closure.effectiveStart === null || !!timestamp(closure.effectiveStart)) &&
          (closure.effectiveEnd === null || !!timestamp(closure.effectiveEnd));
      }) || !(data.notamAcquiredAt === null || !!timestamp(data.notamAcquiredAt)) ||
      !(data.notamFetchStatus === null || typeof data.notamFetchStatus === "string") ||
      !(data.notamSource === null || typeof data.notamSource === "string") ||
      !(data.atisFetchStatus === null || typeof data.atisFetchStatus === "string") ||
      !(data.atisSource === null || typeof data.atisSource === "string")) return null;
  const candidate = data as RunwayOperationsSnapshot;
  if (!usableAtis(candidate, now)) return null;
  // Cached NOTAMs can still veto conflicting arrows, but cannot assert a fresh closure.
  return { ...candidate, reopened: candidate.reopened || [], atisSourceRejected: true, notamFetchStatus: "RESTORED_CACHE" };
}

/** Re-evaluate age on each clock tick without expiring the last valid ATIS report. */
export function resolveRunwayOperations(snapshot: RunwayOperationsSnapshot | null | undefined, now: number | Date = Date.now()): ResolvedRunwayOperations {
  const data = snapshot || normalizeRunwayOperations(null);
  const nowMs = now instanceof Date ? now.getTime() : now;
  const atisAvailable = usableAtis(data, nowMs);
  const atisCurrent = atisAvailable && !data.atisSourceRejected && current(data.atisObservedAt, data.atisFetchStatus, data.atisSource, nowMs, "ATIS");
  const notamsCurrent = currentNotams(data, nowMs);
  const runways = MEM_RUNWAYS.map(({ id, ends }): ResolvedRunway => {
    const belongs = (end: RunwayEnd) => (ends as readonly RunwayEnd[]).includes(end);
    const atisClosed = atisAvailable && data.closed.some(belongs);
    const relevant = data.closures.filter(closure => closure.ends.some(belongs));
    const effective = relevant.filter(closure => closure.effectiveStart && closure.effectiveEnd && Date.parse(closure.effectiveStart) <= nowMs && nowMs < Date.parse(closure.effectiveEnd));
    const observed = data.atisObservedAt ? Date.parse(data.atisObservedAt) : NaN;
    // An explicit and recent reopening can change the summary, but it does
    // not cancel the original NOTAM or imply controller clearance.
    const reopened = !atisClosed && atisCurrent && nowMs >= observed &&
      !!data.reopened?.some(belongs) && notamsCurrent && effective.length > 0 &&
      relevant.every(closure => closure.effectiveStart && closure.effectiveEnd) &&
      effective.every(closure => Date.parse(closure.effectiveStart!) <= observed);
    const notamClosed = notamsCurrent && effective.length > 0 && !reopened;
    const closed = atisClosed || notamClosed;
    // NOTAM freshness is unchanged. A stale effective or unbounded NOTAM
    // cannot assert closure, but still suppresses conflicting runway use.
    const closureUncertain = !closed && !reopened && (effective.length > 0 || relevant.some(closure => !closure.effectiveStart || !closure.effectiveEnd));
    const arrivals = atisAvailable && !closed && !reopened && !closureUncertain ? data.arrivals.filter(belongs) : [];
    const departures = atisAvailable && !closed && !reopened && !closureUncertain ? data.departures.filter(belongs) : [];
    return {
      id, ends,
      state: closed ? "closed" : reopened ? "reported-open" : arrivals.length || departures.length ? "active" : "unknown",
      arrivals, departures,
      closureSources: [...(atisClosed ? ["ATIS" as const] : []), ...(notamClosed ? ["NOTAM" as const] : [])],
      closureUncertain,
    };
  });
  return {
    runways, atisCurrent, atisAvailable, atisLastKnown: atisAvailable && !atisCurrent,
    atisAgeMinutes: atisAvailable ? Math.max(0, Math.floor((nowMs - Date.parse(data.atisObservedAt!)) / 60000)) : null,
    atisObservedAt: atisAvailable ? data.atisObservedAt : null,
    atisLetter: atisAvailable ? data.atisLetter : null,
    atisSource: atisAvailable ? data.atisSource : null,
    notamsCurrent,
  };
}
