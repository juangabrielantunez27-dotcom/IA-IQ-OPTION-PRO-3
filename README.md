# IA-IQ-OPTION-PRO-3

Panel web de análisis de señales para IQ Option.

## Parámetros acordados
- Temporalidades disponibles: M1, M5 y M15.
- Duración de operación prevista: 1 minuto.
- Indicadores: EMA 9, EMA 21 y RSI 14.
- CALL: EMA 9 por encima de EMA 21 y RSI por encima de 50, con confirmación de los indicadores.
- PUT: EMA 9 por debajo de EMA 21 y RSI por debajo de 50, con confirmación de los indicadores.
- Confianza mínima estimada: 90%.
- Activos: pares normales; excluir OTC.
- No se estableció un máximo diario de señales.
- Monto de operación configurable.
- Modos manual y automático fueron mencionados; cualquier modo automático queda deshabilitado hasta completar pruebas y controles de seguridad.
- Aprendizaje de resultados WIN/LOSS. No cambiar las reglas de estrategia sin autorización expresa.
- Telegram es el único canal elegido para señales y avisos.
- Funcionamiento previsto 24/7 cuando el mercado esté abierto.
- Límites diarios de ganancia y pérdida configurables; al alcanzar un límite, detenerse y reanudar únicamente con autorización.

## Estado de esta primera versión
- Interfaz web adaptable a móvil y escritorio.
- Selector de temporalidad M1, M5 y M15.
- Indicadores EMA 9, EMA 21 y RSI 14 preparados para cálculo.
- Registro local de resultados WIN/LOSS.
- Importación local de velas CSV con validación de cierres y, si existe, orden cronológico de las fechas.
- Motor de cálculo separado en `engine.js`, con pruebas automáticas para EMA, RSI, validación CSV y condiciones de análisis.
- GitHub Actions ejecuta `npm test` en cada cambio y solicitud de integración.
- Señales preliminares basadas en tendencia, RSI y cierre respecto a EMA 9; alineación técnica no equivale a probabilidad de acierto.
- La conexión de cotizaciones usa provisionalmente el endpoint de gráficos de Yahoo Finance, que no es una API oficial ni una fuente de datos licenciada/garantizada. Puede cambiar, limitar solicitudes o no entregar datos.
- No se generan señales reales mientras no haya datos de mercado verificables.

## Reglas de seguridad
- No inventar cotizaciones ni señales.
- No ejecutar operaciones reales desde esta versión.
- Probar primero en demo.
- No solicitar ni almacenar contraseñas de IQ Option.
- Los tokens de Telegram, cuando se integre, deberán guardarse como secretos del entorno y nunca en el repositorio.
- El registro de resultados no modifica las reglas por sí solo.

## Ejecutar localmente
Abrir `index.html` en un navegador. Para pruebas de módulos JavaScript, servir el directorio con un servidor estático local.

> Esta primera versión es una interfaz en modo demo; no es todavía un bot conectado a IQ Option ni debe usarse como recomendación de inversión.
## Conexión de cotizaciones (preparada)
- El servidor incorpora `/api/candles`, que consulta velas Forex de Twelve Data sin exponer la clave al navegador.
- Solo permite pares Forex incluidos en una lista autorizada y temporalidades M1, M5 y M15.
- El endpoint descarta velas que todavía no hayan cerrado y entrega cierres cronológicos para el análisis.
- Para habilitarlo en Vercel, crear una cuenta/API key en Twelve Data y agregar en Vercel → Settings → Environment Variables la variable `TWELVE_DATA_API_KEY`. No pegar la clave en el chat ni guardarla en GitHub.
- Después de guardar la variable, volver a desplegar el proyecto. El botón “Actualizar cotizaciones” consultará la fuente.
- El acceso, la latencia, los símbolos habilitados y los derechos de uso dependen del plan contratado con Twelve Data. La fuente externa no replica necesariamente el precio exacto de IQ Option.
