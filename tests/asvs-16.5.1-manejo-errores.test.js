'use strict';
/**
 * ASVS v5.0.0 — 16.5.1  Manejo de errores.
 * Se SIMULA un fallo de acceso a datos (la capa de modelo lanza como si la BD
 * estuviera caída). Se comprueba que la respuesta es CONTROLADA (500 genérico)
 * y que NO filtra trazas (stack) ni credenciales.
 * Componente: src/middlewares/errorHandler.js (manejador centralizado).
 */
const restauranteModel = require('../src/models/restauranteModel');
const db = require('./helpers/db');

// Interceptar la lectura a BD para simular una caída (prueba de integración):
let spy;
beforeAll(() => {
  spy = jest.spyOn(restauranteModel, 'obtenerPorId')
    .mockRejectedValue(new Error('ECONNREFUSED 5432 password=superSecreta123 (traza interna)'));
});
afterAll(async () => { spy.mockRestore(); await db.cerrar(); });

test('un fallo de datos produce 500 controlado y sin filtrar trazas/credenciales', async () => {
  const request = require('supertest');
  const app = require('../src/app');

  const res = await request(app).get('/api/carta/1').set('Accept', 'application/json');

  expect(res.status).toBe(500);
  expect(res.body.error).toBeDefined();
  // Mensaje público genérico (no el mensaje interno de la excepción):
  expect(res.body.mensaje).toMatch(/error interno/i);

  // La respuesta NO debe contener trazas ni secretos:
  const cuerpo = JSON.stringify(res.body) + (res.text || '');
  expect(cuerpo).not.toMatch(/ECONNREFUSED/);
  expect(cuerpo).not.toMatch(/password/i);
  expect(cuerpo).not.toMatch(/at .*\(.*:\d+:\d+\)/); // patrón de stack trace
});
