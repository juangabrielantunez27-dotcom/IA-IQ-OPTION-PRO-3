import { analyze } from "../../engine.js";

const ALLOWED_CHAT_ID = process.env.TELEGRAM_CHAT_ID || "9242125988";
const CANDLES_URL = "https://ia-iq-option-pro-3.vercel.app/api/candles?symbol=EUR%2FUSD&timeframe=M1";

async function telegram(token, method, body) {
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12000)
  });
  const result = await response.json();
  if (!response.ok || !result.ok) {
    throw new Error(result.description || "Telegram rechazó la solicitud.");
  }
  return result;
}

async function reply(token, chatId, text) {
  return telegram(token, "sendMessage", { chat_id: chatId, text });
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
    const chatId = message?.chat?.id;
    const input = typeof message?.text === "string" ? message.text.trim() : "";

    if (!chatId || String(chatId) !== String(ALLOWED_CHAT_ID) || !input.startsWith("/")) {
      return res.status(200).json({ ok: true });
    }

    const command = input.split(/\s+/)[0].split("@")[0].toLowerCase();

    if (command === "/start" || command === "/ayuda") {
      await reply(token, chatId, [
        "🤖 IA IQ OPTION PRO 3 está conectado.",
        "",
        "Comandos disponibles:",
        "/senal — analizar EUR/USD en M1 con los últimos datos disponibles.",
        "/ayuda — mostrar esta ayuda.",
        "",
        "Este bot solo informa señales de análisis. No abre operaciones ni garantiza resultados."
      ].join("\n"));
      return res.status(200).json({ ok: true });
    }

    if (command === "/senal") {
      const response = await fetch(CANDLES_URL, {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(15000)
      });
      const payload = await response.json();

      if (!response.ok || !Array.isArray(payload.candles) || payload.candles.length < 22) {
        await reply(token, chatId, [
          "⚠️ No puedo generar una señal ahora.",
          payload.error || "No hay suficientes velas recientes.",
          "No voy a inventar una señal. Probá nuevamente cuando haya datos disponibles."
        ].join("\n"));
        return res.status(200).json({ ok: true });
      }

      const closes = payload.candles.map((c) => Number(c.close));
      if (closes.some((value) => !Number.isFinite(value) || value <= 0)) {
        await reply(token, chatId, "⚠️ Los datos recibidos no son válidos. No se generó ninguna señal.");
        return res.status(200).json({ ok: true });
      }

      const analysis = analyze(closes);
      const signal = analysis.bullish && analysis.alignment >= 90 ? "CALL"
        : analysis.bearish && analysis.alignment >= 90 ? "PUT" : null;
      const candleAt = payload.lastCandleAt || payload.candles.at(-1).timestamp;

      const text = [
        signal ? "📊 IA IQ OPTION PRO 3 · SEÑAL DEMO" : "ℹ️ IA IQ OPTION PRO 3 · SIN SEÑAL",
        "Activo: EUR/USD · Temporalidad: M1",
        signal ? `Dirección: ${signal}` : "No hay una señal CALL o PUT suficientemente confirmada.",
        `Precio de cierre: ${analysis.last}`,
        `EMA 9: ${analysis.ema9.toFixed(5)} · EMA 21: ${analysis.ema21.toFixed(5)}`,
        `RSI 14: ${analysis.rsi.toFixed(2)}`,
        `Vela revisada: ${candleAt}`,
        `Fuente: ${payload.source || "fuente externa"}`,
        "Solo información para práctica. No ejecuta operaciones ni garantiza resultados."
      ].join("\n");

      await reply(token, chatId, text);
      return res.status(200).json({ ok: true });
    }

    await reply(token, chatId, "No reconozco ese comando. Escribí /ayuda para ver los comandos disponibles.");
    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error("Telegram webhook error:", error);
    return res.status(200).json({ ok: true });
  }
}
