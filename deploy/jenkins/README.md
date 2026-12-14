# Jenkins en vivo — PNK Carta Digital (Eval 4)

Levanta un Jenkins local (Docker) con Node 20 + Docker CLI para ejecutar el
`Jenkinsfile` del repositorio. Pensado para la demostración de la Cuarta Entrega.

## 1. Construir la imagen
Desde la **raíz del repositorio**:

```powershell
docker build -t pnk-jenkins -f deploy/jenkins/Dockerfile .
```

## 2. Arrancar Jenkins
```powershell
docker run -d --name pnk-jenkins -u root `
  -p 8080:8080 -p 50000:50000 `
  -v //var/run/docker.sock:/var/run/docker.sock `
  -v pnk_jenkins_home:/var/jenkins_home `
  pnk-jenkins
```
> En PowerShell el ` (acento grave) continúa la línea. Si falla, pon todo en una sola línea.

## 3. Contraseña inicial de administrador
```powershell
docker logs pnk-jenkins 2>&1 | Select-String -Pattern "Please use the following password" -Context 0,3
```
o directamente:
```powershell
docker exec pnk-jenkins cat /var/jenkins_home/secrets/initialAdminPassword
```

## 4. Abrir Jenkins
Navega a <http://localhost:8080> y completa el asistente
(instalar plugins sugeridos → crear usuario admin).

## 5. Job del pipeline
- **New Item → Pipeline** (nombre: `pnk-carta`).
- **Pipeline → Definition: Pipeline script from SCM → Git**
  - Repository URL: `https://github.com/Mvrt1n/PnkSecurity.git`
  - Branch: `*/feature/cuarta-evaluacion`
  - Script Path: `Jenkinsfile`
- Credencial requerida: **`pg-test-password`** (Secret text / usuario-clave) con la
  contraseña del rol de prueba `pnk_app` (valor de prueba local, p. ej. el de `env/.env.test`).

## 6. Dos corridas para la evidencia
- **Autoriza:** build de la rama `feature/cuarta-evaluacion` → todas las compuertas
  en verde → etapa `8b` imprime *DESPLIEGUE AUTORIZADO* (sin desplegar, porque
  `DEPLOY_ENABLED=false`).
- **Bloquea:** en *Branches to build* usa el commit `da96a15` → la etapa 6 (ASVS V8)
  **falla** → el pipeline queda en rojo y **omite** el despliegue.

## Limpieza
```powershell
docker rm -f pnk-jenkins; docker volume rm pnk_jenkins_home
```
