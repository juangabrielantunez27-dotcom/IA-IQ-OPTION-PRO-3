const root = document.getElementById("camera-scanner");
if (root) {
  const video = document.getElementById("camera-video");
  const canvas = document.getElementById("camera-frame");
  const startBtn = document.getElementById("camera-start");
  const stopBtn = document.getElementById("camera-stop");
  const mode = document.getElementById("camera-mode");
  const status = document.getElementById("camera-status");
  const quality = document.getElementById("camera-quality");
  const fps = document.getElementById("camera-fps");
  const bias = document.getElementById("camera-bias");
  const detail = document.getElementById("camera-detail");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  let stream = null, raf = 0, lastFrame = 0, frameCount = 0, fpsAt = 0, stable = [], lastReport = 0;

  function setStatus(text) { status.textContent = text; }
  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (stream) stream.getTracks().forEach(track => track.stop());
    stream = null; video.srcObject = null;
    startBtn.disabled = false; stopBtn.disabled = true;
    setStatus("Cámara apagada · el escáner no está leyendo la pantalla.");
    fps.textContent = "—"; quality.textContent = "—"; bias.textContent = "ESPERANDO";
  }
  function classify(r,g,b) {
    if (g > 85 && g > r * 1.28 && g > b * 1.08) return "up";
    if (r > 100 && r > g * 1.28 && r > b * 1.12) return "down";
    return null;
  }
  function scanFrame(now) {
    if (!stream || video.readyState < 2) { raf = requestAnimationFrame(scanFrame); return; }
    if (now - lastFrame < 220) { raf = requestAnimationFrame(scanFrame); return; }
    lastFrame = now;
    const w = 480, h = 270;
    canvas.width = w; canvas.height = h;
    ctx.drawImage(video, 0, 0, w, h);
    const image = ctx.getImageData(0, 0, w, h).data;
    let up = 0, down = 0, colored = 0, columns = new Set();
    // Excluye los bordes de la pantalla y analiza la zona central del gráfico.
    const x0 = Math.floor(w * .12), x1 = Math.floor(w * .88);
    const y0 = Math.floor(h * .12), y1 = Math.floor(h * .86);
    for (let y = y0; y < y1; y += 2) {
      for (let x = x0; x < x1; x += 2) {
        const i = (y * w + x) * 4;
        const c = classify(image[i], image[i+1], image[i+2]);
        if (c === "up") { up++; colored++; columns.add(Math.floor(x / 8)); }
        else if (c === "down") { down++; colored++; columns.add(Math.floor(x / 8)); }
      }
    }
    frameCount++;
    if (!fpsAt) fpsAt = now;
    if (now - fpsAt >= 1000) { fps.textContent = String(frameCount); frameCount = 0; fpsAt = now; }
    const total = up + down;
    const confidence = Math.min(100, Math.round((total / 140) * 100));
    quality.textContent = confidence + "%";
    if (total < 35 || columns.size < 3) {
      bias.textContent = "GRÁFICO NO RECONOCIDO";
      detail.textContent = "Ajustá el encuadre: acercá el gráfico, evitá reflejos y dejá visibles las velas o la línea.";
      stable = [];
    } else {
      const direction = up > down * 1.18 ? "ALCISTA" : down > up * 1.18 ? "BAJISTA" : "MIXTO";
      const balance = Math.round((Math.max(up,down) / total) * 100);
      stable.push(direction); if (stable.length > 5) stable.shift();
      const same = stable.filter(x => x === direction).length;
      bias.textContent = direction === "MIXTO" ? "SIN DIRECCIÓN CLARA" : direction + " · LECTURA VISUAL";
      detail.textContent = "Píxeles verdes: " + up + " · rojos: " + down + " · predominio visual: " + balance + "%. " + (same >= 4 ? "Lectura estable en varios fotogramas." : "Esperando estabilidad entre fotogramas.");
      if (now - lastReport > 2500) {
        lastReport = now;
        const event = new CustomEvent("iqpro-camera-reading", { detail: { mode: mode.value, direction, quality: confidence, stable: same >= 4, up, down, timestamp: Date.now() } });
        window.dispatchEvent(event);
      }
    }
    raf = requestAnimationFrame(scanFrame);
  }
  async function start() {
    if (!navigator.mediaDevices?.getUserMedia) { setStatus("La cámara requiere HTTPS y un navegador compatible."); return; }
    try {
      setStatus("Solicitando permiso para usar la cámara…");
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } });
      video.srcObject = stream;
      await video.play();
      startBtn.disabled = true; stopBtn.disabled = false;
      setStatus("Cámara activa · apuntá al área del gráfico en tu computadora.");
      raf = requestAnimationFrame(scanFrame);
    } catch (error) {
      stream = null;
      setStatus(error.name === "NotAllowedError" ? "Permiso denegado. Habilitá la cámara para este sitio desde el navegador." : "No se pudo iniciar la cámara: " + error.message);
    }
  }
  startBtn.addEventListener("click", start);
  stopBtn.addEventListener("click", stop);
  window.addEventListener("pagehide", stop);
  stopBtn.disabled = true;
}
