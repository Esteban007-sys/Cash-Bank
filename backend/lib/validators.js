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

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Valida que un valor obligatorio no sea nulo, indefinido ni vacío tras limpiar espacios.
 * Función reutilizable de SCRUM-57 para perfil y registro.
 * @param {unknown} rawValue
 * @param {string} [fieldLabel='Este campo']
 * @returns {{ valid: boolean, value?: string, message?: string }}
 */
export function validateRequired(rawValue, fieldLabel = 'Este campo') {
  if (rawValue === null || rawValue === undefined) {
    return { valid: false, message: `${fieldLabel} es obligatorio.` };
  }

  const normalized = typeof rawValue === 'string' ? rawValue.trim() : String(rawValue).trim();
  if (normalized.length === 0) {
    return { valid: false, message: `${fieldLabel} es obligatorio.` };
  }

  return { valid: true, value: normalized };
}

/**
 * Valida el formato de un correo electrónico y lo devuelve normalizado en minúsculas.
 * @param {unknown} rawValue
 * @returns {{ valid: boolean, value?: string, message?: string }}
 */
export function validateEmail(rawValue) {
  const requiredCheck = validateRequired(rawValue, 'El correo electrónico');
  if (!requiredCheck.valid) {
    return requiredCheck;
  }

  const normalized = requiredCheck.value.toLowerCase();
  const [localPart = '', domainPart = ''] = normalized.split('@');

  if (
    normalized.length > 254 ||
    !EMAIL_PATTERN.test(normalized) ||
    normalized.includes('..') ||
    localPart.startsWith('.') ||
    localPart.endsWith('.') ||
    domainPart.startsWith('-') ||
    domainPart.endsWith('-')
  ) {
    return { valid: false, message: 'Ingresa un correo electrónico válido.' };
  }

  return { valid: true, value: normalized };
}

/**
 * Valida un número de teléfono celular/fijo (7 a 15 dígitos tras limpiar espacios, guiones y paréntesis).
 * @param {unknown} rawValue
 * @returns {{ valid: boolean, value?: string, message?: string }}
 */
export function validatePhone(rawValue) {
  const requiredCheck = validateRequired(rawValue, 'El teléfono');
  if (!requiredCheck.valid) {
    return requiredCheck;
  }

  const cleanPhone = requiredCheck.value.replace(/[\s()-]/g, '');
  if (!/^\d{7,15}$/.test(cleanPhone)) {
    return { valid: false, message: 'Ingresa un teléfono válido (7 a 15 dígitos).' };
  }

  return { valid: true, value: cleanPhone };
}

/**
 * Valida la fortaleza de una contraseña según la política de seguridad de Cash Bank:
 * entre 8 y 128 caracteres, con mayúscula, minúscula, número y símbolo, sin espacios.
 * @param {unknown} rawValue
 * @returns {{ valid: boolean, message?: string }}
 */
export function validatePassword(rawValue) {
  if (
    typeof rawValue !== 'string' ||
    rawValue.length < 8 ||
    rawValue.length > 128 ||
    !/[A-Z]/.test(rawValue) ||
    !/[a-z]/.test(rawValue) ||
    !/\d/.test(rawValue) ||
    !/[^\p{L}\p{N}\s]/u.test(rawValue) ||
    /\s/.test(rawValue)
  ) {
    return {
      valid: false,
      message:
        'Usa entre 8 y 128 caracteres con mayúscula, minúscula, número y símbolo, sin espacios.',
    };
  }

  return { valid: true };
}

function parseCalendarDate(input) {
  if (Object.prototype.toString.call(input) === '[object Date]') {
    if (Number.isNaN(input.getTime())) return null;
    return {
      year: input.getFullYear(),
      month: input.getMonth() + 1,
      day: input.getDate(),
    };
  }

  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  const match = ISO_DATE_PATTERN.exec(trimmed);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  // Comprueba que la fecha exista realmente en el calendario (ej. rechaza 2026-02-30 o 2023-02-29).
  const candidate = new Date(year, month - 1, day);
  if (
    candidate.getFullYear() !== year ||
    candidate.getMonth() !== month - 1 ||
    candidate.getDate() !== day
  ) {
    return null;
  }

  return { year, month, day };
}

/**
 * Calcula la edad exacta por año, mes y día, rechaza fechas futuras e inválidas
 * y verifica que la persona tenga al menos 18 años cumplidos (SCRUM-57 / BANK-29).
 * @param {string | Date | null | undefined} birthDateInput - Fecha en formato YYYY-MM-DD o instancia Date.
 * @param {Date} [referenceDate=new Date()]
 * @returns {{ valid: boolean, age?: number, isMinor?: boolean, message?: string }}
 */
export function validateAge18(birthDateInput, referenceDate = new Date()) {
  if (
    birthDateInput === null ||
    birthDateInput === undefined ||
    (typeof birthDateInput === 'string' && birthDateInput.trim() === '')
  ) {
    return { valid: false, message: 'Ingresa tu fecha de nacimiento.' };
  }

  const birth = parseCalendarDate(birthDateInput);
  if (!birth) {
    return { valid: false, message: 'Ingresa una fecha de nacimiento válida.' };
  }

  const ref = parseCalendarDate(referenceDate);
  if (!ref) {
    return { valid: false, message: 'La fecha de referencia no es válida.' };
  }

  const isFutureDate =
    birth.year > ref.year ||
    (birth.year === ref.year && birth.month > ref.month) ||
    (birth.year === ref.year && birth.month === ref.month && birth.day > ref.day);

  if (isFutureDate) {
    return { valid: false, message: 'La fecha de nacimiento no puede ser futura.' };
  }

  let age = ref.year - birth.year;
  if (ref.month < birth.month || (ref.month === birth.month && ref.day < birth.day)) {
    age -= 1;
  }

  if (age < 18) {
    return {
      valid: false,
      age,
      isMinor: true,
      message:
        'Debes tener al menos 18 años cumplidos para registrarte. Si eres menor de edad, acude a la oficina más cercana de Cash Bank.',
    };
  }

  return { valid: true, age, isMinor: false };
}
