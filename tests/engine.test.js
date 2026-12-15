import test from "node:test";
import assert from "node:assert/strict";
import { calculateEMA, calculateRSI, parseCandlesCSV, analyze, evaluateSignal } from "../engine.js";
import { analyzeAdditionalIntelligence, calibrateScoreThreshold } from "../intelligence.js";

test("EMA devuelve null cuando faltan datos", () => {
  assert.equal(calculateEMA([1, 2], 3), null);
});

test("EMA calcula el promedio inicial cuando hay exactamente el período", () => {
  assert.equal(calculateEMA([2, 4, 6], 3), 4);
});

test("RSI identifica una secuencia de subidas", () => {
  assert.equal(calculateRSI(Array.from({ length: 16 }, (_, i) => 100 + i)), 100);
});

test("RSI devuelve 50 en una serie plana", () => {
  assert.equal(calculateRSI(Array(16).fill(10)), 50);
});

test("CSV acepta cierres y fechas ordenadas", () => {
  const rows = ["timestamp,close", ...Array.from({ length: 22 }, (_, i) => `${i + 1},${100 + i}`)];
  assert.equal(parseCandlesCSV(rows.join("\n")).length, 22);
});

test("CSV rechaza fechas repetidas o fuera de orden", () => {
  const rows = ["timestamp,close", ...Array.from({ length: 22 }, (_, i) => `${i === 4 ? 4 : i + 1},${100 + i}`)];
  assert.throws(() => parseCandlesCSV(rows.join("\n")), /ordenadas/);
});

test("CSV rechaza cierres no positivos", () => {
  const rows = ["close", ...Array.from({ length: 22 }, (_, i) => i === 3 ? "0" : String(100 + i))];
  assert.throws(() => parseCandlesCSV(rows.join("\n")), /mayor que cero/);
});

test("análisis nunca llama señal completa si no se cumplen todos los filtros", () => {
  const data = analyze(Array.from({ length: 30 }, (_, i) => 100 + Math.sin(i) * 0.1));
  assert.ok([0, 80, 100].includes(data.alignment));
  if (data.alignment === 100) assert.ok((data.bullish && data.last > data.ema10) || (data.bearish && data.last < data.ema10));
});


test("el filtro avanzado evita señales en mercado lateral", () => {
  const result = evaluateSignal(Array(40).fill(1.08));
  assert.equal(result.signal, null);
  assert.ok(result.confirmations.some(reason => reason.includes("EMA y RSI")));
});

test("el filtro avanzado evita perseguir un movimiento sobrecomprado", () => {
  const rising = Array.from({ length: 40 }, (_, i) => 1.08 + i * 0.0001);
  const result = evaluateSignal(rising);
  assert.equal(result.signal, null);
  assert.ok(result.confirmations.some(reason => reason.includes("sobrecompra")));
});


test("las cuatro modalidades están disponibles y no inventan señales en un mercado lateral", () => {
  const flat = Array(40).fill(1.08);
  for (const mode of ["impulso", "reversion", "ruptura", "auto"]) {
    const result = evaluateSignal(flat, mode, []);
    assert.equal(result.mode, mode);
    assert.equal(result.signal, null);
  }
});

test("el motor rechaza una modalidad desconocida", () => {
  assert.throws(() => evaluateSignal(Array.from({ length: 30 }, (_, i) => 1 + i * 0.001), "exclusivo"), /Modalidad/);
});


test("el motor rechaza cierres no finitos o no positivos", () => {
  assert.throws(() => evaluateSignal([1, 2, ...Array(19).fill(Number.NaN)]), /no son válidos/);
  assert.throws(() => evaluateSignal(Array(21).fill(0)), /no son válidos/);
});

test("EMA y RSI no propagan valores no finitos", () => {
  assert.equal(calculateEMA([1, 2, Number.NaN], 2), null);
  assert.equal(calculateRSI([1, 2, 3, Number.POSITIVE_INFINITY], 2), null);
});

test("el motor exige suficientes cierres para un análisis completo", () => {
  assert.throws(() => evaluateSignal([1, 2, 3]), /al menos 20 cierres/);
});

test("la ruptura ignora rangos OHLC malformados y usa cierres válidos", () => {
  const closes = Array.from({ length: 30 }, (_, i) => 1 + i * 0.00001);
  const malformed = Array.from({ length: 12 }, () => ({ high: NaN, low: -1, close: NaN }));
  const result = evaluateSignal(closes, "ruptura", malformed);
  assert.equal(result.mode, "ruptura");
  assert.ok(Number.isFinite(result.technicalStrength));
});


test("la calibración conserva 4/6 con menos de 30 resultados", () => {
  const history = Array.from({ length: 20 }, (_, i) => ({ symbol: "EUR/USD", direction: "CALL", outcome: i < 4 ? "WIN" : "LOSS" }));
  const result = calibrateScoreThreshold(history, "EUR/USD", "CALL");
  assert.equal(result.threshold, 4);
  assert.equal(result.calibrated, false);
});

test("la calibración solo endurece a 5/6 con 30 resultados y tasa menor al 45%", () => {
  const weak = Array.from({ length: 30 }, (_, i) => ({ symbol: "EUR/USD", direction: "CALL", outcome: i < 12 ? "WIN" : "LOSS" }));
  const strong = Array.from({ length: 30 }, (_, i) => ({ symbol: "EUR/USD", direction: "PUT", outcome: i < 20 ? "WIN" : "LOSS" }));
  assert.equal(calibrateScoreThreshold(weak, "EUR/USD", "CALL").threshold, 5);
  assert.equal(calibrateScoreThreshold(strong, "EUR/USD", "PUT").threshold, 4);
});

test("la inteligencia adicional detecta proximidad a resistencia y bloquea compra tardía", () => {
  const candles = Array.from({ length: 19 }, (_, i) => ({
    open: 100.3, high: 101, low: 100.1, close: 100.5
  }));
  candles.push({ open: 100.92, high: 101.05, low: 100.9, close: 100.95 });
  const result = analyzeAdditionalIntelligence(candles, candles.map(c => c.close), 58, [], "EUR/USD", "CALL");
  assert.equal(result.zones, "CERCA DE RESISTENCIA");
  assert.ok(result.blockers.some(message => message.includes("resistencia")));
});

test("la inteligencia adicional marca una vela de volatilidad excepcional", () => {
  const candles = Array.from({ length: 19 }, () => ({ open: 100.2, high: 100.4, low: 100.2, close: 100.3 }));
  candles.push({ open: 100.3, high: 101.2, low: 100.25, close: 101.1 });
  const result = analyzeAdditionalIntelligence(candles, candles.map(c => c.close), 62, [], "EUR/USD", "CALL");
  assert.equal(result.volatility, "CHOQUE DE VOLATILIDAD");
  assert.ok(result.blockers.some(message => message.includes("volatilidad")));
});

test("la inteligencia adicional no inventa bloqueos si faltan velas válidas", () => {
  const result = analyzeAdditionalIntelligence([], [], 50, [], "EUR/USD", "CALL");
  assert.equal(result.ready, false);
  assert.deepEqual(result.blockers, []);
});


test("la inteligencia adicional reconoce un retesteo que sostiene el nivel roto", () => {
  const candles = Array.from({ length: 18 }, () => ({ open: 100.3, high: 101, low: 100.1, close: 100.5 }));
  candles.push({ open: 100.8, high: 101.4, low: 100.4, close: 101.3 });
  candles.push({ open: 101.1, high: 101.35, low: 100.95, close: 101.2 });
  const result = analyzeAdditionalIntelligence(candles, candles.map(c => c.close), 58, [], "EUR/USD", null);
  assert.equal(result.retest, "RETESTEO ALCISTA CONFIRMADO");
});

test("la inteligencia adicional detecta un posible giro contra la compra", () => {
  const candles = [
    ...Array.from({ length: 16 }, (_, i) => ({ open: 100 + i * 0.1, high: 100.2 + i * 0.1, low: 99.9 + i * 0.1, close: 100.1 + i * 0.1 })),
    { open: 101.6, high: 101.7, low: 101.2, close: 101.3 },
    { open: 101.3, high: 101.4, low: 100.9, close: 101.0 },
    { open: 101.0, high: 101.1, low: 100.6, close: 100.7 },
    { open: 100.7, high: 100.8, low: 100.3, close: 100.4 }
  ];
  const result = analyzeAdditionalIntelligence(candles, candles.map(c => c.close), 45, [], "EUR/USD", "CALL");
  assert.equal(result.trendShift, "POSIBLE GIRO BAJISTA");
  assert.ok(result.blockers.some(message => message.includes("giro bajista")));
});


import { summarizePerformance, assessLossStreak, getSignalExpiry, backtestEmaCross } from "../intelligence-lab.js";

test("estadísticas separan resultados por activo y dirección", () => {
  const report = summarizePerformance([
    { symbol: "EUR/USD", direction: "CALL", outcome: "WIN" },
    { symbol: "EUR/USD", direction: "PUT", outcome: "LOSS" },
    { symbol: "GBP/USD", direction: "CALL", outcome: "WIN" }
  ]);
  assert.equal(report.overall.samples, 3);
  assert.equal(report.byAsset["EUR/USD"].samples, 2);
  assert.equal(report.byDirection.CALL.winRate, 100);
  assert.equal(report.byDirection.PUT.winRate, 0);
});

test("la disciplina detecta rachas de pérdidas recientes", () => {
  assert.equal(assessLossStreak([{outcome:"LOSS"},{outcome:"LOSS"},{outcome:"LOSS"}]).level, "PAUSA RECOMENDADA");
  assert.equal(assessLossStreak([{outcome:"WIN"},{outcome:"LOSS"}]).consecutiveLosses, 0);
});

test("la vigencia de señal vence al cierre de la siguiente vela M1", () => {
  const lastClose = 120000;
  assert.equal(getSignalExpiry(lastClose, 121000), 240000);
  assert.equal(getSignalExpiry(lastClose, 250000), null);
});

test("backtest requiere suficientes velas OHLC válidas", () => {
  assert.equal(backtestEmaCross(Array(30).fill({open:1,high:1,low:1,close:1})).ready, false);
});


import { buildUltraIntelligenceReport } from "../ultra-intelligence.js";

test("cerebro ULTRA calcula confluencia técnica sin llamarla probabilidad", () => {
  const candles = Array.from({ length: 30 }, (_, i) => {
    const close = 100 + i * 0.12 + Math.sin(i) * 0.025;
    const open = close - 0.035;
    return { open, high: close + 0.04, low: open - 0.025, close };
  });
  const history = Array.from({ length: 12 }, (_, i) => ({
    symbol: "EUR/USD", direction: "CALL", outcome: i < 8 ? "WIN" : "LOSS"
  }));
  const report = buildUltraIntelligenceReport({
    candles, closes: candles.map(c => c.close), rsi: 58, direction: "CALL",
    multiTimeframe: { M5: "ALCISTA", M15: "ALCISTA", M30: "LATERAL" },
    history, symbol: "EUR/USD"
  });
  assert.equal(report.ready, true);
  assert.ok(report.score >= 0 && report.score <= 100);
  assert.equal(report.local.samples, 12);
  assert.equal(report.local.usable, true);
  assert.equal(report.mtf.aligned, 2);
  assert.ok(report.notes.some(note => note.includes("NO es probabilidad")));
});

test("cerebro ULTRA no inventa puntuaciones con datos insuficientes", () => {
  const report = buildUltraIntelligenceReport({ candles: [], closes: [] });
  assert.equal(report.ready, false);
  assert.equal(report.score, null);
  assert.equal(report.label, "DATOS INSUFICIENTES");
});
