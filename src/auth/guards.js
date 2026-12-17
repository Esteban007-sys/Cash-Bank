// Protección de rutas, cierre de sesión con confirmación y control de inactividad (SCRUM-42 / BANK-31).

import {
  SESSION_STORAGE_KEY,
  SESSION_WARNING_BEFORE_MS,
  clearSession,
  getRemainingSessionTimeMs,
  getSession,
  isAuthenticated,
  touchSession,
  wasSessionExpiredByInactivity,
} from './session.js';

export const DEFAULT_LOGIN_URL = '../login/login.html';
export const DEFAULT_DASHBOARD_URL = '../dashboard/dashboard.html';
export const INACTIVITY_REASON_VALUE = 'inactivity';

const ACTIVITY_EVENTS = ['click', 'keydown', 'mousemove', 'scroll', 'touchstart', 'pointerdown'];
const ACTIVITY_THROTTLE_MS = 10 * 1000;

let inactivityMonitorActive = false;
let warningTimerId = null;
let expireTimerId = null;
let countdownIntervalId = null;
let isWarningModalOpen = false;
let lastActivityTouchAt = 0;
let monitoredLoginUrl = DEFAULT_LOGIN_URL;
let crossTabListenersBound = false;

function normalizeLoginUrl(options) {
  if (typeof options === 'string' && options.trim() !== '') {
    return options.trim();
  }
  if (options && typeof options === 'object' && typeof options.loginUrl === 'string' && options.loginUrl.trim() !== '') {
    return options.loginUrl.trim();
  }
  return DEFAULT_LOGIN_URL;
}

function buildLoginRedirectUrl(loginUrl, reason = '') {
  if (!reason) return loginUrl;
  const separator = loginUrl.includes('?') ? '&' : '?';
  return `${loginUrl}${separator}reason=${encodeURIComponent(reason)}`;
}

function clearMonitorTimers() {
  if (warningTimerId !== null) {
    window.clearTimeout(warningTimerId);
    warningTimerId = null;
  }
  if (expireTimerId !== null) {
    window.clearTimeout(expireTimerId);
    expireTimerId = null;
  }
  if (countdownIntervalId !== null) {
    window.clearInterval(countdownIntervalId);
    countdownIntervalId = null;
  }
}

export function redirectToLogin(loginUrl = DEFAULT_LOGIN_URL, reason = '') {
  stopInactivityMonitor();
  const targetUrl = buildLoginRedirectUrl(loginUrl, reason);
  window.location.replace(targetUrl);
}

function expireSessionForInactivity(loginUrl = monitoredLoginUrl) {
  clearMonitorTimers();
  if (isWarningModalOpen && window.Swal && typeof window.Swal.close === 'function') {
    isWarningModalOpen = false;
    window.Swal.close();
  }
  clearSession();
  redirectToLogin(loginUrl, INACTIVITY_REASON_VALUE);
}

async function openInactivityWarningModal(loginUrl) {
  if (isWarningModalOpen) return;

  const remainingMs = getRemainingSessionTimeMs();
  if (remainingMs <= 0) {
    expireSessionForInactivity(loginUrl);
    return;
  }

  if (!window.Swal || typeof window.Swal.fire !== 'function') {
    return;
  }

  isWarningModalOpen = true;

  const formatWarningText = (ms) => {
    const seconds = Math.max(1, Math.ceil(ms / 1000));
    return `Por tu seguridad, tu sesión se cerrará por inactividad en ${seconds} ${
      seconds === 1 ? 'segundo' : 'segundos'
    }. ¿Deseas mantener la sesión activa?`;
  };

  try {
    const result = await window.Swal.fire({
      icon: 'warning',
      title: 'Tu sesión está por expirar',
      text: formatWarningText(remainingMs),
      showCancelButton: true,
      confirmButtonText: 'Mantener sesión activa',
      cancelButtonText: 'Cerrar sesión',
      confirmButtonColor: '#0040A8',
      cancelButtonColor: '#64748B',
      reverseButtons: true,
      allowOutsideClick: false,
      allowEscapeKey: false,
      didOpen: () => {
        const container = window.Swal.getHtmlContainer();
        if (countdownIntervalId !== null) {
          window.clearInterval(countdownIntervalId);
        }
        countdownIntervalId = window.setInterval(() => {
          const leftMs = getRemainingSessionTimeMs();
          if (leftMs <= 0) {
            expireSessionForInactivity(loginUrl);
            return;
          }
          if (container) {
            container.textContent = formatWarningText(leftMs);
          }
        }, 1000);
      },
      willClose: () => {
        if (countdownIntervalId !== null) {
          window.clearInterval(countdownIntervalId);
          countdownIntervalId = null;
        }
      },
    });

    isWarningModalOpen = false;

    if (result.isConfirmed) {
      const updated = touchSession();
      if (!updated) {
        expireSessionForInactivity(loginUrl);
        return;
      }
      lastActivityTouchAt = Date.now();
      scheduleInactivityTimers(loginUrl);
      return;
    }

    if (result.dismiss === window.Swal.DismissReason.cancel) {
      clearSession();
      redirectToLogin(loginUrl);
    }
  } catch {
    isWarningModalOpen = false;
  }
}

function scheduleInactivityTimers(loginUrl = monitoredLoginUrl) {
  clearMonitorTimers();

  const session = getSession();
  if (!session) {
    expireSessionForInactivity(loginUrl);
    return;
  }

  const remainingMs = getRemainingSessionTimeMs(session);
  if (remainingMs <= 0) {
    expireSessionForInactivity(loginUrl);
    return;
  }

  expireTimerId = window.setTimeout(() => {
    expireSessionForInactivity(loginUrl);
  }, remainingMs);

  const timeUntilWarningMs = remainingMs - SESSION_WARNING_BEFORE_MS;
  if (timeUntilWarningMs <= 0) {
    openInactivityWarningModal(loginUrl);
  } else {
    warningTimerId = window.setTimeout(() => {
      openInactivityWarningModal(loginUrl);
    }, timeUntilWarningMs);
  }
}

function handleUserActivity() {
  if (!inactivityMonitorActive || isWarningModalOpen) return;

  const now = Date.now();
  if (now - lastActivityTouchAt < ACTIVITY_THROTTLE_MS) return;

  if (wasSessionExpiredByInactivity(now)) {
    expireSessionForInactivity(monitoredLoginUrl);
    return;
  }

  const updated = touchSession();
  if (!updated) {
    redirectToLogin(monitoredLoginUrl);
    return;
  }

  lastActivityTouchAt = now;
  scheduleInactivityTimers(monitoredLoginUrl);
}

function handleVisibilityChange() {
  if (!inactivityMonitorActive || document.visibilityState !== 'visible') return;

  if (wasSessionExpiredByInactivity()) {
    expireSessionForInactivity(monitoredLoginUrl);
    return;
  }

  if (!isAuthenticated()) {
    redirectToLogin(monitoredLoginUrl);
    return;
  }

  scheduleInactivityTimers(monitoredLoginUrl);
}

function handleStorageSync(event) {
  if (event.key !== SESSION_STORAGE_KEY && event.key !== null) return;

  if (!isAuthenticated()) {
    redirectToLogin(monitoredLoginUrl);
    return;
  }

  // Otra pestaña renovó la actividad: cerramos el aviso si estaba abierto y reprogramamos.
  if (isWarningModalOpen && getRemainingSessionTimeMs() > SESSION_WARNING_BEFORE_MS) {
    if (window.Swal && typeof window.Swal.close === 'function') {
      isWarningModalOpen = false;
      window.Swal.close();
    }
  }
  scheduleInactivityTimers(monitoredLoginUrl);
}

function handlePageShow(event) {
  if (!event.persisted) return;

  const expired = wasSessionExpiredByInactivity();
  if (!isAuthenticated()) {
    clearSession();
    redirectToLogin(monitoredLoginUrl, expired ? INACTIVITY_REASON_VALUE : '');
    return;
  }
  scheduleInactivityTimers(monitoredLoginUrl);
}

export function startInactivityMonitor(options = {}) {
  monitoredLoginUrl = normalizeLoginUrl(options);

  if (!inactivityMonitorActive) {
    inactivityMonitorActive = true;
    lastActivityTouchAt = Date.now();
    ACTIVITY_EVENTS.forEach((eventName) => {
      window.addEventListener(eventName, handleUserActivity, { passive: true });
    });
    document.addEventListener('visibilitychange', handleVisibilityChange);
  }

  if (!crossTabListenersBound) {
    crossTabListenersBound = true;
    window.addEventListener('storage', handleStorageSync);
    window.addEventListener('pageshow', handlePageShow);
  }

  scheduleInactivityTimers(monitoredLoginUrl);
}

export function stopInactivityMonitor() {
  clearMonitorTimers();
  if (inactivityMonitorActive) {
    inactivityMonitorActive = false;
    ACTIVITY_EVENTS.forEach((eventName) => {
      window.removeEventListener(eventName, handleUserActivity);
    });
    document.removeEventListener('visibilitychange', handleVisibilityChange);
  }
}

export async function logoutWithConfirmation(options = {}) {
  const loginUrl = normalizeLoginUrl(options);

  let confirmed = false;
  if (window.Swal && typeof window.Swal.fire === 'function') {
    const result = await window.Swal.fire({
      icon: 'question',
      title: '¿Deseas cerrar sesión?',
      text: 'Para volver a ingresar necesitarás tu documento y tu clave segura.',
      showCancelButton: true,
      confirmButtonText: 'Sí, cerrar sesión',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#0040A8',
      cancelButtonColor: '#64748B',
      reverseButtons: true,
    });
    confirmed = Boolean(result.isConfirmed);
  } else {
    confirmed = window.confirm('¿Deseas cerrar sesión? Tendrás que volver a iniciar sesión para acceder.');
  }

  if (!confirmed) return false;

  clearSession();
  redirectToLogin(loginUrl);
  return true;
}

export function bindLogoutButtons(options = {}) {
  const loginUrl = normalizeLoginUrl(options);

  const attach = () => {
    const buttons = document.querySelectorAll('[data-logout]');
    buttons.forEach((button) => {
      if (button.dataset.logoutBound === 'true') return;
      button.dataset.logoutBound = 'true';
      button.addEventListener('click', (event) => {
        event.preventDefault();
        logoutWithConfirmation({ loginUrl });
      });
    });
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', attach, { once: true });
  } else {
    attach();
  }
}

export function requireAuth(options = {}) {
  const loginUrl = normalizeLoginUrl(options);
  const expiredByInactivity = wasSessionExpiredByInactivity();

  if (!isAuthenticated()) {
    clearSession();
    redirectToLogin(loginUrl, expiredByInactivity ? INACTIVITY_REASON_VALUE : '');
    return false;
  }

  touchSession();
  startInactivityMonitor({ loginUrl });
  bindLogoutButtons({ loginUrl });
  return true;
}

export function redirectIfAuthenticated(dashboardUrl = DEFAULT_DASHBOARD_URL) {
  if (isAuthenticated()) {
    window.location.replace(dashboardUrl);
    return true;
  }
  return false;
}
