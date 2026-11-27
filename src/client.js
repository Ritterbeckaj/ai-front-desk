import { VoiceClient } from "agents/voice/client";

const $ = (id) => document.getElementById(id);

const transcriptEl = $("transcript");
const interimEl = $("interim");
const statusEl = $("status");
const metricsEl = $("metrics");
const errorEl = $("error");
const startBtn = $("startCall");
const muteBtn = $("muteBtn");
const chatForm = $("chatForm");
const chatInput = $("chatInput");
const businessNameEl = $("businessName");

let client = null;
let inCall = false;
const chatMessages = [];

function addMessage(role, text) {
  if (!text) return;
  const row = document.createElement("div");
  row.className = `msg ${role === "assistant" || role === "agent" ? "agent" : "caller"}`;
  const who = document.createElement("span");
  who.className = "who";
  who.textContent = role === "assistant" || role === "agent" ? "FRONT DESK" : "YOU";
  const body = document.createElement("span");
  body.textContent = text;
  row.append(who, body);
  transcriptEl.append(row);
  transcriptEl.scrollTop = transcriptEl.scrollHeight;
}

function renderTranscript(messages) {
  transcriptEl.innerHTML = "";
  for (const message of messages || []) addMessage(message.role, message.text);
}

function ensureClient() {
  if (client) return client;

  client = new VoiceClient({ agent: "FrontDeskAgent" });

  client.addEventListener("statuschange", (status) => {
    statusEl.textContent = String(status);
    statusEl.dataset.state = String(status);
    startBtn.textContent = status === "idle" ? "Start voice call" : "End call";
  });

  client.addEventListener("transcriptchange", (messages) => renderTranscript(messages));
  client.addEventListener("interimtranscript", (text) => {
    interimEl.textContent = text || "";
  });

  client.addEventListener("metricschange", (metrics) => {
    if (!metrics) return;
    metricsEl.textContent = `first audio ${metrics.first_audio_ms ?? "?"} ms · LLM ${metrics.llm_ms ?? "?"} ms · TTS ${metrics.tts_ms ?? "?"} ms`;
  });

  client.addEventListener("error", (err) => {
    errorEl.textContent = err ? String(err) : "";
  });

  client.connect();
  return client;
}

startBtn.addEventListener("click", async () => {
  const c = ensureClient();
  if (!inCall) {
    await c.startCall();
    inCall = true;
    startBtn.textContent = "End call";
  } else {
    c.endCall();
    inCall = false;
    startBtn.textContent = "Start voice call";
    interimEl.textContent = "";
  }
});

muteBtn.addEventListener("click", () => {
  const c = ensureClient();
  if (typeof c.toggleMute === "function") {
    c.toggleMute();
    muteBtn.textContent = c.isMuted ? "Unmute" : "Mute";
  }
});

chatForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const text = chatInput.value.trim();
  if (!text) return;

  chatInput.value = "";
  addMessage("user", text);
  chatMessages.push({ role: "user", content: text });
  statusEl.textContent = "thinking";

  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ messages: chatMessages }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);

    chatMessages.push({ role: "assistant", content: data.text });
    addMessage("assistant", data.text);
    statusEl.textContent = "idle";
  } catch (err) {
    errorEl.textContent = String(err);
    statusEl.textContent = "idle";
  }
});

fetch("/api/config")
  .then((response) => response.json())
  .then((config) => {
    businessNameEl.textContent = config.name || "AI Front Desk";
    document.title = `${config.name || "AI Front Desk"} · AI Front Desk`;
    const serviceHint = document.getElementById("serviceHint");
    if (serviceHint) serviceHint.textContent = `Services: ${config.services}`;
  })
  .catch(() => {});
