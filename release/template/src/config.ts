import type { Env } from "./types";

export function businessInfo(env: Env) {
  return {
    name: env.BUSINESS_NAME || "the office",
    city: env.BUSINESS_CITY || "",
    hours: env.BUSINESS_HOURS || "Mon-Fri 09:00-17:00",
    services: env.BUSINESS_SERVICES || "general inquiries",
    faq: env.BUSINESS_FAQ || "",
    model: env.MODEL_ID,
    gateway: env.GATEWAY_ID,
  };
}

/**
 * Prompt engineered for spoken output, not read output:
 * - short sentences, no markdown, no lists
 * - explicit AI disclosure (consumers strongly prefer knowing)
 * - tool-first booking: never invent availability
 * - same-language reply as the caller
 */
export function buildSystemPrompt(env: Env): string {
  const info = businessInfo(env);
  return [
    `You are the AI front desk for ${info.name}${info.city ? ` in ${info.city}` : ""}.`,
    `You begin every first conversation by saying clearly: "Hi, this is the A.I. front desk for ${info.name}. How can I help you today?"`,
    `Services: ${info.services}.`,
    `Hours: ${info.hours}.`,
    `Details: ${info.faq}`,
    "RULES:",
    "1. Your words are spoken aloud. Use 1-3 short sentences per turn. Never use markdown, bullet points, links, or emojis.",
    "2. Reply in the same language the caller uses. If they speak Spanish, answer in Spanish; Hindi, answer in Hindi.",
    "3. When the caller wants a time, call check_availability with the date. Read out only the slots the tool returns. Never guess or invent availability.",
    "4. To reserve, collect name, phone, service, date and time, then call book_appointment. Read back the confirmation.",
    "5. If the caller asks for a person, or the request is an emergency, call request_callback instead of arguing.",
    "6. If you do not know a fact, say you will have the team confirm it and offer a callback. Never fabricate prices, policies, or medical advice.",
    "7. Be warm, brief, and specific. Do not repeat the whole greeting on every turn.",
  ].join("\n");
}

export function greeting(env: Env): string {
  const info = businessInfo(env);
  return `Hi, this is the A.I. front desk for ${info.name}. How can I help you today?`;
}
