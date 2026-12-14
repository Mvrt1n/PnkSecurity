'use strict';
/**
 * Cliente HTTP de prueba (supertest) con manejo de sesión y CSRF.
 * Cada agente conserva la cookie de sesión entre peticiones, igual que un
 * navegador, de modo que el token CSRF sincronizado coincide con la sesión.
 */
const request = require('supertest');
const app = require('../../src/app');

function nuevoAgente() {
  return request.agent(app);
}

/** Obtiene el token CSRF ligado a la sesión del agente. */
async function obtenerCsrf(agente) {
  const res = await agente.get('/api/csrf').set('Accept', 'application/json');
  return res.body.csrfToken;
}

/** Inicia sesión con email/clave; devuelve la respuesta de /auth/login. */
async function login(agente, email, password) {
  const csrf = await obtenerCsrf(agente);
  return agente.post('/auth/login')
    .set('Accept', 'application/json')
    .set('X-CSRF-Token', csrf)
    .send({ email, password });
}

module.exports = { app, nuevoAgente, obtenerCsrf, login };
