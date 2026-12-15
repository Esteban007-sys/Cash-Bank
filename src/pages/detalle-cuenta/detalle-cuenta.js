// Módulos de API, sesión temporal y formateo de número de cuenta.
import { getAccountById } from '../../api/accounts.api.js';
import { getTransactionsByAccount } from '../../api/transactions.api.js';
import { getCurrentUserId } from '../../auth/session.js';
import { requireAuth } from '../../auth/guards.js';

const ACCOUNTS_LIST_URL = '../cuentas/cuentas.html';

// Referencias a los elementos del DOM de la vista.
const pageStatus = document.querySelector('#page-status');
const accountContent = document.querySelector('#account-content');
const accountTitle = document.querySelector('#account-title');
const accountSubtitle = document.querySelector('#account-subtitle');
const accountBalance = document.querySelector('#account-balance');
const balanceVisibilityToggle = document.querySelector('#balance-visibility-toggle');
const transferButton = document.querySelector('#account-transfer-button');
const transferTypeDialog = document.querySelector('#transfer-type-dialog');
const transferOwnLink = document.querySelector('#transfer-own-link');
const transferThirdPartyLink = document.querySelector('#transfer-third-party-link');
const accountHeroStatus = document.querySelector('#account-hero-status');
const accountFullNumber = document.querySelector('#account-full-number');
const accountHeroType = document.querySelector('#account-hero-type');
const accountIdLabel = document.querySelector('#account-id-label');
const accountStatusBadge = document.querySelector('#account-status-badge');
const accountType = document.querySelector('#account-type');
const accountNumberDetail = document.querySelector('#account-number-detail');
const accountCreatedAt = document.querySelector('#account-created-at');
const transactionsCountBadge = document.querySelector('#transactions-count-badge');
const transactionsStatus = document.querySelector('#transactions-status');
const transactionsList = document.querySelector('#transactions-list');
let balanceVisible = true;

// Formateadores locales (COP, fecha de apertura y fecha/hora de movimientos).
const currencyFormatter = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  maximumFractionDigits: 2,
});

const dateFormatter = new Intl.DateTimeFormat('es-CO', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

const dateTimeFormatter = new Intl.DateTimeFormat('es-CO', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

const ACCOUNT_TYPE_LABELS = {
  savings: 'Cuenta de ahorros',
  checking: 'Cuenta corriente',
};

// Configuración visual y semántica por tipo de movimiento (ingresos vs egresos).
const TRANSACTION_TYPE_META = {
  deposit: {
    label: 'Depósito',
    category: 'Ingreso',
    symbol: '↓',
    sign: '+',
    iconClass: 'bg-green-50 text-green-700',
    badgeClass: 'status-badge-active',
    dotClass: 'bg-bdb-verde',
    amountClass: 'text-green-700',
  },
  transfer_in: {
    label: 'Transferencia recibida',
    category: 'Ingreso',
    symbol: '↓',
    sign: '+',
    iconClass: 'bg-green-50 text-green-700',
    badgeClass: 'status-badge-active',
    dotClass: 'bg-bdb-verde',
    amountClass: 'text-green-700',
  },
  withdrawal: {
    label: 'Retiro',
    category: 'Egreso',
    symbol: '↑',
    sign: '-',
    iconClass: 'bg-orange-50 text-bdb-naranja',
    badgeClass: 'status-badge-warning',
    dotClass: 'bg-bdb-naranja',
    amountClass: 'text-red-700',
  },
  transfer_out: {
    label: 'Transferencia enviada',
    category: 'Egreso',
    symbol: '↑',
    sign: '-',
    iconClass: 'bg-orange-50 text-bdb-naranja',
    badgeClass: 'status-badge-warning',
    dotClass: 'bg-bdb-naranja',
    amountClass: 'text-red-700',
  },
};

// Crea un nodo DOM con clases y texto seguro (sin innerHTML).
function createElement(tagName, className, text) {
  const element = document.createElement(tagName);
  element.className = className;

  if (text !== undefined) {
    element.textContent = text;
  }

  return element;
}

// Obtiene y limpia el parámetro `id` desde la query string.
function getAccountIdFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const rawId = params.get('id');
  return rawId ? rawId.trim() : '';
}

function formatCurrency(value) {
  const amount = Number(value);
  return currencyFormatter.format(Number.isFinite(amount) ? amount : 0);
}

function updateBalanceVisibility() {
  accountBalance.textContent = balanceVisible
    ? accountBalance.dataset.visibleBalance
    : '••••••';

  const [eyeIcon, eyeOffIcon] = balanceVisibilityToggle.querySelectorAll(
    '.balance-visibility-icon'
  );
  eyeIcon.hidden = !balanceVisible;
  eyeOffIcon.hidden = balanceVisible;

  const label = balanceVisible ? 'Ocultar saldo' : 'Mostrar saldo';
  balanceVisibilityToggle.setAttribute('aria-label', label);
  balanceVisibilityToggle.setAttribute('title', label);
  balanceVisibilityToggle.setAttribute('aria-pressed', String(!balanceVisible));
}

balanceVisibilityToggle.addEventListener('click', () => {
  balanceVisible = !balanceVisible;
  updateBalanceVisibility();
});

transferButton.addEventListener('click', () => {
  transferTypeDialog.showModal();
});

document.querySelector('#close-transfer-dialog').addEventListener('click', () => {
  transferTypeDialog.close();
});

transferTypeDialog.addEventListener('click', (event) => {
  if (event.target === transferTypeDialog) transferTypeDialog.close();
});

function formatDate(rawDate) {
  if (!rawDate) {
    return 'No disponible';
  }
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) {
    return 'No disponible';
  }
  return dateFormatter.format(parsed);
}

function formatDateTime(rawDate) {
  if (!rawDate) {
    return 'Fecha no disponible';
  }
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) {
    return 'Fecha no disponible';
  }
  return dateTimeFormatter.format(parsed);
}

function getAccountTypeLabel(type) {
  return ACCOUNT_TYPE_LABELS[type] || type || 'Cuenta bancaria';
}

// Traduce el estado de la cuenta a etiqueta y estilos de badge.
function getAccountStatusInfo(status) {
  if (status === 'active') {
    return {
      label: 'Activa',
      badgeClass: 'status-badge-active',
      dotClass: 'bg-bdb-verde',
      heroDotClass: 'bg-bdb-verde',
    };
  }
  if (status === 'blocked') {
    return {
      label: 'Congelada',
      badgeClass: 'status-badge-muted',
      dotClass: 'bg-slate-400',
      heroDotClass: 'bg-slate-300',
    };
  }
  return {
    label: status || 'Sin estado',
    badgeClass: 'status-badge-muted',
    dotClass: 'bg-slate-400',
    heroDotClass: 'bg-slate-300',
  };
}

function getTransactionMeta(type) {
  return (
    TRANSACTION_TYPE_META[type] || {
      label: type || 'Movimiento',
      category: 'Movimiento',
      symbol: '•',
      sign: '',
      iconClass: 'bg-slate-100 text-slate-600',
      badgeClass: 'status-badge-neutral',
      dotClass: 'bg-slate-400',
      amountClass: 'text-bdb-negro',
    }
  );
}

// Convierte la fecha del movimiento a timestamp seguro para ordenar.
function getSafeTimestamp(transaction) {
  const time = new Date(transaction?.date).getTime();
  return Number.isNaN(time) ? 0 : time;
}

// Detecta respuestas 404 devueltas por accounts.api.js.
function isNotFoundError(error) {
  return Boolean(error && typeof error.message === 'string' && error.message.includes('HTTP 404'));
}

function buildStatusBadgeContent(targetElement, label, dotClass) {
  const statusDot = createElement('span', `status-dot ${dotClass}`);
  statusDot.setAttribute('aria-hidden', 'true');
  targetElement.replaceChildren(statusDot, document.createTextNode(label));
}

function createBackToAccountsLink() {
  const link = createElement(
    'a',
    'btn-primary-compact mt-6 shadow-lg shadow-blue-900/10',
    'Volver a mis cuentas'
  );
  link.href = ACCOUNTS_LIST_URL;
  return link;
}

// Muestra bloqueo cuando la cuenta no existe o pertenece a otro usuario.
function showAccessDenied() {
  accountContent.classList.add('hidden');
  accountTitle.textContent = 'Acceso denegado';
  accountSubtitle.textContent = 'No tienes autorización para consultar este producto.';

  const panel = createElement(
    'div',
    'rounded-3xl border border-slate-100 bg-white px-6 py-12 text-center shadow-xs'
  );
  const icon = createElement(
    'span',
    'icon-box-lg mx-auto bg-red-50 font-extrabold text-red-700',
    '!'
  );
  icon.setAttribute('aria-hidden', 'true');

  panel.append(
    icon,
    createElement('h2', 'mt-4 text-lg font-extrabold text-bdb-negro', 'Acceso denegado'),
    createElement(
      'p',
      'mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500',
      'La cuenta solicitada no existe o no pertenece a tu perfil. Por seguridad, regresa al listado de tus cuentas.'
    ),
    createBackToAccountsLink()
  );

  pageStatus.replaceChildren(panel);
}

// Muestra error de carga general con opción de reintentar.
function showLoadError(error, retryHandler) {
  console.error('Error al cargar el detalle de la cuenta:', error);
  accountContent.classList.add('hidden');

  const panel = createElement(
    'div',
    'rounded-3xl border border-red-100 bg-white px-6 py-10 text-center shadow-xs'
  );
  const message = createElement(
    'p',
    'status-text-error',
    'No pudimos cargar el detalle de la cuenta. Verifica tu conexión e inténtalo de nuevo.'
  );
  const actions = createElement('div', 'mt-5 flex flex-wrap items-center justify-center gap-3');

  const retryButton = createElement(
    'button',
    'btn-retry-lg',
    'Volver a intentar'
  );
  retryButton.type = 'button';
  retryButton.addEventListener('click', retryHandler);

  const backLink = createElement(
    'a',
    'btn-secondary-compact',
    'Volver a mis cuentas'
  );
  backLink.href = ACCOUNTS_LIST_URL;

  actions.append(retryButton, backLink);
  panel.append(message, actions);
  pageStatus.replaceChildren(panel);
}

// Pinta los datos generales de la cuenta validada.
function renderAccountDetail(account) {
  const typeLabel = getAccountTypeLabel(account.type);
  const accountNumber = account.accountNumber || 'No disponible';
  const statusInfo = getAccountStatusInfo(account.status);
  const sourceAccountQuery = `?sourceAccountId=${encodeURIComponent(account.id)}`;

  transferOwnLink.href = `../transferencia-propia/transferencia-propia.html${sourceAccountQuery}`;
  transferThirdPartyLink.href = `../transferencia-terceros/transferencia-terceros.html${sourceAccountQuery}`;

  document.title = `${typeLabel} | Cash Bank`;
  accountTitle.textContent = typeLabel;
  accountSubtitle.textContent = `Consulta el saldo disponible, los datos principales y los movimientos de tu ${typeLabel.toLowerCase()}.`;

  accountBalance.dataset.visibleBalance = formatCurrency(account.balance);
  updateBalanceVisibility();
  accountFullNumber.textContent = accountNumber;
  accountHeroType.textContent = typeLabel;
  accountIdLabel.textContent = `Cuenta #${account.id}`;
  accountType.textContent = typeLabel;
  accountNumberDetail.textContent = accountNumber;
  accountCreatedAt.textContent = formatDate(account.createdAt);

  buildStatusBadgeContent(accountHeroStatus, statusInfo.label, statusInfo.heroDotClass);

  accountStatusBadge.className = `status-badge ${statusInfo.badgeClass}`;
  buildStatusBadgeContent(accountStatusBadge, statusInfo.label, statusInfo.dotClass);

  pageStatus.replaceChildren();
  accountContent.classList.remove('hidden');
}

// Construye la tarjeta individual de un movimiento.
function createTransactionItem(transaction) {
  const meta = getTransactionMeta(transaction.type);
  const card = createElement(
    'article',
    'item-card flex flex-col gap-4 p-5 hover:shadow-md sm:flex-row sm:items-center sm:justify-between'
  );

  const left = createElement('div', 'flex items-start gap-3.5');
  const icon = createElement(
    'span',
    `icon-box font-extrabold ${meta.iconClass}`,
    meta.symbol
  );
  icon.setAttribute('aria-hidden', 'true');

  const info = createElement('div', 'min-w-0');
  const headerRow = createElement('div', 'flex flex-wrap items-center gap-2');
  const descriptionText =
    typeof transaction.description === 'string' && transaction.description.trim().length > 0
      ? transaction.description.trim()
      : meta.label;

  headerRow.append(createElement('h3', 'text-sm font-extrabold text-bdb-negro', descriptionText));

  const badge = createElement(
    'span',
    `status-badge-sm ${meta.badgeClass}`
  );
  buildStatusBadgeContent(badge, `${meta.category} · ${meta.label}`, meta.dotClass);
  headerRow.append(badge);

  info.append(
    headerRow,
    createElement('p', 'mt-1.5 text-xs font-medium text-slate-400', formatDateTime(transaction.date))
  );
  left.append(icon, info);

  const right = createElement(
    'div',
    'flex items-baseline justify-between border-t border-dashed border-slate-200 pt-3 sm:block sm:border-0 sm:pt-0 sm:text-right'
  );
  const formattedAmount = `${meta.sign}${formatCurrency(Math.abs(Number(transaction.amount) || 0))}`;
  right.append(createElement('p', `text-base font-extrabold tracking-tight ${meta.amountClass}`, formattedAmount));

  const balanceAfter = Number(transaction.balanceAfter);
  if (transaction.balanceAfter !== undefined && transaction.balanceAfter !== null && Number.isFinite(balanceAfter)) {
    right.append(
      createElement('p', 'mt-1 text-xs font-semibold text-slate-400', `Saldo: ${formatCurrency(balanceAfter)}`)
    );
  }

  card.append(left, right);
  return card;
}

function showEmptyTransactions() {
  const panel = createElement(
    'div',
    'empty-state'
  );
  const icon = createElement(
    'span',
    'icon-box-lg mx-auto bg-blue-50 text-bdb-azul',
    '↻'
  );
  icon.setAttribute('aria-hidden', 'true');

  panel.append(
    icon,
    createElement('h3', 'mt-4 text-base font-extrabold text-bdb-negro', 'Sin movimientos registrados'),
    createElement(
      'p',
      'mx-auto mt-2 max-w-sm text-sm leading-6 text-slate-500',
      'Esta cuenta todavía no registra depósitos, retiros ni transferencias.'
    )
  );
  transactionsList.replaceChildren(panel);
}

// Muestra error solo en la sección de movimientos sin ocultar la cuenta.
function showTransactionsError(error, retryHandler) {
  console.error('Error al cargar los movimientos de la cuenta:', error);
  transactionsList.replaceChildren();
  transactionsCountBadge.textContent = '';

  const message = createElement(
    'p',
    'status-text-error',
    'No pudimos cargar los movimientos de esta cuenta. Inténtalo de nuevo.'
  );
  const retryButton = createElement(
    'button',
    'btn-retry mt-3',
    'Volver a intentar'
  );
  retryButton.type = 'button';
  retryButton.addEventListener('click', retryHandler);

  transactionsStatus.replaceChildren(message, retryButton);
}

// Consulta, ordena (más reciente primero) y renderiza los movimientos de la cuenta.
async function loadAccountTransactions(accountId) {
  transactionsStatus.replaceChildren(
    createElement('p', 'status-text-loading', 'Cargando movimientos...')
  );
  transactionsList.replaceChildren();
  transactionsCountBadge.textContent = '';

  try {
    const transactions = await getTransactionsByAccount(accountId);

    if (!Array.isArray(transactions)) {
      throw new Error('La respuesta de movimientos no tiene el formato esperado');
    }

    transactionsStatus.replaceChildren();

    // Orden descendente por fecha; en empate desempata por ID descendente.
    const sortedTransactions = [...transactions].sort((a, b) => {
      const dateDiff = getSafeTimestamp(b) - getSafeTimestamp(a);
      if (dateDiff !== 0) {
        return dateDiff;
      }
      return Number(b.id || 0) - Number(a.id || 0);
    });

    const countLabel = `${sortedTransactions.length} ${
      sortedTransactions.length === 1 ? 'movimiento' : 'movimientos'
    }`;
    transactionsCountBadge.textContent = countLabel;

    if (sortedTransactions.length === 0) {
      showEmptyTransactions();
      return;
    }

    const fragment = document.createDocumentFragment();
    sortedTransactions.forEach((transaction) => {
      fragment.append(createTransactionItem(transaction));
    });
    transactionsList.replaceChildren(fragment);
  } catch (error) {
    showTransactionsError(error, () => loadAccountTransactions(accountId));
  }
}

// Flujo principal: valida `id`, verifica propiedad del usuario y carga movimientos.
async function loadAccountDetail() {
  const accountId = getAccountIdFromUrl();
  if (!accountId) {
    window.location.replace(ACCOUNTS_LIST_URL);
    return;
  }

  accountContent.classList.add('hidden');
  pageStatus.replaceChildren(
    createElement('p', 'status-text-loading', 'Cargando información de la cuenta...')
  );

  try {
    const account = await getAccountById(accountId);
    const hasValidAccount =
      account && typeof account === 'object' && account.id !== undefined && account.id !== null;

    // Bloquea acceso si la cuenta no pertenece al usuario autenticado.
    if (!hasValidAccount || String(account.userId) !== String(getCurrentUserId())) {
      showAccessDenied();
      return;
    }

    renderAccountDetail(account);
    await loadAccountTransactions(account.id);
  } catch (error) {
    if (isNotFoundError(error)) {
      showAccessDenied();
      return;
    }
    showLoadError(error, loadAccountDetail);
  }
}

if (requireAuth()) {
  loadAccountDetail();
}
