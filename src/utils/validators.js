export const ACCOUNT_STATUS = Object.freeze({
  ACTIVE: "active",
  BLOCKED: "blocked",
});

/**
 * Indica si una cuenta tiene estado bloqueado.
 * @param {Object | null | undefined} account
 * @returns {boolean}
 */
export function isAccountBlocked(account) {
  return Boolean(account && account.status === ACCOUNT_STATUS.BLOCKED);
}

/**
 * Valida que una cuenta exista y esté activa para permitir operaciones.
 * @param {Object | null | undefined} account
 * @returns {{ valid: boolean, message?: string }}
 */
export function validateAccountActiveForOperation(account) {
  if (!account) {
    return { valid: false, message: "No se encontró la cuenta solicitada." };
  }
  if (isAccountBlocked(account)) {
    return {
      valid: false,
      message: "La cuenta está congelada y no admite operaciones.",
    };
  }
  if (account.status !== ACCOUNT_STATUS.ACTIVE) {
    return { valid: false, message: 'La cuenta no está activa para operar.' };
  }
  return { valid: true };
}

const STRICT_NUMBER_PATTERN = /^[+-]?\d+(\.\d+)?$/;
const MAX_TWO_DECIMALS_PATTERN = /^\d+(\.\d{1,2})?$/;

/**
 * Valida que un monto ingresado sea numérico, finito, mayor que cero y con máximo 2 decimales.
 * Función reutilizable para depósitos, retiros y transferencias (BANK-19).
 * @param {string | number | null | undefined} rawValue
 * @returns {{ valid: boolean, amount?: number, message?: string }}
 */
export function validateAmount(rawValue) {
  if (rawValue === null || rawValue === undefined) {
    return { valid: false, message: 'Ingresa un monto para continuar.' };
  }

  if (typeof rawValue === 'boolean' || typeof rawValue === 'object') {
    return { valid: false, message: 'El monto debe ser un valor numérico válido.' };
  }

  let amount;
  if (typeof rawValue === 'string') {
    const trimmed = rawValue.trim();
    if (trimmed.length === 0) {
      return { valid: false, message: 'Ingresa un monto para continuar.' };
    }
    if (!STRICT_NUMBER_PATTERN.test(trimmed)) {
      return { valid: false, message: 'El monto debe ser un valor numérico válido.' };
    }
    amount = Number(trimmed);
    if (!Number.isFinite(amount)) {
      return { valid: false, message: 'El monto debe ser un valor numérico válido.' };
    }
    if (amount <= 0) {
      return { valid: false, message: 'El monto debe ser mayor que cero.' };
    }
    const unsignedText = trimmed.replace(/^\+/, '');
    if (!MAX_TWO_DECIMALS_PATTERN.test(unsignedText)) {
      return { valid: false, message: 'El monto puede tener máximo dos decimales.' };
    }
  } else if (typeof rawValue === 'number') {
    if (!Number.isFinite(rawValue)) {
      return { valid: false, message: 'El monto debe ser un valor numérico válido.' };
    }
    if (rawValue <= 0) {
      return { valid: false, message: 'El monto debe ser mayor que cero.' };
    }
    if (Math.abs(rawValue * 100 - Math.round(rawValue * 100)) > 1e-6) {
      return { valid: false, message: 'El monto puede tener máximo dos decimales.' };
    }
    amount = rawValue;
  } else {
    return { valid: false, message: 'El monto debe ser un valor numérico válido.' };
  }

  const normalizedAmount = Math.round(amount * 100) / 100;
  return { valid: true, amount: normalizedAmount };
}

/**
 * Valida que el saldo disponible sea suficiente para cubrir el monto solicitado.
 * Compara en centavos enteros para evitar imprecisiones de punto flotante.
 * @param {number} balance
 * @param {string | number} rawAmount
 * @returns {{ valid: boolean, amount?: number, message?: string }}
 */
export function validateSufficientBalance(balance, rawAmount) {
  const numericBalance = Number(balance);
  if (!Number.isFinite(numericBalance) || numericBalance < 0) {
    return { valid: false, message: 'El saldo disponible de la cuenta no es válido.' };
  }

  const amountCheck = validateAmount(rawAmount);
  if (!amountCheck.valid) {
    return amountCheck;
  }

  const balanceInCents = Math.round(numericBalance * 100);
  const amountInCents = Math.round(amountCheck.amount * 100);

  if (amountInCents > balanceInCents) {
    return {
      valid: false,
      message: 'Saldo insuficiente para realizar esta operación.',
    };
  }

  return { valid: true, amount: amountCheck.amount };
}

/**
 * Valida todas las reglas de negocio previas a un retiro bancario:
 * pertenencia al usuario actual, cuenta activa, monto válido y saldo suficiente.
 * @param {{ account: Object | null | undefined, userId?: string | number | null, rawAmount: string | number }} params
 * @returns {{ valid: boolean, amount?: number, message?: string }}
 */
export function validateWithdrawalOperation({ account, userId, rawAmount }) {
  if (!account || account.id === undefined || account.id === null) {
    return { valid: false, message: 'Selecciona una cuenta válida para retirar.' };
  }

  if (
    userId !== undefined &&
    userId !== null &&
    String(account.userId) !== String(userId)
  ) {
    return {
      valid: false,
      message: 'Solo puedes retirar dinero de tus propias cuentas.',
    };
  }

  const activeCheck = validateAccountActiveForOperation(account);
  if (!activeCheck.valid) {
    return activeCheck;
  }

  return validateSufficientBalance(account.balance, rawAmount);
}
