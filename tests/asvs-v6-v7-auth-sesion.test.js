'use strict';
/**
 * ASVS v5.0.0 — V6 (Autenticación) y V7 (Gestión de sesión) (capítulos).
 * Requisito aplicado: una operación protegida exige sesión válida; la sesión
 * se establece al autenticar y se INVALIDA al cerrarla.
 *
 * Política de sesión del proyecto (ver src/app.js):
 *  - Cookie httpOnly, sameSite=lax, (secure en QA/prod), rolling, TTL 30 min.
 *  - Al autenticar se regenera el id de sesión (anti session-fixation).
 *  - logout -> session.destroy() invalida la sesión en el store PostgreSQL.
 *
 * Caso: acceso a POST /comentarios ANTES, DURANTE y DESPUÉS de la sesión.
 */
const { nuevoAgente, login, obtenerCsrf } = require('./helpers/agent');
const db = require('./helpers/db');

const U = { email: 'sess' + db.TEST_EMAIL_DOMAIN, pass: 'Passw0rd!ss' };

beforeAll(async () => {
  await db.limpiar();
  await db.ensureRestaurantePrueba();
  await db.crearUsuarioPrueba('Sess User', U.email, U.pass, 'user');
});
afterAll(async () => { await db.limpiar(); await db.cerrar(); });

test('antes de iniciar sesión: operación protegida 401', async () => {
  const ag = nuevoAgente();
  const csrf = await obtenerCsrf(ag);
  const res = await ag.post('/comentarios')
    .set('Accept', 'application/json').set('X-CSRF-Token', csrf)
    .send({ comentario: 'sin sesión', restauranteId: db.TEST_REST_ID });
  expect(res.status).toBe(401);
  expect(res.body.error).toBe('no_autenticado');
});

test('durante la sesión: la misma operación 201; tras cerrar sesión: 401', async () => {
  const ag = nuevoAgente();
  const loginRes = await login(ag, U.email, U.pass);
  expect(loginRes.status).toBe(200);

  // DURANTE la sesión
  let csrf = await obtenerCsrf(ag);
  const ok = await ag.post('/comentarios')
    .set('Accept', 'application/json').set('X-CSRF-Token', csrf)
    .send({ comentario: 'con sesión', restauranteId: db.TEST_REST_ID });
  expect(ok.status).toBe(201);

  // Cerrar sesión (invalida la sesión en el store)
  csrf = await obtenerCsrf(ag);
  const out = await ag.post('/auth/logout')
    .set('Accept', 'application/json').set('X-CSRF-Token', csrf);
  expect(out.status).toBe(200);

  // DESPUÉS de cerrar sesión: vuelve a estar protegida
  csrf = await obtenerCsrf(ag);
  const after = await ag.post('/comentarios')
    .set('Accept', 'application/json').set('X-CSRF-Token', csrf)
    .send({ comentario: 'post-logout', restauranteId: db.TEST_REST_ID });
  expect(after.status).toBe(401);
});
