import { getIqAssets, IQ_OPTION_MARKETS } from "../iqoption.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Método no permitido." });
  }

  const market = String(req.query.market || "turbo-options").trim().toLowerCase();
  if (!IQ_OPTION_MARKETS.includes(market)) {
    return res.status(400).json({ error: "Tipo de opción no permitido." });
  }

  try {
    const assets = await getIqAssets(market);
    return res.status(200).json({
      source: "IQ Option · " + market,
      market,
      count: assets.length,
      assets: assets.map((asset) => ({
        name: asset.name,
        is_open: asset.is_open,
        expirations: Array.isArray(asset.expirations) ? asset.expirations : [],
        expirationSizesSeconds: Array.isArray(asset.expiration_sizes_seconds) ? asset.expiration_sizes_seconds : []
      }))
    });
  } catch (error) {
    return res.status(503).json({ error: error.message || "No se pudo consultar IQ Option.", market });
  }
}
