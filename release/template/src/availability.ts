/**
 * Staff/service-aware availability.
 *
 * All storage remains UTC instants. Business hours are local wall-clock ranges
 * in STAFF_TIMEZONE (falling back to BUSINESS_TIMEZONE). DST-nonexistent local
 * times are skipped; ambiguous local times produce both instants and are
 * flagged so the caller can confirm which one they meant.
 */

import type { Env } from "./types";
import { addDays, dayBounds, localToUtcCandidates, todayInTimeZone, weekdayIndex } from "./timezone";

const DAY_INDEX: Record<string, number> = {
  SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6,
};
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export interface StaffRow {
  id: string;
  name: string;
  timezone: string | null;
  active: number;
}

export interface ServiceRow {
  id: string;
  name: string;
  duration_minutes: number;
  buffer_before_minutes: number;
  buffer_after_minutes: number;
  max_concurrent: number;
  price_cents: number;
  active: number;
}

export interface Capacity {
  staff: StaffRow[];
  services: ServiceRow[];
  links: Array<{ staff_id: string; service_id: string }>;
  hours: Array<{ id: string; staff_id: string; weekday: number; start_local: string; end_local: string }>;
  blockouts: Array<{ id: string; staff_id: string; starts_at: string; ends_at: string; reason: string | null }>;
  timezone: string;
}

export interface Slot {
  startsAt: string;
  endsAt: string;
  localDate: string;
  localTime: string;
  timezone: string;
  tzOffsetMinutes: number;
  ambiguous: boolean;
  staffId: string;
  staffName: string;
  serviceId: string;
  serviceName: string;
  durationMinutes: number;
}

export interface AvailabilityResult {
  date: string;
  timezone: string;
  service: ServiceRow;
  slots: Slot[];
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

function toHHMM(minutes: number): string {
  const wrapped = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(wrapped / 60)).padStart(2, "0")}:${String(wrapped % 60).padStart(2, "0")}`;
}

/** Parse "Mon-Fri 09:00-17:00; Sat 09:00-13:00" for a local calendar date. */
export function hourRangesForDate(hours: string, dateISO: string): Array<[number, number]> {
  const day = weekdayIndex(dateISO);
  const ranges: Array<[number, number]> = [];

  for (const part of hours.split(";")) {
    const match = part.trim().match(/^([A-Za-z]{3})(?:-([A-Za-z]{3}))?\s+(\d{2}:\d{2})-(\d{2}:\d{2})$/);
    if (!match) continue;
    const from = DAY_INDEX[match[1].toUpperCase()];
    const to = DAY_INDEX[(match[2] || match[1]).toUpperCase()];
    if (from === undefined || to === undefined) continue;

    const active = from <= to ? day >= from && day <= to : day >= from || day <= to;
    if (active) ranges.push([toMinutes(match[3]), toMinutes(match[4])]);
  }
  return ranges;
}

/** Read all scheduling data, with a config-only fallback for unpacked databases. */
export async function readCapacity(env: Env): Promise<Capacity> {
  const timezone = env.BUSINESS_TIMEZONE || "UTC";
  const [staffResult, serviceResult, linkResult, hourResult, blockoutResult] = await Promise.all([
    env.DB.prepare("SELECT id, name, timezone, active FROM staff WHERE active = 1").all<StaffRow>(),
    env.DB.prepare(
      "SELECT id, name, duration_minutes, buffer_before_minutes, buffer_after_minutes, max_concurrent, price_cents, active FROM services WHERE active = 1",
    ).all<ServiceRow>(),
    env.DB.prepare("SELECT staff_id, service_id FROM staff_services").all<Capacity["links"][number]>(),
    env.DB.prepare(
      "SELECT id, staff_id, weekday, start_local, end_local FROM staff_availability ORDER BY staff_id, weekday, start_local",
    ).all<Capacity["hours"][number]>(),
    env.DB.prepare(
      "SELECT id, staff_id, starts_at, ends_at, reason FROM staff_blockouts",
    ).all<Capacity["blockouts"][number]>(),
  ]);

  const fallbackDuration = Math.max(5, Number(env.SLOT_MINUTES) || 30);
  const firstServiceName = (env.BUSINESS_SERVICES || "General inquiry")
    .split(",")
    .map((value) => value.trim())
    .find(Boolean) || "General inquiry";

  const staff = staffResult.results?.length
    ? staffResult.results
    : [{ id: "default-staff", name: "Front Desk Team", timezone, active: 1 }];

  const services = serviceResult.results?.length
    ? serviceResult.results
    : [{
        id: "default-service",
        name: firstServiceName,
        duration_minutes: fallbackDuration,
        buffer_before_minutes: 0,
        buffer_after_minutes: 0,
        max_concurrent: 1,
        price_cents: 0,
        active: 1,
      }];

  return {
    staff,
    services,
    links: linkResult.results || [],
    hours: hourResult.results || [],
    blockouts: blockoutResult.results || [],
    timezone,
  };
}

export function resolveService(capacity: Capacity, name?: string): ServiceRow {
  if (!name?.trim()) return capacity.services[0];
  const query = name.trim().toLowerCase();
  return (
    capacity.services.find((service) => service.id.toLowerCase() === query) ||
    capacity.services.find((service) => service.name.toLowerCase() === query) ||
    capacity.services.find((service) => service.name.toLowerCase().includes(query)) ||
    capacity.services[0]
  );
}

function eligibleStaff(capacity: Capacity, service: ServiceRow): StaffRow[] {
  const linkedIds = capacity.links
    .filter((link) => link.service_id === service.id)
    .map((link) => link.staff_id);
  const ids = linkedIds.length ? linkedIds : capacity.staff.map((member) => member.id);
  return capacity.staff.filter((member) => ids.includes(member.id));
}

function overlaps(startA: number, endA: number, startB: number, endB: number): boolean {
  return startA < endB && endA > startB;
}

export async function computeAvailability(
  env: Env,
  options: { date?: string; service?: string; staffId?: string; nowMs?: number } = {},
): Promise<AvailabilityResult> {
  const capacity = await readCapacity(env);
  const service = resolveService(capacity, options.service);
  const date = options.date || todayInTimeZone(capacity.timezone);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { date, timezone: capacity.timezone, service, slots: [] };
  }

  const nowMs = options.nowMs ?? Date.now();
  const weekday = weekdayIndex(date);
  const bounds = dayBounds(date, capacity.timezone);
  const minimumStep = service.duration_minutes + service.buffer_before_minutes + service.buffer_after_minutes;
  const step = Math.max(minimumStep, Number(env.SLOT_MINUTES) || minimumStep);

  const [bookingResult, blockoutResult] = await Promise.all([
    env.DB.prepare(
      `SELECT staff_id, starts_at, ends_at FROM bookings
       WHERE status IN ('confirmed', 'held') AND starts_at < ? AND COALESCE(ends_at, starts_at) > ?`,
    )
      .bind(bounds.end, bounds.start)
      .all<{ staff_id: string | null; starts_at: string; ends_at: string | null }>(),
    env.DB.prepare(
      "SELECT staff_id, starts_at, ends_at FROM staff_blockouts WHERE starts_at < ? AND ends_at > ?",
    )
      .bind(bounds.end, bounds.start)
      .all<{ staff_id: string; starts_at: string; ends_at: string }>(),
  ]);

  const bookings = bookingResult.results || [];
  const blockouts = blockoutResult.results || [];
  const slots: Slot[] = [];
  const seen = new Set<string>();

  const members = options.staffId
    ? eligibleStaff(capacity, service).filter((member) => member.id === options.staffId)
    : eligibleStaff(capacity, service);

  for (const member of members) {
    const memberTimezone = member.timezone || capacity.timezone;
    const ranges = capacity.hours
      .filter((row) => row.staff_id === member.id && row.weekday === weekday)
      .map((row) => [toMinutes(row.start_local), toMinutes(row.end_local)] as [number, number]);

    if (!ranges.length) {
      ranges.push(...hourRangesForDate(env.BUSINESS_HOURS || "", date));
    }

    // Include overnight ranges that began on the previous local day.
    const previousWeekday = (weekday + 6) % 7;
    const carriedOver = capacity.hours
      .filter((row) => row.staff_id === member.id && row.weekday === previousWeekday)
      .map((row) => [toMinutes(row.start_local), toMinutes(row.end_local)] as [number, number])
      .filter(([start, end]) => end <= start)
      .map(([start, end]) => [start - 1440, end] as [number, number]);

    if (!capacity.hours.length) {
      carriedOver.push(
        ...hourRangesForDate(env.BUSINESS_HOURS || "", addDays(date, -1))
          .filter(([start, end]) => end <= start)
          .map(([start, end]) => [start - 1440, end] as [number, number]),
      );
    }
    ranges.push(...carriedOver);

    const memberBookings = bookings.filter(
      (row) => !row.staff_id || row.staff_id === member.id || !capacity.staff.some((s) => s.id === row.staff_id),
    );
    const memberBlockouts = blockouts.filter((row) => row.staff_id === member.id);

    for (const [rawStart, rawEnd] of ranges) {
      const rangeStart = rawStart;
      const rangeEnd = rawEnd <= rawStart ? rawEnd + 1440 : rawEnd;

      for (
        let minute = rangeStart + service.buffer_before_minutes;
        minute + service.duration_minutes + service.buffer_after_minutes <= rangeEnd;
        minute += step
      ) {
        const dayShift = Math.floor(minute / 1440);
        const localDateForSlot = addDays(date, dayShift);
        const localTime = toHHMM(minute);
        const candidates = localToUtcCandidates(localDateForSlot, localTime, memberTimezone);
        if (!candidates.length) continue; // DST spring-forward gap

        for (const candidate of candidates) {
          if (candidate.ms <= nowMs + 15 * 60_000) continue;
          const startMs = candidate.ms;
          const endMs = startMs + service.duration_minutes * 60_000;

          const occupied = memberBookings.filter((row) => {
            const rowStart = Date.parse(row.starts_at);
            const rowEnd = row.ends_at ? Date.parse(row.ends_at) : rowStart + service.duration_minutes * 60_000;
            return overlaps(
              startMs - service.buffer_after_minutes * 60_000,
              endMs + service.buffer_before_minutes * 60_000,
              rowStart,
              rowEnd,
            );
          });
          if (occupied.length >= Math.max(1, service.max_concurrent)) continue;

          const blocked = memberBlockouts.some((row) =>
            overlaps(startMs, endMs, Date.parse(row.starts_at), Date.parse(row.ends_at)),
          );
          if (blocked) continue;

          const key = `${member.id}|${candidate.startsAt}`;
          if (seen.has(key)) continue;
          seen.add(key);

          slots.push({
            startsAt: candidate.startsAt,
            endsAt: new Date(endMs).toISOString(),
            localDate: localDateForSlot,
            localTime,
            timezone: memberTimezone,
            tzOffsetMinutes: candidate.offsetMinutes,
            ambiguous: candidate.ambiguous,
            staffId: member.id,
            staffName: member.name,
            serviceId: service.id,
            serviceName: service.name,
            durationMinutes: service.duration_minutes,
          });
        }
      }
    }

  }

  slots.sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.staffId.localeCompare(b.staffId));
  return { date, timezone: capacity.timezone, service, slots };
}

/** Slots on the following local date, useful when the current date is exhausted. */
export async function nextAvailableDate(env: Env, date: string): Promise<string> {
  return addDays(date, 1);
}

export { DAY_NAMES };
