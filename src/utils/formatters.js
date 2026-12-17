/**
 * Formatea un valor numérico como moneda en pesos colombianos.
 * @param {number} amount
 * @returns {string}
 */
export function formatCurrency(amount) {
  const valor = Number(amount);
  const numericAmount = Number.isFinite(valor) ? valor : 0;

  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(numericAmount);
}

/**
 * Oculta el número de cuenta y deja visibles únicamente sus últimos cuatro caracteres.
 * @param {string|number} accountNumber
 * @returns {string}
 */
export function maskAccountNumber(accountNumber) {
  const normalizedNumber = String(accountNumber ?? '').replace(/\s/g, '');

  if (!normalizedNumber) {
    return 'No disponible';
  }

  return `•••• •••• ${normalizedNumber.slice(-4)}`;
}
