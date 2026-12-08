import {
  getSeriesKv,
  jsonResponse,
  kvMissingResponse,
  listAllPublicProfiles,
  optionsResponse
} from '../_series-store.js';

export function onRequestOptions() {
  return optionsResponse();
}

/**
 * Devuelve todos los perfiles públicos con sus series para alimentar el comparador global.
 */
export async function onRequestGet(context) {
  const kv = getSeriesKv(context.env);
  if (!kv) {
    return kvMissingResponse();
  }

  try {
    const profiles = await listAllPublicProfiles(kv);
    return jsonResponse({ profiles }, 200);
  } catch (err) {
    return jsonResponse(
      { error: 'No se pudieron cargar las series para comparar.', details: err.message },
      500
    );
  }
}
