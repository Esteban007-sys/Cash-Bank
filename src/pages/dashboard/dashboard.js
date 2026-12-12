// Lógica del Dashboard: saludo, saldo consolidado, tarjetas de cuentas y últimos 5 movimientos.

import { getCurrentUserId } from "../../auth/session.js";
import { getUserById } from "../../api/users.api.js";
import {
  getAccountsByUserId,
  calculateTotalBalance,
} from "../../api/accounts.api.js";
import { formatCurrency, maskAccountNumber } from "../../utils/formatters.js";
import { getRecentTransactions } from '../../api/transactions.api.js';

const HIDDEN_BALANCE_MASK = '••••••••';

const greetingEl = document.querySelector("#user-greeting");
const subtitleEl = document.querySelector("#user-subtitle");
const totalBalanceEl = document.querySelector("#total-balance");
const accountsCountEl = document.querySelector("#accounts-count");
const activeAccountsTextEl = document.querySelector("#active-accounts-text");
const toggleBalanceBtn = document.querySelector("#toggle-balance-btn");
const toggleBalanceIcon = document.querySelector("#toggle-balance-icon");
const toggleBalanceLabel = document.querySelector("#toggle-balance-label");
const accountsCountBadgeEl = document.querySelector("#accounts-count-badge");
const accountsStatusEl = document.querySelector("#accounts-status");
const accountsListEl = document.querySelector("#accounts-list");
const listaMovimientos = document.getElementById('ultimos-movimientos');
const estadoMovimientos = document.getElementById('estado-movimientos');
const botonReintentar = document.getElementById('reintentar');

let isBalanceHidden = false;
let currentTotalBalance = null;

const ACCOUNT_TYPE_LABELS = {
  savings: 'Cuenta de ahorros',
  checking: 'Cuenta corriente',
};

function createElement(tagName, className, text) {
  const element = document.createElement(tagName);
  element.className = className;

  if (text !== undefined) {
    element.textContent = text;
  }

  return element;
}

function getAccountTypeLabel(type) {
  return ACCOUNT_TYPE_LABELS[type] || type || 'Cuenta bancaria';
}

function getAccountStatusInfo(status) {
  if (status === 'active') {
    return {
      label: 'Activa',
      badgeClass: 'status-badge-active',
      dotClass: 'bg-bdb-verde',
    };
  }
  if (status === 'blocked') {
    return {
      label: 'Bloqueada',
      badgeClass: 'status-badge-muted',
      dotClass: 'bg-slate-400',
    };
  }
  return {
    label: status || 'Sin estado',
    badgeClass: 'status-badge-muted',
    dotClass: 'bg-slate-400',
  };
}

function applyBalanceVisibility() {
  if (totalBalanceEl && currentTotalBalance !== null) {
    totalBalanceEl.textContent = isBalanceHidden
      ? HIDDEN_BALANCE_MASK
      : formatCurrency(currentTotalBalance);
  }

  if (accountsListEl) {
    const cardBalanceNodes = accountsListEl.querySelectorAll('[data-balance-value]');
    cardBalanceNodes.forEach((node) => {
      const rawValue = node.getAttribute('data-balance-value');
      node.textContent = isBalanceHidden ? HIDDEN_BALANCE_MASK : formatCurrency(rawValue);
    });
  }

  if (toggleBalanceBtn && toggleBalanceLabel && toggleBalanceIcon) {
    const actionLabel = isBalanceHidden ? 'Mostrar saldo' : 'Ocultar saldo';
    toggleBalanceBtn.setAttribute('aria-pressed', String(isBalanceHidden));
    toggleBalanceBtn.setAttribute('aria-label', actionLabel);
    toggleBalanceLabel.textContent = actionLabel;
    toggleBalanceIcon.textContent = isBalanceHidden ? '◎' : '◉';
  }
}

function createAccountCard(account) {
  const card = createElement(
    'article',
    'account-card item-card dashboard-account-card'
  );

  const top = createElement('div', 'flex items-start justify-between gap-3 p-5 pb-4');
  const identity = createElement('div', 'flex items-center gap-3 min-w-0');
  const icon = createElement('span', 'icon-box bg-blue-50 text-bdb-azul', '▣');
  icon.setAttribute('aria-hidden', 'true');

  const typeLabel = getAccountTypeLabel(account.type);
  const titleGroup = createElement('div', 'min-w-0');
  titleGroup.append(
    createElement('h3', 'dashboard-account-title text-sm font-extrabold text-bdb-negro', typeLabel),
    createElement('p', 'mt-1 text-xs text-slate-400', `Cuenta #${account.id}`)
  );
  identity.append(icon, titleGroup);

  const statusInfo = getAccountStatusInfo(account.status);
  const badge = createElement('span', `status-badge dashboard-account-badge ${statusInfo.badgeClass}`);
  const dot = createElement('span', `status-dot ${statusInfo.dotClass}`);
  dot.setAttribute('aria-hidden', 'true');
  badge.append(dot, document.createTextNode(statusInfo.label));
  top.append(identity, badge);

  const details = createElement('div', 'mx-5 border-t border-dashed border-slate-200 py-4');
  details.append(
    createElement('p', 'text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400', 'Número de cuenta'),
    createElement(
      'p',
      'mt-2 font-mono text-sm font-bold tracking-wider text-slate-700',
      maskAccountNumber(account.accountNumber)
    )
  );

  const bottom = createElement('div', 'flex items-end justify-between bg-slate-50/80 px-5 py-4');
  const balanceText = isBalanceHidden ? HIDDEN_BALANCE_MASK : formatCurrency(account.balance);
  const balanceEl = createElement('span', 'text-lg font-extrabold tracking-tight text-bdb-negro', balanceText);
  balanceEl.setAttribute('data-balance-value', String(Number(account.balance) || 0));

  bottom.append(
    createElement('span', 'text-xs font-semibold text-slate-500', 'Saldo disponible'),
    balanceEl
  );

  const link = createElement('a', 'dashboard-account-link');
  link.href = `../detalle-cuenta/detalle-cuenta.html?id=${encodeURIComponent(account.id)}`;
  link.setAttribute('aria-label', `Ver detalle de ${typeLabel} #${account.id}`);
  link.append(top, details, bottom);

  card.append(link);
  return card;
}

function renderAccountsSection(accounts) {
  if (!accountsListEl || !accountsStatusEl) return;

  accountsStatusEl.replaceChildren();
  accountsListEl.replaceChildren();

  if (accountsCountBadgeEl) {
    accountsCountBadgeEl.textContent = `${accounts.length} ${accounts.length === 1 ? 'cuenta' : 'cuentas'}`;
  }

  if (accounts.length === 0) {
    const emptyPanel = createElement('div', 'empty-state col-span-full');
    const icon = createElement('span', 'icon-box-lg mx-auto bg-blue-50 text-bdb-azul', '▣');
    icon.setAttribute('aria-hidden', 'true');
    const title = createElement('p', 'mt-4 text-base font-extrabold text-bdb-negro', 'Aún no tienes cuentas registradas');
    const description = createElement('p', 'mt-1 text-sm text-slate-500', 'Abre tu primera cuenta en segundos para comenzar a operar.');
    const action = createElement('a', 'btn-primary-compact mt-5', 'Abrir una cuenta');
    action.href = '../abrir-cuenta/abrir-cuenta.html';
    emptyPanel.append(icon, title, description, action);
    accountsListEl.append(emptyPanel);
    return;
  }

  const fragment = document.createDocumentFragment();
  accounts.forEach((account) => {
    fragment.append(createAccountCard(account));
  });
  accountsListEl.replaceChildren(fragment);
}

const MOVIMIENTO_META = {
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

function obtenerMetaMovimiento(type) {
  return (
    MOVIMIENTO_META[type] || {
      label: 'Movimiento',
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

function mostrarMovimiento(movimiento) {
  const meta = obtenerMetaMovimiento(movimiento.type);

  const elemento = document.createElement('li');
  elemento.className =
    'item-card flex flex-col gap-4 p-5 hover:shadow-md sm:flex-row sm:items-center sm:justify-between';

  const izquierda = document.createElement('div');
  izquierda.className = 'flex items-start gap-3.5 min-w-0';

  const icono = document.createElement('span');
  icono.className = `icon-box font-extrabold ${meta.iconClass}`;
  icono.textContent = meta.symbol;
  icono.setAttribute('aria-hidden', 'true');

  const info = document.createElement('div');
  info.className = 'min-w-0';

  const filaTitulo = document.createElement('div');
  filaTitulo.className = 'flex flex-wrap items-center gap-2';

  const titulo = document.createElement('p');
  titulo.className = 'break-words text-sm font-extrabold text-bdb-negro';
  titulo.textContent = movimiento.description || meta.label;

  const badge = document.createElement('span');
  badge.className = `status-badge-sm ${meta.badgeClass}`;
  const punto = document.createElement('span');
  punto.className = `status-dot ${meta.dotClass}`;
  punto.setAttribute('aria-hidden', 'true');
  badge.append(punto, document.createTextNode(`${meta.category} · ${meta.label}`));

  filaTitulo.append(titulo, badge);

  const fecha = document.createElement('p');
  fecha.className = 'mt-1.5 text-xs font-medium text-slate-400';
  const fechaMovimiento = new Date(movimiento.date);
  if (Number.isNaN(fechaMovimiento.getTime())) {
    fecha.textContent = 'Fecha no disponible';
  } else {
    fecha.textContent = fechaMovimiento.toLocaleString('es-CO', { timeZone: 'America/Bogota' });
  }

  info.append(filaTitulo, fecha);
  izquierda.append(icono, info);

  const derecha = document.createElement('div');
  derecha.className =
    'flex items-baseline justify-between border-t border-dashed border-slate-200 pt-3 sm:block sm:border-0 sm:pt-0 sm:text-right';

  const monto = document.createElement('p');
  monto.className = `text-base font-extrabold tracking-tight ${meta.amountClass}`;
  monto.textContent = meta.sign + formatCurrency(Math.abs(movimiento.amount));

  derecha.append(monto);
  elemento.append(izquierda, derecha);
  listaMovimientos.append(elemento);
}

async function cargarMovimientos(cuentas) {
  listaMovimientos.replaceChildren();
  estadoMovimientos.textContent = 'Cargando movimientos...';
  try {
    const movimientos = await getRecentTransactions(cuentas, 5);
    if (movimientos.length === 0) {
      estadoMovimientos.textContent = 'Todavía no tienes movimientos registrados.';
      return;
    }
    movimientos.forEach((movimiento) => mostrarMovimiento(movimiento));
    estadoMovimientos.textContent = 'Ordenados del más reciente al más antiguo.';
  } catch (error) {
    listaMovimientos.replaceChildren();
    estadoMovimientos.textContent = `No se pudieron cargar los movimientos. ${error.message}`;
    botonReintentar.hidden = false;
  }
}

async function loadDashboardSummary() {
  if (botonReintentar.disabled) return;
  botonReintentar.disabled = true;
  botonReintentar.hidden = true;
  currentTotalBalance = null;
  if (accountsStatusEl) {
    accountsStatusEl.replaceChildren(
      createElement('p', 'status-text-loading', 'Cargando tus cuentas...')
    );
  }
  if (accountsListEl) {
    accountsListEl.replaceChildren();
  }

  try {
    const userId = getCurrentUserId();
    const [user, accounts] = await Promise.all([
      getUserById(userId),
      getAccountsByUserId(userId),
    ]);

    if (!user || typeof user.name !== 'string' || !Array.isArray(accounts)) {
      throw new Error('La respuesta del usuario o sus cuentas no es válida');
    }

    if (greetingEl) {
      greetingEl.textContent = `Hola, ${user.name}`;
    }
    if (subtitleEl) {
      subtitleEl.textContent = "Resumen general de tus productos Neo Nu";
    }

    const totalBalance = calculateTotalBalance(accounts);
    currentTotalBalance = totalBalance;

    if (accountsCountEl) {
      accountsCountEl.textContent = `${accounts.length} ${
        accounts.length === 1 ? "cuenta asociada" : "cuentas asociadas"
      }`;
    }

    if (activeAccountsTextEl) {
      const activeCount = accounts.filter((account) => account.status === 'active').length;
      const activeLabel = `${activeCount} ${activeCount === 1 ? 'cuenta activa' : 'cuentas activas'}`;
      activeAccountsTextEl.textContent =
        accounts.length > 0
          ? `${activeLabel} de ${accounts.length} disponibles para operar.`
          : 'Aún no registras productos bancarios en tu perfil.';
    }

    renderAccountsSection(accounts);
    applyBalanceVisibility();
    await cargarMovimientos(accounts);
  } catch (error) {
    currentTotalBalance = null;
    if (totalBalanceEl) {
      totalBalanceEl.textContent = 'No disponible';
    }
    if (accountsCountEl) {
      accountsCountEl.textContent = 'No disponible';
    }
    if (activeAccountsTextEl) {
      activeAccountsTextEl.textContent = 'No se pudo consultar el estado de tus productos.';
    }
    if (accountsCountBadgeEl) {
      accountsCountBadgeEl.textContent = '';
    }
    if (accountsListEl) {
      accountsListEl.replaceChildren();
    }
    if (accountsStatusEl) {
      accountsStatusEl.replaceChildren(
        createElement(
          'p',
          'status-text-error',
          'No pudimos cargar tus cuentas. Verifica tu conexión e inténtalo de nuevo.'
        )
      );
    }
    listaMovimientos.replaceChildren();
    estadoMovimientos.textContent = 'No se pudieron consultar las cuentas para cargar los movimientos.';
    botonReintentar.hidden = false;
    if (greetingEl) {
      greetingEl.textContent = "No fue posible cargar el resumen";
    }
    if (subtitleEl) {
      subtitleEl.textContent = error instanceof TypeError
        ? 'No se pudo conectar con la API. Comprueba que el servidor esté encendido.'
        : error.message;
    }
  } finally {
    botonReintentar.disabled = false;
  }
}

if (toggleBalanceBtn) {
  toggleBalanceBtn.addEventListener('click', () => {
    isBalanceHidden = !isBalanceHidden;
    applyBalanceVisibility();
  });
}

botonReintentar.addEventListener('click', loadDashboardSummary);
loadDashboardSummary();
