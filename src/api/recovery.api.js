import { API_URL } from '../config/config.js';

async function post(path, body) {
  let response;
  try {
    response = await fetch(`${API_URL}/auth/${path}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
  } catch {
    throw new Error('No se pudo conectar con el banco. Inicia el proyecto con npm start y vuelve a intentarlo.');
  }
  if (response.status === 404) throw Object.assign(new Error('El servidor abierto no incluye la recuperación de contraseña. Inicia este proyecto con npm start.'), { status: 404 });
  let data;
  try { data = await response.json(); }
  catch { throw new Error('El banco no devolvió una respuesta válida. Comprueba que este proyecto esté iniciado con npm start.'); }
  if (!response.ok) throw Object.assign(new Error(data.message || 'No se pudo completar la solicitud.'), { status: response.status, fields: data.fields });
  return data;
}
export const getRecoveryQuestion = (document) => post('recovery/question', { document });
export const verifySecurityAnswer = (document, securityQuestion, securityAnswer) => post('recovery/verify', { document, securityQuestion, securityAnswer });
export const resetPassword = (resetToken, newPassword, confirmPassword) => post('recovery/reset', { resetToken, newPassword, confirmPassword });
export const changePassword = (userId, values) => post('password/change', { userId, ...values });
