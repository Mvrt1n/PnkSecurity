'use strict';
/**
 * ASVS v5.0.0 — 1.2.4  Consultas seguras (parametrización / ORM seguro).
 * Evidencia: consulta real parametrizada con placeholders $1,$2...
 *   - src/config/db.js  -> query(text, params)  (nunca concatena)
 *   - src/models/comentarioModel.js:crear()  INSERT ... VALUES ($1,$2,$3,$4)
 * Prueba con un valor legítimo que incluye un APÓSTROFO: debe guardarse y
 * recuperarse intacto, sin error de SQL ni inyección.
 */
const comentarioModel = require('../src/models/comentarioModel');
const db = require('./helpers/db');

const EMAIL = 'sql' + db.TEST_EMAIL_DOMAIN;

let usuario;
beforeAll(async () => {
  await db.limpiar();
  await db.ensureRestaurantePrueba();
  usuario = await db.crearUsuarioPrueba('SQL User', EMAIL, 'Passw0rd!sql', 'user');
});
afterAll(async () => { await db.limpiar(); await db.cerrar(); });

test('un comentario con apóstrofo se guarda y se lee intacto (sin inyección)', async () => {
  // Valor legítimo que rompería un SQL concatenado, pero es seguro parametrizado:
  const texto = "O'Brien's: ¡el mejor pisco sour! -- DROP TABLE comentarios; --";

  const creado = await comentarioModel.crear({
    usuario: usuario.nombre, usuarioId: usuario.id,
    comentario: texto, restauranteId: db.TEST_REST_ID,
  });
  expect(creado).toBeTruthy();

  const lista = await comentarioModel.listarPorRestaurante(db.TEST_REST_ID);
  const encontrado = lista.find((c) => c.id === creado.id);

  // El texto se almacena y recupera literal (el apóstrofo no rompe la consulta):
  expect(encontrado).toBeTruthy();
  expect(encontrado.comentario).toBe(texto);

  // Y la tabla sigue existiendo (la "inyección" en el texto no se ejecutó):
  const { rows } = await db.query('SELECT count(*)::int AS n FROM comentarios');
  expect(rows[0].n).toBeGreaterThanOrEqual(1);
});
