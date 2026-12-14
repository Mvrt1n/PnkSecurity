// =============================================================================
// Jenkinsfile — Pipeline de la Cuarta Entrega (Programación Segura / AWS)
//
// Prueba la aplicación, ejecuta análisis de código y dependencias, BLOQUEA la
// publicación si se incumple un control de seguridad y, solo si todas las
// compuertas pasan, invoca el script de despliegue versionado en Git.
//
// Umbral de bloqueo (justificación en el informe técnico):
//   - Pruebas (Jest/ASVS): CUALQUIER prueba fallida bloquea el despliegue.
//   - Dependencias (npm audit): vulnerabilidades HIGH o CRITICAL bloquean.
//   - Código (ESLint + eslint-plugin-security): CUALQUIER "error" bloquea
//     (los "warning" no bloquean).
//
// Requisitos del agente: Docker disponible, Node 20+, AWS CLI, curl.
// Credenciales (Jenkins Credentials, nunca en el repo ni en logs):
//   - aws-deploy-creds : clave de la identidad IAM que despliega en AWS.
//   - pg-test-password : contraseña del rol de aplicación para la BD de prueba.
// =============================================================================
pipeline {
  agent any

  options {
    timestamps()
    buildDiscarder(logRotator(numToKeepStr: '20'))
    timeout(time: 40, unit: 'MINUTES')
  }

  parameters {
    // El despliegue real a AWS solo se ejecuta si se activa explícitamente.
    // Evita despliegues accidentales en cada build y permite demostrar las
    // compuertas (y el bloqueo) sin requerir credenciales de AWS en Jenkins.
    booleanParam(name: 'DEPLOY_ENABLED', defaultValue: false,
      description: 'Si es true y todas las compuertas pasan, ejecuta deploy/deploy.sh en AWS.')
  }

  environment {
    AWS_REGION   = 'us-east-1'
    DEPLOY_ENV   = 'qa'                 // ambiente de pruebas evaluado
    PG_CONTAINER = "pg-ci-${BUILD_NUMBER}"
    // Config de la BD de prueba efímera del pipeline:
    DB_HOST = '127.0.0.1'
    DB_PORT = '5432'
    DB_NAME = 'pnk_carta'
    DB_USER = 'pnk_app'
    DB_PASSWORD = credentials('pg-test-password')
    SESSION_SECRET = 'ci-session-secret-0123456789abcdef0123456789abcdef'
    LOG_PEPPER = 'ci-log-pepper-0123456789'
    NODE_ENV = 'test'
  }

  stages {

    stage('1. Checkout (commit)') {
      steps {
        checkout scm
        script {
          env.GIT_COMMIT_SHORT = sh(script: 'git rev-parse --short HEAD', returnStdout: true).trim()
          echo "Commit en evaluación: ${env.GIT_COMMIT_SHORT}"
        }
      }
    }

    stage('2. Base de datos de prueba') {
      steps {
        sh '''
          docker rm -f "$PG_CONTAINER" >/dev/null 2>&1 || true
          # La BD de prueba comparte el espacio de red del agente para que sea
          # alcanzable en 127.0.0.1:5432 por las pruebas, tanto si el agente usa
          # el socket Docker del host (contenedores hermanos) como docker-in-docker.
          docker run -d --name "$PG_CONTAINER" \
            --network "container:$(cat /etc/hostname)" \
            -e POSTGRES_USER=pnk_admin -e POSTGRES_PASSWORD=ci_admin_pw \
            -e POSTGRES_DB="$DB_NAME" postgres:16-alpine
          # Esperar a que PostgreSQL acepte conexiones
          for i in $(seq 1 30); do
            docker exec "$PG_CONTAINER" pg_isready -U pnk_admin -d "$DB_NAME" && break; sleep 2;
          done
          # Esquema + tabla de sesión
          docker exec -i "$PG_CONTAINER" psql -U pnk_admin -d "$DB_NAME" < db/init/01_schema.sql
          # Rol de aplicación de MENOR PRIVILEGIO (solo DML) usado por la app/tests
          docker exec -i "$PG_CONTAINER" psql -U pnk_admin -d "$DB_NAME" <<SQL
            DO \\$\\$ BEGIN
              IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='pnk_app') THEN
                CREATE ROLE pnk_app LOGIN PASSWORD '${DB_PASSWORD}';
              END IF;
            END \\$\\$;
            GRANT USAGE ON SCHEMA public TO pnk_app;
            GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO pnk_app;
            GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA public TO pnk_app;
SQL
        '''
      }
    }

    stage('3. Instalación de dependencias') {
      steps { sh 'npm ci' }
    }

    stage('4. Análisis de código (SAST)') {
      steps {
        // ESLint + eslint-plugin-security. Bloquea ante cualquier "error".
        sh 'npx eslint "src/**/*.js" "tests/**/*.js" -f json -o reports/eslint.json || true'
        sh 'npx eslint "src/**/*.js" "tests/**/*.js"'   // exit!=0 si hay errores -> bloquea
      }
    }

    stage('5. Análisis de dependencias') {
      steps {
        // Bloquea si hay vulnerabilidades HIGH o CRITICAL en dependencias de prod.
        sh 'npm audit --omit=dev --json > reports/npm-audit.json || true'
        sh 'npm audit --omit=dev --audit-level=high'    // exit!=0 si high/critical -> bloquea
      }
    }

    stage('6. Pruebas de seguridad (ASVS)') {
      steps { sh 'npm run test:ci' }   // Jest -> junit; cualquier fallo bloquea
      post {
        always { junit allowEmptyResults: true, testResults: 'reports/junit.xml' }
      }
    }

    stage('7. Compilación') {
      steps {
        sh 'docker build -t pnk-carta:${GIT_COMMIT_SHORT} .'
      }
    }

    stage('8. Despliegue (solo si pasaron las compuertas)') {
      when {
        expression {
          // 'branch' solo aplica en pipelines multibranch; en un pipeline de
          // una sola rama se evalúa GIT_BRANCH (p. ej. 'origin/feature/...').
          def rama = (env.GIT_BRANCH ?: '').replaceAll('^origin/', '')
          return params.DEPLOY_ENABLED && rama in ['main', 'qa', 'feature/cuarta-evaluacion']
        }
      }
      steps {
        withCredentials([usernamePassword(credentialsId: 'aws-deploy-creds',
            usernameVariable: 'AWS_ACCESS_KEY_ID', passwordVariable: 'AWS_SECRET_ACCESS_KEY')]) {
          sh '''
            chmod +x deploy/deploy.sh
            ./deploy/deploy.sh "$DEPLOY_ENV" "$GIT_COMMIT_SHORT"
          '''
        }
      }
    }

    stage('8b. Despliegue autorizado (no ejecutado)') {
      when { expression { return !params.DEPLOY_ENABLED } }
      steps {
        echo "COMPUERTAS OK -> DESPLIEGUE AUTORIZADO para ${env.GIT_COMMIT_SHORT}."
        echo "DEPLOY_ENABLED=false: no se ejecuta el despliegue real (evidencia de AWS en docs/evidencia/aws_despliegue.txt)."
      }
    }
  }

  post {
    always {
      archiveArtifacts artifacts: 'reports/**', allowEmptyArchive: true
      sh 'docker rm -f "$PG_CONTAINER" >/dev/null 2>&1 || true'
    }
    failure {
      echo "PIPELINE BLOQUEADO: una compuerta de seguridad falló. Se OMITE el despliegue."
    }
    success {
      script {
        if (params.DEPLOY_ENABLED) {
          echo "Pipeline OK. Commit ${env.GIT_COMMIT_SHORT} desplegado en ${env.DEPLOY_ENV}."
        } else {
          echo "Pipeline OK. Todas las compuertas pasaron para el commit ${env.GIT_COMMIT_SHORT}. Despliegue autorizado (no ejecutado: DEPLOY_ENABLED=false)."
        }
      }
    }
  }
}
