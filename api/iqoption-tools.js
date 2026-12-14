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

async function inspectServer(url, token) {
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

  const readTools = tools.filter((tool) => ["list_assets", "get_candles", "get_capabilities"].includes(tool.name));
  const assetsTool = readTools.find((tool) => tool.name === "list_assets");
  let assets = null;
  let assetsError = null;

  if (assetsTool) {
    const called = await mcpRequest(url, token, sessionId, {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "list_assets", arguments: { only_enabled: true } }
    });
    if (called.result?.error) {
      assetsError = called.result.error.message || "No se pudo listar activos.";
    } else {
      const result = called.result?.result;
      if (result?.isError) {
        assetsError = (result.content || []).map((item) => item.text || "").join(" ").slice(0, 500);
      } else {
        assets = result;
      }
    }
  }

  return {
    tools: readTools.map((tool) => ({
      name: tool.name,
      description: tool.description || "",
      inputSchema: tool.inputSchema || {}
    })),
    assets,
    assetsError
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
    try {
      return { market, ok: true, ...(await inspectServer(url, token)) };
    } catch (error) {
      return { market, ok: false, error: error.message || "No se pudo consultar el servidor." };
    }
  }));

  return res.status(200).json({
    source: "IQ Option MCP: solo se consultaron herramientas de lectura; no se llamó ninguna herramienta de trading.",
    results
  });
}
