const STORAGE_KEY = "ia-iq-option-pro-3-results";
const $ = (id) => document.getElementById(id);

function loadResults() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return value && Number.isInteger(value.wins) && Number.isInteger(value.losses)
      ? value : { wins: 0, losses: 0 };
  } catch { return { wins: 0, losses: 0 }; }
}
let results = loadResults();

function renderResults() {
  $("wins").textContent = results.wins;
  $("losses").textContent = results.losses;
  const total = results.wins + results.losses;
  $("winrate").textContent = total ? `${Math.round(results.wins / total * 100)}%` : "—";
  localStorage.setItem(STORAGE_KEY, JSON.stringify(results));
}
$("win-btn").addEventListener("click", () => { results.wins += 1; renderResults(); });
$("loss-btn").addEventListener("click", () => { results.losses += 1; renderResults(); });
$("tf").addEventListener("change", (event) => { $("timeframe").textContent = event.target.value; });
$("pair").addEventListener("input", (event) => { event.target.value = event.target.value.toUpperCase(); });

function calculateEMA(values, period) {
  if (!Array.isArray(values) || values.length < period) return null;
  const multiplier = 2 / (period + 1);
  let ema = values.slice(0, period).reduce((sum, value) => sum + value, 0) / period;
  for (const value of values.slice(period)) ema = (value - ema) * multiplier + ema;
  return ema;
}

function calculateRSI(values, period = 14) {
  if (!Array.isArray(values) || values.length <= period) return null;
  let gains = 0, losses = 0;
  for (let i = 1; i <= period; i++) {
    const change = values[i] - values[i - 1];
    if (change > 0) gains += change; else losses -= change;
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

function parseCandlesCSV(text) {
  const lines = text.trim().split(/\r?\n/).filter(Boolean);
  if (lines.length < 23) throw new Error("Necesitamos al menos 22 velas para calcular EMA 21 y RSI 14.");
  const headers = lines[0].split(",").map(v => v.trim().toLowerCase().replace(/^"|"$/g, ""));
  const closeIndex = headers.indexOf("close");
  if (closeIndex < 0) throw new Error('No encuentro la columna "close" en el CSV.');
  const values = lines.slice(1).map((line, i) => {
    const cols = line.split(",");
    const raw = (cols[closeIndex] || "").trim().replace(/^"|"$/g, "").replace(",", ".");
    const value = Number(raw);
    if (!Number.isFinite(value) || value <= 0) throw new Error(`El cierre de la fila ${i + 2} no es válido.`);
    return value;
  });
  if (values.length > 5000) throw new Error("El archivo supera el límite de 5.000 velas.");
  return values;
}

function analyze(closes) {
  const ema9 = calculateEMA(closes, 9);
  const ema21 = calculateEMA(closes, 21);
  const rsi = calculateRSI(closes, 14);
  if ([ema9, ema21, rsi].some(v => v === null)) throw new Error("Faltan velas para completar los indicadores.");
  const last = closes[closes.length - 1];
  const bullish = ema9 > ema21 && rsi > 50;
  const bearish = ema9 < ema21 && rsi < 50;
  const aligned = bullish ? (last > ema9 ? 100 : 80) : bearish ? (last < ema9 ? 100 : 80) : 0;
  return { ema9, ema21, rsi, last, bullish, bearish, alignment: aligned };
}

function showAnalysis(data, count) {
  $("ema9").textContent = data.ema9.toFixed(5);
  $("ema21").textContent = data.ema21.toFixed(5);
  $("rsi").textContent = data.rsi.toFixed(2);
  $("ema9-state").textContent = data.ema9 > data.ema21 ? "Tendencia alcista" : data.ema9 < data.ema21 ? "Tendencia bajista" : "Sin cruce";
  $("ema21-state").textContent = "EMA 21";
  $("rsi-state").textContent = data.rsi > 50 ? "Sobre 50" : data.rsi < 50 ? "Bajo 50" : "En 50";
  $("confidence").textContent = data.alignment ? data.alignment + "/100" : "—";
  $("candle-state").textContent = String(count);
  const card = document.querySelector(".signal-panel");
  card.classList.remove("call", "put");
  if (data.bullish && data.alignment >= 90) {
    $("signal-title").textContent = "CALL";
    $("signal-tag").textContent = "ALINEACIÓN COMPLETA";
    $("signal-copy").textContent = "EMA 9 está sobre EMA 21, RSI sobre 50 y el último cierre está sobre EMA 9. Confirmá siempre el contexto antes de decidir.";
    card.classList.add("call");
  } else if (data.bearish && data.alignment >= 90) {
    $("signal-title").textContent = "PUT";
    $("signal-tag").textContent = "ALINEACIÓN COMPLETA";
    $("signal-copy").textContent = "EMA 9 está bajo EMA 21, RSI bajo 50 y el último cierre está bajo EMA 9. Confirmá siempre el contexto antes de decidir.";
    card.classList.add("put");
  } else {
    $("signal-title").textContent = "ESPERAR";
    $("signal-tag").textContent = "SIN CONFIRMACIÓN";
    $("signal-copy").textContent = "Los indicadores no muestran una alineación completa. No hay señal para mostrar.";
  }
  $("market-status").textContent = "Datos CSV cargados · análisis local";
}

$("candle-file").addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    if (file.size > 1024 * 1024) throw new Error("El archivo supera 1 MB.");
    const closes = parseCandlesCSV(await file.text());
    const analysis = analyze(closes);
    showAnalysis(analysis, closes.length);
  } catch (error) {
    $("market-status").textContent = "No se pudo analizar el archivo";
    $("signal-title").textContent = "ESPERAR";
    $("signal-tag").textContent = "DATOS NO VÁLIDOS";
    $("signal-copy").textContent = error.message;
  }
});

renderResults();
