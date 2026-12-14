import { evaluateSignal } from "../../engine.js";

export const config = { maxDuration: 60 };

const ALLOWED_CHAT_ID = process.env.TELEGRAM_CHAT_ID || "9242125988";
const BASE_URL = "https://ia-iq-option-pro-3.vercel.app";
const DEFAULT_SCAN = [
  "EUR/USD", "GBP/USD", "USD/JPY", "Gold", "Silver",
  "Bitcoin", "Ethereum", "Tesla", "Crude Oil WTI", "USD/ZAR (OTC)"
];
const MARKET_ALIASES = {
  binary: "binary-options",
  binarias: "binary-options",
  "binary-options": "binary-options",
  turbo: "turbo-options",
  "turbo-options": "turbo-options",
  blitz: "blitz-options",
  "blitz-options": "blitz-options"
};
const MARKET_LABELS = {
  "binary-options": "BINARIAS",
  "turbo-options": "TURBO",
  "blitz-options": "BLITZ"
};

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

function parseMarketArgs(tokens, defaultMarket = "turbo-options") {
  const values = [...tokens];
  const last = String(values.at(-1) || "").toLowerCase();
  const market = MARKET_ALIASES[last] || defaultMarket;
  if (MARKET_ALIASES[last]) values.pop();
  return { symbol: values.join(" ").trim(), market };
}

function normalizeAssetName(value) {
  return String(value || "").trim()
    .replace(/(?:-OTC|\sOTC)$/i, " (OTC)")
    .replace(/\s+/g, " ");
}

async function getAssets(market) {
  const url = new URL("/api/assets", BASE_URL);
  url.search = new URLSearchParams({ market }).toString();
  const response = await fetch(url, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(25000)
  });
  const payload = await response.json();
  if (!response.ok || !Array.isArray(payload.assets)) {
    throw new Error(payload.error || "No se pudo consultar la lista de IQ Option.");
  }
  return payload.assets;
}

async function analyzeSymbol(symbol, market) {
  const url = new URL("/api/candles", BASE_URL);
  url.search = new URLSearchParams({ symbol, timeframe: "M1", market }).toString();
  const response = await fetch(url, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(25000)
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
  const candleAt = payload.lastCandleAt || payload.candles.at(-1).to;
  const candleCloseAt = Date.parse(candleAt);
  const now = Date.now();
  if (!Number.isFinite(candleCloseAt) || now - candleCloseAt > 90_000 || candleCloseAt > now) {
    throw new Error("Las velas de IQ Option están demoradas o todavía no cerraron.");
  }

  const entryAt = Math.ceil(now / 60_000) * 60_000;
  const expirations = (payload.expirations || [])
    .map((value) => Number(value) * 1000)
    .filter((value) => Number.isFinite(value) && value > entryAt)
    .sort((a, b) => a - b);
  const sizes = (payload.expirationSizesSeconds || [])
    .map(Number)
    .filter((value) => Number.isInteger(value) && value > 0);
  const oneMinuteAt = entryAt + 60_000;
  const listedOneMinuteAt = expirations.find((value) => Math.abs(value - oneMinuteAt) <= 5_000);
  let expirationAt = null;

  if (sizes.includes(60)) {
    expirationAt = oneMinuteAt;
  } else if (listedOneMinuteAt) {
    expirationAt = listedOneMinuteAt;
  }

  if (!expirationAt) {
    throw new Error("IQ Option no ofrece un vencimiento de 1 minuto para este activo y mercado. No se eligió uno más largo.");
  }

  return {
    symbol: payload.symbol || symbol,
    market: payload.market || market,
    signal: analysis.signal,
    analysis,
    technicalStrength: analysis.technicalStrength,
    confirmations: analysis.confirmations,
    candleAt,
    entryAt,
    expirationAt,
    source: payload.source || "IQ Option"
  };
}

function localTime(value) {
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: "America/Argentina/Buenos_Aires",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).format(new Date(value));
}

function formatAnalysis(result) {
  const { symbol, market, signal, analysis, technicalStrength, confirmations, candleAt, entryAt, expirationAt, source } = result;
  const durationSeconds = Math.max(1, Math.round((expirationAt - entryAt) / 1000));
  const durationLabel = durationSeconds % 60 === 0
    ? (durationSeconds / 60) + " min"
    : durationSeconds + " seg";
  return [
    "📊 " + symbol + " · " + (signal || "SIN SEÑAL"),
    "Mercado: " + (MARKET_LABELS[market] || market.toUpperCase()),
    "Temporalidad del análisis: M1",
    signal ? "Dirección: " + signal + (signal === "CALL" ? " · COMPRA" : " · VENTA") : "No hay una señal suficientemente confirmada.",
    "📈 Puntaje técnico: " + technicalStrength + "/100",
    signal ? "ℹ️ Es una puntuación de indicadores, no una probabilidad de ganar." : "🔎 Filtros: " + confirmations.join("; "),
    signal ? "✅ Confirmaciones: " + confirmations.join("; ") : null,
    signal ? "🕒 ENTRADA (Argentina): " + localTime(entryAt) : null,
    signal ? "⌛ VENCIMIENTO (Argentina): " + localTime(expirationAt) + " · " + durationLabel : null,
    "Cierre: " + analysis.last,
    "EMA 9: " + analysis.ema9.toFixed(5) + " · EMA 21: " + analysis.ema21.toFixed(5),
    "RSI 14: " + analysis.rsi.toFixed(2),
    "Última vela cerrada: " + candleAt,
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
        "🤖 IA IQ OPTION PRO 3",
        "",
        "Comandos:",
        "/senal EUR/USD — señal con vencimiento de 1 minuto cuando IQ Option lo permita.",
        "/senal Gold — analizar oro.",
        "/senal Bitcoin — analizar Bitcoin.",
        "/senal EUR/USD-OTC — analizar un activo OTC.",
        "/senal EUR/USD binary — opciones binarias clásicas.",
        "/senal EUR/USD blitz — mercado Blitz.",
        "/activos — lista de activos Turbo disponibles.",
        "/activos binary — activos de binarias clásicas.",
        "/activos blitz — activos Blitz.",
        "/senales — revisar una selección de activos.",
        "",
        "El bot solo analiza cuando lo pedís. No abre, cierra ni modifica operaciones.",
        "La temporalidad del análisis es M1. Se usa vencimiento de 1 minuto solo si IQ Option lo ofrece para ese activo y mercado."
      ].join("\n"));
      return res.status(200).json({ ok: true });
    }

    if (command === "/activos") {
      const { market } = parseMarketArgs(parts.slice(1), "turbo-options");
      try {
        const assets = await getAssets(market);
        const names = assets.filter((asset) => asset.is_open !== false).map((asset) => "• " + asset.name);
        const chunks = [];
        let current = "📋 ACTIVOS IQ OPTION · " + MARKET_LABELS[market] + " (" + names.length + ")\n";
        for (const name of names) {
          if ((current + "\n" + name).length > 3800) {
            chunks.push(current);
            current = "📋 CONTINUACIÓN\n";
          }
          current += "\n" + name;
        }
        chunks.push(current);
        for (const chunk of chunks) await reply(token, chatId, chunk);
      } catch (error) {
        await reply(token, chatId, "⚠️ No pude obtener los activos de IQ Option. " + (error.message || ""));
      }
      return res.status(200).json({ ok: true });
    }

    if (command === "/senales") {
      const { market } = parseMarketArgs(parts.slice(1), "turbo-options");
      await reply(token, chatId, "🔎 Consultando activos de IQ Option en " + MARKET_LABELS[market] + ", con velas M1. No se ejecutan operaciones.");
      const results = [];
      for (const symbol of DEFAULT_SCAN) {
        try { results.push(await analyzeSymbol(symbol, market)); }
        catch (error) { results.push({ symbol, error: error.message || "No hay datos disponibles." }); }
      }
      const signals = results.filter((item) => item.signal);
      const unavailable = results.filter((item) => item.error);
      const report = [
        "🤖 IA IQ OPTION PRO 3 · RESULTADO",
        signals.length
          ? signals.map(formatAnalysis).join("\n\n")
          : "No hay señales CALL/PUT suficientemente confirmadas en este momento."
      ];
      if (unavailable.length) {
        report.push("⚠️ Sin datos: " + unavailable.map((item) => item.symbol).join(", "));
      }
      report.push("Puntaje técnico no equivale a probabilidad de ganar. No se ejecutaron operaciones.");
      await reply(token, chatId, report.join("\n\n").slice(0, 3900));
      return res.status(200).json({ ok: true });
    }

    if (command === "/senal") {
      const { symbol, market } = parseMarketArgs(parts.slice(1), "turbo-options");
      const assetName = normalizeAssetName(symbol || "EUR/USD");
      try {
        const result = await analyzeSymbol(assetName, market);
        await reply(token, chatId, [
          "📊 IA IQ OPTION PRO 3 · SEÑAL A PEDIDO",
          formatAnalysis(result),
          "Solo análisis. No ejecuta operaciones ni garantiza resultados."
        ].join("\n\n"));
      } catch (error) {
        await reply(token, chatId, [
          "⚠️ No puedo analizar " + (assetName || "ese activo") + " ahora.",
          error.message || "No hay suficientes velas recientes.",
          "No voy a inventar una señal. Probá nuevamente cuando IQ Option tenga datos."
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
