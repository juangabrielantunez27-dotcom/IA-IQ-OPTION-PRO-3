(() => {
  if (window.__iaIqOptionPanelLoaded) return;
  window.__iaIqOptionPanelLoaded = true;

  const APP_URL = "https://ia-iq-option-pro-3.vercel.app/";
  let panel, minimized = false, drag = null, scanner = null, scannerDrag = null;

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


  function startScanner() {
    if (scanner?.isConnected) { scanner.remove(); scanner = null; return; }
    scanner = document.createElement("div");
    scanner.id = "ia-visual-scanner";
    scanner.innerHTML = '<div class="ia-scan-label">🔍 ZONA DE ESCANEO · ARRASTRÁ DESDE ACÁ</div><button class="ia-scan-capture" type="button">ESCANEAR ESTA ZONA</button><span class="ia-scan-resize" aria-label="Cambiar tamaño"></span>';
    document.documentElement.appendChild(scanner);
    const initialLeft = Math.max(8, Math.round((window.innerWidth - 340) / 2));
    const initialTop = Math.max(60, Math.round((window.innerHeight - 230) / 2));
    Object.assign(scanner.style, {left:initialLeft+"px",top:initialTop+"px",right:"auto",bottom:"auto",transform:"none"});
    const label = scanner.querySelector(".ia-scan-label");
    let interaction = null;
    label.addEventListener("pointerdown", event => {
      if (event.button !== 0) return;
      event.preventDefault();
      const rect = scanner.getBoundingClientRect();
      interaction = {mode:"drag", pointerId:event.pointerId, x:event.clientX, y:event.clientY, left:rect.left, top:rect.top};
    }, true);
    const resize = scanner.querySelector(".ia-scan-resize");
    resize.addEventListener("pointerdown", event => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      const rect = scanner.getBoundingClientRect();
      interaction = {mode:"resize", pointerId:event.pointerId, x:event.clientX, y:event.clientY, width:rect.width, height:rect.height};
    }, true);
    // Escuchar en document evita perder el arrastre si el puntero sale del pequeño tirador.
    document.addEventListener("pointermove", event => {
      if (!interaction || event.pointerId !== interaction.pointerId || !scanner?.isConnected) return;
      event.preventDefault();
      if (interaction.mode === "drag") {
        const left = Math.max(0, Math.min(window.innerWidth-scanner.offsetWidth, interaction.left+event.clientX-interaction.x));
        const top = Math.max(42, Math.min(window.innerHeight-scanner.offsetHeight, interaction.top+event.clientY-interaction.y));
        scanner.style.left = left+"px";
        scanner.style.top = top+"px";
      } else {
        scanner.style.width = Math.max(180, Math.min(window.innerWidth, interaction.width+event.clientX-interaction.x))+"px";
        scanner.style.height = Math.max(130, Math.min(window.innerHeight, interaction.height+event.clientY-interaction.y))+"px";
      }
    }, {capture:true, passive:false});
    const stopInteraction = event => {
      if (interaction && event.pointerId === interaction.pointerId) interaction = null;
    };
    document.addEventListener("pointerup", stopInteraction, true);
    document.addEventListener("pointercancel", stopInteraction, true);
    scanner.querySelector(".ia-scan-capture").addEventListener("click", async () => {
      const button=scanner.querySelector(".ia-scan-capture");button.disabled=true;button.textContent="CAPTURANDO…";
      try {
        const captured=await chrome.runtime.sendMessage({type:"IA_CAPTURE_VISIBLE_TAB"});
        if(!captured?.ok) throw new Error(captured?.error||"No se pudo capturar el gráfico.");
        const img=new Image();img.src=captured.dataUrl;await img.decode();
        const rect=scanner.getBoundingClientRect(), sx=img.naturalWidth/window.innerWidth, sy=img.naturalHeight/window.innerHeight;
        const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(rect.width*sx));canvas.height=Math.max(1,Math.round(rect.height*sy));
        canvas.getContext("2d").drawImage(img,Math.round(rect.left*sx),Math.round(rect.top*sy),canvas.width,canvas.height,0,0,canvas.width,canvas.height);
        const frame=panel?.querySelector("iframe");
        if(!frame?.contentWindow) throw new Error("Abrí primero el panel IA PRO.");
        frame.contentWindow.postMessage({type:"IA_VISUAL_SCAN_CAPTURE",image:canvas.toDataURL("image/jpeg",0.88)},"https://ia-iq-option-pro-3.vercel.app");
        scanner.classList.remove("ia-capturing");
        button.textContent="CAPTURA ENVIADA ✓";
        setTimeout(()=>{if(button.isConnected){button.textContent="ESCANEAR ESTA ZONA";button.disabled=false;}},1800);
      } catch(error) { scanner?.classList.remove("ia-capturing");button.textContent="ERROR · REINTENTAR";button.disabled=false;console.warn("IA visual scanner:",error); }
    });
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
    } else if (message?.type === "IA_SCANNER_START") {
      createPanel(); startScanner(); sendResponse({ok:true});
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