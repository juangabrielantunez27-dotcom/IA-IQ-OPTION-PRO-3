// BIG VALUE PREMIUM: adaptación del oscilador normalizado compartido por el usuario.
// El script original dibuja velas y niveles; no contiene reglas de entrada CALL/PUT.
export function analyzeBigValuePremium(candles=[],liveCandle=null,options={}) {
  const length=Math.max(2,Math.round(Number(options.length)||5));
  const extTop=Number(options.extTop??10),extBot=Number(options.extBot??-10);
  const fairTop=Number(options.fairTop??9),fairBot=Number(options.fairBot??-9);
  const bars=(Array.isArray(candles)?candles:[]).map(c=>({open:Number(c.open),high:Number(c.high),low:Number(c.low),close:Number(c.close)}));
  if(liveCandle&&[liveCandle.open,liveCandle.high,liveCandle.low,liveCandle.close].every(v=>Number.isFinite(Number(v)))) bars.push({open:Number(liveCandle.open),high:Number(liveCandle.high),low:Number(liveCandle.low),close:Number(liveCandle.close)});
  if(bars.length<length+1)return {ready:false,zone:"SIN DATOS",message:"Se necesitan al menos "+(length+1)+" velas válidas para calcular BIG VALUE PREMIUM."};
  const valid=bars.every(b=>[b.open,b.high,b.low,b.close].every(Number.isFinite)&&b.low<=Math.min(b.open,b.close)&&b.high>=Math.max(b.open,b.close));
  if(!valid)return {ready:false,zone:"SIN DATOS",message:"Hay velas OHLC inválidas; no se calcula el oscilador."};
  const end=bars.length-1,mean=values=>values.reduce((sum,value)=>sum+value,0)/values.length;
  const mba=mean(bars.slice(end-length+1,end+1).map(b=>(b.high+b.low)/2));
  const ranges=bars.map((b,i)=>Math.max(Math.abs(b.close-(bars[i-1]?.close??b.close)),b.high-b.low));
  const lrange=mean(ranges.slice(end-4,end+1))*.2;
  if(!Number.isFinite(lrange)||lrange<=0)return {ready:false,zone:"SIN DATOS",message:"Rango medio cero o inválido; no se normaliza la vela."};
  const b=bars[end],values={open:(b.open-mba)/lrange,high:(b.high-mba)/lrange,low:(b.low-mba)/lrange,close:(b.close-mba)/lrange};
  const zone=values.close>=extTop?"EXTREMO ALTO":values.close<=extBot?"EXTREMO BAJO":values.close>fairTop?"SOBRE FAIR VALUE":values.close<fairBot?"BAJO FAIR VALUE":"FAIR VALUE";
  const candleDirection=b.close>b.open?"VELA ALCISTA":b.close<b.open?"VELA BAJISTA":"DOJI";
  const message=zone==="EXTREMO ALTO"?"Precio normalizado en zona extrema superior. No implica una venta automática.":zone==="EXTREMO BAJO"?"Precio normalizado en zona extrema inferior. No implica una compra automática.":zone==="SOBRE FAIR VALUE"?"Lectura por encima del nivel fair value superior.":zone==="BAJO FAIR VALUE"?"Lectura por debajo del nivel fair value inferior.":"Lectura dentro de la banda fair value.";
  return {ready:true,values,zone,candleDirection,levels:{extTop,extBot,fairTop,fairBot,significantTop:9,significantBottom:-9},message};
}
