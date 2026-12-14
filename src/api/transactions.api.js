import { normalizeId, parseFilterDate, buildTransactionPayload } from '../utils/transaction-validators.js';
// 1. Importamos la URL base del servidor desde la configuración centralizada
import { API_URL } from '../config/config.js';

// 2. Definimos la ruta completa del recurso de transacciones en JSON Server
const TRANSACTIONS_ENDPOINT = `${API_URL}/transactions`;

/**
 * Obtiene el timestamp numérico de una transacción para ordenamiento seguro.
 * @param {Object} transaction - Objeto de transacción
 * @returns {number} Timestamp en milisegundos o 0 si la fecha no es válida
 */
function getSafeTimestamp(transaction) {
  const time = new Date(transaction?.date).getTime();
  return Number.isNaN(time) ? 0 : time;
}

/**
 * Obtiene todos los movimientos asociados a una cuenta específica.
 * @param {string|number} accountId - ID de la cuenta a consultar
 * @returns {Promise<Array>} Lista de transacciones de esa cuenta
 */
export async function getTransactionsByAccount(accountId) {
  try {
    // Paso 1: Validamos que el ID de cuenta sea válido antes de realizar la petición HTTP
    const normalizedId = normalizeId(accountId);
    if (normalizedId === null) {
      throw new Error('El ID de cuenta (accountId) es obligatorio y debe ser válido');
    }

    // Paso 2: Hacemos la petición GET filtrando por el ID de la cuenta (codificado para evitar errores en URL)
    const response = await fetch(
      `${TRANSACTIONS_ENDPOINT}?accountId=${encodeURIComponent(normalizedId)}`
    );

    // Paso 3: Verificamos que el servidor haya respondido con un estado exitoso (200-299)
    if (!response.ok) {
      throw new Error(`Error HTTP ${response.status} al obtener los movimientos de la cuenta`);
    }

    // Paso 4: Convertimos la respuesta a JSON y retornamos el arreglo de movimientos
    const transactions = await response.json();
    if (!Array.isArray(transactions)) {
      throw new Error('La respuesta de movimientos no es una lista válida');
    }
    return transactions;
  } catch (error) {
    // Paso 5: Registramos el error en consola y lo relanzamos para que la vista pueda manejarlo
    console.error('Error en getTransactionsByAccount:', error);
    throw error;
  }
}

/**
 * Obtiene todos los movimientos consolidados de un usuario a partir de todas sus cuentas.
 * @param {Array<Object|string|number>} userAccounts - Arreglo de cuentas del usuario o sus IDs
 * @returns {Promise<Array>} Lista unificada de transacciones del usuario
 */
export async function getTransactionsByUser(userAccounts) {
  try {
    // Paso 1: Validamos que recibimos un arreglo con al menos una cuenta; si está vacío, retornamos []
    if (!Array.isArray(userAccounts) || userAccounts.length === 0) {
      return [];
    }

    // Paso 2: Extraemos, normalizamos y deduplicamos los IDs válidos para evitar consultas repetidas
    const uniqueIdsMap = new Map();
    for (const acc of userAccounts) {
      const rawId = acc && typeof acc === 'object' ? acc.id : acc;
      const normalizedId = normalizeId(rawId);
      if (normalizedId !== null) {
        const key = String(normalizedId);
        if (!uniqueIdsMap.has(key)) {
          uniqueIdsMap.set(key, normalizedId);
        }
      }
    }

    const accountIds = Array.from(uniqueIdsMap.values());
    if (accountIds.length === 0) {
      return [];
    }

    // Paso 3: Preparamos una petición de consulta por cada cuenta única del usuario
    const requests = accountIds.map((id) => getTransactionsByAccount(id));

    // Paso 4: Ejecutamos todas las consultas en paralelo para mayor rapidez
    const transactionsPerAccount = await Promise.all(requests);

    // Paso 5: Aplanamos el arreglo de arreglos en una sola lista continua de movimientos
    return transactionsPerAccount.flat();
  } catch (error) {
    console.error('Error en getTransactionsByUser:', error);
    throw error;
  }
}

/**
 * Consulta movimientos aplicando filtros opcionales por cuenta, tipo y rango de fechas.
 * @param {Object} filters - Objeto con los criterios opcionales (accountId, type, startDate, endDate)
 * @returns {Promise<Array>} Lista filtrada de transacciones
 */
export async function getFilteredTransactions(filters = {}) {
  try {
    // Paso 1: Normalizamos el objeto de filtros para proteger contra valores null o no-objeto
    const safeFilters = filters && typeof filters === 'object' ? filters : {};

    // Paso 2: Validamos las fechas opcionales antes de consultar el servidor
    const start = parseFilterDate(safeFilters.startDate, 'startDate', false);
    const end = parseFilterDate(safeFilters.endDate, 'endDate', true);

    // Paso 3: Construimos dinámicamente los parámetros de búsqueda (query params) para la URL
    const params = new URLSearchParams();
    const normalizedAccountId = normalizeId(safeFilters.accountId);
    if (normalizedAccountId !== null) {
      params.append('accountId', String(normalizedAccountId));
    }
    if (typeof safeFilters.type === 'string' && safeFilters.type.trim().length > 0) {
      params.append('type', safeFilters.type.trim());
    }

    // Paso 4: Armamos la URL final con los parámetros o usamos la base si no hay filtros de URL
    const queryString = params.toString();
    const url = queryString ? `${TRANSACTIONS_ENDPOINT}?${queryString}` : TRANSACTIONS_ENDPOINT;

    // Paso 5: Ejecutamos la petición GET con los filtros aplicados
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Error HTTP ${response.status} al filtrar las transacciones`);
    }

    // Paso 6: Obtenemos el arreglo inicial de transacciones desde la respuesta
    let transactions = await response.json();

    // Paso 7: Aplicamos el filtro de fecha inicial (desde las 00:00:00.000 UTC)
    if (start) {
      transactions = transactions.filter((tx) => {
        const txDate = new Date(tx.date);
        return !Number.isNaN(txDate.getTime()) && txDate >= start;
      });
    }

    // Paso 8: Aplicamos el filtro de fecha límite (hasta las 23:59:59.999 UTC)
    if (end) {
      transactions = transactions.filter((tx) => {
        const txDate = new Date(tx.date);
        return !Number.isNaN(txDate.getTime()) && txDate <= end;
      });
    }

    // Paso 9: Retornamos la lista final con todos los filtros aplicados
    return transactions;
  } catch (error) {
    console.error('Error en getFilteredTransactions:', error);
    throw error;
  }
}

/**
 * Registra una nueva transacción en la base de datos mediante una petición POST.
 * @param {Object} transactionData - Datos del movimiento (accountId, type, amount, description, etc.)
 * @returns {Promise<Object>} Objeto de la transacción recién creada con su ID asignado
 */
export async function createTransaction(transactionData) {
  try {
    // Paso 1: Validamos y normalizamos los datos de la transacción antes de enviar el POST
    const payload = buildTransactionPayload(transactionData);

    // Paso 2: Enviamos la petición POST indicando en las cabeceras que el cuerpo va en formato JSON
    const response = await fetch(TRANSACTIONS_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    // Paso 3: Verificamos que JSON Server haya guardado el registro correctamente (HTTP 201)
    if (!response.ok) {
      throw new Error(`Error HTTP ${response.status} al registrar la transacción`);
    }

    // Paso 4: Retornamos el objeto recién creado con el ID generado por el servidor
    return await response.json();
  } catch (error) {
    console.error('Error en createTransaction:', error);
    throw error;
  }
}

/**
 * Obtiene los últimos N movimientos de un usuario ordenados del más reciente al más antiguo.
 * @param {Array<Object|string|number>} userAccounts - Arreglo de cuentas del usuario o sus IDs
 * @param {number} limit - Cantidad máxima de movimientos a retornar (por defecto 5)
 * @returns {Promise<Array>} Lista recortada de transacciones recientes
 */
export async function getRecentTransactions(userAccounts, limit = 5) {
  try {
    // Paso 1: Validamos que el límite sea un número finito
    if (typeof limit !== 'number' || !Number.isFinite(limit)) {
      throw new Error('El parámetro limit debe ser un número válido');
    }

    // Paso 2: Si el límite es menor o igual a 0, retornamos [] sin consultar el servidor
    const safeLimit = Math.floor(limit);
    if (safeLimit <= 0) {
      return [];
    }

    // Paso 3: Obtenemos todos los movimientos consolidados de las cuentas del usuario
    const allTransactions = await getTransactionsByUser(userAccounts);

    // Paso 4: Ordenamos una copia cronológicamente de más reciente a más antiguo y recortamos al límite
    return [...allTransactions]
      .sort((a, b) => getSafeTimestamp(b) - getSafeTimestamp(a))
      .slice(0, safeLimit);
  } catch (error) {
    console.error('Error en getRecentTransactions:', error);
    throw error;
  }
}
