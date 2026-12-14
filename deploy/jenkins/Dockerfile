# Imagen de Jenkins para el pipeline de PNK Carta Digital (Eval 4).
# Añade a Jenkins LTS las herramientas que exige el Jenkinsfile:
#   - Docker CLI (para la BD de prueba efímera y 'docker build')
#   - Node.js 20 + npm (para 'npm ci', ESLint, npm audit y Jest)
#   - git y curl
FROM jenkins/jenkins:lts

USER root

# Utilidades base
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      ca-certificates curl gnupg git \
 && rm -rf /var/lib/apt/lists/*

# Docker CLI (binario estático oficial). En Debian 13 el paquete docker.io no
# instala el cliente; el binario estático es portable y solo cliente (habla con
# el daemon del host por el socket montado en tiempo de ejecución).
ARG DOCKER_CLI_VERSION=27.3.1
RUN curl -fsSL "https://download.docker.com/linux/static/stable/x86_64/docker-${DOCKER_CLI_VERSION}.tgz" -o /tmp/docker.tgz \
 && tar xzf /tmp/docker.tgz -C /tmp \
 && install /tmp/docker/docker /usr/local/bin/docker \
 && rm -rf /tmp/docker /tmp/docker.tgz \
 && docker --version

# Node.js 20 (NodeSource)
RUN curl -fsSL https://deb.nodesource.com/setup_20.x | bash - \
 && apt-get install -y --no-install-recommends nodejs \
 && rm -rf /var/lib/apt/lists/* \
 && node --version && npm --version

# El contenedor se ejecuta como root para poder usar el socket de Docker
# montado desde el host (demo local). En producción se usaría un agente
# dedicado con permisos acotados.
USER root
