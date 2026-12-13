import { analyze } from "../engine.js";
import { readFile, writeFile } from "node:fs/promises";

const api = "https://ia-iq-option-pro-3.vercel.app/api/candles?symbol=EUR%2FUSD&timeframe=M1";
const statePath = ".github/signal-state.json";
const token = process.env.TELEGRAM_BOT_TOKEN;
const chatId = process.env.TELEGRAM_CHAT_ID || "9242125988";

if (!token) throw new Error("Falta el secreto TELEGRAM_BOT_TOKEN en GitHub Actions.");

const response = await fetch(api, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(20000) });
const payload = await response.json();
if (!response.ok || !Array.isArray(payload.candles) || payload.candles.length < 22) {
  let state = {};
  try { state = JSON.parse(await readFile(statePath, "utf8")); } catch {}
  const now = Date.now();
  const lastNotice = Date.parse(state.lastUnavailableAt || "");
  if (!Number.isFinite(lastNotice) || now - lastNotice >= 30 * 60 * 1000) {
    const reason = payload.error || `La fuente respondió HTTP ${response.status}`;
    const text = [
      "⚠️ IA IQ OPTION PRO 3 · DATOS NO DISPONIBLES",
      "Activo: EUR/USD · Temporalidad: M1",
      reason,
      "No se generó ninguna señal. El bot sigue en modo demo y volverá a revisar automáticamente."
    ].join("\\n");
    const tg = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text }),
      signal: AbortSignal.timeout(15000)
    });
    const result = await tg.json();
    if (!tg.ok || !result.ok) throw new Error(result.description || "Telegram rechazó el aviso de datos no disponibles.");
    state.lastUnavailableAt = new Date(now).toISOString();
    await writeFile(statePath, JSON.stringify(state, null, 2) + "\\n");
    console.log("Se envió aviso de datos no disponibles.");
  } else {
    console.log("Datos no disponibles; el aviso ya se envió en los últimos 30 minutos.");
  }
  process.exit(0);
}

const closes = payload.candles.map(c => Number(c.close));
if (closes.some(v => !Number.isFinite(v) || v <= 0)) throw new Error("La fuente devolvió cierres inválidos.");
const analysis = analyze(closes);
const candleAt = payload.lastCandleAt || payload.candles.at(-1).timestamp;
const signal = analysis.bullish && analysis.alignment >= 90 ? "CALL"
  : analysis.bearish && analysis.alignment >= 90 ? "PUT" : null;

let state = {};
try { state = JSON.parse(await readFile(statePath, "utf8")); } catch {}
if (state.lastCandleAt === candleAt) {
  console.log("Esta vela ya fue revisada. No se repite el aviso.");
  process.exit(0);
}

if (signal) {
  const text = [
    `📊 IA IQ OPTION PRO 3 · SEÑAL DEMO`,
    `Activo: EUR/USD · Temporalidad: M1`,
    `Dirección: ${signal}`,
    `Precio de cierre: ${analysis.last}`,
    `EMA 9: ${analysis.ema9.toFixed(5)} · EMA 21: ${analysis.ema21.toFixed(5)}`,
    `RSI 14: ${analysis.rsi.toFixed(2)}`,
    `Vela cerrada: ${candleAt}`,
    `Fuente: ${payload.source || "fuente externa"}`,
    "Solo práctica: no ejecuta operaciones y no garantiza resultados."
  ].join("\n");
  const tg = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text }),
    signal: AbortSignal.timeout(15000)
  });
  const result = await tg.json();
  if (!tg.ok || !result.ok) throw new Error(result.description || "Telegram rechazó el mensaje.");
  console.log(`Se envió una señal ${signal} para la vela ${candleAt}.`);
} else {
  const text = [
    `ℹ️ IA IQ OPTION PRO 3 · SIN SEÑAL`,
    `Activo: EUR/USD · Temporalidad: M1`,
    `No hay una señal CALL o PUT suficientemente confirmada en esta vela.`,
    `Precio de cierre: ${analysis.last}`,
    `EMA 9: ${analysis.ema9.toFixed(5)} · EMA 21: ${analysis.ema21.toFixed(5)}`,
    `RSI 14: ${analysis.rsi.toFixed(2)}`,
    `Vela revisada: ${candleAt}`,
    `Fuente: ${payload.source || "fuente externa"}`,
    "El sistema está funcionando en modo demo. No ejecuta operaciones."
  ].join("\\n");
  const tg = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text }),
    signal: AbortSignal.timeout(15000)
  });
  const result = await tg.json();
  if (!tg.ok || !result.ok) throw new Error(result.description || "Telegram rechazó el aviso de ausencia de señal.");
  console.log(`Se envió aviso de ausencia de señal para la vela ${candleAt}.`);
}

state.lastCandleAt = candleAt;
state.updatedAt = new Date().toISOString();
state.lastSignal = signal;
await writeFile(statePath, JSON.stringify(state, null, 2) + "\n");
