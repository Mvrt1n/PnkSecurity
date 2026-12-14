'use strict';
/**
 * API JSON consumida por la interfaz React (public/app).
 * Separa claramente la capa de presentación (React) del backend (Node/Express).
 * La validación de entrada ocurre en la ruta (express-validator) y aquí se
 * ejecutan consultas parametrizadas vía los modelos (sin SQL dinámico).
 */
const restauranteModel = require('../models/restauranteModel');
const menuModel = require('../models/menuModel');
const comentarioModel = require('../models/comentarioModel');
const usuarioModel = require('../models/usuarioModel');

/**
 * GET /api/carta/:id
 * Operación de LECTURA en la base de datos (RDS/PostgreSQL) que alimenta a
 * la interfaz React. El :id llega validado como entero positivo en la ruta.
 */
async function cartaJson(req, res, next) {
  try {
    const id = parseInt(req.params.id, 10);
    const restaurante = await restauranteModel.obtenerPorId(id);
    if (!restaurante) {
      const e = new Error('Restaurante no encontrado'); e.status = 404; e.code = 'no_encontrado';
      throw e;
    }
    const [menu, destacados, comentarios] = await Promise.all([
      menuModel.arbolMenu(id),
      menuModel.destacados(id),
      comentarioModel.listarPorRestaurante(id),
    ]);
    res.json({ restaurante, menu, destacados, comentarios });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/admin/usuarios
 * Acción RESERVADA al rol 'admin' (ASVS V8). La autorización se impone en la
 * ruta con requireAuth + requireRole('admin'). Nunca devuelve secretos.
 */
async function adminUsuarios(req, res, next) {
  try {
    const usuarios = await usuarioModel.listar();
    res.json({ ok: true, usuarios });
  } catch (err) {
    next(err);
  }
}

module.exports = { cartaJson, adminUsuarios };
