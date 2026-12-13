# IA-IQ-OPTION-PRO-3

Panel web de análisis de señales para IQ Option.

## Primera etapa
- Interfaz web adaptable a móvil y escritorio.
- Temporalidades previstas: M1, M5 y M15.
- Indicadores: EMA 9, EMA 21 y RSI 14.
- Señales previstas: CALL, PUT y ESPERAR.
- Análisis únicamente con velas cerradas.
- Umbral de confianza mínimo previsto: 90%.
- Registro de resultados WIN/LOSS y estadísticas locales.
- Telegram será el único canal de alertas y control cuando se integre.

## Reglas importantes
- No inventar cotizaciones ni señales.
- No ejecutar operaciones automáticamente: el usuario decide y opera manualmente.
- El registro de resultados no cambia las reglas de entrada sin autorización expresa.
- Incorporar límites diarios de ganancias y pérdidas antes de habilitar alertas operativas.
- La conexión a una fuente de datos autorizada y a Telegram todavía está pendiente.

## Ejecutar localmente
Abrir `index.html` en un navegador. Para usar los módulos JavaScript en pruebas, servir el directorio con un servidor estático local.

> Esta primera versión es una estructura de interfaz en modo demo; no es un bot conectado a IQ Option y no debe usarse para tomar decisiones de inversión.