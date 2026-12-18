const button = document.getElementById("live-toggle");
const status = document.getElementById("live-status");
const asset = document.getElementById("asset");
const market = document.getElementById("market");

if (button && status && asset && market) {
  const REFRESH_MS = 5000;
  let interval = null;
  let active = false;
  let inFlight = false;

  function updateStatus(message) { status.textContent = message; }

  async function refreshLiveCandle() {
    if (!active || inFlight || document.hidden || !asset.value) return;
    inFlight = true;
    try {
      const params = new URLSearchParams({symbol:asset.value,timeframe:"M1",market:market.value});
      const response = await fetch("/api/candles?"+params,{cache:"no-store"});
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "No se pudo actualizar la vela.");
      window.updateIntrabarPrediction?.(payload);
      updateStatus("LECTURA EN VIVO · "+asset.value+" · actualización cada 5 segundos · solo análisis, sin operaciones.");
    } catch (error) {
      updateStatus("LECTURA EN VIVO · no se pudo actualizar: "+error.message);
    } finally {
      inFlight = false;
    }
  }

  function stop() {
    active = false;
    if (interval !== null) window.clearInterval(interval);
    interval = null;
    const label = document.getElementById("live-toggle-label");
    if (label) label.textContent = "▶ ACTIVAR LECTURA EN VIVO";
    button.classList.remove("live-on");
    button.setAttribute("aria-pressed", "false");
    updateStatus("Lectura automática desactivada.");
  }

  function start() {
    if (active) return;
    active = true;
    const label = document.getElementById("live-toggle-label");
    if (label) label.textContent = "■ DETENER LECTURA EN VIVO";
    button.classList.add("live-on");
    button.setAttribute("aria-pressed", "true");
    refreshLiveCandle();
    interval = window.setInterval(refreshLiveCandle, REFRESH_MS);
  }

  window.startLiveCandleMonitor = start;
  window.stopLiveCandleMonitor = stop;
  button.addEventListener("click", () => active ? stop() : start());
  document.addEventListener("visibilitychange", () => {
    if (!active) return;
    if (document.hidden) updateStatus("LECTURA EN PAUSA · pestaña en segundo plano.");
    else refreshLiveCandle();
  });
}
