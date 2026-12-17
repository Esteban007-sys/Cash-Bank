# Despliegue de Cash Bank (Vercel + Render)

Este documento explica los cambios realizados en el repositorio **`Esteban007-sys/Cash-Bank`**, la separación de ramas (`main` vs `develop`), la estructura de directorios creada para desplegar el backend en **Render**, y los pasos para operar y actualizar ambos servicios.

---

## 1. Reorganización de ramas (`main` → `develop`)

Para mantener `main` limpio y alineado con el repositorio base (`Gemini-RIWI/Neo_Nu:main`), todos los commits de despliegue, renombrado y adaptación a la nube se movieron a la rama **`develop`**:

- **`main`:** restaurado al commit base sincronizado `32c2154` (*Merge pull request #34 from Gemini-RIWI/develop*), sin archivos de despliegue ni cambios adicionales.
- **`develop`:** contiene todo el historial sincronizado + los commits de adaptación para producción:
  1. `vercel.json` en la raíz con rewrite `/` → `/landingpage.html`.
  2. Renombrado de metadatos del proyecto (`neo-nu` / `Neo Nu` → `cash-bank` / `Cash Bank`) en `package.json`, `package-lock.json` y comentarios de `styles/global.css`.
  3. Eliminación de la carpeta `tests/` de la rama de despliegue para evitar conflictos o exposición innecesaria en producción.
  4. Migración de los 13 archivos HTML de `src/pages/` para cargar **SweetAlert2** (y **Animate.css** en `retiro.html`) desde **jsDelivr CDN** en lugar de `node_modules/`.
  5. Separación del backend en el directorio independiente **`render/`**, archivo Blueprint **`render.yaml`**, detección automática de entorno en **`src/config/config.js`** y esta guía **`RENDER_DEPLOY.md`**.

---

## 2. Arquitectura y estructura de directorios

El frontend estático se sirve desde **Vercel** y la API (`json-server` + endpoints `/auth/*`) corre en **Render** desde un directorio totalmente independiente:

```text
Cash-Bank/
├── landingpage.html          # Entrada principal servida por Vercel (vía vercel.json)
├── vercel.json               # Rewrite "/" -> "/landingpage.html"
├── render.yaml               # Blueprint de configuración para Render
├── RENDER_DEPLOY.md          # Esta guía
├── src/
│   ├── config/config.js      # Selecciona API_URL: localhost en local, Render en producción
│   └── pages/                # Vistas HTML con SweetAlert2 / Animate.css vía CDN
├── styles/                   # Estilos compilados (Tailwind CSS)
└── render/                   # Directorio independiente para el Web Service de Render
    ├── package.json          # Dependencia única: json-server@0.17.4 en "dependencies"
    ├── server.cjs            # Servidor Node adaptado para Render (PORT, HOST, CORS, /health)
    ├── db.json               # Base de datos inicial para Render
    └── lib/                  # Módulos propios copiados para que render/ sea autocontenido
        ├── password-hash.js
        ├── security-questions.js
        └── validators.js
```

### Por qué se separó en `render/`
- **Sin conflictos con Vercel:** Vercel solo sirve el frontend estático desde la raíz del repositorio; Render apunta su **Root Directory** a `render/`.
- **Instalación rápida y limpia en Render:** `render/package.json` solo instala `json-server` (`0.17.4`) dentro de `dependencies` (en el `package.json` raíz estaba en `devDependencies`, que Render omite en producción) y evita instalar dependencias de Tailwind CSS en el servidor API.
- **Sin acoplamiento de rutas:** `render/lib/` contiene copias autocontenidas de `password-hash.js`, `security-questions.js` y `validators.js`, de modo que `render/` funciona sin depender de rutas externas.

---

## 3. Cambios técnicos clave

### Backend en `render/server.cjs`
- **Puerto y host dinámicos:** usa `process.env.PORT || 3000` y escucha en `0.0.0.0` (requisito obligatorio de Render).
- **CORS explícito:** permite peticiones desde `https://cash-bank-app.vercel.app`, despliegues preview `https://cash-bank-*.vercel.app`, `localhost`/`127.0.0.1` y cualquier dominio adicional configurado en la variable de entorno `ALLOWED_ORIGIN`.
- **Health checks:** expone `GET /` y `GET /health` respondiendo HTTP `200` con `{ "status": "ok", "service": "cash-bank-api" }`.
- **Seguridad preservada:** mantiene intactos todos los endpoints (`/auth/recovery/question`, `/auth/recovery/verify`, `/auth/recovery/reset`, `/auth/password/change`, validación de `POST /users`, bloqueo de `PUT`/`PATCH` directo a credenciales, bloqueo de `/db` y ocultamiento de `securityAnswer`/`securityAnswerHash`).

### Frontend en `src/config/config.js`
```js
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", ""]);
const PRODUCTION_API_URL = "https://cash-bank-api.onrender.com";

export const API_URL =
  typeof window !== "undefined" && !LOCAL_HOSTS.has(window.location.hostname)
    ? PRODUCTION_API_URL
    : "http://localhost:3000";
```
- En tu computador (`localhost` o `127.0.0.1`) sigue usando `http://localhost:3000` sin afectar el flujo local.
- En producción (`https://cash-bank-app.vercel.app`) apunta automáticamente a la URL del backend en Render.

---

## 4. Configuración en Render y Vercel

### A. Servicio Backend en Render
El servicio **`cash-bank-api`** quedó creado en Render:
- **URL pública de la API:** `https://cash-bank-api.onrender.com`
- **Panel de Render:** `https://dashboard.render.com/web/srv-dchk0eijnfac73b5cj60`

Configuración aplicada (también definida en `render.yaml`):

1. **Opción rápida (Blueprint con `render.yaml`):**
   - **New + → Blueprint** → selecciona el repositorio **`Esteban007-sys/Cash-Bank`** (rama **`develop`**).
   - Render detectará `render.yaml` automáticamente y creará el servicio **`cash-bank-api`**.
2. **Configuración del Web Service:**
   - **Repositorio:** `Esteban007-sys/Cash-Bank`
   - **Branch:** `develop`
   - **Root Directory:** `render`
   - **Runtime:** `Node`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/health`
   - **Instance Type:** `Free`
   - **Environment Variables:**
     - `NODE_ENV` = `production`
     - `ALLOWED_ORIGIN` = `https://cash-bank-app.vercel.app`
   - **Auto-Deploy:** activado en cada push a `develop`.

### B. Proyecto Frontend en Vercel
- **Proyecto:** `cash-bank` (`https://cash-bank-app.vercel.app/`)
- **Repositorio conectado:** `Esteban007-sys/Cash-Bank`
- **Production Branch:** **`develop`** (en *Settings → Git → Production Branch*) para que el sitio en producción publique los cambios de `develop` mientras `main` permanece limpio.

---

## 5. Verificación y notas del plan gratuito

### Cómo probar que todo funciona
1. Abre `https://<tu-servicio>.onrender.com/health` → debe responder `{"status":"ok","service":"cash-bank-api",...}`.
2. Abre `https://cash-bank-app.vercel.app/` → carga la landing sin errores `404`.
3. Prueba `registro.html` y `login.html` → SweetAlert2 carga desde CDN (`200 OK`) y las peticiones se envían a Render.

### Limitaciones del plan gratuito de Render
- **Arranque en frío (*cold start*):** si el backend pasa ~15 minutos sin recibir peticiones, Render lo suspende y la siguiente petición puede tardar entre **30 y 50 segundos** en responder mientras despierta.
- **Disco efímero:** `json-server` guarda cambios en `render/db.json`. En el plan gratuito de Render, cada vez que el servicio se reinicia o se redespliega, `db.json` vuelve a su estado inicial del repositorio. Para persistencia definitiva en producción, se recomienda migrar a una base de datos gestionada (PostgreSQL/Supabase/MongoDB Atlas).
