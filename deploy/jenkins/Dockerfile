# Imagen de Jenkins para el pipeline de PNK Carta Digital (Eval 4).
# Añade a Jenkins LTS las herramientas que exige el Jenkinsfile:
#   - Docker CLI (para la BD de prueba efímera y 'docker build')
#   - Node.js 20 + npm (para 'npm ci', ESLint, npm audit y Jest)
#   - git y curl
FROM jenkins/jenkins:lts

USER root

# Utilidades base + Docker CLI
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      ca-certificates curl gnupg git docker.io \
 && rm -rf /var/lib/apt/lists/*

# Node.js 20 (NodeSource)
RUN curl -fsSL https://deb.nodesource.com/setup_20.x | bash - \
 && apt-get install -y --no-install-recommends nodejs \
 && rm -rf /var/lib/apt/lists/* \
 && node --version && npm --version

# El contenedor se ejecuta como root para poder usar el socket de Docker
# montado desde el host (demo local). En producción se usaría un agente
# dedicado con permisos acotados.
USER root
