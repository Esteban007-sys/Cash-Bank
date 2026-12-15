// Lógica de esta página. Importar las peticiones desde ../../api/.
// Las peticiones fetch se implementarán en los módulos API.

import { getCurrentUserId } from "../../auth/session.js";
import { requireAuth } from "../../auth/guards.js";
import { getAccountsByUserId } from "../../api/accounts.api.js";
import { transferBetweenOwnAccounts } from "../../services/operations.service.js";
import { formatCurrency } from "../../utils/formatters.js";

const userInfoEl = document.querySelector("#transfer-user-info");
const formEl = document.querySelector("#own-transfer-form");
const sourceSelectEl = document.querySelector("#source-account");
const targetSelectEl = document.querySelector("#target-account");
const amountInputEl = document.querySelector("#transfer-amount");
const descriptionInputEl = document.querySelector("#transfer-description");
const submitBtnEl = document.querySelector("#submit-transfer-btn");
const feedbackEl = document.querySelector("#transfer-feedback");

const receiptSectionEl = document.querySelector("#receipt-section");
const receiptRefEl = document.querySelector("#receipt-ref");
const receiptDateEl = document.querySelector("#receipt-date");
const receiptSourceEl = document.querySelector("#receipt-source");
const receiptTargetEl = document.querySelector("#receipt-target");
const receiptAmountEl = document.querySelector("#receipt-amount");
const receiptDescriptionEl = document.querySelector("#receipt-description");
const receiptSourceBalanceEl = document.querySelector("#receipt-source-balance");
const receiptTargetBalanceEl = document.querySelector("#receipt-target-balance");

let currentUserId = null;
const requestedSourceAccountId = new URLSearchParams(window.location.search).get("sourceAccountId");

function formatAccountOption(account) {
  const numberOrId = account.accountNumber || `Cuenta #${account.id}`;
  const statusLabel = account.status === "active" ? "Activa" : "Bloqueada";
  return `${numberOrId} (${statusLabel}) - ${formatCurrency(account.balance)}`;
}

function populateAccountSelects(accounts) {
  const previousSource = sourceSelectEl.value;
  const previousTarget = targetSelectEl.value;

  sourceSelectEl.innerHTML = `<option value="">Selecciona cuenta de origen</option>`;
  targetSelectEl.innerHTML = `<option value="">Selecciona cuenta de destino</option>`;

  for (const account of accounts) {
    const sourceOption = document.createElement("option");
    sourceOption.value = String(account.id);
    sourceOption.textContent = formatAccountOption(account);
    sourceSelectEl.appendChild(sourceOption);

    const targetOption = document.createElement("option");
    targetOption.value = String(account.id);
    targetOption.textContent = formatAccountOption(account);
    targetSelectEl.appendChild(targetOption);
  }

  if (previousSource) sourceSelectEl.value = previousSource;
  else if (accounts.some((account) => String(account.id) === requestedSourceAccountId)) {
    sourceSelectEl.value = requestedSourceAccountId;
  }
  if (previousTarget) targetSelectEl.value = previousTarget;
}

function renderReceipt(receipt) {
  if (!receiptSectionEl) return;

  receiptRefEl.textContent = receipt.reference;
  receiptDateEl.textContent = new Date(receipt.date).toLocaleString("es-CO");
  receiptSourceEl.textContent = receipt.sourceAccount.label;
  receiptTargetEl.textContent = receipt.targetAccount.label;
  receiptAmountEl.textContent = formatCurrency(receipt.amount);
  receiptDescriptionEl.textContent = receipt.description;
  receiptSourceBalanceEl.textContent = formatCurrency(receipt.sourceAccount.newBalance);
  receiptTargetBalanceEl.textContent = formatCurrency(receipt.targetAccount.newBalance);

  receiptSectionEl.hidden = false;
}

async function loadAccounts() {
  try {
    currentUserId = getCurrentUserId();
    const accounts = await getAccountsByUserId(currentUserId);
    populateAccountSelects(accounts);

    if (userInfoEl) {
      userInfoEl.textContent = `Tienes ${accounts.length} ${
        accounts.length === 1 ? "cuenta disponible" : "cuentas disponibles"
      }.`;
    }
  } catch (error) {
    if (userInfoEl) {
      userInfoEl.textContent = "No fue posible cargar tus cuentas.";
    }
    if (feedbackEl) {
      feedbackEl.textContent = error.message;
    }
  }
}

formEl?.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (feedbackEl) feedbackEl.textContent = "";

  const sourceAccountId = sourceSelectEl.value;
  const targetAccountId = targetSelectEl.value;
  const amount = Number(amountInputEl.value);
  const description = descriptionInputEl.value;

  if (submitBtnEl) submitBtnEl.disabled = true;

  try {
    const result = await transferBetweenOwnAccounts({
      userId: currentUserId,
      sourceAccountId,
      targetAccountId,
      amount,
      description,
    });

    if (!result.ok) {
      if (feedbackEl) feedbackEl.textContent = result.message;
      return;
    }

    renderReceipt(result.receipt);
    amountInputEl.value = "";
    descriptionInputEl.value = "";
    if (feedbackEl) {
      feedbackEl.textContent = "Transferencia realizada con éxito.";
    }

    await loadAccounts();
  } catch (error) {
    if (feedbackEl) {
      feedbackEl.textContent = error.message || "Ocurrió un error en la transferencia.";
    }
  } finally {
    if (submitBtnEl) submitBtnEl.disabled = false;
  }
});

if (requireAuth()) {
  loadAccounts();
}
