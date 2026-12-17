import {
  getAccountById,
  getAccountByNumber,
  updateAccountBalance,
} from "../api/accounts.api.js";
import { createTransaction } from "../api/transactions.api.js";
import { validateAccountActiveForOperation } from "../utils/validators.js";

/** Verifica que una cuenta exista y esté activa antes de registrar una operación. */
export async function executeAccountOperation(operationData) {
  const account = await getAccountById(operationData.accountId);
  const validation = validateAccountActiveForOperation(account);

  if (!validation.valid) {
    return { ok: false, message: validation.message };
  }

  const transaction = await createTransaction(operationData);
  return { ok: true, transaction };
}

async function transferBetweenAccounts({
  userId,
  sourceAccountId,
  targetAccount,
  amount,
  description,
  ownAccounts,
}) {
  const sourceAccount = await getAccountById(sourceAccountId);

  if (String(sourceAccount?.userId) !== String(userId)) {
    return { ok: false, message: "La cuenta de origen no pertenece a tu usuario." };
  }

  const sourceValidation = validateAccountActiveForOperation(sourceAccount);
  if (!sourceValidation.valid) {
    return { ok: false, message: `Cuenta de origen: ${sourceValidation.message}` };
  }

  if (!targetAccount) {
    return { ok: false, message: "No se encontró la cuenta de destino." };
  }

  if (String(sourceAccount.id) === String(targetAccount.id)) {
    return {
      ok: false,
      message: ownAccounts
        ? "La cuenta de origen y la cuenta de destino deben ser distintas."
        : "Para transferir a tu misma cuenta usa transferencia entre cuentas propias.",
    };
  }

  if (ownAccounts && String(targetAccount.userId) !== String(userId)) {
    return { ok: false, message: "La cuenta de destino no pertenece a tu usuario." };
  }

  const targetValidation = validateAccountActiveForOperation(targetAccount);
  if (!targetValidation.valid) {
    return { ok: false, message: `Cuenta de destino: ${targetValidation.message}` };
  }

  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    return { ok: false, message: "El monto a transferir debe ser un número mayor que cero." };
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
    typeof description === "string" && description.trim()
      ? description.trim()
      : ownAccounts
        ? "Transferencia entre cuentas propias"
        : "Transferencia a tercero";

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

  return {
    ok: true,
    receipt: {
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
        ...(!ownAccounts && {
          holderName: targetAccount.holderName || targetAccount.ownerName || "Tercero",
        }),
      },
      transactions: [debitTransaction, creditTransaction],
    },
  };
}

/** Transfiere dinero entre dos cuentas del usuario activo. */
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

  const targetAccount = await getAccountById(targetAccountId);
  return transferBetweenAccounts({
    userId,
    sourceAccountId,
    targetAccount,
    amount,
    description,
    ownAccounts: true,
  });
}

/** Transfiere dinero a una cuenta buscada por su número bancario. */
export async function transferToThirdPartyAccount({
  userId,
  sourceAccountId,
  targetAccountNumber,
  amount,
  description = "",
}) {
  if (userId === undefined || userId === null || String(userId).trim() === "") {
    return { ok: false, message: "No se identificó el usuario activo." };
  }
  if (!sourceAccountId) {
    return { ok: false, message: "Debes seleccionar una cuenta de origen." };
  }

  const cleanTargetNumber =
    typeof targetAccountNumber === "string" ? targetAccountNumber.trim() : "";
  if (!cleanTargetNumber) {
    return { ok: false, message: "Debes ingresar el número de cuenta de destino." };
  }

  const targetAccount = await getAccountByNumber(cleanTargetNumber);
  return transferBetweenAccounts({
    userId,
    sourceAccountId,
    targetAccount,
    amount,
    description,
    ownAccounts: false,
  });
}
