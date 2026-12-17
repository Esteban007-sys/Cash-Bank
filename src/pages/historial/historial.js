// Dependencias compartidas de sesión, consultas y presentación.
import { getCurrentUserId } from '../../auth/session.js';
import { requireAuth } from '../../auth/guards.js';
import { loadUserTransactions, filterTransactions } from '../../services/transactions.service.js';
import { formatCurrency, maskAccountNumber } from '../../utils/formatters.js';
import { obtenerMetaMovimiento } from '../../utils/transaction-meta.js';
import { bindHistoryFilters, getHistoryFilters } from './history-filters.js';

// Referencias y estado local; las peticiones se delegan al servicio.
const form = document.querySelector('#filters');
const select = document.querySelector('#account-filter');
const list = document.querySelector('#movements');
const status = document.querySelector('#status');
const count = document.querySelector('#count');
const retry = document.querySelector('#retry');
const pagination = document.querySelector('#pagination');
const previousPage = document.querySelector('#previous-page');
const nextPage = document.querySelector('#next-page');
const pageStatus = document.querySelector('#page-status');
const PAGE_SIZE = 10;
let transactions = [];
let loading = false;
let currentPage = 1;

// Usa texto seguro para las descripciones recibidas de la API.
function element(tag, classes, text) {
  const node = document.createElement(tag);
  node.className = classes;
  node.textContent = text;
  return node;
}

// Aplica filtros, valida el rango y muestra los movimientos en orden descendente.
function render() {
  list.replaceChildren();
  count.textContent = '';
  try {
    const rows = filterTransactions(transactions, getHistoryFilters(form));
    const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    currentPage = Math.min(currentPage, totalPages);
    const startIndex = (currentPage - 1) * PAGE_SIZE;
    const pageRows = rows.slice(startIndex, startIndex + PAGE_SIZE);

    count.textContent = rows.length + ' movimientos';
    pagination.hidden = rows.length === 0;
    previousPage.disabled = currentPage <= 1;
    nextPage.disabled = currentPage >= totalPages;
    pageStatus.textContent = rows.length
      ? `Página ${currentPage} de ${totalPages} · ${pageRows.length} de ${rows.length} movimientos`
      : 'Sin páginas';

    status.className = 'status-text-loading';
    status.textContent = rows.length ? 'Del más reciente al más antiguo.' : 'No hay movimientos para los filtros seleccionados.';
    const fragment = document.createDocumentFragment();
    for (const tx of pageRows) {
      const meta = obtenerMetaMovimiento(tx.type);
      const row = element('li', 'item-card flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between', '');
      const info = element('div', 'min-w-0', '');
      const date = new Date(tx.date);
      info.append(element('h3', 'font-bold break-words', tx.description || meta.label));
      info.append(element('p', 'text-sm text-slate-500', meta.label + ' · Cuenta #' + tx.accountId));
      info.append(element('p', 'text-xs text-slate-500', Number.isNaN(date.getTime()) ? 'Fecha no disponible' : date.toLocaleString('es-CO', { timeZone: 'America/Bogota' })));
      row.append(info, element('p', 'font-bold ' + meta.amountClass, meta.sign + formatCurrency(Math.abs(tx.amount))));
      fragment.append(row);
    }
    list.append(fragment);
  } catch (error) {
    status.className = 'status-text-error';
    status.textContent = error.message;
    pagination.hidden = true;
  }
}

function applyFiltersAndResetPage() {
  currentPage = 1;
  render();
}

// Carga inicial y reintento sin solicitudes duplicadas ni resultados parciales.
async function load() {
  if (loading) return;
  loading = true;
  retry.hidden = true;
  form.querySelectorAll('button, input, select').forEach(node => { node.disabled = true; });
  list.replaceChildren();
  count.textContent = '';
  status.className = 'status-text-loading';
  status.textContent = 'Cargando movimientos...';
  try {
    const data = await loadUserTransactions(getCurrentUserId());
    transactions = data.transactions;
    const selected = select.value;
    select.replaceChildren(new Option('Todas mis cuentas', ''));
    data.accounts.forEach(account => select.add(new Option('Cuenta #' + account.id + ' · ' + maskAccountNumber(account.accountNumber), account.id)));
    select.value = selected;
    form.querySelectorAll('button, input, select').forEach(node => { node.disabled = false; });
    render();
  } catch (error) {
    transactions = [];
    status.className = 'status-text-error';
    status.textContent = 'No se pudo cargar el historial. ' + error.message;
    retry.hidden = false;
  } finally {
    loading = false;
  }
}

// Eventos: espera a que el navegador restaure los campos al limpiar.
if (requireAuth()) {
  bindHistoryFilters(form, applyFiltersAndResetPage);
  previousPage.addEventListener('click', () => {
    if (currentPage > 1) {
      currentPage -= 1;
      render();
      list.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
  });
  nextPage.addEventListener('click', () => {
    const rows = filterTransactions(transactions, getHistoryFilters(form));
    const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    if (currentPage < totalPages) {
      currentPage += 1;
      render();
      list.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
  });
  retry.addEventListener('click', load);
  load();
}
