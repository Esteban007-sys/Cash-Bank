import { getUserById } from "../../api/users.api.js";
import { requireAuth } from "../../auth/guards.js";
import { getCurrentUserId } from "../../auth/session.js";
import {
  hasProfileChanges,
  updateUserProfile,
  validateProfileUpdate,
} from "../../services/profile.service.js";

const subtitleEl = document.querySelector("#profile-subtitle");
const alertEl = document.querySelector("#profile-alert");
const formEl = document.querySelector("#profile-form");
const dirtyBadgeEl = document.querySelector("#profile-dirty-badge");

const topbarNameEl = document.querySelector("#topbar-user-name");
const topbarRoleEl = document.querySelector("#topbar-user-role");
const topbarAvatarEl = document.querySelector("#topbar-user-avatar");

const summaryAvatarEl = document.querySelector("#summary-avatar");
const summaryNameEl = document.querySelector("#summary-name");
const summaryEmailEl = document.querySelector("#summary-email");
const summaryPhoneEl = document.querySelector("#summary-phone");
const summaryCityEl = document.querySelector("#summary-city");
const summaryAddressEl = document.querySelector("#summary-address");
const summaryStatusEl = document.querySelector("#summary-status");
const summaryDocumentEl = document.querySelector("#summary-document");

const docTypeInputEl = document.querySelector("#profile-doc-type");
const documentInputEl = document.querySelector("#profile-document");
const cityInputEl = document.querySelector("#profile-city");
const fullNameInputEl = document.querySelector("#profile-fullname");
const emailInputEl = document.querySelector("#profile-email");
const phoneInputEl = document.querySelector("#profile-phone");
const addressInputEl = document.querySelector("#profile-address");
const docErrorEl = document.querySelector("#error-document");

const reloadBtnEl = document.querySelector("#reload-profile-btn");
const saveBtnEl = document.querySelector("#save-profile-btn");

const editableInputs = {
  fullName: fullNameInputEl,
  email: emailInputEl,
  phone: phoneInputEl,
  city: cityInputEl,
  address: addressInputEl,
};

let loadedUser = null;
let isBusy = false;

function setFormBusy(busy, submitLabel = null) {
  isBusy = busy;
  for (const input of Object.values(editableInputs)) {
    if (input) input.disabled = busy;
  }
  if (reloadBtnEl) reloadBtnEl.disabled = busy;
  if (saveBtnEl) {
    saveBtnEl.disabled = busy;
    if (submitLabel !== null) {
      saveBtnEl.textContent = submitLabel;
    } else if (!busy) {
      saveBtnEl.textContent = "Guardar cambios";
    }
  }
  formEl?.setAttribute("aria-busy", String(busy));
}

function showAlert(message, type = "error") {
  if (!alertEl) return;
  alertEl.textContent = message;
  alertEl.className = `nu-alert ${type === "success" ? "is-success" : "is-error"}`;
  alertEl.hidden = false;
}

function clearAlert() {
  if (!alertEl) return;
  alertEl.textContent = "";
  alertEl.hidden = true;
}

async function showModalFeedback(icon, title, text) {
  if (window.Swal && typeof window.Swal.fire === "function") {
    await window.Swal.fire({
      icon,
      title,
      text,
      confirmButtonText: "Entendido",
      confirmButtonColor: "#0038a8",
    });
    return;
  }
  window.alert(`${title}\n${text}`);
}

async function confirmProfileSave() {
  if (window.Swal && typeof window.Swal.fire === "function") {
    const result = await window.Swal.fire({
      icon: "question",
      title: "¿Guardar cambios del perfil?",
      text: "Se actualizarán tus datos personales registrados en Cash Bank.",
      showCancelButton: true,
      confirmButtonText: "Sí, guardar cambios",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#0038a8",
      cancelButtonColor: "#64748b",
      focusCancel: true,
      reverseButtons: true,
    });
    return Boolean(result.isConfirmed);
  }
  return window.confirm("¿Confirmas que deseas guardar los cambios en tu perfil?");
}

async function confirmProfileReset() {
  if (window.Swal && typeof window.Swal.fire === "function") {
    const result = await window.Swal.fire({
      icon: "warning",
      title: "¿Descartar cambios sin guardar?",
      text: "Se restaurarán los últimos datos guardados de tu perfil.",
      showCancelButton: true,
      confirmButtonText: "Sí, restablecer",
      cancelButtonText: "Seguir editando",
      confirmButtonColor: "#0038a8",
      cancelButtonColor: "#64748b",
      reverseButtons: true,
    });
    return Boolean(result.isConfirmed);
  }
  return window.confirm("¿Deseas descartar los cambios sin guardar?");
}

function resetDocumentNotice() {
  if (docErrorEl) docErrorEl.textContent = "No editable desde el perfil.";
}

function clearFieldErrors() {
  for (const [field, input] of Object.entries(editableInputs)) {
    const errorEl = document.querySelector(`#error-${field}`);
    if (errorEl) errorEl.textContent = "";
    input?.classList.remove("is-invalid");
    input?.setAttribute("aria-invalid", "false");
  }
  resetDocumentNotice();
}

function setFieldError(field, message) {
  if (field === "document" || field === "documentType") {
    if (docErrorEl) docErrorEl.textContent = message;
    return;
  }
  const errorEl = document.querySelector(`#error-${field}`);
  if (errorEl) errorEl.textContent = message;
  editableInputs[field]?.classList.add("is-invalid");
  editableInputs[field]?.setAttribute("aria-invalid", "true");
}

function applyFieldErrors(errors = {}) {
  let firstInvalidInput = null;
  for (const [field, message] of Object.entries(errors)) {
    setFieldError(field, message);
    if (!firstInvalidInput && editableInputs[field]) {
      firstInvalidInput = editableInputs[field];
    }
  }
  firstInvalidInput?.focus();
}

function getInitials(name) {
  const clean = String(name || "").trim();
  if (!clean) return "U";
  return clean
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("");
}

function extractDocumentType(user) {
  return String(
    user?.documentType ??
      user?.docType ??
      user?.idType ??
      user?.tipoDocumento ??
      "CC"
  );
}

function extractDocumentValue(user) {
  return String(
    user?.document ??
      user?.documentNumber ??
      user?.cedula ??
      user?.identification ??
      "Sin documento registrado"
  );
}

function getFormSnapshot() {
  return {
    fullName: fullNameInputEl?.value.trim() || "",
    email: emailInputEl?.value.trim() || "",
    phone: phoneInputEl?.value.trim() || "",
    city: cityInputEl?.value.trim() || "",
    address: addressInputEl?.value.trim() || "",
  };
}

function hasUnsavedChanges() {
  return hasProfileChanges(loadedUser, getFormSnapshot());
}

function syncDirtyState() {
  if (!dirtyBadgeEl) return;
  const dirty = hasUnsavedChanges();
  dirtyBadgeEl.textContent = dirty ? "Cambios sin guardar" : "Sin cambios";
  dirtyBadgeEl.className = `nu-status-pill ${dirty ? "is-dirty" : "is-clean"}`;
}

function populateUserView(user) {
  const fullName = user?.fullName || user?.name || "";
  const email = user?.email || "";
  const phone = user?.phone || user?.telefono || "";
  const city = user?.city || user?.ciudad || "";
  const address = user?.address || user?.direccion || "";
  const docType = extractDocumentType(user);
  const documentValue = extractDocumentValue(user);
  const initials = getInitials(fullName);

  if (docTypeInputEl) docTypeInputEl.value = docType;
  if (documentInputEl) documentInputEl.value = documentValue;
  if (fullNameInputEl) fullNameInputEl.value = fullName;
  if (emailInputEl) emailInputEl.value = email;
  if (phoneInputEl) phoneInputEl.value = phone;
  if (cityInputEl) cityInputEl.value = city;
  if (addressInputEl) addressInputEl.value = address;

  if (topbarNameEl) topbarNameEl.textContent = fullName || "Mi espacio";
  if (topbarRoleEl) topbarRoleEl.textContent = user?.role || "Banca personal";
  if (topbarAvatarEl) topbarAvatarEl.textContent = initials;

  if (summaryAvatarEl) summaryAvatarEl.textContent = initials;
  if (summaryNameEl) summaryNameEl.textContent = fullName || "Usuario Cash Bank";
  if (summaryEmailEl) summaryEmailEl.textContent = email || "Sin correo registrado";
  if (summaryPhoneEl) summaryPhoneEl.textContent = phone || "---";
  if (summaryCityEl) summaryCityEl.textContent = city || "---";
  if (summaryAddressEl) summaryAddressEl.textContent = address || "---";
  if (summaryStatusEl) {
    summaryStatusEl.textContent = String(user?.status || "ACTIVO").toUpperCase();
  }
  if (summaryDocumentEl) summaryDocumentEl.textContent = `${docType} · ${documentValue}`;

  syncDirtyState();
}

function bindProfileAvatarNavigation() {
  const avatars = new Set();
  if (topbarAvatarEl) avatars.add(topbarAvatarEl);
  document.querySelectorAll(".user-avatar, .nu-avatar").forEach((el) => avatars.add(el));

  avatars.forEach((avatar) => {
    avatar.style.cursor = "pointer";
    avatar.setAttribute("role", "link");
    avatar.setAttribute("tabindex", "0");
    avatar.setAttribute("title", "Ir a mi perfil - Cash Bank");

    const goToProfile = (event) => {
      event.preventDefault();
      if (!window.location.pathname.endsWith("/perfil/perfil.html")) {
        window.location.href = "../perfil/perfil.html";
      }
    };

    avatar.addEventListener("click", goToProfile);
    avatar.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        goToProfile(event);
      }
    });
  });
}

async function loadCurrentUserProfile() {
  clearAlert();
  clearFieldErrors();
  setFormBusy(true);

  try {
    const userId = getCurrentUserId();
    if (!userId) {
      throw new Error("No se encontró una sesión activa.");
    }

    const user = await getUserById(userId);
    if (!user) {
      throw new Error("No se encontraron datos para el usuario actual.");
    }

    loadedUser = user;
    populateUserView(user);

    if (subtitleEl) {
      subtitleEl.textContent = "Consulta y mantén al día tu información de contacto.";
    }
  } catch (error) {
    if (subtitleEl) {
      subtitleEl.textContent = "No fue posible cargar tus datos personales.";
    }
    const message = error.message || "Error al consultar el perfil del usuario.";
    showAlert(message, "error");
    await showModalFeedback("error", "Error al cargar perfil", message);
  } finally {
    setFormBusy(false);
  }
}

function lockReadonlyFields() {
  if (loadedUser && documentInputEl) {
    documentInputEl.value = extractDocumentValue(loadedUser);
  }
  if (loadedUser && docTypeInputEl) {
    docTypeInputEl.value = extractDocumentType(loadedUser);
  }
  if (docErrorEl) {
    docErrorEl.textContent = "El documento no se puede modificar.";
  }
}

documentInputEl?.addEventListener("input", lockReadonlyFields);
documentInputEl?.addEventListener("keydown", (event) => {
  if (!event.ctrlKey && !event.metaKey && event.key.length === 1) {
    event.preventDefault();
    lockReadonlyFields();
  }
});

docTypeInputEl?.addEventListener("input", lockReadonlyFields);
docTypeInputEl?.addEventListener("keydown", (event) => {
  if (!event.ctrlKey && !event.metaKey && event.key.length === 1) {
    event.preventDefault();
    lockReadonlyFields();
  }
});

for (const [field, input] of Object.entries(editableInputs)) {
  input?.addEventListener("input", () => {
    const errorEl = document.querySelector(`#error-${field}`);
    if (errorEl) errorEl.textContent = "";
    input.classList.remove("is-invalid");
    input.setAttribute("aria-invalid", "false");
    clearAlert();
    syncDirtyState();
  });
}

reloadBtnEl?.addEventListener("click", async () => {
  if (isBusy || !loadedUser) return;

  if (hasUnsavedChanges()) {
    const confirmed = await confirmProfileReset();
    if (!confirmed) return;
  }

  clearAlert();
  clearFieldErrors();
  populateUserView(loadedUser);
  showAlert("Se restablecieron los datos guardados del perfil.", "success");
});

formEl?.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (isBusy || !requireAuth()) return;

  clearAlert();
  clearFieldErrors();

  if (!loadedUser) {
    const message = "No hay un perfil cargado para actualizar.";
    showAlert(message, "error");
    await showModalFeedback("error", "Perfil no disponible", message);
    return;
  }

  const payload = getFormSnapshot();

  // Detecta manipulación manual de campos readonly desde el DOM para que el servicio los bloquee.
  const displayedDocument = documentInputEl?.value.trim();
  if (displayedDocument !== undefined && displayedDocument !== extractDocumentValue(loadedUser)) {
    payload.document = displayedDocument;
  }
  const displayedDocType = docTypeInputEl?.value.trim();
  if (displayedDocType !== undefined && displayedDocType !== extractDocumentType(loadedUser)) {
    payload.documentType = displayedDocType;
  }

  const validation = validateProfileUpdate(payload);
  if (!validation.valid) {
    applyFieldErrors(validation.errors);
    const message = "Revisa los campos marcados antes de guardar.";
    showAlert(message, "error");
    await showModalFeedback("warning", "Datos por corregir", message);
    return;
  }

  if (
    !hasProfileChanges(loadedUser, payload) &&
    payload.document === undefined &&
    payload.documentType === undefined
  ) {
    const message = "No hay cambios nuevos para guardar en tu perfil.";
    showAlert(message, "success");
    await showModalFeedback("info", "Sin cambios pendientes", message);
    return;
  }

  const confirmed = await confirmProfileSave();
  if (!confirmed || !requireAuth()) return;

  setFormBusy(true, "Guardando...");

  try {
    const updatedUser = await updateUserProfile(loadedUser.id, payload);
    loadedUser = updatedUser;
    populateUserView(updatedUser);

    const successMessage = "Tus datos personales se actualizaron correctamente.";
    showAlert(successMessage, "success");
    await showModalFeedback("success", "Perfil actualizado", successMessage);
  } catch (error) {
    if (error.code === "DOCUMENT_IMMUTABLE") {
      lockReadonlyFields();
    }
    if (error.fields) {
      applyFieldErrors(error.fields);
    }

    const errorMessage =
      error.fields || error.code
        ? error.message
        : "No fue posible guardar los cambios del perfil. Comprueba tu conexión e inténtalo de nuevo.";
    showAlert(errorMessage, "error");
    await showModalFeedback("error", "No pudimos actualizar tu perfil", errorMessage);
  } finally {
    setFormBusy(false);
  }
});

bindProfileAvatarNavigation();
if (requireAuth()) {
  loadCurrentUserProfile();
}
