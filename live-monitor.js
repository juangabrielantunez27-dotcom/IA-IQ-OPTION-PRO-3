const button = document.getElementById("live-toggle");
const status = document.getElementById("live-status");
const analyze = document.getElementById("analyze");
const asset = document.getElementById("asset");

if (button && status && analyze && asset) {
  // Una revisión cada 30 segundos; no abre operaciones ni usa dinero real.
  const REFRESH_MS = 30_000;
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
      updateStatus("Análisis anterior en curso · esta revisión se omitió.");
      return;
    }

    updateStatus("LECTURA EN VIVO · revisando " + asset.value + " con velas M1 cerradas. Próxima revisión en 30 segundos.");
    analyze.click();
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
    active = true;
    const label = document.getElementById("live-toggle-label");
    if (label) label.textContent = "■ DETENER LECTURA EN VIVO";
    button.classList.add("live-on");
    button.setAttribute("aria-pressed", "true");
    analyzeLatestClosedCandles();
    interval = window.setInterval(analyzeLatestClosedCandles, REFRESH_MS);
  }

  button.addEventListener("click", () => active ? stop() : start());

  document.addEventListener("visibilitychange", () => {
    if (!active) return;
    if (document.hidden) {
      updateStatus("LECTURA EN PAUSA · pestaña en segundo plano.");
    } else {
      analyzeLatestClosedCandles();
    }
  });
}
