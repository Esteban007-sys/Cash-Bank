const SESSION_USER_ID_KEY = 'cashbank-session-user-id';

export function saveSession(userId) {
  if (userId === undefined || userId === null || String(userId).trim() === '') {
    throw new Error('El identificador del usuario es obligatorio para iniciar sesión.');
  }

  sessionStorage.setItem(SESSION_USER_ID_KEY, String(userId));
}

export function getCurrentUserId() {
  return sessionStorage.getItem(SESSION_USER_ID_KEY);
}
