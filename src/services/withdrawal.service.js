import { getAccountById, updateAccountBalance } from '../api/accounts.api.js';
import { createTransaction } from '../api/transactions.api.js';
import { validateWithdrawalOperation } from '../utils/validators.js';

const DEFAULT_WITHDRAWAL_DESCRIPTION = 'Retiro en efectivo';
const MAX_DESCRIPTION_LENGTH = 120;

function toCents(value) {
  return Math.round(Number(value) * 100);
}

function fromCents(cents) {
  return Math.round(cents) / 100;
}

function sanitizeDescription(rawDescription) {
  if (typeof rawDescription !== 'string') {
    return DEFAULT_WITHDRAWAL_DESCRIPTION;
  }
  const trimmed = rawDescription.trim();
  if (trimmed.length === 0) {
    return DEFAULT_WITHDRAWAL_DESCRIPTION;
  }
  return trimmed.slice(0, MAX_DESCRIPTION_LENGTH);
}

/**
 * Ejecuta un retiro bancario contra JSON Server:
 * 1. Re-consulta la cuenta en servidor y valida pertenencia, estado activo, monto y saldo.
 * 2. Descuenta el saldo mediante PATCH /accounts/:id.
 * 3. Registra el movimiento de tipo "withdrawal" mediante POST /transactions.
 * 4. Si falla el registro del movimiento, intenta restaurar el saldo anterior (compensación).
 *
 * @param {{ accountId: string | number, userId: string | number, rawAmount: string | number, description?: string }} params
 * @returns {Promise<{ ok: boolean, message?: string, rolledBack?: boolean, account?: Object, transaction?: Object, receipt?: Object }>}
 */
export async function executeWithdrawal({ accountId, userId, rawAmount, description }) {
  if (accountId === undefined || accountId === null || String(accountId).trim() === '') {
    return { ok: false, message: 'Selecciona una cuenta válida para retirar.' };
  }

  const account = await getAccountById(accountId);
  const validation = validateWithdrawalOperation({ account, userId, rawAmount });

  if (!validation.valid) {
    return { ok: false, message: validation.message };
  }

  const amount = validation.amount;
  const previousBalance = fromCents(toCents(account.balance));
  const newBalance = fromCents(toCents(previousBalance) - toCents(amount));
  const cleanDescription = sanitizeDescription(description);

  const updatedAccount = await updateAccountBalance(account.id, newBalance);

  let transaction;
  try {
    transaction = await createTransaction({
      accountId: account.id,
      type: 'withdrawal',
      amount,
      description: cleanDescription,
      balanceAfter: newBalance,
      transferId: null,
      relatedAccountId: null,
    });
  } catch (txError) {
    console.error('Error registrando transacción de retiro; intentando rollback:', txError);
    try {
      await updateAccountBalance(account.id, previousBalance);
      return {
        ok: false,
        rolledBack: true,
        message:
          'No se pudo registrar el movimiento del retiro. El saldo de tu cuenta fue restaurado automáticamente.',
      };
    } catch (rollbackError) {
      console.error('Error crítico al revertir saldo tras fallo parcial:', rollbackError);
      return {
        ok: false,
        rolledBack: false,
        message:
          'Ocurrió un fallo parcial: el saldo se descontó pero no se pudo registrar el movimiento ni restaurar automáticamente. Contacta a soporte.',
      };
    }
  }

  const receipt = {
    reference: `RET-${Date.now()}`,
    transactionId: transaction.id,
    type: 'withdrawal',
    date: transaction.date,
    amount,
    description: cleanDescription,
    previousBalance,
    newBalance,
    account: updatedAccount,
  };

  return {
    ok: true,
    account: updatedAccount,
    transaction,
    receipt,
  };
}
