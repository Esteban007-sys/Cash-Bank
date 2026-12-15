import { getCurrentUserId } from "../../auth/session.js";
import { getUserById, updateUser } from "../../api/users.api.js";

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

function setFormBusy(isBusy) {
  for (const input of Object.values(editableInputs)) {
    if (input) input.disabled = isBusy;
  }
  if (reloadBtnEl) reloadBtnEl.disabled = isBusy;
  if (saveBtnEl) saveBtnEl.disabled = isBusy;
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

function resetDocumentNotice() {
  if (docErrorEl) docErrorEl.textContent = "No editable desde el perfil.";
}

function clearFieldErrors() {
  for (const [field, input] of Object.entries(editableInputs)) {
    const errorEl = document.querySelector(`#error-${field}`);
    if (errorEl) errorEl.textContent = "";
    input?.classList.remove("is-invalid");
  }
  resetDocumentNotice();
}

function setFieldError(field, message) {
  const errorEl = document.querySelector(`#error-${field}`);
  if (errorEl) errorEl.textContent = message;
  editableInputs[field]?.classList.add("is-invalid");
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
  if (!loadedUser) return false;
  const current = getFormSnapshot();
  return (
    current.fullName !== String(loadedUser.fullName || loadedUser.name || "").trim() ||
    current.email !== String(loadedUser.email || "").trim() ||
    current.phone !== String(loadedUser.phone || loadedUser.telefono || "").trim() ||
    current.city !== String(loadedUser.city || loadedUser.ciudad || "").trim() ||
    current.address !== String(loadedUser.address || loadedUser.direccion || "").trim()
  );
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

function validateProfileForm({ fullName, email, phone, city, address }) {
  const errors = {};

  if (!fullName || fullName.trim().length < 3) {
    errors.fullName = "Ingresa tu nombre completo (mínimo 3 caracteres).";
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!email || !emailRegex.test(email.trim())) {
    errors.email = "Ingresa un correo electrónico válido.";
  }

  const cleanPhone = String(phone || "").replace(/[\s()-]/g, "");
  if (!/^\d{7,15}$/.test(cleanPhone)) {
    errors.phone = "Ingresa un teléfono válido (7 a 15 dígitos).";
  }

  if (city && city.trim().length < 2) {
    errors.city = "Ingresa una ciudad válida.";
  }

  if (address && address.trim().length < 4) {
    errors.address = "Ingresa una dirección más detallada.";
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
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
    showAlert(error.message || "Error al consultar el perfil del usuario.", "error");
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
    syncDirtyState();
  });
}

reloadBtnEl?.addEventListener("click", () => {
  if (!loadedUser) return;
  clearAlert();
  clearFieldErrors();
  populateUserView(loadedUser);
  showAlert("Se restablecieron los datos guardados del perfil.", "success");
});

formEl?.addEventListener("submit", async (event) => {
  event.preventDefault();
  clearAlert();
  clearFieldErrors();

  if (!loadedUser) {
    showAlert("No hay un perfil cargado para actualizar.", "error");
    return;
  }

  const payload = getFormSnapshot();
  const validation = validateProfileForm(payload);

  if (!validation.valid) {
    for (const [field, msg] of Object.entries(validation.errors)) {
      setFieldError(field, msg);
    }
    showAlert("Revisa los campos marcados antes de guardar.", "error");
    return;
  }

  setFormBusy(true);

  try {
    const originalDocument = extractDocumentValue(loadedUser);
    const originalDocType = extractDocumentType(loadedUser);

    const updatedUser = await updateUser(loadedUser.id, {
      ...loadedUser,
      ...payload,
      ...(loadedUser.name !== undefined ? { name: payload.fullName } : {}),
      ...(loadedUser.ciudad !== undefined ? { ciudad: payload.city } : {}),
      ...(loadedUser.direccion !== undefined ? { direccion: payload.address } : {}),
      ...(loadedUser.document !== undefined ? { document: originalDocument } : {}),
      ...(loadedUser.documentNumber !== undefined
        ? { documentNumber: originalDocument }
        : {}),
      ...(loadedUser.documentType !== undefined
        ? { documentType: originalDocType }
        : {}),
    });

    loadedUser = updatedUser;
    populateUserView(updatedUser);
    showAlert("Tus datos personales se actualizaron correctamente.", "success");
  } catch (error) {
    showAlert(
      error.message || "No fue posible guardar los cambios del perfil.",
      "error"
    );
  } finally {
    setFormBusy(false);
  }
});

bindProfileAvatarNavigation();
loadCurrentUserProfile();