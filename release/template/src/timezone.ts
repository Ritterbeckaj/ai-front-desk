/**
 * IANA timezone helpers for Workers.
 *
 * D1 stores canonical instants as UTC ISO strings, but business hours are
 * wall-clock times in the business's IANA timezone. These helpers bridge the
 * two using Intl.DateTimeFormat, including DST gaps and folds.
 */

export interface ZonedParts {
  dateISO: string;
  time: string;
  weekday: string;
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

export interface LocalToUtcCandidate {
  ms: number;
  startsAt: string;
  offsetMinutes: number;
  ambiguous: boolean;
}

const DATE_TIME_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

function pad(value: number | string, width = 2): string {
  return String(value).padStart(width, "0");
}

/** Wall-clock parts of an instant in a specific IANA timezone. */
export function zonedParts(instant: Date, timeZone: string): ZonedParts {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    weekday: "short",
  });

  const values: Record<string, string> = {};
  for (const part of formatter.formatToParts(instant)) {
    if (part.type !== "literal") values[part.type] = part.value;
  }

  // Some ICU builds emit "24" for midnight even with hourCycle h23.
  const hour = values.hour === "24" ? 0 : Number(values.hour);
  return {
    dateISO: `${values.year}-${values.month}-${values.day}`,
    time: `${pad(hour)}:${values.minute}`,
    weekday: values.weekday,
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    hour,
    minute: Number(values.minute),
  };
}

/** Offset in minutes east of UTC at a given instant. */
export function offsetMinutesAt(instant: Date, timeZone: string): number {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    timeZoneName: "longOffset",
  });
  const name =
    formatter.formatToParts(instant).find((part) => part.type === "timeZoneName")?.value || "GMT";

  if (name === "GMT" || name === "UTC") return 0;
  const match = name.match(/^GMT([+-])(\d{2}):?(\d{2})?$/);
  if (!match) return 0;

  const sign = match[1] === "-" ? -1 : 1;
  return sign * (Number(match[2]) * 60 + Number(match[3] || 0));
}

/**
 * Convert a local wall-clock time to every valid UTC instant.
 *
 * - Normal time: one candidate.
 * - Spring forward (nonexistent local time): zero candidates, so callers skip it.
 * - Fall back (ambiguous local time): two candidates, so callers can choose or ask.
 */
export function localToUtcCandidates(
  dateISO: string,
  hhmm: string,
  timeZone: string,
): LocalToUtcCandidate[] {
  const match = DATE_TIME_RE.exec(`${dateISO}T${hhmm}`);
  if (!match) return [];

  const [, y, m, d, h, min] = match.map(Number);
  const targetMs = Date.UTC(y, m - 1, d, h, min, 0);
  if (!Number.isFinite(targetMs)) return [];

  const offsets = new Set<number>();
  for (let delta = -6 * 3_600_000; delta <= 6 * 3_600_000; delta += 1_800_000) {
    offsets.add(offsetMinutesAt(new Date(targetMs + delta), timeZone));
  }

  const found = new Map<number, LocalToUtcCandidate>();
  for (const offset of offsets) {
    const ms = targetMs - offset * 60_000;
    const parts = zonedParts(new Date(ms), timeZone);
    if (parts.dateISO === dateISO && parts.time === hhmm) {
      found.set(ms, {
        ms,
        startsAt: new Date(ms).toISOString(),
        offsetMinutes: offset,
        ambiguous: false,
      });
    }
  }

  const candidates = [...found.values()].sort((a, b) => a.ms - b.ms);
  return candidates.map((candidate) => ({ ...candidate, ambiguous: candidates.length > 1 }));
}

/** Today's date in the business timezone, not the worker's UTC date. */
export function todayInTimeZone(timeZone: string, now = new Date()): string {
  return zonedParts(now, timeZone).dateISO;
}

/** Add calendar days to a YYYY-MM-DD string without timezone drift. */
export function addDays(dateISO: string, days: number): string {
  const [y, m, d] = dateISO.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** Sunday = 0, matching SQLite's strftime('%w'). */
export function weekdayIndex(dateISO: string): number {
  const [y, m, d] = dateISO.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** UTC bounds covering every instant that falls on a business local date. */
export function dayBounds(dateISO: string, timeZone: string): { start: string; end: string } {
  const starts = localToUtcCandidates(dateISO, "00:00", timeZone);
  const ends = localToUtcCandidates(addDays(dateISO, 1), "00:00", timeZone);
  const start = starts.length ? starts[0].ms : Date.parse(`${dateISO}T00:00:00Z`);
  const end = ends.length ? ends[ends.length - 1].ms : Date.parse(`${addDays(dateISO, 1)}T00:00:00Z`);
  return { start: new Date(start).toISOString(), end: new Date(end).toISOString() };
}

/** Human-readable local time for a stored UTC instant. */
export function formatInTimeZone(startsAt: string, timeZone: string) {
  return zonedParts(new Date(startsAt), timeZone);
}
