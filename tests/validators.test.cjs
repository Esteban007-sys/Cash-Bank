const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

async function loadValidators() {
  const context = vm.createContext({ console });
  const filename = path.resolve('src/utils/validators.js');
  const mod = new vm.SourceTextModule(readFileSync(filename, 'utf8'), {
    context,
    identifier: filename,
  });
  await mod.link(() => {
    throw new Error('validators.js no debe tener dependencias externas.');
  });
  await mod.evaluate();
  return mod.namespace;
}

test('validateRequired valida valores obligatorios y limpia espacios', async () => {
  const { validateRequired } = await loadValidators();

  assert.deepEqual({ ...validateRequired('  Andrés Torres  ', 'El nombre') }, {
    valid: true,
    value: 'Andrés Torres',
  });
  assert.equal(validateRequired('', 'El nombre').valid, false);
  assert.equal(validateRequired('   ', 'El nombre').valid, false);
  assert.equal(validateRequired(null, 'El nombre').valid, false);
  assert.equal(validateRequired(undefined, 'El nombre').valid, false);
});

test('validateEmail normaliza correos válidos y rechaza formatos inválidos', async () => {
  const { validateEmail } = await loadValidators();

  assert.deepEqual({ ...validateEmail('  Andres.Torres@Example.COM ') }, {
    valid: true,
    value: 'andres.torres@example.com',
  });

  const invalid = [
    '',
    'sin-arroba',
    'correo@',
    '@dominio.com',
    'correo@dominio',
    'correo@dominio.c',
    'doble..punto@dominio.com',
    '.inicio@dominio.com',
    'con espacio@dominio.com',
  ];
  for (const value of invalid) {
    assert.equal(validateEmail(value).valid, false, `Debió rechazar: ${value}`);
  }
});

test('validatePhone acepta 7 a 15 dígitos con separadores y rechaza inválidos', async () => {
  const { validatePhone } = await loadValidators();

  assert.deepEqual({ ...validatePhone('300 123-4567') }, {
    valid: true,
    value: '3001234567',
  });
  assert.deepEqual({ ...validatePhone('(604) 555-0199') }, {
    valid: true,
    value: '6045550199',
  });

  for (const value of ['', '123456', '1234567890123456', '300abc1234']) {
    assert.equal(validatePhone(value).valid, false, `Debió rechazar: ${value}`);
  }
});

test('validatePassword aplica política segura de Cash Bank', async () => {
  const { validatePassword } = await loadValidators();

  assert.equal(validatePassword('Demo1234!').valid, true);
  assert.equal(validatePassword('ClaveSegura2026#').valid, true);

  const invalid = [
    '',
    'Corta1!',
    'sinmayuscula1!',
    'SINMINUSCULA1!',
    'SinNumero!',
    'SinSimbolo123',
    'Con Espacio1!',
    `${'A'.repeat(126)}a1!`,
  ];
  for (const value of invalid) {
    assert.equal(validatePassword(value).valid, false, `Debió rechazar: ${value}`);
  }
});

test('validateAge18 calcula edad exacta por día/mes/año y rechaza menores y fechas futuras', async () => {
  const { validateAge18 } = await loadValidators();
  const ref = new Date(2026, 11, 15); // 2026-12-15

  // Cumple 18 exactamente hoy
  const exactToday = validateAge18('2008-12-15', ref);
  assert.equal(exactToday.valid, true);
  assert.equal(exactToday.age, 18);
  assert.equal(exactToday.isMinor, false);

  // Cumple 18 mañana (aún tiene 17)
  const tomorrow = validateAge18('2008-12-16', ref);
  assert.equal(tomorrow.valid, false);
  assert.equal(tomorrow.age, 17);
  assert.equal(tomorrow.isMinor, true);
  assert.match(tomorrow.message, /oficina más cercana/i);

  // Usuario menor de db.json (Valentina: 2010-06-10)
  const dbMinor = validateAge18('2010-06-10', ref);
  assert.equal(dbMinor.valid, false);
  assert.equal(dbMinor.age, 16);
  assert.equal(dbMinor.isMinor, true);

  // Año bisiesto válido (2008-02-29) vs inválido (2023-02-29)
  assert.equal(validateAge18('2008-02-29', ref).valid, true);
  assert.equal(validateAge18('2023-02-29', ref).valid, false);
  assert.equal(validateAge18('2026-02-30', ref).valid, false);

  // Fecha futura (mañana)
  const future = validateAge18('2026-12-16', ref);
  assert.equal(future.valid, false);
  assert.match(future.message, /futura/i);
});
