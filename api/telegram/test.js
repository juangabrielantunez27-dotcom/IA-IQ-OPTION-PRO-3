export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false, error: "Método no permitido." });
  }

  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;

  if (!token || !chatId) {
    return res.status(503).json({
      ok: false,
      error: "Falta configurar TELEGRAM_BOT_TOKEN o TELEGRAM_CHAT_ID en las variables del proyecto."
    });
  }

  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: "✅ IA IQ OPTION PRO 3: conexión con Telegram comprobada. Este bot está en modo de prueba; no ejecuta operaciones."
      }),
      signal: AbortSignal.timeout(10000)
    });
    const result = await response.json();
    if (!response.ok || !result.ok) {
      return res.status(502).json({ ok: false, error: "Telegram rechazó el mensaje. Revisá el token y que hayas iniciado el bot con /start." });
    }
    return res.status(200).json({ ok: true, message: "Mensaje de prueba enviado." });
  } catch {
    return res.status(502).json({ ok: false, error: "No se pudo conectar con Telegram." });
  }
}
