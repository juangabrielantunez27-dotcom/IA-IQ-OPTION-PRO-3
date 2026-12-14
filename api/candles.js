const NORMAL_PAIRS = new Set([
  "EUR/USD", "GBP/USD", "USD/JPY", "USD/CHF", "AUD/USD",
  "USD/CAD", "NZD/USD", "EUR/GBP", "EUR/JPY", "GBP/JPY"
]);
const OTC_PAIRS = new Set([
  "EUR/USD", "EUR/GBP", "USD/CHF", "EUR/JPY", "NZD/USD",
  "GBP/USD", "GBP/JPY", "USD/JPY", "AUD/CAD", "USD/XOF",
  "USD/ZAR", "USD/SGD", "USD/HKD", "USD/INR"
]);
const TIMEFRAMES = new Set(["M1", "M5", "M15"]);

function canonicalPair(value) {
  const compact = String(value || "").toUpperCase().replace(/[^A-Z]/g, "");
  return [...new Set([...NORMAL_PAIRS, ...OTC_PAIRS])]
    .find((pair) => pair.replace("/", "") === compact) || null;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Método no permitido." });
  }

  const requested = String(req.query.symbol || "EUR/USD").trim().toUpperCase();
  const isOTC = /(?:-OTC|\\sOTC)$/i.test(requested);
  const rawPair = requested.replace(/(?:-OTC|\\sOTC)$/i, "");
  const baseSymbol = canonicalPair(rawPair);
  const timeframe = String(req.query.timeframe || "M1").trim().toUpperCase();

  if (!baseSymbol || (isOTC ? !OTC_PAIRS.has(baseSymbol) : !NORMAL_PAIRS.has(baseSymbol))) {
    return res.status(400).json({ error: "Par no permitido para esa modalidad." });
  }
  if (!TIMEFRAMES.has(timeframe)) {
    return res.status(400).json({ error: "Temporalidad no permitida." });
  }

  // Fail closed: no official, authenticated IQ Option market-data connection
  // is configured in this serverless project. Never substitute another feed.
  return res.status(503).json({
    error: "La conexión directa de solo lectura con IQ Option todavía no está configurada. No se generó ninguna señal.",
    source: "IQ Option: conexión directa no disponible",
    symbol: baseSymbol + (isOTC ? "-OTC" : ""),
    timeframe
  });
}
