'use strict';
/**
 * ASVS v5.0.0 — V8  Autorización (capítulo).
 * Requisito aplicado: control de acceso a nivel de objeto (anti-IDOR, 8.x) y
 * control de acceso basado en función/rol.
 *
 * Casos:
 *  1) Dos cuentas del MISMO rol: A crea un comentario; B NO puede borrarlo (403)
 *     y el registro sigue existiendo (acceso a registro ajeno denegado).
 *  2) Acción reservada a OTRO rol: GET /api/admin/usuarios es 403 para 'user'
 *     y 200 para 'admin'.
 * Componente: src/models/comentarioModel.js:eliminarPropio (WHERE usuario_id)
 *             src/middlewares/auth.js:requireRole
 */
const { nuevoAgente, login, obtenerCsrf } = require('./helpers/agent');
const db = require('./helpers/db');

const A = { email: 'a' + db.TEST_EMAIL_DOMAIN, pass: 'Passw0rd!a' };
const B = { email: 'b' + db.TEST_EMAIL_DOMAIN, pass: 'Passw0rd!b' };
const ADMIN = { email: 'admin' + db.TEST_EMAIL_DOMAIN, pass: 'Passw0rd!adm' };

beforeAll(async () => {
  await db.limpiar();
  await db.ensureRestaurantePrueba();
  await db.crearUsuarioPrueba('Cuenta A', A.email, A.pass, 'user');
  await db.crearUsuarioPrueba('Cuenta B', B.email, B.pass, 'user');
  await db.crearUsuarioPrueba('Admin', ADMIN.email, ADMIN.pass, 'admin');
});
afterAll(async () => { await db.limpiar(); await db.cerrar(); });

test('IDOR: B no puede borrar el comentario de A (403) y el registro persiste', async () => {
  // A inicia sesión y crea un comentario
  const agA = nuevoAgente();
  await login(agA, A.email, A.pass);
  const csrfA = await obtenerCsrf(agA);
  const creado = await agA.post('/comentarios')
    .set('Accept', 'application/json').set('X-CSRF-Token', csrfA)
    .send({ comentario: 'Comentario de A', restauranteId: db.TEST_REST_ID });
  expect(creado.status).toBe(201);
  const idA = creado.body.comentario.id;

  // B (mismo rol) intenta borrar el comentario de A
  const agB = nuevoAgente();
  await login(agB, B.email, B.pass);
  const csrfB = await obtenerCsrf(agB);
  const del = await agB.delete('/comentarios/' + idA)
    .set('Accept', 'application/json').set('X-CSRF-Token', csrfB);

  expect(del.status).toBe(403);           // acceso al registro ajeno denegado
  const { rows } = await db.query('SELECT count(*)::int AS n FROM comentarios WHERE id = $1', [idA]);
  expect(rows[0].n).toBe(1);              // el comentario de A sigue existiendo

  // Y A sí puede borrar el suyo (acceso a registro propio permitido)
  const delOk = await agA.delete('/comentarios/' + idA)
    .set('Accept', 'application/json').set('X-CSRF-Token', csrfA);
  expect(delOk.status).toBe(200);
});

test('acción reservada a rol admin: 403 para user, 200 para admin', async () => {
  const agUser = nuevoAgente();
  await login(agUser, A.email, A.pass);
  const r1 = await agUser.get('/api/admin/usuarios').set('Accept', 'application/json');
  expect(r1.status).toBe(403);
  expect(r1.body.error).toBe('rol_insuficiente');

  const agAdmin = nuevoAgente();
  await login(agAdmin, ADMIN.email, ADMIN.pass);
  const r2 = await agAdmin.get('/api/admin/usuarios').set('Accept', 'application/json');
  expect(r2.status).toBe(200);
  expect(Array.isArray(r2.body.usuarios)).toBe(true);
});
