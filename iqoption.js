const SERVER_URLS = {
  "binary-options": "https://binary-options.mcp.iqoption.com",
  "turbo-options": "https://turbo-options.mcp.iqoption.com",
  "blitz-options": "https://blitz-options.mcp.iqoption.com"
};

function parseMcpResponse(text, contentType) {
  if (contentType.includes("text/event-stream")) {
    for (const message of text.split(/\r?\n\r?\n/)) {
      const data = message.split(/\r?\n/).find((line) => line.startsWith("data:"));
      if (data) {
        try { return JSON.parse(data.slice(5).trim()); } catch {}
      }
    }
    throw new Error("IQ Option devolvió una respuesta MCP vacía.");
  }
  return JSON.parse(text);
}

function parseToolResult(result) {
  if (result?.isError) {
    const message = (result.content || []).map((item) => item.text || "").join(" ");
    throw new Error(message || "IQ Option rechazó la consulta de solo lectura.");
  }
  if (result?.structuredContent) return result.structuredContent;
  const textContent = (result?.content || []).find((item) => item.type === "text")?.text;
  if (!textContent) throw new Error("IQ Option no devolvió datos en un formato reconocido.");
  return JSON.parse(textContent);
}

async function withMcp(market, action) {
  const url = SERVER_URLS[market];
  const token = process.env.IQOPTION_MCP_TOKEN;
  if (!url) throw new Error("Tipo de opción no permitido.");
  if (!token) throw new Error("Falta configurar la conexión de IQ Option.");

  let sessionId = null;
  async function request(payload) {
    const headers = {
      "Authorization": "Bearer " + token,
      "Content-Type": "application/json",
      "Accept": "application/json, text/event-stream"
    };
    if (sessionId) headers["Mcp-Session-Id"] = sessionId;
    const response = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(18000)
    });
    sessionId = response.headers.get("mcp-session-id") || sessionId;
    const body = await response.text();
    if (!response.ok) {
      throw new Error("IQ Option respondió HTTP " + response.status + ". Revisá la conexión y el acceso de solo lectura.");
    }
    return body.trim()
      ? parseMcpResponse(body, response.headers.get("content-type") || "")
      : null;
  }

  const initialized = await request({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "ia-iq-option-pro-3", version: "1.0.0" }
    }
  });
  if (initialized?.error) throw new Error(initialized.error.message || "No se pudo iniciar la conexión MCP.");

  await request({ jsonrpc: "2.0", method: "notifications/initialized" });

  const listed = await request({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
  if (listed?.error) throw new Error(listed.error.message || "No se pudieron consultar las herramientas MCP.");
  const names = new Set((listed?.result?.tools || []).map((tool) => tool.name));

  async function callReadTool(name, args) {
    if (!["list_assets", "get_candles"].includes(name) || !names.has(name)) {
      throw new Error("La herramienta de lectura solicitada no está disponible.");
    }
    const response = await request({
      jsonrpc: "2.0",
      id: name === "list_assets" ? 3 : 4,
      method: "tools/call",
      params: { name, arguments: args }
    });
    if (response?.error) throw new Error(response.error.message || "Falló la consulta de IQ Option.");
    return parseToolResult(response?.result);
  }

  return action(callReadTool);
}

const ASSET_CACHE_TTL_MS = 15000;
const assetCache = new Map();

export async function getIqAssets(market = "turbo-options") {
  const cached = assetCache.get(market);
  if (cached && Date.now() - cached.at < ASSET_CACHE_TTL_MS) return cached.assets.map(asset => ({...asset}));
  const assets = await withMcp(market, async (callReadTool) => {
    const data = await callReadTool("list_assets", { only_enabled: true });
    if (!Array.isArray(data.assets)) throw new Error("IQ Option no devolvió la lista de activos.");
    return data.assets.filter((asset) => asset && Number.isInteger(asset.asset_id) && typeof asset.name === "string");
  });
  assetCache.set(market, {at:Date.now(),assets});
  return assets.map(asset => ({...asset}));
}

async function getIqCandleData(market, assetId, timeframe = "M1") {
  const sizes = { S15: 15, S30: 30, M1: 60, M2: 120, M5: 300, M15: 900, M30: 1800, H1: 3600 };
  const size = sizes[timeframe];
  if (!size) throw new Error("Temporalidad no permitida.");
  return withMcp(market, async (callReadTool) => {
    const data = await callReadTool("get_candles", { asset_id: assetId, size, count: timeframe === "M1" ? 250 : 100 });
    if (!Array.isArray(data.candles)) throw new Error("IQ Option no devolvió velas.");
    const now = Date.now();
    const byCloseTime = new Map();
    let liveCandle = null;
    for (const candle of data.candles) {
      const fromAt = Date.parse(candle.from);
      const closeAt = Date.parse(candle.to);
      const open = Number(candle.open);
      const close = Number(candle.close);
      const high = Number(candle.max);
      const low = Number(candle.min);
      if (!Number.isFinite(fromAt) || !Number.isFinite(closeAt) ||
          closeAt <= fromAt || ![open, close, high, low].every(Number.isFinite) ||
          open <= 0 || close <= 0 || low <= 0 ||
          high < Math.max(open, close) || low > Math.min(open, close)) continue;
      const normalized = {
        open, close, high, low,
        timestamp: candle.from,
        from: candle.from,
        to: candle.to,
        _fromAt: fromAt,
        _closeAt: closeAt
      };
      // Separa la vela que está formándose de las velas ya cerradas.
      if (fromAt <= now + 1000 && closeAt > now - 1500) {
        if (!liveCandle || fromAt > liveCandle._fromAt) liveCandle = normalized;
        continue;
      }
      if (closeAt <= now - 1500) byCloseTime.set(closeAt, normalized);
    }
    const closed = [...byCloseTime.values()].sort((a, b) => a._closeAt - b._closeAt);
    if (closed.length < 22) throw new Error("IQ Option no devolvió 22 velas cerradas, válidas y ordenables.");
    const candles = closed.map(({ _fromAt, _closeAt, ...candle }) => candle);
    if (liveCandle) {
      const { _fromAt, _closeAt, ...cleanLive } = liveCandle;
      liveCandle = cleanLive;
    }
    return { candles, liveCandle };
  });
}

export async function getIqCandles(market, assetId, timeframe = "M1") {
  return (await getIqCandleData(market, assetId, timeframe)).candles;
}

export async function getIqCandlesWithLive(market, assetId, timeframe = "M1") {
  return getIqCandleData(market, assetId, timeframe);
}
export const IQ_OPTION_MARKETS = Object.keys(SERVER_URLS);
