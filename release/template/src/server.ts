import { routeAgentRequest } from "agents";
import { generateText, stepCountIs } from "ai";
import { createAI } from "agents/models/ai-sdk";
import { FrontDeskAgent } from "./agent";
import { computeAvailability, readCapacity } from "./availability";
import { reserveAppointment } from "./booking";
import { businessInfo, buildSystemPrompt } from "./config";
import {
  calendarTokenStored,
  createCalendarEvent,
  getBooking,
  handleStripeWebhook,
  handleTwilioWebhook,
  integrationStatus,
  sendSms,
} from "./integrations";
import { buildFrontDeskTools, logTurn } from "./tools";
import type { Env } from "./types";

// Wrangler discovers the Durable Object class from the Worker's main module.
export { FrontDeskAgent };

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function isAdmin(request: Request, env: Env): boolean {
  if (!env.ADMIN_TOKEN) return true; // demo mode; set the secret in production
  return request.headers.get("authorization") === `Bearer ${env.ADMIN_TOKEN}`;
}

async function readJson(request: Request): Promise<Record<string, any>> {
  return (await request.json().catch(() => ({}))) as Record<string, any>;
}

async function handleChat(request: Request, env: Env): Promise<Response> {
  const body = await readJson(request);
  const messages = Array.isArray(body.messages) ? body.messages : [];
  if (!messages.length) return json({ error: "messages array is required" }, 400);

  const sessionId = String(body.sessionId || `chat-${crypto.randomUUID()}`);
  const ai = createAI({
    binding: env.AI,
    id: env.GATEWAY_ID || "default",
    metadata: { app: "ai-front-desk", channel: "chat" },
  });
  const model = ai(env.MODEL_ID as any, {
    chatTemplateKwargs: { enable_thinking: false },
  });

  const result = await generateText({
    model,
    system: buildSystemPrompt(env),
    messages: messages.map((m) => ({
      role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
      content: String(m.content || ""),
    })),
    tools: buildFrontDeskTools(env, sessionId),
    stopWhen: stepCountIs(4),
    maxOutputTokens: 400,
    providerOptions: { cloudflare: { eventId: sessionId, collectLog: true } },
  });

  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  if (lastUser) await logTurn(env, sessionId, "chat", "caller", String(lastUser.content || ""), env.MODEL_ID);
  if (result.text) await logTurn(env, sessionId, "chat", "agent", result.text, env.MODEL_ID);

  return json({
    text: result.text,
    toolCalls: (result.toolCalls as any[])?.map((call) => ({ name: call.toolName, args: call.input ?? call.args })) || [],
    toolResults: (result.toolResults as any[])?.map((entry) => ({ name: entry.toolName, result: entry.output ?? entry.result })) || [],
    sessionId,
    gatewayLogId: (result.providerMetadata as any)?.cloudflare?.logId ?? null,
  });
}

async function handleWebhook(request: Request, env: Env, path: string): Promise<Response> {
  if (path === "/webhooks/stripe" && request.method === "POST") {
    const raw = await request.text();
    const result = await handleStripeWebhook(env, raw, request.headers.get("stripe-signature") || "");
    if (!result.ok) return json({ error: result.error }, result.status);
    return json({ received: true });
  }

  if (path === "/webhooks/twilio" && request.method === "POST") {
    const form = await request.formData();
    const params = new URLSearchParams();
    for (const [key, value] of form.entries()) params.set(key, String(value));
    const result = await handleTwilioWebhook(env, request, params);
    if (!result.ok) return json({ error: result.error }, result.status);
    return new Response("<?xml version=\"1.0\" encoding=\"UTF-8\"?><Response></Response>", {
      headers: { "content-type": "application/xml" },
    });
  }

  return json({ error: "Not found" }, 404);
}

async function adminWrite(request: Request, env: Env, path: string): Promise<Response | null> {
  const body = await readJson(request);

  if (path === "/api/admin/staff" && request.method === "POST") {
    const id = String(body.id || `staff-${crypto.randomUUID().slice(0, 8)}`);
    const name = String(body.name || "").trim();
    if (!name) return json({ error: "name is required" }, 400);
    await env.DB.prepare(
      `INSERT INTO staff (id, name, timezone, active) VALUES (?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, timezone = excluded.timezone, active = excluded.active`,
    )
      .bind(id, name, body.timezone || env.BUSINESS_TIMEZONE || "UTC", body.active === false ? 0 : 1)
      .run();
    return json({ ok: true, id });
  }

  if (path === "/api/admin/services" && request.method === "POST") {
    const name = String(body.name || "").trim();
    if (!name) return json({ error: "name is required" }, 400);
    const id = String(body.id || `svc-${crypto.randomUUID().slice(0, 8)}`);
    await env.DB.prepare(
      `INSERT INTO services (
         id, name, duration_minutes, buffer_before_minutes, buffer_after_minutes,
         max_concurrent, price_cents, active
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         duration_minutes = excluded.duration_minutes,
         buffer_before_minutes = excluded.buffer_before_minutes,
         buffer_after_minutes = excluded.buffer_after_minutes,
         max_concurrent = excluded.max_concurrent,
         price_cents = excluded.price_cents,
         active = excluded.active`,
    )
      .bind(
        id,
        name,
        Math.max(5, Number(body.duration_minutes) || 30),
        Math.max(0, Number(body.buffer_before_minutes) || 0),
        Math.max(0, Number(body.buffer_after_minutes) || 0),
        Math.max(1, Number(body.max_concurrent) || 1),
        Math.max(0, Number(body.price_cents) || 0),
        body.active === false ? 0 : 1,
      )
      .run();
    return json({ ok: true, id });
  }

  if (path === "/api/admin/link" && request.method === "POST") {
    const staffId = String(body.staff_id || "");
    const serviceId = String(body.service_id || "");
    if (!staffId || !serviceId) return json({ error: "staff_id and service_id are required" }, 400);
    if (body.enabled === false) {
      await env.DB.prepare("DELETE FROM staff_services WHERE staff_id = ? AND service_id = ?")
        .bind(staffId, serviceId)
        .run();
    } else {
      await env.DB.prepare("INSERT OR IGNORE INTO staff_services (staff_id, service_id) VALUES (?, ?)")
        .bind(staffId, serviceId)
        .run();
    }
    return json({ ok: true });
  }

  if (path === "/api/admin/hours" && request.method === "POST") {
    const staffId = String(body.staff_id || "");
    const weekday = Number(body.weekday);
    const startLocal = String(body.start_local || "");
    const endLocal = String(body.end_local || "");
    if (!staffId || !Number.isInteger(weekday) || !/^\d{2}:\d{2}$/.test(startLocal) || !/^\d{2}:\d{2}$/.test(endLocal)) {
      return json({ error: "staff_id, weekday, start_local and end_local are required" }, 400);
    }
    await env.DB.prepare(
      "DELETE FROM staff_availability WHERE staff_id = ? AND weekday = ? AND start_local = ? AND end_local = ?",
    )
      .bind(staffId, weekday, startLocal, endLocal)
      .run();
    if (body.remove !== true) {
      await env.DB.prepare(
        "INSERT INTO staff_availability (id, staff_id, weekday, start_local, end_local) VALUES (?, ?, ?, ?, ?)",
      )
        .bind(crypto.randomUUID(), staffId, weekday, startLocal, endLocal)
        .run();
    }
    return json({ ok: true });
  }

  if (path === "/api/admin/blockouts" && request.method === "POST") {
    const staffId = String(body.staff_id || "");
    if (!staffId) return json({ error: "staff_id is required" }, 400);
    if (body.remove === true || body.id) {
      await env.DB.prepare("DELETE FROM staff_blockouts WHERE id = ? OR (staff_id = ? AND starts_at = ?)")
        .bind(String(body.id || ""), staffId, String(body.starts_at || ""))
        .run();
    }
    if (body.remove !== true) {
      await env.DB.prepare(
        "INSERT INTO staff_blockouts (id, staff_id, starts_at, ends_at, reason) VALUES (?, ?, ?, ?, ?)",
      )
        .bind(
          crypto.randomUUID(),
          staffId,
          String(body.starts_at || ""),
          String(body.ends_at || ""),
          body.reason ? String(body.reason) : null,
        )
        .run();
    }
    return json({ ok: true });
  }

  if (path === "/api/oauth/google" && request.method === "POST") {
    const accessToken = String(body.access_token || "");
    if (!accessToken) return json({ error: "access_token is required" }, 400);
    await env.DB.prepare(
      `INSERT INTO oauth_tokens (provider, access_token, refresh_token, expires_at, scope, updated_at)
       VALUES ('google', ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(provider) DO UPDATE SET
         access_token = excluded.access_token,
         refresh_token = COALESCE(excluded.refresh_token, oauth_tokens.refresh_token),
         expires_at = excluded.expires_at,
         scope = excluded.scope,
         updated_at = datetime('now')`,
    )
      .bind(
        accessToken,
        body.refresh_token ? String(body.refresh_token) : null,
        Date.now() + (Number(body.expires_in) || 3600) * 1000,
        body.scope ? String(body.scope) : null,
      )
      .run();
    return json({ ok: true, stored: "google" });
  }

  return null;
}

async function handleApi(request: Request, env: Env, path: string): Promise<Response> {
  if (path === "/api/health") {
    return json({ ok: true, service: "ai-front-desk", model: env.MODEL_ID, gateway: env.GATEWAY_ID, ...integrationStatus(env) });
  }

  if (path === "/api/config" && request.method === "GET") {
    return json(businessInfo(env));
  }

  if (path === "/api/chat" && request.method === "POST") {
    return handleChat(request, env);
  }

  if (path === "/api/availability" && request.method === "GET") {
    const url = new URL(request.url);
    const result = await computeAvailability(env, {
      date: url.searchParams.get("date") || undefined,
      service: url.searchParams.get("service") || undefined,
      staffId: url.searchParams.get("staff_id") || undefined,
    });
    return json({
      date: result.date,
      timezone: result.timezone,
      service: result.service.name,
      slots: result.slots,
    });
  }

  if (path === "/api/checkout" && request.method === "POST") {
    const body = await readJson(request);
    const result = await reserveAppointment(env, {
      sessionId: String(body.sessionId || `checkout-${crypto.randomUUID()}`),
      customerName: String(body.customerName || body.customer_name || ""),
      phone: String(body.phone || ""),
      serviceName: String(body.service || ""),
      staffId: body.staff_id ? String(body.staff_id) : undefined,
      date: body.date ? String(body.date) : undefined,
      time: body.time ? String(body.time) : undefined,
      startsAt: body.starts_at ? String(body.starts_at) : undefined,
      notes: body.notes ? String(body.notes) : undefined,
      requirePayment: true,
      idempotencyKey: body.idempotencyKey ? String(body.idempotencyKey) : undefined,
    });
    if (!result.ok) return json({ ok: false, error: result.error, suggested_slots: result.slots }, 400);
    return json({
      ok: true,
      confirmation: result.confirmation,
      status: result.status,
      checkoutUrl: result.checkoutUrl,
      booking: result.booking,
    });
  }

  if (!isAdmin(request, env)) {
    return json({ error: "Unauthorized. Send Authorization: Bearer <ADMIN_TOKEN>." }, 401);
  }

  const adminResponse = await adminWrite(request, env, path);
  if (adminResponse) return adminResponse;

  if (path === "/api/bookings" && request.method === "GET") {
    const { results } = await env.DB.prepare(
      `SELECT id, created_at, customer_name, phone, service, staff_id, starts_at, ends_at,
              local_date, local_time, status, payment_status, notes
       FROM bookings ORDER BY starts_at ASC LIMIT 500`,
    ).all();
    return json({ bookings: results || [] });
  }

  if (path === "/api/escalations" && request.method === "GET") {
    const { results } = await env.DB.prepare(
      "SELECT id, created_at, session_id, reason, phone, status FROM escalations ORDER BY created_at DESC LIMIT 200",
    ).all();
    return json({ escalations: results || [] });
  }

  if (path === "/api/turns" && request.method === "GET") {
    const url = new URL(request.url);
    const raw = Number(url.searchParams.get("limit") || 100);
    const limit = Math.max(1, Math.min(500, Number.isFinite(raw) ? raw : 100));
    const { results } = await env.DB.prepare(
      "SELECT id, created_at, session_id, channel, role, content, model, log_id FROM turns ORDER BY created_at DESC LIMIT ?",
    )
      .bind(limit)
      .all();
    return json({ turns: results || [] });
  }

  if (path === "/api/capacity" && request.method === "GET") {
    const capacity = await readCapacity(env);
    return json(capacity);
  }

  if (path === "/api/payments" && request.method === "GET") {
    const { results } = await env.DB.prepare(
      "SELECT * FROM payments ORDER BY created_at DESC LIMIT 200",
    ).all();
    return json({ payments: results || [] });
  }

  if (path === "/api/messages" && request.method === "GET") {
    const { results } = await env.DB.prepare(
      "SELECT * FROM sms_messages ORDER BY created_at DESC LIMIT 200",
    ).all();
    return json({ messages: results || [] });
  }

  if (path === "/api/integrations" && request.method === "GET") {
    return json({ ...integrationStatus(env), calendarTokenStored: await calendarTokenStored(env) });
  }

  return json({ error: "Not found" }, 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const path = new URL(request.url).pathname;

    try {
      if (path.startsWith("/webhooks/")) return await handleWebhook(request, env, path);
      if (path.startsWith("/api/")) return await handleApi(request, env, path);

      if (path.startsWith("/agents/") || path.startsWith("/ws/")) {
        const agentResponse = await routeAgentRequest(request, env);
        if (agentResponse) return agentResponse;
      }

      return await env.ASSETS.fetch(request);
    } catch (error) {
      console.error("ai-front-desk request failed", error);
      return json({ error: error instanceof Error ? error.message : "Internal error" }, 500);
    }
  },

  async queue(batch, env): Promise<void> {
    for (const message of batch.messages) {
      const body = message.body as any;
      try {
        if (body?.type === "sms") {
          await sendSms(env, body);
        } else if (body?.type === "calendar") {
          const booking = await getBooking(env, String(body.bookingId));
          if (booking) await createCalendarEvent(env, booking);
        }
        message.ack();
      } catch (error) {
        console.error("notification delivery failed", error);
        message.retry();
      }
    }
  },

  async scheduled(_controller, env): Promise<void> {
    await env.DB.prepare(
      `UPDATE bookings SET status = 'cancelled', payment_status = 'failed:expired'
       WHERE status = 'held' AND created_at < datetime('now', '-30 minutes')`,
    ).run();
    await env.DB.prepare(
      `UPDATE payments SET status = 'failed:expired', updated_at = datetime('now')
       WHERE status = 'pending' AND booking_id IN (
         SELECT id FROM bookings WHERE status = 'cancelled' AND payment_status = 'failed:expired'
       )`,
    ).run();
  },
} satisfies ExportedHandler<Env>;
