(() => {
  if (window.__iaIqOptionPanelLoaded) return;
  window.__iaIqOptionPanelLoaded = true;

  const APP_URL = "https://ia-iq-option-pro-3.vercel.app/";
  let panel, minimized = false, drag = null;

  function createPanel() {
    if (panel?.isConnected) {
      panel.classList.remove("ia-hidden");
      return;
    }

    panel = document.createElement("section");
    panel.id = "ia-iq-option-floating-panel";
    panel.setAttribute("aria-label", "IA IQ OPTION PRO 3");
    panel.innerHTML = `
      <header class="ia-panel-header">
        <span class="ia-panel-brand">🤖 IA IQ OPTION PRO 3</span>
        <nav class="ia-panel-actions">
          <button type="button" class="ia-min" aria-label="Minimizar">−</button>
          <button type="button" class="ia-new-tab" aria-label="Abrir en pestaña" title="Abrir en pestaña">↗</button>
          <button type="button" class="ia-close" aria-label="Cerrar">×</button>
        </nav>
      </header>
      <div class="ia-panel-body">
        <iframe title="IA IQ OPTION PRO 3" allow="autoplay; clipboard-read; clipboard-write" loading="eager"></iframe>
      </div>`;
    document.documentElement.appendChild(panel);
    panel.querySelector("iframe").src = APP_URL;

    panel.querySelector(".ia-min").addEventListener("click", () => {
      minimized = !minimized;
      panel.classList.toggle("ia-minimized", minimized);
      panel.querySelector(".ia-min").textContent = minimized ? "□" : "−";
    });
    panel.querySelector(".ia-new-tab").addEventListener("click", () => {
      window.open(APP_URL, "_blank", "noopener,noreferrer");
    });
    panel.querySelector(".ia-close").addEventListener("click", () => {
      panel.classList.add("ia-hidden");
    });

    const header = panel.querySelector(".ia-panel-header");
    header.addEventListener("pointerdown", event => {
      if (event.target.closest("button")) return;
      const rect = panel.getBoundingClientRect();
      drag = { x: event.clientX, y: event.clientY, left: rect.left, top: rect.top };
      header.setPointerCapture(event.pointerId);
    });
    header.addEventListener("pointermove", event => {
      if (!drag) return;
      const left = Math.max(0, Math.min(window.innerWidth - 100, drag.left + event.clientX - drag.x));
      const top = Math.max(0, Math.min(window.innerHeight - 48, drag.top + event.clientY - drag.y));
      panel.style.left = left + "px";
      panel.style.top = top + "px";
      panel.style.right = "auto";
      panel.style.bottom = "auto";
    });
    header.addEventListener("pointerup", () => { drag = null; });
    header.addEventListener("pointercancel", () => { drag = null; });
  }


  function addLauncher() {
    if (document.getElementById("ia-iq-option-launcher")) return;
    const button = document.createElement("button");
    button.id = "ia-iq-option-launcher";
    button.type = "button";
    button.textContent = "🤖 IA PRO";
    button.title = "Abrir IA IQ OPTION PRO 3";
    button.addEventListener("click", createPanel);
    document.documentElement.appendChild(button);
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "IA_PANEL_SHOW") {
      createPanel();
      sendResponse({ ok: true });
    } else if (message?.type === "IA_PANEL_HIDE") {
      panel?.classList.add("ia-hidden");
      sendResponse({ ok: true });
    }
    return true;
  });

  addLauncher();
  const observer = new MutationObserver(() => {
    if (!document.getElementById("ia-iq-option-launcher")) addLauncher();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
})();