#!/usr/bin/env bash
# No servidor (Ubuntu), dentro da pasta do projeto: bash deploy/instalar.sh endereco-do-site
# Pode rodar de novo para atualizar: os segredos e os dados são mantidos.
set -euo pipefail
cd "$(dirname "$0")/.."

site="${1:-}"
if [[ ! "$site" =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+$ ]]; then
  echo "Uso: bash deploy/instalar.sh endereco (sem https://, ex.: meusite.duckdns.org)" >&2
  exit 1
fi

if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sudo sh
fi

if [[ ! -f .env ]]; then
  umask 077
  sed -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(openssl rand -hex 24)|" \
      -e "s|^DJANGO_SECRET_KEY=.*|DJANGO_SECRET_KEY=$(openssl rand -hex 40)|" \
      -e "s|^COMPOSE_PROFILES=.*|COMPOSE_PROFILES=publico|" .env.example > .env
  printf '\nCOMPOSE_FILE=compose.yml:compose.deploy.yml\nSITE_ADDRESS=\n' >> .env
fi
sed -i "s|^SITE_ADDRESS=.*|SITE_ADDRESS=$site|" .env

sudo docker compose up -d --build --wait --wait-timeout 300
echo "No ar: https://$site (o certificado pode levar um minuto)"
