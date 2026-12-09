/**
 * Autenticación, validación de usuarios/PIN y criptografía de sesiones (PBKDF2 / SHA-256)
 * para los endpoints del Series Tracker (/api/series/*).
 */

export const RESERVED_SLUGS = new Set([
  'register',
  'login',
  'logout',
  'index',
  'users',
  'user',
  'profile',
  'profiles',
  'me',
  'admin',
  'api',
  'new',
  'create',
  'compare'
]);

export const MAX_SESSIONS_PER_USER = 10;
// Cloudflare Workers admite un máximo de 100.000 iteraciones en PBKDF2
export const PBKDF2_ITERATIONS = 100000;

const textEncoder = new TextEncoder();

/**
 * Normaliza y valida el nombre de usuario visible y su slug único.
 */
export function normalizeUsername(raw) {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'El nombre de usuario debe ser texto.' };
  }

  const displayName = raw.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();
  if (displayName.length < 2 || displayName.length > 24) {
    return { ok: false, error: 'El usuario debe tener entre 2 y 24 caracteres.' };
  }

  const slug = displayName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, 24)
    .replace(/[-_]+$/g, '');

  if (!/^[a-z0-9][a-z0-9_-]{1,23}$/.test(slug)) {
    return {
      ok: false,
      error: 'Usa al menos 2 letras o números válidos para el nombre de usuario.'
    };
  }

  if (RESERVED_SLUGS.has(slug)) {
    return { ok: false, error: 'Ese nombre de usuario está reservado. Elige otro.' };
  }

  return { ok: true, slug, displayName };
}

/**
 * Valida la clave o PIN corta del usuario (4 a 64 caracteres).
 */
export function validatePin(rawPin) {
  if (typeof rawPin !== 'string') {
    return { ok: false, error: 'La clave debe ser un texto válido.' };
  }
  const pin = rawPin.trim();
  if (pin.length < 4 || pin.length > 64) {
    return { ok: false, error: 'La clave o PIN debe tener entre 4 y 64 caracteres.' };
  }
  return { ok: true, pin };
}

function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex) {
  if (typeof hex !== 'string' || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) {
    return null;
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    out[i / 2] = parseInt(hex.slice(i, i + 2), 16);
  }
  return out;
}

/**
 * Comparación en tiempo constante para cadenas hexadecimales.
 */
export function timingSafeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length || a.length === 0) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Deriva un hash PBKDF2-SHA256 del PIN con salt aleatoria de 16 bytes.
 */
export async function hashPin(pin, existingSaltHex = null) {
  const saltBytes = existingSaltHex ? hexToBytes(existingSaltHex) : crypto.getRandomValues(new Uint8Array(16));
  if (!saltBytes) {
    throw new Error('Salt inválida para verificar el PIN.');
  }

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(pin),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256'
    },
    keyMaterial,
    256
  );

  return {
    saltHex: bytesToHex(saltBytes),
    hashHex: bytesToHex(new Uint8Array(derivedBits))
  };
}

/**
 * Verifica un PIN contra su salt y hash almacenados.
 */
export async function verifyPin(pin, saltHex, expectedHashHex) {
  if (!pin || !saltHex || !expectedHashHex) return false;
  try {
    const { hashHex } = await hashPin(pin, saltHex);
    return timingSafeEqualHex(hashHex, expectedHashHex);
  } catch {
    return false;
  }
}

/**
 * Genera un token aleatorio de sesión de 256 bits en hexadecimal.
 */
export function generateSessionToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

/**
 * Calcula el hash SHA-256 de un token de sesión para guardarlo en KV.
 */
export async function hashToken(token) {
  const digest = await crypto.subtle.digest('SHA-256', textEncoder.encode(token));
  return bytesToHex(new Uint8Array(digest));
}

/**
 * Extrae el token Bearer del header Authorization.
 */
export function extractBearerToken(request) {
  const auth = request.headers.get('Authorization') || request.headers.get('authorization') || '';
  const match = auth.match(/^Bearer\s+([^\s]+)$/i);
  return match ? match[1].trim() : null;
}

/**
 * Comprueba en tiempo constante si el token pertenece a alguna sesión activa del usuario.
 */
export async function isValidSession(userRecord, rawToken) {
  if (!userRecord || !rawToken || !Array.isArray(userRecord.sessions) || userRecord.sessions.length === 0) {
    return false;
  }
  const incomingHash = await hashToken(rawToken);
  let valid = false;
  for (const storedHash of userRecord.sessions) {
    if (timingSafeEqualHex(incomingHash, storedHash)) {
      valid = true;
    }
  }
  return valid;
}
