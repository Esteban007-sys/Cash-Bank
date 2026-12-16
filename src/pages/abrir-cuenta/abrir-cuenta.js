// Lógica de esta página. Importar las peticiones desde ../../api/.
// Las peticiones fetch se implementarán en los módulos API.

import { createAccount, generateUniqueAccountNumber, getAccountsByUserId, MAX_ACCOUNTS_PER_TYPE } from '../../api/accounts.api.js';
import { requireAuth } from '../../auth/guards.js';
import { getCurrentUserId } from '../../auth/session.js';

const hasSession = requireAuth();

const formulario = document.getElementById('formulario-apertura');
const campoTipo = document.getElementById('tipo-cuenta');
const botonAbrir = document.getElementById('boton-abrir');
const estadoApertura = document.getElementById('estado-apertura');
const enlaceCuenta = document.getElementById('ver-cuenta');
const resumenLimites = document.getElementById('resumen-limites');

async function refreshLimits() {
  const accounts = await getAccountsByUserId(getCurrentUserId());
  if (!Array.isArray(accounts)) throw new Error('No se pudieron consultar tus cuentas.');
  const counts = {};
  for (const type of ['savings', 'checking']) {
    counts[type] = accounts.filter((account) => account.type === type).length;
    const option = campoTipo.querySelector(`option[value="${type}"]`);
    option.disabled = counts[type] >= MAX_ACCOUNTS_PER_TYPE;
    option.textContent = `${type === 'savings' ? 'Cuenta de ahorros' : 'Cuenta corriente'} (${counts[type]}/${MAX_ACCOUNTS_PER_TYPE})`;
    if (option.disabled && campoTipo.value === type) campoTipo.value = '';
  }
  resumenLimites.textContent = `Ahorros: ${counts.savings}/${MAX_ACCOUNTS_PER_TYPE} · Corrientes: ${counts.checking}/${MAX_ACCOUNTS_PER_TYPE}`;
  return counts.savings >= MAX_ACCOUNTS_PER_TYPE && counts.checking >= MAX_ACCOUNTS_PER_TYPE;
}

if (hasSession) {
  botonAbrir.disabled = true;
  refreshLimits().then((full) => { botonAbrir.disabled = full; }).catch(() => {
    resumenLimites.textContent = 'No se pudieron consultar los límites. Recarga la página para reintentar.';
  });
  formulario.addEventListener('submit', async (evento) => {
  evento.preventDefault();
  if (botonAbrir.disabled || !formulario.reportValidity()) return;

  botonAbrir.disabled = true;
  estadoApertura.textContent = 'Creando tu cuenta...';
  enlaceCuenta.hidden = true;

  try {
    const tipo = campoTipo.value;
    if (tipo !== 'savings' && tipo !== 'checking') {
      throw new Error('Selecciona una cuenta de ahorros o corriente');
    }
    const userId = getCurrentUserId();
    if (userId == null) throw new Error('No hay un usuario seleccionado');

    // Reintentamos si el servidor detecta que otro cliente tomó el mismo número.
    for (let intento = 0; intento < 3; intento++) {
      const numeroCuenta = await generateUniqueAccountNumber();
      const datosCuenta = {
        userId,
        accountNumber: numeroCuenta,
        type: tipo,
        balance: 0,
        status: 'active',
        createdAt: new Date().toISOString(),
      };

      try {
        if (!requireAuth() || getCurrentUserId() !== userId) throw new Error('Tu sesión cambió. Vuelve a iniciar sesión.');
        const cuenta = await createAccount(datosCuenta);
        if (!cuenta || cuenta.id == null) {
          throw new Error('El servidor no confirmó la cuenta. Revisa Mis cuentas antes de reintentar.');
        }
        estadoApertura.textContent = `Cuenta creada. Número: ${numeroCuenta}. Saldo inicial: $0 COP.`;
        enlaceCuenta.href = `../detalle-cuenta/detalle-cuenta.html?id=${encodeURIComponent(cuenta.id)}`;
        enlaceCuenta.hidden = false;
        formulario.reset();
        return;
      } catch (error) {
        if (error.status !== 409) throw error;
      }
    }
    throw new Error('No se pudo asignar un número disponible. Inténtalo nuevamente.');
  } catch (error) {
    estadoApertura.textContent = error instanceof TypeError
      ? 'No se pudo conectar con la API. Comprueba que el servidor esté encendido.'
      : error.message;
  } finally {
    try { botonAbrir.disabled = await refreshLimits(); }
    catch { botonAbrir.disabled = false; resumenLimites.textContent = 'El límite se comprobará al intentar abrir la cuenta.'; }
  }
  });
}
