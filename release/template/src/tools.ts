import { tool } from "ai";
import { z } from "zod";
import { businessInfo } from "./config";
import type { Env } from "./types";

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_INDEX: Record<string, number> = {
  SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6,
};

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

function toHHMM(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Parse ranges like "Mon-Fri 09:00-17:00; Sat 09:00-13:00" for a UTC date. */
export function hourRangesForDate(hours: string, dateISO: string): Array<[number, number]> {
  const day = new Date(`${dateISO}T00:00:00Z`).getUTCDay();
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

/** All not-yet-passed, unbooked slots for a YYYY-MM-DD date, in UTC. */
export async function availableSlots(env: Env, dateISO: string): Promise<string[]> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) return [];

  const step = Math.max(10, Number(env.SLOT_MINUTES) || 30);
  const ranges = hourRangesForDate(env.BUSINESS_HOURS || "", dateISO);
  const slots: string[] = [];
  const now = Date.now();

  for (const [start, end] of ranges) {
    for (let minutes = start; minutes + step <= end; minutes += step) {
      const iso = `${dateISO}T${toHHMM(minutes)}:00Z`;
      if (Date.parse(iso) > now + 15 * 60_000) slots.push(iso);
    }
  }

  const { results } = await env.DB.prepare(
    "SELECT starts_at FROM bookings WHERE status = 'confirmed' AND starts_at LIKE ?",
  )
    .bind(`${dateISO}%`)
    .all<{ starts_at: string }>();

  const taken = new Set((results || []).map((row) => row.starts_at));
  return slots.filter((slot) => !taken.has(slot));
}

export async function logTurn(
  env: Env,
  sessionId: string,
  channel: "voice" | "chat",
  role: "caller" | "agent",
  content: string,
  model?: string,
  logId?: string,
): Promise<void> {
  await env.DB.prepare(
    "INSERT INTO turns (id, session_id, channel, role, content, model, log_id) VALUES (?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(crypto.randomUUID(), sessionId, channel, role, content.slice(0, 4000), model || null, logId || null)
    .run();
}

/**
 * Tools are built per call/session so the LLM can act on real business data.
 * Reused by both the voice Agent and the text-chat fallback endpoint.
 */
export function buildFrontDeskTools(env: Env, sessionId: string) {
  return {
    get_business_info: tool({
      description: "Return the business name, location, services, hours and FAQ. Use when asked about the business.",
      inputSchema: z.object({}),
      execute: async () => businessInfo(env),
    }),

    check_availability: tool({
      description:
        "List genuinely open appointment times for a date. Always call this before offering or booking a time. Input date must be YYYY-MM-DD (UTC).",
      inputSchema: z.object({
        date: z.string().describe("Date in YYYY-MM-DD format"),
        service: z.string().optional().describe("Service name, if the caller already chose one"),
      }),
      execute: async ({ date }) => {
        const slots = await availableSlots(env, date);
        return {
          date,
          timezone: "UTC (configure to business local time for production)",
          available: slots,
          readable: slots.map((slot) => slot.slice(11, 16)),
          count: slots.length,
        };
      },
    }),

    book_appointment: tool({
      description:
        "Reserve an appointment. Call check_availability first. Requires the caller's name, phone, service, date (YYYY-MM-DD) and time (HH:MM).",
      inputSchema: z.object({
        customer_name: z.string().min(1),
        phone: z.string().min(3),
        service: z.string().min(1),
        date: z.string().describe("YYYY-MM-DD"),
        time: z.string().describe("HH:MM from check_availability readable slots"),
        notes: z.string().optional(),
      }),
      execute: async ({ customer_name, phone, service, date, time, notes }) => {
        const startsAt = `${date}T${time.length === 5 ? time : time.slice(0, 5)}:00Z`;
        const open = await availableSlots(env, date);
        if (!open.includes(startsAt)) {
          return {
            ok: false,
            error: "That time is no longer available. Call check_availability and offer another slot.",
          };
        }
        const id = crypto.randomUUID();
        await env.DB.prepare(
          "INSERT INTO bookings (id, session_id, customer_name, phone, service, starts_at, notes) VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
          .bind(id, sessionId, customer_name, phone, service, startsAt, notes || null)
          .run();
        return {
          ok: true,
          confirmation: `${id.slice(0, 8).toUpperCase()}`,
          starts_at: startsAt,
          service,
          customer_name,
          message: "Appointment confirmed. Read the time back to the caller.",
        };
      },
    }),

    request_callback: tool({
      description:
        "Queue a human callback. Use when the caller asks for a person, has an emergency, or you cannot answer. Pass the caller's phone number if you have it.",
      inputSchema: z.object({
        reason: z.string(),
        phone: z.string().optional(),
      }),
      execute: async ({ reason, phone }) => {
        const id = crypto.randomUUID();
        await env.DB.prepare(
          "INSERT INTO escalations (id, session_id, reason, phone) VALUES (?, ?, ?, ?)",
        )
          .bind(id, sessionId, reason, phone || null)
          .run();
        return {
          ok: true,
          ticket: id.slice(0, 8).toUpperCase(),
          message: "Tell the caller a team member will call them back shortly.",
        };
      },
    }),
  };
}
