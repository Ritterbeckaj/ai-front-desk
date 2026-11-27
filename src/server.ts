import { routeAgentRequest } from "agents";
import { generateText } from "ai";
import { createAI } from "agents/models/ai-sdk";
import { FrontDeskAgent } from "./agent";
import { businessInfo, buildSystemPrompt } from "./config";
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

async function handleApi(request: Request, env: Env, path: string): Promise<Response> {
  if (path === "/api/health") {
    return json({ ok: true, service: "ai-front-desk", model: env.MODEL_ID, gateway: env.GATEWAY_ID });
  }

  if (path === "/api/config" && request.method === "GET") {
    return json(businessInfo(env));
  }

  if (path === "/api/chat" && request.method === "POST") {
    const body = (await request.json().catch(() => ({}))) as {
      messages?: Array<{ role: string; content: string }>;
      sessionId?: string;
    };
    const messages = Array.isArray(body.messages) ? body.messages : [];
    if (!messages.length) return json({ error: "messages array is required" }, 400);

    const sessionId = body.sessionId || `chat-${crypto.randomUUID()}`;
    const ai = createAI({
      binding: env.AI,
      id: env.GATEWAY_ID || "front-desk",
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
        content: m.content,
      })),
      tools: buildFrontDeskTools(env, sessionId),
      maxOutputTokens: 400,
      providerOptions: { cloudflare: { eventId: sessionId, collectLog: true } },
    });

    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    if (lastUser) await logTurn(env, sessionId, "chat", "caller", lastUser.content, env.MODEL_ID);
    if (result.text) await logTurn(env, sessionId, "chat", "agent", result.text, env.MODEL_ID);

    return json({
      text: result.text,
      sessionId,
      gatewayLogId: (result.providerMetadata as any)?.cloudflare?.logId ?? null,
    });
  }

  if (!isAdmin(request, env)) {
    return json({ error: "Unauthorized. Send Authorization: Bearer <ADMIN_TOKEN>." }, 401);
  }

  if (path === "/api/bookings" && request.method === "GET") {
    const { results } = await env.DB.prepare(
      "SELECT id, created_at, customer_name, phone, service, starts_at, notes, status FROM bookings ORDER BY starts_at ASC LIMIT 500",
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

  return json({ error: "Not found" }, 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const path = new URL(request.url).pathname;

    if (path.startsWith("/api/")) return handleApi(request, env, path);

    if (path.startsWith("/agents/") || path.startsWith("/ws/")) {
      const agentResponse = await routeAgentRequest(request, env);
      if (agentResponse) return agentResponse;
    }

    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
