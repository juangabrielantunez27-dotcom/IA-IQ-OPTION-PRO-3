// Adaptación JavaScript de la regla CRT compartida por el usuario.
// La vela cerrada más reciente se compara con la anterior; la vela viva
// solo muestra ATENTO. La señal confirmada no se borra al cerrar la trampa.
const validCandle = (c) => c && ["open","high","low","close"].every(k => Number.isFinite(Number(c[k])));
const inside = (price, low, high) => price > low && price < high;

export function analyzeCrtRange(candles, liveCandle = null) {
  const rows = Array.isArray(candles) ? candles.filter(validCandle) : [];
  if (rows.length < 2) {
    return {signal:null,attention:null,range:null,message:"Faltan dos velas M15 cerradas válidas para construir y comprobar el rango CRT."};
  }
  const rangeCandle = rows.at(-2);
  const trapCandle = rows.at(-1);
  const range = {high:Number(rangeCandle.high),low:Number(rangeCandle.low)};
  const low = Number(trapCandle.low), high = Number(trapCandle.high), close = Number(trapCandle.close);
  const buy = low < range.low && high <= range.high && inside(close,range.low,range.high);
  const sell = high > range.high && low >= range.low && inside(close,range.low,range.high);
  const signal = buy ? "CALL" : sell ? "PUT" : null;

  let attention = null;
  if (validCandle(liveCandle)) {
    const liveLow=Number(liveCandle.low),liveHigh=Number(liveCandle.high),liveClose=Number(liveCandle.close);
    const liveRangeLow=Number(trapCandle.low),liveRangeHigh=Number(trapCandle.high);
    const attentiveBuy=liveLow<liveRangeLow && liveHigh<=liveRangeHigh && inside(liveClose,liveRangeLow,liveRangeHigh);
    const attentiveSell=liveHigh>liveRangeHigh && liveLow>=liveRangeLow && inside(liveClose,liveRangeLow,liveRangeHigh);
    attention=attentiveBuy?"CALL":attentiveSell?"PUT":null;
  }
  const message = signal === "CALL"
    ? "La vela M15 cerró con mecha por debajo del piso y volvió a cerrar dentro de la caja. COMPRA CRT confirmada para la vela siguiente."
    : signal === "PUT"
      ? "La vela M15 cerró con mecha por encima del techo y volvió a cerrar dentro de la caja. VENTA CRT confirmada para la vela siguiente."
      : attention === "CALL"
        ? "ATENTO COMPRA: la vela M15 abierta barrió el piso y por ahora cotiza dentro de la caja. La señal solo se confirma si cierra dentro."
        : attention === "PUT"
          ? "ATENTO VENTA: la vela M15 abierta barrió el techo y por ahora cotiza dentro de la caja. La señal solo se confirma si cierra dentro."
          : "No hay trampa CRT válida. Si el cuerpo cierra fuera de la caja, o barre ambos lados, no se genera señal.";
  return {signal,attention,range:signal?range:(validCandle(liveCandle)?{high:Number(trapCandle.high),low:Number(trapCandle.low)}:range),message};
}
