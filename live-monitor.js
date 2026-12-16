const button = document.getElementById("live-toggle");
const status = document.getElementById("live-status");
const analyze = document.getElementById("analyze");
const asset = document.getElementById("asset");

if (button && status && analyze && asset) {
  // Analiza una sola vez por cada nueva vela M1 cerrada.
  // Nunca envía órdenes: únicamente reutiliza el análisis manual de la app.
  const CHECK_MS = 1000;
  const CLOSE_GRACE_MS = 2500;
  let interval = null;
  let active = false;
  let lastAnalyzedMinute = null;
  let analysisInFlight = false;

  function updateStatus(message) {
    status.textContent = message;
  }

  function minuteKey(now = Date.now()) {
    return Math.floor(now / 60000);
  }

  function analyzeClosedMinute(force = false) {
    if (!active || analysisInFlight) return;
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

    const currentMinute = minuteKey();
    // Esperar unos segundos después del cambio de minuto para que IQ Option
    // publique la vela cerrada. No repetir el análisis de la misma vela.
    if (!force && (Date.now() % 60000) < CLOSE_GRACE_MS) return;
    if (!force && lastAnalyzedMinute === currentMinute - 1) return;

    lastAnalyzedMinute = currentMinute - 1;
    analysisInFlight = true;
    updateStatus("MODO AUTÓNOMO ACTIVO · analizando " + asset.value +
      " con la última vela M1 cerrada. Próxima revisión al cierre del minuto.");
    analyze.click();

    // El botón ANALIZAR vuelve a habilitarse al terminar analyzeNow.
    const waitForCompletion = () => {
      if (!active) {
        analysisInFlight = false;
        return;
      }
      if (analyze.disabled) {
        window.setTimeout(waitForCompletion, 250);
        return;
      }
      analysisInFlight = false;
      updateStatus("MODO AUTÓNOMO ACTIVO · última vela M1 revisada. Esperando el próximo cierre.");
    };
    window.setTimeout(waitForCompletion, 250);
  }

  function stop() {
    active = false;
    if (interval !== null) window.clearInterval(interval);
    interval = null;
    analysisInFlight = false;
    const label = document.getElementById("live-toggle-label");
    if (label) label.textContent = "▶ ACTIVAR LECTURA EN VIVO";
    button.classList.remove("live-on");
    button.setAttribute("aria-pressed", "false");
    updateStatus("Lectura autónoma desactivada. El análisis manual sigue disponible.");
  }

  function start() {
    active = true;
    lastAnalyzedMinute = minuteKey();
    const label = document.getElementById("live-toggle-label");
    if (label) label.textContent = "■ DETENER MODO AUTÓNOMO";
    button.classList.add("live-on");
    button.setAttribute("aria-pressed", "true");
    updateStatus("Modo autónomo activado · se analizará cada nueva vela M1 cerrada.");
    // Primera lectura inmediata de la última vela ya cerrada.
    analyzeClosedMinute(true);
    interval = window.setInterval(() => analyzeClosedMinute(false), CHECK_MS);
  }

  button.addEventListener("click", () => active ? stop() : start());

  document.addEventListener("visibilitychange", () => {
    if (!active) return;
    if (document.hidden) {
      updateStatus("LECTURA EN PAUSA · pestaña en segundo plano. No se generan órdenes.");
    } else {
      // Al volver a primer plano, revisar la última vela cerrada una sola vez.
      lastAnalyzedMinute = minuteKey() - 1;
      analyzeClosedMinute(true);
    }
  });

  asset.addEventListener("change", () => {
    if (!active) return;
    lastAnalyzedMinute = minuteKey() - 1;
    analyzeClosedMinute(true);
  });
}
