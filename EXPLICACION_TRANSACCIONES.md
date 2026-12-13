# Funcionamiento del historial de transacciones

Este documento explica el código del historial de movimientos, los archivos involucrados y los cambios realizados. El historial consulta transacciones existentes: no registra operaciones ni modifica saldos.

## 1. Interfaz de la página

**Archivo:** `src/pages/historial/historial.html`

La página contiene:

- Enlaces al inicio y a las cuentas.
- Un selector de cuenta y otro de tipo de movimiento.
- Campos de fecha inicial y final.
- Botones para filtrar y limpiar los filtros.
- Un contador y una lista de resultados.
- Mensajes de carga o error y un botón para reintentar.

La página carga `styles/output.css`, generado a partir de `styles/global.css`. Reutiliza clases existentes como `app-body`, `app-header`, `surface-card`, `simple-select` y `btn-primary`. No se agregaron reglas nuevas a `global.css`.

## 2. Inicio y carga de datos

**Archivo:** `src/pages/historial/historial.js`

Al abrir la página se ejecuta `load()`:

1. Comprueba si ya hay una carga en curso para evitar solicitudes duplicadas.
2. Deshabilita los controles y muestra el mensaje de carga.
3. Obtiene el identificador del usuario mediante `getCurrentUserId()`.
4. Solicita las cuentas y sus movimientos al servicio compartido.
5. Llena el selector de cuentas y guarda las transacciones en memoria.
6. Habilita los controles y llama a `render()` para mostrar los resultados.

Si la consulta falla, muestra el error y habilita el botón **Reintentar**, que vuelve a ejecutar la carga.

La función de sesión está en `src/auth/session.js` y actualmente devuelve el usuario temporal `1`. El historial depende de ese comportamiento existente; no implementa un inicio de sesión nuevo.

## 3. Servicio compartido

**Archivo nuevo:** `src/services/transactions.service.js`

Este archivo separa la consulta y el filtrado de la manipulación del HTML.

### `loadUserTransactions(userId)`

Obtiene las cuentas del usuario con `getAccountsByUserId()` y después reúne sus movimientos con `getTransactionsByUser()`.

El historial consulta las transacciones asociadas a esas cuentas, en lugar de solicitar el listado global de movimientos. Esta selección en el frontend no sustituye los controles de autorización que necesitaría un backend real.

### `filterTransactions(transactions, filters)`

Recibe las transacciones cargadas y los filtros seleccionados. Devuelve únicamente las que coincidan con:

- La cuenta, si se seleccionó alguna.
- El tipo de movimiento, si se seleccionó alguno.
- La fecha inicial y final, si se proporcionaron.

También comprueba que la fecha inicial no sea posterior a la final y ordena los resultados del más reciente al más antiguo. No modifica el arreglo original.

Los filtros se aplican en memoria: pulsar **Filtrar** no vuelve a consultar el servidor.

## 4. Comunicación con la API y almacenamiento

**Archivos existentes:**

- `src/api/accounts.api.js`: consulta las cuentas del usuario.
- `src/api/transactions.api.js`: consulta y registra transacciones mediante peticiones HTTP.
- `src/config/config.js`: contiene la URL base de la API.
- `db.json`: almacena las colecciones de JSON Server, incluida `transactions`.

Funciones de transacciones que ya existían:

| Función | Qué hace |
| --- | --- |
| `getTransactionsByAccount(accountId)` | Consulta los movimientos de una cuenta. |
| `getTransactionsByUser(userAccounts)` | Reúne los movimientos de las cuentas recibidas. |
| `getFilteredTransactions(filters)` | Consulta transacciones con filtros opcionales; el nuevo historial usa el filtrado del servicio sobre las cuentas del usuario. |
| `createTransaction(transactionData)` | Valida y registra una transacción mediante POST. No se ejecuta al consultar el historial. |
| `getRecentTransactions(userAccounts, limit)` | Obtiene los movimientos más recientes, usado por el dashboard. |

## 5. Validaciones reutilizables

**Archivo nuevo:** `src/utils/transaction-validators.js`

Estas funciones antes estaban dentro de `transactions.api.js`. Se trasladaron y exportaron para poder compartirlas entre la API y el servicio.

| Función | Responsabilidad |
| --- | --- |
| `normalizeId(value)` | Acepta identificadores numéricos finitos o cadenas no vacías; elimina espacios al principio y al final de las cadenas. |
| `parseFilterDate(rawDate, fieldName, isEndOfDay)` | Comprueba que la fecha pueda interpretarse y la ajusta al inicio o al final del día en UTC. Devuelve `null` cuando no se proporciona una fecha. |
| `resolveTransactionDate(rawDate)` | Usa la fecha actual si se omite la fecha de una transacción; si se proporciona, comprueba que pueda interpretarse. |
| `buildTransactionPayload(transactionData)` | Comprueba que los datos sean un objeto, que exista una cuenta válida, que el tipo sea un texto no vacío y que el importe sea un número finito mayor que cero. Prepara los datos para el registro. |

La validación del importe y del contenido de una nueva transacción se usa al registrar movimientos, no al listar el historial.

## 6. Etiquetas, signos y colores compartidos

**Archivo nuevo:** `src/utils/transaction-meta.js`

Contiene `MOVIMIENTO_META` y la función `obtenerMetaMovimiento(type)`. Ambos se trasladaron desde el dashboard para que el historial y el dashboard compartan la misma presentación.

| Tipo | Nombre mostrado | Signo | Presentación del importe |
| --- | --- | --- | --- |
| `deposit` | Depósito | `+` | Verde |
| `transfer_in` | Transferencia recibida | `+` | Verde |
| `withdrawal` | Retiro | `-` | Rojo |
| `transfer_out` | Transferencia enviada | `-` | Rojo |

Para un tipo desconocido se utiliza una presentación genérica llamada **Movimiento**.

`src/pages/dashboard/dashboard.js` ahora importa esta función en lugar de mantener su propia definición.

## 7. Construcción de los resultados

**Archivo:** `src/pages/historial/historial.js`

La función `render()` lee los filtros del formulario y llama a `filterTransactions()`. Después crea una fila por movimiento con:

- Descripción, o nombre del tipo si no hay descripción.
- Tipo de movimiento e identificador de cuenta.
- Fecha y hora.
- Importe con su signo y color.

La función auxiliar `element()` crea los elementos y asigna su contenido con `textContent`, de manera que las descripciones se muestran como texto y no se interpretan como HTML.

Se reutilizan `formatCurrency()` y `maskAccountNumber()` de `src/utils/formatters.js` para mostrar importes en pesos colombianos y ocultar parte del número de cuenta en el selector.

Si no hay coincidencias, se muestra un mensaje de lista vacía. Si los filtros tienen un rango inválido, se muestra el mensaje de validación.

## 8. Fechas y botones

Las fechas de los movimientos se presentan en la zona horaria `America/Bogota`. Los filtros por fecha utilizan días UTC, como indica el formulario y como hacía la lógica existente de la API. Por esa diferencia, un movimiento cercano a medianoche puede pertenecer a un día distinto en Bogotá y en UTC.

- **Filtrar:** evita la recarga del navegador y vuelve a dibujar la lista con los filtros seleccionados.
- **Limpiar filtros:** restaura los valores iniciales del formulario y vuelve a mostrar los movimientos cargados.
- **Reintentar:** vuelve a consultar las cuentas y sus transacciones después de un error.

## 9. Flujo completo

```text
historial.html
    → historial.js: load()
    → sesión: getCurrentUserId()
    → servicio: loadUserTransactions(userId)
    → API de cuentas: getAccountsByUserId(userId)
    → API de transacciones: getTransactionsByUser(accounts)
    → JSON Server / db.json
    → historial.js: render()
    → servicio: filterTransactions(transactions, filters)
    → lista de movimientos en pantalla
```

## 10. Resumen de archivos modificados o creados

| Archivo | Cambio |
| --- | --- |
| `src/pages/historial/historial.html` | Se completó la interfaz que estaba vacía y se retiró el enlace al CSS local que solo tenía un comentario. |
| `src/pages/historial/historial.js` | Se implementaron carga, presentación, filtros, eventos y manejo de errores. |
| `src/services/transactions.service.js` | Se creó el servicio de consulta por usuario y filtrado. |
| `src/utils/transaction-validators.js` | Se trasladaron y exportaron las validaciones de transacciones. |
| `src/utils/transaction-meta.js` | Se trasladaron las etiquetas y los colores del dashboard para compartirlos. |
| `src/api/transactions.api.js` | Se sustituyeron las validaciones locales por una importación al módulo compartido. |
| `src/pages/dashboard/dashboard.js` | Se sustituyeron las definiciones locales de presentación por una importación compartida. |
| `styles/output.css` | Se regeneró con `npm run css:build`. |

Se añadieron comentarios para identificar los bloques principales del código.

## 11. Comprobaciones realizadas

- Revisión de sintaxis de los módulos JavaScript.
- Compilación de estilos con `npm run css:build`.
- Comprobaciones con API simulada de filtros por cuenta, tipo y fechas, rechazo de rangos invertidos, orden descendente y conservación del arreglo original.
- Comprobación con datos de `db.json` de que las consultas del servicio reúnen movimientos de las cuentas del usuario solicitado.
- Revisión de diferencias con `git diff --check`.

También se verificó el funcionamiento en Microsoft Edge sin interfaz gráfica, con JSON Server real:

- Carga de movimientos y cuentas del usuario temporal.
- Aplicación de los estilos globales.
- Filtros por cuenta y tipo, limpieza de filtros, rechazo del rango invertido y resultados vacíos.
- Manejo de un error HTTP 500 simulado y recuperación mediante **Reintentar** contra el servidor real.
- Vista móvil de 390 píxeles sin desbordamiento horizontal y revisión de capturas en móvil y escritorio.
- Carga del dashboard sin errores de JavaScript después de compartir las etiquetas y colores.

Las herramientas y el script de navegador se instalaron en una carpeta temporal fuera del repositorio. Las comprobaciones del historial no registraron transacciones ni modificaron los saldos de `db.json`.
