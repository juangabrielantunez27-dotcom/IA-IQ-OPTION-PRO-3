import { evaluateSignal, calculateRSI } from "./engine.js";
import { analyzeNextCandleScript } from "./script-proxima-vela.js";
import { analyzeCrtRange } from "./crt-range.js";
import { analyzeRainbowEma } from "./arcoiris-ema.js";
import { evaluateIntegratedSignal } from "./integrated-signal.js";
import { analyzeBigValuePremium } from "./big-value-premium.js";
import { analyzeAdditionalIntelligence } from "./intelligence.js";
import { summarizePerformance, assessLossStreak, backtestEmaCross, getSignalExpiry } from "./intelligence-lab.js";
import { buildUltraIntelligenceReport } from "./ultra-intelligence.js";
import { getAssetLabel, assetMatchesSearch } from "./asset-names.js";

const $ = (id) => document.getElementById(id);
const tg = window.Telegram?.WebApp;
tg?.ready?.();
tg?.expand?.();
try { if (tg?.setHeaderColor) tg.setHeaderColor("#080d19"); if (tg?.setBackgroundColor) tg.setBackgroundColor("#080d19"); } catch {}

const marketLabels = {"binary-options":"BINARIAS","turbo-options":"TURBO","blitz-options":"BLITZ"};
let latest = null;
let entryTargetAt = null;
let entryClockInterval = null;
let allAssets = [];
let voiceEnabled = false;
let browserAlertsEnabled = false;
let lastSpokenSignal = "";
let currentVoiceAudio = null;
let stats = {wins:0,losses:0};
let signalHistory = [];
let accountMode = "DEMO";
try { const savedAccountMode = localStorage.getItem("iqpro3-account-mode"); if (["DEMO","REAL"].includes(savedAccountMode)) accountMode = savedAccountMode; } catch {}
let autoRadarInterval = null;
let lastRadarAlert = "";
try {
  const savedStats = JSON.parse(localStorage.getItem("iqpro3-mini-stats"));
  if (savedStats && Number.isFinite(savedStats.wins) && Number.isFinite(savedStats.losses)) stats = {wins:Math.max(0,savedStats.wins),losses:Math.max(0,savedStats.losses)};
  const savedHistory = JSON.parse(localStorage.getItem("iqpro3-signal-history"));
  if (Array.isArray(savedHistory)) signalHistory = savedHistory.slice(0,200).map(item => ({...item, accountMode: item.accountMode === "REAL" ? "REAL" : "DEMO"}));
} catch {}
const analysisModes = {
  impulso: {label:"📈 IMPULSO", name:"IMPULSO"},
  reversion: {label:"🔄 REVERSIÓN", name:"REVERSIÓN"},
  ruptura: {label:"📉 RUPTURA", name:"RUPTURA"},
  auto: {label:"⚛️ AUTO", name:"AUTO"}
};
const allModeKeys = Object.keys(analysisModes);
let selectedModes = [...allModeKeys];
let selectedChartMode = "candles";
let selectedTimeframe = "M1";
let lastIntrabarSample = null;
let lockedIntrabarCandleKey = null;
let lockedIntrabarDirection = null;
let lockedIntegratedCandleKey = null;
let lockedIntegratedDirection = null;
function candleSignalKey(payload){
  const live=payload?.liveCandle;
  const from=Date.parse(live?.from);
  return Number.isFinite(from) ? String(payload?.symbol||$("asset")?.value||"")+"|"+from : null;
}
function stabilizeIntegratedSignal(integrated,payload){
  const key=candleSignalKey(payload);
  if(!key||!integrated?.direction) return integrated;
  if(key!==lockedIntegratedCandleKey){
    lockedIntegratedCandleKey=key;
    lockedIntegratedDirection=integrated.direction;
  }else{
    integrated.direction=lockedIntegratedDirection;
    integrated.status=(lockedIntegratedDirection==="CALL"?"COMPRAR ↑ · CALL":"VENDER ↓ · PUT")+" · SEÑAL "+integrated.quality;
    integrated.reason="Dirección fijada para esta vela M1; se mantiene hasta que comience la siguiente. "+integrated.reason;
  }
  return integrated;
}
let integratedStrategyState = {script:null,rainbow:null,crt:null,bigValue:null};
let crtRefreshInterval = null;
const timeframeSeconds = { S15:15, S30:30, M1:60, M2:120 };
function getTimeframeSeconds(){ return timeframeSeconds[selectedTimeframe] || 60; }
function getTimeframeLabel(){ return ({S15:"15 segundos",S30:"30 segundos",M1:"1 minuto",M2:"2 minutos"})[selectedTimeframe] || "1 minuto"; }
try { const saved = localStorage.getItem("iqpro3-timeframe"); if (timeframeSeconds[saved]) selectedTimeframe = saved; } catch {}
try {
  const savedChartMode = localStorage.getItem("iqpro3-chart-mode");
  if (savedChartMode === "line" || savedChartMode === "candles") selectedChartMode = savedChartMode;
} catch {}
try {
  const savedModes = JSON.parse(localStorage.getItem("iqpro3-analysis-modes"));
  if (Array.isArray(savedModes)) {
    const valid = savedModes.filter(mode => analysisModes[mode]);
    if (valid.length) selectedModes = valid;
  }
} catch {}
function setSelectedModes(modes, announce = true){
  selectedModes = allModeKeys.filter(mode => modes.includes(mode));
  if (!selectedModes.length) selectedModes = [...allModeKeys];
  try { localStorage.setItem("iqpro3-analysis-modes", JSON.stringify(selectedModes)); } catch {}
  document.querySelectorAll("[data-analysis-mode]").forEach(button => {
    const active = selectedModes.includes(button.dataset.analysisMode);
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  const label = selectedModes.length === 4 ? "LAS 4 ESTRATEGIAS" : selectedModes.map(mode => analysisModes[mode].name).join(" + ");
  const resultMode = $("result-mode");
  if(resultMode) resultMode.textContent = label;
  if(announce) setStatus("Estrategias activas: " + label + ". Tocá Analizar ahora cuando quieras.");
}
function setChartMode(mode, announce = true){
  if (!["line", "candles"].includes(mode)) return;
  selectedChartMode = mode;
  try { localStorage.setItem("iqpro3-chart-mode", mode); } catch {}
  document.querySelectorAll("[data-chart-mode]").forEach(button => {
    const active = button.dataset.chartMode === mode;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  const label = mode === "line" ? "LÍNEAS" : "VELAS JAPONESAS";
  const title = $("chart-title");
  if (title) title.textContent = mode === "line" ? "Gráfico de líneas" : "Gráfico de velas";
  const tag = $("chart-mode-tag");
  if (tag) tag.textContent = (mode === "line" ? "LÍNEAS · M1" : "VELAS · M1");
  if (announce) setStatus("Método elegido: " + label + ". El robot analizará usando ese formato.");
}
function candlesForSelectedChart(candles){
  if (selectedChartMode === "candles") return candles;
  return candles.map((c, i) => {
    const close = Number(c.close);
    const open = i > 0 ? Number(candles[i - 1].close) : Number(c.open ?? close);
    return { open, high: Math.max(open, close), low: Math.min(open, close), close, to: c.to };
  });
}
function getAccountHistory(){ return signalHistory.filter(item => (item.accountMode || "DEMO") === accountMode); }
function renderStats(){ const rows=getAccountHistory(); stats={wins:rows.filter(x=>x.outcome==="WIN").length,losses:rows.filter(x=>x.outcome==="LOSS").length}; $("wins").textContent=stats.wins; $("losses").textContent=stats.losses; const total=stats.wins+stats.losses; $("winrate").textContent=total?Math.round(stats.wins/total*100)+"%":"—"; const tag=$("stats-account-label"); if(tag)tag.textContent="REGISTRO "+accountMode; }
function renderHistory(){
  const root=$("signal-history"); if(!root)return;
  root.innerHTML="";
  const visibleHistory=getAccountHistory();
  if(!visibleHistory.length){root.innerHTML='<p class="history-empty">Todavía no hay resultados registrados en '+accountMode+'. Analizá un activo y marcá WIN o LOSS al finalizar.</p>';return;}
  visibleHistory.slice(0,20).forEach(item=>{
    const row=document.createElement("div");row.className="history-row";
    const main=document.createElement("div");main.className="history-main";
    const symbol=document.createElement("b");symbol.textContent=getAssetLabel(item.symbol||"Activo");
    const detail=document.createElement("small");detail.textContent=new Date(item.at).toLocaleString("es-AR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})+" · "+(item.direction==="CALL"?"COMPRA ↑":"VENTA ↓")+" · Fuerza "+item.strength+"/100";
    main.append(symbol,detail);
    const outcome=document.createElement("strong");outcome.className=item.outcome==="WIN"?"history-win":"history-loss";outcome.textContent=item.outcome;
    row.append(main,outcome);root.append(row);
  });
}
function saveHistory(){try{localStorage.setItem("iqpro3-signal-history",JSON.stringify(signalHistory.slice(0,200)));}catch{}renderHistory();}
function recordOutcome(outcome){
  if(!latest?.signal)return;
  const symbol=$("asset").value;
  signalHistory.unshift({symbol,direction:latest.signal,strength:latest.technicalStrength,outcome,at:Date.now(),market:$("market").value,chartMode:selectedChartMode,accountMode});
  signalHistory=signalHistory.slice(0,200);
  saveHistory();renderStats();$("win-btn").disabled=true;$("loss-btn").disabled=true;
  renderDiscipline();
  setStatus(outcome+" registrado. El historial quedó guardado en este dispositivo.");
}

function renderDiscipline(){
  const summary=$("performance-summary"), alert=$("discipline-alert");
  if(!summary||!alert)return;
  const accountHistory=getAccountHistory();
  const report=summarizePerformance(accountHistory), streak=assessLossStreak(accountHistory);
  const rows=Object.entries(report.byAsset).sort((a,b)=>b[1].samples-a[1].samples).slice(0,5);
  summary.textContent=accountMode+" · GENERAL: "+report.overall.samples+" resultados · "+(report.overall.winRate===null?"sin tasa":report.overall.winRate+"% WIN")+
    " · COMPRA "+(report.byDirection.CALL.winRate===null?"—":report.byDirection.CALL.winRate+"%")+
    " · VENTA "+(report.byDirection.PUT.winRate===null?"—":report.byDirection.PUT.winRate+"%");
  if(rows.length)summary.textContent+=" · ACTIVOS: "+rows.map(([name,data])=>name+" "+data.samples+" ("+(data.winRate===null?"—":data.winRate+"%")+")").join(" | ");
  alert.textContent=streak.level+" · "+streak.message;
  alert.classList.toggle("risk-warning",streak.consecutiveLosses>=2);
}
async function runHistoricalTest(){
  const button=$("backtest-run"),output=$("backtest-results");
  if(!button||!output)return;
  const symbol=$("asset").value,market=$("market").value;
  if(!symbol){output.textContent="Elegí primero un activo disponible.";return;}
  button.disabled=true;output.textContent="Descargando velas históricas para simular…";
  try{
    const url="/api/candles?"+new URLSearchParams({symbol,timeframe:"M1",market});
    const response=await fetch(url,{cache:"no-store"}),payload=await response.json();
    if(!response.ok)throw new Error(payload.error||"No se pudieron obtener velas históricas.");
    const result=backtestEmaCross(payload.candles||[],1);
    output.textContent=result.ready
      ? "SIMULACIÓN EMA 10/20 · "+result.samples+" señales · "+result.wins+" WIN · "+result.losses+" LOSS · "+result.draws+" empate(s) · "+(result.winRate===null?"sin tasa":result.winRate+"% WIN")+". "+result.message
      : result.message;
  }catch(error){output.textContent="No se pudo completar la simulación: "+error.message;}
  finally{button.disabled=false;}
}
function setStatus(text){ $("status").textContent=text; }
function setRobotMood(mood,label){
  const stage=$("android-stage");if(!stage)return;
  stage.classList.remove("call","put","analyzing");
  if(["call","put","analyzing"].includes(mood))stage.classList.add(mood);
  $("android-state").textContent=label||({call:"SEÑAL ALCISTA ↑ DETECTADA",put:"SEÑAL BAJISTA ↓ DETECTADA",analyzing:"ANALIZANDO MERCADO"}[mood]||"LISTO PARA ANALIZAR");
}
function fmt(value){ return Number(value).toFixed(5); }
function updateEntryCountdown(entryAt){
  if(entryClockInterval){clearInterval(entryClockInterval);entryClockInterval=null;}
  entryTargetAt=Number.isFinite(entryAt)?entryAt:null;
  const tick=()=>{
    const countdown=$("entry-countdown"),status=$("entry-status");
    if(!countdown||!status)return;
    if(!entryTargetAt){countdown.textContent="—";status.textContent="Sin señal habilitada";return;}
    const remaining=entryTargetAt-Date.now();
    if(remaining>0){
      const total=Math.ceil(remaining/1000),minutes=Math.floor(total/60),seconds=total%60;
      countdown.textContent=String(minutes).padStart(2,"0")+":"+String(seconds).padStart(2,"0");
      status.textContent="Prepará la operación · apertura de la próxima vela M1";
    }else if(remaining>=-10000){
      countdown.textContent="00:00";
      status.textContent="Momento previsto · verificá que la señal siga vigente";
    }else{
      countdown.textContent="VENCIDA";
      status.textContent="Ventana cerrada · analizá nuevamente antes de otra entrada";
      clearInterval(entryClockInterval);entryClockInterval=null;
    }
  };
  tick();
  if(entryTargetAt)entryClockInterval=setInterval(tick,250);
}
async function speakRobot(message){
  if(!voiceEnabled) return;
  try {
    if(currentVoiceAudio){currentVoiceAudio.pause();currentVoiceAudio=null;}
    setStatus("🎙️ Preparando voz Efrayn…");
    const response=await fetch("/api/speech",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({text:message})});
    if(!response.ok){let detail="No se pudo generar el audio.";try{const data=await response.json();detail=data.error||detail;}catch{}throw new Error(detail);}
    const audioBlob=await response.blob();
    const audioUrl=URL.createObjectURL(audioBlob);
    const audio=new Audio(audioUrl);
    currentVoiceAudio=audio;
    audio.onplay=()=>setStatus("🔊 Voz Efrayn activada · asistente hablando.");
    audio.onended=()=>{URL.revokeObjectURL(audioUrl);if(currentVoiceAudio===audio)currentVoiceAudio=null;setStatus("✓ Voz Efrayn lista.");};
    audio.onerror=()=>{URL.revokeObjectURL(audioUrl);if(currentVoiceAudio===audio)currentVoiceAudio=null;setStatus("No se pudo reproducir el audio. Revisá el navegador.");};
    await audio.play();
  } catch(error) {
    // Fallback gratuito del navegador cuando ElevenLabs no permite generar audio.
    try {
      if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
        throw new Error("Este navegador no ofrece voz integrada. Probá abrir el robot en Chrome.");
      }
      const synth = window.speechSynthesis;
      synth.cancel();
      const utterance = new SpeechSynthesisUtterance(message);
      const voices = synth.getVoices();
      const spanishVoices = voices.filter(v => /^es(-|_)/i.test(v.lang));
      const preferred = spanishVoices.find(v => /argentina|argentina|mexico|latin/i.test(v.name + " " + v.lang)) || spanishVoices[0];
      if (preferred) {
        utterance.voice = preferred;
        utterance.lang = preferred.lang;
      } else {
        utterance.lang = "es-AR";
      }
      utterance.rate = 1.04;
      utterance.pitch = 1.08;
      utterance.volume = 1;
      utterance.onstart = () => setStatus("🔊 Voz gratuita del dispositivo activada.");
      utterance.onend = () => setStatus("✓ Voz del dispositivo lista.");
      utterance.onerror = () => setStatus("⚠️ El dispositivo no pudo reproducir la voz. Probá en Chrome.");
      synth.speak(utterance);
    } catch(fallbackError) {
      setStatus("⚠️ No se pudo activar la voz: " + fallbackError.message);
    }
  }
}
function emaSeries(values,period){
  if(!Array.isArray(values)||values.length<period)return [];
  const out=new Array(values.length).fill(null);
  let value=values.slice(0,period).reduce((a,b)=>a+b,0)/period;
  out[period-1]=value;
  const alpha=2/(period+1);
  for(let i=period;i<values.length;i++){value+=(values[i]-value)*alpha;out[i]=value;}
  return out;
}
function renderTechnicalSignalReport(result,payload,entryAt){
  const put=(id,value)=>{const node=$(id);if(node)node.textContent=value;};
  const candles=(payload?.candles||[]).filter(c=>[c.open,c.high,c.low,c.close].every(v=>Number.isFinite(Number(v))));
  const closes=candles.map(c=>Number(c.close));
  const price=Number(payload?.liveCandle?.close??closes.at(-1));
  const digits=price>=100?3:5;
  const fmtLevel=v=>Number.isFinite(v)?v.toFixed(digits):"—";
  const rsi=closes.length>=15?calculateRSI(closes,14):null;
  const macdFast=emaSeries(closes,12),macdSlow=emaSeries(closes,26);
  const macdLine=closes.map((_,i)=>macdFast[i]===null||macdSlow[i]===null?null:macdFast[i]-macdSlow[i]);
  const usableMacd=macdLine.filter(Number.isFinite);
  const signalLine=emaSeries(usableMacd,9);
  const macd=usableMacd.length&&signalLine.length?usableMacd.at(-1):null;
  const hist=macd!==null?macd-signalLine.at(-1):null;
  const highs=candles.slice(-30).map(c=>Number(c.high)).filter(Number.isFinite);
  const lows=candles.slice(-30).map(c=>Number(c.low)).filter(Number.isFinite);
  const below=lows.filter(v=>v<=price),above=highs.filter(v=>v>=price);
  const support=below.length?Math.max(...below):(lows.length?Math.min(...lows):null);
  const resistance=above.length?Math.min(...above):(highs.length?Math.max(...highs):null);
  const direction=result?.signal;
  put("report-direction",direction==="CALL"?"CALL ↑ · ALCISTA":direction==="PUT"?"PUT ↓ · BAJISTA":"SIN SEÑAL VÁLIDA");
  put("report-entry",entryAt?new Date(entryAt).toLocaleTimeString("es-AR",{hour:"2-digit",minute:"2-digit",second:"2-digit",timeZone:"America/Argentina/Buenos_Aires"}):"—");
  put("report-expiry",entryAt?new Date(entryAt+60000).toLocaleTimeString("es-AR",{hour:"2-digit",minute:"2-digit",second:"2-digit",timeZone:"America/Argentina/Buenos_Aires"})+" · 1 MIN":"1 MINUTO");
  const score=Number.isFinite(result?.integratedSignal?.strength)?result.integratedSignal.strength:result?.technicalStrength;
  put("report-confidence",Number.isFinite(score)?Math.round(score)+"/100":"—");
  put("report-rsi",Number.isFinite(rsi)?rsi.toFixed(1)+(rsi>=70?" · sobrecompra":rsi<=30?" · sobreventa":" · neutral"): "—");
  put("report-macd",hist===null?"—":(hist>=0?"Histograma positivo · sesgo alcista":"Histograma negativo · sesgo bajista")+" ("+hist.toFixed(digits)+")");
  put("report-support",fmtLevel(support));
  put("report-resistance",fmtLevel(resistance));
  let explanation="No hay datos suficientes para calcular RSI, MACD y niveles.";
  if(Number.isFinite(rsi)&&hist!==null){
    const macdText=hist>0?"histograma MACD positivo":hist<0?"histograma MACD negativo":"histograma MACD neutro";
    const rsiText=rsi>=70?"RSI en sobrecompra":rsi<=30?"RSI en sobreventa":"RSI en zona neutral";
    const levelText=Number.isFinite(support)&&Number.isFinite(resistance)
      ?" Precio "+fmtLevel(price)+"; soporte "+fmtLevel(support)+" y resistencia "+fmtLevel(resistance)+".":"";
    const reason=result?.integratedSignal?.reason||"La dirección se estima con la presión de la vela M1 y las lecturas técnicas.";
    explanation=reason+" "+rsiText+" ("+rsi.toFixed(1)+") y "+macdText+"."+levelText;
  }
  put("report-explanation",explanation);
  put("signal-report-timeframe","M1 · 1 MIN");
}
function renderSignal(result, payload){
  const card=$("signal-card"); card.classList.remove("call","put","neutral");
  const analyzeButton=$("analyze");
  analyzeButton.classList.remove("call","put","neutral");
  const signal=result.signal;
  const candidate=result.preAlert?.direction||null;
  const direction=signal||candidate;
  const opportunityOnly=!signal&&!!candidate;
  analyzeButton.classList.add(direction==="CALL"?"call":direction==="PUT"?"put":"neutral");
  $("result-mode").textContent = result.integratedSignal ? "MOTOR ÚNICO · CONFLUENCIA" : (selectedModes.length === 4 ? "LAS 4 ESTRATEGIAS" : selectedModes.map(mode => analysisModes[mode].name).join(" + "));
  setRobotMood(direction==="CALL"?"call":direction==="PUT"?"put":"neutral", opportunityOnly ? (result.preAlert?.status||"POSIBLE ENTRADA") : undefined);
  card.classList.add(direction==="CALL"?"call":direction==="PUT"?"put":"neutral");
  const signalLevel=$("signal-level");
  signalLevel.classList.remove("light-green","light-yellow","light-red");
  signalLevel.classList.add((result.marketLight||"").startsWith("VERDE")?"light-green":(result.marketLight||"").startsWith("ROJO")?"light-red":"light-yellow");
  signalLevel.textContent=result.integratedSignal?(signal?"MOTOR ÚNICO · "+result.integratedSignal.status:"M1 VÁLIDA · FALTA CONFLUENCIA"):result.liveSignal?(signal?"LECTURA DIRECTA DE VELA M1 · "+(signal==="CALL"?"PRESIÓN COMPRADORA":"PRESIÓN VENDEDORA"):"SIN VELA M1 VÁLIDA"):((result.marketLight||"AMARILLO · ESPERAR CONFIRMACIÓN")+" · "+(signal?"PUNTAJE "+result.tradeScore+"/6":opportunityOnly?"PREALERTA "+(direction==="CALL"?"COMPRA":"VENTA")+" · "+result.tradeScore+"/6":Number.isInteger(result.tradeScore)?"COMPRA "+(result.tradeScores?.CALL??0)+"/6 · VENTA "+(result.tradeScores?.PUT??0)+"/6":"SIN DIRECCIÓN CLARA"));
  $("signal-title").textContent=signal?(signal==="CALL"?"PRÓXIMA M1: ALCISTA ↑":"PRÓXIMA M1: BAJISTA ↓"):opportunityOnly?("POSIBLE "+(direction==="CALL"?"ALCISTA ↑":"BAJISTA ↓")+" · SIN CONFIRMAR"):(result.integratedSignal?"ESPERAR · SIN CONFLUENCIA":"ESPERAR · SIN DIRECCIÓN CLARA");
  $("signal-message").textContent=signal
    ? (signal==="CALL"?"🟢 PRÓXIMA VELA M1: ALCISTA ↑. ":"🔴 PRÓXIMA VELA M1: BAJISTA ↓. ")+(result.integratedSignal?.reason||"La señal reúne confirmaciones técnicas internas. Es una estimación, no una certeza.")
    : opportunityOnly
      ? (result.preAlert?.status||"Candidata detectada; todavía no está confirmada.")+". "+(result.qualityGate?.blockers?.length?"Protección: "+result.qualityGate.blockers[0]:"La dirección coincide con los filtros iniciales, pero falta validación final.")+" No es una orden de entrada."
      : result.integratedSignal
        ? "🟠 "+result.integratedSignal.reason
      : Number.isInteger(result.tradeScore)
        ? "🟠 COMPRA "+(result.tradeScores?.CALL??0)+"/6 · VENTA "+(result.tradeScores?.PUT??0)+"/6. "+(result.qualityGate?.blockers?.length ? "Control de calidad: "+result.qualityGate.blockers[0]+" " : "Se necesita dirección clara, al menos 3/6 y ventaja mínima de un punto. ")+"Sin entrada por ahora."
        : "🟠 El mercado está mezclado o sin una dirección clara. No se fuerza una señal.";
  $("score").innerHTML=result.technicalStrength+'<small>%</small>';
  $("score-bar").style.width=result.technicalStrength+"%";
  $("result-asset").textContent=getAssetLabel(payload.symbol||$("asset").value);
  const requested=Math.min(180,Math.max(1,Number($("minutes").value)||1));
  const now=Date.now();
  const candleMs=60000;
  const liveCloseAt=Date.parse(payload?.liveCandle?.to);
  const entryAt=signal?(Number.isFinite(liveCloseAt)&&liveCloseAt>now-3000?liveCloseAt:Math.ceil(now/candleMs)*candleMs):null;
  renderTechnicalSignalReport(result,payload,entryAt);
  const candidates=entryAt?[...(payload.expirations||[]).map(x=>Number(x)*1000).filter(x=>Number.isFinite(x)&&x>entryAt),...(payload.expirationSizesSeconds||[]).map(Number).filter(x=>Number.isInteger(x)&&x>0).map(x=>entryAt+x*1000)]:[];
  const unique=[...new Set(candidates)];
  const expiry=unique.sort((a,b)=>Math.abs(a-entryAt-requested*60000)-Math.abs(b-entryAt-requested*60000))[0];
  if(expiry){const secs=Math.round((expiry-entryAt)/1000);$("expiry-result").textContent=secs%60===0?(secs/60)+" min":secs+" seg";}else{$("expiry-result").textContent=signal?"No informado":"—";}
  $("entry-result").textContent=entryAt?new Date(entryAt).toLocaleTimeString("es-AR",{hour:"2-digit",minute:"2-digit",second:"2-digit",timeZone:"America/Argentina/Buenos_Aires"}):"SIN ENTRADA";
  const liveEntry=$("live-entry-time"),liveStrength=$("live-strength");
  if(liveEntry)liveEntry.textContent=entryAt?new Date(entryAt).toLocaleTimeString("es-AR",{hour:"2-digit",minute:"2-digit",timeZone:"America/Argentina/Buenos_Aires"}):"ESPERANDO SEÑAL";
  if(liveStrength)liveStrength.textContent=Number.isFinite(Number(result.technicalStrength))?Math.round(result.technicalStrength)+"%":"—%";
  updateEntryCountdown(entryAt);
  const validity=getSignalExpiry(payload.lastCandleAt||payload.candles?.at(-1)?.to,Date.now(),60);
  const validityNode=$("signal-validity");
  if(validityNode)validityNode.textContent=signal?(validity?"VÁLIDA HASTA "+new Date(validity).toLocaleTimeString("es-AR",{hour:"2-digit",minute:"2-digit",second:"2-digit",timeZone:"America/Argentina/Buenos_Aires"})+" · REANALIZAR DESPUÉS":"LECTURA VENCIDA · REANALIZAR"):"SIN SEÑAL";
  if(signal&&browserAlertsEnabled&&"Notification" in window&&Notification.permission==="granted")new Notification("IA IQ OPTION PRO 3 · "+(signal==="CALL"?"COMPRA ↑":"VENTA ↓"),{body:getAssetLabel(payload.symbol||$("asset").value)+" · Revisá la señal y su vigencia."});
  $("ema10").textContent=fmt(result.ema10); $("ema20").textContent=fmt(result.ema20); $("rsi").textContent=result.rsi.toFixed(2);
  $("ema10-note").textContent=result.ema10>result.ema20?"Por encima de EMA 20":result.ema10<result.ema20?"Por debajo de EMA 20":"Sin diferencia";
  $("ema20-note").textContent=result.ema10>result.ema20?"Sesgo alcista":result.ema10<result.ema20?"Sesgo bajista":"Neutral";
  $("rsi-note").textContent=result.rsi>=70?"Zona alta":result.rsi<=30?"Zona baja":result.rsi>50?"Sobre 50":"Bajo 50";
  $("confirmations").textContent=(result.candleAudit||[]).concat(result.confirmations||[]).map(x=>"• "+x).join("   ");
  const ultraNode=$("ultra-summary");
  if(ultraNode){const ultra=result.ultraIntelligence;ultraNode.textContent=ultra?.ready?ultra.label+" · "+ultra.score+"/100 · "+(ultra.direction==="CALL"?"sesgo COMPRA":ultra.direction==="PUT"?"sesgo VENTA":"sin dirección candidata")+". Este índice mide confluencia técnica, no probabilidad de ganar.":"Esperando al menos 20 velas válidas.";}
  const patternBox=$("candle-patterns");
  if(patternBox){
    const reading=result.candlePatterns||{bias:"MIXTA / NEUTRAL",items:[],last:""};
    patternBox.innerHTML="";
    const bias=document.createElement("strong");bias.className="candle-bias";bias.textContent="Lectura de velas: "+reading.bias;
    patternBox.append(bias);
    [reading.last,...reading.items].filter(Boolean).forEach(line=>{const p=document.createElement("p");p.textContent="• "+line;patternBox.append(p);});
    const note=document.createElement("small");note.textContent="Los patrones describen el comportamiento observado; no predicen con certeza la próxima vela ni reemplazan los controles de riesgo.";
    patternBox.append(note);
  }
  const contextBox=$("confirmations");
  if(contextBox&&result.advancedContext){
    const ctx=result.advancedContext, extra=result.extraIntelligence||{};
    contextBox.textContent += "\\n• ESTRUCTURA: "+ctx.structure+" · LIQUIDEZ: "+ctx.liquidity+" · FVG: "+ctx.fvg+" · ZONA: "+ctx.orderBlock+" · AGOTAMIENTO: "+ctx.exhaustion+" · VOLATILIDAD: "+ctx.expansion;
    contextBox.textContent += "\\n• NUEVOS CONTROLES: "+(extra.zones||"—")+" · "+(extra.retest||"—")+" · "+(extra.trendShift||"—")+" · "+(extra.regime||"—");
    if(result.learning)contextBox.textContent += "\\n• HISTORIAL DEL ACTIVO: "+result.learning.samples+" muestras · "+(result.learning.rate===null?"sin tasa suficiente":result.learning.rate+"% WIN")+" · "+result.learning.note;
  }
  const trapBox=$("trap-detector");
  if(trapBox){
    trapBox.innerHTML="";
    const reading=result.trapGuard||{status:"SIN LECTURA",notes:["Ejecutá un análisis para revisar posibles trampas."]};
    const heading=document.createElement("strong");heading.className="trap-status";heading.textContent=reading.status;
    trapBox.append(heading);
    (reading.notes||[]).forEach(line=>{const p=document.createElement("p");p.textContent="• "+line;trapBox.append(p);});
    if(reading.levels){const small=document.createElement("small");small.textContent="Rango observado · resistencia: "+fmt(reading.levels.resistance)+" · soporte: "+fmt(reading.levels.support);trapBox.append(small);}
  }
  const speechKey=signal?"CONFIRMADA-"+signal:opportunityOnly?"OPORTUNIDAD-"+direction:"";
  if(speechKey && speechKey !== lastSpokenSignal){
    const phrase = opportunityOnly
      ? "¡Atención, guerrero! Hay una oportunidad " + direction + " en " + getAssetLabel(payload.symbol || $("asset").value) + ". Una estrategia la detecta, pero todavía falta consenso. Fuerza técnica: " + result.technicalStrength + " de 100. ¡Cuidado y concentración!"
      : direction === "CALL"
        ? "¡Poder al máximo! ¡COMPRA confirmada en " + (payload.symbol || $("asset").value) + "! Hora prevista de entrada " + new Date(entryAt).toLocaleTimeString("es-AR",{hour:"2-digit",minute:"2-digit",second:"2-digit",timeZone:"America/Argentina/Buenos_Aires"}) + ", hora argentina. Verificá que la señal siga vigente y controlá el riesgo."
        : "¡Atención, guerrero! ¡VENTA confirmada en " + (payload.symbol || $("asset").value) + "! Hora prevista de entrada " + new Date(entryAt).toLocaleTimeString("es-AR",{hour:"2-digit",minute:"2-digit",second:"2-digit",timeZone:"America/Argentina/Buenos_Aires"}) + ", hora argentina. Verificá que la señal siga vigente y controlá el riesgo.";
    speakRobot(phrase); lastSpokenSignal = speechKey;
  } else if(!speechKey){ lastSpokenSignal = ""; speakRobot("¡El mercado todavía no muestra una dirección clara! Seguimos buscando una oportunidad con mejores condiciones."); }
  updateDualEngine(result);
}

function updateDualEngine(result){
  const speed=$("engine-speed-state"),precision=$("engine-precision-state"),protection=$("engine-protection-state");
  if(!speed||!precision||!protection)return;
  const pre=result.preAlert,signal=result.signal,quality=result.qualityGate||{},trap=result.trapGuard||{};
  speed.textContent=pre?(pre.direction==="CALL"?"POSIBLE COMPRA":"POSIBLE VENTA"):"SIN OPORTUNIDAD";
  speed.classList.toggle("ready",!!pre);
  $("engine-speed-note").textContent=pre?"Detectó una candidata; todavía no equivale a una entrada.":"No fuerza una dirección cuando el mercado está mezclado.";
  precision.textContent=signal?(signal==="CALL"?"COMPRA VALIDADA":"VENTA VALIDADA"):"NO CONFIRMADA";
  precision.classList.toggle("ready",!!signal);
  $("engine-precision-note").textContent=result.liveSignal?(signal?"La dirección principal viene de la vela M1 en movimiento; EMA y tendencia son solo contexto.":"No hay una vela M1 válida para estimar dirección."):(signal?"Coincidencia de filtros técnicos y temporalidades.":"Exige confirmaciones adicionales antes de habilitar una señal.");
  const blocked=!!pre&&(quality.blockers?.length>0||trap.blocked);
  protection.textContent=blocked?"RIESGO DETECTADO":signal?"CONTROLES OK":"VIGILANDO";
  protection.classList.toggle("blocked",blocked);
  $("engine-protection-note").textContent=blocked?(quality.blockers?.[0]||trap.blockers?.[0]||"Señal bloqueada por protección."):"Controla volatilidad, trampas y datos desactualizados.";
  $("volatility-regime").textContent=quality.regime||quality.trend||"NO DISPONIBLE";
  $("volatility-adx").textContent=Number.isFinite(Number(quality.adx))?Number(quality.adx).toFixed(1):"—";
  $("volatility-atr").textContent=Number.isFinite(Number(quality.atrPct))?Number(quality.atrPct).toFixed(3)+"%":"—";
  const reasons=(result.confirmations||[]).filter(x=>/FILTRO DIRECCIONAL|CONFIRMACIÓN MULTITEMPORAL|CONTROL DE RIESGO|RÉGIMEN|ADX/i.test(x)).slice(0,5);
  $("signal-explanation").textContent=result.liveSignal?(signal?"RESULTADO PRINCIPAL: "+(signal==="CALL"?"ALCISTA ↑ / CALL":"BAJISTA ↓ / PUT")+". Lectura directa de la vela M1 en movimiento; el marcador de tendencia no participa.":"RESULTADO: ESPERAR porque no llegó una vela M1 abierta y válida.")+"\\n• EMA, RSI y tendencia quedan como información secundaria.":(signal?"RESULTADO: "+(signal==="CALL"?"COMPRA":"VENTA")+" confirmada.":pre?"CANDIDATA: "+(pre.direction==="CALL"?"COMPRA":"VENTA")+" detectada, pero todavía no está habilitada.":"RESULTADO: ESPERAR; no hay una dirección suficientemente confirmada.")+"\\n"+(reasons.length?reasons.map(x=>"• "+x).join("\\n"):"• Se necesitan datos cerrados y confirmaciones válidas.");
}
function toggleAutoRadar(){
  const button=$("auto-radar-toggle"),status=$("auto-radar-status");
  if(autoRadarInterval){
    clearInterval(autoRadarInterval);autoRadarInterval=null;
    button.textContent="▶ ACTIVAR RADAR AUTOMÁTICO";button.classList.remove("radar-on");button.setAttribute("aria-pressed","false");
    status.textContent="Desactivado · el escaneo manual sigue disponible.";return;
  }
  if(!allAssets.length){status.textContent="Todavía no hay activos cargados. Esperá a que IQ Option informe los mercados.";return;}
  button.textContent="Ⅱ DETENER RADAR AUTOMÁTICO";button.classList.add("radar-on");button.setAttribute("aria-pressed","true");
  status.textContent="Activo · revisa hasta 12 activos cada 3 minutos. Solo analiza y notifica.";
  scanMarkets();
  autoRadarInterval=setInterval(()=>{if(document.visibilityState!=="hidden"&&!$("scan-markets").disabled)scanMarkets();},180000);
}

function drawChart(candles, chartMode = selectedChartMode){
  const canvas=$("price-chart"), rect=canvas.getBoundingClientRect(), dpr=window.devicePixelRatio||1;
  canvas.width=Math.max(1,Math.floor(rect.width*dpr)); canvas.height=Math.floor(180*dpr);
  const ctx=canvas.getContext("2d"); ctx.scale(dpr,dpr); ctx.clearRect(0,0,rect.width,180);
  const values=candles.slice(-42); if(!values.length)return;
  const highs=values.map(c=>chartMode==="line"?Number(c.close):Number(c.high??c.close));
  const lows=values.map(c=>chartMode==="line"?Number(c.close):Number(c.low??c.close));
  const max=Math.max(...highs), min=Math.min(...lows), range=max-min||1;
  const pad=12, usable=rect.width-pad*2, step=usable/values.length, body=Math.max(3,step*.52);
  const y=v=>165-(v-min)/range*145;
  ctx.strokeStyle="#263650";ctx.lineWidth=1;
  for(let i=0;i<4;i++){const gy=15+i*48;ctx.beginPath();ctx.moveTo(0,gy);ctx.lineTo(rect.width,gy);ctx.stroke();}
  if(chartMode==="line"){
    ctx.strokeStyle="#39d7ff";ctx.lineWidth=2.4;ctx.beginPath();
    values.forEach((c,i)=>{const x=pad+i*step+step/2;const close=Number(c.close);if(i===0)ctx.moveTo(x,y(close));else ctx.lineTo(x,y(close));});
    ctx.stroke();
    const last=values.at(-1);ctx.fillStyle="#39d7ff";ctx.beginPath();ctx.arc(pad+(values.length-1)*step+step/2,y(Number(last.close)),3.5,0,Math.PI*2);ctx.fill();
    $("candle-count").textContent=values.length+" puntos";
  }else{
    values.forEach((c,i)=>{const open=Number(c.open??c.close),close=Number(c.close),high=Number(c.high??Math.max(open,close)),low=Number(c.low??Math.min(open,close));const x=pad+i*step+step/2;const up=close>=open;ctx.strokeStyle=up?"#29f39a":"#ff526d";ctx.fillStyle=ctx.strokeStyle;ctx.lineWidth=1.3;ctx.beginPath();ctx.moveTo(x,y(high));ctx.lineTo(x,y(low));ctx.stroke();const top=Math.min(y(open),y(close));const h=Math.max(2,Math.abs(y(open)-y(close)));ctx.fillRect(x-body/2,top,body,h);});
    $("candle-count").textContent=values.length+" velas";
  }
  // Arcoiris overlay: EMA 6 azul, EMA 14 amarilla y EMA 26 roja.
  const closes=candles.map(c=>Number(c.close));
  const ema=(period)=>{
    if(closes.length<period)return [];
    const alpha=2/(period+1),series=Array(closes.length).fill(null);
    let seed=0;for(let i=0;i<period;i++)seed+=closes[i];
    series[period-1]=seed/period;
    for(let i=period;i<closes.length;i++)series[i]=closes[i]*alpha+series[i-1]*(1-alpha);
    return series;
  };
  const from=Math.max(0,candles.length-42);
  [[6,"#3D8BFF",2],[14,"#FFD23D",2],[26,"#FF4D6D",2]].forEach(([period,color,width])=>{
    const series=ema(period);if(!series.length)return;
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();let started=false;
    for(let i=from;i<candles.length;i++){
      const v=series[i];if(!Number.isFinite(v))continue;
      const x=pad+(i-from)*step+step/2;
      if(!started){ctx.moveTo(x,y(v));started=true;}else ctx.lineTo(x,y(v));
    }
    if(started)ctx.stroke();
  });
}
function isOtcAsset(asset){
  return /(?:\bOTC\b|\(OTC\)|-OTC)$/i.test(String(asset?.name||""));
}
function renderAssetOptions(){
  const select=$("asset"), query=($("asset-search").value||"").trim().toLowerCase();
  const current=select.value, session=$("asset-session")?.value||"all";
  const matches=allAssets.filter(a=>{
    const otc=isOtcAsset(a);
    const sessionMatch=session==="all"||(session==="otc"&&otc)||(session==="normal"&&!otc);
    return sessionMatch&&assetMatchesSearch(a.name,query);
  }).sort((a,b)=>Number(b.is_open!==false)-Number(a.is_open!==false)||String(a.name).localeCompare(String(b.name)));
  select.innerHTML="";
  if(!matches.length){
    const option=document.createElement("option");option.value="";
    option.textContent=session==="otc"?"No hay activos OTC disponibles":session==="normal"?"No hay activos normales disponibles":query?"No hay coincidencias":"IQ Option no informó activos";
    select.append(option);return;
  }
  matches.forEach(a=>{
    const option=document.createElement("option");
    option.value=a.name;
    option.textContent=getAssetLabel(a.name)+(a.is_open===false?" · CERRADO":" · ABIERTO");
    option.disabled=a.is_open===false;
    select.append(option);
  });
  const preferred=matches.find(a=>a.name===current&&a.is_open!==false)||matches.find(a=>a.is_open!==false);
  if(preferred)select.value=preferred.name;
  else {select.selectedIndex=0;setStatus("Los activos encontrados para este filtro están cerrados. Elegí otro mercado o esperá su apertura.");}
}
async function loadAssets(){
  const market=$("market").value, select=$("asset"); select.innerHTML='<option value="">Consultando IQ Option...</option>';
  allAssets=[];
  try{
    const response=await fetch("/api/assets?market="+encodeURIComponent(market),{cache:"no-store"});
    const data=await response.json();
    if(!response.ok)throw new Error(data.error||"No se pudieron cargar los activos.");
    allAssets=(data.assets||[]).filter(a=>a&&typeof a.name==="string");
    renderAssetOptions();
    const openCount=allAssets.filter(a=>a.is_open!==false).length;
    const otcCount=allAssets.filter(isOtcAsset).length;
    const normalCount=allAssets.length-otcCount;
    setStatus(allAssets.length+" activos de IQ Option: "+normalCount+" normales y "+otcCount+" OTC · "+openCount+" abiertos · "+marketLabels[market]+".");
    if(!allAssets.length)throw new Error("IQ Option no informó activos habilitados para este mercado.");
  } catch(error){allAssets=[];select.innerHTML='<option value="">Activos no disponibles</option>';setStatus(error.message);}
}


function readCandlePatterns(candles) {
  const data = (candles || []).slice(-3).map(c => {
    const open=Number(c.open), close=Number(c.close), high=Number(c.high), low=Number(c.low);
    const range=Math.max(high-low, Number.EPSILON), body=Math.abs(close-open);
    return {open,close,high,low,range,body,upper:high-Math.max(open,close),lower:Math.min(open,close)-low,
      bullish:close>open,bearish:close<open,bodyRatio:body/range};
  }).filter(c => [c.open,c.close,c.high,c.low].every(Number.isFinite));
  if (!data.length) return {bias:"NEUTRAL", items:["No hay velas válidas para interpretar."]};
  const last=data.at(-1), prev=data.at(-2), first=data.at(-3);
  const items=[];
  let bullish=0, bearish=0;
  const add=(label,meaning,direction,weight=1)=>{items.push(label+": "+meaning);if(direction==="CALL")bullish+=weight;if(direction==="PUT")bearish+=weight;};
  if (data.length>=2) {
    if (last.bullish && prev.bearish && last.open<=prev.close && last.close>=prev.open)
      add("Envolvente alcista","la vela verde cubre el cuerpo rojo anterior; posible presión compradora.","CALL",2);
    else if (last.bearish && prev.bullish && last.open>=prev.close && last.close<=prev.open)
      add("Envolvente bajista","la vela roja cubre el cuerpo verde anterior; posible presión vendedora.","PUT",2);
    if (last.high<prev.high && last.low>prev.low) add("Vela interna","el precio quedó dentro del rango previo; puede anticipar expansión, sin dirección confirmada.","NEUTRAL",0);
  }
  if (data.length>=3 && first && prev) {
    const midpoint=(first.open+first.close)/2;
    if (first.bearish && prev.bodyRatio<0.35 && last.bullish && last.close>midpoint)
      add("Estrella de la mañana","posible giro alcista tras presión vendedora.","CALL",2);
    if (first.bullish && prev.bodyRatio<0.35 && last.bearish && last.close<midpoint)
      add("Estrella de la tarde","posible giro bajista tras presión compradora.","PUT",2);
    if (first.bullish && prev.bullish && last.bullish && last.close>prev.close && prev.close>first.close)
      add("Tres soldados blancos","tres cierres ascendentes; posible continuidad alcista.","CALL",2);
    if (first.bearish && prev.bearish && last.bearish && last.close<prev.close && prev.close<first.close)
      add("Tres cuervos negros","tres cierres descendentes; posible continuidad bajista.","PUT",2);
  }
  const body=Math.max(last.body,last.range*0.015);
  if (last.bodyRatio<=0.1) add("Doji","apertura y cierre muy próximos; indecisión, no señala compra ni venta.","NEUTRAL",0);
  else if (last.lower>=body*2 && last.upper<=body*0.7 && last.bodyRatio<0.4)
    add(last.bullish?"Martillo":"Hombre colgado","sombra inferior larga; puede señalar rechazo de precios bajos. El contexto decide si es giro o pausa.",last.bullish?"CALL":"NEUTRAL",1);
  else if (last.upper>=body*2 && last.lower<=body*0.7 && last.bodyRatio<0.4)
    add(last.bearish?"Estrella fugaz":"Martillo invertido","sombra superior larga; puede señalar rechazo de precios altos. Requiere confirmación.",last.bearish?"PUT":"NEUTRAL",1);
  else if (last.bodyRatio>=0.85)
    add(last.bullish?"Marubozu alcista":"Marubozu bajista","cuerpo amplio y sombras pequeñas; predominó "+(last.bullish?"la compra":"la venta")+".",last.bullish?"CALL":"PUT",1);
  else if (last.bodyRatio<0.3 && items.length===0)
    add("Peonza","cuerpo pequeño y sombras visibles; equilibrio e indecisión.","NEUTRAL",0);
  if (!items.length) add(last.bullish?"Vela verde":"Vela roja",last.bullish?"cerró por encima de su apertura; presión compradora en esta vela.":"cerró por debajo de su apertura; presión vendedora en esta vela.",last.bullish?"CALL":"PUT",0.5);
  const bias=bullish>bearish?"ALCISTA ↑":bearish>bullish?"BAJISTA ↓":"MIXTA / NEUTRAL";
  return {bias,items:items.slice(0,4),last:last.bullish?"Última vela: alcista (cierre > apertura).":last.bearish?"Última vela: bajista (cierre < apertura).":"Última vela: doji/neutra (cierre = apertura)."};
}


function assessMarketQuality(closes, candles) {
  const blockers = [], notes = [];
  if (!Array.isArray(candles) || candles.length < 50 || closes.length < 50) {
    return {ready:false,adx:null,atr:null,atrPct:null,bbWidthPct:null,trend:"NO DISPONIBLE",
      blockers:["Se requieren al menos 50 velas cerradas para validar tendencia y volatilidad."],notes:[]};
  }
  const bars = candles.slice(-60).map(c => ({
    open:Number(c.open),high:Number(c.high),low:Number(c.low),close:Number(c.close)
  }));
  if (bars.some(c => ![c.open,c.high,c.low,c.close].every(Number.isFinite) ||
      c.low<=0 || c.high<Math.max(c.open,c.close) || c.low>Math.min(c.open,c.close))) {
    return {ready:false,adx:null,atr:null,atrPct:null,bbWidthPct:null,trend:"DATOS INVÁLIDOS",
      blockers:["Hay velas OHLC incompletas o incoherentes; se cancela el análisis."],notes:[]};
  }

  // ATR, +DI, -DI y ADX con suavizado de Wilder (período 14).
  const trueRanges=[], plusDM=[], minusDM=[];
  for(let i=1;i<bars.length;i++){
    const cur=bars[i],prev=bars[i-1];
    trueRanges.push(Math.max(cur.high-cur.low,Math.abs(cur.high-prev.close),Math.abs(cur.low-prev.close)));
    const up=cur.high-prev.high,down=prev.low-cur.low;
    plusDM.push(up>down&&up>0?up:0);
    minusDM.push(down>up&&down>0?down:0);
  }
  const period=14, avg=a=>a.reduce((x,y)=>x+y,0)/Math.max(1,a.length);
  if(trueRanges.length<period+1) return {ready:false,adx:null,atr:null,atrPct:null,bbWidthPct:null,trend:"NO DISPONIBLE",
    blockers:["No hay suficientes rangos para calcular ADX y ATR."],notes:[]};
  let smoothTR=trueRanges.slice(0,period).reduce((a,b)=>a+b,0);
  let smoothPlus=plusDM.slice(0,period).reduce((a,b)=>a+b,0);
  let smoothMinus=minusDM.slice(0,period).reduce((a,b)=>a+b,0);
  const dxValues=[];
  let atr=smoothTR/period, priorAtr=atr;
  for(let i=period-1;i<trueRanges.length;i++){
    if(i>=period){
      priorAtr=smoothTR/period;
      smoothTR=smoothTR-smoothTR/period+trueRanges[i];
      smoothPlus=smoothPlus-smoothPlus/period+plusDM[i];
      smoothMinus=smoothMinus-smoothMinus/period+minusDM[i];
    }
    atr=smoothTR/period;
    const plusDI=atr>0?100*(smoothPlus/period)/atr:0;
    const minusDI=atr>0?100*(smoothMinus/period)/atr:0;
    const sum=plusDI+minusDI;
    dxValues.push(sum>0?100*Math.abs(plusDI-minusDI)/sum:0);
  }
  let adx=dxValues.length>=period?avg(dxValues.slice(0,period)):avg(dxValues);
  for(const dx of dxValues.slice(period)) adx=(adx*(period-1)+dx)/period;
  const plus=atr>0?100*(smoothPlus/period)/atr:0;
  const minus=atr>0?100*(smoothMinus/period)/atr:0;

  const last=bars.at(-1), price=last.close;
  const atrPct=price>0?atr/price*100:0;
  const closes20=bars.slice(-20).map(c=>c.close), mean=avg(closes20);
  const variance=avg(closes20.map(v=>(v-mean)**2));
  const bbWidthPct=mean>0?(4*Math.sqrt(variance)/mean)*100:0;
  // Eficiencia de Kaufman: separa desplazamientos direccionales de ruido/chop.
  const path=closes20.slice(1).reduce((sum,value,index)=>sum+Math.abs(value-closes20[index]),0);
  const efficiencyRatio=path>0?Math.abs(closes20.at(-1)-closes20[0])/path:0;
  const ema20=calculateLocalEMA(closes.map(Number),20),ema50=calculateLocalEMA(closes.map(Number),50);
  const trend=ema20>ema50?"ALCISTA":ema20<ema50?"BAJISTA":"LATERAL";
  const prior=bars.slice(-21,-1);
  const resistance=Math.max(...prior.map(c=>c.high));
  const support=Math.min(...prior.map(c=>c.low));
  const extension=Math.abs(price-ema20);
  const directionDI=plus>minus?"ALCISTA":minus>plus?"BAJISTA":"MIXTA";
  if(!Number.isFinite(adx)||!Number.isFinite(atr)||atr<=0){
    blockers.push("No se pudieron calcular ADX/ATR con datos válidos.");
  } else {
    if(adx<12) blockers.push("ADX "+adx.toFixed(1)+": mercado muy lateral; señal poco confiable.");
    else notes.push("ADX "+adx.toFixed(1)+" (Wilder 14): fuerza de tendencia calculada.");
    if(adx<16&&efficiencyRatio<0.18) blockers.push("Mercado entrecortado: el precio avanza poco en relación con el ruido de las últimas 20 velas.");
    const regime=adx>=20&&efficiencyRatio>=0.25?"TENDENCIA":adx<16||efficiencyRatio<0.18?"LATERAL / RUIDOSO":"TRANSICIÓN";
    notes.push("RÉGIMEN: "+regime+" · eficiencia direccional "+(efficiencyRatio*100).toFixed(0)+"% (20 velas).");
    if(priorAtr>0&&trueRanges.at(-1)>priorAtr*3.2) blockers.push("Volatilidad anormal: la última vela supera 2,5 veces el ATR previo.");
    else notes.push("ATR "+atr.toPrecision(5)+" ("+atrPct.toFixed(3)+"%): rango medio suavizado.");
    if(extension>atr*2.3) blockers.push("Precio demasiado extendido respecto de EMA 20; riesgo de entrar tarde.");
    const nextResistance=resistance-price, nextSupport=price-support;
    if(nextResistance>0&&nextResistance<atr*0.15) blockers.push("Resistencia inmediata muy cercana; poco espacio alcista.");
    if(nextSupport>0&&nextSupport<atr*0.15) blockers.push("Soporte inmediato muy cercano; poco espacio bajista.");
    notes.push("Bandas de Bollinger: amplitud "+bbWidthPct.toFixed(3)+"%.");
    notes.push("Dirección +DI/-DI: "+directionDI+" · EMA 20/50: "+trend+".");
  }
  const regime=adx>=20&&efficiencyRatio>=0.25?"TENDENCIA":adx<16||efficiencyRatio<0.18?"LATERAL / RUIDOSO":"TRANSICIÓN";
  return {ready:true,adx,atr,atrPct,bbWidthPct,efficiencyRatio,regime,trend,ema20,ema50,plusDI:plus,minusDI:minus,blockers,notes};
}
function calculateLocalEMA(values,period){
  if(values.length<period)return null;
  const k=2/(period+1);let value=avgFirst(values,period);
  for(const n of values.slice(period))value+=(n-value)*k;
  return value;
}
function avgFirst(values,period){return values.slice(0,period).reduce((a,b)=>a+b,0)/period;}

function detectTrapRisk(candles, candidate = null) {
  const valid=(candles||[]).filter(c=>{
    const o=Number(c.open),cl=Number(c.close),hi=Number(c.high),lo=Number(c.low);
    return [o,cl,hi,lo].every(Number.isFinite)&&lo>0&&hi>=Math.max(o,cl)&&lo<=Math.min(o,cl);
  });
  if(valid.length<15)return {status:"DATOS INSUFICIENTES",blocked:false,blockers:[],notes:["Detector de trampas: se necesitan al menos 15 velas cerradas válidas."]};
  const last=valid.at(-1),prior=valid.slice(-13,-1);
  const ranges=prior.map(c=>Number(c.high)-Number(c.low)).filter(n=>Number.isFinite(n)&&n>0).sort((a,b)=>a-b);
  const medianRange=ranges[Math.floor(ranges.length/2)]||0;
  const highLevel=Math.max(...prior.map(c=>Number(c.high)));
  const lowLevel=Math.min(...prior.map(c=>Number(c.low)));
  const o=Number(last.open),cl=Number(last.close),hi=Number(last.high),lo=Number(last.low);
  const range=Math.max(hi-lo,Number.EPSILON),body=Math.abs(cl-o);
  const upper=hi-Math.max(o,cl),lower=Math.min(o,cl)-lo;
  const bodyRatio=body/range;
  const buffer=Math.max(medianRange*0.04,Math.abs(cl)*0.000001);
  const bullTrap=hi>highLevel+buffer&&cl<highLevel&&upper/range>=0.32&&upper>=Math.max(body*1.15,buffer);
  const bearTrap=lo<lowLevel-buffer&&cl>lowLevel&&lower/range>=0.32&&lower>=Math.max(body*1.15,buffer);
  const bearishRejection=cl<o&&upper/range>=0.52&&upper>=Math.max(body*1.8,buffer)&&((cl-lo)/range)<=0.38;
  const bullishRejection=cl>o&&lower/range>=0.52&&lower>=Math.max(body*1.8,buffer)&&((hi-cl)/range)<=0.38;
  const abnormalOpposite=medianRange>0&&range>=medianRange*1.45&&bodyRatio>=0.68&&
    ((candidate==="CALL"&&cl<o)||(candidate==="PUT"&&cl>o));
  const blockers=[],notes=[];
  if(bullTrap)notes.push("⚠️ Posible trampa alcista: superó la resistencia reciente, pero cerró nuevamente por debajo.");
  if(bearTrap)notes.push("⚠️ Posible trampa bajista: perforó el soporte reciente, pero cerró nuevamente por encima.");
  if(bearishRejection)notes.push("Mecha superior dominante: rechazo de precios altos en la última vela.");
  if(bullishRejection)notes.push("Mecha inferior dominante: rechazo de precios bajos en la última vela.");
  if(candidate==="CALL"&&(bullTrap||bearishRejection||abnormalOpposite)){
    blockers.push(bullTrap?"Ruptura alcista falsa: el cierre volvió debajo de la resistencia.":bearishRejection?"Rechazo vendedor fuerte mediante mecha superior.":"Vela bajista amplia contra la dirección candidata.");
  }
  if(candidate==="PUT"&&(bearTrap||bullishRejection||abnormalOpposite)){
    blockers.push(bearTrap?"Ruptura bajista falsa: el cierre volvió encima del soporte.":bullishRejection?"Rechazo comprador fuerte mediante mecha inferior.":"Vela alcista amplia contra la dirección candidata.");
  }
  if(!notes.length)notes.push("No se detectó una trampa clara en las últimas velas cerradas; esto no garantiza que no exista.");
  if(blockers.length)notes.push("CENTINELA: entrada bloqueada. ESPERAR; NO COMPRAR NI VENDER.");
  return {status:blockers.length?"TRAMPA / RECHAZO DETECTADO":(bullTrap||bearTrap||bearishRejection||bullishRejection)?"ALERTA PARA REVISAR":"SIN TRAMPA CLARA",blocked:blockers.length>0,blockers,notes,levels:{resistance:highLevel,support:lowLevel}};
}


function analyzeAdvancedContext(candles, closes, rsiValue) {
  const bars=(candles||[]).slice(-40).map(c=>({open:Number(c.open),high:Number(c.high),low:Number(c.low),close:Number(c.close)}));
  const notes=[], alerts=[];
  if(bars.length<20||bars.some(c=>![c.open,c.high,c.low,c.close].every(Number.isFinite))) {
    return {ready:false,structure:"NO DISPONIBLE",liquidity:"NO DISPONIBLE",fvg:"NO DISPONIBLE",orderBlock:"NO DISPONIBLE",exhaustion:"NO DISPONIBLE",expansion:"NO DISPONIBLE",session:"NO DISPONIBLE",notes:["Contexto avanzado: faltan velas válidas."]};
  }
  const last=bars.at(-1),prior=bars.slice(-16,-1);
  const pivotsHigh=[],pivotsLow=[];
  for(let i=2;i<bars.length-2;i++){
    if(bars[i].high>bars[i-1].high&&bars[i].high>bars[i-2].high&&bars[i].high>=bars[i+1].high&&bars[i].high>=bars[i+2].high)pivotsHigh.push({index:i,value:bars[i].high});
    if(bars[i].low<bars[i-1].low&&bars[i].low<bars[i-2].low&&bars[i].low<=bars[i+1].low&&bars[i].low<=bars[i+2].low)pivotsLow.push({index:i,value:bars[i].low});
  }
  const highs=pivotsHigh.slice(-3),lows=pivotsLow.slice(-3);
  const risingHighs=highs.length>=2&&highs.at(-1).value>highs.at(-2).value;
  const fallingHighs=highs.length>=2&&highs.at(-1).value<highs.at(-2).value;
  const risingLows=lows.length>=2&&lows.at(-1).value>lows.at(-2).value;
  const fallingLows=lows.length>=2&&lows.at(-1).value<lows.at(-2).value;
  const structure=risingHighs&&risingLows?"ALCISTA":fallingHighs&&fallingLows?"BAJISTA":"MIXTA / TRANSICIÓN";
  const swingHigh=highs.at(-1)?.value??Math.max(...prior.map(c=>c.high));
  const swingLow=lows.at(-1)?.value??Math.min(...prior.map(c=>c.low));
  const structureBreak=last.close>swingHigh?"RUPTURA ALCISTA DE ESTRUCTURA":last.close<swingLow?"RUPTURA BAJISTA DE ESTRUCTURA":"SIN RUPTURA CONFIRMADA";
  if(structureBreak!=="SIN RUPTURA CONFIRMADA")notes.push(structureBreak+" en cierre confirmado; vigilar posible retesteo.");
  const sweepHigh=last.high>swingHigh&&last.close<swingHigh;
  const sweepLow=last.low<swingLow&&last.close>swingLow;
  const liquidity=sweepHigh?"BARRIDA DE MÁXIMOS":sweepLow?"BARRIDA DE MÍNIMOS":"SIN BARRIDA CLARA";
  if(sweepHigh)alerts.push("Barrida de máximos: posible caza de liquidez y rechazo; no perseguir compra.");
  if(sweepLow)alerts.push("Barrida de mínimos: posible caza de liquidez y rechazo; no perseguir venta.");
  const a=bars.at(-3),b=bars.at(-2),c=last;
  const bullFvg=b.low>a.high, bearFvg=b.high<a.low;
  const fvg=bullFvg?"DESEQUILIBRIO ALCISTA":bearFvg?"DESEQUILIBRIO BAJISTA":"NO DETECTADO";
  if(bullFvg||bearFvg)notes.push("Desequilibrio de tres velas "+(bullFvg?"alcista":"bajista")+" detectado; zona aproximada, no orden institucional confirmada.");
  const ranges=bars.slice(-21,-1).map(x=>x.high-x.low).filter(x=>x>0).sort((x,y)=>x-y);
  const median=ranges[Math.floor(ranges.length/2)]||0,range=last.high-last.low;
  const expansion=median>0&&range>median*1.65?"EXPANSIÓN DE VOLATILIDAD":median>0&&range<median*.55?"CONTRACCIÓN":"NORMAL";
  if(expansion==="EXPANSIÓN DE VOLATILIDAD")alerts.push("Expansión de rango: esperar cierre y retesteo; aumenta el riesgo de entrada tardía.");
  if(expansion==="CONTRACCIÓN")notes.push("Volatilidad comprimida: posible preparación de movimiento, dirección aún desconocida.");
  let orderBlock="NO DETECTADO";
  const atrProxy=median||range;
  for(let i=bars.length-4;i>=Math.max(0,bars.length-12);i--){
    const base=bars[i],next=bars.slice(i+1,Math.min(i+4,bars.length));
    const impulse=next.length&&Math.abs(next.at(-1).close-base.close)>atrProxy*1.5;
    if(impulse&&base.close<base.open&&next.at(-1).close>base.close){orderBlock="ZONA DEMANDANTE APROXIMADA";break;}
    if(impulse&&base.close>base.open&&next.at(-1).close<base.close){orderBlock="ZONA OFERTANTE APROXIMADA";break;}
  }
  if(orderBlock!=="NO DETECTADO")notes.push(orderBlock+": proxy basado en vela opuesta previa a desplazamiento; no representa flujo institucional observado.");
  const body=Math.abs(last.close-last.open),upper=last.high-Math.max(last.open,last.close),lower=Math.min(last.open,last.close)-last.low;
  const exhaustion=(rsiValue>=70&&upper>body*1.2)?"POSIBLE AGOTAMIENTO ALCISTA":(rsiValue<=30&&lower>body*1.2)?"POSIBLE AGOTAMIENTO BAJISTA":"SIN AGOTAMIENTO CLARO";
  if(exhaustion!=="SIN AGOTAMIENTO CLARO")alerts.push(exhaustion+": esperar confirmación de giro, no anticipar.");
  const hour=Number(new Intl.DateTimeFormat("en-GB",{timeZone:"America/Argentina/Buenos_Aires",hour:"2-digit",hourCycle:"h23"}).format(new Date()));
  const session=hour>=3&&hour<8?"APERTURA EUROPEA APROX.":hour>=8&&hour<13?"EUROPA / SOLAPAMIENTO APROX.":hour>=13&&hour<18?"SESIÓN AMERICANA APROX.":"HORARIO DE MENOR ACTIVIDAD / OTC";
  notes.push("Estructura "+structure+" · sesión horaria estimada: "+session+". Los horarios no garantizan liquidez ni disponibilidad.");
  return {ready:true,structure,structureBreak,liquidity,fvg,orderBlock,exhaustion,expansion,session,swingHigh,swingLow,alerts,notes};
}

function summarizeLocalLearning(history, symbol, direction) {
  const relevant=(Array.isArray(history)?history:[]).filter(x=>x.symbol===symbol&&x.direction===direction&&["WIN","LOSS"].includes(x.outcome));
  const wins=relevant.filter(x=>x.outcome==="WIN").length;
  return {samples:relevant.length,wins,losses:relevant.length-wins,rate:relevant.length?Math.round(wins/relevant.length*100):null,
    note:relevant.length<10?"Muestra pequeña: todavía no se usa para alterar señales.":"Estadística descriptiva local; no predice el próximo resultado."};
}

function applyTradeGate(result, closes, candles = [], multiTimeframe = null) {
  const last=Number(closes.at(-1)),ema10=Number(result.ema10),ema20=Number(result.ema20),rsi=Number(result.rsi);
  const recent=closes.slice(-6).map(Number);
  const moves=recent.slice(1).map((value,index)=>value-recent[index]);
  const alignedUp=moves.filter(move=>move>0).length,alignedDown=moves.filter(move=>move<0).length;
  const candle=candles.at(-1)||{},candleOpen=Number(candle.open),candleClose=Number(candle.close??last);
  const validCandle=Number.isFinite(candleOpen)&&Number.isFinite(candleClose);
  const candleUp=validCandle&&candleClose>candleOpen,candleDown=validCandle&&candleClose<candleOpen;
  const scoreFor=direction=>{
    const up=direction==="CALL";
    const checks=[
      up?ema10>ema20:ema10<ema20,
      up?last>ema10:last<ema10,
      up?rsi>50:rsi<50,
      up?rsi>=52:rsi<=48,
      (up?alignedUp:alignedDown)>=2,
      up?candleUp:candleDown
    ];
    return checks.filter(Boolean).length;
  };
  const callScore=scoreFor("CALL"),putScore=scoreFor("PUT");
  const symbol=$("asset")?.value||"";
  const accountHistory=getAccountHistory();
  const extra=analyzeAdditionalIntelligence(candles,closes,rsi,accountHistory,symbol,null);
  // Perfil ágil: el umbral acompaña la lectura de la temporalidad elegida (4/6 -> 3/6),
  // pero conserva los filtros direccionales esenciales y el ajuste por historial.
  const callThreshold=Math.max(3,extra.calibration.CALL.threshold-1);
  const putThreshold=Math.max(3,extra.calibration.PUT.threshold-1);
  const callCore=ema10>ema20&&last>ema10&&rsi>50;
  const putCore=ema10<ema20&&last<ema10&&rsi<50;
  const candidate=callCore&&callScore>=callThreshold&&callScore>=putScore+1?"CALL"
    :putCore&&putScore>=putThreshold&&putScore>=callScore+1?"PUT":null;
  const intelligence=analyzeAdditionalIntelligence(candles,closes,rsi,accountHistory,symbol,candidate);
  const quality=assessMarketQuality(closes,candles);
  const trapGuard=detectTrapRisk(candles,candidate);
  const advanced=analyzeAdvancedContext(candles,closes,rsi);
  const ultraIntelligence=buildUltraIntelligenceReport({candles,closes,rsi,direction:candidate,multiTimeframe,quality,trapGuard,history:accountHistory,symbol});
  if(candidate&&intelligence.ready)quality.blockers.push(...intelligence.blockers);
  if(candidate&&advanced.ready){
    if(candidate==="CALL"&&advanced.liquidity==="BARRIDA DE MÁXIMOS")quality.blockers.push("Barrida de máximos y cierre debajo: evitar compra tardía.");
    if(candidate==="PUT"&&advanced.liquidity==="BARRIDA DE MÍNIMOS")quality.blockers.push("Barrida de mínimos y cierre encima: evitar venta tardía.");
    if(candidate==="CALL"&&advanced.exhaustion==="POSIBLE AGOTAMIENTO ALCISTA")quality.blockers.push("Posible agotamiento alcista en zona extrema.");
    if(candidate==="PUT"&&advanced.exhaustion==="POSIBLE AGOTAMIENTO BAJISTA")quality.blockers.push("Posible agotamiento bajista en zona extrema.");
  }
  if(candidate&&trapGuard.blocked)quality.blockers.push(...trapGuard.blockers.map(message=>"CENTINELA ANTITRAMPAS: "+message));
  if(candidate){
    const expected=candidate==="CALL"?"ALCISTA":"BAJISTA";
    const opposite=candidate==="CALL"?"BAJISTA":"ALCISTA";
    // La temporalidad elegida detecta; M5/M15/M30 se muestran como contexto complementario.
    if(!multiTimeframe?.ready)quality.notes.push("Contexto M5/M15/M30 no disponible: se conserva la lectura de "+getTimeframeLabel()+".");
    else if(multiTimeframe.M5!==expected)quality.notes.push(multiTimeframe.M5==="LATERAL"
      ?"M5 lateral: contexto adicional sin tendencia clara; revisar con cautela."
      :"M5 contradice la dirección del análisis principal: advertencia de contexto, no bloqueo automático.");
    if(multiTimeframe?.M15===opposite)quality.notes.push("CONTEXTO M15: tendencia contraria al análisis principal; señal de mayor riesgo, esperar una alineación más clara o reducir exposición.");
    else if(multiTimeframe?.M15===expected)quality.notes.push("CONTEXTO M15: tendencia alineada con la señal del análisis principal.");
    if(multiTimeframe?.M30===opposite)quality.notes.push("M30 aporta contexto contrario: extremar cautela.");
  }
  if(candidate&&quality.ready){
    // EMA 20/50 is informational only; it must not block or determine the signal.
    if(candidate==="CALL"&&quality.minusDI>quality.plusDI*1.25)quality.blockers.push("La presión vendedora +DI/-DI contradice con fuerza la compra.");
    if(candidate==="PUT"&&quality.plusDI>quality.minusDI*1.25)quality.blockers.push("La presión compradora +DI/-DI contradice con fuerza la venta.");
  }
  const winner=candidate&&quality.ready&&quality.blockers.length===0?candidate:null;
  const bestScore=Math.max(callScore,putScore);
  result.multiTimeframe=multiTimeframe||null;
  result.tradeScore=bestScore;
  result.tradeScores={CALL:callScore,PUT:putScore};
  result.scoreThresholds={CALL:callThreshold,PUT:putThreshold};
  result.extraIntelligence=intelligence;
  result.ultraIntelligence=ultraIntelligence;
  result.qualityGate=quality;
  result.trapGuard=trapGuard;
  result.advancedContext=advanced;
  result.preAlert=candidate?{direction:candidate,status:quality.blockers.length?'EN FORMACIÓN · BLOQUEADA':'CANDIDATA · FALTA CONFIRMACIÓN FINAL'}:null;
  result.marketLight=winner?"VERDE · CONDICIONES CONFIRMADAS":candidate&&quality.blockers.length?"ROJO · RIESGO / ENTRADA BLOQUEADA":"AMARILLO · ESPERAR CONFIRMACIÓN";
  result.candlePatterns=readCandlePatterns(candles);
  result.tradeDirection=winner;
  result.candleAudit=[
    "Velas recibidas: "+candles.length+" · orden cronológico verificado en servidor.",
    "Última vela cerrada: "+(candle.to?new Date(candle.to).toLocaleTimeString("es-AR",{hour:"2-digit",minute:"2-digit",second:"2-digit"}):"hora no disponible")+" · "+(validCandle?(candleUp?"cuerpo alcista":candleDown?"cuerpo bajista":"cuerpo neutro"):"OHLC incompleto")+"."
  ];
  result.signal=winner;
  result.learning=winner?summarizeLocalLearning(accountHistory,$("asset")?.value,winner):null;
  result.opportunity=null;
  result.confirmations=[
    ...(result.confirmations||[]).filter(item=>!/FILTRO DIRECCIONAL:|DIRECCIÓN TEMPRANA:|DIRECCIÓN ÚNICA + CALIDAD/i.test(item)),
    "ANÁLISIS "+getTimeframeLabel()+" PARA LA PRÓXIMA VELA M1: COMPRA "+callScore+"/6, VENTA "+putScore+"/6; mínimo "+Math.min(callThreshold,putThreshold)+"/6. M5/M15/M30 aportan contexto adicional. EMA10/20, precio y RSI deben coincidir.",
    "DESGLOSE COMPRA: "+(ema10>ema20?"✓":"✗")+" EMA10/20 · "+(last>ema10?"✓":"✗")+" precio/EMA10 · "+(rsi>50?"✓":"✗")+" RSI>50 · "+(rsi>=52?"✓":"✗")+" RSI>=52 · "+(alignedUp>=2?"✓":"✗")+" impulso · "+(candleUp?"✓":"✗")+" vela cerrada.",
    "DESGLOSE VENTA: "+(ema10<ema20?"✓":"✗")+" EMA10/20 · "+(last<ema10?"✓":"✗")+" precio/EMA10 · "+(rsi<50?"✓":"✗")+" RSI<50 · "+(rsi<=48?"✓":"✗")+" RSI<=48 · "+(alignedDown>=2?"✓":"✗")+" impulso · "+(candleDown?"✓":"✗")+" vela cerrada.",
    ...quality.notes,
    ...trapGuard.notes,
    ...(advanced.notes||[]),
    ...(advanced.alerts||[]),
    ...(intelligence.notes||[]),
    ...(ultraIntelligence.notes||[]),
    "PREALERTA: "+(candidate?(quality.blockers.length?"candidata "+candidate+" bloqueada por controles":"candidata "+candidate+"; verificar vigencia antes de cualquier decisión"):"sin candidata temprana."),
    multiTimeframe?.ready
      ?"CONTEXTO MULTITEMPORAL: la ventana elegida evalúa la próxima vela M1 · M5 ("+multiTimeframe.M5+") · M15 ("+multiTimeframe.M15+") · M30 ("+(multiTimeframe.M30||"NO DISPONIBLE")+")."
      :"CONFIRMACIÓN MULTITEMPORAL: M5 "+(multiTimeframe?.M5||"NO DISPONIBLE")+" · M15 "+(multiTimeframe?.M15||"NO DISPONIBLE")+" · M30 "+(multiTimeframe?.M30||"NO DISPONIBLE")+".",
    ...(quality.blockers.length?quality.blockers.map(x=>"CONTROL DE RIESGO: "+x):[]),
    winner
      ?"SEÑAL "+(winner==="CALL"?"COMPRA ↑":"VENTA ↓")+" confirmada · "+bestScore+"/6."
      :candidate
        ?"CANDIDATA "+(candidate==="CALL"?"COMPRA":"VENTA")+" detectada, pero un control de riesgo la bloqueó."
        :"SIN DIRECCIÓN SUFICIENTE: no se fuerza COMPRA ni VENTA."
  ];
  return result;
}

function signalRank(result){
  if(result.signal) return 1000+Number(result.technicalStrength||0);
  if(result.opportunity) return 500+Number(result.technicalStrength||0);
  return Number(result.technicalStrength||0);
}
async function scanMarkets(){
  const button=$("scan-markets"), root=$("scan-results");
  if(!allAssets.length){setStatus("No hay activos cargados para escanear.");return;}
  button.disabled=true;root.innerHTML="";
  const candidates=allAssets.slice(0,Math.min(autoRadarInterval?12:20,allAssets.length));
  const ranked=[];let checked=0;
  $("scan-status").textContent="Escaneando "+candidates.length+" activos de forma gradual…";
  try{
    for(const asset of candidates){
      $("scan-status").textContent="Revisando "+(++checked)+" de "+candidates.length+": "+getAssetLabel(asset.name);
      try{
        const url="/api/candles?"+new URLSearchParams({symbol:asset.name,timeframe:selectedTimeframe,market:$("market").value});
        const response=await fetch(url,{cache:"no-store"});
        if(!response.ok)continue;
        const payload=await response.json();
        if(!Array.isArray(payload.candles)||payload.candles.length<50)continue;
        const lastAt=Date.parse(payload.lastCandleAt||payload.candles.at(-1).to);
        if(!Number.isFinite(lastAt)||Date.now()-lastAt>Math.max(60000,getTimeframeSeconds()*1500)||lastAt>Date.now())continue;
        const closes=payload.candles.map(c=>Number(c.close));
        if(closes.some(v=>!Number.isFinite(v)||v<=0))continue;
        const baseResult=applyTradeGate(evaluateSignal(closes,selectedModes,candlesForSelectedChart(payload.candles)),closes,candlesForSelectedChart(payload.candles));
        const multiTimeframe=(baseResult.preAlert||baseResult.tradeScore>=3)
          ? await getMultiTimeframeConfirmation(asset.name,$("market").value)
          : null;
        const result=multiTimeframe
          ? applyTradeGate(evaluateSignal(closes,selectedModes,candlesForSelectedChart(payload.candles)),closes,candlesForSelectedChart(payload.candles),multiTimeframe)
          : baseResult;
        ranked.push({symbol:payload.symbol||asset.name,result,lastAt});
      }catch{}
    }
    ranked.sort((a,b)=>signalRank(b.result)-signalRank(a.result));
    root.innerHTML="";
    if(!ranked.length){root.innerHTML='<p class="history-empty">No encontré cotizaciones recientes suficientes. Probá nuevamente en unos segundos.</p>';}
    ranked.slice(0,5).forEach(item=>{
      const direction=item.result.signal||"NEUTRAL";
      const row=document.createElement("button");row.type="button";row.className="scan-result "+(direction==="CALL"?"scan-call":direction==="PUT"?"scan-put":"scan-neutral");
      const left=document.createElement("span");left.className="scan-result-main";
      const name=document.createElement("b");name.textContent=getAssetLabel(item.symbol);
      const desc=document.createElement("small");desc.textContent=item.result.signal?(direction==="CALL"?"COMPRA ↑ CONFIRMADA":"VENTA ↓ CONFIRMADA"):"SIN ENTRADA · FILTROS NO CONFIRMADOS";
      left.append(name,desc);
      const right=document.createElement("strong");right.textContent=(direction==="CALL"?"COMPRA ↑":direction==="PUT"?"VENTA ↓":"SIN ENTRADA")+" · Filtro "+item.result.tradeScore+"/6";
      row.append(left,right);
      row.addEventListener("click",()=>{$("asset").value=item.symbol;root.scrollIntoView({behavior:"smooth",block:"nearest"});analyzeNow();});
      root.append(row);
    });
    $("scan-status").textContent="Escaneo terminado · "+checked+" activos revisados · "+ranked.length+" con datos recientes. Ordenados por fuerza técnica, no por probabilidad de ganar.";
    const confirmed=ranked.find(item=>item.result.signal);
    if(autoRadarInterval&&confirmed&&browserAlertsEnabled&&"Notification" in window&&Notification.permission==="granted"){
      const key=confirmed.symbol+":"+confirmed.result.signal+":"+Math.floor(confirmed.lastAt/60000);
      if(key!==lastRadarAlert){new Notification("IA IQ OPTION PRO 3 · "+(confirmed.result.signal==="CALL"?"COMPRA":"VENTA"),{body:getAssetLabel(confirmed.symbol)+" · Señal confirmada por filtros; verificá vigencia y riesgo."});lastRadarAlert=key;}
    }
  }finally{button.disabled=false;}
}
async function getMultiTimeframeConfirmation(symbol,market){
  const values={M5:"NO DISPONIBLE",M15:"NO DISPONIBLE",M30:"NO DISPONIBLE"};
  await Promise.all(["M5","M15","M30"].map(async timeframe=>{
    try{
      const url="/api/candles?"+new URLSearchParams({symbol,timeframe,market});
      const response=await fetch(url,{cache:"no-store"});
      const payload=await response.json();
      if(!response.ok||!Array.isArray(payload.candles)||payload.candles.length<50)throw new Error("velas insuficientes");
      const lastAt=Date.parse(payload.lastCandleAt||payload.candles.at(-1).to);
      const maxAge=timeframe==="M5"?600000:timeframe==="M15"?1800000:3600000;
      if(!Number.isFinite(lastAt)||lastAt>Date.now()||Date.now()-lastAt>maxAge)throw new Error("datos desactualizados");
      const candles=payload.candles;
      const valid=candles.every(c=>{
        const o=Number(c.open),h=Number(c.high),l=Number(c.low),cl=Number(c.close);
        return [o,h,l,cl].every(Number.isFinite)&&l>0&&h>=Math.max(o,cl)&&l<=Math.min(o,cl);
      });
      if(!valid)throw new Error("velas OHLC inválidas");
      const closes=candles.map(c=>Number(c.close));
      const trend=evaluateSignal(closes,"impulso",candles);
      values[timeframe]=trend.bullish?"ALCISTA":trend.bearish?"BAJISTA":"LATERAL";
    }catch{values[timeframe]="NO DISPONIBLE";}
  }));
  return {ready:values.M5!=="NO DISPONIBLE",...values};
}

function renderSmartPro(result){
  const put=(id,value)=>{const el=$(id);if(el)el.textContent=value??"—";};
  const report=result?.ultraIntelligence||{};
  const extra=result?.extraIntelligence||{};
  const mtf=result?.multiTimeframe||{};
  const quality=result?.qualityGate||{};
  const trap=result?.trapGuard||{};
  const advanced=result?.advancedContext||{};
  const score=Number.isFinite(Number(report.score))?Number(report.score):null;
  put("smart-pro-status",report.ready?"ANÁLISIS ACTUALIZADO":"DATOS INSUFICIENTES");
  put("smart-pro-score",score===null?"—/100":score+"/100");
  put("smart-pro-label",report.label||"No hay suficientes velas válidas para calcular la confluencia.");
  put("smart-pro-method",selectedChartMode==="line"?"LÍNEAS":"VELAS JAPONESAS");
  put("smart-pro-m5",mtf.M5||"NO DISPONIBLE");
  put("smart-pro-m15",mtf.M15||"NO DISPONIBLE");
  put("smart-pro-m30",mtf.M30||"NO DISPONIBLE");
  const fmt=v=>Number.isFinite(Number(v))?Number(v).toFixed(5):"NO DISPONIBLE";
  put("smart-pro-support",extra.ready?fmt(extra.support):"NO DISPONIBLE");
  put("smart-pro-resistance",extra.ready?fmt(extra.resistance):"NO DISPONIBLE");
  const patternReport=result.candlePatterns||{};
  const patterns=[patternReport.bias,...(patternReport.items||[])].filter(Boolean).join(" · ")||"Sin patrón claro identificado.";
  put("smart-pro-pattern",patterns+" · "+(advanced.structure||"estructura no disponible"));
  put("smart-pro-context",[
    extra.regime||"Régimen no disponible",
    extra.zones||"",
    extra.retest||"",
    extra.trendShift||""
  ].filter(Boolean).join(" · "));
  put("smart-pro-protection",trap.blocked?"BLOQUEO ACTIVO · "+(trap.blockers||[]).join(" "):quality.blockers?.length?"REVISAR · "+quality.blockers.join(" "):"Sin bloqueos detectados en los filtros disponibles; no garantiza seguridad.");
  const reasons=(report.notes||[]).slice(0,3);
  const notes=(quality.notes||[]).slice(0,2);
  put("smart-pro-explanation",[...reasons,...notes].join(" ")||"La lectura se basa en velas cerradas e indicadores disponibles.");
  put("smart-pro-reversal",extra.trendShift||advanced.exhaustion||"Sin datos suficientes");
  put("smart-pro-breakout",[trap.status||"Sin datos",advanced.liquidity||"",advanced.structureBreak||""].filter(Boolean).join(" · "));
  const momentum=Number.isFinite(Number(report.momentum))?Math.round(Number(report.momentum)*100)+"% de cierres recientes alineados":"NO DISPONIBLE";
  put("smart-pro-strength",momentum+" · "+(advanced.expansion||extra.volatility||"volatilidad sin datos"));
  put("smart-pro-mtf",["M5 "+(mtf.M5||"—"),"M15 "+(mtf.M15||"—"),"M30 "+(mtf.M30||"—")].join(" · "));
  // Súper confirmación informativa: muestra el grado de alineación sin ocultar
  // ni reemplazar la tendencia de mercado ni alterar la señal principal.
  const direction=result.signal||result.preAlert?.direction||null;
  const expected=direction==="CALL"?"ALCISTA":direction==="PUT"?"BAJISTA":null;
  const aligned=expected?["M5","M15","M30"].filter(key=>mtf[key]===expected).length:0;
  const scoreForDirection=direction?(result.tradeScores?.[direction]??0):0;
  const blocked=!!result.qualityGate?.blockers?.length||!!result.trapGuard?.blocked;
  const superStatus=!direction?"SIN CANDIDATA · REVISAR ANÁLISIS"
    :!blocked&&scoreForDirection>=5&&aligned>=2?"SÚPER CONFIRMACIÓN FUERTE · "+aligned+"/3 TIEMPOS ALINEADOS"
    :!blocked&&scoreForDirection>=4&&aligned>=1?"CONFIRMACIÓN PARCIAL · "+aligned+"/3 TIEMPOS ALINEADOS"
    :"CONFIRMACIÓN INSUFICIENTE · NO FORZAR ENTRADA";
  put("smart-pro-super",superStatus);
  put("smart-pro-super-note","Este filtro es informativo y no modifica la señal principal. La tendencia ALCISTA/BAJISTA/LATERAL permanece visible en su panel independiente.");
  const eventRisk=advanced.expansion==="EXPANSIÓN DE VOLATILIDAD"||extra.volatility==="CHOQUE DE VOLATILIDAD"
    ?"ALERTA DE MOVIMIENTO BRUSCO · evitar perseguir la vela y revisar el calendario económico."
    :"Sin expansión brusca detectada · calendario económico en vivo NO conectado.";
  put("smart-pro-news",eventRisk);
  const symbol=$("asset")?.value||"";
  const methodHistory=signalHistory.filter(item=>item.chartMode===selectedChartMode&&(!symbol||item.symbol===symbol));
  const wins=methodHistory.filter(item=>item.outcome==="WIN").length;
  const losses=methodHistory.filter(item=>item.outcome==="LOSS").length;
  put("smart-pro-learning",methodHistory.length
    ? methodHistory.length+" resultados de "+(selectedChartMode==="line"?"LÍNEAS":"VELAS")+": "+wins+" WIN · "+losses+" LOSS · "+Math.round(wins/methodHistory.length*100)+"% WIN."
    : "Todavía no hay resultados guardados para este activo y método. Marcá WIN o LOSS para aprender de tu historial.");
}
function calculateLocalRSI(values,period=14){
  if(!Array.isArray(values)||values.length<=period)return null;
  let gains=0,losses=0;
  for(let i=1;i<=period;i++){const change=values[i]-values[i-1];if(change>0)gains+=change;else losses-=change;}
  let avgGain=gains/period,avgLoss=losses/period;
  for(let i=period+1;i<values.length;i++){const change=values[i]-values[i-1];avgGain=(avgGain*(period-1)+Math.max(0,change))/period;avgLoss=(avgLoss*(period-1)+Math.max(0,-change))/period;}
  if(avgLoss===0)return 100;
  return 100-(100/(1+avgGain/avgLoss));
}
function marketSessionLabel(now=new Date(),symbol=""){
  if(/OTC/i.test(symbol))return "MERCADO OTC · SESIÓN NO APLICABLE";
  const hour=now.getUTCHours(),active=[];
  if(hour>=0&&hour<9)active.push("ASIA");
  if(hour>=7&&hour<16)active.push("LONDRES");
  if(hour>=12&&hour<21)active.push("NUEVA YORK");
  return active.length?active.join(" + ")+" · UTC":"TRANSICIÓN / BAJA ACTIVIDAD · UTC";
}
function renderMarketSnapshot(m1Candles,h1Candles){
  const put=(id,value)=>{const el=$(id);if(el)el.textContent=value??"SIN DATOS";};
  const valid=(m1Candles||[]).filter(c=>[c.open,c.high,c.low,c.close].every(v=>Number.isFinite(Number(v))));
  const closes=valid.map(c=>Number(c.close)),fmt=v=>Number.isFinite(v)?v.toFixed(5):"SIN DATOS";
  put("snapshot-session",marketSessionLabel(new Date(),$("asset")?.value||""));
  if(closes.length<20){["snapshot-trend","snapshot-impulse","snapshot-movement","snapshot-ema","snapshot-rsi","snapshot-support"].forEach(id=>put(id,"DATOS INSUFICIENTES"));put("snapshot-summary","No hay suficientes velas "+getTimeframeLabel()+" cerradas.");return;}
  const last=closes.at(-1),prev=closes.at(-2),delta=last-prev,pct=prev?delta/prev*100:0;
  const movement=delta>0?"SUBIÓ ↑":delta<0?"BAJÓ ↓":"SIN CAMBIO";
  put("snapshot-movement",movement+" · "+(pct>=0?"+":"")+pct.toFixed(3)+"%");
  const impulseBase=closes.at(-6),impulsePct=impulseBase?(last-impulseBase)/impulseBase*100:0;
  const impulse=impulsePct>0.015?"ALCISTA":impulsePct< -0.015?"BAJISTA":"DÉBIL / LATERAL";
  put("snapshot-impulse",impulse+" · "+(impulsePct>=0?"+":"")+impulsePct.toFixed(3)+"% / últimas 5 velas");
  const ema50=calculateLocalEMA(closes,50),ema200=calculateLocalEMA(closes,200);
  put("snapshot-ema",ema50!==null&&ema200!==null?(ema50>ema200?"EMA50 > EMA200 · ALCISTA":ema50<ema200?"EMA50 < EMA200":"EMAS CRUZADAS / NEUTRAL")+" · "+fmt(ema50)+" / "+fmt(ema200):"SE NECESITAN 200 VELAS M1");
  const rsi=calculateLocalRSI(closes,14);
  put("snapshot-rsi",rsi===null?"NO DISPONIBLE":rsi.toFixed(1)+(rsi>=70?" · SOBRECOMPRA":rsi<=30?" · SOBREVENTA":rsi>=50?" · SESGO ALCISTA":" · SESGO BAJISTA"));
  const supportBars=valid.slice(-30),support=supportBars.length?Math.min(...supportBars.map(c=>Number(c.low))):null;
  put("snapshot-support",support===null?"NO DISPONIBLE":fmt(support)+" · mínimo de 30 velas M1");
  const h1=(h1Candles||[]).filter(c=>Number.isFinite(Number(c.close)));
  if(h1.length>=20){const hCloses=h1.map(c=>Number(c.close)),hLast=hCloses.at(-1),hEma20=calculateLocalEMA(hCloses,20),hEma50=calculateLocalEMA(hCloses,50);const hTrend=hEma20!==null&&hEma50!==null?(hLast>hEma20&&hEma20>hEma50?"ALCISTA":hLast<hEma20&&hEma20<hEma50?"BAJISTA":"MIXTA / LATERAL"):"DATOS H1 INSUFICIENTES";put("snapshot-trend",hTrend+" · H1");}
  else put("snapshot-trend","H1 NO DISPONIBLE");
  const emaText=ema50!==null&&ema200!==null?(ema50>ema200?"EMA50 arriba de EMA200":ema50<ema200?"EMA50 debajo de EMA200":"EMAs neutrales"):"EMA200 pendiente por falta de historial";
  put("snapshot-summary",movement+" "+(pct>=0?"+":"")+pct.toFixed(3)+"%; impulso de las últimas 5 velas "+impulse.toLowerCase()+". "+emaText+". RSI "+(rsi===null?"sin datos":rsi.toFixed(1))+".");
}
async function renderMarketTrend(candles){
  const value=$("trend-value"),tag=$("trend-tag"),detail=$("trend-detail"),card=$("trend-card");
  if(!value||!tag||!detail||!card)return;
  const closes=candles.map(c=>Number(c.close));
  const trend=evaluateSignal(closes,"impulso",candles);
  const label=trend.bullish?"ALCISTA":trend.bearish?"BAJISTA":"LATERAL";
  card.classList.remove("trend-bull","trend-bear","trend-flat");
  card.classList.add(label==="ALCISTA"?"trend-bull":label==="BAJISTA"?"trend-bear":"trend-flat");
  value.textContent=label;
  tag.textContent=selectedTimeframe+" · VELAS CERRADAS";
  detail.textContent=label==="ALCISTA"?"El análisis de las velas cerradas muestra predominio de movimiento ascendente.":label==="BAJISTA"?"El análisis de las velas cerradas muestra predominio de movimiento descendente.":"El precio no muestra una dirección dominante clara; se considera lateral.";
}

let analyzeAudioContext = null;
function playAnalyzeSound(kind="start"){
  try{
    const AudioCtx=window.AudioContext||window.webkitAudioContext;
    if(!AudioCtx)return;
    if(!analyzeAudioContext)analyzeAudioContext=new AudioCtx();
    const ctx=analyzeAudioContext;
    if(ctx.state==="suspended")ctx.resume().catch(()=>{});
    const notes=kind==="start"
      ?[{f:620,t:0,d:.12},{f:820,t:.13,d:.16}]
      :kind==="bullish"
        ?[{f:660,t:0,d:.16,type:"triangle",vol:.18},{f:880,t:.12,d:.19,type:"sine",vol:.2},{f:1175,t:.25,d:.22,type:"triangle",vol:.2},{f:1568,t:.40,d:.30,type:"sine",vol:.16}]
        :kind==="bearish"
          ?[{f:520,t:0,d:.16,type:"sawtooth",vol:.13},{f:390,t:.13,d:.20,type:"square",vol:.15},{f:294,t:.29,d:.24,type:"sawtooth",vol:.17},{f:220,t:.46,d:.32,type:"triangle",vol:.19}]
          :kind==="done"?[{f:740,t:0,d:.13},{f:980,t:.14,d:.16},{f:1240,t:.30,d:.20}]
          :[{f:330,t:0,d:.22},{f:260,t:.24,d:.24}];
    const now=ctx.currentTime;
    for(const note of notes){
      const osc=ctx.createOscillator(),gain=ctx.createGain();
      osc.type=note.type||"sine";osc.frequency.setValueAtTime(note.f,now+note.t);
      gain.gain.setValueAtTime(0.0001,now+note.t);
      gain.gain.exponentialRampToValueAtTime(note.vol||.12,now+note.t+.025);
      gain.gain.exponentialRampToValueAtTime(.0001,now+note.t+note.d);
      osc.connect(gain);gain.connect(ctx.destination);
      osc.start(now+note.t);osc.stop(now+note.t+note.d+.02);
    }
  }catch{}
}



function renderBigValuePremium(candles,liveCandle=null){
  const node=$("big-value-premium-result"),detail=$("big-value-premium-detail");
  if(!node||!detail)return null;
  const result=analyzeBigValuePremium(candles||[],liveCandle);
  node.textContent=result.ready?("VALOR "+result.zone+" · CIERRE "+result.values.close.toFixed(2)):"SIN DATOS";
  node.className=result.zone==="EXTREMO ALTO"?"down":result.zone==="EXTREMO BAJO"?"up":"wait";
  detail.textContent=result.ready?("BIG VALUE PREMIUM · O/H/L/C "+[result.values.open,result.values.high,result.values.low,result.values.close].map(v=>v.toFixed(2)).join(" / ")+" · "+result.candleDirection+". "+result.message):result.message;
  integratedStrategyState.bigValue=result.ready?result:null;
  return result;
}

function renderScriptNextCandle(candles){
  const node=$("script-next-candle-result");
  const detail=$("script-next-candle-detail");
  if(!node||!detail)return;
  const result=analyzeNextCandleScript(candles||[]);
  node.textContent=result.direction==="CALL"?"CALL · COMPRA ↑":result.direction==="PUT"?"PUT · VENTA ↓":"SIN CRUCE · ESPERAR";
  node.className=result.direction==="CALL"?"up":result.direction==="PUT"?"down":"wait";
  detail.textContent=result.message;
  integratedStrategyState.script=result;
  return result;
}
async function renderArcoirisIndicator(candles,symbol,market,timeframe){
  const node=$("arcoiris-signal-result"),detail=$("arcoiris-signal-detail"),values=$("arcoiris-ema-values");
  if(!node||!detail||!values)return;
  let source=candles||[];
  if(timeframe!=="M1"){
    try{const response=await fetch("/api/candles?"+new URLSearchParams({symbol,timeframe:"M1",market}),{cache:"no-store"});const data=await response.json();if(!response.ok)throw new Error(data.error||"No se pudieron consultar velas M1.");source=data.candles||[];}
    catch(error){node.textContent="ARCOIRIS SIN DATOS M1";node.className="wait";detail.textContent=error.message;values.textContent="EMA 6 / 14 / 26: no disponibles.";integratedStrategyState.rainbow=null;return null;}
  }
  const result=analyzeRainbowEma(source);
  node.textContent=result.signal==="CALL"?"COMPRA ↑ · ARCOIRIS":result.signal==="PUT"?"VENTA ↓ · ARCOIRIS":result.alignment==="CALL"?"TENDENCIA ALCISTA · SIN CRUCE NUEVO":result.alignment==="PUT"?"TENDENCIA BAJISTA · SIN CRUCE NUEVO":"MEDIAS SIN ORDEN · ESPERAR";
  node.className=result.signal==="CALL"||result.alignment==="CALL"?"up":result.signal==="PUT"||result.alignment==="PUT"?"down":"wait";
  detail.textContent=result.message;
  values.textContent=result.values?("EMA 6 AZUL: "+result.values.ema6.toFixed(5)+" · EMA 14 AMARILLA: "+result.values.ema14.toFixed(5)+" · EMA 26 ROJA: "+result.values.ema26.toFixed(5)):"EMA 6 / 14 / 26: esperando velas M1.";
  integratedStrategyState.rainbow=result;
  return result;
}
async function renderCrtIndicator(symbol,market){
  const node=$("crt-signal-result"),detail=$("crt-signal-detail"),range=$("crt-range-values");
  if(!node||!detail||!range)return;
  node.textContent="CONSULTANDO M15…";node.className="wait";
  if(/(?:-OTC|\\sOTC|\\(OTC\\))$/i.test(String(symbol||"").trim())){
    node.textContent="NO APLICA · OTC";detail.textContent="La regla CRT compartida indica usar mercado normal, no OTC.";range.textContent="Caja morada: —";integratedStrategyState.crt=null;return null;
  }
  try{
    const url="/api/candles?"+new URLSearchParams({symbol,timeframe:"M15",market});
    const response=await fetch(url,{cache:"no-store"}),payload=await response.json();
    if(!response.ok)throw new Error(payload.error||"No se pudieron obtener velas M15.");
    const result=analyzeCrtRange(payload.candles||[],payload.liveCandle||null);
    node.textContent=result.signal==="CALL"?"COMPRA ↑ · CRT":result.signal==="PUT"?"VENTA ↓ · CRT":result.attention==="CALL"?"ATENTO · POSIBLE COMPRA":result.attention==="PUT"?"ATENTO · POSIBLE VENTA":"SIN TRAMPA · ESPERAR";
    node.className=result.signal==="CALL"||result.attention==="CALL"?"up":result.signal==="PUT"||result.attention==="PUT"?"down":"wait";
    detail.textContent=result.message;
    range.textContent=result.range?("CAJA MORADA · TECHO "+Number(result.range.high).toFixed(5)+" · PISO "+Number(result.range.low).toFixed(5)):"Caja morada: esperando dos velas M15 válidas.";
    integratedStrategyState.crt=result;
    return result;
  }catch(error){
    node.textContent="CRT SIN DATOS";node.className="wait";detail.textContent=error.message;range.textContent="Caja morada: no disponible.";integratedStrategyState.crt=null;return null;
  }
}
function renderIntrabarPrediction(payload){
  const live=payload?.liveCandle;
  const tag=$("intrabar-live-tag");
  const current=$("current-candle-direction");
  const estimate=$("current-candle-estimate");
  const progress=$("current-candle-progress");
  const priceNode=$("current-candle-price");
  const next=$("next-candle-estimate");
  const nextReason=$("next-candle-reason");
  const note=$("intrabar-note");
  const buyers=$("buyer-pressure");
  const sellers=$("seller-pressure");
  const showWait=(reason)=>{
    if(next){next.textContent="ESPERAR";next.className="wait";next.setAttribute("aria-label","Esperar: falta confirmación de fuerza en la vela actual");}
    if(nextReason)nextReason.textContent=reason;
  };
  if(!live||![live.open,live.close,live.high,live.low].every(v=>Number.isFinite(Number(v)))){
    if(tag)tag.textContent="SIN VELA EN FORMACIÓN";
    if(current){current.textContent="DATO NO DISPONIBLE";current.className="wait";}
    if(estimate)estimate.textContent="—";
    if(progress)progress.textContent="IQ Option no entregó la vela abierta en esta consulta.";
    if(priceNode)priceNode.textContent="Precio: —";
    if(buyers)buyers.textContent="—";
    if(sellers)sellers.textContent="—";
    showWait("Sin vela abierta: no se puede confirmar la presión compradora o vendedora.");
    if(note)note.textContent="No se inventa una estimación. Se necesita recibir la vela M1 que todavía está abierta.";
    return null;
  }
  const now=Date.now(),fromAt=Date.parse(live.from),toAt=Date.parse(live.to);
  const duration=Math.max(1,(toAt-fromAt)/1000);
  if(!Number.isFinite(fromAt)||!Number.isFinite(toAt)||now<fromAt-1000||now>toAt+3000){
    if(tag)tag.textContent="VELA DESACTUALIZADA";
    if(current){current.textContent="ESPERAR";current.className="wait";}
    if(estimate)estimate.textContent="—";
    if(progress)progress.textContent="La cotización recibida no corresponde a la vela actual.";
    if(buyers)buyers.textContent="—";
    if(sellers)sellers.textContent="—";
    showWait("Cotización desactualizada: esperando datos actuales.");
    return null;
  }
  const open=Number(live.open),price=Number(live.close),high=Number(live.high),low=Number(live.low);
  const elapsed=Math.max(0.05,Math.min(1,(now-fromAt)/1000/duration));
  const remaining=Math.max(0,(toAt-now)/1000);
  const range=Math.max(high-low,Math.abs(price-open),Number.EPSILON);
  const recent=(payload.candles||[]).slice(-20).map(c=>Math.max(0,Number(c.high)-Number(c.low))).filter(Number.isFinite);
  const avgRange=recent.length?recent.reduce((x,y)=>x+y,0)/recent.length:range;
  const previous=lastIntrabarSample;
  const dt=previous?Math.max(.5,(now-previous.at)/1000):0;
  const sameSymbol=previous&&previous.symbol===payload.symbol;
  const velocity=sameSymbol?(price-previous.price)/dt:0;
  lastIntrabarSample={at:now,price,symbol:payload.symbol};
  const rawProjection=price+velocity*remaining*.22;
  const cap=Math.max(avgRange*.65,Math.abs(price-open)*.5);
  const projected=price+Math.max(-cap,Math.min(cap,rawProjection-price));
  const threshold=Math.max(avgRange*.035,Math.abs(open)*0.000001);
  const projectedDirection=projected-open>threshold?"ALCISTA":projected-open< -threshold?"BAJISTA":"INDECISA";
  const bodyRatio=Math.abs(price-open)/Math.max(range,Number.EPSILON);
  const locationRatio=(price-low)/Math.max(range,Number.EPSILON);
  const upperWick=Math.max(0,high-Math.max(open,price));
  const lowerWick=Math.max(0,Math.min(open,price)-low);
  const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
  const velocityNorm=avgRange>0?clamp(velocity*60/avgRange,-1,1):0;
  const bodyPressure=clamp((price-open)/Math.max(avgRange,Number.EPSILON),-1,1);
  const closePressure=clamp((locationRatio-.5)*2,-1,1);
  const wickPressure=clamp((lowerWick-upperWick)/Math.max(range,Number.EPSILON),-1,1);
  const pressure=clamp(bodyPressure*.35+closePressure*.25+wickPressure*.15+velocityNorm*.25,-1,1);
  const buyerScore=Math.round(50+50*pressure);
  const sellerScore=100-buyerScore;
  const forceStrength=Math.max(buyerScore,sellerScore);
  const velocityReady=sameSymbol&&dt>=2;
  // Siempre estima una dirección a partir de la vela en movimiento; la primera muestra
  // usa cuerpo, ubicación y mechas, y las siguientes incorporan la velocidad del precio.
  const liveDirection=pressure>0.015?"CALL":pressure< -0.015?"PUT":
    (price>open?"CALL":price<open?"PUT":(locationRatio>=0.5?"CALL":"PUT"));
  const candleKey=String(payload.symbol||$("asset")?.value||"")+"|"+fromAt;
  if(candleKey!==lockedIntrabarCandleKey){
    lockedIntrabarCandleKey=candleKey;
    lockedIntrabarDirection=liveDirection;
  }
  const stableLiveDirection=lockedIntrabarDirection;
  if(tag)tag.textContent="COTIZACIÓN EN VIVO · PRESIÓN M1";
  if(current){current.textContent=price>open?"ALCISTA ↑":price<open?"BAJISTA ↓":"SIN CAMBIO";current.className=price>open?"up":price<open?"down":"wait";}
  if(priceNode)priceNode.textContent="Precio actual: "+fmt(price);
  if(estimate){estimate.textContent=projectedDirection==="INDECISA"?"INDECISO · "+fmt(projected):projectedDirection+" · "+fmt(projected);estimate.className=projectedDirection==="ALCISTA"?"up":projectedDirection==="BAJISTA"?"down":"wait";}
  if(progress)progress.textContent="Transcurrió "+Math.round(elapsed*100)+"% · restan "+Math.ceil(remaining)+" s · fuerza dominante "+forceStrength+"/100";
  if(buyers)buyers.textContent=buyerScore+"/100";
  if(sellers)sellers.textContent=sellerScore+"/100";
  const label=stableLiveDirection==="CALL"?"ALCISTA":"BAJISTA";
  if(next){next.textContent=label;next.className=stableLiveDirection==="CALL"?"up":"down";next.setAttribute("aria-label","Próxima vela estimada "+label.toLowerCase()+"; señal fijada hasta la siguiente vela M1");}
  if(nextReason)nextReason.textContent="Lectura directa de la vela en movimiento: "+(liveDirection==="CALL"?"presión compradora ":"presión vendedora ")+forceStrength+"/100"+(velocityReady?" · velocidad incluida.":" · primera lectura; se actualizará con la próxima cotización.");
  if(note)note.textContent="La dirección se decide con la primera lectura válida de la vela M1 y queda fija hasta que comience la siguiente vela. Es una estimación, no una garantía de cierre.";
  return stableLiveDirection;
}
window.updateIntrabarPrediction=(payload)=>{
  const liveDirection=renderIntrabarPrediction(payload);
  renderBigValuePremium(payload?.candles||[],payload?.liveCandle||null);
  const liveStrength=Math.max(Number($("buyer-pressure")?.textContent?.replace("/100","")),Number($("seller-pressure")?.textContent?.replace("/100","")));
  const integrated=evaluateIntegratedSignal({liveDirection,liveStrength,scriptDirection:integratedStrategyState.script?.direction,rainbowAlignment:integratedStrategyState.rainbow?.alignment,rainbowSignal:integratedStrategyState.rainbow?.signal,crtSignal:integratedStrategyState.crt?.signal,crtAttention:integratedStrategyState.crt?.attention,liveValid:!!liveDirection});
  stabilizeIntegratedSignal(integrated,payload);
  const next=$("next-candle-estimate"),reason=$("next-candle-reason");
  if(next){next.textContent=integrated.direction==="CALL"?"ALCISTA ↑":integrated.direction==="PUT"?"BAJISTA ↓":"ESPERAR";next.className=integrated.direction==="CALL"?"up":integrated.direction==="PUT"?"down":"wait";}
  if(reason)reason.textContent=integrated.reason;
  const node=$("integrated-signal-result"),detail=$("integrated-signal-detail");
  if(node){node.textContent=integrated.status;node.className=integrated.direction==="CALL"?"up":integrated.direction==="PUT"?"down":"wait";}
  if(detail)detail.textContent=integrated.reason;
  if(latest&&payload?.symbol===$("asset")?.value){
    latest.signal=integrated.direction;latest.tradeDirection=integrated.direction;latest.integratedSignal=integrated;latest.technicalStrength=integrated.strength??latest.technicalStrength;latest.preAlert=null;
    latest.marketLight=integrated.direction?"CONFLUENCIA TÉCNICA · "+integrated.status:"ESPERAR · FALTA CONFLUENCIA";
    renderSignal(latest,payload);$("win-btn").disabled=!integrated.direction;$("loss-btn").disabled=!integrated.direction;
  }
  return integrated;
};

async function analyzeNow(){
  const market=$("market").value, symbol=$("asset").value, minutes=Number($("minutes").value), timeframe="M1";
  if(!symbol){setStatus("Primero elegí un activo disponible.");return;}
  if(!Number.isInteger(minutes)||minutes<1||minutes>180){setStatus("La duración debe ser un número entero entre 1 y 180 minutos.");$("minutes").focus();return;}
  setRobotMood("analyzing");
  playAnalyzeSound("start");
  latest=null;updateEntryCountdown(null);
  const button=$("analyze");button.classList.remove("call","put");button.classList.add("neutral");button.disabled=true;button.innerHTML='<span class="analyze-symbol">✦</span><strong>ANALIZANDO</strong><small>IQ OPTION...</small>';
  setStatus("Analizando velas M1 en vivo para estimar la dirección de la próxima vela de "+symbol+" en "+marketLabels[market]+"...");
  try{
    const url="/api/candles?"+new URLSearchParams({symbol,timeframe,market});
    const response=await fetch(url,{cache:"no-store"});const payload=await response.json();
    if(!response.ok)throw new Error(payload.error||"IQ Option no devolvió cotizaciones.");
    if(!Array.isArray(payload.candles)||payload.candles.length<50)throw new Error("Se necesitan al menos 50 velas cerradas para el análisis de "+getTimeframeLabel()+".");
    const closes=payload.candles.map(c=>Number(c.close));if(closes.some(x=>!Number.isFinite(x)||x<=0))throw new Error("Los datos recibidos no son válidos.");
    const lastAt=Date.parse(payload.lastCandleAt||payload.candles.at(-1).to);if(!Number.isFinite(lastAt)||Date.now()-lastAt>Math.max(60000,getTimeframeSeconds()*1500)||lastAt>Date.now())throw new Error("Los datos de análisis de IQ Option están demorados o no cerraron.");
    const multiTimeframe=await getMultiTimeframeConfirmation(symbol,market);
    let h1Candles=[];
    try{const h1Response=await fetch("/api/candles?"+new URLSearchParams({symbol,timeframe:"H1",market}),{cache:"no-store"});const h1Payload=await h1Response.json();if(h1Response.ok&&Array.isArray(h1Payload.candles)){const h1At=Date.parse(h1Payload.lastCandleAt||h1Payload.candles.at(-1)?.to);if(Number.isFinite(h1At)&&h1At<=Date.now()&&Date.now()-h1At<7200000)h1Candles=h1Payload.candles;}}catch{}
    const result=applyTradeGate(evaluateSignal(closes,selectedModes,payload.candles),closes,payload.candles,multiTimeframe);
     renderScriptNextCandle(payload.candles);
     renderBigValuePremium(payload.candles,payload.liveCandle||null);
     await renderArcoirisIndicator(payload.candles,symbol,market,timeframe);
     await renderCrtIndicator(symbol,market);
     if(crtRefreshInterval)clearInterval(crtRefreshInterval);
     crtRefreshInterval=setInterval(()=>void renderCrtIndicator(symbol,market),15000);
     const liveDirection=renderIntrabarPrediction(payload);
     const liveStrength=Math.max(Number($("buyer-pressure")?.textContent?.replace("/100","")),Number($("seller-pressure")?.textContent?.replace("/100","")));
     const integrated=evaluateIntegratedSignal({liveDirection,liveStrength,scriptDirection:integratedStrategyState.script?.direction,rainbowAlignment:integratedStrategyState.rainbow?.alignment,rainbowSignal:integratedStrategyState.rainbow?.signal,crtSignal:integratedStrategyState.crt?.signal,crtAttention:integratedStrategyState.crt?.attention,liveValid:!!liveDirection});
  stabilizeIntegratedSignal(integrated,payload);
     result.liveSignal=true;result.integratedSignal=integrated;result.signal=integrated.direction;result.tradeDirection=integrated.direction;result.technicalStrength=integrated.strength??result.technicalStrength;
     result.preAlert=null;result.marketLight=integrated.direction?"CONFLUENCIA TÉCNICA · "+integrated.status:"ESPERAR · FALTA CONFLUENCIA";
     result.confirmations=[...(result.confirmations||[]),"MOTOR ÚNICO: "+integrated.reason];
     latest=result;renderSignal(result,payload);renderSmartPro(result);
     const integratedNode=$("integrated-signal-result"),integratedDetail=$("integrated-signal-detail");
     if(integratedNode){integratedNode.textContent=integrated.status;integratedNode.className=integrated.direction==="CALL"?"up":integrated.direction==="PUT"?"down":"wait";}
     if(integratedDetail)integratedDetail.textContent=integrated.reason;
     window.startLiveCandleMonitor?.();
     let chartPayload=payload;
     if(timeframe!=="M1"){try{const chartResponse=await fetch("/api/candles?"+new URLSearchParams({symbol,timeframe:"M1",market}),{cache:"no-store"});const m1=await chartResponse.json();if(chartResponse.ok&&Array.isArray(m1.candles)&&m1.candles.length>=30)chartPayload=m1;}catch{}}
     renderMarketTrend(chartPayload.candles);renderMarketSnapshot(chartPayload.candles,h1Candles);drawChart(chartPayload.candles,selectedChartMode);
    setStatus("✓ Lectura M1 en vivo · objetivo: próxima vela de 1 minuto · última vela cerrada "+new Date(lastAt).toLocaleTimeString("es-AR",{hour:"2-digit",minute:"2-digit",second:"2-digit"})+".");
    $("win-btn").disabled=!result.signal;$("loss-btn").disabled=!result.signal;
  }catch(error){setRobotMood("neutral","ANÁLISIS INTERRUMPIDO");latest=null;updateEntryCountdown(null);$("signal-card").classList.remove("call","put");$("signal-card").classList.add("neutral");$("analyze").classList.remove("call","put");$("analyze").classList.add("neutral");$("signal-title").textContent="ESPERAR";$("signal-message").textContent="No se generó señal: "+error.message;$("score").innerHTML="—<small>/100</small>";$("score-bar").style.width="0";$("confirmations").textContent="No se inventan datos ni señales.";setStatus("⚠ "+error.message);$("win-btn").disabled=true;$("loss-btn").disabled=true;}
  finally{
    playAnalyzeSound(latest?.signal==="CALL"?"bullish":latest?.signal==="PUT"?"bearish":latest?"done":"error");
    button.disabled=false;
    const direction=latest?.signal||latest?.preAlert?.direction||null;
    const confirmed=!!latest?.signal;
    if(direction==="CALL"||direction==="PUT"){
      const buy=direction==="CALL";
      button.innerHTML='<span class="analyze-symbol signal-arrow">'+(buy?'↑':'↓')+'</span><strong>'+(confirmed?(buy?'COMPRA':'VENTA'):(buy?'POSIBLE COMPRA':'POSIBLE VENTA'))+'</strong><small>'+(confirmed?'SEÑAL CONFIRMADA':'FALTA CONFIRMAR')+'</small>';
      button.setAttribute("aria-label",confirmed?(buy?'Señal confirmada de compra':'Señal confirmada de venta'):(buy?'Posible compra, falta confirmar':'Posible venta, falta confirmar'));
    }else{
      button.innerHTML='<span class="analyze-symbol">'+(latest?'Ⅱ':'✦')+'</span><strong>'+(latest?'ESPERAR':'ANALIZAR')+'</strong><small>'+(latest?'SIN ENTRADA':'AHORA')+'</small><b>'+(latest?'':'➜')+'</b>';
      button.setAttribute("aria-label",latest?'Análisis sin entrada, esperar':'Analizar mercado');
    }
  }
}
document.querySelectorAll("[data-chart-mode]").forEach(button => {
  button.addEventListener("click", () => {
    setChartMode(button.dataset.chartMode);
    if (latest) setStatus("Método cambiado a " + (selectedChartMode === "line" ? "LÍNEAS" : "VELAS JAPONESAS") + ". Tocá ANALIZAR para generar una lectura nueva.");
  });
});
document.querySelectorAll("[data-analysis-mode]").forEach(button => {
  button.addEventListener("click", () => {
    const mode = button.dataset.analysisMode;
    const next = selectedModes.includes(mode) ? selectedModes.filter(item => item !== mode) : [...selectedModes, mode];
    setSelectedModes(next);
  });
});
$("account-mode")?.addEventListener("change",()=>{accountMode=$("account-mode").value==="REAL"?"REAL":"DEMO";try{localStorage.setItem("iqpro3-account-mode",accountMode);}catch{}renderStats();renderHistory();renderDiscipline();setStatus("Registro cambiado a "+accountMode+". El análisis sigue usando cotizaciones en vivo del mercado.");});
$("market").addEventListener("change",()=>{$("asset-search").value="";setRobotMood("analyzing","BUSCANDO MERCADOS");loadAssets();});
$("timeframe")?.addEventListener("change",()=>{const value=$("timeframe").value;if(!timeframeSeconds[value])return;selectedTimeframe=value;try{localStorage.setItem("iqpro3-timeframe",value);}catch{}const tag=$("chart-mode-tag");if(tag)tag.textContent=(selectedChartMode==="line"?"LÍNEAS · M1":"VELAS · M1");setStatus("Ventana de análisis elegida: "+getTimeframeLabel()+". El gráfico y la próxima vela objetivo permanecen en M1. Tocá ANALIZAR.");});
$("asset-search").addEventListener("input",renderAssetOptions);
$("asset-session")?.addEventListener("change",renderAssetOptions);
$("voice-toggle").addEventListener("click",()=>{voiceEnabled=!voiceEnabled;$("voice-toggle").textContent=voiceEnabled?"🔊 VOZ ACTIVADA":"🔇 ACTIVAR VOZ";$("voice-toggle").classList.toggle("voice-on",voiceEnabled);if(voiceEnabled)speakRobot("¡Hola, guerrero! Soy tu compañero de análisis. ¡Energía, concentración y estrategia! ¡Vamos a por ello!");else if(currentVoiceAudio){currentVoiceAudio.pause();currentVoiceAudio=null;}});
$("alerts-toggle")?.addEventListener("click",async()=>{if(!("Notification" in window)){setStatus("Este navegador no admite notificaciones.");return;}if(Notification.permission==="denied"){setStatus("Las notificaciones están bloqueadas en los permisos del navegador.");return;}const permission=Notification.permission==="granted"?"granted":await Notification.requestPermission();browserAlertsEnabled=permission==="granted";$("alerts-toggle").textContent=browserAlertsEnabled?"🔔 ALERTAS ACTIVADAS":"🔕 ACTIVAR ALERTAS";setStatus(browserAlertsEnabled?"Alertas del navegador activadas.":"No se concedió permiso para las alertas.");});
$("voice-test").addEventListener("click",()=>{if(!voiceEnabled){voiceEnabled=true;$("voice-toggle").textContent="🔊 VOZ ACTIVADA";$("voice-toggle").classList.add("voice-on");}speakRobot("¡Preparado para la batalla del mercado! ¡Concentración total! Recordá: la paciencia y la estrategia van primero. ¡A analizar!");});
$("analyze").addEventListener("click",analyzeNow);
$("win-btn").addEventListener("click",()=>recordOutcome("WIN"));
$("loss-btn").addEventListener("click",()=>recordOutcome("LOSS"));
$("scan-markets").addEventListener("click",scanMarkets);
$("auto-radar-toggle")?.addEventListener("click",toggleAutoRadar);
$("clear-history").addEventListener("click",()=>{if(!confirm("¿Borrar el historial y las estadísticas guardadas en este dispositivo?"))return;signalHistory=[];stats={wins:0,losses:0};saveHistory();renderStats();renderDiscipline();setStatus("Historial local borrado.");});
$("backtest-run")?.addEventListener("click",runHistoricalTest);
window.addEventListener("resize",()=>{if(latest){}});
renderStats();
renderHistory();
renderDiscipline();
if(latest)updateDualEngine(latest);
if($("account-mode"))$("account-mode").value=accountMode;
setSelectedModes(selectedModes, false);
setChartMode(selectedChartMode, false);
if($("timeframe"))$("timeframe").value=selectedTimeframe;
loadAssets();
