const VOICE_ID = "1MxuWc12WPRxDkgfT3kj"; // Efrayn · Spanish animated character voice

export const config = { maxDuration: 30 };

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Método no permitido." });
  }

  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      error: "Falta configurar ELEVENLABS_API_KEY en Vercel para activar la voz Efrayn."
    });
  }

  const text = String(req.body?.text || "").trim();
  if (!text || text.length > 700) {
    return res.status(400).json({ error: "El texto debe tener entre 1 y 700 caracteres." });
  }

  try {
    const response = await fetch(
      "https://api.elevenlabs.io/v1/text-to-speech/" + VOICE_ID + "?output_format=mp3_44100_128",
      {
        method: "POST",
        headers: {
          "xi-api-key": apiKey,
          "Content-Type": "application/json",
          "Accept": "audio/mpeg"
        },
        body: JSON.stringify({
          text,
          model_id: "eleven_multilingual_v2",
          voice_settings: {
            stability: 0.28,
            similarity_boost: 0.78,
            style: 0.82,
            use_speaker_boost: true
          }
        }),
        signal: AbortSignal.timeout(25000)
      }
    );

    if (!response.ok) {
      const detail = await response.text();
      console.error("ElevenLabs TTS error:", response.status, detail.slice(0, 500));
      return res.status(502).json({
        error: response.status === 401 || response.status === 403
          ? "ElevenLabs rechazó la clave o no tiene acceso a esta voz."
          : "ElevenLabs no pudo generar el audio. Probá nuevamente."
      });
    }

    const audio = Buffer.from(await response.arrayBuffer());
    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Content-Length", String(audio.length));
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).send(audio);
  } catch (error) {
    console.error("ElevenLabs TTS request failed:", error);
    return res.status(502).json({ error: "No se pudo conectar con ElevenLabs." });
  }
}
