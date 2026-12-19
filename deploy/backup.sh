#!/usr/bin/env bash
# Backup diário do banco do VagasUp, chamado pelo cron (root).
# Fica em /empresa/infraestrutura/scripts/backup-vagasup.sh
#
# Carrega as variáveis do deploy/.env (DB_USERNAME, DB_DATABASE, DB_CONTAINER,
# BACKUP_DIR, BACKUP_REMOTE, BACKUP_LOCAL_ONLY...) e chama o
# scripts/backup-db.sh do repositório, que faz o dump, valida, aplica a
# retenção e — quando houver BACKUP_REMOTE — envia pelo rclone.
set -euo pipefail

PROJ=/empresa/projetos/vagasup
API=$PROJ/backend-vagas-up
ENV_FILE=$API/deploy/.env

if [ ! -f "$ENV_FILE" ]; then
  echo "[backup] ERRO: $ENV_FILE não existe (rode o preparar-vps.sh)" >&2
  exit 1
fi

set -a
. "$ENV_FILE"
set +a

exec "$API/scripts/backup-db.sh"
