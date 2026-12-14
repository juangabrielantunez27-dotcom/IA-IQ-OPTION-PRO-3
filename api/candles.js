import { getIqAssets, getIqCandles, IQ_OPTION_MARKETS } from "../iqoption.js";

function canonicalAssetInput(value) {
  let name = String(value || "").trim();
  if (/(?:-OTC|\sOTC|\s*\(OTC\))$/i.test(name)) {
    name = name.replace(/(?:-OTC|\sOTC|\s*\(OTC\))$/i, "").trim() + " (OTC)";
  }
  return name.replace(/\s+/g, " ").toUpperCase();
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Método no permitido." });
  }

  const requested = String(req.query.symbol || "EUR/USD").trim();
  const timeframe = String(req.query.timeframe || "M1").trim().toUpperCase();
  const market = String(req.query.market || "turbo-options").trim().toLowerCase();

  if (!IQ_OPTION_MARKETS.includes(market)) {
    return res.status(400).json({ error: "Tipo de opción no permitido." });
  }
  if (!["M1", "M5", "M15"].includes(timeframe)) {
    return res.status(400).json({ error: "Temporalidad no permitida." });
  }

  try {
    const assets = await getIqAssets(market);
    const target = canonicalAssetInput(requested);
    const asset = assets.find((item) => canonicalAssetInput(item.name) === target);

    if (!asset) {
      return res.status(404).json({
        error: "Ese activo no está habilitado en IQ Option para " + market + ". Consultá /activos para ver los disponibles.",
        market
      });
    }

    const candles = await getIqCandles(market, asset.asset_id, timeframe);
    if (candles.length < 22) {
      return res.status(503).json({ error: "No hay suficientes velas cerradas para analizar.", market, symbol: asset.name });
    }

    return res.status(200).json({
      source: "IQ Option · " + market,
      market,
      symbol: asset.name,
      assetId: asset.asset_id,
      timeframe,
      candles,
      lastCandleAt: candles.at(-1).to,
      expirations: Array.isArray(asset.expirations) ? asset.expirations : [],
      expirationSizesSeconds: Array.isArray(asset.expiration_sizes_seconds) ? asset.expiration_sizes_seconds : []
    });
  } catch (error) {
    return res.status(503).json({
      error: error.message || "No se pudieron consultar los datos de IQ Option.",
      source: "IQ Option",
      market,
      symbol: requested,
      timeframe
    });
  }
}
