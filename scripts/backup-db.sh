#!/usr/bin/env bash
# Backup diário do banco, guardado FORA da VPS (SRS 2.3), com retenção de 30
# dias (RN-L5: a política de privacidade informa que backups expiram em até
# 30 dias, o que importa para a exclusão de conta).
#
# Uso, na VPS, pelo cron (todo dia às 3h):
#   0 3 * * *  /app/scripts/backup-db.sh >> /var/log/estagia-backup.log 2>&1
#
# Variáveis (lidas do ambiente ou do .env na raiz do projeto):
#   DB_USERNAME, DB_DATABASE   credenciais do Postgres (as mesmas da API)
#   DB_CONTAINER               container do Postgres (padrão: postgres_estagiovagas)
#   BACKUP_DIR                 pasta local temporária (padrão: /var/backups/estagia)
#   BACKUP_REMOTE              destino rclone FORA da VPS, ex.: "gdrive:vagasup-backups"
#   BACKUP_RETENTION_DAYS      padrão 30
#   BACKUP_LOCAL_ONLY          "true" aceita backup só na VPS (sem BACKUP_REMOTE)
#
# Sem BACKUP_REMOTE o dump é feito, mas o script termina com erro: backup que
# só existe na própria VPS some junto com ela, e o cron precisa acusar isso.
# A exceção é BACKUP_LOCAL_ONLY=true, para quando a cópia externa ainda não
# existe (ex.: antes de configurar o rclone).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [[ -f "$ROOT/.env" ]]; then
  # Só as variáveis que este script usa, sem executar o .env.
  while IFS='=' read -r key value; do
    case "$key" in
      DB_USERNAME|DB_DATABASE|DB_CONTAINER|BACKUP_DIR|BACKUP_REMOTE|BACKUP_RETENTION_DAYS|BACKUP_LOCAL_ONLY)
        if [[ -z "${!key:-}" ]]; then export "$key=${value%$'\r'}"; fi ;;
    esac
  done < <(grep -E '^[A-Z_]+=' "$ROOT/.env")
fi

: "${DB_USERNAME:?DB_USERNAME não definido}"
: "${DB_DATABASE:?DB_DATABASE não definido}"
DB_CONTAINER="${DB_CONTAINER:-postgres_estagiovagas}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/estagia}"
BACKUP_RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"

mkdir -p "$BACKUP_DIR"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
file="$BACKUP_DIR/${DB_DATABASE}-${stamp}.dump"

# Formato custom (-Fc): comprimido e restaurável com pg_restore, tabela a
# tabela se preciso. Grava primeiro num .partial para um dump interrompido
# nunca parecer um backup válido.
docker exec "$DB_CONTAINER" pg_dump -U "$DB_USERNAME" -d "$DB_DATABASE" -Fc > "$file.partial"
mv "$file.partial" "$file"

# Confere que o arquivo é um dump legível antes de mandá-lo embora.
docker exec -i "$DB_CONTAINER" pg_restore --list < "$file" > /dev/null
echo "[backup] dump ok: $file ($(du -h "$file" | cut -f1))"

# Retenção local.
find "$BACKUP_DIR" -name "${DB_DATABASE}-*.dump" -type f -mtime +"$BACKUP_RETENTION_DAYS" -delete

if [[ -z "${BACKUP_REMOTE:-}" ]]; then
  if [[ "${BACKUP_LOCAL_ONLY:-false}" == "true" ]]; then
    echo "[backup] BACKUP_LOCAL_ONLY=true: cópia guardada SÓ na VPS (sem destino fora dela)"
    exit 0
  fi
  echo "[backup] ERRO: BACKUP_REMOTE não definido; o backup ficou só na VPS" >&2
  exit 2
fi

rclone copy "$file" "$BACKUP_REMOTE"
rclone delete "$BACKUP_REMOTE" --min-age "${BACKUP_RETENTION_DAYS}d" --include "${DB_DATABASE}-*.dump"
echo "[backup] enviado para $BACKUP_REMOTE"
