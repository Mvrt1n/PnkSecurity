'use strict';
/** Exige sesión autenticada (control de acceso del lado servidor). */
function requireAuth(req, res, next) {
  if (req.session && req.session.usuario) return next();
  const err = new Error('Autenticación requerida');
  err.status = 401;
  err.code = 'no_autenticado';
  return next(err);
}

/**
 * Exige que el usuario autenticado tenga uno de los roles indicados
 * (control de acceso basado en rol — ASVS v5.0.0 V8). Debe ir DESPUÉS de
 * requireAuth. Deniega con 403 si el rol no corresponde.
 */
function requireRole(...roles) {
  return function (req, res, next) {
    const usuario = req.session && req.session.usuario;
    if (!usuario) {
      const err = new Error('Autenticación requerida');
      err.status = 401; err.code = 'no_autenticado';
      return next(err);
    }
    if (!roles.includes(usuario.rol)) {
      const err = new Error('No autorizado para esta acción');
      err.status = 403; err.code = 'rol_insuficiente';
      return next(err);
    }
    return next();
  };
}

/** Deja el usuario de sesión disponible en las vistas. */
function exposeUser(req, res, next) {
  res.locals.usuario = (req.session && req.session.usuario) || null;
  next();
}

module.exports = { requireAuth, requireRole, exposeUser };
