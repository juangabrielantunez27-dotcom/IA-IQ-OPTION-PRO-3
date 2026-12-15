const button = document.getElementById("live-toggle");
const status = document.getElementById("live-status");
const analyze = document.getElementById("analyze");
const asset = document.getElementById("asset");

if (button && status && analyze && asset) {
  const REFRESH_MS = 5_000;
  let interval = null;
  let active = false;

  function updateStatus(message) {
    status.textContent = message;
  }

  function analyzeLatestClosedCandles() {
    if (!active) return;
    if (document.hidden) {
      updateStatus("LECTURA EN PAUSA · volvé a esta pestaña para continuar.");
      return;
    }
    if (!asset.value) {
      updateStatus("Esperando que IQ Option cargue un activo...");
      return;
    }
    if (analyze.disabled) {
      updateStatus("Análisis anterior en curso · se omitió esta revisión.");
      return;
    }
    updateStatus("LEYENDO " + asset.value + " · consultando velas M1 cerradas...");
    analyze.click();
    window.setTimeout(() => {
      if (active) updateStatus("LECTURA EN VIVO ACTIVA · revisión cada 5 segundos · prepara señal para la próxima vela M1.");
    }, 2500);
  }

  function stop() {
    active = false;
    if (interval !== null) window.clearInterval(interval);
    interval = null;
    button.textContent = "▶ ACTIVAR LECTURA EN VIVO";
    button.classList.remove("live-on");
    button.setAttribute("aria-pressed", "false");
    updateStatus("Lectura automática desactivada.");
  }

  function start() {
    active = true;
    button.textContent = "■ DETENER LECTURA EN VIVO";
    button.classList.add("live-on");
    button.setAttribute("aria-pressed", "true");
    analyzeLatestClosedCandles();
    interval = window.setInterval(analyzeLatestClosedCandles, REFRESH_MS);
  }

  button.addEventListener("click", () => active ? stop() : start());
  document.addEventListener("visibilitychange", () => {
    if (!active) return;
    if (document.hidden) updateStatus("LECTURA EN PAUSA · pestaña en segundo plano.");
    else analyzeLatestClosedCandles();
  });
}
