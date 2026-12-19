#!/usr/bin/env bash
# Atualiza o VagasUp com o que está na main do GitHub (rodar como root).
# Fica em /empresa/infraestrutura/scripts/deploy-vagasup.sh
#
# Se algo falhar no meio, o que já estava no ar continua no ar: a imagem nova é
# compilada e as migrations rodam num container à parte antes de a API nova
# subir, e o site só é trocado depois do build.
set -euo pipefail

PROJ=/empresa/projetos/vagasup
API=$PROJ/backend-vagas-up
FRONT=$PROJ/frontend-vagas-up
SITE=$PROJ/site
DEPLOY=$API/deploy
COMPOSE=(docker compose -f "$DEPLOY/compose.yaml")

passo() { echo; echo "==> $*"; }

passo "Baixando o código mais novo"
git -C "$API" pull --ff-only
git -C "$FRONT" pull --ff-only

passo "API: compilando a imagem nova"
"${COMPOSE[@]}" build

passo "API: aplicando as migrations"
# Container à parte, sem subir a API nova ainda. Só aplica o que falta.
"${COMPOSE[@]}" run --rm --no-deps api npm run migration:run:prod

passo "API: subindo a versão nova"
"${COMPOSE[@]}" up -d
docker image prune -f >/dev/null

passo "Site: gerando o build (Node no Docker, sem instalar nada no servidor)"
set -a; . "$DEPLOY/.env"; set +a
# O endereço da API fica embutido no build do Vite (VITE_API_URL).
VITE_API_URL="${SHARE_BASE_URL%/}/api/v1"
# O build sai em $PROJ/build, FORA do repositório. O node_modules e o
# package-lock.json gerados pelo npm ficam no repo do front, ignorados pelo
# .gitignore dele.
BUILD=$PROJ/build
rm -rf "$BUILD" && mkdir -p "$BUILD"
docker run --rm -e VITE_API_URL="$VITE_API_URL" \
  -v "$FRONT":/app -v "$BUILD":/out -w /app node:22-bookworm-slim \
  sh -c "npm install --no-audit --no-fund --loglevel=error && npx vite build --outDir /out --emptyOutDir"

passo "Site: publicando"
mkdir -p "$SITE"
rsync -a --delete "$BUILD/" "$SITE/"

passo "Conferindo"
sleep 2
if curl -fsS -o /dev/null http://127.0.0.1:8081/api/v1/courses; then
  echo "    API respondendo"
else
  echo "    ATENÇÃO: API não respondeu — veja: docker logs vagasup-api"
  exit 1
fi
test -s "$SITE/index.html" && echo "    Site publicado em $SITE ($(find "$SITE" -type f | wc -l) arquivos)"
