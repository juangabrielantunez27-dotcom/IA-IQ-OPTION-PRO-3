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
const TWELVE_INTERVALS = { M1: "1min", M5: "5min", M15: "15min" };
const YAHOO_INTERVALS = { M1: "1m", M5: "5m", M15: "15m" };
const DURATIONS = { M1: 60_000, M5: 300_000, M15: 900_000 };

function parseTwelveDate(value) {
  const normalized = String(value || "").trim().replace(" ", "T");
  const withZone = /(?:Z|[+-]\\d{2}:?\\d{2})$/i.test(normalized) ? normalized : normalized + "Z";
  const milliseconds = Date.parse(withZone);
  return Number.isFinite(milliseconds) ? milliseconds : NaN;
}

async function getTwelveData(symbol, timeframe, apiKey) {
  const endpoint = new URL("https://api.twelvedata.com/time_series");
  endpoint.search = new URLSearchParams({
    symbol,
    interval: TWELVE_INTERVALS[timeframe],
    outputsize: "100",
    order: "ASC",
    timezone: "UTC"
  }).toString();

  const response = await fetch(endpoint, {
    headers: { Accept: "application/json", Authorization: "apikey " + apiKey },
    signal: AbortSignal.timeout(12_000)
  });
  const payload = await response.json();
  if (!response.ok || payload?.status === "error" || !Array.isArray(payload?.values)) {
    const message = payload?.message || payload?.code || "Twelve Data no devolvió velas.";
    throw new Error("Twelve Data: " + String(message).slice(0, 180));
  }

  return payload.values.map((item) => {
    const timestamp = parseTwelveDate(item.datetime);
    const close = Number(item.close);
    if (!Number.isFinite(timestamp) || !Number.isFinite(close) || close <= 0) return null;
    return { timestamp: new Date(timestamp).toISOString(), close };
  }).filter(Boolean).sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
}

async function getYahooData(yahooSymbol, timeframe) {
  const url = new URL("https://query1.finance.yahoo.com/v8/finance/chart/" + encodeURIComponent(yahooSymbol));
  url.search = new URLSearchParams({ range: "1d", interval: YAHOO_INTERVALS[timeframe] }).toString();
  let lastError = "Yahoo Finance no devolvió datos.";
  for (const host of ["query1.finance.yahoo.com", "query2.finance.yahoo.com"]) {
    const endpoint = new URL(url);
    endpoint.hostname = host;
    try {
      const response = await fetch(endpoint, {
        headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" },
        signal: AbortSignal.timeout(10_000)
      });
      if (!response.ok) {
        lastError = "Yahoo Finance respondió HTTP " + response.status + ".";
        continue;
      }
      const payload = await response.json();
      const chart = payload?.chart?.result?.[0];
      if (payload?.chart?.error || !chart) {
        lastError = payload?.chart?.error?.description || "Yahoo Finance no devolvió datos.";
        continue;
      }
      const timestamps = chart.timestamp || [];
      const closes = chart.indicators?.quote?.[0]?.close || [];
      return timestamps.map((seconds, index) => {
        const timestamp = Number(seconds) * 1000;
        const close = Number(closes[index]);
        if (!Number.isFinite(timestamp) || !Number.isFinite(close) || close <= 0) return null;
        return { timestamp: new Date(timestamp).toISOString(), close };
      }).filter(Boolean).sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
    } catch {
      lastError = "No se pudo conectar con Yahoo Finance.";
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
  if (!TWELVE_INTERVALS[timeframe]) return res.status(400).json({ error: "Temporalidad no permitida." });

  const durationMs = DURATIONS[timeframe];
  const now = Date.now();
  const sources = [];
  let candles = null;
  let source = "";

  if (process.env.TWELVE_DATA_API_KEY) {
    try {
      candles = await getTwelveData(symbol, timeframe, process.env.TWELVE_DATA_API_KEY);
      source = "Twelve Data (datos Forex; no son cotizaciones oficiales de IQ Option)";
    } catch (error) {
      sources.push(error.message || "Twelve Data no disponible.");
    }
  } else {
    sources.push("Falta configurar TWELVE_DATA_API_KEY en Vercel.");
  }

  if (!candles || candles.length < 22) {
    try {
      candles = await getYahooData(PAIRS[symbol], timeframe);
      source = "Yahoo Finance (fuente pública no oficial; respaldo)";
    } catch (error) {
      sources.push(error.message || "Yahoo Finance no disponible.");
    }
  }

  if (!candles || candles.length < 22) {
    return res.status(502).json({
      error: "No se pudieron obtener al menos 22 velas. " + sources.join(" "),
      source: source || "Fuentes públicas"
    });
  }

  candles = candles.filter(candle => Date.parse(candle.timestamp) + durationMs <= now);
  if (candles.length < 22) {
    return res.status(502).json({ error: "La fuente no entregó suficientes velas cerradas. No se generó ninguna señal.", source });
  }

  const lastCandleAt = candles.at(-1).timestamp;
  const lastCandleClose = Date.parse(lastCandleAt) + durationMs;
  if (now - lastCandleClose > durationMs * 3) {
    return res.status(503).json({
      error: "No hay cotizaciones recientes para este par. El mercado Forex podría estar cerrado o la fuente estar demorada. No se generó ninguna señal.",
      source,
      lastCandleAt
    });
  }

  return res.status(200).json({
    source,
    symbol,
    timeframe,
    receivedAt: new Date().toISOString(),
    lastCandleAt,
    candles
  });
}
