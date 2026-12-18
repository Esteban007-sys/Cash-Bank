const jsonServer = require('json-server');
const path = require('node:path');
const { randomBytes, createHash } = require('node:crypto');

const DEFAULT_ALLOWED_ORIGINS = [
  'https://cash-bank-app.vercel.app',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5500',
  'http://127.0.0.1:5500',
];

function getAllowedOrigins() {
  const extra = (process.env.ALLOWED_ORIGIN || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  return new Set([...DEFAULT_ALLOWED_ORIGINS, ...extra]);
}

function isOriginAllowed(origin, allowedOrigins) {
  if (!origin) return true;
  if (allowedOrigins.has('*') || allowedOrigins.has(origin)) return true;
  // Permite despliegues preview de cash-bank en Vercel.
  if (/^https:\/\/cash-bank(?:-[a-z0-9-]+)?\.vercel\.app$/i.test(origin)) return true;
  return false;
}

async function createApp({ database = path.join(__dirname, 'db.json'), now = Date.now } = {}) {
  const { hashPassword, comparePasswordHash, isPasswordHash } = await import('./lib/password-hash.js');
  const { SECURITY_QUESTIONS, normalizeSecurityAnswer, validateSecurityFields } = await import('./lib/security-questions.js');
  const { validatePassword, validateAge18 } = await import('./lib/validators.js');

  const app = jsonServer.create();
  const router = jsonServer.router(database);
  const allowedOrigins = getAllowedOrigins();

  const grants = new Map();
  const attempts = new Map();
  const ttl = 5 * 60 * 1000;
  const tokenKey = (token) => createHash('sha256').update(token).digest('hex');
  const error = (res, status, message, fields) => res.status(status).json({ message, ...(fields ? { fields } : {}) });
  const findUser = (document) => router.db.get('users').find((user) => String(user.document) === String(document).trim()).value();
  const validDocument = (document) => typeof document === 'string' && /^\d{6,20}$/.test(document.trim());

  // CORS explícito para el frontend desplegado en Vercel y pruebas locales.
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && isOriginAllowed(origin, allowedOrigins)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
    }
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  // Endpoints de estado para health check del servicio.
  app.get('/', (req, res) => {
    res.json({ status: 'ok', service: 'cash-bank-api' });
  });
  app.get('/health', (req, res) => {
    res.json({ status: 'ok', service: 'cash-bank-api', timestamp: new Date().toISOString() });
  });

  app.use(jsonServer.defaults({ logger: false, noCors: true }));
  app.use(jsonServer.bodyParser);

  app.use((req, res, next) => {
    if (req.get('X-HTTP-Method-Override')) return error(res, 403, 'No se permite sobrescribir el método HTTP.');
    next();
  });

  app.use('/auth', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  app.post('/auth/recovery/question', (req, res) => {
    if (!validDocument(req.body.document)) return error(res, 400, 'Ingresa una cédula válida.');
    const user = findUser(req.body.document);
    const question = SECURITY_QUESTIONS.find((item) => item.id === user?.securityQuestion);
    if (!user || !question || !user.securityAnswerHash || user.status !== 'active') {
      return error(res, 400, 'No pudimos iniciar la recuperación con estos datos.');
    }
    res.json({ securityQuestion: question.id, question: question.label });
  });

  app.post('/auth/recovery/verify', (req, res) => {
    const { document, securityQuestion, securityAnswer } = req.body;
    if (!validDocument(document) || Object.keys(validateSecurityFields(securityQuestion, securityAnswer)).length) {
      return error(res, 400, 'Revisa la cédula y tu respuesta de seguridad.');
    }
    const key = document.trim();
    for (const [id, item] of attempts) if (item.until <= now()) attempts.delete(id);
    for (const [id, grant] of grants) if (grant.expiresAt <= now()) grants.delete(id);
    const attempt = attempts.get(key) || { count: 0, until: now() + 15 * 60 * 1000 };
    if (attempt.count >= 5) return error(res, 429, 'Demasiados intentos. Inténtalo de nuevo en 15 minutos.');
    attempt.count++;
    attempts.set(key, attempt);
    const user = findUser(key);
    if (
      !user ||
      user.status !== 'active' ||
      user.securityQuestion !== securityQuestion ||
      !comparePasswordHash(normalizeSecurityAnswer(securityAnswer), user.securityAnswerHash)
    ) {
      return error(res, 400, 'La cédula o la respuesta de seguridad no son correctas.');
    }
    attempts.delete(key);
    for (const [id, grant] of grants) if (grant.userId === user.id) grants.delete(id);
    const resetToken = randomBytes(32).toString('hex');
    grants.set(tokenKey(resetToken), {
      userId: user.id,
      expiresAt: now() + ttl,
      password: user.password,
      answerHash: user.securityAnswerHash,
    });
    res.json({ resetToken, expiresIn: ttl / 1000 });
  });

  app.post('/auth/recovery/reset', (req, res) => {
    const { resetToken, newPassword, confirmPassword } = req.body;
    if (typeof resetToken !== 'string' || !/^[a-f0-9]{64}$/.test(resetToken)) {
      return error(res, 401, 'Verifica tu respuesta de seguridad nuevamente.');
    }
    const key = tokenKey(resetToken);
    const grant = grants.get(key);
    const user = grant && router.db.get('users').find({ id: grant.userId }).value();
    if (
      !grant ||
      grant.expiresAt <= now() ||
      !user ||
      user.status !== 'active' ||
      user.password !== grant.password ||
      user.securityAnswerHash !== grant.answerHash
    ) {
      grants.delete(key);
      return error(res, 401, 'El permiso venció o ya fue utilizado. Verifica tu respuesta nuevamente.');
    }
    const validation = validatePassword(newPassword);
    if (!validation.valid) return error(res, 400, validation.message);
    if (newPassword !== confirmPassword) return error(res, 400, 'Las contraseñas deben coincidir.');
    if (comparePasswordHash(newPassword, user.password)) {
      return error(res, 400, 'La nueva contraseña debe ser diferente de la anterior.');
    }
    const password = hashPassword(newPassword);
    try {
      router.db.get('users').find({ id: user.id }).assign({ password }).write();
    } catch {
      user.password = grant.password;
      return error(res, 500, 'No se pudo guardar la contraseña. Inténtalo nuevamente.');
    }
    grants.delete(key);
    res.json({ message: 'Tu contraseña se cambió correctamente.' });
  });

  app.post('/auth/password/change', (req, res) => {
    const { userId, currentPassword, newPassword, confirmPassword } = req.body;
    const user = router.db.get('users').find((item) => String(item.id) === String(userId)).value();
    if (!user || user.status !== 'active' || !comparePasswordHash(currentPassword, user.password)) {
      return error(res, 400, 'La contraseña actual no es correcta.', {
        currentPassword: 'La contraseña actual no es correcta.',
      });
    }
    const validation = validatePassword(newPassword);
    if (!validation.valid || newPassword !== confirmPassword || comparePasswordHash(newPassword, user.password)) {
      return error(res, 400, 'Revisa la nueva contraseña y su confirmación.');
    }
    router.db.get('users').find({ id: user.id }).assign({ password: hashPassword(newPassword) }).write();
    res.json({ message: 'Tu contraseña se cambió correctamente.' });
  });

  app.post('/users', (req, res, next) => {
    const fields = validateSecurityFields(req.body.securityQuestion, req.body.securityAnswer);
    const age = validateAge18(req.body.birthDate);
    if (!age.valid) fields.birthDate = age.message;
    if (!validDocument(req.body.document)) fields.document = 'Ingresa una cédula válida.';
    if (Object.keys(fields).length) return error(res, 400, 'Revisa los datos del registro.', fields);
    const users = router.db.get('users').value();
    if (users.some((user) => String(user.document) === req.body.document.trim())) {
      fields.document = 'Este documento ya está registrado.';
    }
    if (users.some((user) => String(user.email).trim().toLowerCase() === String(req.body.email).trim().toLowerCase())) {
      fields.email = 'Este correo ya está registrado.';
    }
    if (Object.keys(fields).length) return error(res, 409, 'Ya existe un usuario con estos datos.', fields);
    if (!isPasswordHash(req.body.password)) return error(res, 400, 'El formato de la contraseña no es válido.');
    const { name, fullName, document, birthDate, email, phone, city, address, password, securityQuestion } = req.body;
    req.body = {
      name,
      fullName,
      document: document.trim(),
      birthDate,
      email: String(email).trim().toLowerCase(),
      phone,
      city,
      address,
      password,
      status: 'active',
      securityQuestion,
      securityAnswerHash: hashPassword(normalizeSecurityAnswer(req.body.securityAnswer)),
    };
    next();
  });

  app.use('/users', (req, res, next) => {
    if (
      req.method === 'PUT' ||
      (req.method === 'PATCH' &&
        ['password', 'securityQuestion', 'securityAnswer', 'securityAnswerHash'].some((key) => Object.hasOwn(req.body, key)))
    ) {
      return error(res, 403, 'Usa el endpoint de verificación para cambiar tus credenciales.');
    }
    next();
  });

  // Bloquea consulta directa de toda la base de datos.
  app.use('/db', (req, res) => error(res, 403, 'No se permite consultar la base de datos completa.'));

  // Oculta respuestas de seguridad y sus hashes en cualquier respuesta CRUD.
  router.render = (req, res) =>
    res.jsonp(
      JSON.parse(
        JSON.stringify(res.locals.data, (key, value) =>
          ['securityAnswer', 'securityAnswerHash'].includes(key) ? undefined : value
        )
      )
    );

  app.use(router);
  return app;
}

if (require.main === module) {
  const PORT = Number(process.env.PORT) || 3000;
  const HOST = '0.0.0.0';
  createApp()
    .then((app) =>
      app.listen(PORT, HOST, () => {
        console.log(`Cash Bank API escuchando en http://${HOST}:${PORT}`);
      })
    )
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    });
}

module.exports = { createApp };
