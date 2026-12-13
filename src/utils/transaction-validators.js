// Validaciones compartidas de consultas y registro de movimientos.
/**
 * Normaliza y valida un identificador de cuenta (número finito o string no vacío).
 * @param {string|number} value - Valor del ID a validar
 * @returns {string|number|null} ID normalizado o null si no es válido
 */
export function normalizeId(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  return null;
}

/**
 * Parsea y valida una fecha de filtro ajustándola al inicio o fin del día en UTC.
 * @param {string|Date} rawDate - Fecha de entrada
 * @param {string} fieldName - Nombre del campo para mensajes de error
 * @param {boolean} isEndOfDay - Si es true ajusta a 23:59:59.999 UTC; si no a 00:00:00.000 UTC
 * @returns {Date|null} Objeto Date validado o null si no se proporcionó fecha
 */
export function parseFilterDate(rawDate, fieldName, isEndOfDay) {
  if (rawDate === undefined || rawDate === null) {
    return null;
  }
  if (typeof rawDate === 'string' && rawDate.trim().length === 0) {
    return null;
  }

  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`La fecha proporcionada en ${fieldName} no es válida`);
  }

  if (isEndOfDay) {
    parsed.setUTCHours(23, 59, 59, 999);
  } else {
    parsed.setUTCHours(0, 0, 0, 0);
  }
  return parsed;
}

/**
 * Resuelve y valida la fecha de una transacción, asignando la fecha actual en ISO si se omite.
 * @param {string|Date|undefined|null} rawDate - Fecha opcional proporcionada
 * @returns {string} Fecha válida en formato texto ISO
 */
export function resolveTransactionDate(rawDate) {
  if (rawDate === undefined || rawDate === null) {
    return new Date().toISOString();
  }
  if (typeof rawDate === 'string' && rawDate.trim().length === 0) {
    return new Date().toISOString();
  }

  const parsedDate = new Date(rawDate);
  if (Number.isNaN(parsedDate.getTime())) {
    throw new Error('El campo date debe ser una fecha válida');
  }
  return typeof rawDate === 'string' ? rawDate.trim() : parsedDate.toISOString();
}

/**
 * Valida la estructura mínima requerida de una transacción antes de enviarla al servidor.
 * @param {Object} transactionData - Datos del movimiento a crear
 * @returns {Object} Payload listo para serializar
 */
export function buildTransactionPayload(transactionData) {
  if (!transactionData || typeof transactionData !== 'object' || Array.isArray(transactionData)) {
    throw new Error('Los datos de la transacción deben ser un objeto válido');
  }

  const normalizedAccountId = normalizeId(transactionData.accountId);
  if (normalizedAccountId === null) {
    throw new Error('El campo accountId es obligatorio y debe ser válido');
  }

  if (typeof transactionData.type !== 'string' || transactionData.type.trim().length === 0) {
    throw new Error('El campo type es obligatorio y debe ser un texto no vacío');
  }

  if (
    typeof transactionData.amount !== 'number' ||
    !Number.isFinite(transactionData.amount) ||
    transactionData.amount <= 0
  ) {
    throw new Error('El campo amount es obligatorio y debe ser un número mayor que 0');
  }

  return {
    ...transactionData,
    accountId: normalizedAccountId,
    type: transactionData.type.trim(),
    date: resolveTransactionDate(transactionData.date),
  };
}

