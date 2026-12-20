# Deploy do VagasUp na VPS

Mesmo modelo do site de imóveis: Nginx entrega o site estático e faz o proxy
da API; o PostgreSQL é o compartilhado da empresa (`/empresa/infraestrutura`).

## Arquivos

| Arquivo | Vai para |
|---|---|
| `compose.yaml` | fica no repo; usado pelo deploy (`vagasup-api`, `127.0.0.1:8081:3000`) |
| `.env.example` | modelo do `deploy/.env` (o `preparar-vps.sh` cria o `.env` com senha forte) |
| `nginx-vagasup.conf` | `/empresa/infraestrutura/nginx/vagasup.conf` |
| `deploy.sh` | `/empresa/infraestrutura/scripts/deploy-vagasup.sh` |
| `backup.sh` | `/empresa/infraestrutura/scripts/backup-vagasup.sh` |
| `preparar-vps.sh` | roda uma vez, como root |

## Primeira vez na VPS

```bash
mkdir -p /empresa/projetos/vagasup && cd /empresa/projetos/vagasup
git clone https://github.com/sartho-dev/backend-vagas-up.git
git clone https://github.com/StrikerReaper4/frontend-vagas-up.git

/empresa/projetos/vagasup/backend-vagas-up/deploy/preparar-vps.sh
/empresa/infraestrutura/scripts/deploy-vagasup.sh
```

O `preparar-vps.sh` cria o banco `vagasup` e o usuário `vagasup_user` no
PostgreSQL compartilhado, instala a extensão `uuid-ossp`, configura o Nginx,
instala os scripts e liga o cron do backup (03:00, cópia local em
`/var/backups/vagasup`).

O `deploy-vagasup.sh` baixa o código, compila a API, roda as migrations e
publica o site em `/empresa/projetos/vagasup/site`.

### Primeiro administrador (uma vez)

```bash
docker compose -f /empresa/projetos/vagasup/backend-vagas-up/deploy/compose.yaml exec -T api \
  env ADMIN_NAME='Nome Sobrenome' ADMIN_EMAIL='admin@vagasup.com.br' ADMIN_PASSWORD='<senha forte>' \
  npm run seed:admin:prod
```

Não há admin padrão. O script é idempotente: se já existir administrador, não
faz nada.

## Atualizar o site

```bash
/empresa/infraestrutura/scripts/deploy-vagasup.sh
```

## Backup

```bash
/empresa/infraestrutura/scripts/backup-vagasup.sh
```

Por enquanto a cópia fica **só na VPS** (`BACKUP_LOCAL_ONLY=true` no
`deploy/.env`), com retenção de 30 dias. Quando o rclone/Google Drive existir:
configure o remote, preencha `BACKUP_REMOTE` e troque `BACKUP_LOCAL_ONLY` para
`false` — aí o script volta a exigir cópia fora da VPS.

## Quando o domínio existir

1. DNS: `A @` e `A api` → `189.24.31.22`, `CNAME www` → `vagasup.com.br`.
2. HTTPS: `certbot --nginx --redirect -d vagasup.com.br -d www.vagasup.com.br -d api.vagasup.com.br`
3. HTTP/2 (o certbot cria os blocos 443 sem ele): rode uma vez, como root,
   `sed -i 's/listen 443 ssl; # managed by Certbot/listen 443 ssl http2; # managed by Certbot/' /empresa/infraestrutura/nginx/vagasup.conf && nginx -t && systemctl reload nginx`.
