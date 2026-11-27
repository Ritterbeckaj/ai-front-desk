import { Agent, type Connection } from "agents";
import {
  withVoice,
  WorkersAIFluxSTT,
  WorkersAITTS,
  type VoiceTurnContext,
} from "agents/voice";
import { createAI } from "agents/models/ai-sdk";
import { streamText, stepCountIs } from "ai";
import { buildSystemPrompt, greeting } from "./config";
import { buildFrontDeskTools, logTurn } from "./tools";
import type { Env } from "./types";

const VoiceAgent = withVoice(Agent);

/**
 * One Durable Object per browser call / phone call.
 * The withVoice mixin owns: 16 kHz PCM in, continuous Flux STT, turn detection,
 * sentence-chunked Aura TTS out, barge-in, and SQLite conversation history.
 * onTurn() is where the business logic lives.
 */
export class FrontDeskAgent extends VoiceAgent<Env> {
  transcriber = new WorkersAIFluxSTT(this.env.AI);
  tts = new WorkersAITTS(this.env.AI);

  async onCallStart(connection: Connection) {
    await this.speak(connection, greeting(this.env));
    const sessionId = connection.id || crypto.randomUUID();
    await logTurn(this.env, sessionId, "voice", "agent", greeting(this.env), "tts");
  }

  afterTranscribe(transcript: string) {
    // Drop noise / accidental mic taps.
    return transcript.trim().length < 3 ? null : transcript.trim();
  }

  async onTurn(transcript: string, context: VoiceTurnContext) {
    const sessionId: string = context.connection.id || crypto.randomUUID();

    // Gateway sees every model call: logs, token counts, cost, latency, cache,
    // and metadata we can slice by channel/customer.
    const ai = createAI({
      binding: this.env.AI,
      id: this.env.GATEWAY_ID || "front-desk",
      metadata: { app: "ai-front-desk", channel: "voice" },
    });

    const model = ai(this.env.MODEL_ID as any, {
      chatTemplateKwargs: { enable_thinking: false },
      fallback: ["@cf/deepseek-ai/deepseek-v4.1-flash-1017"],
    });

    const result = streamText({
      model,
      system: buildSystemPrompt(this.env),
      messages: [
        ...context.messages.map((m) => ({
          role: m.role as "user" | "assistant",
          content: m.content,
        })),
        { role: "user" as const, content: transcript },
      ],
      tools: buildFrontDeskTools(this.env, sessionId),
      stopWhen: stepCountIs(4),
      abortSignal: context.signal,
      providerOptions: {
        cloudflare: { eventId: sessionId, collectLog: true },
      },
    });

    await logTurn(
      this.env,
      sessionId,
      "voice",
      "caller",
      transcript,
      this.env.MODEL_ID,
    );

    return result.textStream;
  }
}
