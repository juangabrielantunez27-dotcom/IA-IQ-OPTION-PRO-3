const PAIRS = new Set([
  "EUR/USD", "GBP/USD", "USD/JPY", "USD/CHF", "AUD/USD",
  "USD/CAD", "NZD/USD", "EUR/GBP", "EUR/JPY", "GBP/JPY"
]);
const TIMEFRAMES = new Set(["M1", "M5", "M15"]);

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Método no permitido." });
  }

  const requested = String(req.query.symbol || "EUR/USD").trim().toUpperCase();
  const isOTC = /(?:-OTC|\\sOTC)$/i.test(requested);
  const baseSymbol = requested.replace(/(?:-OTC|\\sOTC)$/i, "").replace(/-/g, "/");
  const timeframe = String(req.query.timeframe || "M1").trim().toUpperCase();

  if (!PAIRS.has(baseSymbol)) {
    return res.status(400).json({ error: "Par no permitido." });
  }
  if (!TIMEFRAMES.has(timeframe)) {
    return res.status(400).json({ error: "Temporalidad no permitida." });
  }

  // Fail closed: no official, authenticated IQ Option market-data connection
  // is currently configured. Never substitute Twelve Data, Yahoo, or another feed.
  return res.status(503).json({
    error: "La conexión directa de solo lectura con IQ Option todavía no está configurada. No se generó ninguna señal.",
    source: "IQ Option: conexión directa no disponible",
    symbol: baseSymbol + (isOTC ? "-OTC" : ""),
    timeframe
  });
}
