// Arcoiris: EMA 6 / 14 / 26. Señal solo cuando se completa el orden
// en una vela cerrada; se anuncia para la vela siguiente, sin repintar.
const validCandle = (c) => c && Number.isFinite(Number(c.close));
function emaSeries(values, period) {
  if (values.length < period) return [];
  const alpha=2/(period+1);
  const out=Array(values.length).fill(null);
  let seed=0;
  for(let i=0;i<period;i++) seed+=values[i];
  out[period-1]=seed/period;
  for(let i=period;i<values.length;i++) out[i]=Number(values[i])*alpha+out[i-1]*(1-alpha);
  return out;
}
export function analyzeRainbowEma(candles) {
  const rows=Array.isArray(candles)?candles.filter(validCandle):[];
  if(rows.length<27) return {signal:null,alignment:null,values:null,message:"Se necesitan al menos 27 velas M1 cerradas para calcular las EMA 6, 14 y 26."};
  const closes=rows.map(c=>Number(c.close));
  const e6=emaSeries(closes,6),e14=emaSeries(closes,14),e26=emaSeries(closes,26);
  const i=closes.length-1,prev=i-1;
  const bullish=e6[i]>e14[i]&&e14[i]>e26[i];
  const bearish=e6[i]<e14[i]&&e14[i]<e26[i];
  const wasBullish=e6[prev]>e14[prev]&&e14[prev]>e26[prev];
  const wasBearish=e6[prev]<e14[prev]&&e14[prev]<e26[prev];
  const signal=bullish&&!wasBullish?"CALL":bearish&&!wasBearish?"PUT":null;
  const alignment=bullish?"CALL":bearish?"PUT":null;
  const values={ema6:e6[i],ema14:e14[i],ema26:e26[i]};
  const message=signal==="CALL"
    ?"Las EMA 6, 14 y 26 quedaron ordenadas al alza en la última vela M1 cerrada. COMPRA para la vela siguiente."
    :signal==="PUT"
      ?"Las EMA 6, 14 y 26 quedaron ordenadas a la baja en la última vela M1 cerrada. VENTA para la vela siguiente."
      :alignment==="CALL"
        ?"Las tres medias siguen ordenadas al alza, pero el cruce de orden ya había ocurrido. No hay una nueva flecha de entrada."
        :alignment==="PUT"
          ?"Las tres medias siguen ordenadas a la baja, pero el cruce de orden ya había ocurrido. No hay una nueva flecha de entrada."
          :"Las tres medias no están en orden completo. Esperar una nueva alineación.";
  return {signal,alignment,values,message};
}
