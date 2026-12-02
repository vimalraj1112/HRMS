// SuperLink HRMS: build and deploy with Docker Compose on the Jenkins host.
//
// Needs: Docker + the compose plugin on the agent, and the production settings
// file on the server at ENV_FILE (default /opt/superlink-hrms/.env, readable by
// the jenkins user; template: .env.production.example). No Jenkins credentials.
pipeline {
  agent any

  options {
    disableConcurrentBuilds()
    buildDiscarder(logRotator(numToKeepStr: '20'))
    timeout(time: 30, unit: 'MINUTES')
  }

  parameters {
    string(
      name: 'ENV_FILE',
      defaultValue: '/opt/superlink-hrms/.env',
      description: 'Path on the server to the production settings file.'
    )
    booleanParam(
      name: 'RUN_SEED',
      defaultValue: false,
      description: 'Demo only: add the sample company (17 employees, attendance, payroll). Leave OFF for real use. Needs SEED_* passwords in the env file.'
    )
  }

  environment {
    COMPOSE_PROJECT_NAME = 'superlink-hrms'
  }

  stages {
    stage('Checkout') {
      steps {
        checkout scm
      }
    }

    stage('Configure') {
      steps {
        sh '''
          if [ ! -r "$ENV_FILE" ]; then
            echo "Settings file $ENV_FILE is missing or not readable by $(whoami). See docs/DEPLOYMENT.md."
            exit 1
          fi
          cp "$ENV_FILE" .env
          chmod 600 .env
          docker compose config --quiet
        '''
      }
    }

    stage('Build') {
      steps {
        // Compiles and typechecks both apps inside the images; a broken build stops here.
        sh 'docker compose build --pull'
      }
    }

    stage('Deploy') {
      steps {
        sh 'RUN_SEED=${RUN_SEED} docker compose up -d --remove-orphans'
      }
    }

    stage('Health check') {
      steps {
        sh '''
          PORT=$(grep -E '^HRMS_WEB_PORT=' .env | cut -d= -f2)
          PORT=${PORT:-2100}
          for attempt in $(seq 1 30); do
            if curl -fsS "http://127.0.0.1:${PORT}/api/v1/health" > /dev/null; then
              echo "SuperLink HRMS is up on port ${PORT}"
              docker compose ps
              exit 0
            fi
            sleep 5
          done
          echo "Health check failed"
          docker compose ps
          docker compose logs --tail=150 migrate server
          exit 1
        '''
      }
    }
  }

  post {
    success {
      // Remove dangling layers from previous builds of any project (safe: only untagged images).
      sh 'docker image prune -f'
    }
    always {
      sh 'rm -f .env'
    }
  }
}
