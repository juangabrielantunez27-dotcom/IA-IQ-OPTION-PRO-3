import { evaluateSignal } from "../../engine.js";

export const config = { maxDuration: 60 };

const ALLOWED_CHAT_ID = process.env.TELEGRAM_CHAT_ID || "9242125988";
const BASE_URL = "https://ia-iq-option-pro-3.vercel.app";
const SYMBOLS = [
  "EUR/USD", "GBP/USD", "USD/JPY", "USD/CHF", "AUD/USD",
  "USD/CAD", "NZD/USD", "EUR/GBP", "EUR/JPY", "GBP/JPY"
];
const OTC_SYMBOLS = [
  "EUR/USD", "EUR/GBP", "USD/CHF", "EUR/JPY", "NZD/USD",
  "GBP/USD", "GBP/JPY", "USD/JPY", "AUD/CAD", "USD/XOF",
  "USD/ZAR", "USD/SGD", "USD/HKD", "USD/INR"
];
const ALL_SYMBOLS = [...SYMBOLS, ...OTC_SYMBOLS.map((symbol) => symbol + "-OTC")];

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
  const raw = String(value || "").trim().toUpperCase();
  const isOTC = /(?:-OTC|\\sOTC)$/i.test(raw);
  const compact = raw.replace(/(?:-OTC|\\sOTC)$/i, "").replace(/[^A-Z]/g, "");
  const pair = [...new Set([...SYMBOLS, ...OTC_SYMBOLS])]
    .find((symbol) => symbol.replace("/", "") === compact);
  return pair ? pair + (isOTC ? "-OTC" : "") : null;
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

  const analysis = evaluateSignal(closes);
  const signal = analysis.signal;
  const technicalStrength = analysis.technicalStrength;
  const candleAt = payload.lastCandleAt || payload.candles.at(-1).timestamp;
  const candleCloseAt = Date.parse(candleAt) + 60_000;
  const now = Date.now();
  if (!Number.isFinite(candleCloseAt) || now - candleCloseAt > 90_000) {
    throw new Error("Los datos de la última vela están demorados. No se dará una hora de entrada con datos viejos.");
  }
  const entryAt = Math.ceil(now / 60_000) * 60_000;
  return { symbol, signal, analysis, technicalStrength, confirmations: analysis.confirmations, candleAt, entryAt, source: payload.source || "IQ Option" };
}

function formatAnalysis(result) {
  const { symbol, signal, analysis, technicalStrength, confirmations, candleAt, entryAt, source } = result;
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
    "📈 Puntaje técnico: " + technicalStrength + "/100",
    signal ? "ℹ️ Es una puntuación de indicadores, no una probabilidad de ganar." : "🔎 Filtros: " + confirmations.join("; "),
    signal ? "✅ Confirmaciones: " + confirmations.join("; ") : null,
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

    const parts = input.split(/\\s+/);
    const command = parts[0].split("@")[0].toLowerCase();

    if (command === "/start" || command === "/ayuda") {
      await reply(token, chatId, [
        "🤖 IA IQ OPTION PRO 3 está conectado.",
        "",
        "Comandos disponibles:",
        "/senales — analizar los 10 pares Forex normales en M1.",
        "/senal EUR/USD — analizar un par Forex.",
        "/senal EUR/USD-OTC — analizar un par OTC.",
        "/activos — ver los pares Forex y OTC registrados.",
        "/ayuda — mostrar esta ayuda.",
        "",
        "El bot responde solamente cuando vos le pedís un análisis.",
        "No envía alertas automáticas ni ejecuta operaciones.",
        "Los análisis solo se habilitarán cuando se verifique una conexión directa de lectura con IQ Option. No se usan fuentes externas ni se inventan señales."
      ].join("\n"));
      return res.status(200).json({ ok: true });
    }

    if (command === "/activos") {
      await reply(token, chatId, [
        "📋 PARES FOREX REGULARES",
        ...SYMBOLS.map((symbol) => "• " + symbol),
        "",
        "📋 PARES OTC REGISTRADOS EN LA BIBLIOTECA",
        ...OTC_SYMBOLS.map((symbol) => "• " + symbol + "-OTC"),
        "",
        "Para analizar todos los Forex: /senales",
        "Para analizar uno: /senal EUR/USD o /senal EUR/USD-OTC",
        "La lista es de nombres registrados; la disponibilidad real se debe verificar en IQ Option."
      ].join("\n"));
      return res.status(200).json({ ok: true });
    }

    if (command === "/senales") {
      await reply(token, chatId, "🔎 Consultando los 10 pares Forex normales en M1. Te envío el resultado cuando termine.");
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
        "Fuente requerida: conexión directa y verificable de IQ Option. Actualmente no está disponible; no se usan fuentes externas.",
        "Señales orientativas: no garantizan aciertos y no ejecutan operaciones."
      );
      await reply(token, chatId, report.join("\n\n"));
      return res.status(200).json({ ok: true });
    }

    if (command === "/senal") {
      const symbol = normalizeSymbol(parts[1] || "EUR/USD");
      if (!symbol || !(SYMBOLS.includes(symbol) || OTC_SYMBOLS.includes(symbol.replace(/-OTC$/, "")) && symbol.endsWith("-OTC"))) {
        await reply(token, chatId, "Ese par no está en la lista. Escribí /activos para verla. Ejemplo: /senal EUR/USD-OTC.");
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
