import { getUserByDocument } from '../../api/users.api.js';
import { INACTIVITY_REASON_VALUE, redirectIfAuthenticated } from '../../auth/guards.js';
import { saveSession } from '../../auth/session.js';
import { comparePasswordHash } from '../../security/password-hash.js';

// Destinos cerrados: nunca redirigir a una URL arbitraria recibida por query string.
const changingPassword = new URLSearchParams(window.location.search).get('action') === 'change-password';
const destination = changingPassword ? '../cambiar-contrasena/cambiar-contrasena.html' : '../dashboard/dashboard.html';
const alreadyAuthenticated = redirectIfAuthenticated(destination);

const loginForm = document.querySelector('#login-form');
const documentInput = document.querySelector('#login-document');
const passwordInput = document.querySelector('#login-password');
const passwordToggle = document.querySelector('#toggle-password');
const submitButton = document.querySelector('#login-submit');
if (changingPassword) {
  document.querySelector('#login-heading').textContent = 'Verifica tu identidad';
  document.querySelector('.login-intro').textContent = 'Ingresa tu documento y tu contraseña actual para cambiar tu clave segura.';
  submitButton.textContent = 'Continuar al cambio de contraseña';
}

async function showLoginAlert(icon, title, text) {
  if (window.Swal && typeof window.Swal.fire === 'function') {
    await window.Swal.fire({
      icon,
      title,
      text,
      confirmButtonText: 'Entendido',
      confirmButtonColor: '#0647ad',
    });
    return;
  }

  console.error('SweetAlert2 no está disponible para mostrar el mensaje de login.');
  window.alert(`${title}\n${text}`);
}

passwordToggle.addEventListener('click', () => {
  const isPasswordVisible = passwordInput.type === 'text';
  passwordInput.type = isPasswordVisible ? 'password' : 'text';

  const label = isPasswordVisible ? 'Mostrar clave segura' : 'Ocultar clave segura';
  passwordToggle.setAttribute('aria-label', label);
  passwordToggle.setAttribute('title', label);
});

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  const documentNumber = documentInput.value.trim();
  const password = passwordInput.value;

  if (!documentNumber || !password) {
    await showLoginAlert(
      'warning',
      'Datos incompletos',
      'Ingresa tu documento y tu clave segura para continuar.'
    );
    if (!documentNumber) documentInput.focus();
    else passwordInput.focus();
    return;
  }

  submitButton.disabled = true;

  try {
    const user = await getUserByDocument(documentNumber);
    const isPasswordValid = user ? comparePasswordHash(password, user.password) : false;
    if (!user || !isPasswordValid) {
      await showLoginAlert(
        'error',
        'No pudimos iniciar sesión',
        'El documento o la clave segura no son correctos.'
      );
      return;
    }

    if (user.id === undefined || user.id === null || String(user.id).trim() === '') {
      throw new Error('El usuario autenticado no tiene un identificador válido.');
    }

    saveSession(user.id);
    window.location.replace(destination);
  } catch (error) {
    console.error('Error al validar las credenciales:', error);
    await showLoginAlert(
      'error',
      'No fue posible iniciar sesión',
      'Ocurrió un problema al validar tus datos. Inténtalo de nuevo.'
    );
  } finally {
    submitButton.disabled = false;
  }
});

if (!alreadyAuthenticated) {
  const params = new URLSearchParams(window.location.search);
  if (params.get('reason') === INACTIVITY_REASON_VALUE) {
    window.history.replaceState({}, '', window.location.pathname);
    showLoginAlert(
      'info',
      'Sesión cerrada por inactividad',
      'Por tu seguridad, tu sesión se cerró automáticamente tras un periodo de inactividad. Ingresa nuevamente tus datos.'
    );
  }
}
