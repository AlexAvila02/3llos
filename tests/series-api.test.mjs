import test from 'node:test';
import assert from 'node:assert/strict';

import * as seriesIndex from '../functions/api/series/index.js';
import * as seriesRegister from '../functions/api/series/register.js';
import * as seriesLogin from '../functions/api/series/login.js';
import * as seriesLogout from '../functions/api/series/logout.js';
import * as seriesUser from '../functions/api/series/[username].js';
import * as seriesCompare from '../functions/api/series/compare.js';

/**
 * Crea un mock en memoria compatible con la API de Cloudflare KV usada por _series-store.js.
 */
function createMemoryKv() {
  const store = new Map();
  return {
    async get(key, type) {
      const entry = store.get(key);
      if (!entry) return null;
      return type === 'json' ? JSON.parse(entry.value) : entry.value;
    },
    async put(key, value, options = {}) {
      store.set(key, {
        value: String(value),
        metadata: options.metadata || null
      });
    },
    async list({ prefix = '' } = {}) {
      const keys = [];
      for (const [name, entry] of store.entries()) {
        if (name.startsWith(prefix)) {
          keys.push({ name, metadata: entry.metadata });
        }
      }
      return { keys, list_complete: true };
    }
  };
}

function jsonRequest(url, method, body, headers = {}) {
  return new Request(url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...headers
    },
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
}

test('GET /api/series devuelve 503 cuando falta SERIES_KV', async () => {
  const res = await seriesIndex.onRequestGet({ env: {} });
  assert.equal(res.status, 503);
  const body = await res.json();
  assert.equal(body.code, 'KV_NOT_CONFIGURED');
});

test('GET /api/series/compare devuelve 503 sin KV y devuelve perfiles públicos completos con KV', async () => {
  const noKvRes = await seriesCompare.onRequestGet({ env: {} });
  assert.equal(noKvRes.status, 503);
  const noKvBody = await noKvRes.json();
  assert.equal(noKvBody.code, 'KV_NOT_CONFIGURED');

  const kv = createMemoryKv();
  const env = { SERIES_KV: kv };

  // Rechaza registrar el slug reservado 'compare'
  const reservedCompare = await seriesRegister.onRequestPost({
    env,
    request: jsonRequest('https://example.com/api/series/register', 'POST', {
      username: 'compare',
      pin: '1234'
    })
  });
  assert.equal(reservedCompare.status, 400);

  // Registrar 2 usuarios con series puntuadas
  await seriesRegister.onRequestPost({
    env,
    request: jsonRequest('https://example.com/api/series/register', 'POST', {
      username: 'Alex',
      pin: '1234',
      data: {
        seriesList: [
          {
            id: 's1',
            title: 'Andor',
            seasons: [
              { id: 't1', number: 1, episodes: [{ id: 'e1', number: 1, title: 'Kassa', score: 9 }] }
            ]
          }
        ]
      }
    })
  });

  await seriesRegister.onRequestPost({
    env,
    request: jsonRequest('https://example.com/api/series/register', 'POST', {
      username: 'Danilo',
      pin: '5678',
      data: {
        seriesList: [
          {
            id: 's2',
            title: 'Andor',
            seasons: [
              { id: 't2', number: 1, episodes: [{ id: 'e2', number: 1, title: '', score: 8.5 }] }
            ]
          }
        ]
      }
    })
  });

  const cmpRes = await seriesCompare.onRequestGet({ env });
  assert.equal(cmpRes.status, 200);
  const cmpBody = await cmpRes.json();
  assert.equal(cmpBody.profiles.length, 2);
  for (const p of cmpBody.profiles) {
    assert.ok(p.slug);
    assert.ok(p.displayName);
    assert.ok(p.summary);
    assert.ok(Array.isArray(p.data.seriesList));
    assert.equal(p.pinHash, undefined);
    assert.equal(p.pinSalt, undefined);
    assert.equal(p.sessions, undefined);
  }
});

test('Flujo completo de Series API: register, list, get, put, login y logout', async () => {
  const kv = createMemoryKv();
  const env = { SERIES_KV: kv };

  // 1. Listado inicial vacío
  const emptyListRes = await seriesIndex.onRequestGet({ env });
  assert.equal(emptyListRes.status, 200);
  assert.deepEqual(await emptyListRes.json(), { users: [] });

  // 2. Registro rechaza slug reservado y PIN corto
  const reservedRes = await seriesRegister.onRequestPost({
    env,
    request: jsonRequest('https://example.com/api/series/register', 'POST', {
      username: 'admin',
      pin: '1234'
    })
  });
  assert.equal(reservedRes.status, 400);

  const shortPinRes = await seriesRegister.onRequestPost({
    env,
    request: jsonRequest('https://example.com/api/series/register', 'POST', {
      username: 'Calipso',
      pin: '12'
    })
  });
  assert.equal(shortPinRes.status, 400);

  // 3. Registro válido devuelve 201 + token + perfil público
  const regRes = await seriesRegister.onRequestPost({
    env,
    request: jsonRequest('https://example.com/api/series/register', 'POST', {
      username: 'Calipso',
      pin: '1234'
    })
  });
  assert.equal(regRes.status, 201);
  const regBody = await regRes.json();
  assert.ok(regBody.token);
  assert.equal(regBody.profile.slug, 'calipso');
  assert.equal(regBody.profile.displayName, 'Calipso');
  assert.equal(regBody.profile.pinHash, undefined);
  assert.equal(regBody.profile.sessions, undefined);

  // 4. Registro duplicado devuelve 409
  const dupRes = await seriesRegister.onRequestPost({
    env,
    request: jsonRequest('https://example.com/api/series/register', 'POST', {
      username: 'Calipso',
      pin: '9999'
    })
  });
  assert.equal(dupRes.status, 409);

  // 5. GET público no expone pinHash ni sessions
  const getRes = await seriesUser.onRequestGet({
    env,
    params: { username: 'calipso' }
  });
  assert.equal(getRes.status, 200);
  const getBody = await getRes.json();
  assert.equal(getBody.profile.slug, 'calipso');
  assert.equal(getBody.profile.pinHash, undefined);
  assert.equal(getBody.profile.sessions, undefined);

  // 6. PUT rechaza sin token o con token inválido
  const unauthPut = await seriesUser.onRequestPut({
    env,
    params: { username: 'calipso' },
    request: jsonRequest('https://example.com/api/series/calipso', 'PUT', { data: { seriesList: [] } })
  });
  assert.equal(unauthPut.status, 401);

  const badTokenPut = await seriesUser.onRequestPut({
    env,
    params: { username: 'calipso' },
    request: jsonRequest(
      'https://example.com/api/series/calipso',
      'PUT',
      { data: { seriesList: [] } },
      { Authorization: 'Bearer token-falso' }
    )
  });
  assert.equal(badTokenPut.status, 401);

  // 7. PUT autorizado guarda cambios (incluyendo arcos, colores y nombre de temporada)
  const updatedPayload = {
    activeSeriesId: 's1',
    chartScope: 'seasons',
    episodeFilter: 'all',
    seriesList: [
      {
        id: 's1',
        title: 'Arcane',
        finalScore: '9,25',
        extraScores: {
          soundtrack: '9,8',
          openings: [
            { number: 2, score: '8,75' },
            { number: 1, score: 9.5 }
          ],
          animation: '10'
        },
        activeSeasonId: 't1',
        selectedSeasonIds: ['t1'],
        seasons: [
          {
            id: 't1',
            number: 1,
            name: 'Acto I',
            color: '#f472b6',
            finalScore: '9,1',
            extraScores: { soundtrack: 9.5, opening: '9,25', animation: 15 },
            arcs: [
              { id: 'arc-1', name: 'Piltover y Zaun', color: '#38bdf8' }
            ],
            episodes: [
              { id: 'e1', number: 1, title: 'Piloto', score: 9.5, arcId: 'arc-1' },
              { id: 'e2', number: 2, title: 'Segundo', score: 8.5, arcId: 'arc-fantasma' }
            ]
          }
        ]
      }
    ]
  };
  const validPut = await seriesUser.onRequestPut({
    env,
    params: { username: 'calipso' },
    request: jsonRequest(
      'https://example.com/api/series/calipso',
      'PUT',
      { data: updatedPayload },
      { Authorization: `Bearer ${regBody.token}` }
    )
  });
  assert.equal(validPut.status, 200);
  const putBody = await validPut.json();
  assert.equal(putBody.ok, true);
  assert.equal(putBody.summary.topSeriesTitle, 'Arcane');
  assert.equal(putBody.summary.avgScore, 9);

  const afterPutGet = await seriesUser.onRequestGet({
    env,
    params: { username: 'calipso' }
  });
  const afterPutBody = await afterPutGet.json();
  const savedSeries = afterPutBody.profile.data.seriesList[0];
  const savedSeason = savedSeries.seasons[0];
  assert.equal(afterPutBody.profile.data.chartScope, 'seasons');
  assert.deepEqual(savedSeries.selectedSeasonIds, ['t1']);
  assert.equal(savedSeries.finalScore, 9.25);
  assert.deepEqual(savedSeries.extraScores, {
    soundtrack: 9.8,
    opening: 9.5,
    openings: [
      { number: 1, score: 9.5 },
      { number: 2, score: 8.75 }
    ],
    animation: 10
  });
  assert.equal(savedSeason.finalScore, 9.1);
  assert.deepEqual(savedSeason.extraScores, {
    soundtrack: 9.5,
    opening: 9.25,
    openings: [{ number: 1, score: 9.25 }],
    animation: 10
  });
  assert.equal(savedSeason.name, 'Acto I');
  assert.equal(savedSeason.color, '#f472b6');
  assert.equal(savedSeason.arcs.length, 1);
  assert.equal(savedSeason.episodes[0].arcId, 'arc-1');
  assert.equal(savedSeason.episodes[1].arcId, null);

  // 8. Login rechaza PIN incorrecto y emite token válido con PIN correcto
  const badLogin = await seriesLogin.onRequestPost({
    env,
    request: jsonRequest('https://example.com/api/series/login', 'POST', {
      username: 'calipso',
      pin: '0000'
    })
  });
  assert.equal(badLogin.status, 401);

  const okLogin = await seriesLogin.onRequestPost({
    env,
    request: jsonRequest('https://example.com/api/series/login', 'POST', {
      username: 'calipso',
      pin: '1234'
    })
  });
  assert.equal(okLogin.status, 200);
  const loginBody = await okLogin.json();
  assert.ok(loginBody.token);
  assert.notEqual(loginBody.token, regBody.token);

  // 9. Logout revoca solo ese token y un PUT posterior con ese token devuelve 401
  const logoutRes = await seriesLogout.onRequestPost({
    env,
    request: jsonRequest(
      'https://example.com/api/series/logout',
      'POST',
      { slug: 'calipso' },
      { Authorization: `Bearer ${loginBody.token}` }
    )
  });
  assert.equal(logoutRes.status, 200);

  const afterLogoutPut = await seriesUser.onRequestPut({
    env,
    params: { username: 'calipso' },
    request: jsonRequest(
      'https://example.com/api/series/calipso',
      'PUT',
      { data: updatedPayload },
      { Authorization: `Bearer ${loginBody.token}` }
    )
  });
  assert.equal(afterLogoutPut.status, 401);
});

test('Series API persiste y resume juegos por aspectos y por avance junto a series', async () => {
  const kv = createMemoryKv();
  const env = { SERIES_KV: kv };

  const regRes = await seriesRegister.onRequestPost({
    env,
    request: jsonRequest('https://example.com/api/series/register', 'POST', {
      username: 'GamerAlex',
      pin: '1234',
      data: {
        seriesList: [
          {
            id: 's-1',
            mediaType: 'series',
            ratingMode: 'progress',
            title: 'Andor',
            seasons: [{ id: 't1', number: 1, episodes: [{ id: 'e1', number: 1, score: 9 }] }]
          },
          {
            id: 'g-1',
            mediaType: 'game',
            ratingMode: 'aspects',
            title: 'Hollow Knight',
            finalScore: '9,8',
            seasons: [
              {
                id: 'eval1',
                number: 1,
                name: 'Juego base',
                episodes: [
                  { id: 'ge1', number: 1, title: 'Jugabilidad', score: 9.8 },
                  { id: 'ge2', number: 2, title: 'Audio', score: 9.6 }
                ]
              }
            ]
          },
          {
            id: 'g-2',
            mediaType: 'game',
            ratingMode: 'invalido',
            title: 'TLOU',
            seasons: [{ id: 'p1', number: 1, episodes: [{ id: 'gp1', number: 1, score: 9.2 }] }]
          }
        ]
      }
    })
  });

  assert.equal(regRes.status, 201);
  const regBody = await regRes.json();
  assert.equal(regBody.profile.summary.seriesCount, 3);
  assert.equal(regBody.profile.summary.onlySeriesCount, 1);
  assert.equal(regBody.profile.summary.gamesCount, 2);
  assert.equal(regBody.profile.summary.topSeriesTitle, 'Hollow Knight');
  assert.equal(regBody.profile.summary.topSeriesMediaType, 'game');
  assert.equal(regBody.profile.data.seriesList[1].mediaType, 'game');
  assert.equal(regBody.profile.data.seriesList[1].ratingMode, 'aspects');
  assert.equal(regBody.profile.data.seriesList[2].mediaType, 'game');
  assert.equal(regBody.profile.data.seriesList[2].ratingMode, 'progress');
});
