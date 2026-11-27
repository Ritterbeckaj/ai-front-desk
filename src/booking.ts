/** Reservation state machine: hold → paid → confirmed, or direct confirmation. */

import { computeAvailability } from "./availability";
import {
  createStripeCheckout,
  enqueue,
  getBooking,
  notificationMessages,
  type BookingRow,
} from "./integrations";
import type { Env } from "./types";
import { zonedParts } from "./timezone";

export interface ReserveInput {
  sessionId: string;
  customerName: string;
  phone: string;
  serviceName?: string;
  staffId?: string;
  date?: string;
  time?: string;
  startsAt?: string;
  notes?: string;
  requirePayment?: boolean;
  idempotencyKey?: string;
}

export type ReserveResult =
  | { ok: true; booking: BookingRow; status: string; confirmation: string; checkoutUrl: string | null; message: string }
  | { ok: false; error: string; slots?: Array<{ startsAt: string; localTime: string; staffId: string }> };

export async function reserveAppointment(env: Env, input: ReserveInput): Promise<ReserveResult> {
  if (!input.customerName?.trim() || !input.phone?.trim()) {
    return { ok: false, error: "customer_name and phone are required" };
  }

  if (input.idempotencyKey) {
    const existing = await env.DB.prepare("SELECT * FROM bookings WHERE idempotency_key = ?")
      .bind(input.idempotencyKey)
      .all<BookingRow>();
    if (existing.results?.[0]) {
      const booking = existing.results[0];
      return {
        ok: true,
        booking,
        status: booking.status,
        confirmation: booking.id.slice(0, 8).toUpperCase(),
        checkoutUrl: null,
        message: "This reservation was already created.",
      };
    }
  }

  const parsedStartsAt = input.startsAt ? Date.parse(input.startsAt) : NaN;
  if (input.startsAt && !Number.isFinite(parsedStartsAt)) {
    return { ok: false, error: "Invalid starts_at value" };
  }
  const impliedDate = Number.isFinite(parsedStartsAt)
    ? zonedParts(new Date(parsedStartsAt), env.BUSINESS_TIMEZONE || "UTC").dateISO
    : undefined;
  const availability = await computeAvailability(env, {
    date: input.date || impliedDate,
    service: input.serviceName,
    staffId: input.staffId,
  });
  const wantedTime = input.time?.slice(0, 5);
  const slot = input.startsAt
    ? availability.slots.find((candidate) => candidate.startsAt === input.startsAt)
    : availability.slots.find(
        (candidate) => candidate.localTime === wantedTime && (!input.staffId || candidate.staffId === input.staffId),
      );

  if (!slot) {
    return {
      ok: false,
      error: "That time is no longer available. Call check_availability and offer another slot.",
      slots: availability.slots.slice(0, 12).map(({ startsAt, localTime, staffId }) => ({ startsAt, localTime, staffId })),
    };
  }

  const id = crypto.randomUUID();
  const amountCents = Number(
    env.PAYMENT_AMOUNT_CENTS || availability.service.price_cents || 0,
  );
  const currency = (env.PAYMENT_CURRENCY || "usd").toLowerCase();
  const wantsPayment = Boolean(input.requirePayment);
  const canPay = Boolean(env.STRIPE_SECRET_KEY && env.PUBLIC_BASE_URL && amountCents > 0);
  const status = wantsPayment && canPay ? "held" : "confirmed";

  const inserted = await env.DB.prepare(
    `INSERT INTO bookings (
       id, session_id, customer_name, phone, service, service_id, staff_id,
       starts_at, ends_at, local_date, local_time, tz_offset_minutes, notes,
       status, idempotency_key, payment_status
     )
     SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
     WHERE (
       SELECT COUNT(*) FROM bookings b
       WHERE b.status IN ('confirmed', 'held')
         AND (b.staff_id = ? OR b.staff_id IS NULL)
         AND julianday(b.starts_at) < julianday(?)
         AND julianday(COALESCE(b.ends_at, datetime(b.starts_at, '+' || ? || ' minutes'))) > julianday(?)
     ) < ?`,
  )
    .bind(
      id,
      input.sessionId,
      input.customerName.trim(),
      input.phone.trim(),
      availability.service.name,
      slot.serviceId,
      slot.staffId,
      slot.startsAt,
      slot.endsAt,
      slot.localDate,
      slot.localTime,
      slot.tzOffsetMinutes,
      input.notes || null,
      status,
      input.idempotencyKey || null,
      status === "held" ? "pending" : "none",
      slot.staffId,
      slot.endsAt,
      availability.service.duration_minutes,
      slot.startsAt,
      Math.max(1, availability.service.max_concurrent),
    )
    .run();

  if (((inserted as any).changes ?? 1) === 0) {
    return {
      ok: false,
      error: "Another booking took that slot just now. Please choose another time.",
    };
  }

  let booking = await getBooking(env, id);
  if (!booking) return { ok: false, error: "Booking could not be read back" };

  let checkoutUrl: string | null = null;
  if (status === "held") {
    const checkout = await createStripeCheckout(env, booking, amountCents, currency);
    checkoutUrl = checkout?.url || null;
    booking = await getBooking(env, id) || booking;
  } else {
    await enqueue(env, notificationMessages(booking));
  }

  return {
    ok: true,
    booking,
    status: booking.status,
    confirmation: id.slice(0, 8).toUpperCase(),
    checkoutUrl,
    message:
      status === "held"
        ? "Slot held. Send the secure payment link to complete the booking."
        : "Appointment confirmed. Read the time back to the caller.",
  };
}
