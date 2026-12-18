// URL base compartida por los módulos de src/api/.
// En desarrollo local usa http://localhost:3000; en producción (Vercel) apunta al backend desplegado en Oracle Cloud.
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", ""]);
const PRODUCTION_API_URL = "https://cash-bank-api.129-38-93-37.sslip.io";

export const API_URL =
  typeof window !== "undefined" && !LOCAL_HOSTS.has(window.location.hostname)
    ? PRODUCTION_API_URL
    : "http://localhost:3000";
