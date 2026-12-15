function finite(value) { return Number.isFinite(Number(value)); }
function calculateEma(values, period) {
  if (values.length < period) return null;
  const alpha = 2 / (period + 1);
  let value = values.slice(0, period).reduce((sum, item) => sum + item, 0) / period;
  for (const item of values.slice(period)) value += (item - value) * alpha;
  return value;
}
function clamp(value, min = 0, max = 100) { return Math.max(min, Math.min(max, value)); }

function summarizeLocalSample(history, symbol, direction) {
  const rows = (Array.isArray(history) ? history : []).filter(item =>
    item && item.symbol === symbol && item.direction === direction && ["WIN", "LOSS"].includes(item.outcome)
  );
  const wins = rows.filter(item => item.outcome === "WIN").length;
  return {
    samples: rows.length,
    wins,
    losses: rows.length - wins,
    winRate: rows.length ? Math.round(wins / rows.length * 100) : null,
    usable: rows.length >= 12
  };
}

/**
 * Builds a transparent confluence report from already-fetched, closed candles.
 * The score is a technical quality index, NOT a win probability or forecast.
 * It never creates or overrides a trade signal.
 */
export function buildUltraIntelligenceReport({
  candles = [], closes = [], rsi = null, direction = null,
  multiTimeframe = null, quality = null, trapGuard = null,
  history = [], symbol = ""
} = {}) {
  const bars = (Array.isArray(candles) ? candles : []).slice(-30);
  const prices = (Array.isArray(closes) ? closes : []).map(Number);
  const valid = bars.length >= 20 && prices.length >= 20 &&
    bars.every(c => [c.open, c.high, c.low, c.close].every(finite) &&
      Number(c.low) > 0 && Number(c.high) >= Math.max(Number(c.open), Number(c.close)) &&
      Number(c.low) <= Math.min(Number(c.open), Number(c.close))) &&
    prices.every(v => Number.isFinite(v) && v > 0);
  if (!valid) {
    return {
      ready: false, score: null, label: "DATOS INSUFICIENTES",
      notes: ["Cerebro ULTRA: faltan 20 velas OHLC válidas; no se inventa una evaluación."]
    };
  }

  const last = bars.at(-1), prior = bars.slice(0, -1);
  const sign = direction === "CALL" ? 1 : direction === "PUT" ? -1 : 0;
  const changes = prices.slice(-8).slice(1).map((v, i) => v - prices.slice(-8)[i]);
  const aligned = sign ? changes.filter(v => v * sign > 0).length : 0;
  const momentum = changes.length ? aligned / changes.length : 0;

  const sample = prices.slice(-20);
  const path = sample.slice(1).reduce((sum, value, i) => sum + Math.abs(value - sample[i]), 0);
  const efficiency = path > 0 ? Math.abs(sample.at(-1) - sample[0]) / path : 0;
  const signedEfficiency = path > 0 && sign ? ((sample.at(-1) - sample[0]) * sign) / path : 0;

  const ranges = prior.slice(-20).map(c => Number(c.high) - Number(c.low)).filter(v => v > 0).sort((a,b) => a-b);
  const medianRange = ranges.length ? ranges[Math.floor(ranges.length / 2)] : 0;
  const lastRange = Number(last.high) - Number(last.low);
  const volatilityRatio = medianRange > 0 ? lastRange / medianRange : null;

  const body = Math.abs(Number(last.close) - Number(last.open));
  const candleRange = Math.max(lastRange, Number.EPSILON);
  const bodyRatio = body / candleRange;
  const closePosition = (Number(last.close) - Number(last.low)) / candleRange;
  const candleAligned = sign ? (sign > 0 ? closePosition >= 0.65 : closePosition <= 0.35) : false;

  const emaFast = calculateEma(prices, 9);
  const emaSlow = calculateEma(prices, 21);
  const emaDirection = emaFast === null ? 0 : Math.sign(emaFast - emaSlow);
  const emaAligned = sign !== 0 && emaDirection === sign;
  const rsiValue = Number(rsi);
  const rsiAligned = sign !== 0 && Number.isFinite(rsiValue) &&
    (sign > 0 ? rsiValue > 50 && rsiValue < 75 : rsiValue < 50 && rsiValue > 25);

  const mtf = multiTimeframe || {};
  const expected = sign > 0 ? "ALCISTA" : sign < 0 ? "BAJISTA" : null;
  const opposite = sign > 0 ? "BAJISTA" : "ALCISTA";
  const mtfAvailable = ["M5", "M15", "M30"].filter(tf => ["ALCISTA", "BAJISTA", "LATERAL"].includes(mtf[tf]));
  const mtfAligned = expected ? mtfAvailable.filter(tf => mtf[tf] === expected).length : 0;
  const mtfOpposed = expected ? mtfAvailable.filter(tf => mtf[tf] === opposite).length : 0;

  const local = sign ? summarizeLocalSample(history, symbol, direction) : null;
  const components = [
    { name: "impulso", value: momentum * 20 },
    { name: "estructura direccional", value: clamp(signedEfficiency, 0, 1) * 20 },
    { name: "alineación EMA", value: emaAligned ? 15 : 0 },
    { name: "RSI", value: rsiAligned ? 10 : 0 },
    { name: "vela cerrada", value: candleAligned ? 10 : 0 },
    { name: "marcos temporales", value: mtfAvailable.length ? (mtfAligned / mtfAvailable.length) * 15 : 7.5 },
    { name: "volatilidad", value: volatilityRatio === null ? 5 : volatilityRatio > 1.8 ? 0 : volatilityRatio < 0.45 ? 3 : 10 }
  ];
  // Local outcomes are shown separately and deliberately do not boost the score:
  // a small or biased sample must not manufacture confidence.
  const score = Math.round(clamp(components.reduce((sum, item) => sum + item.value, 0)));
  const label = score >= 75 ? "CONFLUENCIA TÉCNICA ALTA"
    : score >= 55 ? "CONFLUENCIA TÉCNICA MEDIA" : "CONFLUENCIA TÉCNICA BAJA";
  const notes = [
    "Índice ULTRA " + score + "/100 · mide confluencia técnica observada; NO es probabilidad de acierto.",
    "Momentum: " + aligned + "/" + changes.length + " cierres recientes a favor · eficiencia direccional " + efficiency.toFixed(2) + ".",
    "Vela cerrada: cuerpo " + Math.round(bodyRatio * 100) + "% del rango · " + (candleAligned ? "cierre acompaña" : "cierre sin confirmación clara") + ".",
    "Volatilidad de la última vela: " + (volatilityRatio === null ? "sin referencia" : volatilityRatio.toFixed(2) + "× la mediana reciente") + ".",
    "Marcos temporales disponibles: " + (mtfAvailable.length ? mtfAvailable.map(tf => tf + " " + mtf[tf]).join(" · ") : "ninguno") +
      (expected ? " · " + mtfAligned + " a favor / " + mtfOpposed + " en contra." : ".")
  ];
  if (local) notes.push("Memoria local " + direction + " en " + (symbol || "este activo") + ": " +
    local.samples + " resultados · " + (local.winRate === null ? "sin tasa" : local.winRate + "% WIN") +
    (local.usable ? " · muestra descriptiva disponible" : " · muestra pequeña; no se usa para elevar confianza") + ".");
  if (quality?.ready && Number.isFinite(Number(quality.adx))) notes.push("Fuerza de tendencia ADX: " + Number(quality.adx).toFixed(1) + ".");
  if (trapGuard?.blocked) notes.push("Centinela antitrampas activo: la señal candidata ya tiene un bloqueo de seguridad.");
  if (mtfOpposed > 0) notes.push("Hay marcos temporales en contra: revisar el contexto antes de considerar la señal.");
  if (volatilityRatio !== null && volatilityRatio > 1.8) notes.push("Vela excepcionalmente amplia: evitar perseguir el movimiento.");
  if (efficiency < 0.14) notes.push("Mercado potencialmente ruidoso/lateral: los movimientos direccionales pueden fallar más.");
  return {
    ready: true, score, label, direction: direction || null, components,
    momentum: Number(momentum.toFixed(2)), efficiency: Number(efficiency.toFixed(2)),
    volatilityRatio: volatilityRatio === null ? null : Number(volatilityRatio.toFixed(2)),
    mtf: { available: mtfAvailable, aligned: mtfAligned, opposed: mtfOpposed },
    local, notes
  };
}
