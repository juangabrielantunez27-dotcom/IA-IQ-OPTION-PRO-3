const SERVERS = {
  "binary-options": "https://binary-options.mcp.iqoption.com",
  "blitz-options": "https://blitz-options.mcp.iqoption.com",
  "turbo-options": "https://turbo-options.mcp.iqoption.com"
};

function parseMcpResponse(text, contentType) {
  if (contentType.includes("text/event-stream")) {
    for (const message of text.split(/\r?\n\r?\n/)) {
      const data = message.split(/\r?\n/).find((line) => line.startsWith("data:"));
      if (data) {
        try { return JSON.parse(data.slice(5).trim()); } catch {}
      }
    }
    throw new Error("IQ Option devolvió un evento MCP sin resultado JSON.");
  }
  return JSON.parse(text);
}

async function mcpRequest(url, token, sessionId, payload) {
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
  const nextSession = response.headers.get("mcp-session-id") || sessionId;
  const body = await response.text();
  if (!response.ok) {
    throw new Error("Servidor MCP respondió HTTP " + response.status + (body ? ": " + body.slice(0, 240) : ""));
  }
  return {
    result: body.trim() ? parseMcpResponse(body, response.headers.get("content-type") || "") : null,
    sessionId: nextSession
  };
}

async function inspectServer(url, token, market) {
  const initialized = await mcpRequest(url, token, null, {
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "ia-iq-option-pro-3-readonly", version: "1.0.0" }
    }
  });
  const sessionId = initialized.sessionId;
  if (initialized.result?.error) throw new Error(initialized.result.error.message || "Falló initialize MCP.");

  await mcpRequest(url, token, sessionId, {
    jsonrpc: "2.0",
    method: "notifications/initialized"
  });

  const listed = await mcpRequest(url, token, sessionId, {
    jsonrpc: "2.0",
    id: 2,
    method: "tools/list",
    params: {}
  });
  if (listed.result?.error) throw new Error(listed.result.error.message || "Falló tools/list MCP.");
  const tools = listed.result?.result?.tools;
  if (!Array.isArray(tools)) throw new Error("La respuesta MCP no contiene una lista de herramientas.");

  const names = new Set(tools.map((tool) => tool.name));
  if (!names.has("list_assets") || !names.has("get_candles")) {
    throw new Error("El servidor no ofrece list_assets y get_candles.");
  }

  const called = await mcpRequest(url, token, sessionId, {
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: { name: "list_assets", arguments: { only_enabled: true } }
  });
  if (called.result?.error) throw new Error(called.result.error.message || "Falló list_assets.");
  const assetResult = called.result?.result;
  if (assetResult?.isError) throw new Error((assetResult.content || []).map((item) => item.text || "").join(" ").slice(0, 500));
  const textContent = (assetResult?.content || []).find((item) => item.type === "text")?.text;
  if (!textContent) throw new Error("list_assets no devolvió activos en formato de texto.");
  const parsedAssets = JSON.parse(textContent);
  const assets = Array.isArray(parsedAssets.assets) ? parsedAssets.assets : [];

  let sampleCandles = null;
  let candlesError = null;
  if (market === "binary-options") {
    const sample = assets.find((asset) => asset.name === "EUR/USD");
    if (sample) {
      const candleCall = await mcpRequest(url, token, sessionId, {
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: { name: "get_candles", arguments: { asset_id: sample.asset_id, size: 60, count: 25 } }
      });
      if (candleCall.result?.error) candlesError = candleCall.result.error.message;
      else if (candleCall.result?.result?.isError) {
        candlesError = (candleCall.result.result.content || []).map((item) => item.text || "").join(" ").slice(0, 500);
      } else sampleCandles = candleCall.result?.result;
    }
  }

  return {
    readTools: tools.filter((tool) => ["list_assets", "get_candles", "get_capabilities"].includes(tool.name)).map((tool) => tool.name),
    assetCount: assets.length,
    assets: assets.map((asset) => ({
      asset_id: asset.asset_id,
      name: asset.name,
      is_open: asset.is_open,
      expirations: asset.expirations,
      profit_percent: asset.profit_percent
    })),
    sampleCandles,
    candlesError
  };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Método no permitido." });
  }
  const token = process.env.IQOPTION_MCP_TOKEN;
  if (!token) return res.status(503).json({ error: "Falta la variable IQOPTION_MCP_TOKEN." });

  const results = await Promise.all(Object.entries(SERVERS).map(async ([market, url]) => {
    try { return { market, ok: true, ...(await inspectServer(url, token, market)) }; }
    catch (error) { return { market, ok: false, error: error.message || "No se pudo consultar el servidor." }; }
  }));

  return res.status(200).json({
    source: "IQ Option MCP: solo herramientas de lectura; no se llamó ninguna herramienta de trading.",
    results
  });
}
