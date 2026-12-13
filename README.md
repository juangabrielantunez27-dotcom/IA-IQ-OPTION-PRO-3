# IA-IQ-OPTION-PRO-3

Panel web de análisis técnico en modo demo para IQ Option. Esta versión no se conecta a la cuenta de IQ Option ni ejecuta operaciones.

## Parámetros de análisis
- Temporalidades disponibles: M1, M5 y M15.
- Indicadores: EMA 9, EMA 21 y RSI 14.
- CALL: EMA 9 por encima de EMA 21, RSI por encima de 50 y último cierre por encima de EMA 9.
- PUT: EMA 9 por debajo de EMA 21, RSI por debajo de 50 y último cierre por debajo de EMA 9.
- Pares Forex normales incluidos en la lista permitida; no se incluyen símbolos OTC.
- La alineación técnica de 90/100 indica que se cumplen las condiciones configuradas. **No significa 90% de probabilidad de ganar.**
- No cambiar las reglas de estrategia sin autorización expresa.

## Estado actual
- Interfaz web adaptable a móvil y escritorio.
- Motor de cálculo separado en `engine.js`.
- Registro WIN/LOSS guardado localmente en el navegador.
- Importación local de velas CSV con validación.
- Pruebas automáticas del motor mediante `npm test` y GitHub Actions.
- Endpoint `/api/candles` preparado para consultar datos Forex de Yahoo Finance.
- La fuente Yahoo Finance utilizada es pública y no oficial; no ofrece garantía de disponibilidad, precisión, latencia ni equivalencia con los precios de IQ Option.
- El endpoint descarta velas que no hayan cerrado y rechaza cotizaciones demasiado antiguas. Si el mercado está cerrado o no hay datos recientes, no debe mostrar una señal.
- La conexión externa está implementada, pero debe validarse durante una sesión de mercado abierta antes de considerar confiables las cotizaciones.

## Seguridad y límites
- No inventar cotizaciones ni señales.
- No ejecutar operaciones reales desde esta versión.
- Probar primero en una cuenta demo y comparar los precios con IQ Option.
- No solicitar ni almacenar contraseñas de IQ Option.
- No guardar claves API ni tokens en el repositorio.
- Una alineación de indicadores no es una tasa de acierto ni una recomendación de inversión.
- El registro de resultados no modifica las reglas automáticamente.

## Funciones todavía pendientes
- Integración de alertas y controles por Telegram.
- Almacenamiento persistente de resultados fuera del navegador.
- Límites diarios de ganancias/pérdidas y pausa con autorización para reanudar.
- Pruebas de funcionamiento continuado.
- Cualquier automatización de operaciones permanece deshabilitada hasta completar pruebas, controles y autorización expresa.

## Ejecutar localmente
Abrir `index.html` para revisar la interfaz. Para probar los módulos JavaScript, usar un servidor local compatible con módulos ES y ejecutar `npm test`.
