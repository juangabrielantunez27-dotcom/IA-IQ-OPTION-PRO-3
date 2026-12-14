# IA-IQ-OPTION-PRO-3

Bot de Telegram y panel de análisis técnico en modo informativo. El bot responde únicamente cuando el usuario solicita un análisis; no ejecuta operaciones.

## Instrumentos y análisis
- 10 pares Forex regulares registrados en la configuración.
- 14 nombres OTC registrados en la biblioteca local de `iqoptionapi`.
- Comandos Telegram: `/start`, `/ayuda`, `/activos`, `/senales`, `/senal EUR/USD` y `/senal EUR/USD-OTC`.
- Temporalidad de señales: M1.
- Indicadores: EMA 9, EMA 21, RSI 14 y momentum reciente.
- El puntaje técnico 0–100 mide alineación de indicadores; no es una probabilidad de ganar.

## Estado de la conexión
- El endpoint `/api/candles` está cerrado de forma segura y devuelve HTTP 503 hasta que exista una conexión directa, verificada y de solo lectura con IQ Option.
- No se utilizan Twelve Data, Yahoo Finance ni otros proveedores como sustitutos.
- Los nombres OTC encontrados en constantes locales no demuestran que un instrumento esté abierto o disponible en tiempo real.
- La biblioteca `iqoptionapi` examinada es comunitaria y no oficial. Su autenticación y estabilidad no están garantizadas. No introducir credenciales en el repositorio ni en conversaciones.
- El despliegue serverless de Vercel no mantiene por sí solo una conexión WebSocket Python permanente. La arquitectura de conexión debe resolverse antes de habilitar señales.

## Seguridad
- No hay métodos de compra, venta, apertura, cierre o cancelación de operaciones en el flujo de señales.
- No solicitar ni almacenar contraseñas, códigos de verificación, cookies o tokens de sesión de IQ Option.
- No guardar claves ni tokens en el repositorio.
- Las señales son informativas, no garantizan resultados ni constituyen asesoramiento financiero.

## Pruebas
- Ejecutar `npm test` para validar las pruebas disponibles del motor.
