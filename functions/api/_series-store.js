/**
 * Capa compartida de almacenamiento en Cloudflare KV y respuestas HTTP
 * para los perfiles del Series Tracker (/api/series/*).
 * Re-exporta utilidades de autenticación (_series-auth.js) y datos (_series-data.js).
 */
import { computeProfileSummary, toPublicUserPayload } from './_series-data.js';

export * from './_series-auth.js';
export * from './_series-data.js';

export const SERIES_CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization'
};

export const MAX_BODY_BYTES = 512 * 1024;

const textEncoder = new TextEncoder();

/**
 * Construye una respuesta JSON con cabeceras CORS y sin caché.
 */
export function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...SERIES_CORS_HEADERS,
      ...extraHeaders
    }
  });
}

/**
 * Responde a solicitudes preflight OPTIONS.
 */
export function optionsResponse() {
  return new Response(null, {
    status: 204,
    headers: SERIES_CORS_HEADERS
  });
}

/**
 * Obtiene el binding KV configurado en Cloudflare Pages.
 */
export function getSeriesKv(env) {
  return env?.SERIES_KV || null;
}

/**
 * Respuesta estándar cuando falta configurar el namespace SERIES_KV.
 */
export function kvMissingResponse() {
  return jsonResponse(
    {
      error: 'Base de datos KV no configurada (falta el binding SERIES_KV en Cloudflare Pages).',
      code: 'KV_NOT_CONFIGURED'
    },
    503
  );
}

/**
 * Clave de almacenamiento en KV para un usuario.
 */
export function userKvKey(slug) {
  return `user:${slug}`;
}

/**
 * Lee y parsea el cuerpo JSON de la petición respetando el límite de tamaño.
 */
export async function readJsonBody(request) {
  const contentLength = Number(request.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return { ok: false, status: 413, error: 'El contenido enviado supera el tamaño máximo permitido.' };
  }

  let rawText = '';
  try {
    rawText = await request.text();
  } catch {
    return { ok: false, status: 400, error: 'No se pudo leer el cuerpo de la solicitud.' };
  }

  if (textEncoder.encode(rawText).byteLength > MAX_BODY_BYTES) {
    return { ok: false, status: 413, error: 'El contenido enviado supera el tamaño máximo permitido.' };
  }

  if (!rawText.trim()) {
    return { ok: true, body: {} };
  }

  try {
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, status: 400, error: 'El JSON debe ser un objeto válido.' };
    }
    return { ok: true, body: parsed };
  } catch {
    return { ok: false, status: 400, error: 'JSON inválido en la solicitud.' };
  }
}

/**
 * Guarda el registro completo en Cloudflare KV junto con su resumen en metadata.
 */
export async function saveUserRecord(kv, record) {
  const summary = computeProfileSummary(
    record.slug,
    record.displayName,
    record.data,
    record.createdAt,
    record.updatedAt
  );
  await kv.put(userKvKey(record.slug), JSON.stringify(record), {
    metadata: summary
  });
  return summary;
}

/**
 * Obtiene el registro completo de un usuario por slug.
 */
export async function getUserRecord(kv, slug) {
  if (!slug) return null;
  return kv.get(userKvKey(slug), 'json');
}

/**
 * Lista todos los perfiles guardados usando los metadatos de KV ordenados por última actualización.
 */
export async function listAllProfiles(kv) {
  const profiles = [];
  let cursor;
  let listComplete = false;

  while (!listComplete) {
    const page = await kv.list({ prefix: 'user:', cursor });
    const keys = Array.isArray(page?.keys) ? page.keys : [];

    for (const keyEntry of keys) {
      if (keyEntry.metadata && typeof keyEntry.metadata === 'object' && keyEntry.metadata.slug) {
        profiles.push(keyEntry.metadata);
      } else if (typeof keyEntry.name === 'string' && keyEntry.name.startsWith('user:')) {
        const slug = keyEntry.name.slice('user:'.length);
        const record = await getUserRecord(kv, slug);
        if (record) {
          profiles.push(
            computeProfileSummary(
              record.slug,
              record.displayName,
              record.data,
              record.createdAt,
              record.updatedAt
            )
          );
        }
      }
    }

    listComplete = Boolean(page?.list_complete);
    cursor = page?.cursor;
    if (!cursor && !listComplete) break;
  }

  profiles.sort((a, b) => {
    const ta = a?.updatedAt ? new Date(a.updatedAt).getTime() : 0;
    const tb = b?.updatedAt ? new Date(b.updatedAt).getTime() : 0;
    return tb - ta;
  });

  return profiles;
}

/**
 * Obtiene todos los perfiles públicos completos (incluyendo sus series) para el comparador.
 * Nunca expone credenciales ni tokens de sesión.
 */
export async function listAllPublicProfiles(kv) {
  const userKeys = [];
  let cursor;
  let listComplete = false;

  while (!listComplete) {
    const page = await kv.list({ prefix: 'user:', cursor });
    const keys = Array.isArray(page?.keys) ? page.keys : [];
    for (const keyEntry of keys) {
      if (typeof keyEntry.name === 'string' && keyEntry.name.startsWith('user:')) {
        userKeys.push(keyEntry.name);
      }
    }
    listComplete = Boolean(page?.list_complete);
    cursor = page?.cursor;
    if (!cursor && !listComplete) break;
  }

  const profiles = [];
  const BATCH_SIZE = 15;
  for (let i = 0; i < userKeys.length; i += BATCH_SIZE) {
    const chunk = userKeys.slice(i, i + BATCH_SIZE);
    const records = await Promise.all(chunk.map((key) => kv.get(key, 'json')));
    for (const record of records) {
      if (record && record.slug) {
        profiles.push(toPublicUserPayload(record));
      }
    }
  }

  profiles.sort((a, b) => {
    const ta = a?.updatedAt ? new Date(a.updatedAt).getTime() : 0;
    const tb = b?.updatedAt ? new Date(b.updatedAt).getTime() : 0;
    return tb - ta;
  });

  return profiles;
}
