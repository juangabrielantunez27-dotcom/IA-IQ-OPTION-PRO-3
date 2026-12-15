export function calculateEMA(values, period) {
  if (!Array.isArray(values) || !Number.isInteger(period) || period < 1 || values.length < period) return null;
  const numbers = values.map(Number);
  if (numbers.some(value => !Number.isFinite(value))) return null;
  const multiplier = 2 / (period + 1);
  let ema = numbers.slice(0, period).reduce((sum, value) => sum + value, 0) / period;
  for (const value of numbers.slice(period)) ema += (value - ema) * multiplier;
  return ema;
}

export function calculateRSI(values, period = 14) {
  if (!Array.isArray(values) || !Number.isInteger(period) || period < 1 || values.length <= period) return null;
  values = values.map(Number);
  if (values.some(value => !Number.isFinite(value))) return null;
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
  if (lines.length < 23) throw new Error("Necesitamos al menos 22 velas para calcular EMA 20 y RSI 14.");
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
  if (!Array.isArray(closes) || closes.length < 20) throw new Error("Se necesitan al menos 20 cierres para calcular EMA 20 y RSI 14.");
  const prices = closes.map(Number);
  if (prices.some(value => !Number.isFinite(value) || value <= 0)) throw new Error("Los cierres deben ser números finitos mayores que cero.");
  closes = prices;
  const ema10 = calculateEMA(closes, 10);
  const ema20 = calculateEMA(closes, 20);
  const rsi = calculateRSI(closes, 14);
  if ([ema10, ema20, rsi].some(v => v === null)) throw new Error("Faltan velas para completar los indicadores.");
  const last = closes.at(-1);
  const bullish = ema10 > ema20 && rsi > 50;
  const bearish = ema10 < ema20 && rsi < 50;
  const alignment = bullish ? (last > ema10 ? 100 : 80) : bearish ? (last < ema10 ? 100 : 80) : 0;
  return { ema10, ema20, rsi, last, bullish, bearish, alignment };
}


function evaluateImpulse(closes, analysis) {
  const recent = closes.slice(-6);
  const moves = recent.slice(1).map((value, index) => value - recent[index]);
  const averageMove = moves.reduce((sum, move) => sum + Math.abs(move), 0) / Math.max(moves.length, 1);
  const candidate = analysis.bullish ? "CALL" : analysis.bearish ? "PUT" : null;
  const direction = candidate === "CALL" ? 1 : candidate === "PUT" ? -1 : 0;
  const alignedMoves = direction ? moves.filter(move => move * direction > 0).length : 0;
  const momentumRatio = alignedMoves / Math.max(moves.length, 1);
  const emaGapRatio = averageMove > 0 ? Math.abs(analysis.ema10 - analysis.ema20) / averageMove : 0;
  const priceDistance = direction ? (analysis.last - analysis.ema10) * direction : 0;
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
  if (direction && priceDistance <= 0) reasons.push("El cierre no confirma la dirección frente a EMA 10");
  if (direction && alignedMoves < 3) reasons.push("Momentum reciente poco consistente");
  if (direction && emaGapRatio < 0.08) reasons.push("EMA 10 y EMA 20 demasiado juntas");
  if (direction && technicalStrength < 65) reasons.push("Puntaje técnico inferior al mínimo de 65/100");
  const signal = candidate && reasons.length === 0 ? candidate : null;
  // Oportunidad temprana: permite avisar antes del consenso completo,
  // pero exige dirección EMA/RSI, fuerza técnica mínima y algo de momentum.
  const opportunity = !signal && candidate && technicalStrength >= 50 &&
    alignedMoves >= 2 && (candidate === "CALL" ? analysis.rsi < 70 : analysis.rsi > 30)
      ? candidate : null;
  const confirmations = signal
    ? ["EMA 10/21 alineadas", "RSI " + analysis.rsi.toFixed(1), alignedMoves + " de " + moves.length + " movimientos a favor", "Precio del lado correcto de EMA 10"]
    : opportunity
      ? ["Preparación temprana: EMA 10/21 y RSI apuntan a " + opportunity, alignedMoves + " de " + moves.length + " movimientos recientes acompañan", "Fuerza técnica " + technicalStrength + "/100; falta completar confirmaciones"]
      : reasons;
  return { ...analysis, signal, opportunity, technicalStrength, confirmations, alignedMoves, totalMoves: moves.length, mode: "impulso" };
}

function evaluateReversal(closes, analysis) {
  const recent = closes.slice(-12);
  const last = recent.at(-1), previous = recent.at(-2), beforePrevious = recent.at(-3);
  const low = Math.min(...recent), high = Math.max(...recent), range = high - low || 1;
  const distanceToLow = (last - low) / range;
  const distanceToHigh = (high - last) / range;
  const bullishTurn = last > previous && previous > beforePrevious;
  const bearishTurn = last < previous && previous < beforePrevious;
  const callCandidate = analysis.rsi <= 45 && bullishTurn && distanceToLow <= 0.4;
  const putCandidate = analysis.rsi >= 55 && bearishTurn && distanceToHigh <= 0.4;
  const candidate = callCandidate ? "CALL" : putCandidate ? "PUT" : null;
  const proximity = candidate === "CALL" ? 1 - distanceToLow : candidate === "PUT" ? 1 - distanceToHigh : 0;
  const rsiEdge = candidate === "CALL" ? 45 - analysis.rsi : candidate === "PUT" ? analysis.rsi - 55 : 0;
  const technicalStrength = candidate ? Math.min(100, Math.round(45 + rsiEdge * 1.1 + proximity * 20)) : 0;
  const signal = candidate && technicalStrength >= 65 ? candidate : null;
  const opportunity = !signal && candidate && technicalStrength >= 55 ? candidate : null;
  const confirmations = signal
    ? [candidate === "CALL" ? "Rebote desde la zona baja del rango" : "Rechazo desde la zona alta del rango", "Dos cierres consecutivos giran la dirección", "RSI " + analysis.rsi.toFixed(1) + " acompaña la posible reversión"]
    : opportunity
      ? ["Posible giro temprano desde un extremo del rango", "Dos cierres consecutivos muestran cambio de dirección", "RSI " + analysis.rsi.toFixed(1) + "; falta fuerza para confirmación completa"]
      : ["No se confirmó un giro desde un extremo del rango", "Se necesitan cierres consecutivos en la nueva dirección", "RSI actual: " + analysis.rsi.toFixed(1)];
  return { ...analysis, signal, opportunity, technicalStrength, confirmations, mode: "reversion" };
}

function evaluateBreakout(closes, analysis, candles = []) {
  const usableCandles = Array.isArray(candles)
    ? candles.slice(-13, -1).filter(c => {
        const high=Number(c.high??c.close),low=Number(c.low??c.close);
        return Number.isFinite(high)&&Number.isFinite(low)&&high>=low&&low>0;
      })
    : [];
  const priorValues = closes.slice(-13, -1);
  const rangeHigh = usableCandles.length >= 9
    ? Math.max(...usableCandles.map(c => Number(c.high ?? c.close)))
    : Math.max(...priorValues);
  const rangeLow = usableCandles.length >= 9
    ? Math.min(...usableCandles.map(c => Number(c.low ?? c.close)))
    : Math.min(...priorValues);
  const last = closes.at(-1), previous = closes.at(-2);
  const callBreak = last > rangeHigh && previous <= rangeHigh && analysis.rsi > 50;
  const putBreak = last < rangeLow && previous >= rangeLow && analysis.rsi < 50;
  const candidate = callBreak ? "CALL" : putBreak ? "PUT" : null;
  const averageMove = closes.slice(-7).slice(1).reduce((sum, value, index, arr) => sum + Math.abs(value - closes.slice(-7)[index]), 0) / 6;
  const excess = candidate === "CALL" ? last - rangeHigh : candidate === "PUT" ? rangeLow - last : 0;
  const extension = averageMove > 0 ? excess / averageMove : 0;
  const rsiSupport = candidate === "CALL" ? analysis.rsi - 50 : candidate === "PUT" ? 50 - analysis.rsi : 0;
  const technicalStrength = candidate ? Math.min(100, Math.round(65 + Math.min(20, extension * 8) + Math.min(15, rsiSupport * 0.6))) : 0;
  const signal = candidate && technicalStrength >= 65 ? candidate : null;
  const confirmations = signal
    ? ["Cierre fuera del rango reciente", candidate === "CALL" ? "Ruptura por encima de la resistencia cercana" : "Ruptura por debajo del soporte cercano", "RSI " + analysis.rsi.toFixed(1) + " acompaña la dirección"]
    : ["No se confirmó un cierre fuera del rango reciente", "Se espera una ruptura real, no solo un toque del nivel", "RSI actual: " + analysis.rsi.toFixed(1)];
  return { ...analysis, signal, technicalStrength, confirmations, rangeHigh, rangeLow, mode: "ruptura" };
}

export function evaluateSignal(closes, mode = "impulso", candles = []) {
  if (!Array.isArray(closes) || closes.length < 20) throw new Error("Se necesitan al menos 20 cierres para analizar.");
  if (closes.some(value => !Number.isFinite(Number(value)) || Number(value) <= 0)) throw new Error("Los cierres recibidos no son válidos.");
  closes = closes.map(Number);
  if (Array.isArray(mode)) {
    const selected = [...new Set(mode)].filter(item => ["impulso", "reversion", "ruptura", "auto"].includes(item));
    if (!selected.length) throw new Error("Seleccioná al menos una estrategia.");
    const concreteModes = selected.filter(item => item !== "auto");
    if (!concreteModes.length) return evaluateSignal(closes, "auto", candles);
    if (concreteModes.length === 1 && selected.length === 1) return evaluateSignal(closes, concreteModes[0], candles);
    const analysis = analyze(closes);
    const results = concreteModes.map(item => item === "impulso"
      ? evaluateImpulse(closes, analysis)
      : item === "reversion"
        ? evaluateReversal(closes, analysis)
        : evaluateBreakout(closes, analysis, candles));
    const calls = results.filter(result => result.signal === "CALL");
    const puts = results.filter(result => result.signal === "PUT");
    const earlyCalls = results.filter(result => result.opportunity === "CALL");
    const earlyPuts = results.filter(result => result.opportunity === "PUT");
    const consensus = calls.length >= 2 ? calls : puts.length >= 2 ? puts : [];
    const signal = consensus.length >= 2 ? consensus[0].signal : null;
    const callSupport = calls.length + earlyCalls.length;
    const putSupport = puts.length + earlyPuts.length;
    const opportunity = !signal && callSupport > putSupport && callSupport >= 1 ? "CALL"
      : !signal && putSupport > callSupport && putSupport >= 1 ? "PUT" : null;
    const strengthGroup = consensus.length ? consensus : opportunity
      ? results.filter(result => result.signal === opportunity || result.opportunity === opportunity) : [];
    const technicalStrength = strengthGroup.length
      ? Math.round(strengthGroup.reduce((sum, result) => sum + result.technicalStrength, 0) / strengthGroup.length)
      : 0;
    const confirmations = results.map(result => result.mode.toUpperCase() + ": " + (result.signal || "sin confirmación"));
    confirmations.push(signal
      ? "Confirmación fuerte: coinciden " + consensus.length + " estrategias a favor de " + signal
      : opportunity
        ? "Oportunidad temprana: " + opportunity + " detectada por " + strengthGroup.length + " estrategia(s); todavía falta consenso completo."
        : "Sin dirección clara: las estrategias no coinciden.");
    if (selected.includes("auto")) confirmations.push("AUTO acompaña el análisis combinado sin duplicar el voto de las estrategias.");
    return { ...analysis, signal, opportunity, technicalStrength, confirmations, strategies: results, mode: "combinado" };
  }
  const analysis = analyze(closes);
  if (mode === "impulso") return evaluateImpulse(closes, analysis);
  if (mode === "reversion") return evaluateReversal(closes, analysis);
  if (mode === "ruptura") return evaluateBreakout(closes, analysis, candles);
  if (mode === "auto") {
    const results = [
      evaluateImpulse(closes, analysis),
      evaluateReversal(closes, analysis),
      evaluateBreakout(closes, analysis, candles)
    ];
    const calls = results.filter(result => result.signal === "CALL");
    const puts = results.filter(result => result.signal === "PUT");
    const earlyCalls = results.filter(result => result.opportunity === "CALL");
    const earlyPuts = results.filter(result => result.opportunity === "PUT");
    const consensus = calls.length >= 2 ? calls : puts.length >= 2 ? puts : [];
    const signal = consensus.length >= 2 ? consensus[0].signal : null;
    const callSupport = calls.length + earlyCalls.length;
    const putSupport = puts.length + earlyPuts.length;
    const opportunity = !signal && callSupport > putSupport && callSupport >= 1 ? "CALL"
      : !signal && putSupport > callSupport && putSupport >= 1 ? "PUT" : null;
    const strengthGroup = consensus.length ? consensus : opportunity
      ? results.filter(result => result.signal === opportunity || result.opportunity === opportunity) : [];
    const technicalStrength = strengthGroup.length
      ? Math.round(strengthGroup.reduce((sum, result) => sum + result.technicalStrength, 0) / strengthGroup.length)
      : 0;
    const confirmations = results.map(result => {
      const label = result.mode === "impulso" ? "Impulso" : result.mode === "reversion" ? "Reversión" : "Ruptura";
      return label + ": " + (result.signal || "sin confirmación");
    });
    confirmations.push(signal
      ? "Confirmación fuerte: coinciden " + consensus.length + " estrategias a favor de " + signal
      : opportunity
        ? "Oportunidad temprana: " + opportunity + " detectada por " + strengthGroup.length + " estrategia(s); todavía falta consenso completo."
        : "AUTO no encuentra todavía una dirección clara.");
    return { ...analysis, signal, opportunity, technicalStrength, confirmations, strategies: results, mode: "auto" };
  }
  throw new Error("Modalidad de análisis no válida.");
}
