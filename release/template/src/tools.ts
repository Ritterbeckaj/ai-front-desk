import { tool } from "ai";
import { z } from "zod";
import { computeAvailability, readCapacity } from "./availability";
import { reserveAppointment } from "./booking";
import { businessInfo } from "./config";
import type { Env } from "./types";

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
      description: "Return the business name, location, services, local timezone, hours and FAQ.",
      inputSchema: z.object({}),
      execute: async () => businessInfo(env),
    }),

    list_services: tool({
      description: "List bookable services with their local duration and staff availability.",
      inputSchema: z.object({}),
      execute: async () => {
        const capacity = await readCapacity(env);
        return {
          timezone: capacity.timezone,
          services: capacity.services.map((service) => ({
            id: service.id,
            name: service.name,
            duration_minutes: service.duration_minutes,
            staff_count: capacity.links.some((link) => link.service_id === service.id)
              ? capacity.links.filter((link) => link.service_id === service.id).length
              : capacity.staff.length,
          })),
        };
      },
    }),

    check_availability: tool({
      description:
        "List genuinely open appointment times for a local date, staff member and service. Always call this before offering or booking a time. Dates are in the business's local timezone, not UTC.",
      inputSchema: z.object({
        date: z.string().optional().describe("Local date in YYYY-MM-DD format; omit for today"),
        service: z.string().optional().describe("Service name or id"),
        staff_id: z.string().optional().describe("Optional staff preference"),
      }),
      execute: async ({ date, service, staff_id }) => {
        const result = await computeAvailability(env, { date, service, staffId: staff_id });
        return {
          date: result.date,
          timezone: result.timezone,
          service: result.service.name,
          duration_minutes: result.service.duration_minutes,
          available: result.slots.map((slot) => slot.startsAt),
          readable: result.slots.map((slot) => ({
            time: slot.localTime,
            staff: slot.staffName,
            ambiguous: slot.ambiguous,
          })),
          count: result.slots.length,
          note: result.slots.some((slot) => slot.ambiguous)
            ? "Some times are ambiguous because clocks changed. Ask the caller which occurrence they mean."
            : undefined,
        };
      },
    }),

    book_appointment: tool({
      description:
        "Reserve an appointment for a returned slot. Requires name, phone, service and either a local date+time or the starts_at value from check_availability. Set require_payment when the caller wants to pay online.",
      inputSchema: z.object({
        customer_name: z.string().min(1),
        phone: z.string().min(3),
        service: z.string().min(1),
        date: z.string().optional().describe("Local YYYY-MM-DD"),
        time: z.string().optional().describe("Local HH:MM from check_availability"),
        starts_at: z.string().optional().describe("Exact UTC starts_at from check_availability"),
        staff_id: z.string().optional(),
        notes: z.string().optional(),
        require_payment: z.boolean().optional(),
        idempotency_key: z.string().optional(),
      }),
      execute: async (args) => {
        const result = await reserveAppointment(env, {
          sessionId,
          customerName: args.customer_name,
          phone: args.phone,
          serviceName: args.service,
          staffId: args.staff_id,
          date: args.date,
          time: args.time,
          startsAt: args.starts_at,
          notes: args.notes,
          requirePayment: args.require_payment,
          idempotencyKey: args.idempotency_key,
        });
        if (!result.ok) return { ok: false, error: result.error, suggested_slots: result.slots };
        return {
          ok: true,
          confirmation: result.confirmation,
          status: result.status,
          starts_at: result.booking.starts_at,
          local_time: result.booking.local_time,
          timezone: env.BUSINESS_TIMEZONE || "UTC",
          staff_id: result.booking.staff_id,
          service: result.booking.service,
          customer_name: result.booking.customer_name,
          payment_link_sent: Boolean(result.checkoutUrl),
          message: result.message,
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
