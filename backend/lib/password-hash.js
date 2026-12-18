// Módulo independiente de hashing de contraseñas implementado 100% desde cero (sin librerías externas ni acoplamiento visual).
// Implementa codificación UTF-8, SHA-256 (FIPS 180-4), estiramiento iterativo con salt y comparación en tiempo constante.

const HASH_PREFIX = 'cbh1';
const DEFAULT_ITERATIONS = 2000;
const MIN_ITERATIONS = 100;
const MAX_ITERATIONS = 100000;
const SALT_BYTES = 16;

// Constantes iniciales de SHA-256 (primeros 32 bits de la parte fraccionaria de las raíces cuadradas de los primeros 8 primos).
const SHA256_INIT = Object.freeze([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
  0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
]);

// 64 constantes de ronda de SHA-256 (primeros 32 bits de la parte fraccionaria de las raíces cúbicas de los primeros 64 primos).
const SHA256_K = Object.freeze([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rightRotate(value, bits) {
  return (value >>> bits) | (value << (32 - bits));
}

/**
 * Codifica una cadena JS (UTF-16) a bytes UTF-8 desde cero.
 * @param {string} text
 * @returns {Uint8Array}
 */
function encodeUtf8(text) {
  const bytes = [];
  for (let i = 0; i < text.length; i++) {
    let codePoint = text.charCodeAt(i);

    // Manejo de pares sustitutos (emojis / caracteres fuera del BMP)
    if (codePoint >= 0xd800 && codePoint <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        codePoint = ((codePoint - 0xd800) << 10) + (next - 0xdc00) + 0x10000;
        i++;
      }
    }

    if (codePoint <= 0x7f) {
      bytes.push(codePoint);
    } else if (codePoint <= 0x7ff) {
      bytes.push(0xc0 | (codePoint >> 6));
      bytes.push(0x80 | (codePoint & 0x3f));
    } else if (codePoint <= 0xffff) {
      bytes.push(0xe0 | (codePoint >> 12));
      bytes.push(0x80 | ((codePoint >> 6) & 0x3f));
      bytes.push(0x80 | (codePoint & 0x3f));
    } else {
      bytes.push(0xf0 | (codePoint >> 18));
      bytes.push(0x80 | ((codePoint >> 12) & 0x3f));
      bytes.push(0x80 | ((codePoint >> 6) & 0x3f));
      bytes.push(0x80 | (codePoint & 0x3f));
    }
  }
  return new Uint8Array(bytes);
}

function bytesToHex(bytes) {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

/**
 * Calcula el resumen SHA-256 de un arreglo de bytes desde cero (FIPS 180-4).
 * @param {Uint8Array} inputBytes
 * @returns {Uint8Array} 32 bytes de hash
 */
function sha256Bytes(inputBytes) {
  const msgLen = inputBytes.length;
  const bitLenHi = Math.floor((msgLen * 8) / 0x100000000);
  const bitLenLo = (msgLen * 8) >>> 0;

  // Relleno: 1 bit (0x80) + ceros hasta múltiplo de 64 bytes dejando 8 bytes finales para la longitud.
  const paddedLen = Math.ceil((msgLen + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(inputBytes);
  padded[msgLen] = 0x80;

  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, bitLenHi, false);
  view.setUint32(paddedLen - 4, bitLenLo, false);

  let h0 = SHA256_INIT[0];
  let h1 = SHA256_INIT[1];
  let h2 = SHA256_INIT[2];
  let h3 = SHA256_INIT[3];
  let h4 = SHA256_INIT[4];
  let h5 = SHA256_INIT[5];
  let h6 = SHA256_INIT[6];
  let h7 = SHA256_INIT[7];

  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }

    for (let i = 16; i < 64; i++) {
      const s0 = rightRotate(w[i - 15], 7) ^ rightRotate(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rightRotate(w[i - 2], 17) ^ rightRotate(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, h0, false);
  outView.setUint32(4, h1, false);
  outView.setUint32(8, h2, false);
  outView.setUint32(12, h3, false);
  outView.setUint32(16, h4, false);
  outView.setUint32(20, h5, false);
  outView.setUint32(24, h6, false);
  outView.setUint32(28, h7, false);
  return out;
}

/**
 * Calcula el hash SHA-256 en hexadecimal de una cadena de texto.
 * @param {string} text
 * @returns {string}
 */
export function sha256Hex(text) {
  if (typeof text !== 'string') {
    throw new TypeError('El texto a procesar debe ser una cadena.');
  }
  return bytesToHex(sha256Bytes(encodeUtf8(text)));
}

function concatBytes(first, second) {
  const combined = new Uint8Array(first.length + second.length);
  combined.set(first, 0);
  combined.set(second, first.length);
  return combined;
}

/**
 * Genera una salt aleatoria en hexadecimal sin librerías externas.
 * @param {number} [byteLength=16]
 * @returns {string}
 */
export function generateSalt(byteLength = SALT_BYTES) {
  const bytes = new Uint8Array(byteLength);
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
    return bytesToHex(bytes);
  }

  const seed = `${Date.now()}:${Math.random()}:${Math.random()}:${byteLength}`;
  return sha256Hex(seed).slice(0, byteLength * 2);
}

/**
 * Compara dos cadenas en tiempo constante (XOR) para evitar filtraciones por tiempo de respuesta.
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
export function constantTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') {
    return false;
  }

  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;

  for (let i = 0; i < maxLen; i++) {
    const charA = i < a.length ? a.charCodeAt(i) : 0;
    const charB = i < b.length ? b.charCodeAt(i) : 0;
    diff |= charA ^ charB;
  }

  return diff === 0;
}

/**
 * Comprueba si una cadena ya corresponde al formato de hash almacenado (`cbh1$<iter>$<salt>$<digest>`).
 * @param {unknown} value
 * @returns {boolean}
 */
export function isPasswordHash(value) {
  if (typeof value !== 'string') return false;
  const parts = value.split('$');
  if (parts.length !== 4) return false;

  const [prefix, iterStr, saltHex, digestHex] = parts;
  const iterations = Number(iterStr);

  return (
    prefix === HASH_PREFIX &&
    Number.isInteger(iterations) &&
    iterations >= MIN_ITERATIONS &&
    iterations <= MAX_ITERATIONS &&
    /^[0-9a-f]{16,128}$/i.test(saltHex) &&
    /^[0-9a-f]{64}$/i.test(digestHex)
  );
}

/**
 * Genera el hash seguro de una contraseña usando salt e iteraciones de SHA-256 desde cero.
 * Formato resultante: `cbh1$<iterations>$<saltHex>$<digestHex>`
 *
 * @param {string} plainPassword
 * @param {{ salt?: string, iterations?: number }} [options]
 * @returns {string}
 */
export function hashPassword(plainPassword, options = {}) {
  if (typeof plainPassword !== 'string' || plainPassword.length === 0) {
    throw new Error('La contraseña debe ser una cadena de texto no vacía.');
  }

  const iterations = options.iterations ?? DEFAULT_ITERATIONS;
  if (!Number.isInteger(iterations) || iterations < MIN_ITERATIONS || iterations > MAX_ITERATIONS) {
    throw new Error(`El número de iteraciones debe estar entre ${MIN_ITERATIONS} y ${MAX_ITERATIONS}.`);
  }

  const saltHex =
    typeof options.salt === 'string' && /^[0-9a-f]{16,128}$/i.test(options.salt)
      ? options.salt.toLowerCase()
      : generateSalt(SALT_BYTES);

  const passwordBytes = encodeUtf8(plainPassword);
  const saltBytes = encodeUtf8(saltHex);

  let digest = sha256Bytes(concatBytes(saltBytes, passwordBytes));
  for (let i = 1; i < iterations; i++) {
    digest = sha256Bytes(concatBytes(digest, concatBytes(saltBytes, passwordBytes)));
  }

  return `${HASH_PREFIX}$${iterations}$${saltHex}$${bytesToHex(digest)}`;
}

/**
 * Recibe una contraseña en texto plano y un hash almacenado, genera el nuevo hash
 * con la misma salt/iteraciones y compara ambos hashes internamente en tiempo constante.
 *
 * @param {string} plainPassword
 * @param {string} storedHash
 * @returns {boolean}
 */
export function comparePasswordHash(plainPassword, storedHash) {
  if (typeof plainPassword !== 'string' || plainPassword.length === 0) {
    return false;
  }
  if (!isPasswordHash(storedHash)) {
    return false;
  }

  const [, iterStr, saltHex] = storedHash.split('$');
  const iterations = Number(iterStr);
  const candidateHash = hashPassword(plainPassword, { salt: saltHex, iterations });

  return constantTimeEqual(candidateHash, storedHash);
}
