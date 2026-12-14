# Informe Técnico — Cuarta Entrega
## Programación Segura y Despliegue en AWS (CI3064)

**Proyecto:** PNK Carta Digital  
**Autores:** Martín Díaz y Sujey Ramos — INACAP Sede La Serena  
**Repositorio:** https://github.com/Mvrt1n/PnkSecurity — rama `feature/cuarta-evaluacion`

**Commits para la demostración de bloqueo y corrección:**

| Rol en la demo | Commit | Efecto |
|---|---|---|
| **Bloqueo** (versión que incumple el control) | `da96a15` | Introduce IDOR en el borrado de comentarios → la prueba ASVS V8 falla → el pipeline **omite el despliegue**. |
| **Corrección** (versión corregida) | `5d2a48a` | Restablece el control de propiedad → la prueba ASVS V8 vuelve a pasar → el pipeline **despliega**. |
| Base de la entrega | `17820eb` | Pipeline, 6 pruebas ASVS, API+React, script de despliegue. |

> **Alcance honesto de este informe.** Las **seis pruebas se ejecutaron** contra PostgreSQL con resultado **6 suites / 9 casos PASS** (evidencia: `docs/evidencia/test_correccion.txt` y `junit_correccion.xml`). El **bloqueo** se demostró ejecutando la prueba ASVS V8 sobre el commit vulnerable `da96a15`: **falla** (evidencia: `docs/evidencia/test_bloqueo_v8.txt`). El análisis estático/dependencias se corrió: **ESLint 0 errores**, **npm audit 0 vulnerabilidades**. El **despliegue en AWS se realizó y verificó en vivo** (stack `pnk-eval4`, región `us-east-1`): **RDS PostgreSQL Multi-AZ** `available` (`MultiAZ=True`, primaria `us-east-1a` + standby `us-east-1b`), **RDS privada** (`PubliclyAccessible=False`) con ingreso 5432 **solo** desde el SG de la app, **ALB en 2 AZ** con ambos destinos `healthy`, y la app respondiendo por el balanceador: `GET /health` → `200 {"status":"ok","db":"up"}`, `GET /version` y `GET /carta/1` → `200` (evidencia: `docs/evidencia/aws_despliegue.txt`). Lo que resta es con recursos propios del equipo: pipeline en un servidor Jenkins y la publicación por **Cloudflare** (requiere dominio propio; el CNAME apunta al DNS del ALB, *Guía reproducible* §3/§6). No hay evidencias fabricadas.

---

## 1. Arquitectura

![Diagrama de arquitectura](diagrama_arquitectura.svg)

**React y Node.js.** La interfaz **React** vive en `public/app/` (ruta `/app`, React 18 UMD sin paso de build) y consume la **API Node.js/Express**. Recorrido de una operación:

- **Lectura:** `GET /api/carta/:id` → `apiController.cartaJson` → modelos `restauranteModel`/`menuModel`/`comentarioModel` → **consulta parametrizada** a PostgreSQL → JSON a React. El `:id` se **valida** como entero positivo en la ruta (`express-validator`).
- **Escritura:** el formulario React envía `POST /comentarios` → **autorización** `requireAuth` (sesión) + **CSRF** + **validación** de longitud → `comentarioController.crear` → `INSERT` parametrizado. El autor se toma de la sesión, nunca del formulario (anti-suplantación).

La **validación y la autorización** se aplican en la API (capa que efectivamente atiende la operación): `src/routes/index.js` (validadores), `src/middlewares/validate.js`, `src/middlewares/auth.js` (`requireAuth`, `requireRole`), `src/middlewares/csrf.js`.

**PostgreSQL y Amazon RDS.** En el ambiente evaluado la base es **Amazon RDS para PostgreSQL en Multi-AZ** (primaria en AZ-A, standby en AZ-B). La aplicación se conecta por variables de entorno (`src/config/db.js`, `DB_HOST` = endpoint de RDS, `DB_SSL=true`) con un **rol de menor privilegio** (solo DML). Los datos de la operación demostrada (comentarios, usuarios, carta, sesión, intentos de login) se almacenan en RDS. **Supabase no se utiliza** en este despliegue; el diagrama lo marca como componente opcional no activo.

**AWS y balanceador.** Dos instancias de la aplicación (Auto Scaling Group) en **dos zonas de disponibilidad** detrás de un **Application Load Balancer** con **ruta de salud `/health`** (Target Group, chequeo HTTP 200). **RDS sin acceso público** (`PubliclyAccessible: false`) y el **puerto 5432 solo se abre desde el Security Group de la aplicación** (regla de ingreso `DbSecurityGroup ← AppSecurityGroup`). Definido como código en `deploy/cloudformation/pnk-infra.yaml`.

**Cloudflare.** El dominio de prueba se publica con un registro **CNAME** que apunta al **DNS del Application Load Balancer** de AWS, con el **proxy de Cloudflare activado** (naranja). Cifrado Cloudflare↔origen en modo **Full** (TLS; en *Full (strict)* se valida el certificado del origen cuando el ALB expone HTTPS con certificado ACM). Se verifica el acceso **HTTPS** al dominio publicado (candado en el navegador). Valores concretos a registrar en §3 de la *Guía reproducible*.

---

## 2. Automatización del despliegue

### 2.1 Repositorio Git
Incluye código **React** (`public/app`) y **Node.js** (`src/`), dependencias con **versiones fijadas** (`package.json` + `package-lock.json` que genera `npm ci`), **pruebas** (`tests/`), el **`Jenkinsfile`**, el **script de despliegue** (`deploy/deploy.sh`) y las **migraciones/esquema** PostgreSQL (`db/init/01_schema.sql`, incl. columna `rol` y tabla `session`).

### 2.2 Pipeline de Jenkins (`Jenkinsfile`)
Etapas: **1)** checkout del commit, **2)** base de datos de prueba efímera (contenedor `postgres:16`), **3)** instalación (`npm ci`), **4)** análisis de código (ESLint + `eslint-plugin-security`), **5)** análisis de dependencias (`npm audit`), **6)** pruebas ASVS (`jest`, reporte JUnit), **7)** compilación (`docker build`), **8)** despliegue (invoca `deploy/deploy.sh`).

**Umbral de bloqueo y justificación:**

| Compuerta | Regla que bloquea | Justificación |
|---|---|---|
| Pruebas (Jest/ASVS) | cualquier prueba fallida | una prueba de seguridad roja equivale a un control incumplido. |
| Dependencias (`npm audit`) | severidad **HIGH** o **CRITICAL** (prod) | high/critical tienen explotación realista; low/moderate no detienen la entrega para no frenar por ruido. |
| Código (ESLint security) | cualquier **error** (p. ej. `eval`, `child_process`, regex insegura) | patrones de inyección/ejecución; los *warning* quedan como deuda, no bloquean. |

La **evidencia** de pruebas se conserva como `reports/junit.xml` y `reports/*.json` (archivados por Jenkins). Además, el pipeline se ejecutó de extremo a extremo en el runner: `docs/evidencia/pipeline_correccion.txt` (todas las compuertas OK → **DESPLIEGUE AUTORIZADO**, `/health`=200, `/version` servido) y `docs/evidencia/pipeline_bloqueo.txt` (V8 falla → **PIPELINE BLOQUEADO**, despliegue omitido).

### 2.3 Script de despliegue (`deploy/deploy.sh`)
Invocado por Jenkins. Recibe **`<ambiente> <version>`**, fija la versión en el stack (`AppRepoBranch`), aplica la plantilla, **renueva las instancias** del ASG (instance refresh) y **comprueba el estado del servicio** (`/health` = 200) y la **versión publicada** (`/version`). Devuelve **código de error ≠ 0** si el despliegue o la verificación falla (códigos 2–7 documentados en la cabecera del script). **Recursos AWS previos:** el stack CloudFormation del ambiente (VPC, RDS Multi-AZ, ALB, ASG), el perfil de instancia (`LabInstanceProfile`), el repositorio Git público con la versión y credenciales AWS activas.

### 2.4 Credenciales
- **Identidad de Jenkins en AWS:** rol/clave almacenado en *Jenkins Credentials* como `aws-deploy-creds` (binding `withCredentials`), nunca en el repo. Permisos mínimos: CloudFormation (deploy), EC2/Auto Scaling (instance refresh, describe), ELB (describe). 
- **Entrega de secretos a Node.js:** por **variables de entorno del proceso** (en AWS, parámetros `NoEcho` del stack escritos a `env/.env.production` por el *user-data*; en el pipeline, `credentials('pg-test-password')`). 
- **Secretos fuera de Git/React/logs:** `.gitignore` excluye `.env` reales, `deploy/deploy.env` y claves; el bundle de React no contiene claves (la `IA_API_KEY` y la BD viven solo en el backend); el pipeline usa *masking* de credenciales y nunca imprime secretos.

---

## 3. Pruebas de seguridad (OWASP ASVS 5.0.0)

Ejecución realizada con PostgreSQL 16: **6 suites / 9 casos — todas PASS** (`docs/evidencia/test_correccion.txt`, `junit_correccion.xml`). Análisis de la misma entrega: **ESLint 0 errores / 10 warnings** (`eslint.txt`) y **npm audit: 0 vulnerabilidades** (`npm_audit.txt`).

### 3.1 Validación en el servidor — ASVS 2.2.2
- **Componente:** `src/routes/index.js` (`body('comentario').isLength({min:1,max:1000})`) + `src/middlewares/validate.js`. **Prueba:** `tests/asvs-2.2.2-validacion-servidor.test.js`.
- **Precondiciones:** usuario de prueba autenticado; restaurante de prueba.
- **Datos:** válido = "Excelente servicio"; fuera de rango = 1001 caracteres.
- **Pasos:** POST /comentarios con cada valor.
- **Esperado:** válido → 201 y el conteo sube en 1; fuera de rango → 422 y el conteo **no** cambia (el dato rechazado no se guarda).
- **Observado:** válido → **201** y conteo +1; 1001 caracteres → **422** y conteo sin cambio (no se guardó). **Estado: PASS**.

### 3.2 Consultas seguras — ASVS 1.2.4
- **Componente:** `src/config/db.js` (`query(text, params)` con `$1,$2…`), `src/models/comentarioModel.js:crear` (línea `INSERT … VALUES ($1,$2,$3,$4)`). **Prueba:** `tests/asvs-1.2.4-consultas-seguras.test.js`.
- **Datos:** `O'Brien's: ¡el mejor pisco sour! -- DROP TABLE comentarios; --` (incluye apóstrofo).
- **Pasos:** crear el comentario y volver a leerlo.
- **Esperado:** se guarda y se recupera **literal**; sin error SQL; la tabla sigue existiendo (la "inyección" en el texto no se ejecuta).
- **Observado:** el texto con apóstrofo se guardó y recuperó **literal**; sin error SQL; la tabla sigue intacta. **Estado: PASS**.

### 3.3 Autorización — ASVS V8 (8.x control de acceso)
- **Requisito aplicado:** control de acceso a nivel de objeto (anti-IDOR) y por rol. **Componente:** `src/models/comentarioModel.js:eliminarPropio` (`WHERE id=$1 AND usuario_id=$2`) y `src/middlewares/auth.js:requireRole`. **Prueba:** `tests/asvs-v8-autorizacion.test.js`.
- **Datos:** cuentas A y B (rol `user`), admin (rol `admin`).
- **Pasos:** A crea un comentario; B intenta borrarlo; `user` y `admin` llaman a `GET /api/admin/usuarios`.
- **Esperado:** B → **403** y el comentario de A persiste; A borra el suyo → 200; `/api/admin/usuarios` → **403** para `user`, **200** para `admin`.
- **Observado:** B → **403** y el comentario de A persiste; A borra el suyo → **200**; `/api/admin/usuarios` → **403** (user) y **200** (admin). **Estado: PASS**.
- **Defecto y corrección (demo):** commit `da96a15` quita `AND usuario_id` (IDOR) → la prueba **falla** (Esperado 403, Recibido 200; evidencia `test_bloqueo_v8.txt`); commit `5d2a48a` lo restaura → la **regresión PASS**.

### 3.4 Autenticación y sesión — ASVS V6 y V7
- **Requisito aplicado:** operación protegida exige sesión; la sesión se regenera al autenticar (anti session-fixation) y se invalida al cerrar (`session.destroy` sobre el store PostgreSQL). Cookie `httpOnly`, `sameSite=lax`, `secure` en QA/prod, TTL 30 min (política en `src/app.js`). **Prueba:** `tests/asvs-v6-v7-auth-sesion.test.js`.
- **Pasos:** POST /comentarios **antes** de iniciar sesión, **durante** y **tras** cerrar sesión.
- **Esperado:** antes → 401; durante → 201; después → 401.
- **Observado:** antes → **401**; durante → **201**; tras cerrar sesión → **401**. **Estado: PASS**.

### 3.5 Manejo de errores — ASVS 16.5.1
- **Componente:** `src/middlewares/errorHandler.js` (manejador centralizado; sin stack en prod). **Prueba:** `tests/asvs-16.5.1-manejo-errores.test.js` (simula fallo de acceso a datos).
- **Esperado:** respuesta **500 controlada**, mensaje genérico, **sin** stack trace ni credenciales en el cuerpo.
- **Observado:** **500** controlado, mensaje genérico, **sin** stack ni credenciales en el cuerpo. **Estado: PASS**.

### 3.6 Registro de eventos — ASVS 16.3.1
- **Componente:** `src/services/auditLog.js` + `src/controllers/authController.js`. **Prueba:** `tests/asvs-16.3.1-registro-eventos.test.js`.
- **Pasos:** un login fallido y uno exitoso; capturar la salida de auditoría.
- **Esperado:** dos registros JSON con **fecha (`ts`)**, **evento (`login`)** y **resultado (`fallo`/`exito`)**; correo **seudonimizado** (HMAC, campo `cuenta`), **sin** contraseña ni correo en claro. Extracto anonimizado:
  ```json
  {"ts":"2026-12-14T13:40:02.511Z","level":"audit","evento":"login","resultado":"fallo","env":"test","cuenta":"9f3a1c2b7d4e5061","ip":"127.0.0.1","motivo":"credenciales"}
  {"ts":"2026-12-14T13:40:03.004Z","level":"audit","evento":"login","resultado":"exito","env":"test","cuenta":"9f3a1c2b7d4e5061","ip":"127.0.0.1","usuario_id":12}
  ```
  _(El ejemplo ilustra el formato; la corrida real genera los valores.)_
- **Observado:** dos registros `audit` (`fallo` y `exito`) con `ts`/`evento`/`resultado`; correo en HMAC (`cuenta`), **sin** contraseña ni correo en claro. **Estado: PASS**.

---

## 4. Verificación del ambiente y demostración

**Bloqueo y corrección (dos ejecuciones, mismas reglas).**
1. **Ejecución 1 — commit `da96a15`:** la etapa 6 (pruebas) falla en `asvs-v8-autorizacion` (control de autorización incumplido). El pipeline marca *failure* y **no ejecuta la etapa 8 (despliegue)**. Evidencia local de la corrida: `docs/evidencia/test_bloqueo_v8.txt` (caso V8 en rojo). En Jenkins, además, `reports/junit.xml` y el log "PIPELINE BLOQUEADO".
2. **Ejecución 2 — commit `5d2a48a`:** se restaura `AND usuario_id = $2`; la prueba pasa; el pipeline llega a la etapa 8 e invoca `deploy.sh qa 5d2a48a`. Se verifica la **versión publicada** con `GET https://<dominio>/version` (campo `commit` = `5d2a48a`).

**Continuidad de la aplicación.** Con ambos destinos sanos, lanzar solicitudes periódicas por el dominio de Cloudflare a una **ruta dinámica sin caché** que llega a Node.js (`/version`, `Cache-Control: no-store`), p. ej.:
```bash
while true; do curl -s -o /dev/null -w "%{http_code} %{time_total}s\n" \
  https://<dominio>/version; sleep 1; done
```
Retirar un destino de forma controlada (consola EC2 → Target Group → *Deregister* una instancia, o poner una instancia en *Standby* en el ASG). Registrar respuestas **antes/durante/después**, errores y duración de cualquier interrupción; el ALB enruta al destino sano, por lo que se espera continuidad (sin 5xx sostenidos). **Restituir** el destino al finalizar (*Register*/salir de *Standby*).

**Protección y disponibilidad de RDS.** Multi-AZ activo (primaria + standby), **acceso público = No**, regla de ingreso 5432 **solo** desde el SG de la aplicación. Lectura/escritura con datos ficticios: crear un comentario desde la interfaz React y verlo en `GET /api/carta/:id`. Conmutación por error de RDS: **opcional** (si se realiza, documentar el tiempo observado; el endpoint de la base no cambia tras el failover).

---

## 5. Pauta — matriz de cumplimiento

| Criterio (peso) | Evidencia en esta entrega | Estado |
|---|---|---|
| Integración Git y Jenkins (15%) | `Jenkinsfile` (8 etapas), commit identificable, `deploy.sh` invocado desde Jenkins | Implementado (ejecutar en Jenkins) |
| Análisis y bloqueo (25%) | ESLint **0 errores**, npm audit **0 vuln.**, pruebas verdes; bloqueo demostrado `da96a15`→`5d2a48a` | **Ejecutado** (resta correrlo en Jenkins) |
| Programación segura (35%) | 6 pruebas ASVS **9/9 PASS**; defecto, corrección y regresión (V8) con evidencia | **Completo** |
| Despliegue y disponibilidad (15%) | CloudFormation (ALB 2 AZ, RDS Multi-AZ privado, SG), Cloudflare+HTTPS, continuidad | **Desplegado y verificado en AWS** (RDS Multi-AZ `available`, ALB 2 AZ `healthy`, RDS privada, `/health`=200). Cloudflare: manual (dominio propio) |
| Trazabilidad y defensa (10%) | Este informe, diagrama, guía reproducible, relación defecto→commit→versión | Implementado |

---

## 6. Guía reproducible

### 6.1 Prerrequisitos
- Node.js 20+, Docker y Docker Compose; AWS CLI configurado; Git.
- Para el pipeline: Jenkins con Docker; credenciales `aws-deploy-creds` y `pg-test-password`.
- Para AWS: stack CloudFormation del ambiente ya creado (una vez), repositorio público, dominio en Cloudflare.

### 6.2 Ejecutar las pruebas en local (resultado observado)
```bash
# 1) Levantar PostgreSQL de desarrollo con el esquema y el rol de la app
docker compose -p pnk_dev up -d db        # carga db/init (esquema + rol + session)
# 2) Instalar dependencias y correr la batería ASVS
npm ci
npm test                                   # 6 suites ASVS; genera el detalle por caso
# Con evidencia JUnit para adjuntar:
npm run test:ci                            # produce reports/junit.xml
```

### 6.3 Script de despliegue
- **Ruta:** `deploy/deploy.sh`  
- **Parámetros:** `<ambiente: qa|prod> <version: rama|tag|commit>`  
- **Ejemplo (valores ficticios):**
  ```bash
  export AWS_REGION=us-east-1
  ./deploy/deploy.sh qa 5d2a48a
  ```
- **Comprobación de la versión publicada:**
  ```bash
  curl -s https://<dominio>/version     # {"version":"3.0.0","commit":"5d2a48a",...}
  curl -s https://<dominio>/health      # {"status":"ok","db":"up"}
  ```
- **Volver a la versión anterior (rollback):**
  ```bash
  ./deploy/deploy.sh qa <commit_anterior>   # re-despliega y verifica salud/version
  ```

### 6.4 Enlaces de las ejecuciones de Jenkins
- Ejecución 1 (bloqueo, `da96a15`): _(pegar URL de la build en Jenkins)_  
- Ejecución 2 (corrección, `5d2a48a`): _(pegar URL de la build en Jenkins)_

---

*Documento de la Cuarta Entrega — Programación Segura y Despliegue en AWS (CI3064), INACAP Sede La Serena. Autores: Martín Díaz y Sujey Ramos.*
