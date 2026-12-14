export const config = { maxDuration: 30 };

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Método no permitido." });
  }
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return res.status(503).json({ error: "El escáner visual ya recibió la captura, pero falta configurar OPENAI_API_KEY en Vercel para activar el reconocimiento inteligente." });
  const image = String(req.body?.image || "");
  if (!/^data:image\/(png|jpeg|webp);base64,/.test(image) || image.length > 5_500_000) {
    return res.status(400).json({ error: "La captura no es válida o supera el tamaño permitido." });
  }
  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0.1,
        max_tokens: 500,
        messages: [
          { role: "system", content: "Sos un asistente que describe capturas de gráficos financieros. Analizá solo lo claramente visible: dirección/cuerpo de velas, mechas, secuencia, posibles patrones y límites de legibilidad. No inventes precios, temporalidad, indicadores ni datos ausentes. No afirmes que conocés el futuro. Si la captura es insuficiente o borrosa, respondé ESPERAR y explicá por qué. No recomiendes ejecutar operaciones ni des porcentajes de probabilidad. Diferenciá observación visual de confirmación técnica." },
          { role: "user", content: [{type:"text",text:"Examiná esta zona seleccionada del gráfico. Devolvé: LECTURA VISUAL, PATRONES VISIBLES, POSIBLE SESGO (ALCISTA/BAJISTA/NEUTRAL/NO LEGIBLE), ALERTAS y CONCLUSIÓN (si no hay evidencia suficiente, ESPERAR). Aclarà que es una lectura visual de una captura, no datos tick a tick."},{type:"image_url",image_url:{url:image,detail:"high"}}] }
        ]
      })
    });
    const data = await response.json();
    if (!response.ok) {
      console.error("Visual scan provider error:", response.status, data?.error?.message);
      return res.status(502).json({ error: "El servicio de análisis visual no respondió correctamente. Probá nuevamente." });
    }
    const result = data.choices?.[0]?.message?.content?.trim();
    if (!result) return res.status(502).json({ error: "No se recibió una lectura visual." });
    return res.status(200).json({ result, source: "captura visual seleccionada" });
  } catch (error) {
    console.error("Visual scan failed:", error);
    return res.status(502).json({ error: "No se pudo completar el análisis visual." });
  }
}
