'use strict';
const { query } = require('../config/db');

/** Busca un usuario por email (único). Devuelve el registro o null. */
async function buscarPorEmail(email) {
  const sql = `
    SELECT id, nombre, email, password, estado, totp_secret, rol
      FROM usuarios
     WHERE email = $1`;
  const { rows } = await query(sql, [email]);
  return rows[0] || null;
}

/** Lista usuarios (sin secretos). Acción reservada a rol 'admin' (ASVS V8). */
async function listar() {
  const sql = `SELECT id, nombre, email, rol, estado FROM usuarios ORDER BY id`;
  const { rows } = await query(sql);
  return rows;
}

/** Crea un usuario (la contraseña YA debe venir hasheada con bcrypt). */
async function crear({ nombre, email, passwordHash, totpSecret = null, rol = 'user' }) {
  const sql = `
    INSERT INTO usuarios (nombre, email, password, estado, totp_secret, rol)
    VALUES ($1, $2, $3, '1', $4, $5)
    RETURNING id, nombre, email, rol`;
  const { rows } = await query(sql, [nombre, email, passwordHash, totpSecret, rol]);
  return rows[0];
}

module.exports = { buscarPorEmail, crear, listar };
