// Herramientas auxiliares de disciplina, estadísticas y pruebas históricas.
// Las simulaciones son descriptivas; no predicen resultados futuros ni incluyen payout real.

export function summarizePerformance(history = []) {
  const rows = (Array.isArray(history) ? history : []).filter(item =>
    item && ["WIN", "LOSS"].includes(item.outcome)
  );
  const group = (items) => {
    const wins = items.filter(item => item.outcome === "WIN").length;
    return { samples: items.length, wins, losses: items.length - wins,
      winRate: items.length ? Math.round(wins / items.length * 100) : null };
  };
  const byAsset = {};
  const byDirection = { CALL: [], PUT: [] };
  for (const item of rows) {
    const symbol = String(item.symbol || "SIN ACTIVO");
    (byAsset[symbol] ||= []).push(item);
    if (byDirection[item.direction]) byDirection[item.direction].push(item);
  }
  return {
    overall: group(rows),
    byAsset: Object.fromEntries(Object.entries(byAsset).map(([key, items]) => [key, group(items)])),
    byDirection: { CALL: group(byDirection.CALL), PUT: group(byDirection.PUT) }
  };
}

export function assessLossStreak(history = []) {
  const rows = (Array.isArray(history) ? history : [])
    .filter(item => item && ["WIN", "LOSS"].includes(item.outcome))
    .slice(0, 50);
  let consecutiveLosses = 0;
  for (const item of rows) {
    if (item.outcome !== "LOSS") break;
    consecutiveLosses++;
  }
  return {
    consecutiveLosses,
    level: consecutiveLosses >= 3 ? "PAUSA RECOMENDADA"
      : consecutiveLosses >= 2 ? "PRECAUCIÓN" : "NORMAL",
    message: consecutiveLosses >= 3
      ? "Tres o más pérdidas seguidas: conviene detenerse, revisar el mercado y no perseguir recuperaciones."
      : consecutiveLosses >= 2
        ? "Dos pérdidas seguidas: bajá el ritmo y revisá la próxima señal con calma."
        : "Sin racha reciente de pérdidas registrada."
  };
}

export function getSignalExpiry(lastCandleAt, now = Date.now(), candleSeconds = 60) {
  const timestamp = typeof lastCandleAt === "number" ? lastCandleAt : Date.parse(lastCandleAt);
  const interval = Number.isFinite(candleSeconds) && candleSeconds > 0 ? candleSeconds * 1000 : 60000;
  if (!Number.isFinite(timestamp) || timestamp > now || now - timestamp > Math.max(120000, interval * 3)) return null;
  // La vigencia se adapta a la temporalidad seleccionada.
  return Math.floor(timestamp / interval) * interval + interval * 2;
}

// Backtest causal de cruce EMA 10/20: la señal se conoce al cierre de una vela
// y el resultado se mide en el cierre de la vela siguiente. Sin payout ni spread.
export function backtestEmaCross(candles = [], expiryBars = 1) {
  const bars = (Array.isArray(candles) ? candles : []).map(c => ({
    open: Number(c.open), high: Number(c.high), low: Number(c.low), close: Number(c.close)
  }));
  if (bars.length < 55 || bars.some(c =>
    ![c.open, c.high, c.low, c.close].every(Number.isFinite) ||
    c.low <= 0 || c.high < Math.max(c.open, c.close) || c.low > Math.min(c.open, c.close)
  )) return { ready: false, samples: 0, wins: 0, losses: 0, winRate: null,
    message: "Se necesitan al menos 55 velas OHLC válidas para la simulación." };
  const ema = (values, period, end) => {
    if (end + 1 < period) return null;
    let value = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
    const k = 2 / (period + 1);
    for (let i = period; i <= end; i++) value += (values[i] - value) * k;
    return value;
  };
  const closes = bars.map(c => c.close);
  const trades = [];
  for (let i = 50; i + expiryBars < bars.length; i++) {
    const fastNow = ema(closes, 10, i), slowNow = ema(closes, 20, i);
    const fastPrev = ema(closes, 10, i - 1), slowPrev = ema(closes, 20, i - 1);
    if (![fastNow, slowNow, fastPrev, slowPrev].every(Number.isFinite)) continue;
    const direction = fastPrev <= slowPrev && fastNow > slowNow ? "CALL"
      : fastPrev >= slowPrev && fastNow < slowNow ? "PUT" : null;
    if (!direction) continue;
    const entry = closes[i], exit = closes[i + expiryBars];
    trades.push({ direction, outcome: direction === "CALL" ? (exit > entry ? "WIN" : exit < entry ? "LOSS" : "DRAW")
      : (exit < entry ? "WIN" : exit > entry ? "LOSS" : "DRAW") });
  }
  const wins = trades.filter(t => t.outcome === "WIN").length;
  const losses = trades.filter(t => t.outcome === "LOSS").length;
  const decided = wins + losses;
  return { ready: true, samples: trades.length, wins, losses,
    draws: trades.length - decided, winRate: decided ? Math.round(wins / decided * 100) : null,
    method: "Cruce EMA 10/20 · entrada al cierre de señal · salida tras " + expiryBars + " vela(s)",
    message: trades.length ? "Simulación histórica descriptiva; no incluye payout, spread, latencia ni reglas del broker."
      : "No se encontraron cruces suficientes en este tramo histórico." };
}
