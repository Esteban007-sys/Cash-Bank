import { getRecoveryQuestion, verifySecurityAnswer, resetPassword } from '../../api/recovery.api.js';
import { validatePassword } from '../../utils/validators.js';
import { clearSession } from '../../auth/session.js';

const forms = ['document', 'answer', 'reset'].map((name) => document.querySelector(`#${name}-form`));
const alert = document.querySelector('#recovery-alert');
const progress = document.querySelector('#recovery-progress');
const restart = document.querySelector('#restart-recovery');
let documentNumber = '';
let question = '';
let token = '';
let busy = false;
const descriptions = ['Ingresa tu cédula para consultar tu pregunta de seguridad.', 'Responde tu pregunta para verificar tu identidad.', 'Identidad verificada. Tienes 5 minutos para cambiar tu contraseña.'];

function step(index) {
  forms.forEach((form, position) => { form.hidden = position !== index; });
  progress.textContent = `Paso ${index + 1} de 3 · ${descriptions[index]}`;
  restart.hidden = index === 0;
  forms[index].querySelector('input').focus();
}
function reset() {
  token = documentNumber = question = '';
  forms.forEach((form) => form.reset());
  document.querySelector('#security-question').textContent = '';
  step(0);
}
restart.addEventListener('click', () => { if (!busy) { alert.hidden = true; reset(); } });
forms.forEach((form, index) => form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (busy) return;
  alert.hidden = true;
  const values = Object.fromEntries(new FormData(form));
  const fields = form.querySelector('fieldset');
  busy = true;
  fields.disabled = true;
  restart.disabled = true;
  form.setAttribute('aria-busy', 'true');
  let nextStep;
  let saved = false;
  try {
    if (index === 0) {
      if (!/^\d{6,20}$/.test(values.document.trim())) throw new Error('Ingresa una cédula de 6 a 20 dígitos.');
      const result = await getRecoveryQuestion(values.document.trim());
      documentNumber = values.document.trim();
      question = result.securityQuestion;
      document.querySelector('#security-question').textContent = result.question;
      nextStep = 1;
    } else if (index === 1) {
      if (values.securityAnswer.trim().length < 3) throw new Error('Ingresa tu respuesta de seguridad (mínimo 3 caracteres).');
      const result = await verifySecurityAnswer(documentNumber, question, values.securityAnswer);
      token = result.resetToken;
      form.reset();
      nextStep = 2;
    } else {
      const validation = validatePassword(values.newPassword);
      if (!validation.valid) throw new Error(validation.message);
      if (values.newPassword !== values.confirmPassword) throw new Error('Las contraseñas deben coincidir.');
      await resetPassword(token, values.newPassword, values.confirmPassword);
      token = '';
      form.reset();
      clearSession();
      saved = true;
    }
  } catch (error) {
    if (error.status === 401) reset();
    alert.textContent = error instanceof TypeError ? 'No se pudo conectar. Comprueba que la API esté iniciada con npm run server.' : error.message;
    alert.hidden = false;
  } finally {
    busy = saved;
    fields.disabled = saved;
    restart.disabled = saved;
    form.setAttribute('aria-busy', 'false');
    values.securityAnswer = values.newPassword = values.confirmPassword = '';
  }
  if (nextStep !== undefined) step(nextStep);
  if (saved) {
    if (window.Swal?.fire) await window.Swal.fire({ icon: 'success', title: 'Contraseña actualizada', text: 'Ya puedes iniciar sesión con tu nueva contraseña.', confirmButtonText: 'Iniciar sesión', confirmButtonColor: '#0040a8', allowOutsideClick: false, allowEscapeKey: false });
    else window.alert('Tu contraseña se cambió correctamente. Inicia sesión con tu nueva clave.');
    window.location.replace('../login/login.html');
  }
}));
