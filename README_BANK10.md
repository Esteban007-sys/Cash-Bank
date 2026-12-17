# BANK-10 — Detalle de cuenta (Funcionamiento lógico)

Documentación técnica del comportamiento lógico implementado en la rama **BANK-10**, dirigida al equipo de desarrollo.

## Archivos de la rama

- `src/pages/detalle-cuenta/detalle-cuenta.js`: lógica de lectura de URL, validación de propiedad, consumo de APIs, formateo, ordenamiento y renderizado de cuenta y movimientos.
- `src/pages/detalle-cuenta/detalle-cuenta.html`: estructura DOM y contenedores referenciados por `detalle-cuenta.js`.
- `src/pages/detalle-cuenta/detalle-cuenta.css`: ajuste de anclaje de scroll (`#transactions-list`) y soporte `prefers-reduced-motion`.

## Contratos y dependencias consumidas

Esta vista no modifica módulos de API ni utilidades; consume las siguientes interfaces al integrarse en `develop`:

| Módulo | Función importada | Uso en BANK-10 |
| --- | --- | --- |
| `src/api/accounts.api.js` | `getAccountById(accountId)` | Consulta la cuenta por ID (`GET /accounts/:id`). |
| `src/api/transactions.api.js` | `getTransactionsByAccount(accountId)` | Consulta los movimientos asociados a la cuenta (`GET /transactions?accountId=:id`). |
| `src/auth/session.js` | `getCurrentUserId()` | Retorna el ID del usuario activo para validar propiedad. |
| `src/utils/formatters.js` | `maskAccountNumber(accountNumber)` | Enmascara el número de cuenta dejando visibles solo los últimos 4 dígitos. |

## Flujo lógico paso a paso

### 1. Entrada y lectura del parámetro `id`
- La vista espera recibir el identificador de cuenta por query string desde el listado de cuentas:
  ```text
  ../detalle-cuenta/detalle-cuenta.html?id=<accountId>
  ```
- `getAccountIdFromUrl()` extrae y limpia `id` desde `window.location.search` usando `URLSearchParams`.
- Si `id` falta o está vacío, `loadAccountDetail()` redirige inmediatamente con `window.location.replace('../cuentas/cuentas.html')` sin realizar peticiones HTTP.

### 2. Consulta de cuenta y validación de propiedad
- `loadAccountDetail()` invoca `getAccountById(accountId)` dentro de `try/catch`.
- Comprueba que la respuesta contenga un objeto válido con `id` y que pertenezca al usuario autenticado:
  ```js
  String(account.userId) === String(getCurrentUserId())
  ```
- **Manejo de acceso y errores:**
  - Si `userId` no coincide o si la cuenta no existe (`HTTP 404` detectado con `isNotFoundError`), llama a `showAccessDenied()`: mantiene oculto `#account-content`, **evita** consultar `/transactions` y muestra un mensaje de acceso denegado con enlace de regreso a `../cuentas/cuentas.html`.
  - Si falla la petición por otro motivo (error de red o `HTTP 5xx`), llama a `showLoadError()` con botón de reintento (`loadAccountDetail`) y enlace de regreso.

### 3. Renderizado de datos de la cuenta
- Al superar la validación, `renderAccountDetail(account)` hace visible `#account-content` y renderiza:
  - **Tipo de cuenta:** `savings` -> `Cuenta de ahorros`, `checking` -> `Cuenta corriente` (fallback: valor recibido o `Cuenta bancaria`).
  - **Número de cuenta:** enmascarado con `maskAccountNumber(account.accountNumber)`.
  - **Estado:** `active` -> `Activa`, `blocked` -> `Bloqueada` (sin controles de bloqueo/desbloqueo en esta tarea).
  - **Saldo disponible:** formateado en COP con `Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 2 })`.
  - **Fecha de apertura:** `account.createdAt` formateada en `es-CO` (fallback `No disponible` si es inválida).

### 4. Carga, ordenamiento y clasificación de movimientos
- `loadAccountTransactions(account.id)` se ejecuta en un `try/catch` independiente; si falla `/transactions`, conserva visible el detalle de la cuenta y muestra error local con botón de reintento.
- Valida que la respuesta sea un arreglo (`Array.isArray`).
- **Ordenamiento inmutable:** usa `.toSorted()` del más reciente al más antiguo comparando timestamps seguros (`getSafeTimestamp`); ante fechas iguales desempata por `id` descendente.
- **Clasificación por tipo (`TRANSACTION_TYPE_META`):**
  - **Ingresos (`+`):** `deposit` (`Depósito`) y `transfer_in` (`Transferencia recibida`).
  - **Egresos (`-`):** `withdrawal` (`Retiro`) y `transfer_out` (`Transferencia enviada`).
  - **Desconocidos:** fallback genérico `Movimiento`.
- Si `balanceAfter` viene presente y es numérico finito, muestra el saldo resultante de cada movimiento.
- Si la cuenta no tiene movimientos, renderiza el estado vacío (`showEmptyTransactions`).
- Todo el DOM dinámico se construye con `document.createElement` y `textContent` (sin `innerHTML`).

## Notas de integración

- **Desde `cuentas` (`BANK-08`):** cada tarjeta de cuenta debe navegar hacia `../detalle-cuenta/detalle-cuenta.html?id=${encodeURIComponent(account.id)}`.
- **Con `session.js`:** al conectar el login real, basta con que `getCurrentUserId()` retorne el ID del usuario en sesión; la validación de propiedad no requiere cambios.
- **Entorno local:** requiere `npm run server` (JSON Server en puerto `3000`) y servir el frontend por HTTP local debido a `<script type="module">`.
