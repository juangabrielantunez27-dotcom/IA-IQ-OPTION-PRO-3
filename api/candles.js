const ALLOWED_PAIRS = new Set([
  "EUR/USD", "GBP/USD", "USD/JPY", "USD/CHF",
  "AUD/USD", "USD/CAD", "NZD/USD", "EUR/GBP",
  "EUR/JPY", "GBP/JPY"
]);
const INTERVALS = { M1: "1min", M5: "5min", M15: "15min" };

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Método no permitido." });
  }
  const apiKey = process.env.TWELVE_DATA_API_KEY;
  if (!apiKey) return res.status(503).json({ error: "Falta configurar TWELVE_DATA_API_KEY en las variables de entorno de Vercel." });

  const symbol = String(req.query.symbol || "EUR/USD").trim().toUpperCase();
  const timeframe = String(req.query.timeframe || "M1").trim().toUpperCase();
  if (!ALLOWED_PAIRS.has(symbol)) return res.status(400).json({ error: "Par no permitido. Elegí un par Forex normal de la lista." });
  if (!INTERVALS[timeframe]) return res.status(400).json({ error: "Temporalidad no permitida." });

  const url = new URL("https://api.twelvedata.com/time_series");
  url.search = new URLSearchParams({
    symbol,
    interval: INTERVALS[timeframe],
    outputsize: "100",
    timezone: "UTC",
    apikey: apiKey
  }).toString();

  try {
    const response = await fetch(url, { headers: { Accept: "application/json" } });
    const payload = await response.json();
    if (!response.ok || payload.status === "error" || !Array.isArray(payload.values)) {
      return res.status(502).json({ error: payload.message || "El proveedor no devolvió velas válidas." });
    }

    const durationMs = ({ M1: 60000, M5: 300000, M15: 900000 })[timeframe];
    const now = Date.now();
    const candles = payload.values.map(row => {
      const timestamp = Date.parse(String(row.datetime).replace(" ", "T") + (String(row.datetime).endsWith("Z") ? "" : "Z"));
      const close = Number(row.close);
      if (!Number.isFinite(timestamp) || !Number.isFinite(close) || close <= 0) return null;
      return { timestamp: new Date(timestamp).toISOString(), close };
    }).filter(Boolean).filter(candle => Date.parse(candle.timestamp) + durationMs <= now)
      .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));

    if (candles.length < 22) return res.status(502).json({ error: "El proveedor todavía no entregó suficientes velas cerradas para analizar." });
    return res.status(200).json({
      source: "Twelve Data",
      symbol,
      timeframe,
      receivedAt: new Date().toISOString(),
      candles
    });
  } catch {
    return res.status(502).json({ error: "No se pudo conectar con el proveedor de cotizaciones." });
  }
}
