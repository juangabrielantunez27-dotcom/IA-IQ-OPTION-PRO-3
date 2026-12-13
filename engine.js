export function calculateEMA(values, period) {
  if (!Array.isArray(values) || !Number.isInteger(period) || period < 1 || values.length < period) return null;
  const multiplier = 2 / (period + 1);
  let ema = values.slice(0, period).reduce((sum, value) => sum + value, 0) / period;
  for (const value of values.slice(period)) ema += (value - ema) * multiplier;
  return ema;
}

export function calculateRSI(values, period = 14) {
  if (!Array.isArray(values) || !Number.isInteger(period) || period < 1 || values.length <= period) return null;
  let gains = 0, losses = 0;
  for (let i = 1; i <= period; i++) {
    const change = values[i] - values[i - 1];
    gains += Math.max(change, 0);
    losses += Math.max(-change, 0);
  }
  let averageGain = gains / period, averageLoss = losses / period;
  for (let i = period + 1; i < values.length; i++) {
    const change = values[i] - values[i - 1];
    averageGain = (averageGain * (period - 1) + Math.max(change, 0)) / period;
    averageLoss = (averageLoss * (period - 1) + Math.max(-change, 0)) / period;
  }
  if (averageLoss === 0) return averageGain === 0 ? 50 : 100;
  return 100 - 100 / (1 + averageGain / averageLoss);
}

function splitCSVLine(line) {
  const cells = [];
  let cell = "", quoted = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"' && quoted && line[i + 1] === '"') { cell += '"'; i++; }
    else if (char === '"') quoted = !quoted;
    else if (char === "," && !quoted) { cells.push(cell.trim()); cell = ""; }
    else cell += char;
  }
  if (quoted) throw new Error("El CSV tiene comillas sin cerrar.");
  cells.push(cell.trim());
  return cells;
}

export function parseCandlesCSV(csv) {
  const lines = String(csv).replace(/^\uFEFF/, "").split(/\r?\n/).filter(line => line.trim());
  if (lines.length < 23) throw new Error("Necesitamos al menos 22 velas para calcular EMA 21 y RSI 14.");
  if (lines.length > 5001) throw new Error("El archivo supera el límite de 5.000 velas.");
  const headers = splitCSVLine(lines[0]).map(v => v.toLowerCase());
  const closeIndex = headers.indexOf("close");
  if (closeIndex < 0) throw new Error('No encuentro la columna "close" en el CSV.');
  const timeIndex = headers.findIndex(v => ["timestamp", "time", "date", "datetime"].includes(v));
  let previousTime = -Infinity;
  const closes = lines.slice(1).map((line, i) => {
    const cols = splitCSVLine(line);
    if (cols.length <= closeIndex) throw new Error(`Falta el cierre en la fila ${i + 2}.`);
    const raw = cols[closeIndex].trim();
    if (!raw || (raw.includes(",") && !raw.includes("."))) throw new Error(`El cierre de la fila ${i + 2} no tiene un formato válido; usá punto decimal.`);
    const close = Number(raw);
    if (!Number.isFinite(close) || close <= 0) throw new Error(`El cierre de la fila ${i + 2} debe ser un número mayor que cero.`);
    if (timeIndex >= 0) {
      const rawTime = cols[timeIndex];
      const numericTime = Number(rawTime);
      const time = rawTime && Number.isFinite(numericTime) ? numericTime : Date.parse(rawTime);
      if (!Number.isFinite(time)) throw new Error(`La fecha/hora de la fila ${i + 2} no es válida.`);
      if (time <= previousTime) throw new Error("Las velas deben estar ordenadas de la más antigua a la más reciente, sin fechas repetidas.");
      previousTime = time;
    }
    return close;
  });
  return closes;
}

export function analyze(closes) {
  const ema9 = calculateEMA(closes, 9);
  const ema21 = calculateEMA(closes, 21);
  const rsi = calculateRSI(closes, 14);
  if ([ema9, ema21, rsi].some(v => v === null)) throw new Error("Faltan velas para completar los indicadores.");
  const last = closes.at(-1);
  const bullish = ema9 > ema21 && rsi > 50;
  const bearish = ema9 < ema21 && rsi < 50;
  const alignment = bullish ? (last > ema9 ? 100 : 80) : bearish ? (last < ema9 ? 100 : 80) : 0;
  return { ema9, ema21, rsi, last, bullish, bearish, alignment };
}


export function evaluateSignal(closes) {
  const analysis = analyze(closes);
  const recent = closes.slice(-6);
  const moves = recent.slice(1).map((value, index) => value - recent[index]);
  const averageMove = moves.reduce((sum, move) => sum + Math.abs(move), 0) / Math.max(moves.length, 1);
  const candidate = analysis.bullish ? "CALL" : analysis.bearish ? "PUT" : null;
  const direction = candidate === "CALL" ? 1 : candidate === "PUT" ? -1 : 0;
  const alignedMoves = direction ? moves.filter(move => move * direction > 0).length : 0;
  const momentumRatio = alignedMoves / Math.max(moves.length, 1);
  const emaGapRatio = averageMove > 0 ? Math.abs(analysis.ema9 - analysis.ema21) / averageMove : 0;
  const priceDistance = direction ? (analysis.last - analysis.ema9) * direction : 0;
  const rsiDistance = candidate === "CALL" ? analysis.rsi - 50 : candidate === "PUT" ? 50 - analysis.rsi : 0;

  const emaScore = Math.min(1, emaGapRatio / 0.5) * 25;
  const rsiScore = Math.max(0, Math.min(1, rsiDistance / 15)) * 25;
  const priceScore = averageMove > 0 ? Math.max(0, Math.min(1, priceDistance / averageMove)) * 20 : 0;
  const momentumScore = momentumRatio * 30;
  const technicalStrength = Math.round(emaScore + rsiScore + priceScore + momentumScore);

  const reasons = [];
  if (!candidate) reasons.push("EMA y RSI no apuntan en la misma dirección");
  if (candidate === "CALL" && analysis.rsi < 54) reasons.push("RSI sin fuerza alcista suficiente");
  if (candidate === "PUT" && analysis.rsi > 46) reasons.push("RSI sin fuerza bajista suficiente");
  if (candidate === "CALL" && analysis.rsi >= 70) reasons.push("RSI muy alto: posible sobrecompra");
  if (candidate === "PUT" && analysis.rsi <= 30) reasons.push("RSI muy bajo: posible sobreventa");
  if (direction && priceDistance <= 0) reasons.push("El cierre no confirma la dirección frente a EMA 9");
  if (direction && alignedMoves < 3) reasons.push("Momentum reciente poco consistente");
  if (direction && emaGapRatio < 0.08) reasons.push("EMA 9 y EMA 21 demasiado juntas");
  if (direction && technicalStrength < 65) reasons.push("Puntaje técnico inferior al mínimo de 65/100");

  const signal = candidate && reasons.length === 0 ? candidate : null;
  const confirmations = signal
    ? ["EMA 9/21 alineadas", "RSI " + analysis.rsi.toFixed(1), alignedMoves + " de " + moves.length + " movimientos a favor", "Precio del lado correcto de EMA 9"]
    : reasons;
  return { ...analysis, signal, technicalStrength, confirmations, alignedMoves, totalMoves: moves.length };
}
