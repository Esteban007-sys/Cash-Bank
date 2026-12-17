const { test } = require('node:test');
const assert = require('node:assert/strict');

async function check(t, fetchResponse, message) {
  const previous = globalThis.fetch;
  globalThis.fetch = fetchResponse;
  t.after(() => { globalThis.fetch = previous; });
  const { getRecoveryQuestion } = await import('../src/api/recovery.api.js');
  await assert.rejects(getRecoveryQuestion('1000000001'), message);
}

test('API apagada muestra cómo iniciar el banco en vez de un error técnico', async (t) => {
  await check(t, async () => { throw new TypeError('Failed to fetch'); }, /Inicia el proyecto con npm start/);
});
test('servidor antiguo sin endpoints muestra cómo iniciar el servidor correcto', async (t) => {
  await check(t, async () => ({ ok: false, status: 404 }), /no incluye la recuperación/);
});
test('respuesta HTML inesperada se explica sin publicar un error del parser JSON', async (t) => {
  await check(t, async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected token <'); } }), /no devolvió una respuesta válida/);
});
