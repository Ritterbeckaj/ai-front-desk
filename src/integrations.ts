/**
 * Webhook-driven side effects: Twilio SMS, Google Calendar one-way sync,
 * and Stripe Checkout. No secrets are ever returned to the browser.
 */

import type { Env, NotificationMessage } from "./types";

export interface BookingRow {
  id: string;
  session_id: string | null;
  customer_name: string;
  phone: string | null;
  service: string;
  service_id: string | null;
  staff_id: string | null;
  starts_at: string;
  ends_at: string | null;
  local_date: string | null;
  local_time: string | null;
  tz_offset_minutes: number | null;
  status: string;
  notes: string | null;
  calendar_event_id: string | null;
  payment_session_id: string | null;
  payment_status: string;
  idempotency_key: string | null;
}

export async function getBooking(env: Env, id: string): Promise<BookingRow | null> {
  const { results } = await env.DB.prepare("SELECT * FROM bookings WHERE id = ?")
    .bind(id)
    .all<BookingRow>();
  return results?.[0] || null;
}

export async function enqueue(env: Env, messages: NotificationMessage[]): Promise<void> {
  if (!env.NOTIFICATIONS || !messages.length) return;
  for (const message of messages) await env.NOTIFICATIONS.send(message);
}

export function notificationMessages(booking: BookingRow): NotificationMessage[] {
  const messages: NotificationMessage[] = [];
  const when = [booking.local_date, booking.local_time].filter(Boolean).join(" ") || booking.starts_at;

  if (booking.phone) {
    messages.push({
      type: "sms",
      kind: "confirmation",
      bookingId: booking.id,
      phone: booking.phone,
      body: `Hi ${booking.customer_name}, your ${booking.service} appointment is confirmed for ${when}. Reply STOP to opt out.`,
    });
  }
  messages.push({ type: "calendar", bookingId: booking.id });
  return messages;
}

function smsConfigured(env: Env): boolean {
  return Boolean(env.SMS_ACCOUNT_SID && env.SMS_AUTH_TOKEN && env.SMS_FROM_NUMBER);
}

async function isOptedOut(env: Env, phone: string): Promise<boolean> {
  const { results } = await env.DB.prepare("SELECT phone FROM sms_opt_outs WHERE phone = ?")
    .bind(phone)
    .all<{ phone: string }>();
  return Boolean(results?.length);
}

/** Send via Twilio and persist delivery state in D1. Throws so Queue retries. */
export async function sendSms(
  env: Env,
  message: Extract<NotificationMessage, { type: "sms" }>,
): Promise<void> {
  const recordId = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO sms_messages (id, booking_id, phone, direction, body, status, created_at)
     VALUES (?, ?, ?, 'outbound', ?, ?, datetime('now'))`,
  )
    .bind(recordId, message.bookingId, message.phone, message.body, smsConfigured(env) ? "queued" : "skipped")
    .run();

  if (!smsConfigured(env)) return;
  if (await isOptedOut(env, message.phone)) {
    await env.DB.prepare("UPDATE sms_messages SET status = 'opted_out', updated_at = datetime('now') WHERE id = ?")
      .bind(recordId)
      .run();
    return;
  }

  const form = new URLSearchParams({
    To: message.phone,
    From: env.SMS_FROM_NUMBER!,
    Body: message.body,
  });
  const auth = btoa(`${env.SMS_ACCOUNT_SID}:${env.SMS_AUTH_TOKEN}`);
  const response = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${env.SMS_ACCOUNT_SID}/Messages.json`,
    {
      method: "POST",
      headers: {
        authorization: `Basic ${auth}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: form,
    },
  );

  const data = (await response.json().catch(() => ({}))) as { sid?: string; message?: string; code?: number };
  const status = response.ok ? "sent" : `failed:${data.code ?? response.status}`;
  await env.DB.prepare(
    "UPDATE sms_messages SET provider_id = ?, status = ?, updated_at = datetime('now') WHERE id = ?",
  )
    .bind(data.sid || null, status, recordId)
    .run();

  if (!response.ok) throw new Error(`Twilio SMS failed: ${data.message || response.status}`);
}

interface GoogleTokenRow {
  provider: string;
  access_token: string;
  refresh_token: string | null;
  expires_at: number;
  scope: string | null;
}

async function getGoogleAccessToken(env: Env): Promise<string | null> {
  const { results } = await env.DB.prepare("SELECT * FROM oauth_tokens WHERE provider = 'google'")
    .all<GoogleTokenRow>();
  const token = results?.[0];
  if (!token) return null;
  if (token.expires_at > Date.now() + 60_000) return token.access_token;
  if (!token.refresh_token || !env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return null;

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      refresh_token: token.refresh_token,
      grant_type: "refresh_token",
    }),
  });
  if (!response.ok) return null;

  const refreshed = (await response.json()) as {
    access_token: string;
    expires_in: number;
    refresh_token?: string;
    scope?: string;
  };
  await env.DB.prepare(
    `UPDATE oauth_tokens SET access_token = ?, refresh_token = ?, expires_at = ?, scope = ?, updated_at = datetime('now')
     WHERE provider = 'google'`,
  )
    .bind(
      refreshed.access_token,
      refreshed.refresh_token || token.refresh_token,
      Date.now() + refreshed.expires_in * 1000,
      refreshed.scope || token.scope,
    )
    .run();
  return refreshed.access_token;
}

/** One-way push. D1 stays the source of truth; no external events are imported. */
export async function createCalendarEvent(env: Env, booking: BookingRow): Promise<string | null> {
  if (!env.GOOGLE_CALENDAR_ID || booking.calendar_event_id) return booking.calendar_event_id;
  const accessToken = await getGoogleAccessToken(env);
  if (!accessToken) return null;

  const response = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(env.GOOGLE_CALENDAR_ID)}/events`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${accessToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        summary: `${booking.service} — ${booking.customer_name}`,
        description: `AI Front Desk booking ${booking.id}. Phone: ${booking.phone || "not provided"}.`,
        start: { dateTime: booking.starts_at },
        end: { dateTime: booking.ends_at || booking.starts_at },
      }),
    },
  );

  if (!response.ok) throw new Error(`Google Calendar sync failed: ${response.status}`);
  const event = (await response.json()) as { id: string };
  await env.DB.prepare("UPDATE bookings SET calendar_event_id = ? WHERE id = ?")
    .bind(event.id, booking.id)
    .run();
  return event.id;
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/^0x/, "");
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

/** Stripe signature verification with Workers Web Crypto (HMAC-SHA256). */
export async function verifyStripeSignature(
  rawBody: string,
  signatureHeader: string,
  secret: string,
  nowMs = Date.now(),
): Promise<boolean> {
  const parts = new Map(
    signatureHeader.split(",").map((pair) => {
      const [key, ...rest] = pair.split("=");
      return [key.trim(), rest.join("=").trim()] as const;
    }),
  );
  const timestamp = Number(parts.get("t"));
  const signatures = signatureHeader
    .split(",")
    .map((pair) => pair.trim())
    .filter((pair) => pair.startsWith("v1="))
    .map((pair) => pair.slice(3));
  if (!timestamp || !signatures.length) return false;
  if (Math.abs(nowMs / 1000 - timestamp) > 300) return false;

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const payload = new TextEncoder().encode(`${timestamp}.${rawBody}`);
  for (const signature of signatures) {
    try {
      const valid = await crypto.subtle.verify("HMAC", key, hexToBytes(signature), payload);
      if (valid) return true;
    } catch {
      // Ignore malformed signature values and try the next one.
    }
  }
  return false;
}

export async function releaseHold(env: Env, bookingId: string, reason: string): Promise<void> {
  await env.DB.prepare(
    `UPDATE bookings SET status = 'cancelled', payment_status = ? WHERE id = ? AND status = 'held'`,
  )
    .bind(`failed:${reason}`, bookingId)
    .run();
  await env.DB.prepare(
    "UPDATE payments SET status = ?, updated_at = datetime('now') WHERE booking_id = ? AND status = 'pending'",
  )
    .bind(`failed:${reason}`, bookingId)
    .run();
}

export async function confirmPaidBooking(env: Env, bookingId: string, paymentIntent?: string): Promise<void> {
  await env.DB.prepare(
    `UPDATE bookings SET status = 'confirmed', payment_status = 'paid' WHERE id = ? AND status = 'held'`,
  )
    .bind(bookingId)
    .run();
  await env.DB.prepare(
    `UPDATE payments SET status = 'paid', provider_payment_intent = ?, updated_at = datetime('now')
     WHERE booking_id = ? AND status = 'pending'`,
  )
    .bind(paymentIntent || null, bookingId)
    .run();

  const booking = await getBooking(env, bookingId);
  if (booking) await enqueue(env, notificationMessages(booking));
}

export async function handleStripeWebhook(
  env: Env,
  rawBody: string,
  signatureHeader: string,
): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  if (!env.STRIPE_WEBHOOK_SECRET) return { ok: false, error: "Stripe webhook is not configured", status: 400 };
  if (!(await verifyStripeSignature(rawBody, signatureHeader, env.STRIPE_WEBHOOK_SECRET))) {
    return { ok: false, error: "Invalid Stripe signature", status: 401 };
  }

  let event: {
    id: string;
    type: string;
    data?: {
      object?: {
        id?: string;
        client_reference_id?: string;
        metadata?: Record<string, string>;
        payment_intent?: string;
      };
    };
  };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return { ok: false, error: "Invalid JSON", status: 400 };
  }

  const inserted = await env.DB.prepare(
    "INSERT OR IGNORE INTO webhook_events (id, provider, type, created_at) VALUES (?, 'stripe', ?, datetime('now'))",
  )
    .bind(event.id, event.type)
    .run();
  if (((inserted as any).changes ?? 1) === 0) return { ok: true };

  const object = event.data?.object || {};
  const bookingId = object.metadata?.booking_id || object.client_reference_id;
  if (!bookingId) return { ok: true };

  if (event.type === "checkout.session.completed") {
    await confirmPaidBooking(env, bookingId, object.payment_intent);
  } else if (
    event.type === "checkout.session.expired" ||
    event.type === "payment_intent.payment_failed"
  ) {
    await releaseHold(env, bookingId, event.type);
  }
  return { ok: true };
}

export async function createStripeCheckout(
  env: Env,
  booking: BookingRow,
  amountCents: number,
  currency: string,
): Promise<{ id: string; url: string } | null> {
  if (!env.STRIPE_SECRET_KEY || !env.PUBLIC_BASE_URL || amountCents <= 0) return null;

  const form = new URLSearchParams({
    mode: "payment",
    client_reference_id: booking.id,
    "metadata[booking_id]": booking.id,
    "metadata[session_id]": booking.session_id || "",
    success_url: `${env.PUBLIC_BASE_URL}/?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${env.PUBLIC_BASE_URL}/?checkout=cancelled&booking=${booking.id}`,
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": currency,
    "line_items[0][price_data][unit_amount]": String(amountCents),
    "line_items[0][price_data][product_data][name]": booking.service,
  });

  const response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: form,
  });
  if (!response.ok) throw new Error(`Stripe Checkout failed: ${response.status}`);
  const session = (await response.json()) as { id: string; url: string };

  await env.DB.prepare("INSERT INTO payments (id, booking_id, provider, provider_session_id, amount_cents, currency, status) VALUES (?, ?, 'stripe', ?, ?, ?, 'pending')")
    .bind(crypto.randomUUID(), booking.id, session.id, amountCents, currency)
    .run();
  await env.DB.prepare("UPDATE bookings SET payment_session_id = ?, payment_status = 'pending' WHERE id = ?")
    .bind(session.id, booking.id)
    .run();

  return { id: session.id, url: session.url };
}

/** Twilio validates requests with HMAC-SHA1 over URL + sorted form fields. */
export async function verifyTwilioSignature(
  url: string,
  params: URLSearchParams,
  signature: string,
  authToken: string,
): Promise<boolean> {
  const fields = [...params.entries()].sort(([a], [b]) => a.localeCompare(b));
  const data = url + fields.map(([key, value]) => `${key}${value}`).join("");
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(authToken),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"],
  );
  const digest = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  const expected = btoa(String.fromCharCode(...new Uint8Array(digest)));
  return expected === signature;
}

/** Handle STOP/START opt-outs and SMS delivery status callbacks. */
export async function handleTwilioWebhook(
  env: Env,
  request: Request,
  params: URLSearchParams,
): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const signature = request.headers.get("x-twilio-signature") || "";
  if (env.SMS_AUTH_TOKEN && !(await verifyTwilioSignature(request.url, params, signature, env.SMS_AUTH_TOKEN))) {
    return { ok: false, error: "Invalid Twilio signature", status: 401 };
  }

  const from = params.get("From");
  const body = (params.get("Body") || "").trim().toUpperCase();
  if (from && (body === "STOP" || body === "STOPALL" || body === "CANCEL" || body === "END" || body === "QUIT")) {
    await env.DB.prepare("INSERT OR IGNORE INTO sms_opt_outs (phone) VALUES (?)").bind(from).run();
    await env.DB.prepare(
      "UPDATE sms_messages SET status = 'opted_out', updated_at = datetime('now') WHERE phone = ? AND status IN ('queued', 'sent')",
    )
      .bind(from)
      .run();
  } else if (from && (body === "START" || body === "UNSTOP")) {
    await env.DB.prepare("DELETE FROM sms_opt_outs WHERE phone = ?").bind(from).run();
  }

  const messageSid = params.get("MessageSid");
  const messageStatus = params.get("MessageStatus");
  if (messageSid && messageStatus) {
    await env.DB.prepare(
      "UPDATE sms_messages SET status = ?, updated_at = datetime('now') WHERE provider_id = ?",
    )
      .bind(messageStatus, messageSid)
      .run();
  }
  return { ok: true };
}

export async function calendarTokenStored(env: Env): Promise<boolean> {
  const { results } = await env.DB.prepare("SELECT provider FROM oauth_tokens WHERE provider = 'google'").all();
  return Boolean(results?.length);
}

export function integrationStatus(env: Env) {
  return {
    timezone: env.BUSINESS_TIMEZONE || "UTC",
    sms: smsConfigured(env),
    calendar: Boolean(env.GOOGLE_CALENDAR_ID && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    calendarTokenStored: false as boolean,
    payments: Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET && env.PUBLIC_BASE_URL),
    queue: Boolean(env.NOTIFICATIONS),
  };
}
