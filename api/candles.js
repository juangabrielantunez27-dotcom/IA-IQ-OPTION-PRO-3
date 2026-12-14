const PAIRS = {
  "EUR/USD": "EURUSD",
  "GBP/USD": "GBPUSD",
  "USD/JPY": "USDJPY",
  "USD/CHF": "USDCHF",
  "AUD/USD": "AUDUSD",
  "USD/CAD": "USDCAD",
  "NZD/USD": "NZDUSD",
  "EUR/GBP": "EURGBP",
  "EUR/JPY": "EURJPY",
  "GBP/JPY": "GBPJPY"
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

async function getIQOptionData(symbol, timeframe, apiKey) {
  const durationSeconds = DURATIONS[timeframe] / 1000;
  const endpoint = new URL("https://otcharts.com/v1/candles");
  endpoint.search = new URLSearchParams({
    venue: "iq",
    symbol,
    tf: String(durationSeconds),
    limit: "100"
  }).toString();

  const response = await fetch(endpoint, {
    headers: { Accept: "application/json", Authorization: "Bearer " + apiKey },
    signal: AbortSignal.timeout(12_000)
  });
  const payload = await response.json();
  if (!response.ok || !Array.isArray(payload?.candles)) {
    const message = payload?.error || payload?.message || "OTCharts no devolvió velas de IQ Option.";
    throw new Error("Datos IQ Option: " + String(message).slice(0, 200));
  }

  const candles = payload.candles.map((item) => {
    const seconds = Number(item.time);
    const close = Number(item.close);
    if (!Number.isFinite(seconds) || !Number.isFinite(close) || close <= 0) return null;
    return { timestamp: new Date(seconds * 1000).toISOString(), close };
  }).filter(Boolean).sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));

  if (payload.gaps?.missingBars > 0) {
    // A gap in the recent window can distort short-term momentum; reject it.
    const recent = candles.slice(-6);
    for (let i = 1; i < recent.length; i++) {
      if (Date.parse(recent[i].timestamp) - Date.parse(recent[i - 1].timestamp) !== durationSeconds * 1000) {
        throw new Error("IQ Option informó un salto entre velas recientes. No se generó señal.");
      }
    }
  }
  return candles;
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

  const requested = String(req.query.symbol || "EUR/USD").trim().toUpperCase();
  const isOTC = /(?:-OTC|\\sOTC)$/i.test(requested);
  const baseSymbol = requested.replace(/(?:-OTC|\\sOTC)$/i, "").replace(/-/g, "/");
  const timeframe = String(req.query.timeframe || "M1").trim().toUpperCase();
  if (!PAIRS[baseSymbol]) {
    return res.status(400).json({ error: "Par no permitido. Usá, por ejemplo, EUR/USD o EUR/USD-OTC." });
  }
  if (!TWELVE_INTERVALS[timeframe]) return res.status(400).json({ error: "Temporalidad no permitida." });

  const durationMs = DURATIONS[timeframe];
  const now = Date.now();
  let candles = null;
  let source = "";

  // Prefer IQ Option's own recorded feed. Never silently substitute another broker's prices.
  if (process.env.OTCHARTS_API_KEY) {
    const iqSymbol = PAIRS[baseSymbol] + (isOTC ? "-OTC" : "");
    try {
      candles = await getIQOptionData(iqSymbol, timeframe, process.env.OTCHARTS_API_KEY);
      source = "IQ Option (feed de mercado OTCharts; solo lectura)";
    } catch (error) {
      return res.status(502).json({
        error: (error.message || "No se pudieron leer las velas de IQ Option.") + " No se usará otra fuente para reemplazar el precio de IQ Option.",
        source: "IQ Option / OTCharts"
      });
    }
  } else if (isOTC) {
    return res.status(503).json({
      error: "Falta configurar OTCHARTS_API_KEY en Vercel. No usaré precios de otro mercado para una señal OTC.",
      source: "Sin fuente IQ Option configurada"
    });
  } else {
    // Temporary fallback for normal Forex only, clearly labelled as non-IQ data.
    const symbol = baseSymbol.replace("/", "");
    if (process.env.TWELVE_DATA_API_KEY) {
      try {
        candles = await getTwelveData(symbol, timeframe, process.env.TWELVE_DATA_API_KEY);
        source = "Twelve Data (Forex externo; puede diferir de IQ Option)";
      } catch {
        candles = null;
      }
    }
    if (!candles || candles.length < 22) {
      const yahooSymbol = {
        "EUR/USD": "EURUSD=X", "GBP/USD": "GBPUSD=X", "USD/JPY": "JPY=X",
        "USD/CHF": "CHF=X", "AUD/USD": "AUDUSD=X", "USD/CAD": "CAD=X",
        "NZD/USD": "NZDUSD=X", "EUR/GBP": "EURGBP=X", "EUR/JPY": "EURJPY=X",
        "GBP/JPY": "GBPJPY=X"
      }[baseSymbol];
      try {
        candles = await getYahooData(yahooSymbol, timeframe);
        source = "Yahoo Finance (Forex externo; puede diferir de IQ Option)";
      } catch {
        candles = null;
      }
    }
  }

  if (!candles || candles.length < 22) {
    return res.status(502).json({
      error: "No se pudieron obtener al menos 22 velas cerradas de la fuente seleccionada. No se generó ninguna señal.",
      source: source || "Fuente no disponible"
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
      error: "No hay cotizaciones recientes para este par. Puede estar cerrado o la fuente demorada. No se generó ninguna señal.",
      source,
      lastCandleAt
    });
  }

  return res.status(200).json({
    source,
    symbol: baseSymbol + (isOTC ? "-OTC" : ""),
    timeframe,
    receivedAt: new Date().toISOString(),
    lastCandleAt,
    candles
  });
}
