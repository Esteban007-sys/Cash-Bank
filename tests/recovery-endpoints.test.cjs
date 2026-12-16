const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createApp } = require('../server.cjs');

async function setup(t) {
  const db = JSON.parse(readFileSync('db.json', 'utf8'));
  let time = Date.now();
  const app = await createApp({ database: db, now: () => time });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.on('listening', resolve));
  t.after(() => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }));
  const base = `http://127.0.0.1:${server.address().port}`;
  async function request(path, body, method = 'POST', headers = {}) {
    const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, data: await response.json() };
  }
  const verify = (extra = {}) => request('/auth/recovery/verify', { document: '1000000001', securityQuestion: 'first-pet', securityAnswer: 'Luna', ...extra });
  const reset = (resetToken, extra = {}) => request('/auth/recovery/reset', { resetToken, newPassword: 'Recuperada2026!', confirmPassword: 'Recuperada2026!', ...extra });
  return { db, base, request, verify, reset, advance: (ms) => { time += ms; } };
}

test('el mismo servidor sirve landing, recuperación y recursos necesarios sin exponer db.json', async (t) => {
  const { base } = await setup(t);
  const home = await fetch(base);
  assert.ok(home.url.endsWith('/landingpage.html'));
  assert.equal(home.status, 200);
  for (const path of ['/src/pages/recuperar-contrasena/recuperar-contrasena.html', '/src/pages/recuperar-contrasena/recuperar-contrasena.js', '/src/api/recovery.api.js', '/styles/output.css', '/node_modules/sweetalert2/dist/sweetalert2.all.min.js']) {
    assert.equal((await fetch(base + path)).status, 200, path);
  }
  assert.equal((await fetch(base + '/db.json')).status, 404);
});

test('recuperación completa de Andrés y Laura mantiene las cuentas independientes', async (t) => {
  const { db, request, reset } = await setup(t);
  const { comparePasswordHash } = await import('../src/security/password-hash.js');
  const users = [
    { document: '1000000001', answer: 'Luna', password: 'AndresNueva2026!' },
    { document: '1000000002', answer: 'Toby', password: 'LauraNueva2026!' },
  ];
  for (const user of users) {
    const question = await request('/auth/recovery/question', { document: user.document });
    assert.equal(question.status, 200);
    const credentials = { document: user.document, securityQuestion: question.data.securityQuestion, securityAnswer: 'Respuesta incorrecta' };
    assert.equal((await request('/auth/recovery/verify', credentials)).status, 400);
    const permission = await request('/auth/recovery/verify', { ...credentials, securityAnswer: user.answer });
    assert.equal(permission.status, 200);
    assert.equal((await reset(permission.data.resetToken, { newPassword: user.password, confirmPassword: user.password })).status, 200);
    const saved = db.users.find((item) => item.document === user.document);
    assert.ok(comparePasswordHash(user.password, saved.password));
    assert.equal(comparePasswordHash('Demo1234!', saved.password), false);
  }
  for (const user of users) {
    const saved = db.users.find((item) => item.document === user.document);
    assert.ok(comparePasswordHash(user.password, saved.password));
  }
});

test('consulta la pregunta por cédula sin publicar respuestas ni hashes en el CRUD', async (t) => {
  const { request } = await setup(t);
  const question = await request('/auth/recovery/question', { document: '1000000001' });
  assert.equal(question.status, 200);
  assert.deepEqual(question.data, { securityQuestion: 'first-pet', question: '¿Cómo se llamaba tu primera mascota?' });
  for (const path of ['/users', '/users/1']) {
    const result = await request(path, undefined, 'GET');
    assert.equal(result.status, 200);
    assert.ok(!JSON.stringify(result.data).includes('securityAnswer'));
  }
  const database = await request('/db', undefined, 'GET');
  assert.equal(database.status, 403);
  assert.ok(!JSON.stringify(database.data).includes('securityAnswer'));
});

test('verificación exige cédula, pregunta asociada y respuesta correcta', async (t) => {
  const { verify } = await setup(t);
  for (const extra of [{ document: '9999999999' }, { securityQuestion: 'first-school' }, { securityAnswer: 'incorrecta' }, { document: 'abc' }]) {
    const result = await verify(extra);
    assert.equal(result.status, 400);
    assert.equal(result.data.resetToken, undefined);
  }
  const success = await verify({ securityAnswer: '  LUNA  ' });
  assert.equal(success.status, 200);
  assert.match(success.data.resetToken, /^[a-f0-9]{64}$/);
  assert.equal(success.data.expiresIn, 300);
});

test('permiso permite cambiar solo la clave asociada, conserva el perfil y no puede reutilizarse', async (t) => {
  const { db, verify, reset } = await setup(t);
  const { comparePasswordHash } = await import('../src/security/password-hash.js');
  const original = structuredClone(db.users);
  const { data } = await verify();
  const result = await reset(data.resetToken, { userId: '2', document: '1000000002' });
  assert.equal(result.status, 200);
  assert.ok(comparePasswordHash('Recuperada2026!', db.users[0].password));
  assert.equal(comparePasswordHash('Demo1234!', db.users[0].password), false);
  assert.deepEqual({ ...db.users[0], password: original[0].password }, original[0]);
  assert.equal(db.users[1].password, original[1].password);
  assert.equal((await reset(data.resetToken)).status, 401);
});

test('permisos ausentes, inventados, vencidos o reemplazados no cambian la clave', async (t) => {
  const { db, verify, reset, advance } = await setup(t);
  const original = db.users[0].password;
  assert.equal((await reset('')).status, 401);
  assert.equal((await reset('a'.repeat(64))).status, 401);
  const first = await verify();
  const second = await verify();
  assert.equal((await reset(first.data.resetToken)).status, 401);
  advance(5 * 60 * 1000 + 1);
  assert.equal((await reset(second.data.resetToken)).status, 401);
  assert.equal(db.users[0].password, original);
});

test('rechaza clave débil, repetición diferente o clave anterior, sin consumir el permiso', async (t) => {
  const { verify, reset } = await setup(t);
  const { data } = await verify();
  for (const extra of [{ newPassword: 'debil' }, { confirmPassword: 'NoCoincide1!' }, { newPassword: 'Demo1234!', confirmPassword: 'Demo1234!' }]) {
    assert.equal((await reset(data.resetToken, extra)).status, 400);
  }
  assert.equal((await reset(data.resetToken)).status, 200);
});

test('limita a cinco respuestas fallidas por cédula y permite reintentar tras 15 minutos', async (t) => {
  const { verify, advance } = await setup(t);
  for (let i = 0; i < 5; i++) assert.equal((await verify({ securityAnswer: 'Incorrecta' })).status, 400);
  assert.equal((await verify()).status, 429);
  advance(15 * 60 * 1000 + 1);
  assert.equal((await verify()).status, 200);
});

test('no permite omitir verificación con PATCH, PUT o sobrescritura del método HTTP', async (t) => {
  const { db, request } = await setup(t);
  const original = structuredClone(db.users[0]);
  assert.equal((await request('/users/1', { password: 'hack' }, 'PATCH')).status, 403);
  assert.equal((await request('/users/1', { securityAnswerHash: 'hack' }, 'PATCH')).status, 403);
  assert.equal((await request('/users/1', { name: 'hack' }, 'PUT')).status, 403);
  assert.equal((await request('/users/1', { password: 'hack' }, 'POST', { 'X-HTTP-Method-Override': 'PATCH' })).status, 403);
  assert.deepEqual(db.users[0], original);
});

test('registro exige seguridad y mayoría de edad; almacena la respuesta normalizada como hash', async (t) => {
  const { db, request, verify } = await setup(t);
  const { hashPassword, comparePasswordHash } = await import('../src/security/password-hash.js');
  const user = { name: 'Nueva Persona', fullName: 'Nueva Persona', document: '9012345678', birthDate: '1990-01-01', email: 'nueva@example.com', phone: '3001234567', city: 'Bogotá', address: 'Calle 1 # 2', password: hashPassword('Registro2026!'), securityQuestion: 'first-school', securityAnswer: '  Colegio   Nuevo  ' };
  assert.equal((await request('/users', { ...user, securityAnswer: '' })).status, 400);
  assert.equal((await request('/users', { ...user, securityQuestion: '' })).status, 400);
  assert.equal((await request('/users', { ...user, birthDate: '2010-01-01' })).status, 400);
  const created = await request('/users', user);
  assert.equal(created.status, 201);
  assert.equal(created.data.securityAnswer, undefined);
  assert.equal(created.data.securityAnswerHash, undefined);
  const saved = db.users.find((item) => item.document === user.document);
  assert.equal(saved.securityAnswer, undefined);
  assert.ok(comparePasswordHash('colegio nuevo', saved.securityAnswerHash));
  assert.equal((await verify({ document: user.document, securityQuestion: 'first-school', securityAnswer: 'COLEGIO NUEVO' })).status, 200);
  assert.equal((await request('/users', user)).status, 409);
});

test('cambio desde perfil verifica la contraseña actual en el servidor e invalida permisos previos', async (t) => {
  const { request, verify, reset } = await setup(t);
  const { data } = await verify();
  const body = { userId: '1', currentPassword: 'Incorrecta1!', newPassword: 'OtraClave2026!', confirmPassword: 'OtraClave2026!' };
  assert.equal((await request('/auth/password/change', body)).status, 400);
  assert.equal((await request('/auth/password/change', { ...body, currentPassword: 'Demo1234!' })).status, 200);
  assert.equal((await reset(data.resetToken)).status, 401);
});
