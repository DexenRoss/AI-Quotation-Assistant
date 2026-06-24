# Bot de precotizaciones con Gmail, Google Sheets y OpenAI

Automatización en Google Apps Script para asistir en la respuesta de solicitudes de cotización recibidas por correo. El sistema lee hilos etiquetados en Gmail, extrae datos técnicos con OpenAI, consulta un catálogo en Google Sheets y genera un borrador de respuesta dentro del mismo hilo.

> El bot no envía correos automáticamente. Solo crea borradores para revisión humana.

## Objetivo

Reducir el trabajo manual al responder solicitudes de cotización, manteniendo reglas de seguridad: no inventar precios, no cotizar servicios fuera de catálogo y mandar a revisión humana los casos ambiguos.

## Flujo general

```text
Gmail etiqueta "Cotizar"
        ↓
Google Apps Script
        ↓
Extracción estructurada con OpenAI
        ↓
Búsqueda y validación contra catálogo en Google Sheets
        ↓
Cálculo de precotización: subtotal, IVA y total
        ↓
Generación de borrador en Gmail
        ↓
Revisión humana antes de enviar
```

## Funcionalidades principales

- Procesa hilos de Gmail con la etiqueta `Cotizar`.
- Extrae datos técnicos desde el cuerpo del correo.
- Clasifica solicitudes como cotización, seguimiento, duda técnica u otro.
- Busca coincidencias en una hoja de catálogo normalizada.
- Calcula precios únicamente desde el catálogo.
- Soporta reglas de precio diferenciadas, por ejemplo precio institucional.
- Genera borradores de respuesta en Gmail sin enviarlos.
- Etiqueta hilos procesados, en revisión humana, con error o en proceso.
- Incluye pruebas manuales para validar extracción, matching, precotización y flujo Gmail.

## Reglas de seguridad del bot

El sistema sigue estas reglas:

- OpenAI solo extrae y humaniza texto; no define precios.
- Los precios salen exclusivamente de Google Sheets.
- Si falta información crítica, el bot pide aclaración.
- Si el servicio no está en catálogo, se genera respuesta de no disponibilidad o revisión humana.
- Si hay ambigüedad, se etiqueta para revisión humana.
- El correo queda como borrador; una persona debe revisarlo antes de enviarlo.

## Estructura del proyecto

```text
scripts/
├── quote_engine.gs                  # Lectura del catálogo, búsqueda y cálculo base
├── openai_extraction_and_matching.gs # Extracción con OpenAI, reglas y matching avanzado
├── prequote_engine.gs                # Desglose de precotización, IVA y precios por cliente
└── gmail_drafts_flow.gs              # Flujo Gmail → borrador, etiquetas y validaciones

docs/
└── sample_catalog.csv                # Catálogo ficticio de ejemplo

.env.example                         # Variables de ejemplo; no contiene secretos reales
appsscript.json.example              # Manifiesto de Apps Script de referencia
.gitignore                           # Exclusiones recomendadas
```

## Requisitos

- Cuenta de Google con acceso a Gmail, Google Sheets y Apps Script.
- API key de OpenAI configurada en Script Properties.
- Hoja de Google Sheets con el catálogo normalizado.
- Etiqueta de Gmail llamada `Cotizar`.

## Configuración

### 1. Crear la hoja de catálogo

Crea una hoja de Google Sheets con el nombre:

```text
Cotizacion_normalizada
```

Columnas sugeridas:

```text
servicio
aliases
tipo_solicitud
plataforma
categoria
notas
datos_minimos
costo_unam
costo_unitario_antes_iva
iva
total_con_iva
requiere_revision
activo
```

El archivo `docs/sample_catalog.csv` contiene datos ficticios para probar la estructura. No uses precios reales en repositorios públicos si el catálogo es privado.

### 2. Crear el proyecto en Apps Script

Crea un proyecto de Google Apps Script vinculado al Google Sheet del catálogo y copia los archivos de la carpeta `scripts/`.

Orden recomendado de archivos:

1. `quote_engine.gs`
2. `openai_extraction_and_matching.gs`
3. `prequote_engine.gs`
4. `gmail_drafts_flow.gs`

### 3. Configurar Script Properties

En Apps Script, ve a:

```text
Project Settings → Script Properties
```

Agrega:

```text
OPENAI_API_KEY = tu_api_key_de_openai
```

No guardes esta llave dentro del código ni en GitHub.

### 4. Crear etiquetas de Gmail

El flujo usa estas etiquetas:

```text
Cotizar
Cotizacion/Procesado
Cotizacion/RevisionHumana
Cotizacion/Error
Cotizacion/Procesando
```

Si no existen algunas etiquetas de salida, el script puede crearlas durante el flujo.

## Uso

Para probar manualmente el flujo completo desde Apps Script:

```js
processQuoteInboxBatch();
```

Esto procesa hasta 5 hilos con la etiqueta `Cotizar`, genera borradores cuando aplica y mueve los hilos a etiquetas de estado.

También puedes probar partes específicas:

```js
runSprint3DryRunCotizar();
runSprint3ProcessOneCotizarThread();
runSprint3_1HumanizeSafeResponse();
runSprint3_2SenderNameExtraction();
runSprint3_3BatchSummary();
```

## Datos que no deben subirse al repositorio

Este repositorio no debe incluir:

- API keys de OpenAI.
- Tokens OAuth.
- Archivos `credentials.json`, `token.json` o service accounts.
- `.clasp.json` real.
- Catálogos reales de precios si son privados.
- Correos reales de clientes.
- Nombres, teléfonos, instituciones o datos personales reales.
- Logs de ejecución con contenido de correos.
- Exportaciones o respaldos de Google Sheets reales.

## Estado del proyecto

El proyecto está en versión funcional para pruebas controladas. Está diseñado como asistente de precotización y no como sistema de envío automático. Toda respuesta generada debe revisarse antes de enviarse al cliente.

## Tecnologías

- Google Apps Script
- GmailApp
- SpreadsheetApp
- OpenAI Chat Completions API
- Google Sheets

## Aviso

Este proyecto es una versión sanitizada para portafolio y documentación técnica. La información sensible, credenciales, catálogos reales y correos reales deben mantenerse fuera del repositorio.
