import { API_URL } from '../config/config.js';

async function post(path, body) {
  const response = await fetch(`${API_URL}/auth/${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.message || 'No se pudo completar la solicitud.'), { status: response.status, fields: data.fields });
  return data;
}
export const getRecoveryQuestion = (document) => post('recovery/question', { document });
export const verifySecurityAnswer = (document, securityQuestion, securityAnswer) => post('recovery/verify', { document, securityQuestion, securityAnswer });
export const resetPassword = (resetToken, newPassword, confirmPassword) => post('recovery/reset', { resetToken, newPassword, confirmPassword });
export const changePassword = (userId, values) => post('password/change', { userId, ...values });
