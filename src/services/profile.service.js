import { getUserById, getUsers, updateUser } from '../api/users.api.js';
import { getCurrentUserId } from '../auth/session.js';
import {
  validateEmail,
  validatePhone,
  validateRequired,
} from '../utils/validators.js';

export const EDITABLE_PROFILE_FIELDS = Object.freeze([
  'fullName',
  'name',
  'email',
  'phone',
  'city',
  'address',
]);

export const DOCUMENT_PROTECTED_FIELDS = Object.freeze([
  'document',
  'documentNumber',
  'cedula',
  'identification',
]);

export const DOCUMENT_TYPE_PROTECTED_FIELDS = Object.freeze([
  'documentType',
  'docType',
  'idType',
  'tipoDocumento',
]);

const IMMUTABLE_SYSTEM_FIELDS = Object.freeze(['id', 'status', 'role', 'birthDate']);

function createServiceError(message, { code = 'PROFILE_ERROR', fields = null } = {}) {
  const error = new Error(message);
  error.code = code;
  if (fields && Object.keys(fields).length > 0) {
    error.fields = fields;
  }
  return error;
}

function getStoredDocument(user) {
  for (const key of DOCUMENT_PROTECTED_FIELDS) {
    if (user && user[key] !== undefined && user[key] !== null) {
      return String(user[key]).trim();
    }
  }
  return '';
}

function getStoredDocumentType(user) {
  for (const key of DOCUMENT_TYPE_PROTECTED_FIELDS) {
    if (user && user[key] !== undefined && user[key] !== null) {
      return String(user[key]).trim();
    }
  }
  return 'CC';
}

function normalizeOptionalText(value) {
  if (value === undefined || value === null) return '';
  return String(value).trim();
}

/**
 * Valida los datos editables del formulario de perfil usando los validadores centrales.
 * @param {Record<string, unknown>} payload
 * @returns {{ valid: boolean, errors: Record<string, string>, data: { fullName: string, email: string, phone: string, city: string, address: string } }}
 */
export function validateProfileUpdate(payload = {}) {
  const errors = {};
  const source = payload && typeof payload === 'object' ? payload : {};

  const rawFullName = source.fullName !== undefined ? source.fullName : source.name;
  const fullNameRequired = validateRequired(rawFullName, 'El nombre completo');
  let fullName = '';

  if (!fullNameRequired.valid) {
    errors.fullName = 'Ingresa tu nombre completo (mínimo 3 caracteres).';
  } else if (fullNameRequired.value.length < 3 || fullNameRequired.value.length > 100) {
    errors.fullName = 'El nombre completo debe tener entre 3 y 100 caracteres.';
  } else if (!/\p{L}/u.test(fullNameRequired.value)) {
    errors.fullName = 'Ingresa un nombre completo válido.';
  } else {
    fullName = fullNameRequired.value;
  }

  const emailCheck = validateEmail(source.email);
  const email = emailCheck.valid ? emailCheck.value : normalizeOptionalText(source.email).toLowerCase();
  if (!emailCheck.valid) {
    errors.email = emailCheck.message;
  }

  const rawPhone = source.phone !== undefined ? source.phone : source.telefono;
  const phoneCheck = validatePhone(rawPhone);
  const phone = phoneCheck.valid ? phoneCheck.value : normalizeOptionalText(rawPhone);
  if (!phoneCheck.valid) {
    errors.phone = phoneCheck.message;
  }

  const rawCity = source.city !== undefined ? source.city : source.ciudad;
  const city = normalizeOptionalText(rawCity);
  if (city && (city.length < 2 || city.length > 80)) {
    errors.city = 'Ingresa una ciudad válida (2 a 80 caracteres).';
  }

  const rawAddress = source.address !== undefined ? source.address : source.direccion;
  const address = normalizeOptionalText(rawAddress);
  if (address && (address.length < 4 || address.length > 150)) {
    errors.address = 'Ingresa una dirección más detallada (4 a 150 caracteres).';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    data: {
      fullName,
      email,
      phone,
      city,
      address,
    },
  };
}

/**
 * Compara los datos editables del formulario con el usuario cargado para saber si hay cambios reales.
 * @param {Record<string, unknown> | null} currentUser
 * @param {Record<string, unknown>} payload
 * @returns {boolean}
 */
export function hasProfileChanges(currentUser, payload = {}) {
  if (!currentUser || typeof currentUser !== 'object') return false;
  const source = payload && typeof payload === 'object' ? payload : {};

  const nextFullName = normalizeOptionalText(
    source.fullName !== undefined ? source.fullName : source.name
  );
  const nextEmail = normalizeOptionalText(source.email).toLowerCase();
  const nextPhone = normalizeOptionalText(
    source.phone !== undefined ? source.phone : source.telefono
  ).replace(/[\s()-]/g, '');
  const nextCity = normalizeOptionalText(
    source.city !== undefined ? source.city : source.ciudad
  );
  const nextAddress = normalizeOptionalText(
    source.address !== undefined ? source.address : source.direccion
  );

  const currentFullName = normalizeOptionalText(currentUser.fullName || currentUser.name);
  const currentEmail = normalizeOptionalText(currentUser.email).toLowerCase();
  const currentPhone = normalizeOptionalText(
    currentUser.phone || currentUser.telefono
  ).replace(/[\s()-]/g, '');
  const currentCity = normalizeOptionalText(currentUser.city || currentUser.ciudad);
  const currentAddress = normalizeOptionalText(currentUser.address || currentUser.direccion);

  return (
    nextFullName !== currentFullName ||
    nextEmail !== currentEmail ||
    nextPhone !== currentPhone ||
    nextCity !== currentCity ||
    nextAddress !== currentAddress
  );
}

function assertProtectedFieldsUnchanged(payload, currentUser) {
  if (!payload || typeof payload !== 'object') return;

  if (Object.prototype.hasOwnProperty.call(payload, 'password') && payload.password !== undefined) {
    throw createServiceError(
      'La contraseña no se puede modificar desde la edición de perfil. Usa la opción Cambiar contraseña.',
      { code: 'PROTECTED_FIELD' }
    );
  }

  const storedDocument = getStoredDocument(currentUser);
  for (const key of DOCUMENT_PROTECTED_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(payload, key) && payload[key] !== undefined) {
      const attempted = String(payload[key] ?? '').trim();
      if (attempted !== storedDocument) {
        throw createServiceError('El documento de identidad no se puede modificar.', {
          code: 'DOCUMENT_IMMUTABLE',
          fields: { document: 'El documento de identidad no se puede modificar.' },
        });
      }
    }
  }

  const storedDocType = getStoredDocumentType(currentUser);
  for (const key of DOCUMENT_TYPE_PROTECTED_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(payload, key) && payload[key] !== undefined) {
      const attempted = String(payload[key] ?? '').trim();
      if (attempted !== storedDocType) {
        throw createServiceError('El tipo de documento no se puede modificar.', {
          code: 'DOCUMENT_IMMUTABLE',
          fields: { document: 'El documento de identidad y su tipo no se pueden modificar.' },
        });
      }
    }
  }

  for (const key of IMMUTABLE_SYSTEM_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(payload, key) && payload[key] !== undefined) {
      const currentVal = currentUser?.[key];
      if (String(payload[key]) !== String(currentVal ?? '')) {
        throw createServiceError(`El campo ${key} no se puede modificar desde el perfil.`, {
          code: 'PROTECTED_FIELD',
        });
      }
    }
  }
}

/**
 * Actualiza los datos personales del usuario mediante API (BANK-25):
 * - Verifica sesión activa y correspondencia con userId.
 * - Valida campos obligatorios y formatos usando src/utils/validators.js.
 * - Bloquea modificaciones al documento y nunca reenvía ni altera el hash de contraseña.
 * - Verifica que el correo no esté duplicado en otra cuenta (sin distinguir mayúsculas/minúsculas).
 *
 * @param {string | number} userId
 * @param {Record<string, unknown>} payload
 * @returns {Promise<Object>}
 */
export async function updateUserProfile(userId, payload) {
  if (userId === undefined || userId === null || String(userId).trim() === '') {
    throw createServiceError('El identificador del usuario es obligatorio.', {
      code: 'INVALID_USER_ID',
    });
  }

  if (!payload || typeof payload !== 'object') {
    throw createServiceError('Debes enviar los datos del perfil a actualizar.', {
      code: 'INVALID_PAYLOAD',
    });
  }

  // Bloqueo temprano si intentan enviar contraseña desde edición de perfil.
  if (Object.prototype.hasOwnProperty.call(payload, 'password') && payload.password !== undefined) {
    throw createServiceError(
      'La contraseña no se puede modificar desde la edición de perfil. Usa la opción Cambiar contraseña.',
      { code: 'PROTECTED_FIELD' }
    );
  }

  const normalizedUserId = String(userId).trim();
  const activeUserId = getCurrentUserId();
  if (!activeUserId) {
    throw createServiceError('Tu sesión terminó. Inicia sesión nuevamente.', {
      code: 'SESSION_EXPIRED',
    });
  }

  if (String(activeUserId) !== normalizedUserId) {
    throw createServiceError('Solo puedes modificar los datos de tu propia cuenta.', {
      code: 'UNAUTHORIZED_USER',
    });
  }

  const validation = validateProfileUpdate(payload);
  if (!validation.valid) {
    throw createServiceError('Revisa los campos marcados antes de guardar.', {
      code: 'VALIDATION_ERROR',
      fields: validation.errors,
    });
  }

  const currentUser = await getUserById(normalizedUserId);
  if (!currentUser || String(currentUser.id) !== normalizedUserId) {
    throw createServiceError('No se encontró el perfil del usuario actual.', {
      code: 'USER_NOT_FOUND',
    });
  }

  assertProtectedFieldsUnchanged(payload, currentUser);

  // Validación de duplicado de correo (case-insensitive) excluyendo al propio usuario.
  const allUsers = await getUsers();
  const duplicateOwner = allUsers.find(
    (candidate) =>
      candidate &&
      String(candidate.id) !== normalizedUserId &&
      normalizeOptionalText(candidate.email).toLowerCase() === validation.data.email
  );

  if (duplicateOwner) {
    throw createServiceError('Este correo electrónico ya está registrado en otra cuenta.', {
      code: 'EMAIL_DUPLICATE',
      fields: {
        email: 'Este correo electrónico ya está registrado en otra cuenta.',
      },
    });
  }

  // Revalidamos la sesión antes de enviar el PATCH.
  if (String(getCurrentUserId() ?? '') !== normalizedUserId) {
    throw createServiceError('Tu sesión cambió. Inicia sesión nuevamente.', {
      code: 'SESSION_CHANGED',
    });
  }

  // Lista blanca estricta: jamás enviamos password, document, id, status ni birthDate.
  const patchPayload = {
    name: validation.data.fullName,
    fullName: validation.data.fullName,
    email: validation.data.email,
    phone: validation.data.phone,
  };

  if (
    Object.prototype.hasOwnProperty.call(payload, 'city') ||
    Object.prototype.hasOwnProperty.call(payload, 'ciudad') ||
    currentUser.city !== undefined
  ) {
    patchPayload.city = validation.data.city;
  }
  if (currentUser.ciudad !== undefined) {
    patchPayload.ciudad = validation.data.city;
  }

  if (
    Object.prototype.hasOwnProperty.call(payload, 'address') ||
    Object.prototype.hasOwnProperty.call(payload, 'direccion') ||
    currentUser.address !== undefined
  ) {
    patchPayload.address = validation.data.address;
  }
  if (currentUser.direccion !== undefined) {
    patchPayload.direccion = validation.data.address;
  }

  return updateUser(normalizedUserId, patchPayload);
}
