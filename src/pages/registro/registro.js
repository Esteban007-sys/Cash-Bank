import { redirectIfAuthenticated } from '../../auth/guards.js';
import { registerUser, validateRegistration } from '../../services/registration.service.js';
import { SECURITY_QUESTIONS } from '../../security/security-questions.js';

const authenticated = redirectIfAuthenticated();
const form = document.querySelector('#registration-form');
const fieldset = document.querySelector('#registration-fields');
const submit = document.querySelector('#registration-submit');
const alert = document.querySelector('#registration-alert');
const fields = [...form.querySelectorAll('input[name], select[name]')];
for (const question of SECURITY_QUESTIONS) {
  form.elements.securityQuestion.add(new Option(question.label, question.id));
}
let busy = false;

function showErrors(errors = {}) {
  for (const input of fields) {
    document.getElementById(`${input.name}-error`).textContent = errors[input.name] || '';
    input.setAttribute('aria-invalid', String(Boolean(errors[input.name])));
  }
  fields.find((input) => errors[input.name])?.focus();
}

document.querySelector('#show-passwords').addEventListener('change', (event) => {
  for (const name of ['password', 'confirmPassword']) form.elements[name].type = event.target.checked ? 'text' : 'password';
});
form.addEventListener('input', (event) => {
  const input = event.target;
  if (input.name) {
    document.getElementById(`${input.name}-error`).textContent = '';
    input.removeAttribute('aria-invalid');
  }
  alert.hidden = true;
});
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (busy || authenticated) return;
  const values = Object.fromEntries(new FormData(form));
  const { errors } = validateRegistration(values);
  showErrors(errors);
  if (Object.keys(errors).length) return;
  busy = true;
  fieldset.disabled = true;
  form.setAttribute('aria-busy', 'true');
  submit.textContent = 'Creando tu usuario…';
  alert.hidden = true;
  let saved = false;
  let errorFields;
  try {
    const user = await registerUser(values);
    if (user?.id == null) throw new Error('El servidor no confirmó el registro.');
    saved = true;
    form.reset();
  } catch (error) {
    errorFields = error.fields;
    alert.textContent = error.fields ? error.message : 'No pudimos completar el registro. Comprueba la conexión y vuelve a intentarlo.';
    alert.hidden = false;
  } finally {
    busy = saved;
    fieldset.disabled = saved;
    form.setAttribute('aria-busy', 'false');
    submit.textContent = saved ? 'Usuario creado' : 'Crear mi usuario';
    showErrors(errorFields);
    values.password = values.confirmPassword = values.securityAnswer = '';
  }
  if (saved) {
    if (window.Swal?.fire) await window.Swal.fire({ icon: 'success', title: '¡Bienvenido a Cash Bank!', text: 'Tu usuario se creó correctamente. Ya puedes iniciar sesión.', confirmButtonText: 'Iniciar sesión', confirmButtonColor: '#0040a8', allowOutsideClick: false });
    else window.alert('Tu usuario se creó correctamente. Ya puedes iniciar sesión.');
    window.location.replace('../login/login.html');
  }
});
if (authenticated) fieldset.disabled = true;
