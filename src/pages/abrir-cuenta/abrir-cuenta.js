// Lógica de esta página. Importar las peticiones desde ../../api/.
// Las peticiones fetch se implementarán en los módulos API.

import { createAccount, generateUniqueAccountNumber } from '../../api/accounts.api.js';
import { requireAuth } from '../../auth/guards.js';
import { getCurrentUserId } from '../../auth/session.js';

const hasSession = requireAuth();

const formulario = document.getElementById('formulario-apertura');
const campoTipo = document.getElementById('tipo-cuenta');
const botonAbrir = document.getElementById('boton-abrir');
const estadoApertura = document.getElementById('estado-apertura');
const enlaceCuenta = document.getElementById('ver-cuenta');

if (hasSession) {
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
    botonAbrir.disabled = false;
  }
  });
}
