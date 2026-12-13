import { analyze } from "../engine.js";
import { readFile, writeFile } from "node:fs/promises";

const BASE_URL = "https://ia-iq-option-pro-3.vercel.app";
const SYMBOLS = [
  "EUR/USD", "GBP/USD", "USD/JPY", "USD/CHF", "AUD/USD",
  "USD/CAD", "NZD/USD", "EUR/GBP", "EUR/JPY", "GBP/JPY"
];
const statePath = ".github/signal-state.json";
const token = process.env.TELEGRAM_BOT_TOKEN;
const chatId = process.env.TELEGRAM_CHAT_ID || "9242125988";

if (!token) throw new Error("Falta el secreto TELEGRAM_BOT_TOKEN en GitHub Actions.");

async function sendTelegram(text) {
  const response = await fetch("https://api.telegram.org/bot" + token + "/sendMessage", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text }),
    signal: AbortSignal.timeout(15000)
  });
  const result = await response.json();
  if (!response.ok || !result.ok) throw new Error(result.description || "Telegram rechazó el mensaje.");
}

let state = {};
try { state = JSON.parse(await readFile(statePath, "utf8")); } catch {}
if (!state.lastCandleBySymbol || typeof state.lastCandleBySymbol !== "object") {
  state.lastCandleBySymbol = {};
}
const signals = [];
const unavailable = [];

for (const [index, symbol] of SYMBOLS.entries()) {
  try {
    const url = new URL("/api/candles", BASE_URL);
    url.search = new URLSearchParams({ symbol, timeframe: "M1" }).toString();
    const response = await fetch(url, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(20000)
    });
    const payload = await response.json();

    if (!response.ok || !Array.isArray(payload.candles) || payload.candles.length < 22) {
      unavailable.push(symbol + ": " + (payload.error || "HTTP " + response.status));
      continue;
    }

    const closes = payload.candles.map((candle) => Number(candle.close));
    if (closes.some((value) => !Number.isFinite(value) || value <= 0)) {
      unavailable.push(symbol + ": datos inválidos");
      continue;
    }

    const candleAt = payload.lastCandleAt || payload.candles.at(-1).timestamp;
    if (state.lastCandleBySymbol[symbol] === candleAt) continue;

    const analysis = analyze(closes);
    const direction = analysis.bullish && analysis.alignment >= 90 ? "CALL"
      : analysis.bearish && analysis.alignment >= 90 ? "PUT" : null;

    if (direction) {
      signals.push([
        "📊 " + symbol + " · " + direction,
        "Temporalidad: M1",
        "Cierre: " + analysis.last,
        "EMA 9: " + analysis.ema9.toFixed(5) + " · EMA 21: " + analysis.ema21.toFixed(5),
        "RSI 14: " + analysis.rsi.toFixed(2),
        "Vela cerrada: " + candleAt
      ].join("\n"));
    }

    state.lastCandleBySymbol[symbol] = candleAt;
  } catch (error) {
    unavailable.push(symbol + ": " + (error.message || "error de consulta"));
  }
  if (index < SYMBOLS.length - 1) await new Promise(resolve => setTimeout(resolve, 8500));
}

if (signals.length) {
  await sendTelegram([
    "🤖 IA IQ OPTION PRO 3 · ALERTAS DEMO",
    ...signals,
    "",
    "Fuente: Yahoo Finance pública y no oficial; puede diferir de IQ Option.",
    "Señales orientativas: no son garantía de acierto y no ejecutan operaciones."
  ].join("\n\n"));
}

const now = Date.now();
const lastNotice = Date.parse(state.lastUnavailableAt || "");
if (unavailable.length && (!Number.isFinite(lastNotice) || now - lastNotice >= 30 * 60 * 1000)) {
  await sendTelegram([
    "⚠️ Algunos pares no tienen datos recientes:",
    ...unavailable.slice(0, 5),
    "",
    "No se generaron señales para esos pares. Se volverán a revisar automáticamente."
  ].join("\n"));
  state.lastUnavailableAt = new Date(now).toISOString();
} else if (!unavailable.length) {
  delete state.lastUnavailableAt;
}

state.updatedAt = new Date().toISOString();
await writeFile(statePath, JSON.stringify(state, null, 2) + "\n");
console.log("Revisión terminada: " + SYMBOLS.length + " pares; " + signals.length + " señales nuevas; " + unavailable.length + " sin datos.");
