import { API_URL } from '../config/config.js';
import { ACCOUNT_STATUS } from '../utils/validators.js';

const ACCOUNTS_ENDPOINT = `${API_URL}/accounts`;
export const MAX_ACCOUNTS_PER_TYPE = 3;

async function parseResponse(response, errorMessage) {
  if (!response.ok) {
    const error = new Error(`Error HTTP ${response.status}: ${errorMessage}`);
    error.status = response.status;
    throw error;
  }

  if (response.status === 204) return null;
  return response.json();
}

/**
 * Obtiene las cuentas asociadas a un usuario.
 * @param {string|number} userId
 * @returns {Promise<Array<Object>>}
 */
export async function getAccountsByUserId(userId) {
  try {
    const response = await fetch(
      `${ACCOUNTS_ENDPOINT}?userId=${encodeURIComponent(userId)}`
    );
    return await parseResponse(
      response,
      'no se pudieron obtener las cuentas del usuario'
    );
  } catch (error) {
    console.error('Error en getAccountsByUserId:', error);
    throw error;
  }
}

export const getAccountsByUser = getAccountsByUserId;

/**
 * Suma los saldos de una lista de cuentas.
 * @param {Array<Object>} accounts
 * @returns {number}
 */
export function calculateTotalBalance(accounts = []) {
  if (!Array.isArray(accounts)) return 0;

  return accounts.reduce(
    (total, account) => total + (Number(account.balance) || 0),
    0
  );
}

/**
 * Obtiene una cuenta por su ID.
 * @param {string|number} accountId
 * @returns {Promise<Object>}
 */
export async function getAccountById(accountId) {
  try {
    const response = await fetch(
      `${ACCOUNTS_ENDPOINT}/${encodeURIComponent(accountId)}`
    );
    return await parseResponse(response, 'no se pudo obtener la cuenta');
  } catch (error) {
    console.error('Error en getAccountById:', error);
    throw error;
  }
}

/**
 * Obtiene una cuenta por su número bancario.
 * @param {string|number} accountNumber
 * @returns {Promise<Object|null>}
 */
export async function getAccountByNumber(accountNumber) {
  try {
    const response = await fetch(
      `${ACCOUNTS_ENDPOINT}?accountNumber=${encodeURIComponent(accountNumber)}`
    );
    const accounts = await parseResponse(
      response,
      'no se pudo obtener la cuenta por número bancario'
    );

    if (!Array.isArray(accounts)) {
      throw new Error('La respuesta de cuentas no es una lista válida');
    }
    return accounts[0] || null;
  } catch (error) {
    console.error('Error en getAccountByNumber:', error);
    throw error;
  }
}

/**
 * Abre una nueva cuenta.
 * @param {Object} accountData
 * @returns {Promise<Object>}
 */
export async function createAccount(accountData) {
  try {
    if (!accountData || !['savings', 'checking'].includes(accountData.type) ||
        accountData.userId == null || !String(accountData.userId).trim()) {
      throw new Error('Selecciona un usuario y un tipo de cuenta válido.');
    }
    const accounts = await getAccountsByUserId(accountData.userId);
    if (!Array.isArray(accounts)) throw new Error('No se pudo verificar el límite de cuentas.');
    if (accounts.filter((account) => account.type === accountData.type).length >= MAX_ACCOUNTS_PER_TYPE) {
      throw Object.assign(new Error(`Solo puedes tener ${MAX_ACCOUNTS_PER_TYPE} cuentas ${accountData.type === 'savings' ? 'de ahorros' : 'corrientes'}. Las bloqueadas también cuentan.`), { code: 'ACCOUNT_LIMIT' });
    }
    const response = await fetch(ACCOUNTS_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(accountData),
    });
    return await parseResponse(response, 'no se pudo abrir la cuenta');
  } catch (error) {
    console.error('Error en createAccount:', error);
    throw error;
  }
}

export const openAccount = createAccount;

/**
 * Actualiza el estado de una cuenta después de validarlo.
 * @param {string|number} accountId
 * @param {"active"|"blocked"} status
 * @returns {Promise<Object>}
 */
export async function updateAccountStatus(accountId, status) {
  if (status !== ACCOUNT_STATUS.ACTIVE && status !== ACCOUNT_STATUS.BLOCKED) {
    throw new Error(`Estado de cuenta no válido: ${status}`);
  }

  try {
    const response = await fetch(
      `${ACCOUNTS_ENDPOINT}/${encodeURIComponent(accountId)}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ status }),
      }
    );

    return await parseResponse(
      response,
      `no se pudo actualizar el estado de la cuenta a ${status}`
    );
  } catch (error) {
    console.error(
      `Error al actualizar el estado de la cuenta ${accountId}:`,
      error
    );
    throw error;
  }
}

export function blockAccount(accountId) {
  return updateAccountStatus(accountId, ACCOUNT_STATUS.BLOCKED);
}

export function unblockAccount(accountId) {
  return updateAccountStatus(accountId, ACCOUNT_STATUS.ACTIVE);
}

// PATCH reemplaza el saldo por este valor; no suma ni resta un monto.
export async function updateAccountBalance(accountId, nuevoSaldo) {
  if (accountId == null || String(accountId).trim() === '') {
    throw new Error('El identificador de la cuenta es obligatorio');
  }
  if (typeof nuevoSaldo !== 'number' || !Number.isFinite(nuevoSaldo) || nuevoSaldo < 0) {
    throw new Error('El saldo debe ser un número mayor o igual a cero');
  }

  const respuesta = await fetch(`${ACCOUNTS_ENDPOINT}/${encodeURIComponent(accountId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ balance: nuevoSaldo }),
  });
  return parseResponse(respuesta, 'no se pudo actualizar el saldo');
}

// Comprobamos el número contra todas las cuentas, no solo las del usuario.
export async function generateUniqueAccountNumber() {
  for (let intento = 0; intento < 5; intento++) {
    const numeros = new Uint32Array(3);
    crypto.getRandomValues(numeros);
    let numeroCuenta = '';
    for (const numero of numeros) {
      numeroCuenta += String(numero % 10000).padStart(4, '0');
    }

    const cuentaExistente = await getAccountByNumber(numeroCuenta);
    if (!cuentaExistente) return numeroCuenta;
  }
  throw new Error('No se pudo generar un número disponible. Inténtalo nuevamente.');
}
