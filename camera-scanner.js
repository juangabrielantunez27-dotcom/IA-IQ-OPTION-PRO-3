/* Escáner visual experimental: estima trayectoria del precio en el área encuadrada.
   No interpreta píxeles como órdenes ni sustituye datos OHLC del broker. */
const root = document.getElementById("camera-scanner");
if (root) {
  const video = document.getElementById("camera-video");
  const canvas = document.getElementById("camera-frame");
  const startBtn = document.getElementById("camera-start");
  const stopBtn = document.getElementById("camera-stop");
  const scanBtn = document.getElementById("camera-scan-now");
  const scanResult = document.getElementById("camera-scan-result");
  let timedScan = null;
  const mode = document.getElementById("camera-mode");
  const status = document.getElementById("camera-status");
  const quality = document.getElementById("camera-quality");
  const fps = document.getElementById("camera-fps");
  const bias = document.getElementById("camera-bias");
  const detail = document.getElementById("camera-detail");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  let stream = null, raf = 0, lastFrame = 0, frameCount = 0, fpsAt = 0;
  let history = [], lastReport = 0, busy = false;

  const setStatus = value => { status.textContent = value; };
  const resetReadings = () => {
    history = []; quality.textContent = "—"; bias.textContent = "ESPERANDO";
    if (scanResult) scanResult.textContent = "Todavía no hay resultado.";
    detail.textContent = "Encuadrá el área del gráfico completa, sin menús ni reflejos.";
  };
  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (stream) stream.getTracks().forEach(track => track.stop());
    stream = null; video.srcObject = null; busy = false;
    if (timedScan) { clearTimeout(timedScan.timer); timedScan = null; }
    if (scanBtn) { scanBtn.disabled = true; scanBtn.textContent = "⏱ ESCANEAR 10 SEGUNDOS"; }
    startBtn.disabled = false; stopBtn.disabled = true;
    setStatus("Cámara apagada · lectura detenida.");
    fps.textContent = "—"; resetReadings();
  }

  // Identifica trazos cromáticos (velas) y trazos claros/de color (línea).
  function isCandlePixel(r, g, b) {
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    return max > 82 && max - min > 32 &&
      ((g > r * 1.18 && g > b * 1.05) || (r > g * 1.18 && r > b * 1.08));
  }
  function isLinePixel(r, g, b) {
    // En modo líneas buscamos trazos cromáticos sobre el fondo oscuro.
    // No contamos píxeles casi blancos/grises (fondo, reflejos o cuadrícula)
    // ni los verdes/rojos reservados para las velas japonesas.
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const spread = max - min;
    const candleGreen = g > r * 1.18 && g > b * 1.05;
    const candleRed = r > g * 1.18 && r > b * 1.08;
    return max > 125 && spread > 48 && !candleGreen && !candleRed;
  }
  function measure(modeValue) {
    const w = 640, h = 360;
    canvas.width = w; canvas.height = h;
    ctx.drawImage(video, 0, 0, w, h);
    const pixels = ctx.getImageData(0, 0, w, h).data;
    // Zona central: evita marcos y gran parte de los controles de la plataforma.
    const x0 = Math.floor(w * .13), x1 = Math.floor(w * .91);
    const y0 = Math.floor(h * .12), y1 = Math.floor(h * .88);
    const bins = new Array(48).fill(0).map(() => ({ y: 0, n: 0, up: 0, down: 0 }));
    let found = 0, green = 0, red = 0;
    const useCandles = modeValue !== "line";
    const useLine = modeValue !== "candles";
    for (let y = y0; y < y1; y += 2) {
      for (let x = x0; x < x1; x += 2) {
        const i = (y * w + x) * 4, r = pixels[i], g = pixels[i+1], b = pixels[i+2];
        const candle = useCandles && isCandlePixel(r,g,b);
        const line = useLine && isLinePixel(r,g,b);
        if (!candle && !line) continue;
        // En modo doble prioriza trazos cromáticos para evitar contar el fondo claro.
        if (modeValue === "double" && !candle) continue;
        const k = Math.min(47, Math.floor((x - x0) / (x1 - x0) * 48));
        bins[k].y += y; bins[k].n++; found++;
        if (g > r * 1.18 && g > b * 1.05) { bins[k].up++; green++; }
        if (r > g * 1.18 && r > b * 1.08) { bins[k].down++; red++; }
      }
    }
    const points = bins.map((bin, index) => bin.n >= 2
      ? { x: index, y: bin.y / bin.n, n: bin.n } : null).filter(Boolean);
    const coverage = points.length / bins.length;
    if (points.length < 8 || coverage < .17 || found < 55) {
      return { valid: false, found, coverage, green, red, points };
    }
    // Compara la posición vertical del trazo al principio y al final del recorrido.
    // En pantalla, menor coordenada Y significa precio visual más alto.
    const first = points.filter(p => p.x < 16);
    const last = points.filter(p => p.x >= 32);
    if (first.length < 3 || last.length < 3) {
      return { valid: false, found, coverage, green, red, points };
    }
    const mean = arr => arr.reduce((sum,p) => sum + p.y, 0) / arr.length;
    const startY = mean(first), endY = mean(last);
    const delta = startY - endY;
    const range = y1 - y0;
    const threshold = Math.max(5, range * .035);
    const direction = delta > threshold ? "ALCISTA" : delta < -threshold ? "BAJISTA" : "LATERAL";
    const confidence = Math.min(100, Math.round(coverage * 100 * Math.min(1, found / 260)));
    return { valid: true, found, coverage, green, red, points, direction,
      slope: Math.round(delta), confidence };
  }

  // Detecta cuerpos aproximados de velas a partir de columnas de píxeles.
  // La cámara no aporta OHLC: los patrones se muestran como candidatos visuales.
  function detectCandlePatterns(pixels, w, h, x0, x1, y0, y1) {
    const columns = [];
    for (let x = x0; x < x1; x += 1) {
      let green = 0, red = 0, minY = y1, maxY = y0;
      const rows = new Array(y1 - y0).fill(0);
      for (let y = y0; y < y1; y += 1) {
        const i = (y * w + x) * 4, r = pixels[i], g = pixels[i+1], b = pixels[i+2];
        if (isCandlePixel(r,g,b)) {
          if (g > r * 1.18 && g > b * 1.05) green++;
          else if (r > g * 1.18 && r > b * 1.08) red++;
          else continue;
          rows[y-y0]++; minY = Math.min(minY,y); maxY = Math.max(maxY,y);
        }
      }
      const color = green > red ? "green" : red > green ? "red" : null;
      if (color && green + red >= 5 && maxY - minY >= 5) {
        let peak = 0;
        for (let y=minY; y<=maxY; y++) peak = Math.max(peak, rows[y-y0]);
        const bodyRows = [];
        const threshold = Math.max(2, Math.ceil(peak * .42));
        for (let y=minY; y<=maxY; y++) if (rows[y-y0] >= threshold) bodyRows.push(y);
        if (bodyRows.length) columns.push({x,color,low:minY,high:maxY,bodyTop:Math.min(...bodyRows),bodyBottom:Math.max(...bodyRows)});
      } else columns.push(null);
    }
    const groups=[];
    for (let i=0;i<columns.length;i++) {
      const c=columns[i];
      if (!c) continue;
      let g=groups[groups.length-1];
      if (!g || g.color!==c.color || c.x-g.endX>3) {
        g={color:c.color,startX:c.x,endX:c.x,low:c.low,high:c.high,bodyTop:c.bodyTop,bodyBottom:c.bodyBottom,width:1};
        groups.push(g);
      } else {
        g.endX=c.x; g.low=Math.min(g.low,c.low); g.high=Math.max(g.high,c.high);
        g.bodyTop=Math.min(g.bodyTop,c.bodyTop); g.bodyBottom=Math.max(g.bodyBottom,c.bodyBottom); g.width++;
      }
    }
    const candles=groups.filter(g=>g.width>=1 && g.high-g.low>=7).slice(-8);
    if (candles.length<2) return {candles, pattern:"No se distinguen suficientes velas", bias:"INDEFINIDA"};
    const shape=c=>{
      const range=Math.max(1,c.high-c.low), body=Math.max(1,c.bodyBottom-c.bodyTop);
      return {range,body,upper:Math.max(0,c.bodyTop-c.low),lower:Math.max(0,c.high-c.bodyBottom),bodyRatio:body/range};
    };
    const last=candles[candles.length-1], prev=candles[candles.length-2];
    const a=shape(last), b=shape(prev);
    let pattern="Sin patrón claro", bias="INDEFINIDA";
    if (a.bodyRatio<=.18) pattern="Posible DOJI · indecisión";
    else if (a.lower>=a.body*2 && a.upper<=a.body*1.2) { pattern="Posible MARTILLO"; bias=last.color==="green"?"ALCISTA":"INDEFINIDA"; }
    else if (a.upper>=a.body*2 && a.lower<=a.body*1.2) { pattern="Posible ESTRELLA FUGAZ"; bias=last.color==="red"?"BAJISTA":"INDEFINIDA"; }
    const prevTop=Math.min(prev.bodyTop,prev.bodyBottom), prevBottom=Math.max(prev.bodyTop,prev.bodyBottom);
    const lastTop=Math.min(last.bodyTop,last.bodyBottom), lastBottom=Math.max(last.bodyTop,last.bodyBottom);
    const engulf=lastTop<=prevTop && lastBottom>=prevBottom && last.color!==prev.color && a.body>b.body*1.05;
    if (engulf) {
      pattern=last.color==="green"?"Posible ENVOLVENTE ALCISTA":"Posible ENVOLVENTE BAJISTA";
      bias=last.color==="green"?"ALCISTA":"BAJISTA";
    }
    if (pattern==="Sin patrón claro" && candles.length>=3) {
      const recent=candles.slice(-3);
      if (recent.every(c=>c.color==="green")) bias="ALCISTA";
      else if (recent.every(c=>c.color==="red")) bias="BAJISTA";
    }
    return {candles,pattern,bias};
  }

  function scanFrame(now) {
    if (!stream || video.readyState < 2 || busy) { raf = requestAnimationFrame(scanFrame); return; }
    if (now - lastFrame < 300) { raf = requestAnimationFrame(scanFrame); return; }
    lastFrame = now; busy = true;
    try {
      const reading = measure(mode.value);
      const w=640,h=360,x0=Math.floor(w*.13),x1=Math.floor(w*.91),y0=Math.floor(h*.12),y1=Math.floor(h*.88);
      const framePixels=ctx.getImageData(0,0,w,h).data;
      // Los patrones se procesan exclusivamente en modo velas:
      // el gráfico de líneas nunca se interpreta como cuerpos o mechas.
      const patternReading=(mode.value==="candles")?detectCandlePatterns(framePixels,w,h,x0,x1,y0,y1):null;
      if (timedScan && reading.valid) timedScan.samples.push(reading.direction);
      const patternEl=document.getElementById("camera-pattern-reading");
      if (mode.value==="line") {
        if(patternEl) patternEl.textContent="Modo líneas · reconocimiento de patrones de velas desactivado.";
      } else if (mode.value==="double") {
        if(patternEl) patternEl.textContent="Elegí Velas japonesas para reconocer patrones; el modo doble no clasifica figuras.";
      } else if (patternReading && patternReading.candles.length>=2) {
        const patternText=patternReading.pattern+" · "+patternReading.candles.length+" velas aproximadas";
        if(patternEl) patternEl.textContent=patternText;
        if(timedScan && patternReading.pattern!=="Sin patrón claro") timedScan.patterns.push(patternReading.pattern);
      } else if(patternEl) {
        patternEl.textContent="No se distinguen suficientes velas. Mejorá el encuadre.";
      }
      frameCount++;
      if (!fpsAt) fpsAt = now;
      if (now - fpsAt >= 1000) {
        fps.textContent = String(frameCount); frameCount = 0; fpsAt = now;
      }
      if (!reading.valid) {
        quality.textContent = "BAJA";
        bias.textContent = "GRÁFICO NO RECONOCIDO";
        detail.textContent = "No se detecta un trazo continuo suficiente. Acercá la cámara, evitá reflejos y encuadrá solo el gráfico.";
        history = [];
      } else {
        quality.textContent = reading.confidence + "%";
        history.push(reading.direction);
        if (history.length > 6) history.shift();
        const stableCount = history.filter(x => x === reading.direction).length;
        const stable = stableCount >= 5;
        bias.textContent = reading.direction === "LATERAL"
          ? "MOVIMIENTO LATERAL" : reading.direction + (stable ? " · ESTABLE" : " · EN OBSERVACIÓN");
        detail.textContent = "Trayectoria visual: " + (reading.slope > 0 ? "sube" : reading.slope < 0 ? "baja" : "sin cambio claro") +
          " · cobertura " + Math.round(reading.coverage * 100) + "% · muestras " + reading.found +
          ". " + (stable ? "Dirección repetida en varios fotogramas; todavía requiere confirmación." : "Esperando lecturas consistentes.");
        if (now - lastReport > 1800) {
          lastReport = now;
          window.dispatchEvent(new CustomEvent("iqpro-camera-reading", { detail: {
            mode: mode.value, direction: reading.direction, quality: reading.confidence,
            stable, samples: reading.found, coverage: reading.coverage,
            green: reading.green, red: reading.red, timestamp: Date.now(),
            source: "camera-visual-estimate"
          }}));
        }
      }
    } catch (error) {
      detail.textContent = "No se pudo procesar este fotograma. Reencuadrá el gráfico e intentá nuevamente.";
    } finally {
      busy = false;
      raf = requestAnimationFrame(scanFrame);
    }
  }

  async function start() {
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus("La cámara requiere HTTPS y un navegador compatible."); return;
    }
    try {
      setStatus("Solicitando permiso para usar la cámara…");
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" },
          width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30, max: 30 } }
      });
      video.srcObject = stream;
      await video.play();
      startBtn.disabled = true; stopBtn.disabled = false;
      if (scanBtn) scanBtn.disabled = false;
      resetReadings();
      setStatus("Cámara activa · mantené el gráfico completo dentro del recuadro.");
      raf = requestAnimationFrame(scanFrame);
    } catch (error) {
      if (stream) stream.getTracks().forEach(track => track.stop());
      stream = null;
      setStatus(error.name === "NotAllowedError"
        ? "Permiso denegado. Habilitá la cámara para este sitio desde el navegador."
        : "No se pudo iniciar la cámara: " + error.message);
    }
  }
  function finishTimedScan() {
    if (!timedScan) return;
    const samples = timedScan.samples.slice();
    const patterns = timedScan.patterns.slice();
    timedScan = null;
    scanBtn.disabled = false;
    scanBtn.textContent = "⏱ ESCANEAR 10 SEGUNDOS";
    const usable = samples.filter(x => x === "ALCISTA" || x === "BAJISTA");
    const up = usable.filter(x => x === "ALCISTA").length;
    const down = usable.filter(x => x === "BAJISTA").length;
    const total = usable.length;
    const dominant = up > down ? "ALCISTA" : down > up ? "BAJISTA" : "INDEFINIDA";
    const share = total ? Math.max(up, down) / total : 0;
    if (total < 10 || share < 0.65 || dominant === "INDEFINIDA") {
      scanResult.textContent = "LECTURA INSUFICIENTE · ESPERAR. No hubo suficientes muestras consistentes en los 10 segundos.";
      bias.textContent = "ESPERAR";
    } else {
      const commonPattern=patterns.filter(p=>p!=="Sin patrón claro").slice(-1)[0];
      scanResult.textContent = "TENDENCIA VISUAL " + dominant + " · CONSENSO " + Math.round(share * 100) + "% (" + total + " muestras)." + (commonPattern ? " · "+commonPattern : "") + " No predice la próxima vela; confirmá con el gráfico y una vela cerrada.";
      bias.textContent = "TENDENCIA " + dominant;
    }
    setStatus("Escaneo de 10 segundos finalizado · podés volver a escanear.");
  }
  function beginTimedScan() {
    if (!stream) { setStatus("Primero activá la cámara y permití el acceso."); return; }
    if (timedScan) return;
    timedScan = { samples: [], patterns: [], timer: null };
    scanBtn.disabled = true;
    scanBtn.textContent = "🔎 ANALIZANDO… 10 S";
    scanResult.textContent = "Analizando el movimiento visual durante 10 segundos… mantené el celular quieto.";
    setStatus("Escaneo en curso · mantené el gráfico completo encuadrado.");
    timedScan.timer = setTimeout(finishTimedScan, 10000);
  }
  mode.addEventListener("change", () => {
    resetReadings();
    const patternEl=document.getElementById("camera-pattern-reading");
    if(patternEl) patternEl.textContent=mode.value==="line"
      ? "Modo líneas · se analiza el recorrido, sin colores de velas ni patrones."
      : mode.value==="double"
        ? "Modo doble · para patrones detallados, elegí Velas japonesas."
        : "Esperando imagen de velas verdes y rojas…";
    setStatus("Modo actualizado · esperando una nueva lectura.");
  });
  if (scanBtn) scanBtn.addEventListener("click", beginTimedScan);
  startBtn.addEventListener("click", start);
  stopBtn.addEventListener("click", stop);
  window.addEventListener("pagehide", stop);
  stopBtn.disabled = true;
  if (scanBtn) scanBtn.disabled = true;
}
