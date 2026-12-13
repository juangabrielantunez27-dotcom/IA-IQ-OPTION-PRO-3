export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false, error: "Método no permitido." });
  }

  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    return res.status(503).json({ ok: false, error: "Falta configurar TELEGRAM_BOT_TOKEN." });
  }

  const telegram = async (method, body) => {
    const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body || {}),
      signal: AbortSignal.timeout(10000)
    });
    return response.json();
  };

  try {
    const me = await telegram("getMe");
    if (!me.ok) {
      return res.status(502).json({
        ok: false,
        error: `Telegram rechazó el token: ${String(me.description || "token inválido").slice(0, 140)}. No compartas el token; revisalo directamente en Vercel.`
      });
    }

    const webhook = await telegram("getWebhookInfo");
    if (!webhook.ok) {
      return res.status(502).json({
        ok: false,
        error: `No pude comprobar el webhook: ${String(webhook.description || "error de Telegram").slice(0, 140)}.`
      });
    }
    if (webhook.result?.url) {
      return res.status(409).json({
        ok: false,
        error: "Este bot tiene un webhook activo y no puedo leer /start mediante getUpdates. No cambié esa configuración."
      });
    }

    const updates = await telegram("getUpdates", { limit: 100, timeout: 0 });
    if (!updates.ok) {
      return res.status(502).json({
        ok: false,
        error: `Telegram no permitió consultar los mensajes: ${String(updates.description || "error de Telegram").slice(0, 140)}.`
      });
    }

    const startUpdate = [...updates.result].reverse().find((update) => {
      const message = update.message || update.edited_message;
      return message?.chat?.type === "private" &&
        typeof message?.text === "string" &&
        message.text.trim().startsWith("/start");
    });
    const message = startUpdate?.message || startUpdate?.edited_message;
    if (!message?.chat?.id) {
      return res.status(404).json({
        ok: false,
        error: `El token corresponde al bot @${me.result.username}, pero Telegram no muestra un /start pendiente de ese bot. Abrí exactamente t.me/${me.result.username} y enviá /start; después volvé a probar.`
      });
    }

    const result = await telegram("sendMessage", {
      chat_id: message.chat.id,
      text: "✅ IA IQ OPTION PRO 3: conexión con Telegram comprobada. Este bot está en modo de prueba; no ejecuta operaciones."
    });

    if (!result.ok) {
      return res.status(502).json({
        ok: false,
        error: `Telegram identificó el chat, pero rechazó el envío: ${String(result.description || "error de Telegram").slice(0, 140)}.`
      });
    }
    return res.status(200).json({
      ok: true,
      message: `Mensaje enviado correctamente por @${me.result.username}.`
    });
  } catch {
    return res.status(502).json({ ok: false, error: "No se pudo conectar con Telegram. Probá nuevamente en unos minutos." });
  }
}
