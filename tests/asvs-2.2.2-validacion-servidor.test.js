'use strict';
/**
 * ASVS v5.0.0 — 2.2.2  Validación en el servidor.
 * Operación: POST /comentarios (crear comentario).
 * Caso: un valor permitido (longitud válida) y otro fuera de rango
 * (supera el máximo de 1000). Se comprueba que el dato rechazado NO se guardó.
 * Componente: src/routes/index.js (body().isLength) + src/middlewares/validate.js
 */
const { nuevoAgente, login } = require('./helpers/agent');
const { obtenerCsrf } = require('./helpers/agent');
const db = require('./helpers/db');

const EMAIL = 'val' + db.TEST_EMAIL_DOMAIN;
const PASS = 'Passw0rd!val';

beforeAll(async () => {
  await db.limpiar();
  await db.ensureRestaurantePrueba();
  await db.crearUsuarioPrueba('Val User', EMAIL, PASS, 'user');
});
afterAll(async () => { await db.limpiar(); await db.cerrar(); });

async function contarComentarios() {
  const { rows } = await db.query(
    'SELECT count(*)::int AS n FROM comentarios WHERE id_restaurante = $1', [db.TEST_REST_ID]);
  return rows[0].n;
}

test('acepta un valor permitido y lo guarda (201)', async () => {
  const ag = nuevoAgente();
  await login(ag, EMAIL, PASS);
  const csrf = await obtenerCsrf(ag);
  const antes = await contarComentarios();

  const res = await ag.post('/comentarios')
    .set('Accept', 'application/json').set('X-CSRF-Token', csrf)
    .send({ comentario: 'Excelente servicio', restauranteId: db.TEST_REST_ID });

  expect(res.status).toBe(201);
  expect(await contarComentarios()).toBe(antes + 1);
});

test('rechaza un valor fuera de rango (422) y NO lo guarda', async () => {
  const ag = nuevoAgente();
  await login(ag, EMAIL, PASS);
  const csrf = await obtenerCsrf(ag);
  const antes = await contarComentarios();

  const demasiadoLargo = 'x'.repeat(1001); // supera el máximo de 1000
  const res = await ag.post('/comentarios')
    .set('Accept', 'application/json').set('X-CSRF-Token', csrf)
    .send({ comentario: demasiadoLargo, restauranteId: db.TEST_REST_ID });

  expect(res.status).toBe(422);
  expect(res.body.error).toBe('validacion');
  // El dato rechazado no debe persistir:
  expect(await contarComentarios()).toBe(antes);
});
