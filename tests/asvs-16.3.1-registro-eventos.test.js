'use strict';
/**
 * ASVS v5.0.0 — 16.3.1  Registro de eventos de seguridad.
 * Se registran un inicio de sesión EXITOSO y otro FALLIDO. Cada registro
 * permite distinguir FECHA (ts), EVENTO (login) y RESULTADO (exito/fallo)
 * sin revelar secretos (el correo va seudonimizado por HMAC; nunca la clave).
 * Componente: src/services/auditLog.js + src/controllers/authController.js
 */
const { nuevoAgente, login } = require('./helpers/agent');
const db = require('./helpers/db');

const U = { email: 'log' + db.TEST_EMAIL_DOMAIN, pass: 'Passw0rd!log' };
let capturado = [];
let spy;

beforeAll(async () => {
  await db.limpiar();
  await db.ensureRestaurantePrueba();
  await db.crearUsuarioPrueba('Log User', U.email, U.pass, 'user');
  spy = jest.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
    capturado.push(String(chunk));
    return true;
  });
});
afterAll(async () => { spy.mockRestore(); await db.limpiar(); await db.cerrar(); });

function eventosLogin() {
  return capturado
    .map((l) => { try { return JSON.parse(l); } catch { return null; } })
    .filter((o) => o && o.level === 'audit' && o.evento === 'login');
}

test('registra login fallido y login exitoso, con fecha/evento/resultado y sin secretos', async () => {
  // 1) Login FALLIDO (clave incorrecta)
  const ag1 = nuevoAgente();
  await login(ag1, U.email, 'clave-incorrecta');

  // 2) Login EXITOSO
  const ag2 = nuevoAgente();
  await login(ag2, U.email, U.pass);

  const eventos = eventosLogin();
  const fallo = eventos.find((e) => e.resultado === 'fallo');
  const exito = eventos.find((e) => e.resultado === 'exito');

  expect(fallo).toBeTruthy();
  expect(exito).toBeTruthy();

  // Cada registro distingue fecha, evento y resultado:
  for (const e of [fallo, exito]) {
    expect(e.ts).toMatch(/^\d{4}-\d{2}-\d{2}T/);   // fecha ISO
    expect(e.evento).toBe('login');
    expect(['exito', 'fallo']).toContain(e.resultado);
  }

  // No se filtran secretos: ni la contraseña ni el correo en claro.
  const crudo = JSON.stringify(eventos);
  expect(crudo).not.toContain(U.pass);
  expect(crudo).not.toContain(U.email); // va seudonimizado (HMAC) en 'cuenta'
  expect(exito.cuenta).toMatch(/^[0-9a-f]{16}$/); // HMAC truncado, no el correo
});
