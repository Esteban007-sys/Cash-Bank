import { getUserById } from '../api/users.api.js';
import { changePassword } from '../api/recovery.api.js';
import { getCurrentUserId } from '../auth/session.js';
import { comparePasswordHash } from '../security/password-hash.js';

export function validatePasswordChange({ currentPassword, newPassword, confirmPassword }) {
  const errors = {};
  if (typeof currentPassword !== 'string' || !currentPassword.trim()) {
    errors.currentPassword = 'Ingresa tu contraseña actual.';
  }
  if (typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 128 ||
      !/[A-Z]/.test(newPassword) || !/[a-z]/.test(newPassword) || !/\d/.test(newPassword) ||
      !/[^\p{L}\p{N}\s]/u.test(newPassword) || /\s/.test(newPassword)) {
    errors.newPassword = 'Usa entre 8 y 128 caracteres con mayúscula, minúscula, número y símbolo, sin espacios.';
  } else if (newPassword === currentPassword) {
    errors.newPassword = 'La nueva contraseña debe ser diferente de la actual.';
  }
  if (!confirmPassword || confirmPassword !== newPassword) {
    errors.confirmPassword = 'Las contraseñas nuevas deben coincidir.';
  }
  return errors;
}

// El usuario destino siempre se obtiene de la sesión, nunca del formulario o de la URL.
export async function changeCurrentUserPassword(values) {
  const errors = validatePasswordChange(values);
  if (Object.keys(errors).length) {
    throw Object.assign(new Error('Revisa los datos de la contraseña.'), { fields: errors });
  }
  const userId = getCurrentUserId();
  if (!userId) throw new Error('Tu sesión terminó. Inicia sesión nuevamente.');
  const user = await getUserById(userId);
  if (!user || String(user.id) !== String(userId)) throw new Error('No se encontró tu usuario.');
  if (!comparePasswordHash(values.currentPassword, user.password)) {
    throw Object.assign(new Error('La contraseña actual no es correcta.'), {
      fields: { currentPassword: 'La contraseña actual no es correcta.' },
    });
  }
  if (getCurrentUserId() !== userId) throw new Error('Tu sesión cambió. Inicia sesión nuevamente.');
  // El servidor vuelve a verificar la clave actual y calcula el hash al guardar.
  await changePassword(userId, values);
}
