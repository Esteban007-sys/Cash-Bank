const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

// Carga los módulos del navegador sin cambiar el tipo CommonJS del proyecto.
async function setup() {
  const storage = new Map();
  let user;
  let failPatch = false;
  let afterRead;
  const requests = [];
  const context = vm.createContext({
    console, crypto: crypto.webcrypto,
    localStorage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key),
    },
    sessionStorage: { removeItem() {} },
    fetch: async (url, options = {}) => {
      const method = options.method || 'GET';
      requests.push({ url, method, body: options.body });
      if (method === 'POST' && failPatch) return { ok: false, status: 500, json: async () => ({ message: 'Error HTTP 500' }) };
      if (method === 'POST') {
        const { newPassword } = JSON.parse(options.body);
        const hashing = modules.get(path.resolve('src/security/password-hash.js')).namespace;
        user = { ...user, password: hashing.hashPassword(newPassword) };
      }
      const result = { ...user };
      if (method === 'GET') afterRead?.();
      return { ok: true, status: 200, json: async () => result };
    },
  });
  const modules = new Map();
  async function load(filename) {
    filename = path.resolve(filename);
    if (modules.has(filename)) return modules.get(filename);
    const module = new vm.SourceTextModule(readFileSync(filename, 'utf8'), { context, identifier: filename });
    modules.set(filename, module);
    await module.link((specifier, parent) => load(path.resolve(path.dirname(parent.identifier), specifier)));
    return module;
  }
  async function use(filename) {
    const module = await load(filename);
    if (module.status !== 'evaluated') await module.evaluate();
    return module.namespace;
  }
  const hashing = await use('src/security/password-hash.js');
  const session = await use('src/auth/session.js');
  const service = await use('src/services/password.service.js');
  user = { id: 1, name: 'Usuario de prueba', email: 'prueba@example.com', password: hashing.hashPassword('Demo1234!') };
  session.saveSession(user.id);
  return {
    hashing, session, service, requests, getUser: () => user,
    failPatch: () => { failPatch = true; },
    expireOnRead: () => { afterRead = () => session.clearSession(); },
  };
}

const values = { currentPassword: 'Demo1234!', newPassword: 'NuevaClave2026!', confirmPassword: 'NuevaClave2026!' };

test('hash compatible con SHA-256 y contraseñas demo migradas', async () => {
  const { hashing } = await setup();
  for (const text of ['', 'abc', 'Contraseña 🔒']) {
    assert.equal(hashing.sha256Hex(text), crypto.createHash('sha256').update(text).digest('hex'));
  }
  const db = JSON.parse(readFileSync('db.json', 'utf8'));
  for (const user of db.users) {
    assert.ok(hashing.isPasswordHash(user.password));
    assert.ok(hashing.comparePasswordHash('Demo1234!', user.password));
  }
});

test('cambia solo la contraseña del usuario de sesión y permite el nuevo login', async () => {
  const { service, requests, getUser, hashing } = await setup();
  await service.changeCurrentUserPassword(values);
  const request = requests.find((item) => item.method === 'POST');
  assert.equal(request.url, 'http://localhost:3000/auth/password/change');
  const payload = JSON.parse(request.body);
  assert.equal(payload.userId, '1');
  assert.equal(payload.currentPassword, values.currentPassword);
  assert.equal(payload.newPassword, values.newPassword);
  assert.ok(hashing.isPasswordHash(getUser().password));
  assert.ok(hashing.comparePasswordHash(values.newPassword, getUser().password));
  assert.equal(hashing.comparePasswordHash(values.currentPassword, getUser().password), false);
  assert.equal(getUser().name, 'Usuario de prueba');
  assert.equal(getUser().email, 'prueba@example.com');
});

test('contraseña actual incorrecta no solicita el cambio', async () => {
  const { service, requests } = await setup();
  await assert.rejects(service.changeCurrentUserPassword({ ...values, currentPassword: 'Incorrecta1!' }), /actual no es correcta/);
  assert.equal(requests.filter((request) => request.method === 'POST').length, 0);
});

test('una nueva clave con formato de hash sigue tratándose como texto ingresado', async () => {
  const { service, hashing, getUser } = await setup();
  const next = hashing.hashPassword('OtraClave1!').toUpperCase().replace('CBH1', 'cbh1');
  assert.ok(hashing.isPasswordHash(next));
  await service.changeCurrentUserPassword({ ...values, newPassword: next, confirmPassword: next });
  assert.notEqual(getUser().password, next);
  assert.ok(hashing.comparePasswordHash(next, getUser().password));
});

test('rechaza claves vacías, débiles, iguales a la actual o sin coincidencia antes de llamar API', async () => {
  const { service, requests } = await setup();
  const invalid = [
    { currentPassword: '' }, { newPassword: 'corta' },
    { newPassword: 'SinNumeros!' }, { newPassword: 'sinmayuscula1!' },
    { newPassword: 'SINMINUSCULA1!' }, { newPassword: 'SinSimbolo123' },
    { newPassword: 'Con Espacio1!' }, { newPassword: 'A'.repeat(129) },
    { newPassword: values.currentPassword, confirmPassword: values.currentPassword },
    { confirmPassword: 'Distinta1!' },
  ];
  for (const change of invalid) await assert.rejects(service.changeCurrentUserPassword({ ...values, ...change }));
  assert.equal(requests.length, 0);
});

test('sesión ausente o cerrada durante la consulta impide guardar', async () => {
  const absent = await setup();
  absent.session.clearSession();
  await assert.rejects(absent.service.changeCurrentUserPassword(values), /sesión terminó/);
  assert.equal(absent.requests.length, 0);
  const expired = await setup();
  expired.expireOnRead();
  await assert.rejects(expired.service.changeCurrentUserPassword(values), /sesión cambió/);
  assert.equal(expired.requests.filter((request) => request.method === 'POST').length, 0);
});

test('propaga el error de guardado sin cambiar la clave', async () => {
  const { service, getUser, failPatch } = await setup();
  const original = getUser().password;
  failPatch();
  await assert.rejects(service.changeCurrentUserPassword(values), /HTTP 500/);
  assert.equal(getUser().password, original);
});
