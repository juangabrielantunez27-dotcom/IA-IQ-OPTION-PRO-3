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

// Telegram muestra un emoji aislado en tamaño grande: funciona como flecha visual
// tipo sticker sin depender de file_id ni de un paquete de stickers externo.
async function sendSignalReply(token, chatId, result) {
  const arrow = result.signal === "CALL" ? "⬆️" : result.signal === "PUT" ? "⬇️" : "⏸️";
  await reply(token, chatId, arrow);
  await reply(token, chatId, [
    "📊 IA IQ OPTION PRO 3 · SEÑAL A PEDIDO",
    formatAnalysis(result),
    "🔒 Solo análisis: no ejecuta operaciones. El puntaje técnico no es probabilidad ni garantía."
  ].join("\n\n"));
}

function parseMarketArgs(tokens, defaultMarket = "turbo-options") {
  const values = [...tokens];
  let minutes = 1;
  const lastValue = String(values.at(-1) || "");
  if (/^\d+$/.test(lastValue)) minutes = Math.min(180, Math.max(1, Number(values.pop())));
  const last = String(values.at(-1) || "").toLowerCase();
  const market = MARKET_ALIASES[last] || defaultMarket;
  if (MARKET_ALIASES[last]) values.pop();
  return { symbol: values.join(" ").trim(), market, minutes };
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

async function analyzeSymbol(symbol, market, requestedMinutes = 1) {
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
    .filter((value) => Number.isFinite(value) && value > entryAt);
  const sizes = (payload.expirationSizesSeconds || [])
    .map(Number)
    .filter((value) => Number.isInteger(value) && value > 0);
  const candidates = [
    ...expirations,
    ...sizes.map((seconds) => entryAt + seconds * 1000)
  ].filter((value, index, all) => all.indexOf(value) === index);
  if (!candidates.length) {
    throw new Error("IQ Option no informó vencimientos disponibles para este activo y mercado.");
  }
  const requestedSeconds = requestedMinutes * 60;
  const expirationAt = candidates.sort((a, b) => {
    const diffA = Math.abs((a - entryAt) / 1000 - requestedSeconds);
    const diffB = Math.abs((b - entryAt) / 1000 - requestedSeconds);
    return diffA - diffB || a - b;
  })[0];
  const actualMinutes = Math.max(1, Math.round((expirationAt - entryAt) / 60_000));
  const horizon = forecastHorizon(closes, actualMinutes);
  if (!horizon || horizon.samples < 20) {
    throw new Error("No hay suficientes ejemplos históricos M1 para estimar ese vencimiento con seriedad. Probá una duración menor.");
  }
  analysis.signal = horizon.direction;
  analysis.opportunity = null;
  analysis.technicalStrength = horizon.strength;
  analysis.confirmations = [
    "Proyección histórica M1 para " + actualMinutes + " minuto(s)",
    horizon.support + "% de los casos comparables cerraron en esa dirección",
    "Muestra: " + horizon.samples + " casos históricos; estimación experimental"
  ];

  return {
    symbol: payload.symbol || symbol,
    market: payload.market || market,
    signal: horizon.direction,
    analysis,
    technicalStrength: analysis.technicalStrength,
    confirmations: analysis.confirmations,
    candleAt,
    entryAt,
    expirationAt,
    requestedMinutes,
    actualMinutes,
    horizon,
    source: payload.source || "IQ Option"
  };
}

function forecastHorizon(closes, horizonMinutes) {
  // Pronóstico experimental por analogía: compara el contexto M1 actual
  // con contextos pasados y observa el resultado real H velas después.
  const h = Math.max(1, Math.min(180, Math.round(horizonMinutes)));
  const feature = (values, end) => {
    const at = (n) => values[end] / values[end - n] - 1;
    const returns = [];
    for (let i = Math.max(1, end - 10); i <= end; i++) returns.push(values[i] / values[i - 1] - 1);
    const volatility = Math.sqrt(returns.reduce((sum, value) => sum + value * value, 0) / Math.max(1, returns.length));
    return [at(1), at(3), at(5), at(10), volatility];
  };
  if (closes.length < h + 35) return null;
  const current = feature(closes, closes.length - 1);
  const samples = [];
  for (let end = 11; end + h < closes.length; end++) {
    const past = feature(closes, end);
    const outcome = closes[end + h] / closes[end] - 1;
    if (Number.isFinite(outcome) && past.every(Number.isFinite)) samples.push({ past, outcome });
  }
  if (samples.length < 20) return null;
  const scales = current.map((_, j) => {
    const mean = samples.reduce((sum, item) => sum + item.past[j], 0) / samples.length;
    const variance = samples.reduce((sum, item) => sum + (item.past[j] - mean) ** 2, 0) / samples.length;
    return Math.sqrt(variance) || 1e-8;
  });
  const nearest = samples.map(item => ({
    outcome: item.outcome,
    distance: Math.sqrt(item.past.reduce((sum, value, j) => sum + ((value - current[j]) / scales[j]) ** 2, 0))
  })).sort((a, b) => a.distance - b.distance).slice(0, Math.min(30, samples.length));
  const positives = nearest.filter(item => item.outcome > 0).length;
  const negatives = nearest.filter(item => item.outcome < 0).length;
  const support = Math.round(100 * Math.max(positives, negatives) / nearest.length);
  const direction = positives > negatives ? "CALL" : negatives > positives ? "PUT" : null;
  if (!direction || support < 58) return { direction: null, strength: support, support, samples: nearest.length };
  return { direction, strength: support, support, samples: nearest.length };
}

function fixedNumber(value, digits = 5) {
  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(digits) : "N/D";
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
  const signalLight = signal === "CALL" ? "🟢" : signal === "PUT" ? "🔴" : "⚪";
  return [
    signalLight + " 📊 " + symbol + " · " + (signal || "SIN SEÑAL"),
    "Mercado: " + (MARKET_LABELS[market] || market.toUpperCase()),
    "Temporalidad de lectura: M1 · Horizonte: " + (result.actualMinutes || 1) + " min",
    signal ? signalLight + " DIRECCIÓN: " + signal + (signal === "CALL" ? " · COMPRA" : " · VENTA") : "No hay una señal suficientemente confirmada.",
    "📈 Coincidencia histórica: " + technicalStrength + "/100",
    signal ? "ℹ️ Es una puntuación de indicadores, no una probabilidad de ganar." : "🔎 Filtros: " + confirmations.join("; "),
    signal ? "✅ Confirmaciones: " + confirmations.join("; ") : null,
    signal ? "🕒 ENTRADA (Argentina): " + localTime(entryAt) : null,
    signal ? "⌛ VENCIMIENTO (Argentina): " + localTime(expirationAt) + " · " + durationLabel : null,
    "Cierre: " + analysis.last,
    "EMA 10: " + fixedNumber(analysis.ema10, 5) + " · EMA 20: " + fixedNumber(analysis.ema20, 5),
    "RSI 14: " + fixedNumber(analysis.rsi, 2),
    "Última vela cerrada: " + candleAt,
    "Fuente: " + source
  ].filter(Boolean).join("\n");
}


function panelMarkup(market = "turbo-options", minutes = 1, asset = "EUR/USD", page = 0, assetNames = []) {
  const markets = ["binary-options", "turbo-options", "blitz-options"];
  const marketButtons = markets.map((value) => ({ text: (value === market ? "✓ " : "") + MARKET_LABELS[value], callback_data: "p|" + value + "|" + minutes + "|" + encodeURIComponent(asset) + "|0" }));
  const minuteValues = [1, 2, 3, 5, 10, 15, 30, 60];
  const minuteButtons = minuteValues.map((value) => ({ text: (value === minutes ? "✓ " : "") + value + " min", callback_data: "p|" + market + "|" + value + "|" + encodeURIComponent(asset) + "|" + page }));
  const pageSize = 8;
  const totalPages = Math.max(1, Math.ceil(assetNames.length / pageSize));
  const safePage = Math.min(Math.max(0, page), totalPages - 1);
  const visibleAssets = assetNames.slice(safePage * pageSize, (safePage + 1) * pageSize);
  const assetButtons = visibleAssets.map((value) => ({ text: (value === asset ? "✓ " : "") + value, callback_data: "p|" + market + "|" + minutes + "|" + encodeURIComponent(value) + "|" + safePage }));
  const assetRows = [];
  for (let i = 0; i < assetButtons.length; i += 2) assetRows.push(assetButtons.slice(i, i + 2));
  const navigation = [];
  if (safePage > 0) navigation.push({ text: "⬅️ Anteriores", callback_data: "v|" + market + "|" + minutes + "|" + encodeURIComponent(asset) + "|" + (safePage - 1) });
  navigation.push({ text: "Activos " + (safePage + 1) + "/" + totalPages, callback_data: "v|" + market + "|" + minutes + "|" + encodeURIComponent(asset) + "|" + safePage });
  if (safePage < totalPages - 1) navigation.push({ text: "Siguientes ➡️", callback_data: "v|" + market + "|" + minutes + "|" + encodeURIComponent(asset) + "|" + (safePage + 1) });
  return { inline_keyboard: [[{ text: "🚀 ABRIR ROBOT EN PANTALLA COMPLETA", web_app: { url: BASE_URL } }], marketButtons, minuteButtons.slice(0, 4), minuteButtons.slice(4), ...assetRows, navigation, [{ text: "⏱ MINUTOS PERSONALIZADOS", callback_data: "c|" + market + "|" + minutes + "|" + encodeURIComponent(asset) + "|" + safePage }], [{ text: "📊 GENERAR SEÑAL", callback_data: "g|" + market + "|" + minutes + "|" + encodeURIComponent(asset) }]] };
}
function panelText(market = "turbo-options", minutes = 1, asset = "EUR/USD", page = 0, totalAssets = 0) {
  return ["🤖 IA IQ OPTION PRO 3", "", "⚙️ PANEL DE CONTROL", "Mercado: " + MARKET_LABELS[market], "Activo: " + asset, "Duración solicitada: " + minutes + " minuto(s)", "Activos disponibles consultados: " + totalAssets, "", "Elegí el mercado y el activo de la lista de IQ Option.", "Para usar otra duración, tocá MINUTOS PERSONALIZADOS y enviá /senal ACTIVO MINUTOS (por ejemplo: /senal EUR/USD 7).", "El análisis usa velas M1 y comunica el vencimiento real disponible en IQ Option.", "", "🔒 Solo señales: no abre operaciones."].join("\n");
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
    const callback = update.callback_query;
    if (callback) {
      const callbackChatId = callback.message && callback.message.chat && callback.message.chat.id;
      if (!callbackChatId || String(callbackChatId) !== String(ALLOWED_CHAT_ID)) {
        await telegram(token, "answerCallbackQuery", { callback_query_id: callback.id });
        return res.status(200).json({ ok: true });
      }
      const [action, marketRaw, minutesRaw, assetRaw, pageRaw] = String(callback.data || "").split("|");
      const market = MARKET_ALIASES[String(marketRaw || "").toLowerCase()];
      const minutes = Math.min(180, Math.max(1, Number(minutesRaw) || 1));
      const asset = normalizeAssetName(decodeURIComponent(assetRaw || "EUR%2FUSD"));
      const page = Math.max(0, Number(pageRaw) || 0);
      if (!market || !["p", "g", "v", "c"].includes(action)) {
        await telegram(token, "answerCallbackQuery", { callback_query_id: callback.id, text: "Opción no válida." });
        return res.status(200).json({ ok: true });
      }
      await telegram(token, "answerCallbackQuery", { callback_query_id: callback.id });
      if (action === "c") {
        await reply(token, callbackChatId, "✍️ Para elegir cualquier duración entre 1 y 180 minutos, escribí el comando así:\n/senal " + asset + " 7\nCambiá el 7 por los minutos que quieras. La duración real disponible la confirma IQ Option.");
      } else if (action === "p" || action === "v") {
        const assets = await getAssets(market);
        const assetNames = assets.filter((item) => item.is_open !== false).map((item) => item.name);
        const safePage = action === "p" && pageRaw == null ? 0 : page;
        await telegram(token, "editMessageText", { chat_id: callbackChatId, message_id: callback.message.message_id, text: panelText(market, minutes, asset, safePage, assetNames.length), reply_markup: panelMarkup(market, minutes, asset, safePage, assetNames) });
      } else {
        await telegram(token, "sendMessage", { chat_id: callbackChatId, text: "🔎 Analizando " + asset + " en " + MARKET_LABELS[market] + "…" });
        try {
          const result = await analyzeSymbol(asset, market, minutes);
          await sendSignalReply(token, callbackChatId, result);
        } catch (error) {
          await reply(token, callbackChatId, "⚠️ No puedo analizar " + asset + " ahora.\n" + (error.message || "No hay datos disponibles.") + "\nNo voy a inventar una señal.");
        }
      }
      return res.status(200).json({ ok: true });
    }

    const message = update.message || update.edited_message;
    const chatId = message && message.chat && message.chat.id;
    const input = message && typeof message.text === "string" ? message.text.trim() : "";
    if (!chatId || String(chatId) !== String(ALLOWED_CHAT_ID) || !input.startsWith("/")) {
      return res.status(200).json({ ok: true });
    }

    const parts = input.split(/\s+/);
    const command = parts[0].split("@")[0].toLowerCase();

    if (command === "/start" || command === "/panel") {
      try {
        const assets = await getAssets("turbo-options");
        const assetNames = assets.filter((item) => item.is_open !== false).map((item) => item.name);
        const selected = assetNames.includes("EUR/USD") ? "EUR/USD" : (assetNames[0] || "EUR/USD");
        try {
          await telegram(token, "setChatMenuButton", {
            chat_id: chatId,
            menu_button: { type: "web_app", text: "Abrir robot", web_app: { url: BASE_URL } }
          });
        } catch (menuError) {
          console.error("Telegram Mini App menu button setup:", menuError.message);
        }
        await telegram(token, "sendMessage", { chat_id: chatId, text: panelText("turbo-options", 1, selected, 0, assetNames.length) + "\n\n🚀 Tocá ABRIR ROBOT para entrar al panel completo.", reply_markup: panelMarkup("turbo-options", 1, selected, 0, assetNames) });
      } catch (error) {
        await reply(token, chatId, "⚠️ No pude cargar los activos desde IQ Option. " + (error.message || "Probá nuevamente."));
      }
      return res.status(200).json({ ok: true });
    }

    if (command === "/repararwebhook") {
      const webhookBody = {
        url: BASE_URL + "/api/telegram/webhook",
        allowed_updates: ["message", "callback_query"]
      };
      if (process.env.TELEGRAM_WEBHOOK_SECRET) {
        webhookBody.secret_token = process.env.TELEGRAM_WEBHOOK_SECRET;
      }
      await telegram(token, "setWebhook", webhookBody);
      const info = await telegram(token, "getWebhookInfo", {});
      const data = info.result || {};
      const allowed = Array.isArray(data.allowed_updates) ? data.allowed_updates.join(", ") : "";
      await reply(token, chatId, "✅ Webhook actualizado.\nActualizaciones permitidas: " + (allowed || "valores predeterminados") + "\nAhora probá los botones de /panel.");
      return res.status(200).json({ ok: true });
    }

    if (command === "/diagnostico") {
      const info = await telegram(token, "getWebhookInfo", {});
      const data = info.result || {};
      const allowed = Array.isArray(data.allowed_updates) ? data.allowed_updates.join(", ") : "(Telegram usa los valores predeterminados)";
      const lastError = data.last_error_message ? "\nÚltimo error: " + String(data.last_error_message).slice(0, 250) : "";
      await reply(token, chatId, [
        "🔧 DIAGNÓSTICO DEL BOT",
        "Webhook configurado: " + (data.url ? "Sí" : "No"),
        "Actualizaciones permitidas: " + allowed,
        "Pendientes: " + Number(data.pending_update_count || 0),
        "Último error: " + (data.last_error_date ? new Date(data.last_error_date * 1000).toLocaleString("es-AR", { timeZone: "America/Argentina/Buenos_Aires" }) : "Ninguno"),
        lastError,
        "",
        "No se muestra ningún token ni dato de acceso."
      ].filter(Boolean).join("\n"));
      return res.status(200).json({ ok: true });
    }

    if (command === "/ayuda") {
      await reply(token, chatId, [
        "🤖 IA IQ OPTION PRO 3",
        "",
        "Comandos:",
        "/senal EUR/USD 5 — señal con vencimiento cercano a 5 minutos.",
        "/senal Gold 15 — analizar oro con vencimiento cercano a 15 minutos.",
        "/senal Bitcoin 3 — analizar Bitcoin con vencimiento cercano a 3 minutos.",
        "/senal EUR/USD-OTC 5 — analizar un activo OTC.",
        "/senal EUR/USD binary 5 — binarias clásicas, cerca de 5 minutos.",
        "/senal EUR/USD blitz 1 — mercado Blitz.",
        "Podés pedir entre 1 y 180 minutos; si no existe exacto, elige el vencimiento disponible más cercano y te informa cuánto dura.",
        "/activos — lista de activos Turbo disponibles.",
        "/activos todos — lista todos los activos de Binarias, Turbo y Blitz.",
        "/activos binary — activos de binarias clásicas.",
        "/activos blitz — activos Blitz.",
        "/senales — revisar una selección de activos.",
        "",
        "El bot solo analiza cuando lo pedís. No abre, cierra ni modifica operaciones.",
        "La lectura permanece en M1; la estimación se calcula para el vencimiento real disponible. La señal es experimental, no una garantía."
      ].join("\n"));
      return res.status(200).json({ ok: true });
    }

    if (command === "/activos") {
      const requested = String(parts[1] || "turbo").toLowerCase();
      const markets = ["todos", "all"].includes(requested)
        ? ["binary-options", "turbo-options", "blitz-options"]
        : [parseMarketArgs(parts.slice(1), "turbo-options").market];
      try {
        for (const market of markets) {
          const assets = await getAssets(market);
          const names = assets.filter((asset) => asset.is_open !== false).map((asset) => "• " + asset.name);
          const chunks = [];
          let current = "📋 ACTIVOS IQ OPTION · " + MARKET_LABELS[market] + " (" + names.length + ")\\n";
          for (const name of names) {
            if ((current + "\\n" + name).length > 3800) {
              chunks.push(current);
              current = "📋 CONTINUACIÓN · " + MARKET_LABELS[market] + "\\n";
            }
            current += "\\n" + name;
          }
          chunks.push(current);
          for (const chunk of chunks) await reply(token, chatId, chunk);
        }
      } catch (error) {
        await reply(token, chatId, "⚠️ No pude obtener todos los activos de IQ Option. " + (error.message || ""));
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
      if (signals.length) {
        for (const result of signals) await sendSignalReply(token, chatId, result);
      } else {
        await reply(token, chatId, "⏸️ No hay señales CALL/PUT suficientemente confirmadas en este momento.");
      }
      if (unavailable.length) {
        await reply(token, chatId, "⚠️ Sin datos: " + unavailable.map((item) => item.symbol).join(", "));
      }
      return res.status(200).json({ ok: true });
    }

    if (command === "/senal") {
      const { symbol, market, minutes } = parseMarketArgs(parts.slice(1), "turbo-options");
      const assetName = normalizeAssetName(symbol || "EUR/USD");
      try {
        const result = await analyzeSymbol(assetName, market, minutes);
        await sendSignalReply(token, chatId, result);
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
    try {
      const update = req.body || {};
      const callback = update.callback_query;
      if (callback?.id) {
        await telegram(token, "answerCallbackQuery", {
          callback_query_id: callback.id,
          text: "No se pudo completar. Escribí /diagnostico para revisar el bot.",
          show_alert: true
        });
        const chatId = callback.message?.chat?.id;
        if (chatId && String(chatId) === String(ALLOWED_CHAT_ID)) {
          await reply(token, chatId, "⚠️ Falló el botón del panel: " + String(error.message || "error interno").slice(0, 250) + "\nEscribí /diagnostico para revisar la conexión.");
        }
      }
    } catch (notifyError) {
      console.error("Telegram callback notification error:", notifyError);
    }
    return res.status(200).json({ ok: true });
  }
}
