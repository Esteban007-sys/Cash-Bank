// Lógica de Retiros bancarios (BANK-19).
// No realiza llamadas fetch() directas: consume únicamente la capa API y withdrawal.service.js.

import { getAccountsByUserId } from '../../api/accounts.api.js';
import { requireAuth } from '../../auth/guards.js';
import { getCurrentUserId } from '../../auth/session.js';
import { executeWithdrawal } from '../../services/withdrawal.service.js';
import { formatCurrency, maskAccountNumber } from '../../utils/formatters.js';
import {
  ACCOUNT_STATUS,
  isAccountBlocked,
  validateAmount,
  validateSufficientBalance,
  validateWithdrawalOperation,
} from '../../utils/validators.js';

const ACCOUNT_TYPE_LABELS = {
  savings: 'Cuenta de ahorros',
  checking: 'Cuenta corriente',
};

const pageStatusEl = document.querySelector('#page-status');
const workspaceEl = document.querySelector('#withdrawal-workspace');
const formEl = document.querySelector('#withdrawal-form');
const accountSelectEl = document.querySelector('#account-select');
const accountFeedbackEl = document.querySelector('#account-feedback');
const blockedBannerEl = document.querySelector('#blocked-banner');
const amountInputEl = document.querySelector('#amount-input');
const amountFeedbackEl = document.querySelector('#amount-feedback');
const descriptionInputEl = document.querySelector('#description-input');
const submitButtonEl = document.querySelector('#submit-withdrawal');
const resetButtonEl = document.querySelector('#reset-form');
const quickAmountButtons = document.querySelectorAll('[data-quick-amount]');

const summaryBalanceEl = document.querySelector('#summary-current-balance');
const summaryStatusBadgeEl = document.querySelector('#summary-status-badge');
const summaryNumberEl = document.querySelector('#summary-account-number');
const summaryTypeEl = document.querySelector('#summary-account-type');
const previewCurrentBalanceEl = document.querySelector('#preview-current-balance');
const previewWithdrawalAmountEl = document.querySelector('#preview-withdrawal-amount');
const previewResultingBalanceEl = document.querySelector('#preview-resulting-balance');

const receiptSectionEl = document.querySelector('#receipt-section');
const receiptReferenceEl = document.querySelector('#receipt-reference');
const receiptDateEl = document.querySelector('#receipt-date');
const receiptAccountEl = document.querySelector('#receipt-account');
const receiptDescriptionEl = document.querySelector('#receipt-description');
const receiptAmountEl = document.querySelector('#receipt-amount');
const receiptPreviousBalanceEl = document.querySelector('#receipt-previous-balance');
const receiptNewBalanceEl = document.querySelector('#receipt-new-balance');
const receiptDetailLinkEl = document.querySelector('#receipt-detail-link');
const newWithdrawalBtnEl = document.querySelector('#new-withdrawal-btn');

let userAccounts = [];
let isSubmitting = false;

function createElement(tagName, className, text) {
  const element = document.createElement(tagName);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function getAccountTypeLabel(type) {
  return ACCOUNT_TYPE_LABELS[type] || type || 'Cuenta bancaria';
}

function getAccountStatusLabel(status) {
  if (status === ACCOUNT_STATUS.ACTIVE) return 'Activa';
  if (status === ACCOUNT_STATUS.BLOCKED) return 'Congelada';
  return status || 'Sin estado';
}

function formatDateTimeBogota(rawDate) {
  const date = new Date(rawDate);
  if (Number.isNaN(date.getTime())) {
    return 'Fecha no disponible';
  }
  return date.toLocaleString('es-CO', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getRequestedAccountIdFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('accountId') || params.get('id');
  return raw ? raw.trim() : null;
}

function getSelectedAccount() {
  const selectedId = accountSelectEl.value;
  return userAccounts.find((acc) => String(acc.id) === String(selectedId)) || null;
}

function hasSwal() {
  return Boolean(window.Swal && typeof window.Swal.fire === 'function');
}

function showAlert({ icon, title, text, animateClass = 'animate__fadeInDown' }) {
  if (!hasSwal()) {
    window.alert(`${title}\n${text}`);
    return Promise.resolve();
  }

  return window.Swal.fire({
    icon,
    title,
    text,
    confirmButtonText: 'Entendido',
    confirmButtonColor: '#0040A8',
    showClass: { popup: `animate__animated ${animateClass} animate__faster` },
    hideClass: { popup: 'animate__animated animate__fadeOutUp animate__faster' },
  });
}

function buildConfirmationSummaryNode({ account, amount, newBalance, description }) {
  const box = createElement('div', 'swal-summary-box');
  const rows = [
    [
      'Cuenta origen',
      `${getAccountTypeLabel(account.type)} (${maskAccountNumber(account.accountNumber)})`,
      false,
    ],
    ['Monto a retirar', `-${formatCurrency(amount)}`, true],
    ['Saldo actual', formatCurrency(account.balance), false],
    ['Saldo resultante', formatCurrency(newBalance), false],
    ['Concepto', description, false],
  ];

  rows.forEach(([label, value, isAmount]) => {
    const row = createElement('div', 'swal-summary-row');
    row.append(
      createElement('span', 'swal-summary-label', label),
      createElement(
        'span',
        isAmount ? 'swal-summary-value swal-summary-amount' : 'swal-summary-value',
        value
      )
    );
    box.append(row);
  });

  return box;
}

async function askWithdrawalConfirmation({ account, amount, newBalance, description }) {
  if (!hasSwal()) {
    const confirmed = window.confirm(
      `¿Confirmas el retiro de ${formatCurrency(amount)} desde ${getAccountTypeLabel(account.type)} (${maskAccountNumber(account.accountNumber)})?\nSaldo resultante: ${formatCurrency(newBalance)}`
    );
    return confirmed;
  }

  const summaryNode = buildConfirmationSummaryNode({
    account,
    amount,
    newBalance,
    description,
  });

  const result = await window.Swal.fire({
    icon: 'question',
    title: '¿Confirmar retiro?',
    html: summaryNode,
    showCancelButton: true,
    confirmButtonText: 'Sí, confirmar retiro',
    cancelButtonText: 'Cancelar',
    confirmButtonColor: '#0040A8',
    cancelButtonColor: '#64748b',
    reverseButtons: true,
    showClass: { popup: 'animate__animated animate__zoomIn animate__faster' },
    hideClass: { popup: 'animate__animated animate__zoomOut animate__faster' },
  });

  return Boolean(result.isConfirmed);
}

function setFieldError(inputEl, feedbackEl, message) {
  if (message) {
    inputEl.setAttribute('aria-invalid', 'true');
    feedbackEl.textContent = message;
  } else {
    inputEl.removeAttribute('aria-invalid');
    feedbackEl.textContent = '';
  }
}

function populateAccountSelect(selectedAccountId = null) {
  accountSelectEl.replaceChildren();

  userAccounts.forEach((account) => {
    const option = document.createElement('option');
    option.value = String(account.id);
    const statusSuffix = isAccountBlocked(account) ? ' · Congelada' : '';
    option.textContent = `${getAccountTypeLabel(account.type)} (${maskAccountNumber(account.accountNumber)}) — ${formatCurrency(account.balance)}${statusSuffix}`;
    accountSelectEl.append(option);
  });

  if (
    selectedAccountId !== null &&
    userAccounts.some((acc) => String(acc.id) === String(selectedAccountId))
  ) {
    accountSelectEl.value = String(selectedAccountId);
    return;
  }

  const firstActive = userAccounts.find((acc) => acc.status === ACCOUNT_STATUS.ACTIVE);
  if (firstActive) {
    accountSelectEl.value = String(firstActive.id);
  } else if (userAccounts.length > 0) {
    accountSelectEl.value = String(userAccounts[0].id);
  }
}

function updateLiveSummary() {
  const account = getSelectedAccount();
  if (!account) return;

  const blocked = isAccountBlocked(account);
  const currentBalance = Number(account.balance) || 0;

  summaryBalanceEl.textContent = formatCurrency(currentBalance);
  summaryStatusBadgeEl.textContent = getAccountStatusLabel(account.status);
  summaryNumberEl.textContent = maskAccountNumber(account.accountNumber);
  summaryTypeEl.textContent = getAccountTypeLabel(account.type);

  blockedBannerEl.hidden = !blocked;
  amountInputEl.disabled = blocked || isSubmitting;
  descriptionInputEl.disabled = blocked || isSubmitting;
  quickAmountButtons.forEach((btn) => {
    btn.disabled = blocked || isSubmitting;
  });

  setFieldError(accountSelectEl, accountFeedbackEl, '');

  previewCurrentBalanceEl.textContent = formatCurrency(currentBalance);
  previewResultingBalanceEl.classList.remove('withdrawal-preview-insufficient');

  if (blocked) {
    setFieldError(amountInputEl, amountFeedbackEl, '');
    previewWithdrawalAmountEl.textContent = formatCurrency(0);
    previewResultingBalanceEl.textContent = 'Cuenta congelada';
    previewResultingBalanceEl.classList.add('withdrawal-preview-insufficient');
    submitButtonEl.disabled = true;
    return;
  }

  const rawAmount = amountInputEl.value;
  if (rawAmount.trim() === '') {
    setFieldError(amountInputEl, amountFeedbackEl, '');
    previewWithdrawalAmountEl.textContent = formatCurrency(0);
    previewResultingBalanceEl.textContent = formatCurrency(currentBalance);
    submitButtonEl.disabled = blocked || isSubmitting;
    return;
  }

  const amountCheck = validateAmount(rawAmount);
  if (!amountCheck.valid) {
    setFieldError(amountInputEl, amountFeedbackEl, amountCheck.message);
    previewWithdrawalAmountEl.textContent = '—';
    previewResultingBalanceEl.textContent = formatCurrency(currentBalance);
    submitButtonEl.disabled = blocked || isSubmitting;
    return;
  }

  const balanceCheck = validateSufficientBalance(currentBalance, amountCheck.amount);
  previewWithdrawalAmountEl.textContent = `-${formatCurrency(amountCheck.amount)}`;

  if (!balanceCheck.valid) {
    setFieldError(amountInputEl, amountFeedbackEl, balanceCheck.message);
    previewResultingBalanceEl.textContent = 'Saldo insuficiente';
    previewResultingBalanceEl.classList.add('withdrawal-preview-insufficient');
    submitButtonEl.disabled = blocked || isSubmitting;
    return;
  }

  const estimatedBalance =
    Math.round((currentBalance - amountCheck.amount) * 100) / 100;
  setFieldError(amountInputEl, amountFeedbackEl, '');
  previewResultingBalanceEl.textContent = formatCurrency(estimatedBalance);
  submitButtonEl.disabled = blocked || isSubmitting;
}

function renderReceipt(receipt) {
  receiptReferenceEl.textContent = receipt.reference;
  receiptDateEl.textContent = formatDateTimeBogota(receipt.date);
  receiptAccountEl.textContent = `${getAccountTypeLabel(receipt.account.type)} (${maskAccountNumber(receipt.account.accountNumber)})`;
  receiptDescriptionEl.textContent = receipt.description;
  receiptAmountEl.textContent = `-${formatCurrency(receipt.amount)}`;
  receiptPreviousBalanceEl.textContent = formatCurrency(receipt.previousBalance);
  receiptNewBalanceEl.textContent = formatCurrency(receipt.newBalance);
  receiptDetailLinkEl.href = `../detalle-cuenta/detalle-cuenta.html?id=${encodeURIComponent(receipt.account.id)}`;

  receiptSectionEl.hidden = false;
  receiptSectionEl.classList.remove('animate__animated', 'animate__fadeInUp');
  void receiptSectionEl.offsetWidth;
  receiptSectionEl.classList.add('animate__animated', 'animate__fadeInUp');
  receiptSectionEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function showEmptyAccountsState() {
  workspaceEl.hidden = true;
  receiptSectionEl.hidden = true;

  const panel = createElement('div', 'empty-state');
  const icon = createElement('span', 'icon-box-lg mx-auto bg-blue-50 text-bdb-azul', '▣');
  icon.setAttribute('aria-hidden', 'true');
  const title = createElement(
    'p',
    'mt-4 text-base font-extrabold text-bdb-negro',
    'No tienes cuentas registradas para retirar'
  );
  const subtitle = createElement(
    'p',
    'mt-1 text-sm text-slate-500',
    'Abre una cuenta primero para comenzar a realizar operaciones.'
  );
  const link = createElement('a', 'btn-primary-compact mt-5', 'Abrir una cuenta');
  link.href = '../abrir-cuenta/abrir-cuenta.html';

  panel.append(icon, title, subtitle, link);
  pageStatusEl.replaceChildren(panel);
}

function showLoadError(error) {
  console.error('Error cargando cuentas para retiro:', error);
  workspaceEl.hidden = true;
  receiptSectionEl.hidden = true;

  const message = createElement(
    'p',
    'status-text-error',
    error instanceof TypeError
      ? 'No se pudo conectar con la API. Verifica que JSON Server esté encendido.'
      : 'No pudimos cargar tus cuentas. Inténtalo nuevamente.'
  );
  const retryButton = createElement('button', 'btn-retry mt-3', 'Reintentar');
  retryButton.type = 'button';
  retryButton.addEventListener('click', loadUserAccounts);

  pageStatusEl.replaceChildren(message, retryButton);
}

async function loadUserAccounts() {
  pageStatusEl.replaceChildren(
    createElement('p', 'status-text-loading', 'Cargando tus cuentas disponibles...')
  );
  workspaceEl.hidden = true;

  try {
    const userId = getCurrentUserId();
    const accounts = await getAccountsByUserId(userId);

    if (!Array.isArray(accounts)) {
      throw new Error('La respuesta de cuentas no tiene el formato esperado.');
    }

    userAccounts = accounts;
    pageStatusEl.replaceChildren();

    if (userAccounts.length === 0) {
      showEmptyAccountsState();
      return;
    }

    const urlAccountId = getRequestedAccountIdFromUrl();
    populateAccountSelect(urlAccountId);
    workspaceEl.hidden = false;
    updateLiveSummary();
  } catch (error) {
    showLoadError(error);
  }
}

async function handleWithdrawalSubmit(event) {
  event.preventDefault();
  if (isSubmitting) return;

  const userId = getCurrentUserId();
  const account = getSelectedAccount();
  const rawAmount = amountInputEl.value;

  const validation = validateWithdrawalOperation({ account, userId, rawAmount });
  if (!validation.valid) {
    if (account && isAccountBlocked(account)) {
      await showAlert({
        icon: 'warning',
        title: 'Cuenta congelada',
        text: validation.message,
        animateClass: 'animate__shakeX',
      });
      return;
    }

    if (!account) {
      setFieldError(accountSelectEl, accountFeedbackEl, validation.message);
      accountSelectEl.focus();
    } else {
      setFieldError(amountInputEl, amountFeedbackEl, validation.message);
      amountInputEl.focus();
    }

    await showAlert({
      icon: 'error',
      title: 'Verifica los datos del retiro',
      text: validation.message,
      animateClass: 'animate__shakeX',
    });
    return;
  }

  const amount = validation.amount;
  const currentBalance = Number(account.balance) || 0;
  const newBalance = Math.round((currentBalance - amount) * 100) / 100;
  const description = descriptionInputEl.value.trim() || 'Retiro en efectivo';

  const confirmed = await askWithdrawalConfirmation({
    account,
    amount,
    newBalance,
    description,
  });
  if (!confirmed) return;

  isSubmitting = true;
  submitButtonEl.disabled = true;
  submitButtonEl.textContent = 'Procesando retiro...';
  accountSelectEl.disabled = true;
  amountInputEl.disabled = true;
  descriptionInputEl.disabled = true;
  quickAmountButtons.forEach((btn) => {
    btn.disabled = true;
  });

  try {
    const result = await executeWithdrawal({
      accountId: account.id,
      userId,
      rawAmount: amount,
      description,
    });

    if (!result.ok) {
      await showAlert({
        icon: 'error',
        title: 'No se pudo completar el retiro',
        text: result.message,
        animateClass: 'animate__shakeX',
      });
      await loadUserAccounts();
      return;
    }

    // Actualizamos el saldo local sin recargar la página.
    userAccounts = userAccounts.map((acc) =>
      String(acc.id) === String(result.account.id) ? result.account : acc
    );
    populateAccountSelect(result.account.id);
    amountInputEl.value = '';
    descriptionInputEl.value = '';
    setFieldError(amountInputEl, amountFeedbackEl, '');

    renderReceipt(result.receipt);

    await showAlert({
      icon: 'success',
      title: 'Retiro exitoso',
      text: `Se retiraron ${formatCurrency(result.receipt.amount)}. Tu nuevo saldo es ${formatCurrency(result.receipt.newBalance)}.`,
      animateClass: 'animate__fadeInDown',
    });
  } catch (error) {
    console.error('Error ejecutando retiro:', error);
    const errorMessage =
      error instanceof TypeError
        ? 'No se pudo conectar con la API. Verifica que JSON Server esté encendido.'
        : error.message || 'Ocurrió un error inesperado al procesar el retiro.';

    await showAlert({
      icon: 'error',
      title: 'Error de conexión',
      text: errorMessage,
      animateClass: 'animate__shakeX',
    });
  } finally {
    isSubmitting = false;
    submitButtonEl.textContent = 'Continuar con el retiro';
    accountSelectEl.disabled = false;
    updateLiveSummary();
  }
}

accountSelectEl.addEventListener('change', () => {
  receiptSectionEl.hidden = true;
  updateLiveSummary();
});

amountInputEl.addEventListener('input', updateLiveSummary);

quickAmountButtons.forEach((button) => {
  button.addEventListener('click', () => {
    amountInputEl.value = button.dataset.quickAmount;
    updateLiveSummary();
    amountInputEl.focus();
  });
});

resetButtonEl.addEventListener('click', () => {
  amountInputEl.value = '';
  descriptionInputEl.value = '';
  setFieldError(amountInputEl, amountFeedbackEl, '');
  receiptSectionEl.hidden = true;
  updateLiveSummary();
});

newWithdrawalBtnEl.addEventListener('click', () => {
  receiptSectionEl.hidden = true;
  amountInputEl.value = '';
  descriptionInputEl.value = '';
  updateLiveSummary();
  amountInputEl.focus();
});

formEl.addEventListener('submit', handleWithdrawalSubmit);

if (requireAuth()) {
  loadUserAccounts();
}
