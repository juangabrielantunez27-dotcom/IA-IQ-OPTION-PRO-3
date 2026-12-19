export const config = { maxDuration: 10 };

// El bot de señales queda desactivado. El panel conserva únicamente
// el marcador de tendencia y la consulta de mercados de IQ Option.
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false });
  }
  return res.status(410).json({
    ok: false,
    disabled: true,
    message: "El bot de Telegram fue desactivado. El panel web conserva el marcador de tendencia y los mercados de IQ Option."
  });
}
