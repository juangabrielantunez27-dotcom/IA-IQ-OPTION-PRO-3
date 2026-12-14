import test from "node:test";
import assert from "node:assert/strict";
import { calculateEMA, calculateRSI, parseCandlesCSV, analyze, evaluateSignal } from "../engine.js";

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
  if (data.alignment === 100) assert.ok((data.bullish && data.last > data.ema9) || (data.bearish && data.last < data.ema9));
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
