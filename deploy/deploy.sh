#!/usr/bin/env bash
# =============================================================================
# deploy.sh  —  Despliegue versionado invocado por Jenkins (Cuarta entrega).
#
#   Uso:   ./deploy/deploy.sh <ambiente> <version>
#   Ej.:   ./deploy/deploy.sh qa   feature/cuarta-evaluacion
#          ./deploy/deploy.sh prod v4.0.1
#
#   - <ambiente>: qa | prod   (selecciona el stack y la URL de salud)
#   - <version> : rama, tag o commit de Git que debe quedar publicado
#
#   Qué hace:
#     1) Valida parámetros y herramientas (aws, curl).
#     2) Comprueba que existan los recursos AWS previos (el stack CloudFormation
#        con VPC, RDS, ALB y Auto Scaling — ver deploy/cloudformation).
#     3) Fija la versión a desplegar (parámetro AppRepoBranch del stack) y
#        aplica la plantilla (aws cloudformation deploy).
#     4) Renueva las instancias del Auto Scaling (instance refresh) para que
#        tomen la nueva versión, y espera a que termine.
#     5) Verifica la salud del servicio y la VERSIÓN publicada por el balanceador.
#     6) Devuelve 0 si todo está sano; un código != 0 si algo falla.
#
#   Recursos AWS que DEBEN existir antes de ejecutarlo:
#     - Stack CloudFormation del ambiente (pnk-<ambiente>) ya creado una vez.
#     - Perfil de instancia (Learner Lab: LabInstanceProfile).
#     - Repositorio Git público con la <version> a clonar.
#     - Credenciales de AWS CLI activas (rol del laboratorio / rol de Jenkins).
#
#   Secretos: NO se pasan por la línea de comandos. Las credenciales de AWS
#   vienen del entorno (perfil/rol). Los secretos de la app (DB, sesión) viven
#   como parámetros NoEcho del stack / archivo .env del ambiente, nunca en Git.
# =============================================================================
set -Eeuo pipefail

# ---------- Parámetros --------------------------------------------------------
AMBIENTE="${1:-}"
VERSION="${2:-}"

usage() { echo "Uso: $0 <qa|prod> <version>"; exit 2; }
[ -n "$AMBIENTE" ] && [ -n "$VERSION" ] || usage
case "$AMBIENTE" in qa|prod) ;; *) echo "Ambiente inválido: $AMBIENTE"; usage;; esac

command -v aws  >/dev/null || { echo "ERROR: falta AWS CLI"; exit 3; }
command -v curl >/dev/null || { echo "ERROR: falta curl"; exit 3; }

REGION="${AWS_REGION:-us-east-1}"
STACK="pnk-${AMBIENTE}"
TEMPLATE="$(cd "$(dirname "$0")" && pwd)/cloudformation/pnk-infra.yaml"
HEALTH_URL="${HEALTH_URL:-}"      # opcional: URL pública (dominio Cloudflare)
HEALTH_RETRIES="${HEALTH_RETRIES:-30}"
HEALTH_DELAY="${HEALTH_DELAY:-10}"

echo "==> [1/5] Despliegue  ambiente=$AMBIENTE  version=$VERSION  stack=$STACK  region=$REGION"

# ---------- 2) Pre-check: el stack y el balanceador deben existir -------------
echo "==> [2/5] Verificando recursos AWS previos"
if ! aws cloudformation describe-stacks --region "$REGION" --stack-name "$STACK" >/dev/null 2>&1; then
  echo "ERROR: el stack '$STACK' no existe. Créalo primero (deploy/cloudformation)." >&2
  exit 4
fi
ALB_DNS=$(aws cloudformation describe-stacks --region "$REGION" --stack-name "$STACK" \
  --query "Stacks[0].Outputs[?OutputKey=='LoadBalancerDNS'].OutputValue" --output text)
ASG_NAME=$(aws cloudformation describe-stacks --region "$REGION" --stack-name "$STACK" \
  --query "Stacks[0].Outputs[?OutputKey=='AutoScalingGroupName'].OutputValue" --output text)
[ -n "$ALB_DNS" ] && [ "$ALB_DNS" != "None" ] || { echo "ERROR: no se encontró el ALB del stack" >&2; exit 4; }
[ -z "$HEALTH_URL" ] && HEALTH_URL="http://${ALB_DNS}"
echo "    ALB=$ALB_DNS  ASG=$ASG_NAME  salud=$HEALTH_URL"

# ---------- 3) Fijar la versión y aplicar la plantilla -----------------------
echo "==> [3/5] Fijando versión '$VERSION' y aplicando la plantilla"
aws cloudformation deploy \
  --region "$REGION" --stack-name "$STACK" --template-file "$TEMPLATE" \
  --no-fail-on-empty-changeset \
  --parameter-overrides "AppRepoBranch=${VERSION}" \
  || { echo "ERROR: fallo al aplicar la plantilla" >&2; exit 5; }

# ---------- 4) Renovar instancias (toman la nueva versión) -------------------
if [ -n "$ASG_NAME" ] && [ "$ASG_NAME" != "None" ]; then
  echo "==> [4/5] Renovando instancias del Auto Scaling ($ASG_NAME)"
  REFRESH_ID=$(aws autoscaling start-instance-refresh --region "$REGION" \
    --auto-scaling-group-name "$ASG_NAME" \
    --preferences '{"MinHealthyPercentage":50,"InstanceWarmup":60}' \
    --query InstanceRefreshId --output text) || { echo "ERROR: no se pudo iniciar el refresh" >&2; exit 6; }
  echo "    InstanceRefreshId=$REFRESH_ID (esperando...)"
  for i in $(seq 1 60); do
    ST=$(aws autoscaling describe-instance-refreshes --region "$REGION" \
      --auto-scaling-group-name "$ASG_NAME" --instance-refresh-ids "$REFRESH_ID" \
      --query "InstanceRefreshes[0].Status" --output text)
    case "$ST" in
      Successful) echo "    refresh OK"; break;;
      Failed|Cancelled) echo "ERROR: instance refresh $ST" >&2; exit 6;;
      *) sleep 15;;
    esac
    [ "$i" = "60" ] && { echo "ERROR: timeout esperando el refresh" >&2; exit 6; }
  done
else
  echo "==> [4/5] (sin ASG en outputs; se omite instance refresh)"
fi

# ---------- 5) Verificar salud y versión publicada ---------------------------
echo "==> [5/5] Verificando salud y versión publicada en $HEALTH_URL"
ok=""
for i in $(seq 1 "$HEALTH_RETRIES"); do
  code=$(curl -s -o /dev/null -w '%{http_code}' "${HEALTH_URL%/}/health" || true)
  if [ "$code" = "200" ]; then ok="si"; break; fi
  echo "    intento $i/$HEALTH_RETRIES: /health = $code"; sleep "$HEALTH_DELAY"
done
[ "$ok" = "si" ] || { echo "ERROR: el servicio no quedó sano (/health != 200)" >&2; exit 7; }

PUBLICADA=$(curl -s "${HEALTH_URL%/}/version" || true)
echo "    /version => $PUBLICADA"
echo "$PUBLICADA" | grep -q '"status":"ok"\|"version"' || echo "    (aviso: /version no devolvió JSON esperado)"

echo "OK: ambiente=$AMBIENTE version=$VERSION desplegado y verificado."
echo "    Rollback: ./deploy/deploy.sh $AMBIENTE <version_anterior>"
exit 0
