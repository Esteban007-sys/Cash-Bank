// Contrato de sesión de Cash Bank (SCRUM-42 / BANK-31 y SCRUM-59).
// Almacena únicamente el identificador del usuario y marcas de actividad en localStorage (nunca contraseñas).

export const DEV_BYPASS_AUTH = false;
export const SESSION_STORAGE_KEY = 'cashbank-session';
export const SESSION_INACTIVITY_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutos de inactividad
export const SESSION_WARNING_BEFORE_MS = 60 * 1000; // Aviso 60 segundos antes del cierre

const LEGACY_SESSION_USER_ID_KEY = 'cashbank-session-user-id';

function extractUserId(userOrId) {
  if (userOrId && typeof userOrId === 'object') {
    return userOrId.userId ?? userOrId.id ?? null;
  }
  return userOrId;
}

function readRawSession() {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;

    const normalizedId =
      parsed.userId !== undefined && parsed.userId !== null
        ? String(parsed.userId).trim()
        : '';

    if (!normalizedId) return null;

    const startedAt = Number(parsed.startedAt);
    const lastActivityAt = Number(parsed.lastActivityAt);

    if (!Number.isFinite(lastActivityAt)) return null;

    return {
      userId: normalizedId,
      startedAt: Number.isFinite(startedAt) ? startedAt : lastActivityAt,
      lastActivityAt,
    };
  } catch {
    return null;
  }
}

export function isSessionExpired(session, now = Date.now()) {
  if (!session || typeof session !== 'object' || !session.userId) {
    return true;
  }
  if (!Number.isFinite(session.lastActivityAt)) {
    return true;
  }
  return now - session.lastActivityAt >= SESSION_INACTIVITY_TIMEOUT_MS;
}

export function wasSessionExpiredByInactivity(now = Date.now()) {
  const rawSession = readRawSession();
  return Boolean(rawSession && isSessionExpired(rawSession, now));
}

export function getRemainingSessionTimeMs(session = null, now = Date.now()) {
  const activeSession = session ?? readRawSession();
  if (!activeSession || !Number.isFinite(activeSession.lastActivityAt)) {
    return 0;
  }
  return Math.max(0, SESSION_INACTIVITY_TIMEOUT_MS - (now - activeSession.lastActivityAt));
}

export function saveSession(userOrId) {
  const rawId = extractUserId(userOrId);
  if (rawId === undefined || rawId === null || String(rawId).trim() === '') {
    throw new Error('El identificador del usuario es obligatorio para iniciar sesión.');
  }

  const now = Date.now();
  // Solo persistimos datos no sensibles; nunca se guarda contraseña ni otros campos privados.
  const session = {
    userId: String(rawId).trim(),
    startedAt: now,
    lastActivityAt: now,
  };

  localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  try {
    sessionStorage.removeItem(LEGACY_SESSION_USER_ID_KEY);
  } catch {
    // Ignoramos si sessionStorage no está disponible.
  }

  return session;
}

export function getSession() {
  const session = readRawSession();
  if (!session) {
    if (localStorage.getItem(SESSION_STORAGE_KEY) !== null) {
      clearSession();
    }
    return null;
  }

  if (isSessionExpired(session)) {
    clearSession();
    return null;
  }

  return session;
}

export function getCurrentUserId() {
  const session = getSession();
  return session ? session.userId : null;
}

export function touchSession() {
  const session = getSession();
  if (!session) return null;

  const updatedSession = {
    userId: session.userId,
    startedAt: session.startedAt,
    lastActivityAt: Date.now(),
  };

  localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(updatedSession));
  return updatedSession;
}

export function clearSession() {
  localStorage.removeItem(SESSION_STORAGE_KEY);
  try {
    sessionStorage.removeItem(LEGACY_SESSION_USER_ID_KEY);
  } catch {
    // Ignoramos si sessionStorage no está disponible.
  }
}

export function isAuthenticated() {
  return getCurrentUserId() !== null;
}
