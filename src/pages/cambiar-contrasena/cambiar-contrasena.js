import { requireAuth } from '../../auth/guards.js';
import { changeCurrentUserPassword, validatePasswordChange } from '../../services/password.service.js';

const form = document.querySelector('#password-form');
const fieldset = document.querySelector('#password-fields');
const submit = document.querySelector('#password-submit');
const alert = document.querySelector('#password-alert');
const fields = {
  currentPassword: document.querySelector('#current-password'),
  newPassword: document.querySelector('#new-password'),
  confirmPassword: document.querySelector('#confirm-password'),
};
let busy = false;

function showErrors(errors = {}) {
  for (const [name, input] of Object.entries(fields)) {
    document.querySelector(`#${input.id}-error`).textContent = errors[name] || '';
    input.classList.toggle('is-invalid', Boolean(errors[name]));
    input.setAttribute('aria-invalid', String(Boolean(errors[name])));
  }
}

async function confirmChange() {
  if (!window.Swal?.fire) return window.confirm('¿Confirmas que deseas cambiar tu contraseña?');
  const result = await window.Swal.fire({
    icon: 'question', title: '¿Cambiar tu contraseña?',
    text: 'Usarás la nueva contraseña la próxima vez que inicies sesión.',
    showCancelButton: true, confirmButtonText: 'Sí, cambiar contraseña',
    cancelButtonText: 'Cancelar', confirmButtonColor: '#0038a8',
    focusCancel: true, reverseButtons: true,
  });
  return result.isConfirmed;
}

document.querySelector('#show-passwords').addEventListener('change', (event) => {
  Object.values(fields).forEach((input) => { input.type = event.target.checked ? 'text' : 'password'; });
});

form.addEventListener('input', () => {
  showErrors();
  alert.hidden = true;
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (busy || !requireAuth()) return;
  alert.hidden = true;
  const values = Object.fromEntries(Object.entries(fields).map(([name, input]) => [name, input.value]));
  const errors = validatePasswordChange(values);
  showErrors(errors);
  if (Object.keys(errors).length) {
    fields[Object.keys(errors)[0]].focus();
    return;
  }
  busy = true;
  fieldset.disabled = true;
  form.setAttribute('aria-busy', 'true');
  let saved = false;
  let errorField;
  try {
    if (!await confirmChange() || !requireAuth()) return;
    submit.textContent = 'Guardando…';
    await changeCurrentUserPassword(values);
    saved = true;
    form.reset();
    Object.values(fields).forEach((input) => { input.type = 'password'; });
  } catch (error) {
    showErrors(error.fields);
    errorField = error.fields && fields[Object.keys(error.fields)[0]];
    alert.textContent = error.fields ? error.message : 'No pudimos cambiar tu contraseña. Comprueba tu conexión y tu sesión e inténtalo de nuevo.';
    alert.hidden = false;
  } finally {
    busy = saved;
    fieldset.disabled = saved;
    form.setAttribute('aria-busy', 'false');
    submit.textContent = saved ? 'Contraseña actualizada' : 'Guardar contraseña';
    errorField?.focus();
    Object.keys(values).forEach((key) => { values[key] = ''; });
  }
  if (saved) {
    if (window.Swal?.fire) {
      await window.Swal.fire({
        icon: 'success', title: 'Contraseña actualizada',
        text: 'Tu contraseña se cambió correctamente.',
        confirmButtonText: 'Volver al inicio', confirmButtonColor: '#0038a8',
        allowOutsideClick: false, allowEscapeKey: false,
      });
    } else {
      window.alert('Tu contraseña se cambió correctamente. Volverás al inicio.');
    }
    window.location.replace('../dashboard/dashboard.html');
  }
});

if (requireAuth()) fieldset.disabled = false;
