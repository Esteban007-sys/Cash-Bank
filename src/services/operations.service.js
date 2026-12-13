import { getAccountById, updateAccountBalance } from "../api/accounts.api.js";
import { createTransaction } from "../api/transactions.api.js";
import { validateAccountActiveForOperation } from "../utils/validators.js";

/**
 * Verifica que la cuenta exista y no esté bloqueada antes de registrar una operación.
 * @param {Object} operationData - Debe incluir accountId, type, amount y description.
 * @returns {Promise<{ ok: boolean, message?: string, transaction?: Object }>}
 */
export async function executeAccountOperation(operationData) {
  const account = await getAccountById(operationData.accountId);
  const validation = validateAccountActiveForOperation(account);

  if (!validation.valid) {
    return { ok: false, message: validation.message };
  }

  const transaction = await createTransaction(operationData);
  return { ok: true, transaction };
}

/**
 * Ejecuta una transferencia entre dos cuentas propias distintas y activas.
 * Valida saldo, actualiza ambos saldos, registra dos movimientos y genera comprobante.
 * @param {Object} params
 * @param {string|number} params.userId
 * @param {string|number} params.sourceAccountId
 * @param {string|number} params.targetAccountId
 * @param {number} params.amount
 * @param {string} [params.description]
 * @returns {Promise<{ ok: boolean, message?: string, receipt?: Object }>}
 */
export async function transferBetweenOwnAccounts({
  userId,
  sourceAccountId,
  targetAccountId,
  amount,
  description = "",
}) {
  if (userId === undefined || userId === null || String(userId).trim() === "") {
    return { ok: false, message: "No se identificó el usuario activo." };
  }

  if (!sourceAccountId || !targetAccountId) {
    return {
      ok: false,
      message: "Debes seleccionar una cuenta de origen y una cuenta de destino.",
    };
  }

  if (String(sourceAccountId) === String(targetAccountId)) {
    return {
      ok: false,
      message: "La cuenta de origen y la cuenta de destino deben ser distintas.",
    };
  }

  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    return {
      ok: false,
      message: "El monto a transferir debe ser un número mayor que cero.",
    };
  }

  const [sourceAccount, targetAccount] = await Promise.all([
    getAccountById(sourceAccountId),
    getAccountById(targetAccountId),
  ]);

  if (String(sourceAccount?.userId) !== String(userId)) {
    return {
      ok: false,
      message: "La cuenta de origen no pertenece a tu usuario.",
    };
  }

  if (String(targetAccount?.userId) !== String(userId)) {
    return {
      ok: false,
      message: "La cuenta de destino no pertenece a tu usuario.",
    };
  }

  const sourceValidation = validateAccountActiveForOperation(sourceAccount);
  if (!sourceValidation.valid) {
    return {
      ok: false,
      message: `Cuenta de origen: ${sourceValidation.message}`,
    };
  }

  const targetValidation = validateAccountActiveForOperation(targetAccount);
  if (!targetValidation.valid) {
    return {
      ok: false,
      message: `Cuenta de destino: ${targetValidation.message}`,
    };
  }

  const currentSourceBalance = Number(sourceAccount.balance) || 0;
  const currentTargetBalance = Number(targetAccount.balance) || 0;

  if (numericAmount > currentSourceBalance) {
    return {
      ok: false,
      message: "Saldo insuficiente en la cuenta de origen para realizar la transferencia.",
    };
  }

  const newSourceBalance = currentSourceBalance - numericAmount;
  const newTargetBalance = currentTargetBalance + numericAmount;
  const operationDate = new Date().toISOString();
  const cleanDescription =
    typeof description === "string" && description.trim().length > 0
      ? description.trim()
      : "Transferencia entre cuentas propias";

  await updateAccountBalance(sourceAccount.id, newSourceBalance);
  await updateAccountBalance(targetAccount.id, newTargetBalance);

  const sourceLabel = sourceAccount.accountNumber || `Cuenta #${sourceAccount.id}`;
  const targetLabel = targetAccount.accountNumber || `Cuenta #${targetAccount.id}`;

  const [debitTransaction, creditTransaction] = await Promise.all([
    createTransaction({
      accountId: sourceAccount.id,
      type: "transfer_out",
      amount: numericAmount,
      description: `${cleanDescription} -> ${targetLabel}`,
      relatedAccountId: targetAccount.id,
      date: operationDate,
    }),
    createTransaction({
      accountId: targetAccount.id,
      type: "transfer_in",
      amount: numericAmount,
      description: `${cleanDescription} <- ${sourceLabel}`,
      relatedAccountId: sourceAccount.id,
      date: operationDate,
    }),
  ]);

  const receipt = {
    reference: `TRX-${Date.now()}`,
    date: operationDate,
    amount: numericAmount,
    description: cleanDescription,
    sourceAccount: {
      id: sourceAccount.id,
      label: sourceLabel,
      newBalance: newSourceBalance,
    },
    targetAccount: {
      id: targetAccount.id,
      label: targetLabel,
      newBalance: newTargetBalance,
    },
    transactions: [debitTransaction, creditTransaction],
  };

  return { ok: true, receipt };
}