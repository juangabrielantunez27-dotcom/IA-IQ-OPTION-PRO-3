import { analyze } from "../../engine.js";

export const config = { maxDuration: 60 };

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

async function analyzeSymbol(symbol) {
  const url = new URL("/api/candles", BASE_URL);
  url.search = new URLSearchParams({ symbol, timeframe: "M1" }).toString();
  const response = await fetch(url, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(15000)
  });
  const payload = await response.json();

  if (!response.ok || !Array.isArray(payload.candles) || payload.candles.length < 22) {
    throw new Error(payload.error || "No hay suficientes velas recientes.");
  }

  const closes = payload.candles.map((candle) => Number(candle.close));
  if (closes.some((value) => !Number.isFinite(value) || value <= 0)) {
    throw new Error("Los datos recibidos no son válidos.");
  }

  const analysis = analyze(closes);
  const signal = analysis.bullish && analysis.alignment >= 90 ? "CALL"
    : analysis.bearish && analysis.alignment >= 90 ? "PUT" : null;

  // Puntaje de confluencia técnica; no es una probabilidad estadística de acierto.
  const recent = closes.slice(-6);
  const recentMoves = recent.slice(1).map((value, index) => value - recent[index]);
  const averageMove = recentMoves.reduce((sum, value) => sum + Math.abs(value), 0) / Math.max(recentMoves.length, 1);
  const direction = signal === "CALL" ? 1 : -1;
  const emaGapScore = averageMove > 0 ? Math.min(1, Math.abs(analysis.ema9 - analysis.ema21) / averageMove) * 30 : 0;
  const rsiDistance = signal ? (signal === "CALL" ? analysis.rsi - 50 : 50 - analysis.rsi) : 0;
  const rsiScore = Math.max(0, Math.min(1, rsiDistance / 20)) * 30;
  const priceDistance = signal ? (analysis.last - analysis.ema9) * direction : 0;
  const priceScore = averageMove > 0 ? Math.max(0, Math.min(1, priceDistance / averageMove)) * 20 : 0;
  const alignedMoves = signal ? recentMoves.filter((move) => move * direction > 0).length : 0;
  const momentumScore = alignedMoves / Math.max(recentMoves.length, 1) * 20;
  const technicalStrength = signal ? Math.round(emaGapScore + rsiScore + priceScore + momentumScore) : null;

  const candleAt = payload.lastCandleAt || payload.candles.at(-1).timestamp;
  const candleCloseAt = Date.parse(candleAt) + 60_000;
  const now = Date.now();
  if (!Number.isFinite(candleCloseAt) || now - candleCloseAt > 90_000) {
    throw new Error("Los datos de la última vela están demorados. No se dará una hora de entrada con datos viejos.");
  }
  const entryAt = Math.ceil(now / 60_000) * 60_000;
  return { symbol, signal, analysis, technicalStrength, candleAt, entryAt, source: payload.source || "fuente externa" };
}

function formatAnalysis(result) {
  const { symbol, signal, analysis, technicalStrength, candleAt, entryAt, source } = result;
  const localTime = (value) => new Intl.DateTimeFormat("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).format(new Date(value));
  return [
    "📊 " + symbol + " · " + (signal || "SIN SEÑAL"),
    "Temporalidad: M1",
    signal ? "Dirección: " + signal + (signal === "CALL" ? " · COMPRA" : " · VENTA") : "No hay una señal suficientemente confirmada.",
    signal ? "📈 Fuerza técnica estimada: " + technicalStrength + "/100" : null,
    signal ? "ℹ️ Puntaje de indicadores; no es probabilidad real de acierto." : null,
    signal ? "🕒 HORA DE ENTRADA (Argentina): " + localTime(entryAt) : null,
    signal ? "⌛ VENCIMIENTO: 1 minuto después de entrar." : null,
    "Cierre: " + analysis.last,
    "EMA 9: " + analysis.ema9.toFixed(5) + " · EMA 21: " + analysis.ema21.toFixed(5),
    "RSI 14: " + analysis.rsi.toFixed(2),
    "Vela cerrada: " + candleAt,
    "Fuente: " + source
  ].filter(Boolean).join("\n");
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
        "/senales — analizar los 10 pares Forex en M1.",
        "/senal — analizar EUR/USD en M1.",
        "/senal GBP/USD — analizar un par específico.",
        "/activos — ver los 10 pares disponibles.",
        "/ayuda — mostrar esta ayuda.",
        "",
        "El bot responde solamente cuando vos le pedís un análisis.",
        "No envía alertas automáticas ni ejecuta operaciones.",
        "Los precios provienen de Yahoo Finance/Twelve Data y pueden diferir de IQ Option. OTC no está disponible en esta fuente."
      ].join("\n"));
      return res.status(200).json({ ok: true });
    }

    if (command === "/activos") {
      await reply(token, chatId, [
        "📋 PARES DISPONIBLES · FOREX NORMAL",
        ...SYMBOLS.map((symbol) => "• " + symbol),
        "",
        "Para analizar todos: /senales",
        "Para analizar uno: /senal EUR/USD",
        "OTC no está disponible en esta fuente."
      ].join("\n"));
      return res.status(200).json({ ok: true });
    }

    if (command === "/senales") {
      await reply(token, chatId, "🔎 Analizando los 10 pares Forex en M1. Te envío el resultado cuando termine.");
      const results = await Promise.all(SYMBOLS.map(async (symbol) => {
        try { return await analyzeSymbol(symbol); }
        catch (error) { return { symbol, error: error.message || "No hay datos disponibles." }; }
      }));
      const signals = results.filter((item) => item.signal);
      const unavailable = results.filter((item) => item.error);
      const report = [
        "🤖 IA IQ OPTION PRO 3 · RESULTADO DE /senales",
        signals.length
          ? signals.map(formatAnalysis).join("\n\n")
          : "No hay señales CALL/PUT suficientemente confirmadas en este momento."
      ];
      if (unavailable.length) {
        report.push("⚠️ Sin datos recientes: " + unavailable.map((item) => item.symbol).join(", "));
      }
      report.push(
        "Fuente: cotizaciones públicas no oficiales; pueden diferir de IQ Option.",
        "Señales orientativas: no garantizan aciertos y no ejecutan operaciones."
      );
      await reply(token, chatId, report.join("\n\n"));
      return res.status(200).json({ ok: true });
    }

    if (command === "/senal") {
      const symbol = normalizeSymbol(parts[1] || "EUR/USD");
      if (!SYMBOLS.includes(symbol)) {
        await reply(token, chatId, "Ese par no está disponible. Escribí /activos para ver la lista.");
        return res.status(200).json({ ok: true });
      }

      try {
        const result = await analyzeSymbol(symbol);
        await reply(token, chatId, [
          "📊 IA IQ OPTION PRO 3 · SEÑAL A PEDIDO",
          formatAnalysis(result),
          "Solo práctica. No ejecuta operaciones ni garantiza resultados."
        ].join("\n\n"));
      } catch (error) {
        await reply(token, chatId, [
          "⚠️ No puedo analizar " + symbol + " ahora.",
          error.message || "No hay suficientes velas recientes.",
          "No voy a inventar una señal. Probá nuevamente cuando haya datos."
        ].join("\n"));
      }
      return res.status(200).json({ ok: true });
    }

    await reply(token, chatId, "No reconozco ese comando. Escribí /ayuda para ver los comandos disponibles.");
    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error("Telegram webhook error:", error);
    return res.status(200).json({ ok: true });
  }
}
