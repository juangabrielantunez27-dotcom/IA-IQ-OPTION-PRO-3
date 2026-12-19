const CURRENCIES = {
  USD:"USD", EUR:"euro", GBP:"libra esterlina", JPY:"yen japonés",
  CHF:"franco suizo", AUD:"dólar australiano", CAD:"dólar canadiense",
  NZD:"dólar neozelandés", BRL:"real brasileño", MXN:"peso mexicano",
  ARS:"peso argentino", TRY:"lira turca", ZAR:"rand sudafricano",
  SEK:"corona sueca", NOK:"corona noruega", SGD:"dólar de Singapur",
  HKD:"dólar de Hong Kong", CNH:"yuan chino", PLN:"esloti polaco",
  RUB:"rublo ruso", INR:"rupia india"
};
const KNOWN = {
  GOLD:"Oro", XAUUSD:"Oro/USD", SILVER:"Plata", XAGUSD:"Plata/USD",
  OIL:"Petróleo", BRENT:"Petróleo Brent", WTI:"Petróleo WTI",
  NATURALGAS:"Gas natural", BTCUSD:"Bitcoin/USD", BTC:"Bitcoin",
  ETHUSD:"Ethereum/USD", ETH:"Ethereum", LTCUSD:"Litecoin/USD",
  XRPUSD:"XRP/USD", BCHUSD:"Bitcoin Cash/USD", ADAUSD:"Cardano/USD",
  DOTUSD:"Polkadot/USD", SOLUSD:"Solana/USD", DOGEUSD:"Dogecoin/USD",
  APPLE:"Apple", GOOGLE:"Google", AMAZON:"Amazon", MICROSOFT:"Microsoft",
  TESLA:"Tesla", FACEBOOK:"Meta", NVIDIA:"Nvidia", NETFLIX:"Netflix",
  COCA_COLA:"Coca-Cola", MCDONALDS:"McDonald's", IBM:"IBM",
  SP500:"Índice S&P 500", NASDAQ:"Índice Nasdaq", DOWJONES:"Índice Dow Jones",
  DAX:"Índice DAX", FTSE:"Índice FTSE 100", CAC40:"Índice CAC 40",
  NIKKEI:"Índice Nikkei 225"
};
function splitMarketSuffix(raw) {
  const value=String(raw||"").trim();
  const otc=/(?:[-_ ]?OTC)$/i.test(value);
  return {base:value.replace(/(?:[-_ ]?OTC)$/i,"").trim(),otc};
}
function pairLabel(base) {
  const compact=base.toUpperCase().replace(/[^A-Z]/g,"");
  if(compact.length!==6)return null;
  const from=CURRENCIES[compact.slice(0,3)],to=CURRENCIES[compact.slice(3)];
  return from&&to ? from[0].toUpperCase()+from.slice(1)+"/"+to : null;
}
export function getAssetLabel(raw) {
  // La etiqueta visible conserva exactamente el nombre que entrega IQ Option.
  return String(raw || "").trim();
}
function getLocalizedAssetLabel(raw) {
  const original=String(raw||"").trim();
  const {base,otc}=splitMarketSuffix(original);
  const compact=base.toUpperCase().replace(/[^A-Z0-9]/g,"");
  let label=KNOWN[compact]||pairLabel(base);
  if(!label) {
    label=base
      .replace(/\bGold\b/ig,"Oro").replace(/\bSilver\b/ig,"Plata")
      .replace(/\bOil\b/ig,"Petróleo").replace(/\bNatural Gas\b/ig,"Gas natural")
      .replace(/\bBitcoin\b/ig,"Bitcoin").replace(/\bEthereum\b/ig,"Ethereum")
      .replace(/\bIndex\b/ig,"Índice").replace(/\bStock\b/ig,"Acción")
      .replace(/\b(USD|EUR|GBP|JPY|CHF|AUD|CAD|NZD)\b/ig,code=>CURRENCIES[code.toUpperCase()]||code);
    label=label.replace(/\s+/g," ").trim()||original;
  }
  return label+(otc?" (OTC)":"");
}
export function assetMatchesSearch(raw,query) {
  const q=String(query||"").trim().toLocaleLowerCase("es");
  if(!q)return true;
  const original=String(raw||"").toLocaleLowerCase("es");
  const label=getLocalizedAssetLabel(raw).toLocaleLowerCase("es");
  return original.includes(q)||label.includes(q);
}
