export function calibrateScoreThreshold(history, symbol, direction) {
  const rows = (Array.isArray(history) ? history : []).filter(item =>
    item && item.symbol === symbol && item.direction === direction && ["WIN", "LOSS"].includes(item.outcome)
  );
  const wins = rows.filter(item => item.outcome === "WIN").length;
  const rate = rows.length ? wins / rows.length : null;
  // Keep the baseline at 4/6. Only tighten after a meaningful local sample;
  // never loosen the gate below its configured minimum.
  const threshold = rows.length >= 30 && rate < 0.45 ? 5 : 4;
  return {
    threshold,
    samples: rows.length,
    wins,
    losses: rows.length - wins,
    winRate: rate === null ? null : Math.round(rate * 100),
    calibrated: rows.length >= 30,
    note: rows.length < 30
      ? "Muestra insuficiente: se conserva el umbral base 4/6."
      : threshold === 5
        ? "Muestra local débil: se eleva el filtro a 5/6 para esta combinación."
        : "Muestra local sin motivo para endurecer el filtro; se conserva 4/6."
  };
}

export function analyzeAdditionalIntelligence(candles, closes, rsiValue, history = [], symbol = "", direction = null) {
  const bars = (Array.isArray(candles) ? candles : []).slice(-30).map(c => ({
    open: Number(c.open), high: Number(c.high), low: Number(c.low), close: Number(c.close)
  }));
  const valid = bars.length >= 20 && bars.every(c =>
    [c.open, c.high, c.low, c.close].every(Number.isFinite) &&
    c.low > 0 && c.high >= Math.max(c.open, c.close) && c.low <= Math.min(c.open, c.close)
  );
  const calibration = {
    CALL: calibrateScoreThreshold(history, symbol, "CALL"),
    PUT: calibrateScoreThreshold(history, symbol, "PUT")
  };
  if (!valid || !Array.isArray(closes) || closes.length < 20) {
    return {
      ready: false, blockers: [], notes: ["Inteligencia adicional: datos insuficientes; no se agregan bloqueos por datos ausentes."],
      zones: "NO DISPONIBLES", retest: "NO DISPONIBLE", trendShift: "NO DISPONIBLE",
      volatility: "NO DISPONIBLE", rejection: "NO DISPONIBLE", regime: "NO DISPONIBLE", calibration
    };
  }

  const last = bars.at(-1), prior = bars.slice(-21, -1);
  const ranges = prior.map(c => c.high - c.low).filter(v => v > 0).sort((a, b) => a - b);
  const medianRange = ranges[Math.floor(ranges.length / 2)] || 0;
  const resistance = Math.max(...prior.map(c => c.high));
  const support = Math.min(...prior.map(c => c.low));
  const buffer = Math.max(medianRange * 0.3, Math.abs(last.close) * 0.000001);
  const nearResistance = resistance - last.close >= 0 && resistance - last.close <= buffer;
  const nearSupport = last.close - support >= 0 && last.close - support <= buffer;
  const zones = nearResistance ? "CERCA DE RESISTENCIA" : nearSupport ? "CERCA DE SOPORTE" : "SIN ZONA CRÍTICA INMEDIATA";

  const older = bars.slice(-8, -4), recent = bars.slice(-4);
  const oldMove = older.length ? older.at(-1).close - older[0].close : 0;
  const recentMove = recent.at(-1).close - recent[0].close;
  const recentAgainst = recent.slice(1).filter((c, i) => direction === "CALL"
    ? c.close < recent[i].close : direction === "PUT" ? c.close > recent[i].close : false).length;
  const trendShift = oldMove > 0 && recentMove < 0 && recentAgainst >= 2
    ? "POSIBLE GIRO BAJISTA" : oldMove < 0 && recentMove > 0 && recentAgainst >= 2
      ? "POSIBLE GIRO ALCISTA" : "SIN GIRO CORTO CLARO";

  const beforeLast = bars.at(-2);
  const breakoutHigh = Math.max(...bars.slice(-14, -2).map(c => c.high));
  const breakoutLow = Math.min(...bars.slice(-14, -2).map(c => c.low));
  const bullishRetest = beforeLast.close > breakoutHigh && last.low <= breakoutHigh && last.close > breakoutHigh;
  const bearishRetest = beforeLast.close < breakoutLow && last.high >= breakoutLow && last.close < breakoutLow;
  const retest = bullishRetest ? "RETESTEO ALCISTA CONFIRMADO" : bearishRetest
    ? "RETESTEO BAJISTA CONFIRMADO" : "SIN RETESTEO CONFIRMADO";

  const range = last.high - last.low;
  const body = Math.abs(last.close - last.open);
  const upper = last.high - Math.max(last.open, last.close);
  const lower = Math.min(last.open, last.close) - last.low;
  const rejection = range > 0 && upper / range >= 0.55 ? "RECHAZO DE PRECIOS ALTOS"
    : range > 0 && lower / range >= 0.55 ? "RECHAZO DE PRECIOS BAJOS" : "SIN RECHAZO DOMINANTE";
  const volatility = medianRange > 0 && range >= medianRange * 1.8 && body / Math.max(range, Number.EPSILON) >= 0.65
    ? "CHOQUE DE VOLATILIDAD" : medianRange > 0 && range < medianRange * 0.55
      ? "CONTRACCIÓN" : "NORMAL";

  const sample = closes.slice(-20).map(Number);
  const path = sample.slice(1).reduce((sum, value, i) => sum + Math.abs(value - sample[i]), 0);
  const efficiency = path > 0 ? Math.abs(sample.at(-1) - sample[0]) / path : 0;
  const regime = efficiency < 0.14 ? "RUIDOSO / LATERAL" : efficiency > 0.32 ? "DIRECCIONAL" : "TRANSICIÓN";

  const blockers = [], notes = [];
  if (direction === "CALL" && nearResistance) blockers.push("Precio demasiado cerca de resistencia: evitar compra contra una zona inmediata.");
  if (direction === "PUT" && nearSupport) blockers.push("Precio demasiado cerca de soporte: evitar venta contra una zona inmediata.");
  if (direction && volatility === "CHOQUE DE VOLATILIDAD") blockers.push("Choque de volatilidad: no perseguir una vela excepcional; esperar estabilización y retesteo.");
  if (direction === "CALL" && trendShift === "POSIBLE GIRO BAJISTA") blockers.push("Posible giro bajista de corto plazo contra la compra.");
  if (direction === "PUT" && trendShift === "POSIBLE GIRO ALCISTA") blockers.push("Posible giro alcista de corto plazo contra la venta.");
  if (direction === "CALL" && rejection === "RECHAZO DE PRECIOS ALTOS") notes.push("Mecha superior dominante: posible rechazo vendedor; revisar junto al centinela.");
  if (direction === "PUT" && rejection === "RECHAZO DE PRECIOS BAJOS") notes.push("Mecha inferior dominante: posible rechazo comprador; revisar junto al centinela.");
  if (retest !== "SIN RETESTEO CONFIRMADO") notes.push(retest + ": el nivel roto fue probado y el cierre se mantuvo del lado de la ruptura; no garantiza continuidad.");
  if (zones !== "SIN ZONA CRÍTICA INMEDIATA") notes.push(zones + ": zona aproximada calculada con máximos/mínimos recientes.");
  notes.push("Régimen de mercado: " + regime + " · eficiencia direccional " + efficiency.toFixed(2) + ".");
  notes.push("Calibración local COMPRA " + calibration.CALL.threshold + "/6 (" + calibration.CALL.samples + " resultados) · VENTA " + calibration.PUT.threshold + "/6 (" + calibration.PUT.samples + " resultados). " + (direction ? calibration[direction].note : "Se conserva el filtro base hasta reunir muestra suficiente."));
  return {
    ready: true, blockers, notes, zones, resistance, support, retest, trendShift,
    volatility, rejection, regime, efficiency, calibration,
    rsi: Number.isFinite(Number(rsiValue)) ? Number(rsiValue) : null
  };
}
