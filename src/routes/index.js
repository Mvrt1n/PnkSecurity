'use strict';
const express = require('express');
const rateLimit = require('express-rate-limit');
const { body, param } = require('express-validator');

const path = require('path');
const cartaController = require('../controllers/cartaController');
const comentarioController = require('../controllers/comentarioController');
const authController = require('../controllers/authController');
const carritoController = require('../controllers/carritoController');
const iaController = require('../controllers/iaController');
const apiController = require('../controllers/apiController');

const { requireAuth, requireRole } = require('../middlewares/auth');
const csrf = require('../middlewares/csrf');
const { handleValidation } = require('../middlewares/validate');
const { ping } = require('../config/db');

const router = express.Router();

// --- Limitadores de tasa (defensa ante abuso) -------------------------------
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false });
const iaLimiter = rateLimit({ windowMs: 60 * 1000, max: 15, standardHeaders: true, legacyHeaders: false });
const writeLimiter = rateLimit({ windowMs: 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false });

// --- Salud (para Docker healthcheck / balanceadores) ------------------------
router.get('/health', async (req, res) => {
  try { await ping(); res.json({ status: 'ok', db: 'up' }); }
  catch { res.status(503).json({ status: 'degraded', db: 'down' }); }
});

// --- Versión publicada (para verificar qué versión llegó al ambiente) --------
// APP_VERSION y GIT_COMMIT los inyecta el script de despliegue por entorno.
// Ruta dinámica y sin caché: sirve para la prueba de continuidad del balanceador.
const PKG_VERSION = require('../../package.json').version;
router.get('/version', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({
    name: 'pnk-carta-digital',
    version: process.env.APP_VERSION || PKG_VERSION,
    commit: process.env.GIT_COMMIT || null,
    env: process.env.NODE_ENV || 'development',
    instancia: process.env.HOSTNAME || null,  // id de contenedor/tarea que respondió
    ts: new Date().toISOString(),
  });
});

// --- Vistas (View) ----------------------------------------------------------
router.get('/', cartaController.portada);
router.get('/carta/:id',
  param('id').isInt({ min: 1 }), handleValidation, cartaController.verCarta);
// Compatibilidad con el enlace del proyecto PHP: /?id=N  y  /index
router.get('/index', cartaController.verCarta);

router.get('/carrito', carritoController.ver);

// --- Interfaz React (SPA sin build; React UMD desde cdnjs) -------------------
// CSP propia de esta ruta: habilita el runtime de React servido por cdnjs,
// sin relajar la CSP estricta del resto de la aplicación.
router.get('/app', (req, res) => {
  res.setHeader('Content-Security-Policy',
    "default-src 'self'; " +
    "script-src 'self' https://cdnjs.cloudflare.com; " +
    "style-src 'self' 'unsafe-inline'; " +
    "img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'");
  res.sendFile(path.join(__dirname, '..', '..', 'public', 'app', 'index.html'));
});

// --- API JSON para la interfaz React ----------------------------------------
// LECTURA a BD (operación demostrada). :id validado como entero positivo.
router.get('/api/carta/:id',
  param('id').isInt({ min: 1 }), handleValidation, apiController.cartaJson);

// Acción RESERVADA a rol 'admin' (ASVS V8): autorización por rol.
router.get('/api/admin/usuarios',
  requireAuth, requireRole('admin'), apiController.adminUsuarios);

// Token CSRF para el cliente React (sincronizador ligado a la sesión).
router.get('/api/csrf', (req, res) => {
  res.json({ csrfToken: (req.session && req.session.csrfToken) || null });
});

// --- Autenticación ----------------------------------------------------------
router.post('/auth/login', loginLimiter,
  body('email').isEmail().normalizeEmail(),
  body('password').isString().isLength({ min: 1, max: 200 }),
  handleValidation, csrf.verify, authController.login);

router.post('/auth/logout', csrf.verify, authController.logout);

// --- Carrito (API JSON, carrito en sesión) ----------------------------------
router.get('/api/carrito', carritoController.obtener);
router.post('/api/carrito/agregar', writeLimiter, csrf.verify,
  body('itemId').isInt({ min: 1 }), handleValidation, carritoController.agregar);
router.post('/api/carrito/quitar', writeLimiter, csrf.verify,
  body('itemId').isInt({ min: 1 }), handleValidation, carritoController.quitar);
router.post('/api/carrito/vaciar', writeLimiter, csrf.verify, carritoController.vaciar);

// --- Comentarios (requieren sesión + CSRF; autor desde la sesión) -----------
router.post('/comentarios', writeLimiter, csrf.verify, requireAuth,
  body('comentario').isString().trim().isLength({ min: 1, max: 1000 }),
  body('restauranteId').optional().isInt({ min: 1 }),
  handleValidation, comentarioController.crear);

router.delete('/comentarios/:id', csrf.verify, requireAuth,
  param('id').isInt({ min: 1 }), handleValidation, comentarioController.eliminar);
// Variante POST para formularios HTML sin fetch
router.post('/comentarios/:id/eliminar', csrf.verify, requireAuth,
  param('id').isInt({ min: 1 }), handleValidation, comentarioController.eliminar);

// --- IA: asistente de la carta ----------------------------------------------
router.post('/api/ia/recomendar', iaLimiter, csrf.verify,
  body('pregunta').isString().trim().isLength({ min: 2, max: 300 }),
  body('restauranteId').optional().isInt({ min: 1 }),
  handleValidation, iaController.recomendar);

module.exports = router;
