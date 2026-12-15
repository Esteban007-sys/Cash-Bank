## API de desarrollo

Requiere Node.js y npm. Desde la raíz del proyecto:

```bash
npm install
npm run server
```

## Cambio de contraseña (BANK-26)

Sirve la raíz del proyecto con un servidor HTTP (por ejemplo, Live Server) y abre
`src/pages/login/login.html`. La API debe estar disponible en `http://localhost:3000`.
Los usuarios de demostración de `db.json` conservan la clave `Demo1234!`, almacenada
como hash. Usa el documento de alguno de esos usuarios para iniciar sesión.

Desde **Mi perfil → Cambiar contraseña**:

1. Ingresa la contraseña actual, la nueva y su repetición.
2. Usa entre 8 y 128 caracteres con mayúscula, minúscula, número y símbolo, sin espacios.
   La nueva clave debe ser distinta de la actual.
3. Confirma el cambio en la ventana de confirmación. Cancelar no guarda cambios.
4. Se verifica la clave actual y se actualiza únicamente la contraseña del usuario de sesión,
   usando el módulo compartido `src/security/password-hash.js` antes del PATCH.
5. Al aceptar la alerta de éxito se vuelve al dashboard. El siguiente login usa la nueva clave.

La vista mantiene el estilo del perfil y se adapta a móviles. La lógica de validación
y cambio está en `src/services/password.service.js`; las peticiones permanecen en
`src/api/users.api.js`. Los errores conservan el formulario y permiten reintentar.

Esta aplicación académica usa JSON Server: la sesión y las comprobaciones son del
frontend; un despliegue real requiere autenticación, autorización y verificación
de contraseñas en el backend.

Pruebas de lógica y compatibilidad del hash, sin modificar la base de datos:

```bash
npm test
```

El comando usa los módulos VM experimentales de Node para cargar los módulos ES
del navegador sin cambiar la configuración CommonJS del proyecto.

