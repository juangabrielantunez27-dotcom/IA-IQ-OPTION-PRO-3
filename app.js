import { parseCandlesCSV, analyze } from "./engine.js";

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
$("win-btn").addEventListener("click", () => { results.wins += 1; 
async function loadLiveCandles() {
  const button = $("live-btn");
  button.disabled = true;
  button.textContent = "Conectando...";
  $("market-status").textContent = "Consultando fuente de cotizaciones...";
  try {
    const symbol = $("pair").value.trim().toUpperCase().replace(/\\s+/g, "");
    const timeframe = $("tf").value;
    const response = await fetch(`/api/candles?symbol=${encodeURIComponent(symbol)}&timeframe=${encodeURIComponent(timeframe)}`);
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "No se pudieron obtener cotizaciones.");
    const closes = payload.candles.map(candle => candle.close);
    const analysis = analyze(closes);
    showAnalysis(analysis, closes.length);
    $("market-status").textContent = `Twelve Data · ${payload.symbol} · velas cerradas · ${new Date(payload.receivedAt).toLocaleTimeString()}`;
  } catch (error) {
    $("market-status").textContent = "Cotizaciones en vivo no disponibles";
    $("signal-title").textContent = "ESPERAR";
    $("signal-tag").textContent = "SIN DATOS EN VIVO";
    $("signal-copy").textContent = error.message;
    document.querySelector(".signal-panel").classList.remove("call", "put");
  } finally {
    button.disabled = false;
    button.textContent = "Actualizar cotizaciones";
  }
}
$("live-btn").addEventListener("click", loadLiveCandles);

renderResults(); });
$("loss-btn").addEventListener("click", () => { results.losses += 1; renderResults(); });
$("tf").addEventListener("change", (event) => { $("timeframe").textContent = event.target.value; });
$("pair").addEventListener("input", (event) => { event.target.value = event.target.value.toUpperCase(); });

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
