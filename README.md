# IA-IQ-OPTION-PRO-3

Bot de Telegram para análisis técnico a pedido con datos directos de IQ Option. No abre, cierra ni modifica operaciones.

## Conexión IQ Option
- Usa el token de integración oficial guardado en Vercel como variable de entorno `IQOPTION_MCP_TOKEN`.
- Se conecta por MCP Streamable HTTP a `binary-options`, `turbo-options` y `blitz-options`.
- La integración consulta `list_assets` y `get_candles`; la aplicación mantiene una lista permitida de herramientas de solo lectura.
- No se llaman `place_trade`, `sell_position`, `rollover_position` ni ninguna otra herramienta que opere o modifique posiciones.
- El token debe mantenerse sin permisos de operación. Nunca incluirlo en GitHub, logs o conversaciones.

## Instrumentos
- La lista de activos se consulta en tiempo real a IQ Option; no se usan listas fijas para decidir disponibilidad.
- Incluye los activos que IQ Option devuelva para Forex, OTC, metales, energía, criptomonedas, acciones e índices, según el mercado de opciones seleccionado y la disponibilidad de la cuenta.
- El análisis por defecto usa Turbo. Si el activo no existe allí, se busca en Binarias y luego en Blitz.
- El vencimiento se obtiene de los horarios reales que devuelve IQ Option para ese activo. Los mercados no comparten necesariamente la misma duración; no se fuerza un vencimiento de un minuto cuando la plataforma no lo ofrece.

## Comandos Telegram
- `/start`, `/ayuda`: instrucciones.
- `/senal EUR/USD`: señal a pedido en Turbo; si el activo no está allí, se busca en Binarias y Blitz.
- `/senal Gold`, `/senal Bitcoin`, `/senal USD/ZAR-OTC`: ejemplos de activos.
- `/senal EUR/USD binary`: seleccionar opciones binarias clásicas.
- `/senal EUR/USD blitz`: seleccionar Blitz.
- `/activos`: activos habilitados para Turbo.
- `/activos binary`, `/activos blitz`: activos de esos mercados.
- `/senales`: revisar una selección de activos en M1.

## Análisis
- Ventanas de análisis seleccionables: 15 segundos, 30 segundos, 1 minuto y 2 minutos.
- El gráfico y la vela objetivo permanecen en M1; la ventana elegida controla los datos usados para estimar la próxima vela M1.
- Indicadores: EMA 9, EMA 21, RSI 14 y momentum reciente.
- El puntaje técnico 0–100 mide alineación de indicadores; no es una probabilidad de ganar.
- Solo se analizan velas cerradas y recientes. Si los datos faltan, están demorados o el activo no está habilitado, el bot no inventa una señal.
- El vencimiento mostrado corresponde al próximo vencimiento real comunicado por IQ Option para el activo.

## Variables de entorno en Vercel
- `IQOPTION_MCP_TOKEN`: token oficial de integración de IQ Option.
- `TELEGRAM_BOT_TOKEN`: token del bot de Telegram.
- `TELEGRAM_CHAT_ID`: chat autorizado para recibir comandos.

## Pruebas
- Ejecutar `npm test` para validar las pruebas disponibles del motor.


## Robot web y extensión Chrome
- La extensión Chrome 1.2.6 muestra únicamente el robot flotante dentro de IQ Option o permite abrirlo en una pestaña.
- Se retiraron el marco de captura visual, el proceso de captura y el endpoint de análisis por imagen.
- El robot consulta velas cerradas de M1 y confirma el contexto con M5/M15 antes de habilitar señales.
- Los filtros de calidad usan EMA 20/50, +DI/-DI, ADX y ATR con suavizado de Wilder (14), además del control antifalsas rupturas.
- La puntuación técnica no es una probabilidad de ganar. Las señales son informativas y nunca ejecutan operaciones.

## Validación automática
- GitHub Actions ejecuta `npm test` y comprobaciones de sintaxis JavaScript al actualizar la rama principal o una solicitud de cambios.
