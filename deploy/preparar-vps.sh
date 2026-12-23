#!/usr/bin/env bash
# Instalação INICIAL do VagasUp na VPS (rodar uma vez, como root).
# Pode rodar de novo sem estragar nada: o que já existe é mantido.
#
# Espera os repositórios clonados em:
#   /empresa/projetos/vagasup/backend-vagas-up
#   /empresa/projetos/vagasup/frontend-vagas-up
# e o PostgreSQL compartilhado da empresa rodando (container "postgres", rede
# "empresa"), como descrito em /empresa/infraestrutura/postgres/compose.yaml.
set -euo pipefail

INFRA=/empresa/infraestrutura
PROJ=/empresa/projetos/vagasup
API=$PROJ/backend-vagas-up
FRONT=$PROJ/frontend-vagas-up
DEPLOY=$API/deploy

passo() { echo; echo "==> $*"; }
senha() { openssl rand -hex 24; }

[ "$(id -u)" -eq 0 ] || { echo "ERRO: rode como root." >&2; exit 1; }
for dir in "$API" "$FRONT"; do
  [ -d "$dir/.git" ] || { echo "ERRO: repositório não encontrado em $dir (clone antes de rodar)." >&2; exit 1; }
done

passo "Nginx, certbot, rsync e cron"
export DEBIAN_FRONTEND=noninteractive
apt-get install -y -q nginx certbot python3-certbot-nginx rsync cron >/dev/null
rm -f /etc/nginx/sites-enabled/default
systemctl enable --now cron >/dev/null 2>&1 || true

passo "Conferindo o PostgreSQL compartilhado (container 'postgres', rede 'empresa')"
docker network inspect empresa >/dev/null 2>&1 || { echo "ERRO: rede Docker 'empresa' não existe." >&2; exit 1; }
if [ "$(docker inspect -f '{{.State.Running}}' postgres 2>/dev/null || true)" != "true" ]; then
  echo "ERRO: o container 'postgres' não está rodando." >&2
  echo "      Suba com: docker compose -f $INFRA/postgres/compose.yaml up -d --wait" >&2
  exit 1
fi

passo "Senhas do projeto ($DEPLOY/.env)"
if [ ! -f "$DEPLOY/.env" ]; then
  sed -e "s/^DB_PASSWORD=.*/DB_PASSWORD=$(senha)/" \
      -e "s/^ABACATEPAY_WEBHOOK_SECRET=.*/ABACATEPAY_WEBHOOK_SECRET=$(senha)/" \
      "$DEPLOY/.env.example" > "$DEPLOY/.env"
  chmod 600 "$DEPLOY/.env"
  echo "    criado com senha aleatória"
fi
set -a; . "$DEPLOY/.env"; set +a

passo "Banco '$DB_DATABASE' e usuário '$DB_USERNAME' dentro do PostgreSQL"
docker exec -i postgres psql -U postgres -v ON_ERROR_STOP=1 <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '$DB_USERNAME') THEN
    CREATE ROLE $DB_USERNAME LOGIN PASSWORD '$DB_PASSWORD';
  ELSE
    ALTER ROLE $DB_USERNAME LOGIN PASSWORD '$DB_PASSWORD';
  END IF;
END \$\$;
SELECT 'CREATE DATABASE $DB_DATABASE OWNER $DB_USERNAME'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = '$DB_DATABASE') \gexec
REVOKE CONNECT ON DATABASE $DB_DATABASE FROM PUBLIC;
GRANT CONNECT ON DATABASE $DB_DATABASE TO $DB_USERNAME;
SQL

passo "Extensão uuid-ossp no banco '$DB_DATABASE' (as migrations usam uuid_generate_v4)"
docker exec -i postgres psql -U postgres -d "$DB_DATABASE" -v ON_ERROR_STOP=1 \
  -c 'CREATE EXTENSION IF NOT EXISTS "uuid-ossp";'

passo "Nginx do domínio ($INFRA/nginx)"
# Só copia na primeira vez: depois o certbot acrescenta o HTTPS neste arquivo,
# e sobrescrever apagaria o certificado da configuração.
[ -f "$INFRA/nginx/vagasup.conf" ] || cp "$DEPLOY/nginx-vagasup.conf" "$INFRA/nginx/vagasup.conf"
ln -sf "$INFRA/nginx/vagasup.conf" /etc/nginx/sites-enabled/vagasup.conf
mkdir -p "$PROJ/site"
nginx -t && systemctl reload nginx

passo "Script de deploy e de backup ($INFRA/scripts)"
mkdir -p "$INFRA/scripts"
cp "$DEPLOY/deploy.sh" "$INFRA/scripts/deploy-vagasup.sh"
cp "$DEPLOY/backup.sh" "$INFRA/scripts/backup-vagasup.sh"
chmod +x "$INFRA/scripts/deploy-vagasup.sh" "$INFRA/scripts/backup-vagasup.sh"

passo "Cron: backup diário às 3h (cópia local na VPS; BACKUP_REMOTE fica para depois)"
mkdir -p "$BACKUP_DIR"
cat > /etc/cron.d/vagasup-backup <<'CRON'
# Backup diário do banco do VagasUp (03:00, horário do servidor).
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
0 3 * * * root /empresa/infraestrutura/scripts/backup-vagasup.sh >> /var/log/vagasup-backup.log 2>&1
CRON
chmod 644 /etc/cron.d/vagasup-backup
touch /var/log/vagasup-backup.log

passo "Pronto. Próximos passos:"
echo "  1) Publicar:       $INFRA/scripts/deploy-vagasup.sh"
echo "  2) Primeiro admin (uma vez):"
echo "     docker compose -f $DEPLOY/compose.yaml exec -T api env \\"
echo "       ADMIN_NAME='Nome Sobrenome' ADMIN_EMAIL='admin@vagasup.com.br' ADMIN_PASSWORD='<senha forte>' \\"
echo "       npm run seed:admin:prod"
echo "  3) Testar o backup: $INFRA/scripts/backup-vagasup.sh"
echo "  4) Quando o domínio existir, apontar o DNS e ligar o HTTPS:"
echo "     certbot --nginx --redirect -d vagasup.com.br -d www.vagasup.com.br -d api.vagasup.com.br"
