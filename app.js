import { parseCandlesCSV, analyze } from "./engine.js";

const STORAGE_KEY = "ia-iq-option-pro-3-results";
const $ = (id) => document.getElementById(id);

function loadResults() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return value && Number.isInteger(value.wins) && Number.isInteger(value.losses)
      ? value
      : { wins: 0, losses: 0 };
  } catch {
    return { wins: 0, losses: 0 };
  }
}

let results = loadResults();
const PENDING_KEY = "ia-iq-option-pro-3-pending-binary";
let pending = null;
let latestAnalysis = null;
let latestPrice = null;
let countdownTimer = null;
try { pending = JSON.parse(localStorage.getItem(PENDING_KEY)) || null; } catch { pending = null; }

function renderPending() {
  const start = $("start-binary");
  const status = $("binary-status");
  const direction = $("binary-direction");
  const entry = $("binary-entry");
  const countdown = $("binary-countdown");
  if (!pending) {
    direction.textContent = "—"; entry.textContent = "—"; countdown.textContent = "—";
    status.textContent = latestAnalysis?.signal
      ? "Señal confirmada. Podés registrar una entrada de práctica."
      : "Esperando una señal CALL o PUT confirmada.";
    start.disabled = !latestAnalysis?.signal || !Number.isFinite(latestPrice);
    start.textContent = "Registrar entrada de demo";
    $("win-btn").disabled = true; $("loss-btn").disabled = true;
    return;
  }
  direction.textContent = pending.direction;
  entry.textContent = Number(pending.entry).toFixed(5);
  const remaining = Math.max(0, Math.ceil((pending.expiresAt - Date.now()) / 1000));
  countdown.textContent = remaining ? remaining + " s" : "Vencida";
  status.textContent = remaining
    ? `Entrada ${pending.pair} registrada. Esperá el vencimiento de 1 minuto.`
    : "Vencimiento cumplido. Revisá IQ Option y registrá el resultado real.";
  start.disabled = true;
  start.textContent = "Hay una operación pendiente";
  $("win-btn").disabled = remaining > 0;
  $("loss-btn").disabled = remaining > 0;
  localStorage.setItem(PENDING_KEY, JSON.stringify(pending));
}

function startCountdown() {
  if (countdownTimer) clearInterval(countdownTimer);
  renderPending();
  if (pending) countdownTimer = setInterval(() => {
    renderPending();
    if (Date.now() >= pending.expiresAt) clearInterval(countdownTimer);
  }, 1000);
}

function registerBinaryResult(result) {
  if (!pending || Date.now() < pending.expiresAt) return;
  results[result === "WIN" ? "wins" : "losses"] += 1;
  pending = null;
  localStorage.removeItem(PENDING_KEY);
  renderResults();
  renderPending();
}

function renderResults() {
  $("wins").textContent = String(results.wins);
  $("losses").textContent = String(results.losses);
  const total = results.wins + results.losses;
  $("winrate").textContent = total
    ? `${Math.round((results.wins / total) * 100)}%`
    : "—";
  localStorage.setItem(STORAGE_KEY, JSON.stringify(results));
}

function showAnalysis(data, count) {
  $("ema9").textContent = data.ema9.toFixed(5);
  $("ema21").textContent = data.ema21.toFixed(5);
  $("rsi").textContent = data.rsi.toFixed(2);
  $("ema9-state").textContent = data.ema9 > data.ema21
    ? "Tendencia alcista"
    : data.ema9 < data.ema21 ? "Tendencia bajista" : "Sin cruce";
  $("ema21-state").textContent = "EMA 21";
  $("rsi-state").textContent = data.rsi > 50
    ? "Sobre 50"
    : data.rsi < 50 ? "Bajo 50" : "En 50";
  $("confidence").textContent = `${data.alignment}/100`;
  $("candle-state").textContent = String(count);

  latestAnalysis = { signal: data.bullish && data.alignment >= 90 ? "CALL" : data.bearish && data.alignment >= 90 ? "PUT" : null };
  latestPrice = data.last;
  renderPending();
  const card = document.querySelector(".signal-panel");
  card.classList.remove("call", "put");

  if (data.bullish && data.alignment >= 90) {
    $("signal-title").textContent = "CALL";
    $("signal-tag").textContent = "ALINEACIÓN COMPLETA";
    $("signal-copy").textContent =
      "EMA 9 está sobre EMA 21, RSI sobre 50 y el último cierre está sobre EMA 9. Confirmá siempre el contexto antes de decidir.";
    card.classList.add("call");
  } else if (data.bearish && data.alignment >= 90) {
    $("signal-title").textContent = "PUT";
    $("signal-tag").textContent = "ALINEACIÓN COMPLETA";
    $("signal-copy").textContent =
      "EMA 9 está bajo EMA 21, RSI bajo 50 y el último cierre está bajo EMA 9. Confirmá siempre el contexto antes de decidir.";
    card.classList.add("put");
  } else {
    $("signal-title").textContent = "ESPERAR";
    $("signal-tag").textContent = "SIN CONFIRMACIÓN";
    $("signal-copy").textContent =
      "Los indicadores no muestran una alineación completa. No hay señal para mostrar.";
  }
}

async function loadLiveCandles() {
  const button = $("live-btn");
  button.disabled = true;
  button.textContent = "Conectando...";
  $("market-status").textContent = "Consultando fuente de cotizaciones...";

  try {
    const symbol = $("pair").value.trim().toUpperCase().replaceAll(" ", "");
    const timeframe = $("tf").value;
    const response = await fetch(
      `/api/candles?symbol=${encodeURIComponent(symbol)}&timeframe=${encodeURIComponent(timeframe)}`
    );
    const payload = await response.json();

    if (!response.ok) {
      throw new Error(payload.error || "No se pudieron obtener cotizaciones.");
    }
    if (!Array.isArray(payload.candles) || payload.candles.length < 22) {
      throw new Error("La fuente no devolvió suficientes velas cerradas para analizar.");
    }

    const closes = payload.candles.map((candle) => Number(candle.close));
    if (closes.some((close) => !Number.isFinite(close) || close <= 0)) {
      throw new Error("La fuente devolvió cierres inválidos. No se generó una señal.");
    }

    const analysis = analyze(closes);
    showAnalysis(analysis, closes.length);
    const receivedAt = payload.receivedAt
      ? new Date(payload.receivedAt).toLocaleTimeString()
      : "hora no informada";
    $("market-status").textContent =
      `${payload.source || "Fuente de cotizaciones"} · ${payload.symbol || symbol} · velas cerradas · ${receivedAt}`;
  } catch (error) {
    $("market-status").textContent = "Cotizaciones en vivo no disponibles";
    $("signal-title").textContent = "ESPERAR";
    $("signal-tag").textContent = "SIN DATOS EN VIVO";
    $("signal-copy").textContent = error.message || "Ocurrió un error al consultar las cotizaciones.";
    document.querySelector(".signal-panel").classList.remove("call", "put");
    $("confidence").textContent = "—";
    $("candle-state").textContent = "0";
    latestAnalysis = null;
    latestPrice = null;
    renderPending();
  } finally {
    button.disabled = false;
    button.textContent = "Actualizar cotizaciones";
  }
}

$("live-btn").addEventListener("click", loadLiveCandles);
$("start-binary").addEventListener("click", () => {
  if (!latestAnalysis?.signal || !Number.isFinite(latestPrice) || pending) return;
  pending = {
    direction: latestAnalysis.signal,
    entry: latestPrice,
    pair: $("pair").value.trim().toUpperCase(),
    enteredAt: Date.now(),
    expiresAt: Date.now() + 60000
  };
  startCountdown();
});
$("win-btn").addEventListener("click", () => registerBinaryResult("WIN"));
$("loss-btn").addEventListener("click", () => registerBinaryResult("LOSS"));
$("tf").addEventListener("change", (event) => {
  $("timeframe").textContent = event.target.value;
});
$("pair").addEventListener("input", (event) => {
  event.target.value = event.target.value.toUpperCase();
});

$("candle-file").addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;

  try {
    if (file.size > 1024 * 1024) throw new Error("El archivo supera 1 MB.");
    const closes = parseCandlesCSV(await file.text());
    const analysis = analyze(closes);
    showAnalysis(analysis, closes.length);
    $("market-status").textContent = "Datos CSV cargados · análisis local";
  } catch (error) {
    $("market-status").textContent = "No se pudo analizar el archivo";
    $("signal-title").textContent = "ESPERAR";
    $("signal-tag").textContent = "DATOS NO VÁLIDOS";
    $("signal-copy").textContent = error.message;
    document.querySelector(".signal-panel").classList.remove("call", "put");
  }
});


$("telegram-test-btn").addEventListener("click", async () => {
  const button = $("telegram-test-btn");
  const status = $("telegram-status");
  button.disabled = true;
  button.textContent = "Enviando prueba...";
  status.textContent = "Conectando con Telegram...";
  try {
    const response = await fetch("/api/telegram/test", { method: "POST" });
    const payload = await response.json();
    if (!response.ok || !payload.ok) throw new Error(payload.error || "No se pudo enviar el mensaje.");
    status.textContent = "✅ Mensaje enviado. Revisá el chat de tu bot en Telegram.";
  } catch (error) {
    status.textContent = "❌ " + (error.message || "Falló la prueba de Telegram.");
  } finally {
    button.disabled = false;
    button.textContent = "Probar conexión con Telegram";
  }
});

renderResults();
startCountdown();
