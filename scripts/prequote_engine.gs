/**
 * Sprint 2E.1: precotizacion estimada segura usando solo precios del catalogo.
 *
 * No usa OpenAI para calcular precios, no modifica catalogo y no envia correos.
 */

/**
 * Convierte valores de Sheets a numero.
 *
 * @param {*} value Valor de hoja o texto.
 * @return {number|null} Numero parseado o null.
 */
function parsePriceNumber_(value) {
  var cleaned;
  var parsed;

  if (value === null || value === undefined || value === '') {
    return null;
  }

  if (typeof value === 'number') {
    return isFinite(value) ? value : null;
  }

  cleaned = String(value).replace(/[$,\s]/g, '');

  if (cleaned === '') {
    return null;
  }

  parsed = Number(cleaned);

  if (!isFinite(parsed)) {
    return null;
  }

  return parsed;
}

/**
 * Obtiene desglose de precio desde catalogo sin usar costo_unam.
 *
 * @param {Object} item Item de catalogo.
 * @return {Object} Desglose de precio e IVA.
 */
function getCatalogPriceBreakdown_(item) {
  var safeItem = item || {};
  var unitBeforeIva = roundMoney_(item && item.costo_unitario_antes_iva);
  var iva = roundMoney_(item && item.iva);
  var totalWithIva = roundMoney_(item && item.total_con_iva);
  var warnings = [];
  var source = 'none';

  if (totalWithIva === null && unitBeforeIva !== null && iva !== null) {
    totalWithIva = roundMoney_(unitBeforeIva + iva);
    warnings.push('total_con_iva calculado a partir de precio unitario e IVA.');
  }

  if (iva === null && unitBeforeIva !== null && totalWithIva !== null) {
    iva = roundMoney_(totalWithIva - unitBeforeIva);
    warnings.push('IVA calculado a partir de total_con_iva y precio unitario.');
  }

  if (unitBeforeIva !== null) {
    source = 'costo_unitario_antes_iva';
  }

  if (totalWithIva !== null) {
    source = 'total_con_iva';
  }

  if (unitBeforeIva !== null && iva === null && totalWithIva === null) {
    warnings.push('No hay IVA ni total_con_iva disponible.');
  }

  return {
    unit_before_iva: unitBeforeIva,
    iva: iva,
    total_with_iva: totalWithIva,
    source: source,
    warnings: warnings
  };
}

/**
 * Indica si un item del catalogo tiene precio usable.
 *
 * @param {Object} item Item de catalogo.
 * @return {boolean} true si hay precio mayor que 0.
 */
function isCatalogItemPriced_(item) {
  var priceInfo = getUsablePriceFromCatalogItem(item);
  return !!(priceInfo && priceInfo.price && priceInfo.price > 0);
}

/**
 * Determina la cantidad para un item del catalogo.
 *
 * Regla Sprint 2E.1: solo se usa numero_muestras de la extraccion.
 *
 * @param {Object} extraction Extraccion normalizada.
 * @param {Object} item Item de catalogo, reservado para reglas futuras.
 * @return {Object} { quantity: number|null, reason: string }.
 */
function getQuantityForCatalogItem_(extraction, item) {
  var data = validateExtractedQuoteRequest(extraction || {});
  var quantity = parsePriceNumber_(data.numero_muestras);

  if (quantity !== null && quantity > 0) {
    return {
      quantity: quantity,
      reason: 'Se usa numero_muestras de la extracción.'
    };
  }

  return {
    quantity: null,
    reason: 'No hay número de muestras disponible.'
  };
}

/**
 * Reordena matches para precotizacion sin eliminar candidatos.
 *
 * @param {Object} extraction Extraccion normalizada.
 * @param {Object[]} matches Matches originales.
 * @return {Object[]} Nueva lista priorizada.
 */
function prioritizeMatchesForPrequote_(extraction, matches) {
  var data = validateExtractedQuoteRequest(extraction || {});
  var queryText = normalizeText([
    data.query_servicio,
    data.servicio_mencionado,
    data.resumen_cliente,
    data.material,
    data.plataforma_mencionada,
    (data.preguntas_adicionales || []).join(' ')
  ].join(' '));
  var mentionsRnaseq = sprint2E1HasAny_(queryText, ['rnaseq', 'rna seq', 'rna-seq', 'transcriptoma', 'rna']);
  var mentionsIllumina = sprint2E1HasAny_(queryText, ['illumina', 'nextseq', 'novaseq', 'miseq']);
  var mentionsNanopore = sprint2E1HasAny_(queryText, ['nanopore']);
  var mentionsAmplicon = sprint2E1HasAny_(queryText, ['amplicon', 'amplicones', '16s', 'its']);
  var mentionsShotgun = sprint2E1HasAny_(queryText, ['shotgun']);
  var prioritized = (matches || []).map(function(match, index) {
    var item = match.item || {};
    var serviceText = normalizeText([item.servicio, item.aliases].join(' '));
    var platformText = normalizeText(item.plataforma);
    var notesText = normalizeText([item.notas, item.ciclos].join(' '));
    var fullText = normalizeText([serviceText, platformText, notesText].join(' '));
    var originalScore = Number(match.score) || 0;
    var internalScore = originalScore;
    var copy = sprint2E1CopyMatch_(match);

    if (mentionsRnaseq) {
      if (sprint2E1HasAny_(serviceText + ' ' + platformText, ['rnaseq', 'rna seq', 'rna-seq', 'rna'])) {
        internalScore += 18;
      }
      if (sprint2E1HasAny_(platformText, ['illumina'])) {
        internalScore += 10;
      }
      if (sprint2E1HasAny_(fullText, ['2x75', '2 75'])) {
        internalScore += 8;
      }
    }

    if (mentionsIllumina && sprint2E1HasAny_(platformText, ['illumina', 'nextseq', 'novaseq', 'miseq'])) {
      internalScore += 12;
    }

    if (mentionsNanopore && sprint2E1HasAny_(platformText, ['nanopore'])) {
      internalScore += 15;
    }

    if (mentionsAmplicon && sprint2E1HasAny_(serviceText, ['amplicon', 'amplicones', '16s', 'its'])) {
      internalScore += 15;
    }

    if (mentionsShotgun && sprint2E1HasAny_(serviceText + ' ' + notesText, ['shotgun', 'genomico', 'genomica', 'genómico', 'genómica', 'metagenomica', 'metagenómica'])) {
      internalScore += 15;
    }

    copy.internal_prequote_score = internalScore;
    copy._prequote_original_index = index;
    return copy;
  });

  function roundMoney_(value) {
  var numberValue = parsePriceNumber_(value);

  if (numberValue === null) {
    return null;
  }

  return Math.round(numberValue * 100) / 100;
}

  prioritized.sort(function(a, b) {
    var internalDiff = (Number(b.internal_prequote_score) || 0) - (Number(a.internal_prequote_score) || 0);
    var scoreDiff;

    if (internalDiff !== 0) {
      return internalDiff;
    }

    scoreDiff = (Number(b.score) || 0) - (Number(a.score) || 0);
    if (scoreDiff !== 0) {
      return scoreDiff;
    }

    return (Number(a._prequote_original_index) || 0) - (Number(b._prequote_original_index) || 0);
  });

  return prioritized.map(function(match) {
    delete match._prequote_original_index;
    return match;
  });
}

/**
 * Construye lineas numericas de precotizacion con matches razonables.
 *
 * @param {Object} extraction Extraccion normalizada.
 * @param {Object} matchResult Resultado de findCatalogMatches().
 * @param {number} limit Maximo de matches a considerar.
 * @return {Object} { lines: Array, totals: Object, warnings: string[] }.
 */
function buildQuotePreviewLines_(extraction, matchResult, limit, emailMeta) {
  var data = validateExtractedQuoteRequest(extraction || {});
  var maxItems = limit || 5;
  var scoreThreshold = 15;
  var originalMatches = normalizeSprint2DMatches_(matchResult);
  var matches = prioritizeMatchesForPrequote_(data, originalMatches).filter(function(match) {
    return (Number(match && match.score) || 0) >= scoreThreshold;
  }).slice(0, maxItems);
  var lines = [];
  var totals = {
    total_before_iva: 0,
    total_iva: 0,
    total_with_iva: 0
  };
  var counts = {
    before_iva: 0,
    iva: 0,
    with_iva: 0
  };
  var warnings = [];

  if (matches.length === 0) {
    return {
      lines: [],
      totals: {
        total_before_iva: null,
        total_iva: null,
        total_with_iva: null
      },
      warnings: ['No hay candidatos con score suficiente para precotización.']
    };
  }

  matches.forEach(function(match) {
    var item = match.item || {};
    var priceBreakdown = getCatalogPriceBreakdownForClient_(item, data, emailMeta);
    var quantityInfo = getQuantityForCatalogItem_(extraction, item);
    var quantity = quantityInfo.quantity;
    var subtotalBeforeIva = null;
    var subtotalIva = null;
    var subtotalWithIva = null;
    var notes = [];

    priceBreakdown.warnings.forEach(function(warning) {
      notes.push(warning);
    });

    if (priceBreakdown.source === 'total_con_iva') {
      notes.push('Precio base tomado de total_con_iva.');
    } else if (priceBreakdown.source === 'costo_unitario_antes_iva') {
      notes.push('Precio base tomado de costo_unitario_antes_iva.');
    }

    if (quantity === null) {
      notes.push('No hay número de muestras; no se calcularon subtotales.');
      sprint2E1PushUnique_(warnings, 'No hay número de muestras; no se calcularon subtotales.');
    }

    if (priceBreakdown.total_with_iva === null && priceBreakdown.unit_before_iva === null) {
      notes.push('El candidato no tiene precio suficiente en catálogo.');
      sprint2E1PushUnique_(warnings, 'El candidato no tiene precio suficiente en catálogo.');
    }

    if (quantity !== null && priceBreakdown.unit_before_iva !== null) {
      subtotalBeforeIva = quantity * priceBreakdown.unit_before_iva;
      totals.total_before_iva += subtotalBeforeIva;
      counts.before_iva++;
    }

    if (quantity !== null && priceBreakdown.iva !== null) {
      subtotalIva = quantity * priceBreakdown.iva;
      totals.total_iva += subtotalIva;
      counts.iva++;
    }

    if (quantity !== null && priceBreakdown.total_with_iva !== null) {
      subtotalWithIva = quantity * priceBreakdown.total_with_iva;
      totals.total_with_iva += subtotalWithIva;
      counts.with_iva++;
    }

    lines.push({
      sku: String(item.sku || 'SKU no disponible').trim(),
      servicio: String(item.servicio || 'Servicio sin nombre').trim(),
      plataforma: String(item.plataforma || 'No especificada').trim(),
      unidad_cobro: String(item.unidad_cobro || 'No especificada').trim(),
      quantity: quantity,
      unit_before_iva: priceBreakdown.unit_before_iva,
      iva: priceBreakdown.iva,
      total_with_iva: priceBreakdown.total_with_iva,
      subtotal_before_iva: subtotalBeforeIva,
      subtotal_iva: subtotalIva,
      subtotal_with_iva: subtotalWithIva,
      price_source: priceBreakdown.source,
      pricing_type: priceBreakdown.pricing_type,
      score: Number(match.score) || 0,
      internal_prequote_score: Number(match.internal_prequote_score) || Number(match.score) || 0,
      notes: notes
    });
  });

  return {
    lines: lines,
    totals: {
      total_before_iva: counts.before_iva > 0 ? totals.total_before_iva : null,
      total_iva: counts.iva > 0 ? totals.total_iva : null,
      total_with_iva: counts.with_iva > 0 ? totals.total_with_iva : null
    },
    warnings: warnings
  };
}

/**
 * Formatea lineas numericas de precotizacion como texto legible.
 *
 * @param {Object} quotePreview Objeto devuelto por buildQuotePreviewLines_().
 * @return {string} Texto para cliente.
 */
function formatQuotePreviewLinesText_(quotePreview) {
  var preview = quotePreview || {};
  var linesData = preview.lines || [];
  var totals = preview.totals || {};
  var output = [];

  if (linesData.length === 0) {
    output.push('No fue posible calcular montos con los datos actuales.');
  }

  linesData.forEach(function(line, index) {
    var title = String(line.sku || 'SKU no disponible').trim() +
      ' — ' +
      String(line.servicio || 'Servicio sin nombre').trim();

    output.push((index + 1) + '. ' + title);
    output.push('   Plataforma: ' + String(line.plataforma || 'No especificada').trim());
    output.push('   Unidad de cobro: ' + String(line.unidad_cobro || 'No especificada').trim());
    if (line.pricing_type === 'UNAM') {
      output.push('   Tipo de tarifa: UNAM, sujeta a validación administrativa');
    } else {
      output.push('   Tipo de tarifa: General');
    }
    output.push('   Cantidad: ' + sprint2E1FormatNullableNumber_(line.quantity));
    output.push('   Precio unitario antes de IVA: ' + sprint2E1FormatNullableCurrency_(line.unit_before_iva));
    if (line.pricing_type === 'UNAM') {
      output.push('   IVA por unidad: Incluido/no desglosado en tarifa UNAM');
    } else {
      output.push('   IVA por unidad: ' + formatCurrencyMXN(line.iva));
    }
    output.push('   Total con IVA por unidad: ' + sprint2E1FormatNullableCurrency_(line.total_with_iva));
    output.push('   Subtotal antes de IVA: ' + sprint2E1FormatNullableCurrency_(line.subtotal_before_iva, 'No calculable'));
    if (line.pricing_type === 'UNAM') {
      output.push('   IVA estimado: Incluido/no desglosado en tarifa UNAM');
    } else {
      output.push('   IVA estimado: ' + formatCurrencyMXN(line.subtotal_iva));
    }
    output.push('   Subtotal con IVA: ' + sprint2E1FormatNullableCurrency_(line.subtotal_with_iva, 'No calculable'));
    output.push('');
  });

  output.push('Total estimado antes de IVA: ' + sprint2E1FormatNullableCurrency_(totals.total_before_iva, 'No calculable'));
  output.push('IVA estimado total: ' + sprint2E1FormatNullableCurrency_(totals.total_iva, 'No calculable'));
  output.push('Total estimado con IVA: ' + sprint2E1FormatNullableCurrency_(totals.total_with_iva, 'No calculable'));

  return output.join('\n').trim();
}

/**
 * Genera texto de cliente con numeros de referencia calculados desde catalogo.
 *
 * @param {Object} extraction Extraccion normalizada.
 * @param {Object} decision Decision de decideCatalogAction().
 * @param {Object} matchResult Resultado de findCatalogMatches().
 * @return {string} Texto final de precotizacion.
 */
function buildNumericPrevisualizationText(extraction, decision, matchResult, emailMeta) {
  var data = validateExtractedQuoteRequest(extraction || {});
  var quotePreview = buildQuotePreviewLines_(data, matchResult, 1, emailMeta);
  var lines = [];

  lines.push('Estimado/a,');
  lines.push('');
  lines.push('Gracias por contactarnos.');
  lines.push('');

  if (data.numero_muestras) {
    lines.push('Tomamos como referencia la información proporcionada para ' + data.numero_muestras + ' muestra(s).');
    lines.push('');
  }

  lines.push('Con base en la información proporcionada, preparamos la siguiente precotización estimada con el servicio candidato más cercano en catálogo:');
  lines.push('');

  if (quotePreview.lines.length === 0) {
    lines.push('No fue posible calcular montos con los datos actuales, pero se identificaron servicios candidatos para revisión.');
  } else {
    lines.push(formatQuotePreviewLinesText_(quotePreview));
  }

  if (decision && decision.action && decision.action !== 'previsualizar') {
    lines.push('');
    lines.push('El sistema detectó que faltan datos o que la solicitud requiere validación; aun así se muestra una estimación preliminar basada en el servicio candidato más cercano.');
  }

  lines.push('');
  lines.push('Esta precotización requiere revisión humana antes de emitir una cotización formal.');
  lines.push('');
  lines.push('Los montos pueden variar según las condiciones técnicas finales, el tipo de muestra, el alcance del proyecto y las políticas administrativas aplicables.');

  if (data.preguntas_adicionales && data.preguntas_adicionales.length > 0) {
    lines.push('');
    lines.push('Sobre sus preguntas adicionales, serán confirmadas durante la revisión técnica.');
  }

  lines.push('');
  lines.push('Saludos cordiales,');

  return lines.join('\n').replace(/\n{3,}/g, '\n\n');
}

/**
 * Decide si se adjunta precotizacion estimada aunque la accion pida revision o datos.
 *
 * @param {Object} decision Decision de decideCatalogAction().
 * @param {Object} matchResult Resultado de findCatalogMatches().
 * @return {boolean} true si hay candidato razonable.
 */
function shouldAttachPrequote_(decision, matchResult) {
  var action = decision && decision.action;
  var matches = normalizeSprint2DMatches_(matchResult);

  if (action === 'seguimiento') {
    return false;
  }

  return matches.some(function(match) {
    return (Number(match && match.score) || 0) >= 15;
  });
}

/**
 * Funcion principal alternativa Sprint 2E.1.
 *
 * @param {Object} extraction Extraccion normalizada.
 * @param {Object} decision Decision de decideCatalogAction().
 * @param {Object} matchResult Resultado de findCatalogMatches().
 * @return {string} Texto final segun politica 2E.1.
 */
function buildFinalResponseTextV2_1(extraction, decision, matchResult, emailMeta) {
  var action = decision && decision.action;

  if (action === 'seguimiento') {
    return sprint2E1EnsureHumanReviewNotice_(buildFollowUpResponseText(extraction, decision, matchResult));
  }

  if (shouldAttachPrequote_(decision, matchResult)) {
    return buildNumericPrevisualizationText(extraction, decision, matchResult, emailMeta);
  }

  if (action === 'pedir_informacion') {
    return sprint2E1EnsureHumanReviewNotice_(buildRequestInfoEmailText(extraction, decision, matchResult));
  }

  if (action === 'revision_humana') {
    return sprint2E1EnsureHumanReviewNotice_(buildHumanReviewText(extraction, decision, matchResult));
  }

  if (action === 'previsualizar') {
    return buildPrevisualizationText(extraction, decision, matchResult, emailMeta);
  }

  return sprint2E1EnsureHumanReviewNotice_([
    'REVISIÓN MANUAL REQUERIDA',
    '',
    'No fue posible determinar una acción segura para esta solicitud.',
    'Revisar manualmente la extracción, los candidatos del catálogo y las condiciones del proyecto antes de responder al cliente.'
  ].join('\n'));
}

/**
 * Prueba Sprint 2E con casos representativos.
 */
function testSprint2EQuotePreview() {
  var cases = [
    'Quiero cotizar RNAseq para 12 muestras de RNA de tejido vegetal.',
    'Necesito secuenciar amplicones 16S para 40 muestras ambientales.',
    'Hola, quiero cotizar secuenciacion shotgun para 9 muestras de ADN de corales.',
    'Me interesa un servicio de Nanopore para lecturas largas de ADN bacteriano.'
  ];

  cases.forEach(function(text, index) {
    var extraction = extractQuoteRequestWithOpenAI(text);
    var catalog = getCatalog();
    var matchResult = findCatalogMatches(extraction, catalog);
    var decision = decideCatalogAction(extraction, matchResult);
    var quotePreview = buildQuotePreviewLines_(extraction, matchResult, 5);
    var finalText = buildFinalResponseText(extraction, decision, matchResult);

    Logger.log('================ SPRINT 2E CASO ' + (index + 1) + ' ================');
    Logger.log('Caso:');
    Logger.log(text);
    Logger.log('Action: ' + decision.action);
    Logger.log('Confidence: ' + decision.confidence);
    Logger.log('Query: ' + (matchResult.query || 'Sin query'));
    Logger.log('QuotePreview JSON:');
    Logger.log(JSON.stringify(quotePreview, null, 2));
    Logger.log('Texto final:');
    Logger.log(finalText);
  });
}

/**
 * Esta funcion es solo de prueba. No usar para produccion porque fuerza la accion.
 */
function testForcePreviewForSprint2E() {
  var text = 'Quiero cotizar RNAseq para 12 muestras de RNA de tejido vegetal.';
  var extraction = extractQuoteRequestWithOpenAI(text);
  var catalog = getCatalog();
  var matchResult = findCatalogMatches(extraction, catalog);
  var decision = decideCatalogAction(extraction, matchResult);
  var finalText;

  decision.action = 'previsualizar';
  finalText = buildFinalResponseText(extraction, decision, matchResult);

  Logger.log('================ SPRINT 2E FORCE PREVIEW ================');
  Logger.log(finalText);
}

/**
 * Prueba politica Sprint 2E.1 para precotizar si hay candidato razonable.
 */
function testSprint2E1PrequotePolicy() {
  var cases = [
    'Quiero cotizar RNAseq para 12 muestras de RNA de tejido vegetal.',
    'Necesito secuenciar amplicones 16S para 40 muestras ambientales.',
    'Hola, quiero cotizar secuenciacion shotgun para 9 muestras de ADN de corales.',
    'Me interesa un servicio de Nanopore para lecturas largas de ADN bacteriano.',
    'Me gustaria solicitar la cotizacion de servicios de secuenciacion masiva en Illumina para 2 muestras y 3 replicas.',
    'Gracias por la cotizacion. El costo ya incluye descuento UNAM?'
  ];

  cases.forEach(function(text, index) {
    var extraction = extractQuoteRequestWithOpenAI(text);
    var catalog = getCatalog();
    var matchResult = findCatalogMatches(extraction, catalog);
    var decision = decideCatalogAction(extraction, matchResult);
    var originalMatches = normalizeSprint2DMatches_(matchResult);
    var prioritizedMatches = prioritizeMatchesForPrequote_(extraction, originalMatches);
    var quotePreview = buildQuotePreviewLines_(extraction, matchResult, 1);
    var finalText = buildFinalResponseText(extraction, decision, matchResult);

    Logger.log('================ SPRINT 2E.1 CASO ' + (index + 1) + ' ================');
    Logger.log('Caso:');
    Logger.log(text);
    Logger.log('Action original: ' + decision.action);
    Logger.log('Confidence: ' + decision.confidence);
    Logger.log('Query: ' + (matchResult.query || 'Sin query'));
    Logger.log('Top match original:');
    Logger.log(JSON.stringify(sprint2E1SummarizeMatch_(originalMatches[0]), null, 2));
    Logger.log('Top match priorizado:');
    Logger.log(JSON.stringify(sprint2E1SummarizeMatch_(prioritizedMatches[0]), null, 2));
    Logger.log('QuotePreview JSON:');
    Logger.log(JSON.stringify(quotePreview, null, 2));
    Logger.log('Texto final:');
    Logger.log(finalText);
  });
}

/**
 * Prueba desglose de precios en un servicio RNAseq.
 */
function testPriceBreakdownSprint2E1() {
  var catalog = getCatalog();
  var rnaseqItem = null;

  catalog.some(function(item) {
    var text = normalizeText([
      item.servicio,
      item.aliases,
      item.plataforma,
      item.notas
    ].join(' '));

    if (sprint2E1HasAny_(text, ['rnaseq', 'rna seq', 'rna-seq', 'transcriptoma', 'rna'])) {
      rnaseqItem = item;
      return true;
    }

    return false;
  });

  if (!rnaseqItem) {
    Logger.log('No se encontró servicio RNAseq en catálogo.');
    return;
  }

  Logger.log('SKU: ' + String(rnaseqItem.sku || 'SKU no disponible'));
  Logger.log('Servicio: ' + String(rnaseqItem.servicio || 'Servicio sin nombre'));
  Logger.log('costo_unitario_antes_iva: ' + String(rnaseqItem.costo_unitario_antes_iva || ''));
  Logger.log('iva: ' + String(rnaseqItem.iva || ''));
  Logger.log('total_con_iva: ' + String(rnaseqItem.total_con_iva || ''));
  Logger.log('getCatalogPriceBreakdown_ result:');
  Logger.log(JSON.stringify(getCatalogPriceBreakdown_(rnaseqItem), null, 2));
}


/**
 * Prueba que RNAseq 2x75 suba en prioridad si existe en catalogo.
 */
function testForceRNAseq2x75Preference_() {
  var text = 'Quiero cotizar RNAseq 2x75 para 12 muestras de RNA de tejido vegetal.';
  var extraction = extractQuoteRequestWithOpenAI(text);
  var catalog = getCatalog();
  var matchResult = findCatalogMatches(extraction, catalog);
  var prioritizedMatches = prioritizeMatchesForPrequote_(extraction, normalizeSprint2DMatches_(matchResult));
  var has2x75 = prioritizedMatches.some(function(match) {
    var item = match.item || {};
    var itemText = normalizeText([item.servicio, item.aliases, item.notas, item.ciclos].join(' '));
    return sprint2E1HasAny_(itemText, ['2x75', '2 75']);
  });

  if (!has2x75) {
    Logger.log('No se encontró candidato RNAseq 2x75 en catálogo; no se fuerza.');
    return;
  }

  Logger.log('Top match priorizado para RNAseq 2x75:');
  Logger.log(JSON.stringify(sprint2E1SummarizeMatch_(prioritizedMatches[0]), null, 2));
}

function sprint2E1HasAny_(text, terms) {
  var normalized = normalizeText(text);

  return (terms || []).some(function(term) {
    return normalized.indexOf(normalizeText(term)) !== -1;
  });
}

function sprint2E1PushUnique_(list, value) {
  if (list.indexOf(value) === -1) {
    list.push(value);
  }
}

function sprint2E1FormatNullableCurrency_(value, fallback) {
  if (value === null || value === undefined) {
    return fallback || 'No disponible';
  }

  return formatCurrencyMXN(value);
}

function sprint2E1FormatNullableNumber_(value) {
  if (value === null || value === undefined) {
    return 'No disponible';
  }

  return String(value);
}

function sprint2E1CopyMatch_(match) {
  var copy = {};
  var key;

  for (key in (match || {})) {
    if (Object.prototype.hasOwnProperty.call(match, key)) {
      copy[key] = match[key];
    }
  }

  return copy;
}

function isUnamClient_(extraction, emailMeta) {
  var data = validateExtractedQuoteRequest(extraction || {});
  var from = normalizeText(emailMeta && emailMeta.from);

  if (data.institucion_unam === true) {
    return true;
  }

  if (from.indexOf('@unam.mx') !== -1 || from.indexOf('.unam.mx') !== -1) {
    return true;
  }

  var text = normalizeText([
    data.resumen_cliente,
    data.servicio_mencionado,
    data.query_servicio,
    (data.preguntas_adicionales || []).join(' ')
  ].join(' '));

  if (
    text.indexOf('soy de la unam') !== -1 ||
    text.indexOf('somos de la unam') !== -1 ||
    text.indexOf('pertenezco a la unam') !== -1 ||
    text.indexOf('pertenecemos a la unam') !== -1 ||
    text.indexOf('instituto de la unam') !== -1 ||
    text.indexOf('universidad nacional autonoma de mexico') !== -1 ||
    (text.indexOf('facultad') !== -1 && text.indexOf('unam') !== -1) ||
    (text.indexOf('instituto') !== -1 && text.indexOf('unam') !== -1) ||
    (text.indexOf('laboratorio') !== -1 && text.indexOf('unam') !== -1)
  ) {
    return true;
  }

  return false;
}


function getCatalogPriceBreakdownForClient_(item, extraction, emailMeta) {
  var warnings = [];
  var isUnam = isUnamClient_(extraction, emailMeta);

  if (isUnam) {
    var costoUnam = roundMoney_(item && item.costo_unam);

    if (costoUnam !== null && costoUnam > 0) {
      return {
        pricing_type: 'UNAM',
        unit_before_iva: costoUnam,
        iva: null,
        total_with_iva: costoUnam,
        source: 'costo_unam',
        warnings: [
          'Precio tomado de costo_unam por posible cliente UNAM. Validar administrativamente antes de emitir cotización formal.'
        ]
      };
    }

    warnings.push('Cliente parece UNAM, pero no hay costo_unam disponible en catálogo.');
  }

  var normal = getCatalogPriceBreakdown_(item);

  return {
    pricing_type: 'GENERAL',
    unit_before_iva: normal.unit_before_iva,
    iva: normal.iva,
    total_with_iva: normal.total_with_iva,
    source: normal.source,
    warnings: (normal.warnings || []).concat(warnings)
  };
}

function sprint2E1SummarizeMatch_(match) {
  var item;

  if (!match) {
    return null;
  }

  item = match.item || {};

  return {
    sku: item.sku || null,
    servicio: item.servicio || null,
    plataforma: item.plataforma || null,
    score: Number(match.score) || 0,
    internal_prequote_score: Number(match.internal_prequote_score) || Number(match.score) || 0
  };
}

function sprint2E1EnsureHumanReviewNotice_(text) {
  var output = String(text || '').trim();
  var normalized = normalizeText(output);

  if (normalized.indexOf('revision humana') !== -1) {
    return output;
  }

  return [
    output,
    '',
    'Esta solicitud requiere revisión humana antes de emitir cualquier cotización.'
  ].join('\n');
}

function testSprint2E2UnamPricing() {
  var text = 'Hola, soy de la UNAM y quiero cotizar RNAseq para 12 muestras de RNA de tejido vegetal.';
  var emailMeta = {
    from: 'usuario@ciencias.unam.mx'
  };

  var extraction = extractQuoteRequestWithOpenAI(text);
  var catalog = getCatalog();
  var matchResult = findCatalogMatches(extraction, catalog);
  var decision = decideCatalogAction(extraction, matchResult);
  var quotePreview = buildQuotePreviewLines_(extraction, matchResult, 1, emailMeta);
  var finalText = buildFinalResponseText(extraction, decision, matchResult, emailMeta);

  Logger.log('================ TEST SPRINT 2E.2 UNAM ================');
  Logger.log('From: ' + emailMeta.from);
  Logger.log('JSON extraído:');
  Logger.log(JSON.stringify(extraction, null, 2));
  Logger.log('Decision:');
  Logger.log(JSON.stringify(decision, null, 2));
  Logger.log('Quote preview:');
  Logger.log(JSON.stringify(quotePreview, null, 2));
  Logger.log('Texto final:');
  Logger.log(finalText);
}
