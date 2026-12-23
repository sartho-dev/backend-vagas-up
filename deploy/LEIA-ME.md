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

## Abacate Pay ("acelerar vaga")

A única cobrança do site é acelerar uma vaga, por PIX do Abacate Pay. A
confirmação do pagamento chega de dois jeitos: pelo webhook e pela tela
"Acelerar vaga", que consulta o Abacate Pay a cada 5 s. O webhook só funciona
com HTTPS, então antes do domínio só a consulta da tela confirma o pagamento.

### Chave e segredo (deploy/.env)

| Variável | O que pôr |
|---|---|
| `ABACATEPAY_API_KEY` | chave da API **v2**, com as permissões `TRANSPARENT:CREATE` e `TRANSPARENT:READ`. Permissão não se edita depois: se faltar, crie outra chave |
| `ABACATEPAY_WEBHOOK_SECRET` | o `preparar-vps.sh` gera um aleatório; veja com `grep ABACATEPAY_WEBHOOK_SECRET deploy/.env` |

Depois de mudar o `.env`, recrie o container:
`docker compose -f /empresa/projetos/vagasup/backend-vagas-up/deploy/compose.yaml up -d`.

### Webhook (depois do HTTPS)

No painel do Abacate Pay, em Integração → Webhooks → Criar webhook:

- **URL:** `https://api.vagasup.com.br/api/v1/webhooks/abacatepay`
- **Versão:** Webhook v2
- **Evento:** só `transparent.completed` (cobrança do checkout transparente
  paga). Cuidado: **não** é "Transferência concluída" (`transfer.completed`),
  que é o aviso de PIX *enviado* pela conta.
- **Secret:** o mesmo valor de `ABACATEPAY_WEBHOOK_SECRET`.

Chave, webhook e cobranças são separados por modo: o que foi criado no Modo
Teste (Sandbox) não vale em produção.

### Teste e produção

1. **Teste primeiro**, com o Modo Teste ligado no painel: chave `abc_dev_…` e
   webhook criado no modo teste. Acelere uma vaga e simule o pagamento
   (Modo Teste → simular, ou
   `POST https://api.abacatepay.com/v2/transparents/simulate-payment?id=<pix_char_…>`).
   A vaga deve ganhar o selo de destaque em poucos segundos, e o log do
   container mostra o `POST /api/v1/webhooks/abacatepay` com 200.
2. **Produção**, depois de a conta ser aprovada ("Ir para produção" no painel):
   crie a chave `abc_prod_…`, ponha no `ABACATEPAY_API_KEY`, recrie o
   container e **cadastre o webhook de novo, no modo produção**, com a mesma
   URL, o mesmo evento e o mesmo secret. A partir daí os PIX são de verdade.

### Preços

Os pacotes (7, 15 e 30 dias; padrão R$ 4,90, R$ 8,90 e R$ 14,90) mudam em
`/admin/precos`, sem deploy. O Abacate Pay cobra uma taxa fixa por PIX
(`platformFee` no aviso do webhook; a da conta está em Perfil → Taxas):
nenhum pacote pode ficar abaixo dela. A tabela da página "Para empresas" do
front tem os valores fixos e precisa de ajuste junto.

### Se o destaque não entrar

- Nenhuma chamada no log: o webhook está no modo errado (teste × produção),
  com o evento errado, ou a URL está diferente (tem que terminar em
  `/api/v1/webhooks/abacatepay`, sem barra no fim).
- Chamada com 401: o secret do painel não é o do `.env`.
- Chamada com 503: `ABACATEPAY_WEBHOOK_SECRET` vazio no `.env`.
- "acelerar vaga" responde 503: `ABACATEPAY_API_KEY` vazia; 502: a chave foi
  recusada pelo Abacate Pay (modo errado ou sem permissão).
