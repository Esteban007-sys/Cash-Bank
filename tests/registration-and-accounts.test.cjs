const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');

async function setup({ users = [], accounts = [], failRead = false } = {}) {
  const requests = [];
  const context = vm.createContext({ console: { error() {} }, crypto: webcrypto,
    fetch: async (url, options = {}) => {
      const method = options.method || 'GET';
      requests.push({ url, method, body: options.body });
      const parsed = new URL(url);
      const collection = parsed.pathname === '/users' ? users : accounts;
      if (method === 'GET') {
        if (failRead) return { ok: false, status: 503 };
        const result = collection.filter((item) => [...parsed.searchParams].every(([key, value]) => String(item[key]) === value));
        return { ok: true, status: 200, json: async () => result };
      }
      const item = { ...JSON.parse(options.body), id: String(collection.length + 1) };
      collection.push(item);
      return { ok: true, status: 201, json: async () => item };
    },
  });
  const modules = new Map();
  async function load(filename) {
    filename = path.resolve(filename);
    if (modules.has(filename)) return modules.get(filename);
    const mod = new vm.SourceTextModule(readFileSync(filename, 'utf8'), { context, identifier: filename });
    modules.set(filename, mod);
    await mod.link((specifier, parent) => load(path.resolve(path.dirname(parent.identifier), specifier)));
    return mod;
  }
  async function use(filename) {
    const mod = await load(filename);
    if (mod.status !== 'evaluated') await mod.evaluate();
    return mod.namespace;
  }
  return { use, requests, users, accounts };
}
const adult = { name: '  María López  ', document: '1234567890', birthDate: '1998-05-10', email: '  MARIA@Example.com ', phone: '300 123-4567', city: 'Bogotá', address: 'Calle 10 # 20-30', password: 'Registro2026!', confirmPassword: 'Registro2026!', securityQuestion: 'first-pet', securityAnswer: 'Luna' };

test('registro normaliza campos del db, aplica hash y controla id/status', async () => {
  const { use, requests } = await setup();
  const { registerUser } = await use('src/services/registration.service.js');
  const hashing = await use('src/security/password-hash.js');
  const user = await registerUser({ ...adult, id: 'admin', status: 'admin', role: 'admin' });
  assert.equal(user.name, 'María López');
  assert.equal(user.fullName, user.name);
  assert.equal(user.email, 'maria@example.com');
  assert.equal(user.phone, '3001234567');
  assert.equal(user.birthDate, adult.birthDate);
  assert.equal(user.document, adult.document);
  assert.equal(user.city, adult.city);
  assert.equal(user.address, adult.address);
  assert.equal(user.status, 'active');
  assert.equal(user.role, undefined);
  const body = JSON.parse(requests.find((r) => r.method === 'POST').body);
  assert.equal(body.id, undefined);
  assert.equal(body.confirmPassword, undefined);
  assert.ok(hashing.comparePasswordHash(adult.password, body.password));
});

test('edad exacta: acepta 18 cumplidos, bloquea un día antes, futuras y fechas inválidas', async () => {
  const { use, requests } = await setup();
  const { validateRegistration, registerUser } = await use('src/services/registration.service.js');
  const today = new Date(2026, 11, 16);
  assert.equal(validateRegistration({ ...adult, birthDate: '2008-12-16' }, today).errors.birthDate, undefined);
  for (const birthDate of ['2008-12-17', '2010-06-10', '2030-01-01', '2008-02-30', '']) {
    assert.ok(validateRegistration({ ...adult, birthDate }, today).errors.birthDate);
  }
  await assert.rejects(registerUser({ ...adult, birthDate: '2010-06-10' }));
  assert.equal(requests.length, 0);
});

test('bloquea documento y correo duplicados sin importar mayúsculas', async () => {
  const { use, requests } = await setup({ users: [{ id: '1', document: adult.document, email: 'MARIA@EXAMPLE.COM' }] });
  const { registerUser } = await use('src/services/registration.service.js');
  await assert.rejects(registerUser(adult), (error) => Boolean(error.fields.document && error.fields.email));
  assert.equal(requests.some((r) => r.method === 'POST'), false);
});

test('registro rechaza datos incompletos, contraseña débil o confirmación distinta', async () => {
  const { use, requests } = await setup();
  const { registerUser } = await use('src/services/registration.service.js');
  for (const invalid of [{ name: '' }, { document: 'abc' }, { email: 'invalido' }, { phone: '123' }, { city: '' }, { address: '' }, { password: 'debil' }, { confirmPassword: 'OtraClave1!' }]) {
    await assert.rejects(registerUser({ ...adult, ...invalid }));
  }
  assert.equal(requests.length, 0);
});

test('permite la tercera cuenta por tipo y bloquea la cuarta incluyendo bloqueadas', async () => {
  for (const type of ['checking', 'savings']) {
    const other = type === 'checking' ? 'savings' : 'checking';
    const accounts = [{ userId: 1, type, status: 'blocked' }, { userId: '1', type, status: 'active' },
      ...Array.from({ length: 3 }, () => ({ userId: 2, type })), ...Array.from({ length: 3 }, () => ({ userId: 1, type: other }))];
    const { use, requests } = await setup({ accounts });
    const { createAccount } = await use('src/api/accounts.api.js');
    await createAccount({ userId: '1', type, accountNumber: '123456789012', balance: 0, status: 'active' });
    await assert.rejects(createAccount({ userId: 1, type }), (error) => error.code === 'ACCOUNT_LIMIT');
    assert.equal(requests.filter((r) => r.method === 'POST').length, 1);
  }
});

test('errores de consulta impiden crear usuarios y cuentas sin verificar límites/duplicados', async () => {
  const { use, requests } = await setup({ failRead: true });
  const { registerUser } = await use('src/services/registration.service.js');
  const { createAccount } = await use('src/api/accounts.api.js');
  await assert.rejects(registerUser(adult), /503/);
  await assert.rejects(createAccount({ userId: 1, type: 'savings' }), /503/);
  assert.equal(requests.some((r) => r.method === 'POST'), false);
});
