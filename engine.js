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
