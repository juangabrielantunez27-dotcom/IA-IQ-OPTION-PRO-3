import { getIqAssets, getIqCandlesWithLive, IQ_OPTION_MARKETS } from "../iqoption.js";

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
  if (!requested || requested.length > 80) return res.status(400).json({ error: "El nombre del activo no es válido." });
  const timeframe = String(req.query.timeframe || "M1").trim().toUpperCase();
  const requestedMarket = String(req.query.market || "turbo-options").trim().toLowerCase();

  if (!IQ_OPTION_MARKETS.includes(requestedMarket)) {
    return res.status(400).json({ error: "Tipo de opción no permitido." });
  }
  if (!["S15", "S30", "M1", "M2", "M5", "M15", "M30", "H1"].includes(timeframe)) {
    return res.status(400).json({ error: "Temporalidad no permitida." });
  }

  try {
    const target = canonicalAssetInput(requested);
    const marketsToTry = requestedMarket === "turbo-options"
      ? ["turbo-options", "binary-options", "blitz-options"]
      : [requestedMarket];

    let selectedMarket = null;
    let asset = null;
    for (const market of marketsToTry) {
      const assets = await getIqAssets(market);
      const match = assets.find((item) => canonicalAssetInput(item.name) === target);
      if (match) {
        selectedMarket = market;
        asset = match;
        break;
      }
    }

    if (!asset) {
      return res.status(404).json({
        error: "Ese activo no está habilitado en los mercados de opciones de IQ Option que consulté. Revisá /activos binary o /activos blitz.",
        market: requestedMarket
      });
    }

    const { candles, liveCandle } = await getIqCandlesWithLive(selectedMarket, asset.asset_id, timeframe);
    if (candles.length < 22) {
      return res.status(503).json({ error: "No hay suficientes velas cerradas para analizar.", market: selectedMarket, symbol: asset.name });
    }

    return res.status(200).json({
      source: "IQ Option · " + selectedMarket,
      market: selectedMarket,
      requestedMarket,
      symbol: asset.name,
      assetId: asset.asset_id,
      timeframe,
      candles,
      liveCandle,
      lastCandleAt: candles.at(-1).to,
      expirations: Array.isArray(asset.expirations) ? asset.expirations : [],
      expirationSizesSeconds: Array.isArray(asset.expiration_sizes_seconds) ? asset.expiration_sizes_seconds : []
    });
  } catch (error) {
    return res.status(503).json({
      error: error.message || "No se pudieron consultar los datos de IQ Option.",
      source: "IQ Option",
      market: requestedMarket,
      symbol: requested,
      timeframe
    });
  }
}
