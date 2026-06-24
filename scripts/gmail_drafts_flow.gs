/**
 * Sprint 3 - Flujo seguro Gmail -> Drafts.
 *
 * Reglas:
 * - No envia correos.
 * - Solo procesa hilos con etiqueta "Cotizar".
 * - Crea borradores de respuesta en el mismo hilo.
 */

var SPRINT3_INPUT_LABEL = 'Cotizar';
var SPRINT3_PROCESSED_LABEL = 'Cotizacion/Procesado';
var SPRINT3_HUMAN_REVIEW_LABEL = 'Cotizacion/RevisionHumana';
var SPRINT3_ERROR_LABEL = 'Cotizacion/Error';
var SPRINT3_PROCESSING_LABEL = 'Cotizacion/Procesando';
var SPRINT3_DEFAULT_BATCH_LIMIT = 5;

/**
 * Obtiene o crea una etiqueta de Gmail.
 *
 * @param {string} labelName Nombre de la etiqueta.
 * @return {GmailLabel} Etiqueta de Gmail.
 */
function getOrCreateGmailLabel_(labelName) {
  var name = String(labelName || '').trim();

  if (!name) {
    throw new Error('El nombre de la etiqueta no puede estar vacio.');
  }

  return GmailApp.getUserLabelByName(name) || GmailApp.createLabel(name);
}

/**
 * Obtiene hilos pendientes con etiqueta "Cotizar".
 *
 * @param {number=} limit Maximo de hilos.
 * @return {GmailThread[]} Hilos encontrados.
 */
function getQuoteRequestThreads_(limit) {
  var label = GmailApp.getUserLabelByName(SPRINT3_INPUT_LABEL);
  var maxThreads = Number(limit) || SPRINT3_DEFAULT_BATCH_LIMIT;

  if (!label) {
    throw new Error('No existe la etiqueta requerida de Gmail: ' + SPRINT3_INPUT_LABEL);
  }

  maxThreads = Math.max(1, maxThreads);
  return label.getThreads(0, maxThreads);
}

/**
 * Construye metadata del correo para reglas de negocio dependientes del cliente.
 *
 * @param {GmailMessage} message Mensaje de Gmail.
 * @return {Object} Metadata del correo.
 */
function buildEmailMetaFromMessage_(message) {
  if (!message) {
    throw new Error('No se recibio mensaje para construir emailMeta.');
  }

  return {
    from: message.getFrom(),
    subject: message.getSubject(),
    date: message.getDate(),
    threadId: message.getThread().getId(),
    messageId: message.getId()
  };
}

/**
 * Obtiene texto plano del mensaje, usando HTML como fallback si no hay texto plano.
 *
 * @param {GmailMessage} message Mensaje de Gmail.
 * @return {string} Cuerpo del correo.
 */
function getPlainBodyFromMessage_(message) {
  if (!message) {
    throw new Error('No se recibio mensaje para obtener el cuerpo.');
  }

  var plainBody = message.getPlainBody();

  if (plainBody && String(plainBody).trim()) {
    return plainBody;
  }

  return message.getBody() || '';
}

/**
 * Crea un borrador de respuesta en el mismo hilo.
 *
 * @param {GmailMessage} message Mensaje base.
 * @param {string} responseText Texto de respuesta.
 * @return {GmailDraft} Borrador creado.
 */
function createQuoteDraftReply_(message, responseText) {
  if (!message) {
    throw new Error('No se recibio mensaje para crear borrador.');
  }

  var body = String(responseText || '').trim();

  if (!body) {
    throw new Error('No se puede crear un borrador sin texto de respuesta.');
  }

  // createDraftReply conserva el contexto del hilo y no envia el correo.
  return message.createDraftReply(body);
}

/**
 * Agrega etiqueta a un hilo.
 *
 * @param {GmailThread} thread Hilo de Gmail.
 * @param {string} labelName Nombre de etiqueta.
 */
function markThreadWithLabel_(thread, labelName) {
  if (!thread) {
    throw new Error('No se recibio hilo para etiquetar.');
  }

  var label = getOrCreateGmailLabel_(labelName);
  label.addToThread(thread);
}

/**
 * Quita etiqueta a un hilo si existe.
 *
 * @param {GmailThread} thread Hilo de Gmail.
 * @param {string} labelName Nombre de etiqueta.
 */
function removeThreadLabel_(thread, labelName) {
  if (!thread) {
    throw new Error('No se recibio hilo para quitar etiqueta.');
  }

  var label = GmailApp.getUserLabelByName(String(labelName || '').trim());

  if (label) {
    label.removeFromThread(thread);
  }
}

/**
 * Marca un hilo como procesado exitosamente.
 *
 * @param {GmailThread} thread Hilo de Gmail.
 */
function markThreadAsProcessed_(thread) {
  removeThreadLabel_(thread, SPRINT3_INPUT_LABEL);
  markThreadWithLabel_(thread, SPRINT3_PROCESSED_LABEL);
}

/**
 * Marca un hilo para revision humana.
 *
 * @param {GmailThread} thread Hilo de Gmail.
 */
function markThreadAsHumanReview_(thread) {
  removeThreadLabel_(thread, SPRINT3_INPUT_LABEL);
  markThreadWithLabel_(thread, SPRINT3_HUMAN_REVIEW_LABEL);
}

/**
 * Marca un hilo con error sin remover "Cotizar" para no perderlo.
 *
 * @param {GmailThread} thread Hilo de Gmail.
 * @param {Error|string} error Error capturado.
 */
function markThreadAsError_(thread, error) {
  var message = error && error.stack ? error.stack : String(error || 'Error desconocido');

  Logger.log('Sprint 3 error en hilo: ' + (thread ? thread.getId() : 'sin hilo'));
  Logger.log(message);

  if (thread) {
    markThreadWithLabel_(thread, SPRINT3_ERROR_LABEL);
  }
}

/**
 * Marca un hilo como en procesamiento sin quitar "Cotizar".
 *
 * @param {GmailThread} thread Hilo de Gmail.
 */
function markThreadAsProcessing_(thread) {
  markThreadWithLabel_(thread, SPRINT3_PROCESSING_LABEL);
}

/**
 * Limpia la etiqueta de procesamiento si existe.
 *
 * @param {GmailThread} thread Hilo de Gmail.
 */
function clearThreadProcessing_(thread) {
  if (!thread) {
    return;
  }

  removeThreadLabel_(thread, SPRINT3_PROCESSING_LABEL);
}

/**
 * Log estructurado Sprint 3.
 *
 * @param {string} level INFO, WARN o ERROR.
 * @param {string} eventName Nombre del evento.
 * @param {Object=} data Datos opcionales.
 */
function logSprint3Event_(level, eventName, data) {
  var safeLevel = String(level || 'INFO').toUpperCase();
  var safeEventName = String(eventName || 'sprint3.event');
  var suffix = '';

  if (data !== undefined && data !== null) {
    try {
      suffix = ' ' + JSON.stringify(data);
    } catch (error) {
      suffix = ' {"logError":"data_not_serializable"}';
    }
  }

  Logger.log('[' + safeLevel + '] ' + safeEventName + suffix);
}

/**
 * Construye resumen inicial de batch.
 *
 * @return {Object} Resumen.
 */
function buildSprint3BatchSummary_() {
  return {
    startedAt: new Date(),
    finishedAt: null,
    durationMs: null,
    totalThreads: 0,
    procesados: 0,
    revisionHumana: 0,
    errores: 0,
    draftsCreated: 0,
    unsupportedService: 0
  };
}

/**
 * Finaliza resumen de batch.
 *
 * @param {Object} summary Resumen.
 * @return {Object} Resumen finalizado.
 */
function finishSprint3BatchSummary_(summary) {
  var finalSummary = summary || buildSprint3BatchSummary_();

  finalSummary.finishedAt = new Date();
  finalSummary.durationMs = finalSummary.finishedAt.getTime() - finalSummary.startedAt.getTime();

  return finalSummary;
}

/**
 * Procesa un solo hilo con etiqueta "Cotizar" y crea borrador seguro.
 *
 * @param {GmailThread} thread Hilo de Gmail.
 * @return {Object} Resultado del procesamiento.
 */
function processQuoteRequestThread_(thread) {
  var emailMeta = null;
  var unsupportedResponseText = null;

  try {
    if (!thread) {
      throw new Error('No se recibio hilo para procesar.');
    }

    markThreadAsProcessing_(thread);
    logSprint3Event_('INFO', 'sprint3.thread.start', {
      threadId: thread.getId()
    });

    var messages = thread.getMessages();

    if (!messages || messages.length === 0) {
      throw new Error('El hilo no tiene mensajes.');
    }

    var message = messages[messages.length - 1];
    emailMeta = buildEmailMetaFromMessage_(message);
    var emailText = getPlainBodyFromMessage_(message);
    emailMeta = enrichEmailMetaWithSenderName_(emailMeta, emailText);

    var extraction = extractQuoteRequestWithOpenAI(emailText);
    extraction = validateExtractedQuoteRequest(extraction || {});
    extraction = applyBusinessRulesToExtraction(extraction);

    var catalog = getCatalog();
    var matchResult = findCatalogMatches(extraction, catalog);
    var decision = decideCatalogAction(extraction, matchResult);
    unsupportedResponseText = maybeBuildUnsupportedServiceResponse_(extraction, decision, matchResult, emailMeta);
    var safeResponseText = unsupportedResponseText || buildFinalResponseText(extraction, decision, matchResult, emailMeta);
    var responseText = maybeHumanizeFinalResponse_(safeResponseText, extraction, decision, matchResult, emailMeta);
    var isHumanReview = isSprint3HumanReviewDecision_(decision);
    var hasResponseText = hasSprint3ReasonableResponseText_(responseText);
    var draft = null;

    if (hasResponseText) {
      draft = createQuoteDraftReply_(message, responseText);
    } else if (!isHumanReview) {
      throw new Error('No se genero texto razonable para el borrador.');
    }

    if (isHumanReview) {
      markThreadAsHumanReview_(thread);
      var humanReviewResult = {
        status: 'revisionHumana',
        threadId: emailMeta.threadId,
        messageId: emailMeta.messageId,
        action: decision && decision.action,
        draftId: draft ? draft.getId() : null,
        unsupportedServiceDetected: !!unsupportedResponseText,
        senderDisplayName: emailMeta.senderDisplayName || '',
        senderFirstName: emailMeta.senderFirstName || '',
        greeting: emailMeta.greeting || ''
      };

      logSprint3Event_('INFO', 'sprint3.thread.success', humanReviewResult);
      return humanReviewResult;
    }

    markThreadAsProcessed_(thread);
    var processedResult = {
      status: 'procesado',
      threadId: emailMeta.threadId,
      messageId: emailMeta.messageId,
      action: decision && decision.action,
      draftId: draft ? draft.getId() : null,
      unsupportedServiceDetected: !!unsupportedResponseText,
      senderDisplayName: emailMeta.senderDisplayName || '',
      senderFirstName: emailMeta.senderFirstName || '',
      greeting: emailMeta.greeting || ''
    };

    logSprint3Event_('INFO', 'sprint3.thread.success', processedResult);
    return processedResult;
  } catch (error) {
    markThreadAsError_(thread, error);
    logSprint3Event_('ERROR', 'sprint3.thread.error', {
      threadId: thread ? thread.getId() : null,
      messageId: emailMeta && emailMeta.messageId ? emailMeta.messageId : null,
      error: error && error.message ? error.message : String(error || 'Error desconocido')
    });
    throw error;
  } finally {
    if (thread) {
      try {
        clearThreadProcessing_(thread);
      } catch (clearError) {
        logSprint3Event_('WARN', 'sprint3.thread.processing_clear_failed', {
          threadId: thread.getId(),
          error: clearError && clearError.message ? clearError.message : String(clearError || 'Error desconocido')
        });
      }
    }
  }
}

/**
 * Procesa un batch pequeno de hilos pendientes.
 *
 * @return {Object} Resumen del batch.
 */
function processQuoteInboxBatch() {
  var summary = buildSprint3BatchSummary_();
  var threads = getQuoteRequestThreads_(SPRINT3_DEFAULT_BATCH_LIMIT);
  summary.totalThreads = threads.length;

  logSprint3Event_('INFO', 'sprint3.batch.start', {
    totalThreads: summary.totalThreads
  });

  threads.forEach(function(thread, index) {
    try {
      logSprint3Event_('INFO', 'sprint3.batch.thread', {
        index: index + 1,
        totalThreads: threads.length,
        threadId: thread.getId()
      });

      var result = processQuoteRequestThread_(thread);

      if (result.status === 'revisionHumana') {
        summary.revisionHumana++;
      } else {
        summary.procesados++;
      }

      if (result.draftId) {
        summary.draftsCreated++;
      }

      if (result.unsupportedServiceDetected) {
        summary.unsupportedService++;
      }

      logSprint3Event_('INFO', 'sprint3.batch.thread_success', result);
    } catch (error) {
      summary.errores++;
      logSprint3Event_('ERROR', 'sprint3.batch.thread_error', {
        threadId: thread ? thread.getId() : null,
        error: error && error.message ? error.message : String(error || 'Error desconocido')
      });
    }
  });

  summary = finishSprint3BatchSummary_(summary);

  logSprint3Event_('INFO', 'sprint3.batch.finish', summary);
  return summary;
}

/**
 * Prueba segura: construye emailMeta desde el ultimo mensaje con etiqueta Cotizar.
 */
function testSprint3BuildEmailMetaFromLatestCotizar_() {
  var threads = getQuoteRequestThreads_(1);

  if (threads.length === 0) {
    Logger.log('No hay hilos con etiqueta Cotizar.');
    return null;
  }

  var messages = threads[0].getMessages();
  var message = messages[messages.length - 1];
  var emailMeta = buildEmailMetaFromMessage_(message);

  Logger.log(JSON.stringify(emailMeta, null, 2));
  return emailMeta;
}

/**
 * Prueba controlada: procesa un solo hilo. Crea un borrador y cambia etiquetas.
 */
function testSprint3ProcessOneCotizarThread_() {
  var threads = getQuoteRequestThreads_(1);

  if (threads.length === 0) {
    Logger.log('No hay hilos con etiqueta Cotizar.');
    return null;
  }

  var result = processQuoteRequestThread_(threads[0]);
  Logger.log(JSON.stringify(result, null, 2));
  return result;
}

/**
 * Dry run seguro: no crea borradores ni modifica etiquetas.
 */
function testSprint3DryRunCotizar_() {
  var threads = getQuoteRequestThreads_(1);

  if (threads.length === 0) {
    Logger.log('No hay hilos con etiqueta Cotizar.');
    return null;
  }

  var messages = threads[0].getMessages();
  var message = messages[messages.length - 1];
  var emailMeta = buildEmailMetaFromMessage_(message);
  var emailText = getPlainBodyFromMessage_(message);
  emailMeta = enrichEmailMetaWithSenderName_(emailMeta, emailText);

  var extraction = extractQuoteRequestWithOpenAI(emailText);
  extraction = validateExtractedQuoteRequest(extraction || {});
  extraction = applyBusinessRulesToExtraction(extraction);

  var catalog = getCatalog();
  var matchResult = findCatalogMatches(extraction, catalog);
  var decision = decideCatalogAction(extraction, matchResult);
  var unsupportedResponseText = maybeBuildUnsupportedServiceResponse_(extraction, decision, matchResult, emailMeta);
  var unsupportedServiceDetected = !!unsupportedResponseText;
  var safeResponseText = unsupportedResponseText || buildFinalResponseText(extraction, decision, matchResult, emailMeta);
  var humanizedResponseText = humanizeDraftResponseWithOpenAI_(safeResponseText, extraction, decision, matchResult, emailMeta);
  var humanizationValid = validateHumanizedResponse_(safeResponseText, humanizedResponseText, extraction, decision, matchResult, emailMeta);
  var finalResponseText = humanizationValid ? humanizedResponseText : safeResponseText;

  var result = {
    emailMeta: emailMeta,
    extraction: extraction,
    matchResult: matchResult,
    decision: decision,
    unsupportedServiceDetected: unsupportedServiceDetected,
    unsupportedResponseText: unsupportedResponseText,
    safeResponseText: safeResponseText,
    humanizedResponseText: humanizedResponseText,
    humanizationValid: humanizationValid,
    finalResponseText: finalResponseText
  };

  Logger.log('Sprint 3 dry run. No se crean borradores ni se modifican etiquetas.');
  Logger.log('SenderDisplayName: ' + (emailMeta.senderDisplayName || 'No detectado'));
  Logger.log('SenderFirstName: ' + (emailMeta.senderFirstName || 'No detectado'));
  Logger.log('Greeting: ' + (emailMeta.greeting || 'No detectado'));
  Logger.log('Servicio no ofrecido detectado: ' + unsupportedServiceDetected);
  if (unsupportedResponseText) {
    Logger.log('Texto deterministico de servicio no ofrecido:');
    Logger.log(unsupportedResponseText);
  }
  Logger.log('Decision: ' + JSON.stringify(decision, null, 2));
  Logger.log('Texto seguro:');
  Logger.log(safeResponseText);
  Logger.log('Texto humanizado:');
  Logger.log(humanizedResponseText || 'No se obtuvo texto humanizado.');
  Logger.log('Humanizacion valida: ' + humanizationValid);
  Logger.log('Texto final que se crearia:');
  Logger.log(finalResponseText);

  return result;
}

/**
 * Decide si vale la pena humanizar el borrador.
 *
 * @param {Object} extraction Extraccion normalizada.
 * @param {Object} decision Decision del motor.
 * @param {Object} matchResult Resultado de matching.
 * @param {Object} emailMeta Metadata del correo.
 * @param {string=} safeResponseText Texto seguro deterministico.
 * @return {boolean}
 */
function shouldHumanizeDraftResponse_(extraction, decision, matchResult, emailMeta, safeResponseText) {
  if (arguments.length < 5) {
    return true;
  }

  return hasSprint3ReasonableResponseText_(safeResponseText);
}

/**
 * Construye el prompt para humanizar sin cambiar datos criticos.
 *
 * @param {string} safeResponseText Texto seguro deterministico.
 * @param {Object} extraction Extraccion normalizada.
 * @param {Object} decision Decision del motor.
 * @param {Object} matchResult Resultado de matching.
 * @param {Object} emailMeta Metadata del correo.
 * @return {string} Prompt para OpenAI.
 */
function buildHumanizationPrompt_(safeResponseText, extraction, decision, matchResult, emailMeta) {
  var prompt = [];
  var context = {
    extraction: {
      tipo_solicitud: extraction && extraction.tipo_solicitud,
      servicio_mencionado: extraction && extraction.servicio_mencionado,
      query_servicio: extraction && extraction.query_servicio,
      numero_muestras: extraction && extraction.numero_muestras,
      replicas: extraction && extraction.replicas,
      material: extraction && extraction.material,
      tipo_muestra: extraction && extraction.tipo_muestra,
      organismo: extraction && extraction.organismo,
      institucion_unam: extraction && extraction.institucion_unam,
      requiere_descuento_unam: extraction && extraction.requiere_descuento_unam,
      datos_faltantes: extraction && extraction.datos_faltantes,
      resumen_cliente: extraction && extraction.resumen_cliente
    },
    decision: {
      action: decision && decision.action,
      confidence: decision && decision.confidence,
      reason: decision && decision.reason,
      missing: decision && decision.missing,
      warnings: decision && decision.warnings
    },
    emailMeta: {
      from: emailMeta && emailMeta.from,
      subject: emailMeta && emailMeta.subject,
      date: emailMeta && emailMeta.date,
      senderDisplayName: emailMeta && emailMeta.senderDisplayName,
      senderFirstName: emailMeta && emailMeta.senderFirstName,
      greeting: emailMeta && emailMeta.greeting
    },
    moneyTokensToPreserve: extractMoneyTokens_(safeResponseText)
  };

  prompt.push('Eres un asistente que ayuda a redactar respuestas profesionales para una unidad de servicios.');
  prompt.push('Tu tarea es mejorar el tono, claridad y naturalidad del texto final del correo.');
  prompt.push('');
  prompt.push('Reglas obligatorias:');
  prompt.push('- No modifiques precios.');
  prompt.push('- No modifiques cantidades.');
  prompt.push('- No modifiques nombres de servicios.');
  prompt.push('- No agregues servicios nuevos.');
  prompt.push('- No elimines la advertencia de revision humana.');
  prompt.push('- No presentes esto como cotizacion formal.');
  prompt.push('- Conserva el caracter de precotizacion estimada.');
  prompt.push('- Si aparece tarifa UNAM, conserva la mencion de validacion administrativa.');
  prompt.push('- No inventes datos.');
  prompt.push('- No prometas tiempos de entrega si no estan en el texto original.');
  prompt.push('- No agregues metodos de pago, vigencia, disponibilidad o condiciones no proporcionadas.');
  prompt.push('- Si emailMeta.greeting existe, usalo como saludo inicial.');
  prompt.push('- Si emailMeta.senderFirstName existe, no uses "Estimado/a".');
  prompt.push('- No uses saludos impersonales como "Estimado/a" cuando exista nombre del cliente.');
  prompt.push('- Si no hay nombre claro, usa "Hola:" o "Buen dia:".');
  prompt.push('- No inventes nombres.');
  prompt.push('- Devuelve unicamente el texto final del correo, sin explicacion adicional.');
  prompt.push('');
  prompt.push('Contexto tecnico para no cambiar datos:');
  prompt.push(JSON.stringify(context, null, 2));
  prompt.push('');
  prompt.push('Texto seguro original que debes conservar en contenido critico y solo mejorar en redaccion:');
  prompt.push(safeResponseText);

  return prompt.join('\n');
}

/**
 * Humaniza una respuesta segura usando OpenAI. Si falla, devuelve null.
 *
 * @param {string} safeResponseText Texto seguro deterministico.
 * @param {Object} extraction Extraccion normalizada.
 * @param {Object} decision Decision del motor.
 * @param {Object} matchResult Resultado de matching.
 * @param {Object} emailMeta Metadata del correo.
 * @return {string|null} Texto humanizado o null.
 */
function humanizeDraftResponseWithOpenAI_(safeResponseText, extraction, decision, matchResult, emailMeta) {
  try {
    if (!hasSprint3ReasonableResponseText_(safeResponseText)) {
      return null;
    }

    var apiKey = getOpenAIApiKey();
    var payload = {
      model: getSprint31OpenAIModel_(),
      temperature: 0.2,
      messages: [
        {
          role: 'system',
          content: 'Humaniza textos de correo conservando exactamente datos criticos, precios, servicios, advertencias y restricciones.'
        },
        {
          role: 'user',
          content: buildHumanizationPrompt_(safeResponseText, extraction, decision, matchResult, emailMeta)
        }
      ]
    };

    var response = UrlFetchApp.fetch(getSprint31OpenAIChatCompletionsUrl_(), {
      method: 'post',
      contentType: 'application/json',
      headers: {
        Authorization: 'Bearer ' + apiKey
      },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });

    var statusCode = response.getResponseCode();
    var responseText = response.getContentText();

    if (statusCode < 200 || statusCode >= 300) {
      Logger.log('Sprint 3.1 OpenAI humanizacion respondio HTTP ' + statusCode + ': ' + sprint31SafeSnippet_(responseText));
      return null;
    }

    var responseJson = JSON.parse(responseText);
    var content = extractSprint31ChatCompletionContent_(responseJson);

    return String(content || '').trim() || null;
  } catch (error) {
    Logger.log('Sprint 3.1 error humanizando respuesta: ' + (error && error.message ? error.message : error));
    return null;
  }
}

/**
 * Valida que la humanizacion conserve la informacion critica.
 *
 * @param {string} safeResponseText Texto seguro deterministico.
 * @param {string} humanizedText Texto humanizado.
 * @param {Object} extraction Extraccion normalizada.
 * @param {Object} decision Decision del motor.
 * @param {Object} matchResult Resultado de matching.
 * @param {Object} emailMeta Metadata del correo.
 * @return {boolean}
 */
function validateHumanizedResponse_(safeResponseText, humanizedText, extraction, decision, matchResult, emailMeta) {
  var errors = getHumanizedResponseValidationErrors_(safeResponseText, humanizedText, emailMeta);

  if (errors.length > 0) {
    Logger.log('Sprint 3.1 humanizacion rechazada: ' + errors.join(' | '));
    return false;
  }

  return true;
}

/**
 * Extrae montos monetarios normalizados.
 *
 * @param {string} text Texto a analizar.
 * @return {string[]} Montos normalizados sin duplicados.
 */
function extractMoneyTokens_(text) {
  var source = String(text || '');
  var regex = /\$?\s*(?:\d{1,3}(?:[\s,]\d{3})+|\d+)(?:\.\d{1,2})?/g;
  var seen = {};
  var tokens = [];
  var match;

  while ((match = regex.exec(source)) !== null) {
    var raw = match[0];
    var hasMoneySignal = raw.indexOf('$') !== -1 || raw.indexOf(',') !== -1 || raw.indexOf('.') !== -1;

    if (!hasMoneySignal) {
      continue;
    }

    var normalized = raw.replace(/\$/g, '').replace(/\s/g, '').replace(/,/g, '');

    if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) {
      continue;
    }

    if (normalized.indexOf('.') === -1) {
      normalized = normalized + '.00';
    } else {
      var parts = normalized.split('.');
      normalized = parts[0] + '.' + (parts[1] + '00').slice(0, 2);
    }

    if (!seen[normalized]) {
      seen[normalized] = true;
      tokens.push(normalized);
    }
  }

  return tokens;
}

/**
 * Funcion principal de humanizacion Sprint 3.1.
 *
 * @param {string} safeResponseText Texto seguro deterministico.
 * @param {Object} extraction Extraccion normalizada.
 * @param {Object} decision Decision del motor.
 * @param {Object} matchResult Resultado de matching.
 * @param {Object} emailMeta Metadata del correo.
 * @return {string} Texto final para borrador.
 */
function maybeHumanizeFinalResponse_(safeResponseText, extraction, decision, matchResult, emailMeta) {
  try {
    if (!shouldHumanizeDraftResponse_(extraction, decision, matchResult, emailMeta, safeResponseText)) {
      return safeResponseText;
    }

    var humanizedText = humanizeDraftResponseWithOpenAI_(safeResponseText, extraction, decision, matchResult, emailMeta);

    if (!humanizedText) {
      Logger.log('Sprint 3.1: no se obtuvo humanizacion, se usara texto seguro.');
      return safeResponseText;
    }

    if (validateHumanizedResponse_(safeResponseText, humanizedText, extraction, decision, matchResult, emailMeta)) {
      return humanizedText;
    }

    return safeResponseText;
  } catch (error) {
    Logger.log('Sprint 3.1 fallo no bloqueante: ' + (error && error.message ? error.message : error));
    return safeResponseText;
  }
}

/**
 * Prueba Sprint 3.1: no crea borradores ni cambia etiquetas.
 */
function testSprint3_1HumanizeSafeResponse_() {
  var threads = getQuoteRequestThreads_(1);

  if (threads.length === 0) {
    Logger.log('No hay hilos con etiqueta Cotizar.');
    return null;
  }

  var messages = threads[0].getMessages();
  var message = messages[messages.length - 1];
  var emailMeta = buildEmailMetaFromMessage_(message);
  var emailText = getPlainBodyFromMessage_(message);
  emailMeta = enrichEmailMetaWithSenderName_(emailMeta, emailText);

  var extraction = extractQuoteRequestWithOpenAI(emailText);
  extraction = validateExtractedQuoteRequest(extraction || {});
  extraction = applyBusinessRulesToExtraction(extraction);

  var catalog = getCatalog();
  var matchResult = findCatalogMatches(extraction, catalog);
  var decision = decideCatalogAction(extraction, matchResult);
  var unsupportedResponseText = maybeBuildUnsupportedServiceResponse_(extraction, decision, matchResult, emailMeta);
  var unsupportedServiceDetected = !!unsupportedResponseText;
  var safeResponseText = unsupportedResponseText || buildFinalResponseText(extraction, decision, matchResult, emailMeta);
  var humanizedText = humanizeDraftResponseWithOpenAI_(safeResponseText, extraction, decision, matchResult, emailMeta);
  var humanizationValid = validateHumanizedResponse_(safeResponseText, humanizedText, extraction, decision, matchResult, emailMeta);
  var finalResponseText = humanizationValid ? humanizedText : safeResponseText;

  var result = {
    emailMeta: emailMeta,
    extraction: extraction,
    matchResult: matchResult,
    decision: decision,
    unsupportedServiceDetected: unsupportedServiceDetected,
    unsupportedResponseText: unsupportedResponseText,
    safeResponseText: safeResponseText,
    humanizedText: humanizedText,
    humanizationValid: humanizationValid,
    finalResponseText: finalResponseText
  };

  Logger.log('Sprint 3.1 test humanizacion. No se crean borradores ni se modifican etiquetas.');
  Logger.log('SenderDisplayName: ' + (emailMeta.senderDisplayName || 'No detectado'));
  Logger.log('SenderFirstName: ' + (emailMeta.senderFirstName || 'No detectado'));
  Logger.log('Greeting: ' + (emailMeta.greeting || 'No detectado'));
  Logger.log('Servicio no ofrecido detectado: ' + unsupportedServiceDetected);
  if (unsupportedResponseText) {
    Logger.log('Texto deterministico de servicio no ofrecido:');
    Logger.log(unsupportedResponseText);
  }
  Logger.log('Texto seguro:');
  Logger.log(safeResponseText);
  Logger.log('Texto humanizado:');
  Logger.log(humanizedText || 'No se obtuvo texto humanizado.');
  Logger.log('Humanizacion valida: ' + humanizationValid);
  Logger.log('Texto final que se usaria:');
  Logger.log(finalResponseText);

  return result;
}

/**
 * Devuelve errores de validacion para una respuesta humanizada.
 *
 * @param {string} safeResponseText Texto seguro.
 * @param {string} humanizedText Texto humanizado.
 * @return {string[]} Errores encontrados.
 */
function getHumanizedResponseValidationErrors_(safeResponseText, humanizedText, emailMeta) {
  var errors = [];
  var safeText = String(safeResponseText || '');
  var candidateText = String(humanizedText || '');
  var normalizedSafe = normalizeSprint31Text_(safeText);
  var normalizedCandidate = normalizeSprint31Text_(candidateText);
  var senderFirstName = emailMeta && emailMeta.senderFirstName ? String(emailMeta.senderFirstName) : '';
  var normalizedSenderFirstName = normalizeSprint31Text_(senderFirstName);
  var safeMoneyTokens = extractMoneyTokens_(safeText);
  var candidateMoneyTokens = extractMoneyTokens_(candidateText);
  var safeMoneyMap = {};
  var candidateMoneyMap = {};

  safeMoneyTokens.forEach(function(token) {
    safeMoneyMap[token] = true;
  });

  candidateMoneyTokens.forEach(function(token) {
    candidateMoneyMap[token] = true;
  });

  if (!candidateText.trim()) {
    errors.push('humanizedText esta vacio.');
  }

  if (candidateText.trim().length < 20) {
    errors.push('humanizedText es demasiado corto.');
  }

  if (safeText.trim().length >= 20 && candidateText.trim().length < Math.min(40, safeText.trim().length * 0.35)) {
    errors.push('humanizedText perdio demasiado contenido.');
  }

  if (containsAnySprint31_(normalizedSafe, ['estimada', 'precotizacion']) &&
      !containsAnySprint31_(normalizedCandidate, ['estimada', 'precotizacion'])) {
    errors.push('No conserva estimada/precotizacion.');
  }

  if (containsAnySprint31_(normalizedSafe, ['revision humana', 'revision manual']) &&
      !containsAnySprint31_(normalizedCandidate, ['revision humana', 'revision manual'])) {
    errors.push('No conserva revision humana/manual.');
  }

  if (normalizedSafe.indexOf('unam') !== -1 && normalizedCandidate.indexOf('unam') === -1) {
    errors.push('No conserva UNAM.');
  }

  if (normalizedSafe.indexOf('validacion administrativa') !== -1 &&
      normalizedCandidate.indexOf('validacion administrativa') === -1) {
    errors.push('No conserva validacion administrativa.');
  }

  if (normalizedSenderFirstName &&
      (normalizedSafe.indexOf(normalizedSenderFirstName) !== -1 || sprint32StartsWithPersonalGreeting_(safeText, emailMeta)) &&
      normalizedCandidate.indexOf(normalizedSenderFirstName) === -1) {
    errors.push('No conserva el nombre detectado del cliente: ' + senderFirstName);
  }

  if (containsAnySprint31_(normalizedSafe, ['no manejamos el servicio', 'no manejamos dicho servicio', 'no ofrecemos', 'no se ofrece']) &&
      !containsAnySprint31_(normalizedCandidate, ['no manejamos', 'no ofrecemos', 'no se ofrece', 'no contamos con'])) {
    errors.push('No conserva el sentido de servicio no ofrecido.');
  }

  safeMoneyTokens.forEach(function(token) {
    if (!candidateMoneyMap[token]) {
      errors.push('Falta monto monetario: ' + token);
    }
  });

  candidateMoneyTokens.forEach(function(token) {
    if (!safeMoneyMap[token]) {
      errors.push('Monto monetario agregado no permitido: ' + token);
    }
  });

  return errors;
}

/**
 * Normaliza texto para validaciones tolerantes a mayusculas y acentos.
 *
 * @param {string} text Texto original.
 * @return {string}
 */
function normalizeSprint31Text_(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Busca cualquiera de los terminos en un texto normalizado.
 *
 * @param {string} normalizedText Texto normalizado.
 * @param {string[]} terms Terminos normalizados.
 * @return {boolean}
 */
function containsAnySprint31_(normalizedText, terms) {
  return terms.some(function(term) {
    return normalizedText.indexOf(term) !== -1;
  });
}

/**
 * Modelo OpenAI para Sprint 3.1.
 *
 * @return {string}
 */
function getSprint31OpenAIModel_() {
  if (typeof OPENAI_MODEL !== 'undefined' && OPENAI_MODEL) {
    return OPENAI_MODEL;
  }

  return 'gpt-4o-mini';
}

/**
 * Endpoint Chat Completions para Sprint 3.1.
 *
 * @return {string}
 */
function getSprint31OpenAIChatCompletionsUrl_() {
  if (typeof OPENAI_CHAT_COMPLETIONS_URL !== 'undefined' && OPENAI_CHAT_COMPLETIONS_URL) {
    return OPENAI_CHAT_COMPLETIONS_URL;
  }

  return 'https://api.openai.com/v1/chat/completions';
}

/**
 * Extrae contenido de Chat Completions.
 *
 * @param {Object} responseJson Respuesta JSON.
 * @return {string}
 */
function extractSprint31ChatCompletionContent_(responseJson) {
  if (!responseJson || !responseJson.choices || !responseJson.choices.length) {
    return '';
  }

  var message = responseJson.choices[0].message;
  return message && message.content ? message.content : '';
}

/**
 * Recorta texto para logs.
 *
 * @param {string} text Texto.
 * @return {string}
 */
function sprint31SafeSnippet_(text) {
  var value = String(text || '');
  return value.length > 800 ? value.slice(0, 800) + '...' : value;
}

/**
 * Enriquece emailMeta con nombre detectado y saludo sugerido.
 *
 * @param {Object} emailMeta Metadata base.
 * @param {string} emailText Texto del correo.
 * @return {Object} Metadata enriquecida.
 */
function enrichEmailMetaWithSenderName_(emailMeta, emailText) {
  var meta = emailMeta || {};
  var senderDisplayName = extractSenderNameFromEmailMeta_(meta, emailText);

  meta.senderDisplayName = senderDisplayName || '';
  meta.senderFirstName = senderDisplayName ? buildSprint32GreetingNameFromSender_(senderDisplayName) : '';
  meta.greeting = buildGreetingFromEmailMeta_(meta);

  return meta;
}

/**
 * Detecta nombre de cliente desde From o firmas simples.
 *
 * @param {Object} emailMeta Metadata del correo.
 * @param {string} emailText Texto del correo.
 * @return {string} Nombre limpio o cadena vacia.
 */
function extractSenderNameFromEmailMeta_(emailMeta, emailText) {
  var fromName = extractSprint32NameFromFromHeader_(emailMeta && emailMeta.from);

  if (fromName) {
    return fromName;
  }

  return extractSprint32NameFromSignature_(emailText);
}

/**
 * Limpia y valida nombres detectados.
 *
 * @param {string} name Nombre candidato.
 * @return {string} Nombre limpio o cadena vacia.
 */
function cleanSenderName_(name) {
  var value = String(name || '');

  value = value.replace(/<[^>]*>/g, ' ');
  value = value.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, ' ');
  value = value.replace(/["“”'`]/g, '');
  value = value.replace(/[(){}\[\]]/g, ' ');
  value = value.replace(/[,:;|/\\]+/g, ' ');
  value = value.replace(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ.\-\s]/g, ' ');
  value = value.replace(/\s+/g, ' ').trim();

  if (!value || value.length > 70) {
    return '';
  }

  if (/@/.test(value) || /\.[a-z]{2,}$/i.test(value)) {
    return '';
  }

  if (value.split(/\s+/).length > 7) {
    return '';
  }

  if (isSprint32GenericSenderName_(value)) {
    return '';
  }

  if (!/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/.test(value)) {
    return '';
  }

  return normalizeSprint32SenderNameCapitalization_(value);
}

/**
 * Construye saludo profesional desde emailMeta enriquecido.
 *
 * @param {Object} emailMeta Metadata enriquecida.
 * @return {string} Saludo.
 */
function buildGreetingFromEmailMeta_(emailMeta) {
  var greetingName = emailMeta && emailMeta.senderFirstName ? String(emailMeta.senderFirstName).trim() : '';

  if (greetingName) {
    return 'Hola, ' + greetingName + ':';
  }

  return 'Hola:';
}

/**
 * Detecta si claramente se pidio un servicio no ofrecido.
 *
 * @param {Object} extraction Extraccion normalizada.
 * @param {Object} matchResult Resultado de matching.
 * @param {Object} decision Decision del motor.
 * @return {boolean}
 */
function isClearlyUnsupportedService_(extraction, matchResult, decision) {
  var serviceText = getSprint32RequestedServiceText_(extraction);
  var matches = normalizeSprint32Matches_(matchResult);
  var action = String((decision && decision.action) || '').toLowerCase();
  var maxScore = getSprint32MaxMatchScore_(matches);

  if (!serviceText || serviceText.length < 4) {
    return false;
  }

  if (action === 'previsualizar') {
    return false;
  }

  if (maxScore >= 12) {
    return false;
  }

  if (hasSprint32BlockingMissingData_(decision)) {
    return false;
  }

  return matches.length === 0 || maxScore < 8;
}

/**
 * Construye respuesta deterministica para servicio no ofrecido.
 *
 * @param {Object} extraction Extraccion normalizada.
 * @param {Object} decision Decision del motor.
 * @param {Object} matchResult Resultado de matching.
 * @param {Object} emailMeta Metadata enriquecida.
 * @return {string} Texto seguro.
 */
function buildUnsupportedServiceResponseText_(extraction, decision, matchResult, emailMeta) {
  var serviceText = getSprint32RequestedServiceText_(extraction) || 'el servicio indicado';
  var greeting = emailMeta && emailMeta.greeting ? emailMeta.greeting : 'Hola:';
  var lines = [];

  lines.push(greeting);
  lines.push('');
  lines.push('Gracias por contactarnos.');
  lines.push('');
  lines.push('Por el momento, no manejamos el servicio solicitado: "' + serviceText + '".');
  lines.push('Para evitar darte informacion incorrecta, no generare una precotizacion para este caso.');
  lines.push('');
  lines.push('Si lo deseas, puedes compartirnos mas detalles para que el equipo revise manualmente si alguno de los servicios disponibles de la unidad se ajusta a tu solicitud.');
  lines.push('');
  lines.push('Saludos.');

  return lines.join('\n');
}

/**
 * Devuelve respuesta de servicio no ofrecido si aplica.
 *
 * @param {Object} extraction Extraccion normalizada.
 * @param {Object} decision Decision del motor.
 * @param {Object} matchResult Resultado de matching.
 * @param {Object} emailMeta Metadata enriquecida.
 * @return {string|null} Texto o null.
 */
function maybeBuildUnsupportedServiceResponse_(extraction, decision, matchResult, emailMeta) {
  if (!isClearlyUnsupportedService_(extraction, matchResult, decision)) {
    return null;
  }

  return buildUnsupportedServiceResponseText_(extraction, decision, matchResult, emailMeta);
}

/**
 * Test manual de extraccion de nombres.
 */
function testSprint3_2SenderNameExtraction_() {
  var cases = [
    {
      from: 'Mariana López <mariana.lopez@gmail.com>',
      body: ''
    },
    {
      from: 'Dr. Carlos Pérez <carlos@unam.mx>',
      body: ''
    },
    {
      from: 'ventas@empresa.com',
      body: ''
    },
    {
      from: 'Cotizaciones <cotizaciones@empresa.com>',
      body: ''
    },
    {
      from: 'contacto@empresa.com',
      body: 'Hola, solicito informacion.\n\nAtentamente,\nDra. Ana García'
    }
  ];
  var results = [];

  cases.forEach(function(testCase) {
    var meta = {
      from: testCase.from,
      subject: 'Prueba Sprint 3.2'
    };
    var enriched = enrichEmailMetaWithSenderName_(meta, testCase.body);
    var result = {
      from: testCase.from,
      senderDisplayName: enriched.senderDisplayName,
      senderFirstName: enriched.senderFirstName,
      greeting: enriched.greeting
    };

    results.push(result);
    Logger.log(JSON.stringify(result, null, 2));
  });

  return results;
}

/**
 * Test deterministico para servicio no ofrecido.
 */
function testSprint3_2UnsupportedServiceResponse_() {
  var extraction = {
    tipo_solicitud: 'cotizacion',
    servicio_mencionado: 'proteomica por espectrometria de masas',
    query_servicio: 'proteomica por espectrometria de masas',
    numero_muestras: 4,
    material: 'proteina',
    datos_faltantes: []
  };
  var matchResult = {
    query: 'proteomica por espectrometria de masas',
    matches: []
  };
  var decision = {
    action: 'pedir_informacion',
    confidence: 'baja',
    reason: 'No hay servicios seguros candidatos en el catalogo.',
    missing: [],
    warnings: ['No hay servicios seguros candidatos en el catalogo.']
  };
  var emailMeta = enrichEmailMetaWithSenderName_({
    from: 'Mariana López <mariana.lopez@gmail.com>',
    subject: 'Cotizacion proteomica'
  }, '');
  var unsupportedResponseText = maybeBuildUnsupportedServiceResponse_(extraction, decision, matchResult, emailMeta);
  var result = {
    unsupportedDetected: !!unsupportedResponseText,
    unsupportedResponseText: unsupportedResponseText
  };

  Logger.log(JSON.stringify(result, null, 2));
  return result;
}

function extractSprint32NameFromFromHeader_(fromHeader) {
  var raw = String(fromHeader || '').trim();
  var candidate = raw;
  var angleIndex = raw.indexOf('<');

  if (angleIndex !== -1) {
    candidate = raw.slice(0, angleIndex);
  }

  return cleanSenderName_(candidate);
}

function extractSprint32NameFromSignature_(emailText) {
  var lines = String(emailText || '').split(/\r?\n/);
  var signatureMarkers = [
    'atentamente',
    'saludos',
    'saludos cordiales',
    'cordialmente',
    'gracias'
  ];

  for (var index = 0; index < lines.length; index++) {
    var normalizedLine = normalizeSprint31Text_(lines[index]).replace(/[.,:;]+$/g, '');

    if (signatureMarkers.indexOf(normalizedLine) !== -1) {
      for (var offset = 1; offset <= 3 && index + offset < lines.length; offset++) {
        var cleanedAfterMarker = cleanSenderName_(lines[index + offset]);

        if (cleanedAfterMarker) {
          return cleanedAfterMarker;
        }
      }
    }
  }

  for (var lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    var cleanedLine = cleanSenderName_(lines[lineIndex]);

    if (/^(Dr\.|Dra\.)\s+/i.test(cleanedLine)) {
      return cleanedLine;
    }
  }

  return '';
}

function isSprint32GenericSenderName_(name) {
  var normalized = normalizeSprint31Text_(name).replace(/\./g, '');
  var words = normalized.split(/\s+/);
  var genericWords = [
    'ventas',
    'informes',
    'contacto',
    'laboratorio',
    'cotizaciones',
    'compras',
    'administracion',
    'admin',
    'soporte',
    'servicios',
    'universidad',
    'gmail',
    'outlook',
    'hotmail',
    'lab'
  ];
  var titleWords = ['dr', 'dra', 'mtro', 'mtra'];

  if (words.length === 1 && genericWords.indexOf(words[0]) !== -1) {
    return true;
  }

  return words.some(function(word) {
    return genericWords.indexOf(word) !== -1 && titleWords.indexOf(word) === -1;
  });
}

function normalizeSprint32SenderNameCapitalization_(name) {
  return String(name || '').replace(/\s+/g, ' ').trim();
}

function buildSprint32GreetingNameFromSender_(senderDisplayName) {
  var name = String(senderDisplayName || '').trim();
  var titleMatch = name.match(/^(Dr\.?|Dra\.?|Mtro\.?|Mtra\.?)\s+(.+)$/i);

  if (titleMatch) {
    var title = normalizeSprint32Title_(titleMatch[1]);
    var restTokens = titleMatch[2].trim().split(/\s+/);
    var lastName = restTokens.length ? restTokens[restTokens.length - 1] : '';

    return lastName ? title + ' ' + lastName : title;
  }

  return name.split(/\s+/)[0] || '';
}

function normalizeSprint32Title_(title) {
  var normalized = normalizeSprint31Text_(title).replace(/\./g, '');

  if (normalized === 'dra') {
    return 'Dra.';
  }

  if (normalized === 'mtro') {
    return 'Mtro.';
  }

  if (normalized === 'mtra') {
    return 'Mtra.';
  }

  return 'Dr.';
}

function getSprint32RequestedServiceText_(extraction) {
  var serviceText = String((extraction && (extraction.servicio_mencionado || extraction.query_servicio)) || '').trim();

  if (!serviceText || isSprint32GenericServiceText_(serviceText)) {
    return '';
  }

  return serviceText.replace(/\s+/g, ' ');
}

function isSprint32GenericServiceText_(serviceText) {
  var normalized = normalizeSprint31Text_(serviceText);
  var generic = [
    'cotizacion',
    'cotizar',
    'servicio',
    'servicios',
    'informacion',
    'precio',
    'costos'
  ];

  return generic.indexOf(normalized) !== -1;
}

function normalizeSprint32Matches_(matchResult) {
  if (!matchResult) {
    return [];
  }

  if (matchResult.matches && Array.isArray(matchResult.matches)) {
    return matchResult.matches;
  }

  if (Array.isArray(matchResult)) {
    return matchResult;
  }

  return [];
}

function getSprint32MaxMatchScore_(matches) {
  var maxScore = 0;

  matches.forEach(function(match) {
    var score = Number(match && match.score) || 0;

    if (score > maxScore) {
      maxScore = score;
    }
  });

  return maxScore;
}

function hasSprint32BlockingMissingData_(decision) {
  var missing = decision && decision.missing;

  if (!missing || !Array.isArray(missing)) {
    return false;
  }

  return missing.some(function(item) {
    var normalized = normalizeSprint31Text_(item);
    return normalized.indexOf('numero de muestras') !== -1 ||
      normalized.indexOf('muestras') !== -1 ||
      normalized.indexOf('adn') !== -1 ||
      normalized.indexOf('rna') !== -1 ||
      normalized.indexOf('material') !== -1;
  });
}

function sprint32StartsWithPersonalGreeting_(safeResponseText, emailMeta) {
  var greeting = emailMeta && emailMeta.greeting ? normalizeSprint31Text_(emailMeta.greeting) : '';
  var safeStart = normalizeSprint31Text_(String(safeResponseText || '').split(/\n/)[0] || '');

  return !!greeting && safeStart === greeting;
}

/**
 * Determina si la decision debe ir a revision humana.
 *
 * @param {Object} decision Decision del motor.
 * @return {boolean}
 */
function isSprint3HumanReviewDecision_(decision) {
  var action = String((decision && decision.action) || '').toLowerCase();

  return action === 'revision_humana' ||
    action === 'revision humana' ||
    action === 'revision_manual' ||
    action === 'revision manual' ||
    action.indexOf('humana') !== -1;
}

/**
 * Evita crear borradores vacios o inutiles.
 *
 * @param {string} responseText Texto generado.
 * @return {boolean}
 */
function hasSprint3ReasonableResponseText_(responseText) {
  return String(responseText || '').trim().length >= 20;
}

/**
 * Test Sprint 3.3: solo prueba logs estructurados.
 */
function testSprint3_3Logging_() {
  logSprint3Event_('INFO', 'sprint3.test.info', {
    ok: true,
    detail: 'Prueba INFO'
  });
  logSprint3Event_('WARN', 'sprint3.test.warn', {
    ok: true,
    detail: 'Prueba WARN'
  });
  logSprint3Event_('ERROR', 'sprint3.test.error', {
    ok: true,
    detail: 'Prueba ERROR'
  });

  return true;
}

/**
 * Test Sprint 3.3: prueba resumen sin tocar Gmail.
 */
function testSprint3_3BatchSummary_() {
  var summary = buildSprint3BatchSummary_();

  summary.totalThreads = 2;
  summary.procesados = 1;
  summary.revisionHumana = 1;
  summary.draftsCreated = 2;
  summary.unsupportedService = 1;

  summary = finishSprint3BatchSummary_(summary);
  logSprint3Event_('INFO', 'sprint3.test.summary', summary);

  return summary;
}

function runSprint3DryRunCotizar() {
  return testSprint3DryRunCotizar_();
}

function runSprint3_1HumanizeSafeResponse() {
  return testSprint3_1HumanizeSafeResponse_();
}

function runSprint3_2SenderNameExtraction() {
  return testSprint3_2SenderNameExtraction_();
}

function runSprint3_2UnsupportedServiceResponse() {
  return testSprint3_2UnsupportedServiceResponse_();
}

function runSprint3_3Logging() {
  return testSprint3_3Logging_();
}

function runSprint3_3BatchSummary() {
  return testSprint3_3BatchSummary_();
}

function runSprint3BuildEmailMetaFromLatestCotizar() {
  return testSprint3BuildEmailMetaFromLatestCotizar_();
}

function runSprint3ProcessOneCotizarThread() {
  return testSprint3ProcessOneCotizarThread_();
}
