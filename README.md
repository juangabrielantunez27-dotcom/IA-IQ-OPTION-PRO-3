# IA-IQ-OPTION-PRO-3

Panel web de análisis técnico en modo demo. Esta versión no se conecta a la cuenta de IQ Option ni ejecuta operaciones.

## Análisis disponible
- 10 pares Forex normales: EUR/USD, GBP/USD, USD/JPY, USD/CHF, AUD/USD, USD/CAD, NZD/USD, EUR/GBP, EUR/JPY y GBP/JPY.
- Temporalidades del panel: M1, M5 y M15.
- Indicadores: EMA 9, EMA 21 y RSI 14.
- Alertas automáticas por Telegram para los 10 pares en M1, revisados aproximadamente cada 5 minutos por GitHub Actions.
- Comandos Telegram: /start, /ayuda, /activos, /senal y /senal EUR/USD (se puede reemplazar por otro par de la lista).
- Las alertas automáticas solo envían señales CALL/PUT cuando se cumplen todas las condiciones configuradas; no envían un mensaje de "sin señal" cada cinco minutos.
- La alineación técnica 90/100 indica que se cumplen las condiciones configuradas. No significa 90% de probabilidad de ganar.

## Datos y límites
- Las cotizaciones provienen de Yahoo Finance público y no oficial. Pueden retrasarse, faltar o diferir de los precios de IQ Option.
- El sistema descarta velas que no hayan cerrado y rechaza datos demasiado antiguos.
- No hay integración OTC gratuita confirmada. Los activos OTC no se deben simular usando precios Forex normales.
- GitHub Actions puede retrasar las revisiones programadas; el intervalo de cinco minutos es aproximado.
- Se debe comparar cualquier dato con IQ Option antes de usarlo para práctica.

## Seguridad
- No ejecutar operaciones reales desde esta versión.
- No solicitar ni almacenar contraseñas de IQ Option.
- No guardar claves API ni tokens en el repositorio.
- Las señales son informativas, no garantizan resultados ni constituyen asesoramiento financiero.
- El registro de resultados local no modifica las reglas automáticamente.

## Pruebas
- Ejecutar `npm test` para validar el motor de indicadores.
