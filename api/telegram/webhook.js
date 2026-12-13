import { analyze } from "../../engine.js";

const ALLOWED_CHAT_ID = process.env.TELEGRAM_CHAT_ID || "9242125988";
const BASE_URL = "https://ia-iq-option-pro-3.vercel.app";
const SYMBOLS = [
  "EUR/USD", "GBP/USD", "USD/JPY", "USD/CHF", "AUD/USD",
  "USD/CAD", "NZD/USD", "EUR/GBP", "EUR/JPY", "GBP/JPY"
];

async function telegram(token, method, body) {
  const response = await fetch("https://api.telegram.org/bot" + token + "/" + method, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12000)
  });
  const result = await response.json();
  if (!response.ok || !result.ok) throw new Error(result.description || "Telegram rechazó la solicitud.");
  return result;
}

async function reply(token, chatId, text) {
  return telegram(token, "sendMessage", { chat_id: chatId, text });
}

function normalizeSymbol(value) {
  return String(value || "").trim().toUpperCase().replace(/-/g, "/");
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false });
  }

  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return res.status(503).json({ ok: false });

  try {
    const update = req.body || {};
    const message = update.message || update.edited_message;
    const chatId = message && message.chat && message.chat.id;
    const input = message && typeof message.text === "string" ? message.text.trim() : "";

    if (!chatId || String(chatId) !== String(ALLOWED_CHAT_ID) || !input.startsWith("/")) {
      return res.status(200).json({ ok: true });
    }

    const parts = input.split(/\s+/);
    const command = parts[0].split("@")[0].toLowerCase();

    if (command === "/start" || command === "/ayuda") {
      await reply(token, chatId, [
        "🤖 IA IQ OPTION PRO 3 está conectado.",
        "",
        "Comandos disponibles:",
        "/senal — analizar EUR/USD en M1.",
        "/senal GBP/USD — analizar otro par Forex.",
        "/activos — ver los 10 pares disponibles.",
        "/ayuda — mostrar esta ayuda.",
        "",
        "Solo ofrece análisis orientativo. No abre operaciones ni garantiza resultados.",
        "Los precios provienen de Yahoo Finance, no son cotizaciones oficiales de IQ Option."
      ].join("\n"));
      return res.status(200).json({ ok: true });
    }

    if (command === "/activos") {
      await reply(token, chatId, [
        "📋 PARES DISPONIBLES · FOREX NORMAL",
        ...SYMBOLS.map((symbol) => "• " + symbol),
        "",
        "Para analizar uno, escribí: /senal EUR/USD",
        "OTC no está disponible en esta fuente gratuita."
      ].join("\n"));
      return res.status(200).json({ ok: true });
    }

    if (command === "/senal") {
      const symbol = normalizeSymbol(parts[1] || "EUR/USD");
      if (!SYMBOLS.includes(symbol)) {
        await reply(token, chatId, "Ese par no está disponible. Escribí /activos para ver la lista.");
        return res.status(200).json({ ok: true });
      }

      const url = new URL("/api/candles", BASE_URL);
      url.search = new URLSearchParams({ symbol, timeframe: "M1" }).toString();
      const response = await fetch(url, {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(15000)
      });
      const payload = await response.json();

      if (!response.ok || !Array.isArray(payload.candles) || payload.candles.length < 22) {
        await reply(token, chatId, [
          "⚠️ No puedo analizar " + symbol + " ahora.",
          payload.error || "No hay suficientes velas recientes.",
          "No voy a inventar una señal. Probá nuevamente cuando haya datos."
        ].join("\n"));
        return res.status(200).json({ ok: true });
      }

      const closes = payload.candles.map((candle) => Number(candle.close));
      if (closes.some((value) => !Number.isFinite(value) || value <= 0)) {
        await reply(token, chatId, "⚠️ Los datos recibidos no son válidos. No se generó ninguna señal.");
        return res.status(200).json({ ok: true });
      }

      const analysis = analyze(closes);
      const signal = analysis.bullish && analysis.alignment >= 90 ? "CALL"
        : analysis.bearish && analysis.alignment >= 90 ? "PUT" : null;
      const candleAt = payload.lastCandleAt || payload.candles.at(-1).timestamp;

      await reply(token, chatId, [
        signal ? "📊 IA IQ OPTION PRO 3 · SEÑAL DEMO" : "ℹ️ IA IQ OPTION PRO 3 · SIN SEÑAL",
        "Activo: " + symbol + " · Temporalidad: M1",
        signal ? "Dirección: " + signal : "No hay una señal suficientemente confirmada.",
        "Precio de cierre: " + analysis.last,
        "EMA 9: " + analysis.ema9.toFixed(5) + " · EMA 21: " + analysis.ema21.toFixed(5),
        "RSI 14: " + analysis.rsi.toFixed(2),
        "Vela cerrada: " + candleAt,
        "Fuente: " + (payload.source || "fuente externa"),
        "Solo práctica. No ejecuta operaciones ni garantiza resultados."
      ].join("\n"));
      return res.status(200).json({ ok: true });
    }

    await reply(token, chatId, "No reconozco ese comando. Escribí /ayuda para ver los comandos disponibles.");
    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error("Telegram webhook error:", error);
    return res.status(200).json({ ok: true });
  }
}
