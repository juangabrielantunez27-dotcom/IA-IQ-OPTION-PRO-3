const PAIRS = {
  "EUR/USD": "EURUSD=X",
  "GBP/USD": "GBPUSD=X",
  "USD/JPY": "JPY=X",
  "USD/CHF": "CHF=X",
  "AUD/USD": "AUDUSD=X",
  "USD/CAD": "CAD=X",
  "NZD/USD": "NZDUSD=X",
  "EUR/GBP": "EURGBP=X",
  "EUR/JPY": "EURJPY=X",
  "GBP/JPY": "GBPJPY=X"
};
const INTERVALS = { M1: "1m", M5: "5m", M15: "15m" };
const DURATIONS = { M1: 60_000, M5: 300_000, M15: 900_000 };

async function getYahooChart(symbol, interval) {
  const url = new URL(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}`);
  url.search = new URLSearchParams({ range: "1d", interval }).toString();
  const hosts = ["query1.finance.yahoo.com", "query2.finance.yahoo.com"];
  let lastError = "No se pudo consultar la fuente pública de cotizaciones.";
  for (const host of hosts) {
    const endpoint = new URL(url);
    endpoint.hostname = host;
    try {
      const response = await fetch(endpoint, {
        headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" },
        signal: AbortSignal.timeout(10_000)
      });
      if (!response.ok) {
        lastError = `La fuente de cotizaciones respondió HTTP ${response.status}.`;
        continue;
      }
      const payload = await response.json();
      const chart = payload?.chart?.result?.[0];
      if (payload?.chart?.error || !chart) {
        lastError = payload?.chart?.error?.description || "La fuente no devolvió datos para este par.";
        continue;
      }
      return chart;
    } catch {
      lastError = "No se pudo conectar con la fuente pública de cotizaciones.";
    }
  }
  throw new Error(lastError);
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Método no permitido." });
  }

  const symbol = String(req.query.symbol || "EUR/USD").trim().toUpperCase();
  const timeframe = String(req.query.timeframe || "M1").trim().toUpperCase();
  if (!PAIRS[symbol]) return res.status(400).json({ error: "Par no permitido. Elegí un par Forex normal de la lista." });
  if (!INTERVALS[timeframe]) return res.status(400).json({ error: "Temporalidad no permitida." });

  try {
    const chart = await getYahooChart(PAIRS[symbol], INTERVALS[timeframe]);
    const timestamps = chart.timestamp || [];
    const quote = chart.indicators?.quote?.[0];
    const closes = quote?.close || [];
    const durationMs = DURATIONS[timeframe];
    const now = Date.now();
    const candles = timestamps.map((seconds, index) => {
      const close = Number(closes[index]);
      const timestamp = Number(seconds) * 1000;
      if (!Number.isFinite(timestamp) || !Number.isFinite(close) || close <= 0) return null;
      return { timestamp: new Date(timestamp).toISOString(), close };
    }).filter(Boolean)
      .filter(candle => Date.parse(candle.timestamp) + durationMs <= now)
      .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));

    if (candles.length < 22) {
      return res.status(502).json({ error: "La fuente no entregó suficientes velas cerradas. No se generó ninguna señal." });
    }

    const lastCandleClose = Date.parse(candles.at(-1).timestamp) + durationMs;
    const maxAgeMs = durationMs * 3;
    if (now - lastCandleClose > maxAgeMs) {
      return res.status(503).json({
        error: "No hay cotizaciones recientes para este par. El mercado Forex podría estar cerrado o la fuente estar demorada. No se generó ninguna señal."
      });
    }

    return res.status(200).json({
      source: "Yahoo Finance (fuente pública no oficial)",
      symbol,
      timeframe,
      receivedAt: new Date().toISOString(),
      lastCandleAt: candles.at(-1).timestamp,
      candles
    });
  } catch (error) {
    return res.status(502).json({ error: error.message || "No se pudieron obtener cotizaciones." });
  }
}
