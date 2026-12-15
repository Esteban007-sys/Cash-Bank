const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

async function setup() {
  const storage = new Map();
  let users = [];
  let failPatch = false;
  let afterRead;
  const requests = [];

  const context = vm.createContext({
    console,
    crypto: crypto.webcrypto,
    localStorage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key),
    },
    sessionStorage: { removeItem() {} },
    fetch: async (url, options = {}) => {
      const method = options.method || 'GET';
      requests.push({ url, method, body: options.body });

      if (method === 'GET' && url === 'http://localhost:3000/users') {
        afterRead?.();
        return { ok: true, status: 200, json: async () => users.map((u) => ({ ...u })) };
      }

      const idMatch = /^http:\/\/localhost:3000\/users\/([^?]+)$/.exec(url);
      if (idMatch) {
        const targetId = decodeURIComponent(idMatch[1]);
        const idx = users.findIndex((u) => String(u.id) === String(targetId));

        if (method === 'GET') {
          if (idx === -1) return { ok: false, status: 404 };
          return { ok: true, status: 200, json: async () => ({ ...users[idx] }) };
        }

        if (method === 'PATCH') {
          if (failPatch) return { ok: false, status: 500 };
          if (idx === -1) return { ok: false, status: 404 };
          users[idx] = { ...users[idx], ...JSON.parse(options.body) };
          return { ok: true, status: 200, json: async () => ({ ...users[idx] }) };
        }
      }

      return { ok: false, status: 404 };
    },
  });

  const modules = new Map();
  async function load(filename) {
    filename = path.resolve(filename);
    if (modules.has(filename)) return modules.get(filename);
    const mod = new vm.SourceTextModule(readFileSync(filename, 'utf8'), {
      context,
      identifier: filename,
    });
    modules.set(filename, mod);
    await mod.link((specifier, parent) =>
      load(path.resolve(path.dirname(parent.identifier), specifier))
    );
    return mod;
  }

  async function use(filename) {
    const mod = await load(filename);
    if (mod.status !== 'evaluated') await mod.evaluate();
    return mod.namespace;
  }

  const hashing = await use('src/security/password-hash.js');
  const session = await use('src/auth/session.js');
  const profileService = await use('src/services/profile.service.js');

  users = [
    {
      id: '1',
      name: 'Andrés Torres',
      fullName: 'Andrés Torres',
      document: '1000000001',
      birthDate: '1995-04-12',
      email: 'andres@example.com',
      phone: '3000000001',
      city: 'Medellín',
      address: 'Calle 11',
      password: hashing.hashPassword('Demo1234!'),
      status: 'active',
    },
    {
      id: '2',
      name: 'Laura Gómez',
      document: '1000000002',
      birthDate: '1998-08-23',
      email: 'Laura@Example.com',
      phone: '3000000002',
      password: hashing.hashPassword('Demo1234!'),
      status: 'active',
    },
  ];

  session.saveSession('1');

  return {
    hashing,
    session,
    profileService,
    requests,
    getUser: (id = '1') => users.find((u) => String(u.id) === String(id)),
    failPatch: () => {
      failPatch = true;
    },
    expireDuringRead: () => {
      afterRead = () => session.clearSession();
    },
  };
}

test('actualiza solo campos permitidos, sincroniza name/fullName y preserva intacto el hash de contraseña', async () => {
  const { profileService, requests, getUser, hashing } = await setup();
  const originalPasswordHash = getUser('1').password;
  const originalDocument = getUser('1').document;

  const updated = await profileService.updateUserProfile('1', {
    fullName: '  Andrés Felipe Torres  ',
    email: '  Andres.Nuevo@Example.COM ',
    phone: '300 987-6543',
    city: 'Envigado',
    address: 'Carrera 43A # 10-20',
  });

  const patch = requests.find((req) => req.method === 'PATCH');
  assert.ok(patch, 'Debió enviarse una petición PATCH');
  assert.equal(patch.url, 'http://localhost:3000/users/1');

  const patchBody = JSON.parse(patch.body);
  assert.deepEqual(patchBody, {
    name: 'Andrés Felipe Torres',
    fullName: 'Andrés Felipe Torres',
    email: 'andres.nuevo@example.com',
    phone: '3009876543',
    city: 'Envigado',
    address: 'Carrera 43A # 10-20',
  });
  assert.equal('password' in patchBody, false);
  assert.equal('document' in patchBody, false);
  assert.equal('status' in patchBody, false);

  assert.equal(updated.name, 'Andrés Felipe Torres');
  assert.equal(updated.fullName, 'Andrés Felipe Torres');
  assert.equal(updated.email, 'andres.nuevo@example.com');
  assert.equal(updated.document, originalDocument);
  assert.equal(updated.password, originalPasswordHash);
  assert.equal(hashing.comparePasswordHash('Demo1234!', updated.password), true);
});

test('permite conservar el mismo correo del usuario actual (incluso cambiando mayúsculas)', async () => {
  const { profileService, requests, getUser } = await setup();

  await profileService.updateUserProfile('1', {
    fullName: 'Andrés Torres',
    email: 'ANDRES@EXAMPLE.COM',
    phone: '3000000009',
    city: 'Bello',
    address: 'Avenida 30 # 12-10',
  });

  assert.equal(requests.filter((r) => r.method === 'PATCH').length, 1);
  assert.equal(getUser('1').email, 'andres@example.com');
  assert.equal(getUser('1').phone, '3000000009');
});

test('bloquea cambios al documento y tipo de documento sin enviar PATCH', async () => {
  const { profileService, requests, getUser } = await setup();

  await assert.rejects(
    profileService.updateUserProfile('1', {
      fullName: 'Andrés Torres',
      email: 'andres@example.com',
      phone: '3000000001',
      document: '9999999999',
    }),
    (err) => err.code === 'DOCUMENT_IMMUTABLE' && Boolean(err.fields?.document)
  );

  await assert.rejects(
    profileService.updateUserProfile('1', {
      fullName: 'Andrés Torres',
      email: 'andres@example.com',
      phone: '3000000001',
      documentType: 'CE',
    }),
    (err) => err.code === 'DOCUMENT_IMMUTABLE'
  );

  assert.equal(requests.filter((r) => r.method === 'PATCH').length, 0);
  assert.equal(getUser('1').document, '1000000001');
});

test('rechaza cualquier intento de enviar password desde edición de perfil', async () => {
  const { profileService, requests, getUser } = await setup();
  const originalHash = getUser('1').password;

  await assert.rejects(
    profileService.updateUserProfile('1', {
      fullName: 'Andrés Torres',
      email: 'andres@example.com',
      phone: '3000000001',
      password: 'OtraClave2026!',
    }),
    (err) => err.code === 'PROTECTED_FIELD'
  );

  assert.equal(requests.length, 0);
  assert.equal(getUser('1').password, originalHash);
});

test('rechaza correo duplicado de otro usuario sin distinguir mayúsculas ni enviar PATCH', async () => {
  const { profileService, requests, getUser } = await setup();

  await assert.rejects(
    profileService.updateUserProfile('1', {
      fullName: 'Andrés Torres',
      email: 'laura@example.com',
      phone: '3000000001',
    }),
    (err) => err.code === 'EMAIL_DUPLICATE' && Boolean(err.fields?.email)
  );

  assert.equal(requests.filter((r) => r.method === 'PATCH').length, 0);
  assert.equal(getUser('1').email, 'andres@example.com');
});

test('valida campos obligatorios y formatos antes de consultar la API', async () => {
  const { profileService, requests } = await setup();

  await assert.rejects(
    profileService.updateUserProfile('1', {
      fullName: 'A',
      email: 'correo-invalido',
      phone: '123',
      city: 'X',
      address: 'Cll',
    }),
    (err) =>
      err.code === 'VALIDATION_ERROR' &&
      Boolean(err.fields?.fullName) &&
      Boolean(err.fields?.email) &&
      Boolean(err.fields?.phone) &&
      Boolean(err.fields?.city) &&
      Boolean(err.fields?.address)
  );

  assert.equal(requests.length, 0);
});

test('impide editar perfil sin sesión, de otro usuario o si la sesión expira durante la consulta', async () => {
  const s1 = await setup();
  s1.session.clearSession();
  await assert.rejects(
    s1.profileService.updateUserProfile('1', {
      fullName: 'Andrés Torres',
      email: 'andres@example.com',
      phone: '3000000001',
    }),
    (err) => err.code === 'SESSION_EXPIRED'
  );
  assert.equal(s1.requests.length, 0);

  const s2 = await setup();
  await assert.rejects(
    s2.profileService.updateUserProfile('2', {
      fullName: 'Laura Gómez',
      email: 'laura@example.com',
      phone: '3000000002',
    }),
    (err) => err.code === 'UNAUTHORIZED_USER'
  );
  assert.equal(s2.requests.length, 0);

  const s3 = await setup();
  s3.expireDuringRead();
  await assert.rejects(
    s3.profileService.updateUserProfile('1', {
      fullName: 'Andrés Torres',
      email: 'andres@example.com',
      phone: '3000000001',
    }),
    (err) => err.code === 'SESSION_CHANGED'
  );
  assert.equal(s3.requests.filter((r) => r.method === 'PATCH').length, 0);
});

test('propaga errores HTTP del servidor sin corromper los datos del usuario', async () => {
  const { profileService, failPatch, getUser } = await setup();
  const before = { ...getUser('1') };
  failPatch();

  await assert.rejects(
    profileService.updateUserProfile('1', {
      fullName: 'Andrés Nuevo',
      email: 'andres@example.com',
      phone: '3000000001',
    }),
    /HTTP 500/
  );

  assert.deepEqual(getUser('1'), before);
});
