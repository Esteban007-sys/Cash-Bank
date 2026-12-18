# Despliegue Oficial de Cash Bank (Vercel + Oracle Cloud)

Este documento describe la arquitectura oficial en producción de **`Esteban007-sys/Cash-Bank`** (rama **`develop`**): frontend estático en **Vercel** y backend API (`json-server` + `/auth/*`) en **Oracle Cloud (OCI)**.

---

## 1. Arquitectura y URLs en producción

- **Frontend (Vercel):** `https://cash-bank-app.vercel.app/`
  - Desplegado desde la raíz del repositorio en la rama `develop`.
  - [vercel.json](./vercel.json) redirige `/` → `/landingpage.html`.
  - Las vistas HTML cargan SweetAlert2 y Animate.css desde jsDelivr CDN.
  - [src/config/config.js](./src/config/config.js) apunta automáticamente a `http://localhost:3000` en desarrollo local y a `https://cash-bank-api.129-38-93-37.sslip.io` en producción.

- **Backend (Oracle Cloud + Caddy HTTPS):** `https://cash-bank-api.129-38-93-37.sslip.io`
  - Corre en una VM Ubuntu 24.04 ARM64 (`129.38.93.37`) sin *cold starts* y con persistencia real en disco (`backend/db.json`).
  - **Directorio independiente:** `backend/`
    - `backend/package.json` (`"type": "module"`, dependencia `json-server@0.17.4`)
    - `backend/server.cjs` (puerto `3000`, `GET /`, `GET /health`, CORS para Vercel y endpoints `/auth/*`)
    - `backend/db.json` (almacén JSON de `users`, `accounts` y `transactions`)
    - `backend/lib/` (`password-hash.js`, `security-questions.js`, `validators.js`)

---

## 2. Configuración del servidor en Oracle Cloud

1. **Servicio `systemd` (`/etc/systemd/system/cash-bank-api.service`):**
   - `WorkingDirectory=/home/ubuntu/Cash-Bank/backend`
   - `ExecStart=/usr/bin/node /home/ubuntu/Cash-Bank/backend/server.cjs`
   - Variables de entorno: `NODE_ENV=production`, `PORT=3000`, `ALLOWED_ORIGIN=https://cash-bank-app.vercel.app`.
2. **HTTPS automático con Caddy (`/etc/caddy/Caddyfile`):**
   ```caddyfile
   cash-bank-api.129-38-93-37.sslip.io {
       reverse_proxy 127.0.0.1:3000
   }
   ```
3. **Puertos requeridos en OCI Security List e `iptables`:**
   - TCP `80` y TCP `443` (`0.0.0.0/0`) abiertos para emisión/renovación TLS y tráfico HTTPS de Vercel.

---

## 3. Operación y actualización del backend

```bash
cd /home/ubuntu/Cash-Bank
git pull origin develop
cd backend && npm install --omit=dev
sudo systemctl restart cash-bank-api
curl -fsS http://127.0.0.1:3000/health
```
