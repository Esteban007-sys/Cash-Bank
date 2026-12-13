// Consultas limitadas a las cuentas del usuario actual.
import { getAccountsByUserId } from '../api/accounts.api.js';
import { getTransactionsByUser } from '../api/transactions.api.js';
import { normalizeId, parseFilterDate } from '../utils/transaction-validators.js';

// Valida filtros y devuelve una copia ordenada del historial.
export function filterTransactions(transactions, filters = {}) {
  const start = parseFilterDate(filters.startDate, 'Desde', false);
  const end = parseFilterDate(filters.endDate, 'Hasta', true);
  if (start && end && start > end) throw new Error('La fecha inicial no puede superar la final.');
  const id = normalizeId(filters.accountId);
  return transactions.filter(tx => (id === null || String(tx.accountId) === String(id))
    && (!filters.type || tx.type === filters.type)
    && (!start || new Date(tx.date) >= start) && (!end || new Date(tx.date) <= end))
    .sort((a,b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0));
}

// Consolida movimientos sin consultar transacciones de otros usuarios.
export async function loadUserTransactions(userId) {
  const accounts = await getAccountsByUserId(userId);
  if (!Array.isArray(accounts)) throw new Error('La respuesta de cuentas no es válida.');
  return { accounts, transactions: await getTransactionsByUser(accounts) };
}
