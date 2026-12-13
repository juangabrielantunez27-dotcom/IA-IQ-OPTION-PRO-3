export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false, error: "Método no permitido." });
  }

  const token = process.env.TELEGRAM_BOT_TOKEN;
  const configuredChatId = process.env.TELEGRAM_CHAT_ID;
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
    let chatId = configuredChatId;
    const webhook = await telegram("getWebhookInfo");
    if (webhook.ok && !webhook.result?.url) {
      const updates = await telegram("getUpdates", { limit: 100, timeout: 0 });
      if (updates.ok && Array.isArray(updates.result)) {
        const startUpdate = [...updates.result].reverse().find((update) => {
          const message = update.message || update.edited_message;
          return message?.chat?.type === "private" &&
            typeof message?.text === "string" &&
            message.text.trim().startsWith("/start");
        });
        if (startUpdate) chatId = startUpdate.message?.chat?.id || startUpdate.edited_message?.chat?.id;
      }
    }

    if (!chatId) {
      return res.status(400).json({
        ok: false,
        error: "No encontré el chat. Abrí el bot y enviá /start; luego probá de nuevo."
      });
    }

    const result = await telegram("sendMessage", {
      chat_id: chatId,
      text: "✅ IA IQ OPTION PRO 3: conexión con Telegram comprobada. Este bot está en modo de prueba; no ejecuta operaciones."
    });

    if (!result.ok) {
      const reason = typeof result.description === "string"
        ? result.description.slice(0, 180)
        : "Telegram no aceptó el mensaje.";
      return res.status(502).json({ ok: false, error: `Telegram respondió: ${reason}` });
    }
    return res.status(200).json({ ok: true, message: "Mensaje de prueba enviado." });
  } catch {
    return res.status(502).json({ ok: false, error: "No se pudo conectar con Telegram." });
  }
}
