import { API_URL } from '../config/config.js';
import { hashPassword, isPasswordHash } from '../security/password-hash.js';

const USERS_ENDPOINT = `${API_URL}/users`;

function prepareUserPayload(userData) {
  if (!userData || typeof userData !== 'object') return userData;
  if (typeof userData.password === 'string' && userData.password.length > 0 && !isPasswordHash(userData.password)) {
    return {
      ...userData,
      password: hashPassword(userData.password),
    };
  }
  return userData;
}

async function handleResponse(response) {
  if (!response.ok) {
    const details = typeof response.json === 'function' ? await response.json().catch(() => ({})) : {};
    const error = new Error(`Error HTTP ${response.status}: ${details.message || 'no se pudo completar la solicitud de usuario'}`);
    error.status = response.status;
    if (details.fields) error.fields = details.fields;
    throw error;
  }

  if (response.status === 204) return null;
  return response.json();
}

export async function getUsers() {
  const response = await fetch(USERS_ENDPOINT);
  const users = await handleResponse(response);
  return Array.isArray(users) ? users : [];
}

export async function getUserById(userId) {
  const response = await fetch(
    `${USERS_ENDPOINT}/${encodeURIComponent(userId)}`
  );
  return handleResponse(response);
}

export async function getUserByEmail(email) {
  const response = await fetch(
    `${USERS_ENDPOINT}?email=${encodeURIComponent(email)}`
  );
  const users = await handleResponse(response);
  return users[0] ?? null;
}

export async function getUserByDocument(document) {
  const response = await fetch(
    `${USERS_ENDPOINT}?document=${encodeURIComponent(document)}`
  );
  const users = await handleResponse(response);
  return users[0] ?? null;
}

export async function createUser(userData) {
  const payload = prepareUserPayload(userData);
  const response = await fetch(USERS_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  return handleResponse(response);
}

export async function updateUser(id, userData) {
  const payload = prepareUserPayload(userData);
  const response = await fetch(
    `${USERS_ENDPOINT}/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    }
  );

  return handleResponse(response);
}

export async function updatePassword(userId, nuevaContrasena) {
  if (userId == null || String(userId).trim() === '') {
    throw new Error('El identificador del usuario es obligatorio');
  }
  if (typeof nuevaContrasena !== 'string' || nuevaContrasena.trim() === '') {
    throw new Error('La nueva contraseña no puede estar vacía');
  }

  // Esta función recibe la clave escrita por el usuario, incluso si parece un hash.
  const hashedPassword = hashPassword(nuevaContrasena);

  const respuesta = await fetch(`${USERS_ENDPOINT}/${encodeURIComponent(userId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: hashedPassword }),
  });
  return handleResponse(respuesta);
}
