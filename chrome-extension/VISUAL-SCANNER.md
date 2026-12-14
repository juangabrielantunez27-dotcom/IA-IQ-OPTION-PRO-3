# Escáner visual de velas (Chrome)

- Actualiza la extensión a Manifest V3 1.2.0.
- Desde el popup de Chrome, usar **Iniciar escáner visual** en una pestaña de IQ Option.
- Mover el marco verde sobre la zona del gráfico y ajustar el tamaño desde la esquina inferior derecha.
- Pulsar **ESCANEAR ESTA ZONA**. La extensión captura la pestaña visible, recorta la zona seleccionada y la envía al panel IA PRO.
- El backend `/api/visual-scan` usa la variable de entorno `OPENAI_API_KEY` para analizar la imagen. Si falta, devuelve un aviso y no simula un análisis.
- La lectura es una interpretación visual de una captura puntual; no es lectura de ticks ni sustituye las velas de mercado verificadas.
- La captura se procesa por el endpoint del proyecto y no se guarda en el historial.

Después de instalar esta versión, hay que recargar la extensión desde `chrome://extensions` y actualizar la pestaña de IQ Option.
