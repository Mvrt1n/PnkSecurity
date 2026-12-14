'use strict';
/**
 * Registro de eventos de seguridad (ASVS v5.0.0 - 16.3.1).
 *
 * Emite una línea JSON por evento a stdout (apta para SIEM / CloudWatch).
 * Cada registro permite distinguir FECHA, EVENTO y RESULTADO, sin revelar
 * secretos: el correo se seudonimiza con HMAC (emailHmac) y NUNCA se registran
 * contraseñas, tokens ni la cookie de sesión.
 */
const config = require('../config/env');

/** Escribe un evento de auditoría estructurado. */
function audit(evento, resultado, extra = {}) {
  const linea = {
    ts: new Date().toISOString(),   // fecha/hora UTC
    level: 'audit',
    evento,                         // p.ej. 'login'
    resultado,                      // 'exito' | 'fallo' | 'bloqueado'
    env: config.env,
    ...extra,                       // datos ya seudonimizados (sin secretos)
  };
  process.stdout.write(JSON.stringify(linea) + '\n');
  return linea;
}

module.exports = { audit };
