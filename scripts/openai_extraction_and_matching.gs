/**
 * Sprint 2D: extraccion estructurada + matching general contra catalogo UUSMB.
 *
 * No usa Gmail, no envia correos y no crea borradores.
 * La IA solo extrae datos; los servicios y precios salen exclusivamente del catalogo.
 *
 * Modelo:
 * - Si ya existe OPENAI_MODEL en otro archivo, este script lo usa.
 * - Si no existe, usa SPRINT2C_DEFAULT_OPENAI_MODEL.
 * Cambia aqui el fallback si tu cuenta requiere otro modelo.
 */
const OPENAI_MODEL = "gpt-4o-mini";
const OPENAI_CHAT_COMPLETIONS_URL = 'https://api.openai.com/v1/chat/completions';

var QUOTE_REQUEST_KEYS = [
  'tipo_solicitud',
  'servicio_mencionado',
  'query_servicio',
  'plataforma_mencionada',
  'numero_muestras',
  'replicas',
  'material',
  'tipo_muestra',
  'organismo',
  'requiere_extraccion',
  'profundidad_lecturas',
  'ciclos',
  'institucion_unam',
  'requiere_descuento_unam',
  'preguntas_adicionales',
  'datos_faltantes',
  'puede_cotizar',
  'tipo_respuesta_recomendada',
  'resumen_cliente'
];

var QUOTE_REQUEST_DEFAULTS = {
  tipo_solicitud: 'otro',
  servicio_mencionado: null,
  query_servicio: null,
  plataforma_mencionada: null,
  numero_muestras: null,
  replicas: null,
  material: null,
  tipo_muestra: null,
  organismo: null,
  requiere_extraccion: null,
  profundidad_lecturas: null,
  ciclos: null,
  institucion_unam: null,
  requiere_descuento_unam: null,
  preguntas_adicionales: [],
  datos_faltantes: [],
  puede_cotizar: false,
  tipo_respuesta_recomendada: 'otro',
  resumen_cliente: ''
};

var QUOTE_REQUEST_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: QUOTE_REQUEST_KEYS,
  properties: {
    tipo_solicitud: {
      type: 'string',
      enum: ['cotizacion', 'seguimiento', 'duda_tecnica', 'otro']
    },
    servicio_mencionado: {
      type: ['string', 'null']
    },
    query_servicio: {
      type: ['string', 'null']
    },
    plataforma_mencionada: {
      type: ['string', 'null']
    },
    numero_muestras: {
      type: ['number', 'null']
    },
    replicas: {
      type: ['number', 'null']
    },
    material: {
      type: ['string', 'null'],
      enum: ['ADN', 'RNA', 'ambos', 'desconocido', null]
    },
    tipo_muestra: {
      type: ['string', 'null']
    },
    organismo: {
      type: ['string', 'null']
    },
    requiere_extraccion: {
      type: ['boolean', 'null']
    },
    profundidad_lecturas: {
      type: ['string', 'null']
    },
    ciclos: {
      type: ['string', 'null']
    },
    institucion_unam: {
      type: ['boolean', 'null']
    },
    requiere_descuento_unam: {
      type: ['boolean', 'null']
    },
    preguntas_adicionales: {
      type: 'array',
      items: { type: 'string' }
    },
    datos_faltantes: {
      type: 'array',
      items: { type: 'string' }
    },
    puede_cotizar: {
      type: 'boolean'
    },
    tipo_respuesta_recomendada: {
      type: 'string',
      enum: [
        'cotizacion_directa',
        'previsualizacion',
        'solicitar_informacion',
        'seguimiento',
        'otro'
      ]
    },
    resumen_cliente: {
      type: 'string'
    }
  }
};

/**
 * Lee la API key de OpenAI desde Script Properties.
 *
 * Configuracion requerida:
 * Project Settings > Script properties > OPENAI_API_KEY.
 *
 * @return {string} API key configurada.
 */
function getOpenAIApiKey() {
  var apiKey = PropertiesService.getScriptProperties().getProperty('OPENAI_API_KEY');

  if (!apiKey) {
    throw new Error('Falta configurar OPENAI_API_KEY en PropertiesService.getScriptProperties().');
  }

  return apiKey;
}

/**
 * Extrae datos estructurados desde un texto simulado de correo.
 *
 * La respuesta se exige como JSON estricto con json_schema. La IA no calcula
 * precios, no elige precios y no inventa servicios.
 *
 * @param {string} emailText Texto del cliente.
 * @return {Object} Extraccion normalizada.
 */
function extractQuoteRequestWithOpenAI(emailText) {
  var apiKey = getOpenAIApiKey();
  var prompt = buildExtractionPrompt(emailText);
  var payload = {
    model: getSprint2COpenAIModel_(),
    temperature: 0,
    messages: [
      { role: 'system', content: prompt.system },
      { role: 'user', content: prompt.user }
    ],
    response_format: {
      type: 'json_schema',
      json_schema: {
        name: 'uusmb_quote_request_extraction_sprint2c',
        strict: true,
        schema: QUOTE_REQUEST_SCHEMA
      }
    }
  };

  var response;
  try {
    response = UrlFetchApp.fetch(OPENAI_CHAT_COMPLETIONS_URL, {
      method: 'post',
      contentType: 'application/json',
      headers: {
        Authorization: 'Bearer ' + apiKey
      },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });
  } catch (error) {
    Logger.log('Error al llamar OpenAI API: ' + error.message);
    throw error;
  }

  var statusCode = response.getResponseCode();
  var responseText = response.getContentText();

  if (statusCode < 200 || statusCode >= 300) {
    Logger.log('OpenAI API respondio HTTP ' + statusCode + ': ' + summarizeOpenAIError_(responseText));
    throw new Error('OpenAI API respondio HTTP ' + statusCode + '. Revisa el log para detalles.');
  }

  var responseJson;
  try {
    responseJson = JSON.parse(responseText);
  } catch (errorJsonResponse) {
    Logger.log('OpenAI API devolvio una respuesta HTTP valida, pero no es JSON parseable.');
    Logger.log(safeSnippet_(responseText));
    throw new Error('Respuesta invalida de OpenAI API: JSON de API no parseable.');
  }

  var content = extractChatCompletionContent_(responseJson);
  var extracted;
  try {
    extracted = JSON.parse(content);
  } catch (errorJsonContent) {
    Logger.log('OpenAI API devolvio contenido que no es JSON valido.');
    Logger.log(safeSnippet_(content));
    throw new Error('Respuesta invalida de OpenAI API: contenido no es JSON parseable.');
  }

  return validateExtractedQuoteRequest(extracted);
}

/**
 * Construye el prompt de extraccion para servicios UUSMB.
 *
 * query_servicio es una frase corta para buscar contra el catalogo. Debe
 * combinar servicio, tecnologia/plataforma, material y aplicacion si existen.
 *
 * @param {string} emailText Texto del cliente.
 * @return {Object} Mensajes system/user.
 */
function buildExtractionPrompt(emailText) {
  var systemPrompt = [
    'Eres un extractor de datos para solicitudes de servicios de la UUSMB.',
    'El contexto son servicios de secuenciacion masiva, Illumina, Nanopore y Bioinformatica.',
    'Tu unica tarea es extraer datos tecnicos desde el texto del cliente y devolver JSON estricto.',
    'No calcules precios. No elijas precios. No inventes servicios.',
    'El catalogo sera la unica fuente de servicios y precios en pasos posteriores.',
    'No infieras datos tecnicos criticos si el cliente no los menciona claramente.',
    'Si faltan datos, enumeralos en datos_faltantes.',
    'Distingue tipo_solicitud entre cotizacion, seguimiento, duda_tecnica u otro.',
    'Clasifica como seguimiento cuando el cliente haga preguntas sobre una cotizacion previa, costos ya enviados, descuentos, discrepancias entre opciones, numero de muestras en una cotizacion, o aclaraciones sobre una respuesta anterior.',
    'Si el texto contiene frases como "gracias por la cotizacion", "el costo incluye", "descuento UNAM", "por que una opcion", "menciona 3 muestras", "menciona 9 muestras", debe clasificarse como seguimiento.',
    'Para seguimiento: tipo_solicitud debe ser "seguimiento", puede_cotizar debe ser false, tipo_respuesta_recomendada debe ser "seguimiento", y query_servicio debe ser null.',
    'Si el cliente menciona análisis bioinformático, ensamblado, anotación, mapeo, variantes, expresión diferencial o pipeline, query_servicio NO debe ser null. Debe construir una query como:"analisis bioinformatico ensamblado anotacion"',
    'query_servicio debe ser una frase corta, limpia y util para buscar en el catalogo.',
    'query_servicio debe combinar: servicio solicitado, tecnologia/plataforma si se menciona, material ADN/RNA si se menciona, y aplicacion o tecnica mencionada.',
    'Ejemplos de query_servicio:',
    '- secuenciacion shotgun ADN Illumina',
    '- RNAseq RNA Illumina transcriptoma',
    '- amplicon 16S ADN Illumina',
    '- nanopore ADN lecturas largas',
    '- analisis bioinformatico ensamblado',
    'Si el servicio es demasiado ambiguo, query_servicio debe ser null.',
    'puede_cotizar debe indicar si hay informacion suficiente para que el sistema intente una previsualizacion util, no para calcular precios.',
    'puede_cotizar debe ser false si faltan datos tecnicos criticos.',
    'tipo_respuesta_recomendada debe ser cotizacion_directa, previsualizacion, solicitar_informacion, seguimiento u otro.',
    'Usa enums exactamente como se indican, sin acentos ni variantes.',
    'Devuelve exactamente las claves definidas por el esquema. No agregues texto fuera del JSON.'
  ].join('\n');

  var userPrompt = [
    'Extrae la informacion tecnica del siguiente texto de cliente.',
    '',
    'Reglas para datos_faltantes:',
    'Si el correo es ambiguo o general, incluye segun aplique:',
    '- si requiere extraccion',
    '- tipo de muestra',
    '- si es ADN o RNA',
    '- alcance del proyecto',
    '- organismo estudiado',
    '- tamano del genoma',
    '- profundidad o numero de lecturas requeridas',
    '- plataforma deseada',
    '- numero de muestras',
    '',
    'JSON esperado:',
    JSON.stringify(QUOTE_REQUEST_DEFAULTS, null, 2),
    '',
    'Texto del cliente:',
    String(emailText || '')
  ].join('\n');

  return {
    system: systemPrompt,
    user: userPrompt
  };
}

/**
 * Valida y normaliza la extraccion. Siempre devuelve todas las claves esperadas.
 *
 * @param {Object} data Datos devueltos por OpenAI.
 * @return {Object} Datos consistentes.
 */
function validateExtractedQuoteRequest(data) {
  var input = data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  var output = {};

  QUOTE_REQUEST_KEYS.forEach(function(key) {
    output[key] = Object.prototype.hasOwnProperty.call(input, key)
      ? input[key]
      : QUOTE_REQUEST_DEFAULTS[key];
  });

  output.tipo_solicitud = normalizeEnum_(
    output.tipo_solicitud,
    ['cotizacion', 'seguimiento', 'duda_tecnica', 'otro'],
    'otro'
  );
  output.servicio_mencionado = normalizeNullableString_(output.servicio_mencionado);
  output.query_servicio = normalizeNullableString_(output.query_servicio);
  output.plataforma_mencionada = normalizeNullableString_(output.plataforma_mencionada);
  output.numero_muestras = normalizeNullableNumber_(output.numero_muestras);
  output.replicas = normalizeNullableNumber_(output.replicas);
  output.material = normalizeEnum_(
    output.material,
    ['ADN', 'RNA', 'ambos', 'desconocido'],
    null
  );
  output.tipo_muestra = normalizeNullableString_(output.tipo_muestra);
  output.organismo = normalizeNullableString_(output.organismo);
  output.requiere_extraccion = normalizeNullableBoolean_(output.requiere_extraccion);
  output.profundidad_lecturas = normalizeNullableString_(output.profundidad_lecturas);
  output.ciclos = normalizeNullableString_(output.ciclos);
  output.institucion_unam = normalizeNullableBoolean_(output.institucion_unam);
  output.requiere_descuento_unam = normalizeNullableBoolean_(output.requiere_descuento_unam);
  output.preguntas_adicionales = normalizeStringArray_(output.preguntas_adicionales);
  output.datos_faltantes = normalizeStringArray_(output.datos_faltantes);
  output.puede_cotizar = output.puede_cotizar === true;
  output.tipo_respuesta_recomendada = normalizeEnum_(
    output.tipo_respuesta_recomendada,
    ['cotizacion_directa', 'previsualizacion', 'solicitar_informacion', 'seguimiento', 'otro'],
    'otro'
  );
  output.resumen_cliente = String(output.resumen_cliente || '').trim();

  return applyBusinessRulesToExtraction(output);
}

/**
 * Reglas generales posteriores a la extraccion, sin familias rigidas.
 *
 * @param {Object} data Extraccion validada.
 * @return {Object} Extraccion ajustada.
 */
function applyBusinessRulesToExtraction(data) {
    var combinedText = normalizeText([
    data.tipo_solicitud,
    data.servicio_mencionado,
    data.query_servicio,
    data.resumen_cliente,
    (data.preguntas_adicionales || []).join(" ")
  ].join(" "));

  var looksLikeFollowUp =
    combinedText.indexOf("gracias por la cotizacion") !== -1 ||
    combinedText.indexOf("cotizacion") !== -1 && combinedText.indexOf("descuento unam") !== -1 ||
    combinedText.indexOf("costo incluye") !== -1 ||
    combinedText.indexOf("costo ya incluye") !== -1 ||
    combinedText.indexOf("opcion menciona") !== -1 ||
    combinedText.indexOf("menciona 3 muestras") !== -1 ||
    combinedText.indexOf("menciona 9") !== -1 ||
    combinedText.indexOf("aclaracion") !== -1 ||
    combinedText.indexOf("consulta sobre cotizacion") !== -1;

  if (data.tipo_solicitud === 'seguimiento' || looksLikeFollowUp) {
    data.tipo_solicitud = 'seguimiento';
    data.puede_cotizar = false;
    data.tipo_respuesta_recomendada = 'seguimiento';
    data.query_servicio = null;
    return data;
  }
  if (data.tipo_solicitud === 'seguimiento') {
    data.puede_cotizar = false;
    data.tipo_respuesta_recomendada = 'seguimiento';
    return data;
  }

  if (!data.query_servicio) {
    data.query_servicio = buildQueryServicioFallback_(data);
  }

  if (data.tipo_solicitud === 'cotizacion') {
    var missing = [];

    if (!data.numero_muestras) {
      missing.push('numero de muestras');
    }

    if (!hasMaterialInExtractionOrQuery_(data, data.query_servicio || data.servicio_mencionado || '')) {
      missing.push('si es ADN o RNA');
    }

    if (!data.query_servicio) {
      missing.push('servicio solicitado');
    }

    data.datos_faltantes = mergeUniqueStrings_(data.datos_faltantes, missing);

    if (missing.length > 0) {
      data.puede_cotizar = false;
      data.tipo_respuesta_recomendada = 'solicitar_informacion';
    }
  }

  return data;
}

/**
 * Construye una query de busqueda para el catalogo.
 *
 * @param {Object} extraction Extraccion normalizada.
 * @return {string} Query.
 */
function buildSearchQueryFromExtraction(extraction) {
  var data = validateExtractedQuoteRequest(extraction);

  if (data.query_servicio) {
    return data.query_servicio;
  }

  return buildQueryServicioFallback_(data);
}

/**
 * Filtra el catalogo a servicios seguros para previsualizacion automatica.
 *
 * @param {Object[]} catalog Catalogo de getCatalog().
 * @return {Object[]} Servicios activos y sin revision requerida.
 */
function filterSafeCatalog(catalog) {
  var output = [];

  (catalog || []).forEach(function(item) {
    if (!item || !String(item.servicio || '').trim()) {
      return;
    }

    var activo = normalizeCatalogBoolean_(item.activo);
    var requiereRevision = normalizeCatalogBoolean_(item.requiere_revision);

    if (activo === true && requiereRevision === false) {
      output.push(copyCatalogItem_(item));
    }
  });

  return output;
}

/**
 * Construye texto normalizado para comparar un item del catalogo.
 *
 * @param {Object} item Fila de catalogo.
 * @return {string} Texto normalizado.
 */
function buildCatalogSearchText(item) {
  return normalizeText([
    item && item.servicio,
    item && item.aliases,
    item && item.tipo_solicitud,
    item && item.plataforma,
    item && item.categoria,
    item && item.notas,
    item && item.datos_minimos_requeridos
  ].join(' '));
}

/**
 * Tokeniza una query con stopwords de dominio.
 *
 * @param {string} query Query original.
 * @return {string[]} Tokens unicos.
 */
function tokenizeSearchQuery(query) {
  var importantTokens = {
    shotgun: true,
    metagenomica: true,
    rnaseq: true,
    transcriptoma: true,
    amplicon: true,
    '16s': true,
    its: true,
    nanopore: true,
    illumina: true,
    novaseq: true,
    nextseq: true,
    dna: true,
    adn: true,
    rna: true,
    bioinformatica: true,
    calidad: true,
    qubit: true,
    bioanalyzer: true
  };
  var stopWords = {
    de: true,
    la: true,
    el: true,
    los: true,
    las: true,
    para: true,
    por: true,
    con: true,
    en: true,
    del: true,
    un: true,
    una: true,
    y: true,
    o: true,
    a: true,
    secuenciacion: true,
    servicios: true,
    servicio: true
  };
  var seen = {};
  var tokens = [];

  normalizeText(query).split(' ').forEach(function(token) {
    if (!token) {
      return;
    }

    if (stopWords[token] && !importantTokens[token]) {
      return;
    }

    if (!seen[token]) {
      seen[token] = true;
      tokens.push(token);
    }
  });

  return tokens;
}

/**
 * Calcula score de un item del catalogo contra la query/extraccion.
 *
 * @param {string} query Query usada.
 * @param {Object} item Item del catalogo.
 * @param {Object} extraction Extraccion normalizada.
 * @return {Object} Resultado con score y razones.
 */
function scoreCatalogItem(query, item, extraction) {
  var data = validateExtractedQuoteRequest(extraction || {});
  var usedQuery = normalizeNullableString_(query) || data.query_servicio || buildSearchQueryFromExtraction(data);
  var normalizedQuery = normalizeText(usedQuery);
  var tokens = tokenizeSearchQuery(usedQuery);
  var fieldTexts = {
    servicio: normalizeText(item && item.servicio),
    aliases: normalizeText(item && item.aliases),
    tipo_solicitud: normalizeText(item && item.tipo_solicitud),
    plataforma: normalizeText(item && item.plataforma),
    categoria: normalizeText(item && item.categoria),
    notas: normalizeText(item && item.notas),
    datos_minimos: normalizeText(item && item.datos_minimos_requeridos)
  };
  var servicioAliasesText = normalizeText([item && item.servicio, item && item.aliases].join(' '));
  var fullItemText = buildCatalogSearchText(item);
  var score = 0;
  var matchedTokens = [];
  var penalties = [];
  var reasons = [];

  if (normalizedQuery && (
    containsPhrase_(fieldTexts.servicio, normalizedQuery) ||
    containsPhrase_(fieldTexts.aliases, normalizedQuery)
  )) {
    score += 15;
    reasons.push('frase completa en servicio o aliases +15');
  }

  tokens.forEach(function(token) {
    if (hasExactToken_(fieldTexts.servicio, token)) {
      score += 8;
      matchedTokens.push(token);
      reasons.push('token "' + token + '" en servicio +8');
    }

    if (hasExactToken_(fieldTexts.aliases, token)) {
      score += 7;
      matchedTokens.push(token);
      reasons.push('token "' + token + '" en aliases +7');
    }

    if (hasExactToken_(fieldTexts.tipo_solicitud, token)) {
      score += 5;
      matchedTokens.push(token);
      reasons.push('token "' + token + '" en tipo_solicitud +5');
    }

    if (hasExactToken_(fieldTexts.plataforma, token)) {
      score += 4;
      matchedTokens.push(token);
      reasons.push('token "' + token + '" en plataforma +4');
    }

    if (hasExactToken_(fieldTexts.notas, token) || hasExactToken_(fieldTexts.datos_minimos, token)) {
      score += 2;
      matchedTokens.push(token);
      reasons.push('token "' + token + '" en notas/datos_minimos +2');
    }
  });

  if (data.material === 'ADN' && hasDnaMarker_(servicioAliasesText)) {
    score += 5;
    reasons.push('material ADN coincide con servicio/aliases +5');
  }

  if (data.material === 'RNA' && hasRnaMarker_(servicioAliasesText)) {
    score += 5;
    reasons.push('material RNA coincide con servicio/aliases +5');
  }

  if (data.material === 'ADN' && isClearlyRnaText_(servicioAliasesText) && !hasDnaMarker_(servicioAliasesText)) {
    score -= 10;
    penalties.push('material ADN contra servicio claramente RNA -10');
  }

  if (data.material === 'RNA' && isClearlyDnaText_(servicioAliasesText) && !hasRnaMarker_(servicioAliasesText)) {
    score -= 10;
    penalties.push('material RNA contra servicio claramente DNA/ADN -10');
  }

  if (queryMentionsAny_(normalizedQuery, ['shotgun']) &&
      queryMentionsAny_(fullItemText, ['exoma', 'rnaseq', 'smallrna', 'small rna', 'amplicon'])) {
    score -= 8;
    penalties.push('query shotgun contra exoma/rnaseq/smallrna/amplicon -8');
  }

  if (queryMentionsAny_(normalizedQuery, ['rnaseq', 'rna seq', 'rna-seq']) &&
      queryMentionsAny_(fullItemText, ['shotgun', 'exoma', 'amplicon'])) {
    score -= 8;
    penalties.push('query rnaseq contra shotgun/exoma/amplicon -8');
  }

  if (queryMentionsAny_(normalizedQuery, ['amplicon', '16s', 'its']) &&
      !queryMentionsAny_(fullItemText, ['amplicon', '16s', 'its'])) {
    score -= 8;
    penalties.push('query amplicon/16s/its sin coincidencia en servicio -8');
  }

  return {
    item: copyCatalogItem_(item),
    score: score,
    matched_tokens: uniqueStrings_(matchedTokens),
    penalties: penalties,
    reasons: reasons
  };
}

/**
 * Encuentra top matches seguros del catalogo.
 *
 * @param {Object} extraction Extraccion normalizada.
 * @param {Object[]} catalog Catalogo completo.
 * @return {Object} { query, matches }.
 */
function findCatalogMatches(extraction, catalog) {
  var data = validateExtractedQuoteRequest(extraction || {});
  var query = data.query_servicio || buildSearchQueryFromExtraction(data);
  var safeCatalog = filterSafeCatalog(catalog);
  var matches = [];

  safeCatalog.forEach(function(item) {
    var scored = scoreCatalogItem(query, item, data);
    if (scored.score > 0) {
      matches.push(scored);
    }
  });

  matches.sort(function(a, b) {
    return b.score - a.score;
  });

  return {
    query: query,
    matches: matches.slice(0, 10)
  };
}

/**
 * Estima nivel de confianza del matching.
 *
 * @param {Object[]} matches Matches ordenados por score.
 * @return {Object} Nivel y razon.
 */
function estimateMatchConfidence(matches) {
  var list = matches || [];

  if (list.length === 0) {
    return {
      level: 'baja',
      reason: 'No hay matches contra el catalogo seguro.'
    };
  }

  var topScore = Number(list[0].score) || 0;
  var secondScore = list.length > 1 ? Number(list[1].score) || 0 : 0;
  var nearTieCount = list.filter(function(match) {
    return topScore - (Number(match.score) || 0) <= 5;
  }).length;

  if (topScore >= 35 && topScore - secondScore >= 8 && nearTieCount <= 2) {
    return {
      level: 'alta',
      reason: 'Top score >= 35 y separado del segundo por al menos 8 puntos.'
    };
  }

  if (topScore >= 35 && nearTieCount > 2) {
    return {
      level: 'media',
      reason: 'Top score alto, pero hay varios resultados con score parecido.'
    };
  }

  if (topScore >= 20) {
    return {
      level: 'media',
      reason: 'Top score >= 20, requiere revision antes de previsualizar.'
    };
  }

  return {
    level: 'baja',
    reason: 'Top score menor a 20.'
  };
}

/**
 * Decide la accion segura a partir de extraccion y matches.
 *
 * @param {Object} extraction Extraccion normalizada.
 * @param {Object} matchResult Resultado de findCatalogMatches().
 * @return {Object} Decision.
 */
function decideCatalogAction(extraction, matchResult) {
  var data = validateExtractedQuoteRequest(extraction || {});
  var matches = matchResult && matchResult.matches ? matchResult.matches : [];
  var query = matchResult && matchResult.query ? matchResult.query : buildSearchQueryFromExtraction(data);
  var confidence = estimateMatchConfidence(matches);
  var missing = mergeUniqueStrings_(data.datos_faltantes, []);
  var blockingMissing = [];
  var warnings = [];
  var isQuoteRequest = data.tipo_solicitud === 'cotizacion' ||
    data.tipo_respuesta_recomendada === 'cotizacion_directa' ||
    data.tipo_respuesta_recomendada === 'previsualizacion' ||
    data.tipo_respuesta_recomendada === 'solicitar_informacion';

  if (data.tipo_solicitud === 'seguimiento') {
    return {
      action: 'seguimiento',
      confidence: confidence.level,
      reason: 'La extraccion clasifica el texto como seguimiento.',
      missing: missing,
      warnings: warnings
    };
  }

  if (isQuoteRequest && !data.numero_muestras) {
    blockingMissing.push('numero de muestras');
  }

  if (isQuoteRequest && !hasMaterialInExtractionOrQuery_(data, query)) {
    blockingMissing.push('si es ADN o RNA');
  }

  missing = mergeUniqueStrings_(missing, blockingMissing);

  if (matches.length === 0) {
    warnings.push('No hay servicios seguros candidatos en el catalogo.');
  } else if ((Number(matches[0].score) || 0) < 20) {
    warnings.push('El top match tiene score bajo.');
  }

  if (blockingMissing.length > 0) {
    return {
      action: 'pedir_informacion',
      confidence: confidence.level,
      reason: 'Faltan datos minimos para una cotizacion segura.',
      missing: missing,
      warnings: warnings
    };
  }

  if (data.tipo_respuesta_recomendada === 'solicitar_informacion' && confidence.level !== 'alta') {
    return {
      action: 'pedir_informacion',
      confidence: confidence.level,
      reason: 'La extraccion recomienda solicitar informacion y el matching no es de alta confianza.',
      missing: missing,
      warnings: warnings
    };
  }

  if (confidence.level === 'baja') {
    return {
      action: 'pedir_informacion',
      confidence: confidence.level,
      reason: confidence.reason,
      missing: missing,
      warnings: warnings
    };
  }

  if (confidence.level === 'media') {
    return {
      action: 'revision_humana',
      confidence: confidence.level,
      reason: confidence.reason,
      missing: missing,
      warnings: warnings
    };
  }

  return {
    action: 'previsualizar',
    confidence: confidence.level,
    reason: confidence.reason,
    missing: missing,
    warnings: warnings
  };
}

/**
 * Prueba de extraccion para shotgun.
 */
function testExtractOpenAIShotgun() {
  var emailText = 'Hola, quiero cotizar secuenciacion shotgun para 9 muestras de ADN de corales. Cual es la concentracion necesaria por muestra?';
  var extraction = extractQuoteRequestWithOpenAI(emailText);
  Logger.log(JSON.stringify(extraction, null, 2));
}

/**
 * Prueba de extraccion para solicitud insuficiente.
 */
function testExtractOpenAIInsufficientInfo() {
  var emailText = 'Estimada(o) Responsable. Me gustaria solicitar la cotizacion de Servicios de secuenciacion masiva en la plataforma de Illumina (2 muestras, 3 replicas). Podria facilitarme una cotizacion formal?';
  var extraction = extractQuoteRequestWithOpenAI(emailText);
  Logger.log(JSON.stringify(extraction, null, 2));
}

/**
 * Prueba de extraccion para seguimiento.
 */
function testExtractOpenAIFollowUp() {
  var emailText = 'Gracias por la cotizacion. El costo que me envian ya incluye descuento UNAM? Tambien quisiera saber por que una opcion menciona 3 muestras y otra 9.';
  var extraction = extractQuoteRequestWithOpenAI(emailText);
  Logger.log(JSON.stringify(extraction, null, 2));
}

/**
 * Prueba general de matching contra catalogo seguro.
 */
function testGeneralCatalogMatching() {
  var texts = [
    'Hola, quiero cotizar secuenciacion shotgun para 9 muestras de ADN de corales. Cual es la concentracion necesaria por muestra?',
    'Me gustaria solicitar la cotizacion de servicios de secuenciacion masiva en Illumina para 2 muestras y 3 replicas.',
    'Quiero cotizar RNAseq para 12 muestras de RNA de tejido vegetal.',
    'Necesito secuenciar amplicones 16S para 40 muestras ambientales.',
    'Me interesa un servicio de Nanopore para lecturas largas de ADN bacteriano.',
    'Necesito analisis bioinformatico de ensamblado y anotacion.',
    'Gracias por la cotizacion. El costo ya incluye descuento UNAM?'
  ];

  texts.forEach(function(text, index) {
    var extraction = extractQuoteRequestWithOpenAI(text);
    var catalog = getCatalog();
    var matchResult = findCatalogMatches(extraction, catalog);
    var decision = decideCatalogAction(extraction, matchResult);

    Logger.log('================ CASO ' + (index + 1) + ' ================');
    Logger.log('Texto:');
    Logger.log(text);
    Logger.log('JSON extraido:');
    Logger.log(JSON.stringify(extraction, null, 2));
    Logger.log('Query usada:');
    Logger.log(matchResult.query);
    Logger.log('Top 5 matches:');
    logTopMatches_(matchResult.matches, 5);
    Logger.log('Confidence: ' + decision.confidence);
    Logger.log('Action: ' + decision.action);
    Logger.log('Missing: ' + JSON.stringify(decision.missing));
    Logger.log('Warnings: ' + JSON.stringify(decision.warnings));
  });
}

/**
 * Prueba end-to-end del nuevo flujo Sprint 2C.
 */
function testSprint2EndToEnd() {
  var emailText = 'Hola, quiero cotizar secuenciacion shotgun para 9 muestras de ADN de corales. Cual es la concentracion necesaria por muestra?';
  var extraction = extractQuoteRequestWithOpenAI(emailText);
  var catalog = getCatalog();
  var matchResult = findCatalogMatches(extraction, catalog);
  var decision = decideCatalogAction(extraction, matchResult);
  var clarificationText;

  Logger.log('JSON extraido:');
  Logger.log(JSON.stringify(extraction, null, 2));
  Logger.log('Query usada:');
  Logger.log(matchResult.query);
  Logger.log('Decision:');
  Logger.log(JSON.stringify(decision, null, 2));

  if (decision.action === 'previsualizar') {
    Logger.log('Top matches para previsualizacion:');
    logTopMatches_(matchResult.matches, 5);
    Logger.log('Se puede construir una previsualizacion usando exclusivamente servicios y precios del catalogo.');
    return;
  }

  if (decision.action === 'revision_humana') {
    Logger.log('Requiere revision humana antes de previsualizar.');
    Logger.log('Motivo: ' + decision.reason);
    Logger.log('Top matches para revision:');
    logTopMatches_(matchResult.matches, 5);
    return;
  }

  if (decision.action === 'pedir_informacion') {
    clarificationText = buildClarificationText(
      decision.missing,
      matchResult.matches.map(function(match) {
        return match.item;
      })
    );
    Logger.log('Texto final para solicitar informacion:');
    Logger.log(clarificationText);
    return;
  }

  if (decision.action === 'seguimiento') {
    Logger.log('Seguimiento contextual: responder aclarando la duda sin generar una nueva previsualizacion.');
    Logger.log('Resumen cliente: ' + extraction.resumen_cliente);
  }
}

function getSprint2COpenAIModel_() {
  if (typeof OPENAI_MODEL !== 'undefined' && OPENAI_MODEL) {
    return OPENAI_MODEL;
  }

  return SPRINT2C_DEFAULT_OPENAI_MODEL;
}

function buildQueryServicioFallback_(data) {
  var parts = [
    data.servicio_mencionado,
    data.plataforma_mencionada,
    data.material,
    data.tipo_muestra,
    data.organismo
  ];

  return parts
    .map(function(value) {
      return String(value || '').trim();
    })
    .filter(function(value) {
      return value && normalizeText(value) !== 'desconocido';
    })
    .join(' ');
}

function logTopMatches_(matches, limit) {
  var list = (matches || []).slice(0, limit || 5);

  if (list.length === 0) {
    Logger.log('Sin matches.');
    return;
  }

  list.forEach(function(match, index) {
    Logger.log(
      (index + 1) + ') score=' + match.score +
      ' | sku=' + (match.item.sku || '') +
      ' | servicio=' + (match.item.servicio || '') +
      ' | plataforma=' + (match.item.plataforma || '')
    );
  });
}

function extractChatCompletionContent_(responseJson) {
  var choice = responseJson &&
    responseJson.choices &&
    responseJson.choices.length > 0 &&
    responseJson.choices[0];

  if (!choice || !choice.message || !choice.message.content) {
    Logger.log('Respuesta de OpenAI sin choices[0].message.content.');
    throw new Error('Respuesta invalida de OpenAI API: falta contenido del modelo.');
  }

  return choice.message.content;
}

function summarizeOpenAIError_(responseText) {
  try {
    var parsed = JSON.parse(responseText);
    if (parsed && parsed.error && parsed.error.message) {
      return parsed.error.message;
    }
  } catch (ignored) {
    // Fallback seguro abajo.
  }

  return safeSnippet_(responseText);
}

function safeSnippet_(text) {
  return String(text || '').slice(0, 1000);
}

function normalizeNullableString_(value) {
  if (value === null || value === undefined) {
    return null;
  }

  var text = String(value).trim();
  var normalized = normalizeText(text);

  if (!text || normalized === 'null' || normalized === 'undefined') {
    return null;
  }

  return text;
}

function normalizeNullableNumber_(value) {
  var parsed;

  if (value === null || value === undefined || value === '') {
    return null;
  }

  if (typeof value === 'number') {
    return isNaN(value) ? null : value;
  }

  parsed = Number(String(value).replace(/,/g, '').trim());
  return isNaN(parsed) ? null : parsed;
}

function normalizeNullableBoolean_(value) {
  var normalized;

  if (value === true || value === false) {
    return value;
  }

  if (value === null || value === undefined || value === '') {
    return null;
  }

  normalized = normalizeText(value);

  if (['true', 'verdadero', 'si', '1', 'x'].indexOf(normalized) !== -1) {
    return true;
  }

  if (['false', 'falso', 'no', '0'].indexOf(normalized) !== -1) {
    return false;
  }

  return null;
}

function normalizeStringArray_(value) {
  if (!value) {
    return [];
  }

  if (!Array.isArray(value)) {
    value = [value];
  }

  return value.map(function(item) {
    return String(item || '').trim();
  }).filter(Boolean);
}

function normalizeEnum_(value, allowedValues, defaultValue) {
  var normalized;

  if (value === null || value === undefined || value === '') {
    return defaultValue;
  }

  if (allowedValues.indexOf(value) !== -1) {
    return value;
  }

  normalized = normalizeText(value).replace(/\s+/g, '_');

  for (var i = 0; i < allowedValues.length; i++) {
    if (normalizeText(allowedValues[i]).replace(/\s+/g, '_') === normalized) {
      return allowedValues[i];
    }
  }

  return defaultValue;
}

function normalizeCatalogBoolean_(value) {
  var normalized;

  if (value === true || value === false) {
    return value;
  }

  if (value === null || value === undefined || value === '') {
    return false;
  }

  normalized = normalizeText(value);

  if (['true', 'verdadero', 'si', '1', 'x', 'activo'].indexOf(normalized) !== -1) {
    return true;
  }

  if (['false', 'falso', 'no', '0', 'inactivo'].indexOf(normalized) !== -1) {
    return false;
  }

  return false;
}

function copyCatalogItem_(item) {
  var copy = {};
  var key;

  for (key in item || {}) {
    if (Object.prototype.hasOwnProperty.call(item, key)) {
      copy[key] = item[key];
    }
  }

  return copy;
}

function containsPhrase_(text, phrase) {
  return Boolean(text && phrase && (text.indexOf(phrase) !== -1 || phrase.indexOf(text) !== -1));
}

function hasExactToken_(text, token) {
  if (!text || !token) {
    return false;
  }

  return normalizeText(text).split(' ').indexOf(token) !== -1;
}

function queryMentionsAny_(text, terms) {
  var normalized = normalizeText(text);

  return (terms || []).some(function(term) {
    var normalizedTerm = normalizeText(term);
    return normalized.indexOf(normalizedTerm) !== -1;
  });
}

function hasDnaMarker_(text) {
  return queryMentionsAny_(text, ['adn', 'dna']);
}

function hasRnaMarker_(text) {
  return queryMentionsAny_(text, ['rna', 'rnaseq', 'rna seq', 'smallrna', 'small rna', 'transcriptoma']);
}

function isClearlyDnaText_(text) {
  return hasDnaMarker_(text) || queryMentionsAny_(text, ['genomico', 'exoma', 'shotgun', 'amplicon', '16s', 'its']);
}

function isClearlyRnaText_(text) {
  return hasRnaMarker_(text);
}

function hasMaterialInExtractionOrQuery_(data, query) {
  if (data.material && data.material !== 'desconocido') {
    return true;
  }

  return hasDnaMarker_(query) || hasRnaMarker_(query);
}

function uniqueStrings_(items) {
  return mergeUniqueStrings_(items, []);
}

function mergeUniqueStrings_(arrayA, arrayB) {
  var result = [];
  var seen = {};

  function addItem(item) {
    var text = String(item || '').trim();
    var key;

    if (!text) {
      return;
    }

    key = normalizeText(text);
    if (!seen[key]) {
      seen[key] = true;
      result.push(text);
    }
  }

  (arrayA || []).forEach(addItem);
  (arrayB || []).forEach(addItem);

  return result;
}

/**
 * Sprint 2D: generacion deterministica de textos finales.
 *
 * No usa Gmail, no envia correos, no crea borradores y no usa OpenAI para
 * generar respuestas. Los servicios y precios salen exclusivamente del catalogo.
 */

/**
 * Formatea un valor numerico como moneda MXN.
 *
 * @param {number} value Valor a formatear.
 * @return {string} Texto tipo "$1,234.56 MXN" o precio no disponible.
 */
function formatCurrencyMXN(value) {
  var numberValue = parseSprint2DNumber_(value);

  if (numberValue === null) {
    return 'Precio no disponible';
  }

  return '$' + formatSprint2DNumberWithCommas_(numberValue) + ' MXN';
}

/**
 * Obtiene el precio usable de un item del catalogo sin usar costo_unam.
 *
 * @param {Object} item Item de catalogo.
 * @return {Object} Precio y fuente usada.
 */
function getUsablePriceFromCatalogItem(item) {
  var breakdown = getCatalogPriceBreakdown_(item);

  if (breakdown.total_with_iva !== null && breakdown.total_with_iva > 0) {
    return {
      price: breakdown.total_with_iva,
      source: 'total_con_iva'
    };
  }

  if (breakdown.unit_before_iva !== null && breakdown.unit_before_iva > 0) {
    return {
      price: breakdown.unit_before_iva,
      source: 'costo_unitario_antes_iva'
    };
  }

  return {
    price: null,
    source: 'none'
  };
}

/**
 * Construye un resumen de candidatos devueltos por findCatalogMatches().
 *
 * @param {Object[]|Object} matches Matches o matchResult.
 * @param {number} limit Maximo de candidatos a listar.
 * @return {string} Resumen textual.
 */
function buildCandidateSummary(matches, limit) {
  var list = normalizeSprint2DMatches_(matches).slice(0, limit || 5);
  var lines = [];

  if (list.length === 0) {
    return 'No se encontraron servicios candidatos seguros en el catálogo.';
  }

  list.forEach(function(match, index) {
    var item = match.item || {};
    var priceInfo = getUsablePriceFromCatalogItem(item);
    var sku = String(item.sku || 'SKU no disponible').trim();
    var service = String(item.servicio || 'Servicio sin nombre').trim();
    var platform = String(item.plataforma || 'No especificada').trim();

    lines.push((index + 1) + '. ' + sku + ' — ' + service);
    lines.push('   Plataforma: ' + platform);
    lines.push('   Score: ' + (Number(match.score) || 0));
    lines.push('   Precio de referencia: ' + formatCurrencyMXN(priceInfo.price));
    lines.push('');
  });

  return lines.join('\n').trim();
}

/**
 * Genera correo para solicitar informacion faltante al cliente.
 *
 * @param {Object} extraction Extraccion normalizada.
 * @param {Object} decision Decision de decideCatalogAction().
 * @param {Object} matchResult Resultado de findCatalogMatches().
 * @return {string} Texto final.
 */
function buildRequestInfoEmailText(extraction, decision, matchResult) {
  var missing = normalizeSprint2DMissingList_(decision && decision.missing);
  var questions = buildContextAwareQuestions_(extraction, decision, matchResult);
  var matches = normalizeSprint2DMatches_(matchResult);
  var lines = [];

  lines.push('Estimado/a,');
  lines.push('');
  lines.push('Gracias por contactarnos.');
  lines.push('');
  lines.push('Para poder extenderle una cotización formal, necesitamos contar con más información sobre su proyecto.');
  lines.push('');

  if (questions.length === 0) {
    questions = [
      '¿Podría compartir más detalles técnicos del servicio requerido?',
      '¿Cuál es el objetivo del proyecto?',
      '¿Qué tipo de muestra y material desea analizar?'
    ];
  }

  lines.push('Le agradeceremos confirmar lo siguiente:');
  questions.forEach(function(question) {
    lines.push('- ' + question);
  });

  if (matches.length > 0) {
    lines.push('');
    lines.push('Con la información actual encontramos algunos servicios posibles, pero necesitamos confirmar los datos para evitar una cotización incorrecta.');
  }

  lines.push('');
  lines.push('Quedamos atentos a sus comentarios.');
  lines.push('');
  lines.push('Saludos cordiales,');

  return lines.join('\n');
}

function buildContextAwareQuestions_(extraction, decision, matchResult) {
  var data = validateExtractedQuoteRequest(extraction || {});
  var missing = normalizeSprint2DMissingList_(decision && decision.missing);

  var query = normalizeText([
    data.query_servicio,
    data.servicio_mencionado,
    data.resumen_cliente,
    matchResult && matchResult.query
  ].join(" "));

  var questions = [];
  var seen = {};

  function addQuestion(question) {
    var key = normalizeText(question);
    if (!seen[key]) {
      seen[key] = true;
      questions.push(question);
    }
  }

  function hasAny(terms) {
    return terms.some(function(term) {
      return query.indexOf(normalizeText(term)) !== -1;
    });
  }

  var isBioinformatics = hasAny([
    "bioinformatica",
    "bioinformatico",
    "ensamblado",
    "anotacion",
    "mapeo",
    "alineamiento",
    "variantes",
    "snp",
    "expresion diferencial",
    "pipeline"
  ]);

  var isShotgun = hasAny([
    "shotgun",
    "metagenomica",
    "metagenoma",
    "dna genomico"
  ]);

  var isRNAseq = hasAny([
    "rnaseq",
    "rna seq",
    "rna-seq",
    "transcriptoma",
    "transcriptomica",
    "expresion genica"
  ]);

  var isAmplicon = hasAny([
    "amplicon",
    "16s",
    "its",
    "metabarcoding",
    "barcoding"
  ]);

  var isNanopore = hasAny([
    "nanopore",
    "lecturas largas",
    "long reads",
    "minion",
    "promethion",
    "gridion"
  ]);

  /*
   * Caso especial: Bioinformática.
   * No debe preguntar cosas de laboratorio húmedo como extracción o plataforma deseada.
   */
  if (isBioinformatics) {
    addQuestion("¿Qué tipo de datos tiene disponibles para el análisis? Por ejemplo: FASTQ, FASTA, BAM, VCF, tabla de conteos, etc.");
    addQuestion("¿Cuántas muestras, archivos o genomas desea analizar?");
    addQuestion("¿Cuál es el objetivo específico del análisis bioinformático?");
    addQuestion("¿Qué organismo o grupo biológico está estudiando?");
    addQuestion("¿Cuenta con genoma de referencia o desea un ensamble de novo?");
    addQuestion("¿Qué resultados espera recibir? Por ejemplo: ensamble, anotación, reporte, tablas, figuras o archivos procesados.");
    return questions;
  }

  /*
   * Caso shotgun/metagenómica.
   */
  if (isShotgun) {
    if (!data.profundidad_lecturas) {
      addQuestion("¿Qué profundidad de secuenciación o número de lecturas requiere?");
    }

    if (data.requiere_extraccion === null) {
      addQuestion("¿Requiere extracción de material genético o enviará el ADN ya extraído?");
    }

    if (!data.plataforma_mencionada) {
      addQuestion("¿Tiene preferencia por alguna plataforma, por ejemplo NovaSeq, NextSeq o MiSeq?");
    }

    if (!data.tipo_muestra && !data.organismo) {
      addQuestion("¿Qué tipo de muestra u organismo desea analizar?");
    }

    if (questions.length > 0) {
      return questions;
    }
  }

  /*
   * Caso RNAseq.
   */
  if (isRNAseq) {
    if (data.requiere_extraccion === null) {
      addQuestion("¿Requiere extracción de RNA o enviará el RNA ya extraído?");
    }

    if (!data.organismo) {
      addQuestion("¿Qué organismo o grupo biológico está estudiando?");
    }

    if (!data.profundidad_lecturas) {
      addQuestion("¿Qué profundidad de secuenciación o número de lecturas requiere?");
    }

    addQuestion("¿Requiere RNAseq con captura poliA, depleción ribosomal u otra estrategia específica?");

    return questions;
  }

  /*
   * Caso amplicón / 16S / ITS.
   */
  if (isAmplicon) {
    if (data.requiere_extraccion === null) {
      addQuestion("¿Requiere extracción de material genético o enviará el ADN ya extraído?");
    }

    addQuestion("¿Qué región objetivo desea amplificar? Por ejemplo: 16S, ITS u otra región.");
    addQuestion("¿Cuenta ya con primers o requiere recomendación del laboratorio?");

    if (!data.organismo && !data.tipo_muestra) {
      addQuestion("¿Qué tipo de muestra u organismo desea analizar?");
    }

    if (!data.profundidad_lecturas) {
      addQuestion("¿Qué profundidad de secuenciación o número de lecturas requiere?");
    }

    return questions;
  }

  /*
   * Caso Nanopore.
   */
  if (isNanopore) {
    if (!data.numero_muestras) {
      addQuestion("¿Cuántas muestras desea procesar?");
    }

    if (data.requiere_extraccion === null) {
      addQuestion("¿Requiere extracción de material genético o enviará el ADN/RNA ya extraído?");
    }

    addQuestion("¿Cuál es el objetivo del proyecto con Nanopore? Por ejemplo: ensamble, identificación, metagenómica, genoma completo, etc.");
    addQuestion("¿Conoce el tamaño aproximado del genoma o del material a secuenciar?");
    addQuestion("¿Tiene algún requerimiento de longitud de lectura o cobertura esperada?");

    return questions;
  }

  /*
   * Fallback general usando los missing existentes.
   */
  questions = buildSprint2DQuestionsFromMissing_(missing);

  if (questions.length === 0) {
    questions = [
      "¿Podría compartir más detalles técnicos del servicio requerido?",
      "¿Cuál es el objetivo del proyecto?",
      "¿Qué tipo de muestra y material desea analizar?"
    ];
  }

  return questions;
}

/**
 * Genera texto interno para revision humana.
 *
 * @param {Object} extraction Extraccion normalizada.
 * @param {Object} decision Decision de decideCatalogAction().
 * @param {Object} matchResult Resultado de findCatalogMatches().
 * @return {string} Texto interno.
 */
function buildHumanReviewText(extraction, decision, matchResult) {
  var data = validateExtractedQuoteRequest(extraction || {});
  var importantJson = {
    tipo_solicitud: data.tipo_solicitud,
    query_servicio: data.query_servicio,
    numero_muestras: data.numero_muestras,
    material: data.material,
    tipo_muestra: data.tipo_muestra,
    organismo: data.organismo
  };
  var lines = [];

  lines.push('REVISIÓN HUMANA REQUERIDA');
  lines.push('');
  lines.push('Resumen del cliente:');
  lines.push(data.resumen_cliente || 'Sin resumen disponible.');
  lines.push('');
  lines.push('JSON importante:');
  lines.push(JSON.stringify(importantJson, null, 2));
  lines.push('');
  lines.push('Motivo de la decisión:');
  lines.push((decision && decision.reason) || 'Sin motivo especificado.');
  lines.push('');
  lines.push('Nivel de confianza: ' + ((decision && decision.confidence) || 'no disponible'));
  lines.push('');
  lines.push('Faltantes:');
  appendSprint2DBullets_(lines, normalizeSprint2DMissingList_(decision && decision.missing), 'Sin faltantes registrados.');
  lines.push('');
  lines.push('Warnings:');
  appendSprint2DBullets_(lines, normalizeSprint2DMissingList_(decision && decision.warnings), 'Sin warnings registrados.');
  lines.push('');
  lines.push('Top candidatos:');
  lines.push(buildSprint2DInternalCandidateSummary_(matchResult, 5));
  lines.push('');
  lines.push('Recomendación:');
  lines.push('Revisar manualmente los servicios candidatos antes de generar una previsualización para el cliente.');

  return lines.join('\n');
}

/**
 * Genera respuesta segura para seguimiento de cotizacion previa.
 *
 * @param {Object} extraction Extraccion normalizada.
 * @param {Object} decision Decision de decideCatalogAction().
 * @param {Object} matchResult Resultado de findCatalogMatches().
 * @return {string} Texto final.
 */
function buildFollowUpResponseText(extraction, decision, matchResult) {
  var data = validateExtractedQuoteRequest(extraction || {});
  var mentionsDiscount = data.requiere_descuento_unam === true ||
    sprint2DTextMentionsDiscountUnam_(data.resumen_cliente) ||
    sprint2DTextMentionsDiscountUnam_((data.preguntas_adicionales || []).join(' '));
  var lines = [];

  lines.push('Estimado/a,');
  lines.push('');
  lines.push('Gracias por su mensaje.');
  lines.push('');
  lines.push('Con gusto revisamos la duda relacionada con la cotización previa. Para confirmar si el costo incluye descuento UNAM o aclarar diferencias entre opciones, es necesario revisar la cotización emitida y las condiciones del proyecto.');

  if (mentionsDiscount) {
    lines.push('');
    lines.push('El descuento UNAM depende de las condiciones administrativas aplicables y del tipo de transferencia o proyecto.');
  }

  lines.push('');
  lines.push('En breve le compartiremos la aclaración correspondiente.');
  lines.push('');
  lines.push('Saludos cordiales,');

  return lines.join('\n');
}

/**
 * Genera una previsualizacion segura para cliente sin calcular cotizacion formal.
 *
 * @param {Object} extraction Extraccion normalizada.
 * @param {Object} decision Decision de decideCatalogAction().
 * @param {Object} matchResult Resultado de findCatalogMatches().
 * @return {string} Texto final.
 */
function buildPrevisualizationText(extraction, decision, matchResult, emailMeta) {
  return buildNumericPrevisualizationText(extraction, decision, matchResult, emailMeta);
}

/**
 * Funcion principal de Sprint 2D.
 *
 * @param {Object} extraction Extraccion normalizada.
 * @param {Object} decision Decision de decideCatalogAction().
 * @param {Object} matchResult Resultado de findCatalogMatches().
 * @return {string} Texto final segun accion.
 */
function buildFinalResponseText(extraction, decision, matchResult,emailMeta) {
  return buildFinalResponseTextV2_1(extraction, decision, matchResult, emailMeta);
}

/**
 * Prueba Sprint 2D con los mismos 7 textos de testGeneralCatalogMatching().
 */
function testSprint2DResponseGeneration() {
  var texts = [
    'Hola, quiero cotizar secuenciacion shotgun para 9 muestras de ADN de corales. Cual es la concentracion necesaria por muestra?',
    'Me gustaria solicitar la cotizacion de servicios de secuenciacion masiva en Illumina para 2 muestras y 3 replicas.',
    'Quiero cotizar RNAseq para 12 muestras de RNA de tejido vegetal.',
    'Necesito secuenciar amplicones 16S para 40 muestras ambientales.',
    'Me interesa un servicio de Nanopore para lecturas largas de ADN bacteriano.',
    'Necesito analisis bioinformatico de ensamblado y anotacion.',
    'Gracias por la cotizacion. El costo ya incluye descuento UNAM?'
  ];

  texts.forEach(function(text, index) {
    var extraction = extractQuoteRequestWithOpenAI(text);
    var catalog = getCatalog();
    var matchResult = findCatalogMatches(extraction, catalog);
    var decision = decideCatalogAction(extraction, matchResult);
    var finalText = buildFinalResponseText(extraction, decision, matchResult);

    Logger.log('================ SPRINT 2D CASO ' + (index + 1) + ' ================');
    Logger.log('Texto original:');
    Logger.log(text);
    Logger.log('Action: ' + decision.action);
    Logger.log('Confidence: ' + decision.confidence);
    Logger.log('Query usada: ' + (matchResult.query || 'Sin query'));
    Logger.log('Texto final generado:');
    Logger.log(finalText);
  });
}

/**
 * Sobrescribe la prueba end-to-end para incluir texto final de Sprint 2D.
 * Se declara al final para no alterar la implementacion previa del Sprint 2C.
 */
function testSprint2EndToEnd() {
  var emailText = 'Hola, quiero cotizar secuenciacion shotgun para 9 muestras de ADN de corales. Cual es la concentracion necesaria por muestra?';
  var extraction = extractQuoteRequestWithOpenAI(emailText);
  var catalog = getCatalog();
  var matchResult = findCatalogMatches(extraction, catalog);
  var decision = decideCatalogAction(extraction, matchResult);
  var finalText = buildFinalResponseText(extraction, decision, matchResult);

  Logger.log('JSON extraido:');
  Logger.log(JSON.stringify(extraction, null, 2));
  Logger.log('Query usada:');
  Logger.log(matchResult.query);
  Logger.log('Decision:');
  Logger.log(JSON.stringify(decision, null, 2));
  Logger.log('Texto final generado:');
  Logger.log(finalText);
}

function normalizeSprint2DMatches_(matches) {
  if (!matches) {
    return [];
  }

  if (matches.matches && Array.isArray(matches.matches)) {
    return matches.matches;
  }

  if (Array.isArray(matches)) {
    return matches;
  }

  return [];
}

function normalizeSprint2DMissingList_(items) {
  var result = [];
  var seen = {};

  (items || []).forEach(function(item) {
    var text = String(item || '').trim();
    var key;

    if (!text) {
      return;
    }

    key = normalizeText(text);
    if (!seen[key]) {
      seen[key] = true;
      result.push(text);
    }
  });

  return result;
}

function buildSprint2DQuestionsFromMissing_(missing) {
  var questionMap = {
    'si es adn o rna': '¿El material a analizar es ADN, RNA o ambos?',
    'si requiere extraccion': '¿Requiere extracción de material genético o enviará el ADN/RNA ya extraído?',
    'adn o rna': '¿El material a analizar es ADN, RNA o ambos?',
    'material': '¿El material a analizar es ADN, RNA o ambos?',
    'numero_muestras': '¿Cuántas muestras desea procesar?',
    'tipo_muestra': '¿Qué tipo de muestra enviará? Por ejemplo: ambiental, cultivo, tejido, sangre, etc.',
    'organismo': '¿Qué organismo o grupo biológico está estudiando?',
    'profundidad_lecturas': '¿Qué profundidad de secuenciación o número de lecturas requiere?',
    'numero de muestras': '¿Cuántas muestras desea procesar?',
    'tipo de muestra': '¿Qué tipo de muestra enviará? Por ejemplo: ambiental, cultivo, tejido, sangre, etc.',
    'si requiere extraccion': '¿Requiere extracción de material genético o enviará el ADN/RNA ya extraído?',
    'alcance del proyecto': '¿Cuál es el objetivo o alcance del proyecto?',
    'organismo estudiado': '¿Qué organismo o grupo biológico está estudiando?',
    'tamano del genoma': '¿Conoce el tamaño aproximado del genoma?',
    'profundidad o numero de lecturas requeridas': '¿Qué profundidad de secuenciación o número de lecturas requiere?',
    'plataforma deseada': '¿Tiene alguna plataforma deseada, por ejemplo Illumina, Nanopore, NovaSeq, NextSeq o MiSeq?',
    'servicio solicitado': '¿Qué servicio requiere cotizar?'
  };
  var questions = [];
  var seen = {};

  missing.forEach(function(item) {
    var key = normalizeText(item);
    var question = questionMap[key] || buildGenericSprint2DQuestion_(item);
    var questionKey = normalizeText(question);

    if (!seen[questionKey]) {
      seen[questionKey] = true;
      questions.push(question);
    }
  });

  return questions;
}

function buildGenericSprint2DQuestion_(missingItem) {
  var text = String(missingItem || '').trim();

  if (!text) {
    return '¿Podría compartir más detalles técnicos del servicio requerido?';
  }

  return '¿Podría confirmar la información faltante sobre ' + text + '?';
}

function buildSprint2DInternalCandidateSummary_(matches, limit) {
  var list = normalizeSprint2DMatches_(matches).slice(0, limit || 5);
  var lines = [];

  if (list.length === 0) {
    return 'No se encontraron servicios candidatos seguros en el catálogo.';
  }

  list.forEach(function(match, index) {
    var item = match.item || {};
    var priceInfo = getUsablePriceFromCatalogItem(item);

    lines.push(
      (index + 1) + '. sku=' + String(item.sku || '') +
      ' | servicio=' + String(item.servicio || '') +
      ' | plataforma=' + String(item.plataforma || '') +
      ' | score=' + (Number(match.score) || 0) +
      ' | precio_referencia=' + formatCurrencyMXN(priceInfo.price) +
      ' | fuente_precio=' + priceInfo.source
    );
  });

  return lines.join('\n');
}

function appendSprint2DBullets_(lines, items, emptyText) {
  if (!items || items.length === 0) {
    lines.push('- ' + emptyText);
    return;
  }

  items.forEach(function(item) {
    lines.push('- ' + item);
  });
}

function sprint2DTextMentionsDiscountUnam_(text) {
  var normalized = normalizeText(text);

  return normalized.indexOf('descuento unam') !== -1 ||
    (normalized.indexOf('descuento') !== -1 && normalized.indexOf('unam') !== -1);
}

function parseSprint2DNumber_(value) {
  var parsed;

  if (value === null || value === undefined || value === '') {
    return null;
  }

  if (typeof value === 'number') {
    return isFinite(value) ? value : null;
  }

  parsed = Number(String(value).replace(/[$,\s]/g, ''));

  if (!isFinite(parsed)) {
    return null;
  }

  return parsed;
}

function formatSprint2DNumberWithCommas_(value) {
  var fixed = (Math.round(value * 100) / 100).toFixed(2);
  var parts = fixed.split('.');
  var integerPart = parts[0];
  var sign = '';

  if (integerPart.charAt(0) === '-') {
    sign = '-';
    integerPart = integerPart.slice(1);
  }

  integerPart = integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

  return sign + integerPart + '.' + parts[1];
}
