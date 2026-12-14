'use strict';
/** Configuración de Jest para la batería de pruebas de seguridad (ASVS). */
module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/tests/**/*.test.js'],
  // En serie: las pruebas comparten una BD PostgreSQL de laboratorio.
  maxWorkers: 1,
  testTimeout: 20000,
  // Reporte JUnit para conservar evidencia en Jenkins (junit.xml).
  reporters: process.env.JEST_JUNIT
    ? ['default', ['jest-junit', { outputDirectory: 'reports', outputName: 'junit.xml' }]]
    : ['default'],
  forceExit: true,
};
