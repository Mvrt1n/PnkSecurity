'use strict';
/**
 * Utilidades de datos para la batería de pruebas de seguridad.
 * Usan el MISMO pool de la aplicación (rol pnk_app, solo DML), por lo que la
 * limpieza se hace con DELETE sobre filas marcadas como de prueba, nunca con
 * TRUNCATE ni DDL.
 */
const { query, pool } = require('../../src/config/db');
const { hashPassword } = require('../../src/services/securityService');

const TEST_EMAIL_DOMAIN = '@test.pnk';            // marca de cuentas de prueba
const TEST_REST_ID = 990001;                      // restaurante ficticio de prueba

/** Garantiza una dirección + restaurante de prueba con id fijo conocido. */
async function ensureRestaurantePrueba() {
  await query(
    `INSERT INTO direcciones (id, calle, numero, comuna, region)
     VALUES ($1, 'Calle Falsa', '123', 'La Serena', 'Coquimbo')
     ON CONFLICT (id) DO NOTHING`, [TEST_REST_ID]);
  await query(
    `INSERT INTO restautantes (id, rut, nombre, fono, email, direcciones_id)
     VALUES ($1, '11111111-1', 'Resto Prueba ASVS', '000', 'resto@test.pnk', $1)
     ON CONFLICT (id) DO NOTHING`, [TEST_REST_ID]);
  return TEST_REST_ID;
}

/** Crea una cuenta de prueba con rol dado y contraseña en claro conocida. */
async function crearUsuarioPrueba(nombre, email, password, rol = 'user') {
  const hash = await hashPassword(password);
  const { rows } = await query(
    `INSERT INTO usuarios (nombre, email, password, estado, rol)
     VALUES ($1, $2, $3, '1', $4)
     ON CONFLICT (email) DO UPDATE SET password = EXCLUDED.password, rol = EXCLUDED.rol
     RETURNING id, nombre, email, rol`,
    [nombre, email.toLowerCase(), hash, rol]);
  return rows[0];
}

/** Borra todo el dato de prueba creado por la batería (orden por FKs). */
async function limpiar() {
  await query(`DELETE FROM comentarios WHERE id_restaurante = $1`, [TEST_REST_ID]);
  await query(`DELETE FROM comentarios WHERE usuario_id IN (SELECT id FROM usuarios WHERE email LIKE $1)`, ['%' + TEST_EMAIL_DOMAIN]);
  await query(`DELETE FROM usuarios WHERE email LIKE $1`, ['%' + TEST_EMAIL_DOMAIN]);
  await query(`DELETE FROM login_intentos WHERE true`);
  await query(`DELETE FROM restautantes WHERE id = $1`, [TEST_REST_ID]);
  await query(`DELETE FROM direcciones WHERE id = $1`, [TEST_REST_ID]);
}

async function cerrar() { await pool.end(); }

module.exports = {
  query, pool, ensureRestaurantePrueba, crearUsuarioPrueba, limpiar, cerrar,
  TEST_EMAIL_DOMAIN, TEST_REST_ID,
};
