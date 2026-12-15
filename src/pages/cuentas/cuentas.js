// Lógica de esta página. Importar las peticiones desde ../../api/.
// Las peticiones fetch se implementarán en los módulos API.

import { getAccountById, updateAccountStatus } from "../../api/accounts.api.js";
import { ACCOUNT_STATUS, isAccountBlocked } from "../../utils/validators.js";

/**
 * Muestra una alerta informativa cuando una operación es bloqueada por estado de cuenta.
 * @param {string} [customMessage]
 */
export function notifyBlockedOperation(
  customMessage = "La cuenta está congelada y no admite operaciones."
) {
  if (!window.Swal || typeof window.Swal.fire !== 'function') {
    window.alert(customMessage);
    return;
  }

  window.Swal.fire({
    icon: "warning",
    title: "Cuenta congelada",
    text: customMessage,
    confirmButtonText: "Entendido",
  });
}

/**
 * Solicita confirmación con SweetAlert2 y alterna el estado ("active" / "blocked") de una cuenta.
 * @param {string|number} accountId
 * @returns {Promise<Object | null>}
 */
export async function toggleAccountStatusWithAlert(accountId) {
  const currentAccount = await getAccountById(accountId);
  if (String(currentAccount.userId) !== String(getCurrentUserId())) {
    throw new Error('La cuenta no pertenece al usuario actual');
  }
  if (currentAccount.status !== 'active' && currentAccount.status !== 'blocked') {
    throw new Error('El estado de la cuenta no permite este cambio');
  }
  const currentlyBlocked = isAccountBlocked(currentAccount);
  const nextStatus = currentlyBlocked
    ? ACCOUNT_STATUS.ACTIVE
    : ACCOUNT_STATUS.BLOCKED;

  const actionLabel = currentlyBlocked ? "descongelar" : "congelar";
  const nextStatusLabel =
    nextStatus === ACCOUNT_STATUS.ACTIVE ? "Activa" : "Congelada";
  let confirmation;
  if (window.Swal && typeof window.Swal.fire === 'function') {
    confirmation = await window.Swal.fire({
      icon: "question",
      title: `¿${actionLabel[0].toUpperCase()}${actionLabel.slice(1)} cuenta?`,
      text: `Cuenta #${currentAccount.accountNumber ?? accountId} pasará a estado "${nextStatusLabel}".`,
      showCancelButton: true,
      confirmButtonText: `Sí, ${actionLabel}`,
      cancelButtonText: "Cancelar",
    });
  } else {
    confirmation = { isConfirmed: window.confirm(`¿Deseas ${actionLabel} esta cuenta?`) };
  }

  if (!confirmation.isConfirmed) return null;

  const updatedAccount = await updateAccountStatus(accountId, nextStatus);
  const updatedStatusLabel =
    updatedAccount.status === ACCOUNT_STATUS.ACTIVE ? "Activa" : "Congelada";

  if (window.Swal && typeof window.Swal.fire === 'function') {
    await window.Swal.fire({
      icon: "success",
      title: "Estado actualizado",
      text: `La cuenta ahora está en estado "${updatedStatusLabel}".`,
      confirmButtonText: "Aceptar",
    });
  }

  return updatedAccount;
}
import { getAccountsByUser } from '../../api/accounts.api.js';
import { requireAuth } from '../../auth/guards.js';
import { getCurrentUserId } from '../../auth/session.js';

const accountsList = document.querySelector('#accounts-list');
const accountsStatus = document.querySelector('#accounts-status');
const toggleBalancesButton = document.querySelector('#toggle-balances');
const serviceForm = document.querySelector('#service-form');
const serviceNameInput = document.querySelector('#service-name');
const serviceReferenceInput = document.querySelector('#service-reference');
const serviceAmountInput = document.querySelector('#service-amount');
const simulatedBills = document.querySelector('#simulated-bills');
const transferTypeDialog = document.querySelector('#transfer-type-dialog');
const transferOwnLink = document.querySelector('#transfer-own-link');
const transferThirdPartyLink = document.querySelector('#transfer-third-party-link');
let balancesVisible = true;

const currencyFormatter = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 2,
});

function createElement(tagName, className, text) {
  const element = document.createElement(tagName);
  element.className = className;

  if (text !== undefined) {
    element.textContent = text;
  }

  return element;
}

function formatCurrency(value) {
  const amount = Number(value);
  return currencyFormatter.format(Number.isFinite(amount) ? amount : 0);
}

function getAccountType(type) {
  const labels = {
    savings: 'Cuenta de ahorros',
    checking: 'Cuenta corriente',
  };

  return labels[type] || type || 'Cuenta bancaria';
}

function createAccountCard(account) {
  const card = createElement('article', 'account-card');
  const top = createElement('div', 'account-card-heading');
  const titleGroup = createElement('div', '');
  titleGroup.append(
    createElement('p', 'account-number-label', 'Número de cuenta'),
    createElement('h3', 'account-card-title', account.accountNumber || `No. ${account.id}`)
  );
  const isActive = account.status === 'active';
  const badge = createElement(
    'span',
    `account-status ${isActive ? 'account-status-active' : 'account-status-muted'}`,
    isActive ? 'Activa' : account.status === 'blocked' ? 'Congelada' : account.status || 'Sin estado'
  );
  top.append(titleGroup, badge);

  const details = createElement('div', 'account-card-details');
  details.append(createElement('p', 'account-type', getAccountType(account.type)));

  const balance = createElement('div', 'account-balance');
  const balanceLabel = createElement('span', 'account-balance-label', 'Saldo disponible');
  const balanceAmount = createElement('span', 'account-balance-amount', formatCurrency(account.balance));
  balanceAmount.dataset.accountBalance = '';
  balanceAmount.dataset.visibleBalance = formatCurrency(account.balance);
  balance.append(balanceLabel, balanceAmount);

  const actions = createElement('div', 'account-card-actions');
  const transferButton = createElement('button', 'account-transfer-button');
  transferButton.type = 'button';
  transferButton.setAttribute('aria-label', 'Transferir');
  const transferIcon = createElement('span', 'account-transfer-icon', '$');
  transferIcon.setAttribute('aria-hidden', 'true');
  transferButton.append(transferIcon, createElement('span', '', 'Transferir'));
  transferButton.addEventListener('click', () => {
    const sourceAccountQuery = `?sourceAccountId=${encodeURIComponent(account.id)}`;
    transferOwnLink.href = `../transferencia-propia/transferencia-propia.html${sourceAccountQuery}`;
    transferThirdPartyLink.href = `../transferencia-terceros/transferencia-terceros.html${sourceAccountQuery}`;
    transferTypeDialog.showModal();
  });

  const detailLink = createElement('a', 'account-detail-link', 'Ver detalle');
  detailLink.href = `../detalle-cuenta/detalle-cuenta.html?id=${encodeURIComponent(account.id)}`;
  actions.append(transferButton, detailLink);

  if (account.status === 'active' || account.status === 'blocked') {
    const button = createElement('button', 'btn-outline-sm', isActive ? 'Congelar Cuenta' : 'Descongelar Cuenta');
    button.type = 'button';
    button.addEventListener('click', async () => {
      if (button.disabled) return;
      button.disabled = true;
      try {
        const updatedAccount = await toggleAccountStatusWithAlert(account.id);
        if (updatedAccount) await loadAccounts();
      } catch (error) {
        window.alert(error.message);
      } finally {
        button.disabled = false;
      }
    });
    actions.append(button);
  }

  card.append(top, details, balance, actions);
  return card;
}

document.querySelector('#close-transfer-dialog').addEventListener('click', () => {
  transferTypeDialog.close();
});

transferTypeDialog.addEventListener('click', (event) => {
  if (event.target === transferTypeDialog) transferTypeDialog.close();
});

function updateBalanceVisibility() {
  document.querySelectorAll('[data-account-balance]').forEach((balance) => {
    balance.textContent = balancesVisible ? balance.dataset.visibleBalance : '••••••';
  });

  const [eyeIcon, eyeOffIcon] = toggleBalancesButton.querySelectorAll('.eye-icon');
  eyeIcon.hidden = !balancesVisible;
  eyeOffIcon.hidden = balancesVisible;
  const label = balancesVisible ? 'Ocultar saldos' : 'Mostrar saldos';
  toggleBalancesButton.setAttribute('aria-label', label);
  toggleBalancesButton.setAttribute('title', label);
  toggleBalancesButton.setAttribute('aria-pressed', String(!balancesVisible));
}

toggleBalancesButton.addEventListener('click', () => {
  balancesVisible = !balancesVisible;
  updateBalanceVisibility();
});

function getBillsStorageKey() {
  return `cashbank-simulated-bills-${getCurrentUserId()}`;
}

function getSimulatedBills() {
  try {
    const storedBills = JSON.parse(sessionStorage.getItem(getBillsStorageKey()) || '[]');
    return Array.isArray(storedBills) ? storedBills : [];
  } catch {
    return [];
  }
}

function saveSimulatedBills(bills) {
  try {
    sessionStorage.setItem(getBillsStorageKey(), JSON.stringify(bills));
    return true;
  } catch {
    window.alert('No se pudo guardar la factura simulada en esta sesión.');
    return false;
  }
}

function renderSimulatedBills() {
  const bills = getSimulatedBills();
  simulatedBills.replaceChildren();

  if (bills.length === 0) {
    const emptyState = createElement('p', 'bill-empty-state bill-empty-state-inline', 'Visualiza aquí tus próximas facturas por pagar');
    simulatedBills.append(emptyState);
    return;
  }

  bills.forEach((bill) => {
    const item = createElement('article', 'simulated-bill');
    const information = createElement('div', 'simulated-bill-info');
    information.append(
      createElement('p', 'simulated-bill-name', bill.service),
      createElement('p', 'simulated-bill-reference', `Número: ${bill.reference}`)
    );

    const amount = bill.amount ? formatCurrency(bill.amount) : 'Valor por confirmar';
    const meta = createElement('div', 'simulated-bill-meta');
    meta.append(
      createElement('span', 'simulated-bill-amount', amount),
      createElement('span', 'simulated-bill-status', 'Pendiente · simulación')
    );

    const removeButton = createElement('button', 'remove-bill-button', 'Quitar');
    removeButton.type = 'button';
    removeButton.setAttribute('aria-label', `Quitar factura simulada de ${bill.service}`);
    removeButton.addEventListener('click', () => {
      saveSimulatedBills(getSimulatedBills().filter((savedBill) => savedBill.id !== bill.id));
      renderSimulatedBills();
    });

    item.append(information, meta, removeButton);
    simulatedBills.append(item);
  });
}

function openServiceForm(service = '') {
  serviceForm.hidden = false;
  if (service) serviceNameInput.value = service;
  serviceNameInput.focus();
}

document.querySelector('#open-service-form').addEventListener('click', () => openServiceForm());
document.querySelector('#open-recharge').addEventListener('click', () => openServiceForm('Recarga celular'));
document.querySelector('#cancel-service-form').addEventListener('click', () => {
  serviceForm.reset();
  serviceForm.hidden = true;
});

serviceForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!serviceForm.reportValidity()) return;

  const amount = Number(serviceAmountInput.value);
  const newBill = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    service: serviceNameInput.value.trim(),
    reference: serviceReferenceInput.value.trim(),
    amount: Number.isFinite(amount) && amount > 0 ? amount : null,
  };
  const bills = [...getSimulatedBills(), newBill];

  if (!saveSimulatedBills(bills)) return;
  renderSimulatedBills();
  serviceForm.reset();
  serviceForm.hidden = true;
});

function showEmptyState() {
  const panel = createElement('div', 'empty-state', 'Aún no tienes cuentas');
  const action = createElement('a', 'btn-primary-compact', 'Abrir una cuenta');
  action.href = '../abrir-cuenta/abrir-cuenta.html';
  panel.append(action);
  accountsList.append(panel);
}

function showError(error) {
  console.error('Error al cargar las cuentas del usuario:', error);
  accountsList.replaceChildren();

  const message = createElement(
    'p',
    'status-text-error',
    'No pudimos cargar tus cuentas. Verifica tu conexión e inténtalo de nuevo.'
  );
  const retry = createElement('button', 'btn-retry mt-3', 'Volver a intentar');
  retry.type = 'button';
  retry.addEventListener('click', loadAccounts);
  accountsStatus.replaceChildren(message, retry);
}

async function loadAccounts() {
  accountsStatus.replaceChildren(createElement('p', 'status-text-loading', 'Cargando tus cuentas...'));
  accountsList.replaceChildren();

  try {
    const userId = getCurrentUserId();
    const accounts = await getAccountsByUser(userId);

    if (!Array.isArray(accounts)) {
      throw new Error('La respuesta de cuentas no tiene el formato esperado');
    }

    accountsStatus.replaceChildren();

    if (accounts.length === 0) {
      showEmptyState();
      return;
    }

    accounts.forEach((account) => accountsList.append(createAccountCard(account)));
    updateBalanceVisibility();
  } catch (error) {
    showError(error);
  }
}

if (requireAuth()) {
  renderSimulatedBills();
  loadAccounts();
}
