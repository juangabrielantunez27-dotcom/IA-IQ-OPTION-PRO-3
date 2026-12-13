const STORAGE_KEY = "ia-iq-option-pro-3-results";
const $ = (id) => document.getElementById(id);

function loadResults() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || { wins: 0, losses: 0 }; }
  catch { return { wins: 0, losses: 0 }; }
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

/* Indicadores puros: se calcularán únicamente con velas completas recibidas
   de una fuente de datos autorizada. Esta primera versión no inventa precios. */
export function calculateEMA(values, period) {
  if (!Array.isArray(values) || values.length < period) return null;
  const multiplier = 2 / (period + 1);
  let ema = values.slice(0, period).reduce((sum, value) => sum + value, 0) / period;
  for (const value of values.slice(period)) ema = (value - ema) * multiplier + ema;
  return ema;
}

export function calculateRSI(values, period = 14) {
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
  if (averageLoss === 0) return 100;
  return 100 - 100 / (1 + averageGain / averageLoss);
}

renderResults();