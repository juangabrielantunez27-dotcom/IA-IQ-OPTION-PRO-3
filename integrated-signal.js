// Motor único: siempre muestra la dirección dominante cuando hay una vela M1 válida.
// La calidad describe la confluencia técnica; no es probabilidad de acierto.
export function evaluateIntegratedSignal({liveDirection,liveStrength,scriptDirection=null,rainbowAlignment=null,rainbowSignal=null,crtSignal=null,crtAttention=null,liveValid=true}={}) {
  const unavailable=()=>({direction:null,status:"DATOS NO DISPONIBLES",strength:null,quality:"SIN DATOS",reason:"No hay una vela M1 abierta y actual válida. Se necesita cotización vigente para estimar una dirección.",confirmations:[]});
  if(!liveValid||!["CALL","PUT"].includes(liveDirection)) return unavailable();

  const rainbow=rainbowSignal||rainbowAlignment;
  const votes=[liveDirection,scriptDirection,rainbow].filter(x=>x==="CALL"||x==="PUT");
  const calls=votes.filter(x=>x==="CALL").length;
  const puts=votes.filter(x=>x==="PUT").length;
  // La dirección principal SIEMPRE sigue la presión intrabar M1.
  // SCRIPT y ARCOIRIS solo miden confluencia; nunca pueden invertir CALL/PUT.
  const direction=liveDirection;
  const strength=Number.isFinite(liveStrength)?Math.round(liveStrength):50;
  const aligned=votes.filter(x=>x===direction).length;
  const opposed=votes.length-aligned;
  const hasSecondary=[scriptDirection,rainbow].some(x=>x==="CALL"||x==="PUT");
  let quality="DÉBIL";
  if(strength>=70&&hasSecondary&&opposed===0&&aligned>=2) quality="FUERTE";
  else if(strength>=60&&aligned>=2&&opposed===0) quality="MEDIA";
  const confirmations=[...(liveDirection===direction?["PRESIÓN M1"]:[]),...(scriptDirection===direction?["SCRIPT PRÓXIMA VELA"]:[]),...(rainbow===direction?["ARCOIRIS EMA 6/14/26"]:[])];
  const conflicts=[...(scriptDirection&&scriptDirection!==direction?["SCRIPT"]:[]),...(rainbow&&rainbow!==direction?["ARCOIRIS"]:[])];
  const crt=crtSignal||crtAttention;
  const crtNote=crt==="CALL"||crt==="PUT"?(crt===direction?"CRT M15 acompaña":"CRT M15 está en dirección contraria; es contexto, no bloqueo"):"CRT M15 sin confirmación";
  const action=direction==="CALL"?"COMPRAR ↑ · CALL":"VENDER ↓ · PUT";
  const reason=quality==="FUERTE"
    ?"Confluencia técnica fuerte: "+confirmations.join(" + ")+". "+crtNote+". La fuerza no es una probabilidad ni una garantía."
    :quality==="MEDIA"
      ?"Dirección dominante con respaldo parcial: "+confirmations.join(" + ")+". "+crtNote+". La fuerza no es una probabilidad ni una garantía."
      :"Dirección intrabar M1: "+(liveDirection==="CALL"?"presión compradora":"presión vendedora")+". Respaldo técnico "+(aligned>1?"parcial":"limitado")+(conflicts.length?"; lecturas secundarias en conflicto ("+conflicts.join(", ")+")":"")+"; no se usan para invertir la dirección. "+crtNote+". Estimación orientativa, no una entrada segura.";
  return {direction,status:action+" · SEÑAL "+quality,strength,quality,reason,confirmations,conflicts,crt:crtNote};
}
