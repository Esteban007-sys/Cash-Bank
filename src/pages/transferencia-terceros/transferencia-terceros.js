// Lógica de esta página. Importar las peticiones desde ../../api/.
// Las peticiones fetch se implementarán en los módulos API.
import { getCurrentUserId } from "../../auth/session.js";
import { requireAuth } from "../../auth/guards.js";
import { getAccountsByUserId } from "../../api/accounts.api.js";
import { transferToThirdPartyAccount } from "../../services/operations.service.js";
import { formatCurrency } from "../../utils/formatters.js";

const userInfoEl = document.querySelector("#transfer-user-info");
const formEl = document.querySelector("#third-party-transfer-form");
const sourceSelectEl = document.querySelector("#source-account");
const targetInputEl = document.querySelector("#target-account-number");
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

let currentUserId = null;
const requestedSourceAccountId = new URLSearchParams(window.location.search).get("sourceAccountId");

function formatAccountOption(account) {
  const numberOrId = account.accountNumber || `Cuenta #${account.id}`;
  const statusLabel = account.status === "active" ? "Activa" : "Bloqueada";
  return `${numberOrId} (${statusLabel}) - ${formatCurrency(account.balance)}`;
}

function populateSourceSelect(accounts) {
  const previousValue = sourceSelectEl.value;
  sourceSelectEl.innerHTML = `<option value="">Selecciona cuenta de origen</option>`;

  for (const account of accounts) {
    const option = document.createElement("option");
    option.value = String(account.id);
    option.textContent = formatAccountOption(account);
    sourceSelectEl.appendChild(option);
  }

  if (previousValue) sourceSelectEl.value = previousValue;
  else if (accounts.some((account) => String(account.id) === requestedSourceAccountId)) {
    sourceSelectEl.value = requestedSourceAccountId;
  }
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

  receiptSectionEl.hidden = false;
}

async function loadAccounts() {
  try {
    currentUserId = getCurrentUserId();
    const accounts = await getAccountsByUserId(currentUserId);
    populateSourceSelect(accounts);

    if (userInfoEl) {
      userInfoEl.textContent = `Tienes ${accounts.length} ${
        accounts.length === 1 ? "cuenta disponible" : "cuentas disponibles"
      } para enviar.`;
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
  const targetAccountNumber = targetInputEl.value;
  const amount = Number(amountInputEl.value);
  const description = descriptionInputEl.value;

  if (submitBtnEl) submitBtnEl.disabled = true;

  try {
    const result = await transferToThirdPartyAccount({
      userId: currentUserId,
      sourceAccountId,
      targetAccountNumber,
      amount,
      description,
    });

    if (!result.ok) {
      if (feedbackEl) feedbackEl.textContent = result.message;
      return;
    }

    renderReceipt(result.receipt);
    targetInputEl.value = "";
    amountInputEl.value = "";
    descriptionInputEl.value = "";
    if (feedbackEl) {
      feedbackEl.textContent = "Transferencia a tercero realizada con éxito.";
    }

    await loadAccounts();
  } catch (error) {
    if (feedbackEl) {
      feedbackEl.textContent =
        error.message || "Ocurrió un error al realizar la transferencia.";
    }
  } finally {
    if (submitBtnEl) submitBtnEl.disabled = false;
  }
});

if (requireAuth()) {
  loadAccounts();
}
