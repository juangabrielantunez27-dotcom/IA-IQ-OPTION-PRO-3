// Adaptación JavaScript del indicador compartido "SCRIPT PROXIMA VELA".
// Se calcula sobre velas cerradas M1. Es una confirmación secundaria;
// nunca reemplaza ni bloquea la lectura intrabar principal.
function sma(values, period) {
  if (!Array.isArray(values) || values.length < period) return null;
  const slice=values.slice(-period);
  return slice.every(Number.isFinite) ? slice.reduce((a,b)=>a+b,0)/period : null;
}
function wma(values, period) {
  if (!Array.isArray(values) || values.length < period) return null;
  const slice=values.slice(-period);
  if (!slice.every(Number.isFinite)) return null;
  const denom=period*(period+1)/2;
  return slice.reduce((sum,value,index)=>sum+value*(index+1),0)/denom;
}
function ema(values, period) {
  if (!Array.isArray(values) || values.length < period) return null;
  let value=values.slice(0,period).reduce((a,b)=>a+b,0)/period;
  const alpha=2/(period+1);
  for (const item of values.slice(period)) value+=(item-value)*alpha;
  return value;
}
function stdev(values, period) {
  if (!Array.isArray(values) || values.length < period) return null;
  const mean=sma(values,period);
  const slice=values.slice(-period);
  return Math.sqrt(slice.reduce((sum,value)=>sum+(value-mean)**2,0)/period);
}
export function analyzeNextCandleScript(candles) {
  const closes=(Array.isArray(candles)?candles:[]).map(c=>Number(c?.close));
  if(closes.length<100 || closes.some(value=>!Number.isFinite(value)||value<=0)) {
    return {direction:null,message:"Faltan velas M1 válidas: se requieren al menos 100 para EMA 100 y el cálculo de bandas."};
  }
  const diffSeries=[];
  for(let end=34;end<=closes.length;end++){
    const window=closes.slice(0,end);
    diffSeries.push(sma(window,1)-sma(window,34));
  }
  const currentDiff=diffSeries.at(-1);
  const previousDiff=diffSeries.at(-2);
  const currentSignal=wma(diffSeries,5);
  const previousSignal=wma(diffSeries.slice(0,-1),5);
  const upperMean=sma(closes,20), deviation=stdev(closes,20), baseline=ema(closes,100);
  const upper=upperMean+2.5*deviation, lower=upperMean-2.5*deviation;
  const bullish=currentDiff>currentSignal && previousDiff<=previousSignal;
  const bearish=currentDiff<currentSignal && previousDiff>=previousSignal;
  const direction=bullish?"CALL":bearish?"PUT":null;
  const bandContext=closes.at(-1)>upper?"precio sobre banda superior":closes.at(-1)<lower?"precio bajo banda inferior":"precio dentro de las bandas";
  const emaContext=closes.at(-1)>baseline?"sobre EMA 100":closes.at(-1)<baseline?"bajo EMA 100":"en EMA 100";
  return {
    direction,
    upper,lower,ema100:baseline,
    message:direction
      ? (direction==="CALL"?"Cruce alcista SMA 1/34 con WMA 5. ":"Cruce bajista SMA 1/34 con WMA 5. ")+bandContext+" y "+emaContext+". Confirmación secundaria con velas cerradas; no garantiza la próxima vela."
      : "Sin cruce nuevo de medias. "+bandContext+" y "+emaContext+". El indicador no emite CALL/PUT."
  };
}
