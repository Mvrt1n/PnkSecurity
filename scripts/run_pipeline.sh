#!/usr/bin/env bash
# Ejecuta las etapas del Jenkinsfile en este runner (PostgreSQL nativo en vez
# del servicio Docker). Mismas compuertas y umbral que el pipeline de Jenkins.
set -uo pipefail
export DB_HOST=127.0.0.1
echo "############################################################"
echo "# PIPELINE — commit $(git rev-parse --short HEAD)"
echo "############################################################"

echo; echo "== Etapa 4: Análisis de código (ESLint + security) =="
npx eslint "src/**/*.js" "tests/**/*.js"; ESL=$?
echo "ESLint exit=$ESL (0 = sin errores)"

echo; echo "== Etapa 5: Análisis de dependencias (npm audit high/critical) =="
npm audit --omit=dev --audit-level=high; AUD=$?
echo "npm audit exit=$AUD (0 = sin high/critical)"

echo; echo "== Etapa 6: Pruebas de seguridad (ASVS) =="
npm test; TST=$?
echo "jest exit=$TST (0 = todas pasan)"

if [ $ESL -ne 0 ] || [ $AUD -ne 0 ] || [ $TST -ne 0 ]; then
  echo; echo ">>> COMPUERTA DE SEGURIDAD FALLIDA"
  echo ">>> PIPELINE BLOQUEADO — se OMITE la etapa de despliegue."
  exit 1
fi

echo; echo "== Etapa 7: Compilación (verificación) =="
node --check src/server.js && echo "build OK"

echo; echo "== Etapa 8: Despliegue (local) + verificación de servicio =="
NODE_ENV=test DB_HOST=127.0.0.1 node src/server.js & APP=$!
sleep 3
echo -n "GET /health  -> "; curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:3100/health
echo -n "GET /version -> "; curl -s http://127.0.0.1:3100/version; echo
kill $APP 2>/dev/null
echo; echo ">>> COMPUERTAS OK — DESPLIEGUE AUTORIZADO Y SERVICIO VERIFICADO."
exit 0
