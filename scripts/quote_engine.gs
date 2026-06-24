/**
 * Motor de cotizacion Sprint 1.
 *
 * No usa Gmail, OpenAI, UrlFetchApp ni librerias externas.
 * Lee exclusivamente la hoja "Cotizacion_normalizada".
 */

var CATALOG_SHEET_NAME = 'Cotizacion_normalizada';
var IVA_RATE = 0.16;

var NUMERIC_FIELDS = [
  'costo_unam',
  'costo_unitario_antes_iva',
  'iva',
  'total_con_iva'
];

var BOOLEAN_FIELDS = [
  'requiere_revision',
  'activo'
];

/**
 * Lee la hoja normalizada y devuelve filas como objetos.
 *
 * @return {Object[]} Catalogo normalizado.
 */
function getCatalog() {
  var spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = spreadsheet.getSheetByName(CATALOG_SHEET_NAME);

  if (!sheet) {
    throw new Error('No existe la hoja requerida: ' + CATALOG_SHEET_NAME);
  }

  var values = sheet.getDataRange().getValues();
  if (values.length < 2) {
    return [];
  }

  var headers = values[0].map(function(header) {
    return String(header || '').trim();
  });

  var catalog = [];

  for (var rowIndex = 1; rowIndex < values.length; rowIndex++) {
    var row = values[rowIndex];

    if (isEmptyRow_(row)) {
      continue;
    }

    var item = {};

    for (var colIndex = 0; colIndex < headers.length; colIndex++) {
      var key = headers[colIndex];
      if (!key) {
        continue;
      }

      var value = row[colIndex];

      if (NUMERIC_FIELDS.indexOf(key) !== -1) {
        value = parseNumber_(value);
      } else if (BOOLEAN_FIELDS.indexOf(key) !== -1) {
        value = parseBoolean_(value);
      } else if (value instanceof Date) {
        value = value;
      } else {
        value = String(value || '').trim();
      }

      item[key] = value;
    }

    catalog.push(item);
  }

  return catalog;
}

/**
 * Normaliza texto para busqueda flexible.
 *
 * @param {string} text Texto original.
 * @return {string} Texto en minusculas, sin acentos ni signos raros.
 */
function normalizeText(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9ñ\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Busca servicios en el catalogo con un score simple.
 *
 * @param {string} query Texto de busqueda.
 * @param {Object[]} catalog Catalogo devuelto por getCatalog().
 * @return {Object[]} Hasta 10 resultados ordenados por score descendente.
 */
function searchCatalog(query, catalog) {
  var normalizedQuery = normalizeText(query);
  if (!normalizedQuery) {
    return [];
  }

  var tokens = getSearchTokens_(normalizedQuery);
  var results = [];

  (catalog || []).forEach(function(item) {
    var fieldText = {
      servicio: normalizeText(item.servicio),
      aliases: normalizeText(item.aliases),
      tipo_solicitud: normalizeText(item.tipo_solicitud),
      plataforma: normalizeText(item.plataforma),
      categoria: normalizeText(item.categoria),
      notas: normalizeText(item.notas)
    };

    var score = 0;
    var matchedFields = [];

    score += scoreField_(fieldText.servicio, normalizedQuery, tokens, 12, 4, 'servicio', matchedFields);
    score += scoreField_(fieldText.aliases, normalizedQuery, tokens, 10, 4, 'aliases', matchedFields);
    score += scoreField_(fieldText.tipo_solicitud, normalizedQuery, tokens, 7, 3, 'tipo_solicitud', matchedFields);
    score += scoreField_(fieldText.plataforma, normalizedQuery, tokens, 6, 3, 'plataforma', matchedFields);
    score += scoreField_(fieldText.categoria, normalizedQuery, tokens, 3, 1, 'categoria', matchedFields);
    score += scoreField_(fieldText.notas, normalizedQuery, tokens, 2, 1, 'notas', matchedFields);

    if (score > 0) {
      results.push(copyWith_(item, {
        score: score,
        matched_fields: unique_(matchedFields).join(', ')
      }));
    }
  });

  return results
    .sort(function(a, b) {
      return b.score - a.score;
    })
    .slice(0, 10);
}

/**
 * Calcula una cotizacion a partir de lineas seleccionadas.
 *
 * Cada item puede ser una fila del catalogo con cantidad. Para esta version,
 * total_con_iva es el precio unitario final preferente; si falta, usa costo_unam.
 *
 * @param {Object[]} items Lineas seleccionadas.
 * @return {Object} Cotizacion calculada.
 */
function calculateQuote(items) {
  var quote = {
    lines: [],
    nonQuotableLines: [],
    reviewLines: [],
    subtotal: 0,
    iva: 0,
    total: 0
  };

  (items || []).forEach(function(item) {
    var quantity = parseNumber_(item.cantidad);
    if (!quantity || quantity <= 0) {
      quantity = 1;
    }

    var serviceName = String(item.servicio || item.sku || 'Servicio sin nombre').trim();

    if (item.activo === false) {
      quote.nonQuotableLines.push({
        servicio: serviceName,
        cantidad: quantity,
        motivo: 'Servicio inactivo'
      });
      return;
    }

    if (item.requiere_revision === true) {
      quote.reviewLines.push({
        servicio: serviceName,
        cantidad: quantity,
        motivo: item.motivo_revision || 'requiere revisión humana'
      });
      return;
    }

    var unitPrice = getUsableUnitPrice_(item);
    if (!unitPrice || unitPrice <= 0) {
      quote.nonQuotableLines.push({
        servicio: serviceName,
        cantidad: quantity,
        motivo: 'No hay precio usable en total_con_iva, costo_unam ni precio_unitario'
      });
      return;
    }

    var lineTotal = roundMoney_(unitPrice * quantity);
    var lineSubtotal = roundMoney_(lineTotal / (1 + IVA_RATE));
    var lineIva = roundMoney_(lineTotal - lineSubtotal);

    quote.lines.push({
      servicio: serviceName,
      sku: item.sku || '',
      cantidad: quantity,
      precio_unitario: roundMoney_(unitPrice),
      subtotal: lineSubtotal,
      iva: lineIva,
      total: lineTotal,
      unidad_cobro: item.unidad_cobro || '',
      notas: item.notas || ''
    });

    quote.subtotal += lineSubtotal;
    quote.iva += lineIva;
    quote.total += lineTotal;
  });

  quote.subtotal = roundMoney_(quote.subtotal);
  quote.iva = roundMoney_(quote.iva);
  quote.total = roundMoney_(quote.total);

  return quote;
}

/**
 * Construye el texto final de una previsualizacion de cotizacion.
 *
 * @param {Object} quote Cotizacion devuelta por calculateQuote().
 * @return {string} Texto listo para enviar o revisar.
 */
function buildQuoteText(quote) {
  var lines = [];

  lines.push('Hola,');
  lines.push('');
  lines.push('Con base en la informacion proporcionada, esta es una previsualizacion de cotizacion:');
  lines.push('');

  if (!quote || !quote.lines || quote.lines.length === 0) {
    lines.push('Por el momento no hay servicios cotizables con la informacion disponible.');
  } else {
    quote.lines.forEach(function(line, index) {
      lines.push(
        (index + 1) + '. ' + line.servicio +
        (line.unidad_cobro ? ' (' + line.unidad_cobro + ')' : '')
      );
      lines.push('   Cantidad: ' + line.cantidad);
      lines.push('   Precio unitario: ' + formatCurrency_(line.precio_unitario));
      lines.push('   Subtotal: ' + formatCurrency_(line.subtotal));
      lines.push('   IVA: ' + formatCurrency_(line.iva));
      lines.push('   Total: ' + formatCurrency_(line.total));
      lines.push('');
    });

    lines.push('Subtotal: ' + formatCurrency_(quote.subtotal));
    lines.push('IVA: ' + formatCurrency_(quote.iva));
    lines.push('Total: ' + formatCurrency_(quote.total));
  }

  if (quote && quote.reviewLines && quote.reviewLines.length > 0) {
    lines.push('');
    lines.push('Servicios detectados que requieren revisión humana:');
    quote.reviewLines.forEach(function(line) {
      lines.push('- ' + line.servicio + ': ' + (line.motivo || 'requiere revisión humana'));
    });
  }

  if (quote && quote.nonQuotableLines && quote.nonQuotableLines.length > 0) {
    lines.push('');
    lines.push('Servicios no cotizables automaticamente:');
    quote.nonQuotableLines.forEach(function(line) {
      lines.push('- ' + line.servicio + ': ' + line.motivo);
    });
  }

  lines.push('');
  lines.push('Nota: este texto es una previsualizacion generada para revision interna.');
  lines.push('La cotizacion final esta sujeta a validacion tecnica, disponibilidad, condiciones de la muestra y confirmacion administrativa.');

  return lines.join('\n');
}

/**
 * Construye una respuesta solicitando informacion tecnica faltante.
 *
 * @param {string[]|Object} missingInfo Informacion faltante detectada.
 * @param {Object[]} possibleServices Servicios posibles solo como contexto.
 * @return {string} Texto de aclaracion.
 */
function buildClarificationText(missingInfo, possibleServices) {
  var missing = normalizeMissingInfo_(missingInfo);
  var lines = [];

  lines.push('Hola,');
  lines.push('');
  lines.push('Gracias por la informacion. Para preparar una cotizacion adecuada necesitamos algunos datos tecnicos adicionales:');
  lines.push('');

  var questions = [
    'Confirmar si el servicio requiere extraccion o si las muestras se entregaran ya extraidas.',
    'Indicar el tipo de muestra y su estado de conservacion.',
    'Confirmar si el material es DNA o RNA.',
    'Describir el alcance del proyecto y el objetivo del analisis.',
    'Indicar el organismo o grupo taxonomico.',
    'Indicar el tamano aproximado del genoma, si se conoce.',
    'Definir la profundidad esperada o el numero de lecturas requeridas por muestra.',
    'Confirmar numero de muestras, replicas y plataforma deseada.'
  ];

  questions.forEach(function(question) {
    lines.push('- ' + question);
  });

  if (missing.length > 0) {
    lines.push('');
    lines.push('Informacion faltante detectada:');
    missing.forEach(function(item) {
      lines.push('- ' + item);
    });
  }

  if (possibleServices && possibleServices.length > 0) {
    lines.push('');
    lines.push('Por el tipo de solicitud, podria relacionarse con servicios como:');
    possibleServices.slice(0, 5).forEach(function(service) {
      lines.push('- ' + service.servicio);
    });
    lines.push('Estos servicios se mencionan solo como referencia; aun no se esta emitiendo una cotizacion.');
  }

  lines.push('');
  lines.push('Con esos datos podremos revisar el alcance tecnico y preparar una propuesta mas precisa.');

  return lines.join('\n');
}

/**
 * Prueba busquedas representativas y muestra los mejores resultados en Logger.
 */
function testSearchCatalog() {
  var catalog = getCatalog();
  var queries = [
    'secuenciacion shotgun 9 muestras ADN corales',
    'servicios de secuenciacion masiva illumina 2 muestras 3 replicas',
    'nanopore',
    'bioinformatica'
  ];

  queries.forEach(function(query) {
    var results = searchCatalog(query, catalog);

    Logger.log('BUSQUEDA: ' + query);
    results.forEach(function(item, index) {
      Logger.log(
        (index + 1) + ') score=' + item.score +
        ' | sku=' + (item.sku || '') +
        ' | servicio=' + item.servicio +
        ' | activo=' + item.activo +
        ' | requiere_revision=' + item.requiere_revision +
        ' | campos=' + item.matched_fields
      );
    });
    Logger.log('---');
  });
}

/**
 * Simula una solicitud de shotgun y genera una previsualizacion de cotizacion.
 */
function testBuildQuoteShotgun() {
  var catalog = getCatalog();
  var request = 'Hola, quiero cotizar secuenciacion shotgun para 9 muestras de ADN de corales';

  var selectedLines = [];
  selectedLines = selectedLines.concat(selectBestForQuote_('construccion biblioteca DNA genomico Illumina', catalog, 9));
  selectedLines = selectedLines.concat(selectBestForQuote_('NovaSeq', catalog, 1));
  selectedLines = selectedLines.concat(selectBestForQuote_('NextSeq', catalog, 1));
  selectedLines = selectedLines.concat(selectBestForQuote_('analisis de calidad', catalog, 9));

  var quote = calculateQuote(selectedLines);
  var text = buildQuoteText(quote);

  Logger.log('SOLICITUD SIMULADA: ' + request);
  Logger.log(text);
}

/**
 * Simula una solicitud incompleta y genera texto de aclaracion.
 */
function testBuildClarification() {
  var catalog = getCatalog();
  var request = 'Quiero cotizacion de servicios de secuenciacion masiva en Illumina, 2 muestras, 3 replicas';
  var possibleServices = searchCatalog(request, catalog);

  var missingInfo = [
    'si requiere extraccion',
    'tipo de muestra',
    'si es DNA o RNA',
    'alcance del proyecto',
    'organismo',
    'tamano del genoma',
    'profundidad o numero de lecturas requeridas'
  ];

  var text = buildClarificationText(missingInfo, possibleServices);

  Logger.log('SOLICITUD SIMULADA: ' + request);
  Logger.log(text);
}

/**
 * Selecciona el mejor resultado cotizable para una busqueda puntual.
 *
 * Si los primeros resultados requieren revisión humana, se incluyen para que
 * buildQuoteText pueda reportarlos, pero calculateQuote no los cotiza.
 *
 * @param {string} query Busqueda puntual.
 * @param {Object[]} catalog Catalogo.
 * @param {number} quantity Cantidad a cotizar.
 * @return {Object[]} Lineas candidatas.
 */
function selectBestForQuote_(query, catalog, quantity) {
  var results = searchCatalog(query, catalog);

  for (var i = 0; i < results.length; i++) {
    if (results[i].activo === true && results[i].requiere_revision !== true && getUsableUnitPrice_(results[i]) > 0) {
      return [copyWith_(results[i], { cantidad: quantity })];
    }
  }

  if (results.length > 0) {
    return [copyWith_(results[0], { cantidad: quantity })];
  }

  return [{
    servicio: query,
    cantidad: quantity,
    activo: false,
    requiere_revision: false
  }];
}

function parseNumber_(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  if (typeof value === 'number') {
    return isNaN(value) ? null : value;
  }

  var cleaned = String(value)
    .replace(/\$/g, '')
    .replace(/,/g, '')
    .replace(/\s/g, '')
    .trim();

  if (!cleaned) {
    return null;
  }

  var parsed = Number(cleaned);
  return isNaN(parsed) ? null : parsed;
}

function parseBoolean_(value) {
  if (value === true || value === false) {
    return value;
  }

  var normalized = normalizeText(value);
  if (['true', 'verdadero', 'si', 'sí', '1', 'x'].indexOf(normalized) !== -1) {
    return true;
  }

  if (['false', 'falso', 'no', '0', ''].indexOf(normalized) !== -1) {
    return false;
  }

  return false;
}

function isEmptyRow_(row) {
  return row.every(function(cell) {
    return cell === null || cell === undefined || String(cell).trim() === '';
  });
}

function getSearchTokens_(normalizedQuery) {
  var stopWords = [
    'de', 'del', 'la', 'las', 'los', 'el', 'en', 'para', 'por', 'con',
    'un', 'una', 'y', 'o', 'a', 'que', 'quiero', 'cotizar', 'cotizacion',
    'servicio', 'servicios', 'muestra', 'muestras'
  ];

  return normalizedQuery
    .split(' ')
    .filter(function(token) {
      return token.length > 2 && stopWords.indexOf(token) === -1;
    });
}

function scoreField_(fieldValue, fullQuery, tokens, phraseScore, tokenScore, fieldName, matchedFields) {
  if (!fieldValue) {
    return 0;
  }

  var score = 0;

  if (fieldValue.indexOf(fullQuery) !== -1 || fullQuery.indexOf(fieldValue) !== -1) {
    score += phraseScore;
    matchedFields.push(fieldName);
  }

  tokens.forEach(function(token) {
    if (fieldValue.indexOf(token) !== -1) {
      score += tokenScore;
      matchedFields.push(fieldName);
    }
  });

  return score;
}

function getUsableUnitPrice_(item) {
  var totalConIva = parseNumber_(item.total_con_iva);
  if (totalConIva && totalConIva > 0) {
    return totalConIva;
  }

  var costoUnam = parseNumber_(item.costo_unam);
  if (costoUnam && costoUnam > 0) {
    return costoUnam;
  }

  var precioUnitario = parseNumber_(item.precio_unitario);
  if (precioUnitario && precioUnitario > 0) {
    return precioUnitario;
  }

  return null;
}

function formatCurrency_(value) {
  var amount = parseNumber_(value) || 0;
  return '$' + amount.toLocaleString('es-MX', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }) + ' MXN';
}

function roundMoney_(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function copyWith_(source, extra) {
  var target = {};
  var key;

  for (key in source) {
    if (Object.prototype.hasOwnProperty.call(source, key)) {
      target[key] = source[key];
    }
  }

  for (key in extra) {
    if (Object.prototype.hasOwnProperty.call(extra, key)) {
      target[key] = extra[key];
    }
  }

  return target;
}

function unique_(items) {
  var seen = {};
  var output = [];

  items.forEach(function(item) {
    if (!seen[item]) {
      seen[item] = true;
      output.push(item);
    }
  });

  return output;
}

function normalizeMissingInfo_(missingInfo) {
  if (!missingInfo) {
    return [];
  }

  if (Array.isArray(missingInfo)) {
    return missingInfo.map(function(item) {
      return String(item || '').trim();
    }).filter(Boolean);
  }

  var output = [];
  var key;
  for (key in missingInfo) {
    if (Object.prototype.hasOwnProperty.call(missingInfo, key) && missingInfo[key]) {
      output.push(String(key).replace(/_/g, ' '));
    }
  }

  return output;
}
