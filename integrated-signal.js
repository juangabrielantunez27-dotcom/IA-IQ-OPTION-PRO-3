// Motor único de confluencia para la próxima vela M1.
// La fuerza intrabar nunca se interpreta como probabilidad de acierto.
export function evaluateIntegratedSignal({liveDirection,liveStrength,scriptDirection=null,rainbowAlignment=null,rainbowSignal=null,crtSignal=null,crtAttention=null,liveValid=true}={}) {
  const wait=(reason)=>({direction:null,status:"ESPERAR",strength:Number.isFinite(liveStrength)?Math.round(liveStrength):null,reason,confirmations:[]});
  if(!liveValid||!['CALL','PUT'].includes(liveDirection)) return wait("No hay una vela M1 abierta y actual válida.");
  if(!Number.isFinite(liveStrength)||liveStrength<56) return wait("La presión de la vela M1 todavía es débil.");
  const rainbow=rainbowSignal||rainbowAlignment;
  const votes=[scriptDirection,rainbow].filter(x=>x==='CALL'||x==='PUT');
  if(!votes.length) return wait("Faltan confirmaciones M1 de SCRIPT o ARCOIRIS.");
  if(votes.some(x=>x!==liveDirection)) return wait("Las confirmaciones M1 se contradicen con la lectura en vivo.");
  const confirmations=["PRESIÓN M1",...(scriptDirection===liveDirection?["SCRIPT PRÓXIMA VELA"]:[]),...(rainbow===liveDirection?["ARCOIRIS EMA 6/14/26"]:[])];
  const crt=crtSignal||crtAttention;
  const crtNote=crt==='CALL'||crt==='PUT'?(crt===liveDirection?"CRT M15 acompaña":"CRT M15 está en dirección contraria; se muestra como advertencia, no como bloqueo"):"CRT M15 sin confirmación";
  return {direction:liveDirection,status:liveDirection==='CALL'?"CALL ↑ · ALCISTA":"PUT ↓ · BAJISTA",strength:Math.round(liveStrength),reason:"Confluencia confirmada: "+confirmations.join(" + ")+". "+crtNote+". Es una estimación técnica, no una garantía.",confirmations,crt:crtNote};
}
