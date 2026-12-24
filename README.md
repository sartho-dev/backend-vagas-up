# Estagia CG — back-end

API da plataforma de vagas de estágio, emprego e jovem aprendiz de Campo Grande. Candidatos se candidatam e mantêm o perfil; responsáveis publicam vagas pelos seus anunciantes; administradores verificam anunciantes, julgam denúncias e cadastram patrocínios. A única cobrança é acelerar uma vaga, por PIX no Abacate Pay.

Node 22 · TypeScript 5.9 · Express 5 · TypeORM · PostgreSQL 15 · Vitest

O documento de requisitos (SRS v4.9) está em [`docs/EstagiaAqui_Requisitos_v4_9.md`](docs/EstagiaAqui_Requisitos_v4_9.md) — markdown convertido do PDF original, que segue na mesma pasta. O plano de tarefas está em [`docs/TASKS.md`](docs/TASKS.md), e o contrato da API em [`docs/API_CONTEXT.md`](docs/API_CONTEXT.md).

---

## Subindo o projeto

A aplicação roda **dentro do Docker**. O `.env` aponta `DB_HOST` para o nome do serviço do compose (`db-vagas`), que não resolve a partir da sua máquina — por isso `npm run dev` direto no host não funciona sem alterar o `.env`.

```bash
cp .env.example .env     # preencha as senhas
docker compose up -d --build
```

| Serviço | No host | No container |
|---|---|---|
| API | http://localhost:3001 | `3000` |
| Swagger | http://localhost:3001/api-docs | — |
| Postgres (dev) | `localhost:5436` | `db-vagas:5432` |

As portas do host são 3001 e 5436 para não conflitarem com outros projetos da máquina. A porta interna é sempre a padrão — quem traduz é o mapeamento `host:container` no `docker-compose.yml`.

> O log da aplicação imprime `http://0.0.0.0:3000`, que é a visão de dentro do container. No navegador, use a porta do host.

### Criando o schema

`synchronize` é `false` em todos os ambientes: o schema vem sempre de migration.

```bash
docker exec -it api_estagio_vagas npm run migration:run
```

### Primeiro administrador

Não há cadastro público de admin. O primeiro é criado por script, com as credenciais vindas do ambiente:

```bash
docker exec -it api_estagio_vagas env \
  ADMIN_NAME="Nome Sobrenome" \
  ADMIN_EMAIL="admin@exemplo.com" \
  ADMIN_PASSWORD="uma-senha-de-10-a-64-chars" \
  npm run seed:admin
```

A senha segue a RN-A5 (10 a 64 caracteres, limite de 72 bytes do bcrypt).

---

## Rotas

| Prefixo | Quem acessa |
|---|---|
| `/api/v1/auth` | público (login, recuperação de senha) |
| `POST /api/v1/students` | público (cadastro) |
| `/api/v1/students/me/*` | candidatos (perfil, formações, candidaturas) |
| `GET /api/v1/courses` | público (lista de cursos) |
| `POST /api/v1/advertisers` | público (cadastro de anunciante) |
| `/api/v1/advertisers/me/*` | responsáveis (anunciante, equipe, verificação) |
| `/api/v1/vacancies/*` | responsáveis (vagas, acelerar vaga, candidaturas recebidas) |
| `/api/v1/talent/*` | responsáveis de anunciante verificado (banco de talentos) |
| `/api/v1/reports` | candidatos e responsáveis (denunciar vaga) |
| `/api/v1/notifications/*` | candidatos e responsáveis (sino) |
| `/api/v1/public/*` | público: busca e página de vagas, mural, patrocínios, Central de Segurança, "Anuncie aqui" |
| `/compartilhar/vagas/:slug` | público (cartão de prévia com Open Graph) |
| `/api/v1/admin/*` | administradores |

Rotas do próprio perfil:

| rota | o que faz |
|---|---|
| `GET /api/v1/students/me` | perfil próprio, **com CPF completo** (Anexo A) |
| `PATCH /api/v1/students/me` | nome, telefones, cidade, escolaridade, visibilidade, perfil profissional |
| `PATCH /api/v1/students/me/password` | troca de senha; exige a atual e **encerra todas as sessões** (RN-A3) |
| `GET/POST /api/v1/students/me/formations` | formações do candidato (RF11) |
| `PATCH/DELETE /api/v1/students/me/formations/:id` | edita ou remove uma formação |

As formações ficam sob `/me` de propósito: o dono vem da sessão, então **não existe caminho para alcançar a formação de outra pessoa**. A posse é filtro de banco (`WHERE student_id = :sessão`), não checagem no service — e por isso a formação alheia responde 404, não 403: dentro do escopo `/me` ela não existe, e um 403 confirmaria que aquele id existe em algum lugar.

Trocar o e-mail **não** passa pelo perfil: tem fluxo próprio, com confirmação.

Recuperação de senha e troca de e-mail:

| rota | sessão | o que faz |
|---|---|---|
| `POST /api/v1/auth/password-recovery` | não | pede o link. **Sempre 204**, exista ou não o e-mail |
| `POST /api/v1/auth/password-recovery/confirm` | não | redefine a senha e encerra todas as sessões |
| `POST /api/v1/auth/email-change` | sim | pede a troca; o link vai para o **endereço novo** |
| `POST /api/v1/auth/email-change/confirm` | não | conclui a troca e encerra todas as sessões |

Duas coisas que parecem detalhe e não são:

- O link da troca de e-mail vai para o **novo** endereço, nunca para o atual. É o que prova que a pessoa controla a caixa para a qual a conta vai passar — sem isso, quem achasse um navegador logado tomaria a conta e o dono perderia até o caminho de recuperação.
- A unicidade do e-mail (RN-A7) é conferida **no pedido e de novo na confirmação**. Entre os dois momentos, outra conta pode ter registrado o endereço.

### Autenticação

A API **não usa JWT**. O login devolve um token opaco de 256 bits, e a sessão vive no banco — é o que permite o logout encerrar de verdade e a desativação de uma conta cortar o acesso na requisição seguinte (RF01, RF20, RNF02).

Para o cliente, o uso é idêntico ao de um JWT:

```http
Authorization: Bearer <token>
```

O token não é decodificável: `accountId`, `role` e `idleTimeoutMinutes` vêm no corpo da resposta do login.

A sessão expira por **dois limites independentes** (RN-A3): 30 minutos **sem uso** e 8 horas desde o login. O segundo garante que uma sessão usada sem parar termine algum dia. Sair, trocar a senha ou ter a conta desativada encerra a sessão na hora.

Após **5 falhas seguidas** no mesmo e-mail, o login fica bloqueado por 15 minutos (RN-A4). A resposta do bloqueio é idêntica à de senha errada — qualquer diferença confirmaria ao atacante que o e-mail existe.

| variável | padrão | regra |
|---|---|---|
| `SESSION_IDLE_MS` | `1800000` (30 min) | RN-A3 |
| `SESSION_MAX_AGE_MS` | `28800000` (8 h) | RN-A3 |
| `LOGIN_MAX_ATTEMPTS` | `5` | RN-A4 |
| `LOGIN_BLOCK_MS` | `900000` (15 min) | RN-A4 |
| `RECOVERY_TOKEN_TTL_MS` | `1800000` (30 min) | RN-A6 |
| `INVITE_TOKEN_TTL_MS` | `259200000` (72 h) | RF22 |
| `CNPJ_LOOKUP_BASE_URL` | `https://minhareceita.org` | RN-V2 |
| `CNPJ_LOOKUP_TIMEOUT_MS` | `5000` | RN-V2 |

### Tokens de uso único e e-mail

Links enviados por e-mail — recuperação de senha, convite de responsável e confirmação de troca de e-mail — usam a tabela `single_use_tokens`. Como nas sessões, **só o hash SHA-256 é guardado**: um banco vazado não entrega nenhum link utilizável.

Duas garantias que valem conhecer antes de mexer:

- **O token é consumido na mesma transação da ação que ele autoriza.** Se a ação falhar, o rollback desfaz a marcação e o link continua válido. Se der certo, ele morre junto. A linha é travada com `pessimistic_write`, então dois cliques no mesmo link não executam a ação duas vezes.
- **Um pedido novo invalida o anterior** do mesmo tipo e destinatário (RN-A6). Token inexistente, já usado e expirado são indistinguíveis para quem chama — qualquer diferença viraria um oráculo.

O envio passa por `IEmailSender`. Sem `SMTP_HOST` e `SMTP_USER` configurados, o container escolhe o `ConsoleEmailSender`, que escreve o e-mail no log — assim o primeiro `npm run dev` numa máquina nova não quebra no fluxo de recuperação. Os testes injetam o `TestEmailSender`, que guarda em memória.

---

### Anunciante e responsável

O **anunciante não faz login** — quem entra no sistema são seus **responsáveis** (um anunciante pode ter vários; cada responsável pertence a um só). Por isso as rotas são `/advertisers/me`: o vínculo vem da sessão do responsável.

- O documento é validado pelo dígito verificador — CNPJ para PJ, CPF para PF — e é único. Isso é o que impede a mesma empresa de ter dois cadastros e usar a vaga gratuita duas vezes (RN-P1).
- Todo anunciante nasce **pendente** de verificação (RN-V1) e, até ser verificado, só publica a vaga gratuita (RN-V4).
- **Trocar o nome de exibição ou a razão social de um anunciante verificado o devolve para pendente** (RF23): o selo foi dado àquele nome, senão bastaria ser verificado como padaria e virar financeira.
- O anunciante precisa ter sempre ao menos um responsável ativo (RN-VG8). Para encerrar, desativa-se o anunciante.

### Verificação do anunciante

O selo de verificação é o que libera vaga paga, banco de talentos e o próprio selo na vaga (RN-V5). Ele é concedido **por um administrador**, nunca por automação: a consulta pública de CNPJ é apoio à decisão, não a decisão.

| rota | quem | o que faz |
|---|---|---|
| `POST /api/v1/advertisers/me/verification` | responsável | pede a verificação; carimba a hora do pedido (RF21) |
| `GET /api/v1/admin/advertisers/verification-queue` | admin | fila dos que **pediram**, do pedido mais antigo para o mais novo (RF30) |
| `GET /api/v1/admin/advertisers/:id` | admin | dados do anunciante + responsáveis, para conferir o vínculo |
| `GET /api/v1/admin/advertisers/:id/cnpj-lookup` | admin | consulta pública do CNPJ (RN-V2); só PJ |
| `PATCH /api/v1/admin/advertisers/:id/verification` | admin | verifica (com método) ou recusa (com motivo) |

- **Pendente sem pedido não entra na fila.** Todo anunciante nasce pendente; sem essa distinção a fila seria a lista de cadastros, não a de quem está esperando.
- **O método tem que bater com o tipo.** PJ verifica por `cnpj_lookup_email_domain` ou `cnpj_lookup_phone_call` (RN-V2); PF, por `video_call` (RN-V3). Verificar PJ por videochamada deixaria um registro de auditoria sem sentido.
- **Recusar exige motivo; verificar exige método.** O Zod usa união discriminada, então `{ decision: "verify", reason: ... }` é 400 — o registro nunca fica ambíguo.
- **Nenhuma imagem de documento é guardada** (RN-V3). Ficam só `verified_by`, `verified_at` e `verification_method` (RNF07), e `rejection_reason` na recusa.
- **A primeira decisão vence.** Dois admins decidindo ao mesmo tempo: o segundo recebe 409 e não sobrescreve.
- **Recusado pode pedir de novo**, e o novo pedido limpa a decisão anterior. Enquanto não pedir, o admin não decide de novo (409).
- A consulta pública depende de `CNPJ_LOOKUP_BASE_URL`. Vazia, o container usa o `UnavailableCnpjLookup`, e a rota responde `found: false` — a API sobe numa máquina sem acesso externo. Os testes injetam o `TestCnpjLookup`.

O limite de 3 vagas abertas para PF (RN-V3a), o bloqueio de publicação paga para não verificado (RN-V4) e o selo nas vagas vieram com as vagas (task 13 e 15); o acesso ao banco de talentos só para verificado (RN-V5), com a task 18.

---

### Vagas gratuitas e "acelerar vaga" (Abacate Pay)

Desde 23/12/2026, **toda vaga é publicada de graça**: o PIX manual por vaga saiu, junto com a fila de pagamentos do admin e a tabela de preço por tipo. Continua valendo que anunciante não verificado publica uma vaga só (RN-V4) e que pessoa física tem no máximo 3 abertas (RN-V3a).

A única cobrança é **acelerar a vaga**: o anunciante escolhe um pacote de 7, 15 ou 30 dias, paga um PIX gerado pelo [Abacate Pay](https://docs.abacatepay.com) (API v2) e, quando o pagamento cai, a vaga sobe para o topo da busca com o selo de destaque (`boosted: true`) até `boosted_until`. O destaque não passa do fim da vaga, e um segundo destaque pago começa quando o primeiro acaba.

| rota | o que faz |
|---|---|
| `GET /api/v1/vacancies/:id/boost` | destaque atual, os pacotes (preço e se cabem antes de a vaga sair do ar) e o PIX em aberto; se há PIX em aberto, confere com o Abacate Pay |
| `POST /api/v1/vacancies/:id/boost` | `{ days }` (7, 15 ou 30): gera o PIX e devolve `brCode` (copia e cola) e `qrCodeBase64` |
| `POST /api/v1/webhooks/abacatepay` | o Abacate Pay avisa que o PIX foi pago (`transparent.completed`) |
| `PATCH /api/v1/admin/settings/boost_price_7_days` (e `_15_days`, `_30_days`) | preço do pacote em reais (`"4.90"`); sem valor, vale o padrão |

- **Preço:** um preço por pacote. Padrão R$ 4,90 (7 dias), R$ 8,90 (15) e R$ 14,90 (30); o admin muda sem deploy, com mínimo de R$ 1,00, o menor PIX do Abacate Pay. Pacotes, e não dias soltos, porque a taxa do Abacate Pay é fixa por PIX: num PIX de R$ 1,00 ela come quase tudo.
- **Fim da vaga:** pacote que passa do fim da vaga não é vendido (409; a consulta marca `fits: false`).
- **Webhook:** confere o segredo (`X-Webhook-Secret` ou `?webhookSecret=`) e a assinatura HMAC-SHA256 do corpo cru (`X-Webhook-Signature`). Responde 200 para evento que não interessa, e o mesmo pagamento nunca soma dias duas vezes.
- **Sem webhook:** a consulta de estado pergunta ao Abacate Pay se o PIX foi pago. Serve enquanto o webhook não está cadastrado ou se ele falhar.
- **Histórico:** cada PIX fica em `vacancy_boosts` (dias, valor, quem pediu, quando pagou, período aplicado). As tabelas `payments` e `vacancy_prices` ficam no banco só como histórico.

| variável | o que faz |
|---|---|
| `ABACATEPAY_API_KEY` | chave da API v2. `abc_dev_…` é modo teste; `abc_prod_…` cobra de verdade. Vazia, acelerar responde 503 |
| `ABACATEPAY_WEBHOOK_SECRET` | o segredo cadastrado no webhook (32+ caracteres). Vazio, o webhook responde 503 |

Para ligar em produção: no painel do Abacate Pay, crie a chave v2 com as permissões `TRANSPARENT:CREATE` e `TRANSPARENT:READ`, e um webhook v2 para `https://<sua-api>/api/v1/webhooks/abacatepay` com o evento `transparent.completed` e o mesmo segredo do `.env`.

### Configuração

| rota | o que faz |
|---|---|
| `GET /api/v1/admin/settings` | todas as chaves conhecidas; não configurada vem com `value: null` |
| `PATCH /api/v1/admin/settings/:key` | altera uma configuração; `value: null` apaga |

As chaves são um enum fechado (`advertiser_community_url`, `sponsorship_contact`, `boost_price_7_days`, `boost_price_15_days`, `boost_price_30_days`), e cada uma valida o próprio valor.

### Rotina diária: validade das vagas

A RN-VG2 encerra a vaga 60 dias depois da publicação, sem renovação. A rotina (`VacancyMaintenanceService.runDaily`) faz três coisas:

1. **Encerra as vencidas** (abertas ou suspensas com `expires_at` no passado). As candidaturas em andamento viram `cancelada`, com histórico de autor vazio (sistema), e os candidatos recebem notificação e e-mail.
2. **Encerra as vagas no ar de anunciante desativado** (RN-VG7). A denúncia procedente que desativa o anunciante já faz isso na hora; a rotina é a rede de segurança.
3. **Avisa os responsáveis 7 dias e 1 dia antes** do encerramento. Se a rotina só rodar na véspera, sai só o aviso de 1 dia.

É **idempotente**: cada vaga é uma transação que reconfere a condição depois do lock, e os avisos são marcados em `vacancies.expiry_warned_7d_at` / `expiry_warned_1d_at` com UPDATE condicional. Rodar duas vezes no mesmo dia (ou em duas instâncias) não repete nada.

| variável | padrão | o que faz |
|---|---|---|
| `DAILY_JOBS_INTERVAL_MS` | `3600000` (1 h) | intervalo da rotina dentro do processo da API; `0` desliga |

Por padrão ela roda dentro da API, ao subir e depois de hora em hora (rodar mais de uma vez por dia só antecipa o encerramento). Para usar cron externo, desligue com `DAILY_JOBS_INTERVAL_MS=0` e agende:

```bash
docker exec api_estagio_vagas npm run jobs:daily
```

O script sai com código 1 se alguma vaga falhou; as outras seguem normalmente.

### Compartilhamento e origem de acesso

**RF42.** O front é um SPA, e o WhatsApp e o Instagram não executam JavaScript, então não enxergam metatags montadas no navegador. Por isso a API serve `GET /compartilhar/vagas/:slug`: um HTML com Open Graph (título · tipo · cidade, anunciante e selo de verificação) que redireciona a pessoa para `APP_BASE_URL/vagas/:slug`, mantendo o `?origem=`. A resposta pública da vaga traz esse endereço em `shareUrl`, e é ele que o botão "Compartilhar vaga" deve usar.

A arte para o Instagram sai em `GET /api/v1/admin/vacancies/:id/art?format=post|story`, como SVG de 1080×1080 ou 1080×1920. O painel converte para PNG no navegador (canvas) na hora de baixar. Gerar PNG no servidor exigiria uma biblioteca nativa de imagem e fontes instaladas no container.

**RF43.** Os links divulgados levam `?origem=instagram` (letras minúsculas, números, `-` e `_`, até 30; fora disso o marcador é ignorado, nunca 400). Contam como visita a busca e a página da vaga com origem; a página de compartilhamento não conta, porque quem bate nela primeiro são os robôs de prévia. A candidatura aceita `origem` no corpo, que o front repassa. A tabela `access_origin_stats` guarda só dia, origem e os dois contadores: nenhuma coluna liga a contagem a uma pessoa. Recarregar a página conta de novo, porque sem identificar ninguém não há como deduplicar. O relatório fica em `GET /api/v1/admin/access-origins?from=&to=`.

| variável | padrão | o que faz |
|---|---|---|
| `SHARE_BASE_URL` | `http://localhost:$PORT` | endereço público desta API, usado no `shareUrl` |
| `OG_IMAGE_URL` | vazio | imagem padrão do cartão de prévia; vazia, o cartão sai só com texto |

## Documentação da API

O Swagger fica em http://localhost:3001/api-docs e cobre as 80 operações da API. O token é declarado como `http`/`bearer` com `bearerFormat: opaque`, **nunca** `JWT`: a sessão é um token opaco guardado no banco (RN-A3), e declarar JWT faria ferramentas tentarem decodificá-lo.

**Os corpos de requisição são gerados dos mesmos schemas Zod que validam**, via `z.toJSONSchema` (Zod 4, alvo `openapi-3.0`), registrados em [`src/shared/docs/components.ts`](src/shared/docs/components.ts). Documentação escrita à mão mente em silêncio — alguém muda o validator, o comentário fica para trás, e o front confia no que está errado. Gerando da mesma fonte, a divergência deixa de ser possível.

O que o Zod não sabe — caminho, método, respostas de erro, quem precisa de token — fica em anotações `@swagger` junto de cada rota.

**Rota nova sem documentação quebra a suíte.** O teste `test/shared/swagger-coverage.test.ts` conta as rotas registradas no Express e compara com as operações documentadas. Ele não aponta qual ficou de fora (o Express 5 não expõe o prefixo de montagem de forma estável), mas falha com a contagem e o diff do commit mostra na hora.

---

## Testes

Os testes usam um Postgres próprio, na porta **5435**, isolado do banco de desenvolvimento. Um `.env.test` separado garante isso, e o setup aborta se `DB_DATABASE` não for `estagia_mais_test`.

```bash
npm run db:up:test     # sobe o Postgres de teste
npm test               # roda a suíte
npm run db:down:test   # derruba e apaga o volume
```

As migrations rodam **uma vez**, no `globalSetup`. Não as coloque em `setupFiles`: lá rodariam uma vez por arquivo de teste, em paralelo, e duas migrations simultâneas colidem ao criar a tabela `migrations`.

Pelo mesmo motivo, `fileParallelism: false` no `vitest.config.mts` — todos os arquivos compartilham um banco e cada um faz `TRUNCATE` no `beforeEach`.

---

## Migrations

Rode sempre dentro do container, onde o `node_modules` está completo:

```bash
docker exec -it api_estagio_vagas npm run migration:run
docker exec -it api_estagio_vagas npm run migration:revert
```

O script `migration:generate` tem o nome **`Init` fixo**, então serve só para a primeira. Para gerar uma com outro nome, chame o CLI direto:

```bash
docker exec -it api_estagio_vagas npx typeorm-ts-node-commonjs \
  migration:generate src/shared/database/migrations/AddCompany \
  -d src/shared/database/data-source.ts
```

As migrations são importadas **estaticamente** em `data-source.ts`, não por glob — sob o Vitest o TypeORM faria `require()` nos `.ts` e o Node não os parseia. **Ao criar uma migration nova, adicione a classe ao array `migrations`**, senão ela não roda nos testes.

Nunca edite uma migration já aplicada; crie outra.

---

## Estrutura

```
src/
  modules/<modulo>/
    schema/        entidades TypeORM (*.schema.ts)
    repository/    acesso a dados, 1 classe por agregado
    service/       regras de negócio
    controller/    HTTP, sem regra
    validators/    schemas Zod
    interfaces/    contratos dos repositórios
  shared/
    container/     injeção de dependências (buildContainer)
    database/      data-source, migrations, seeds
    middleware/    errorHandler, asyncHandler
    services/      PasswordHasher, EmailRegistry
```

Convenções:

- **Código em inglês, mensagens de erro em português** — o usuário final é brasileiro, e a RN-A1 exige a string exata `"E-mail ou senha inválidos"`.
- Senhas com bcrypt, custo mínimo 12 (RNF01), centralizado no `PasswordHasher`.
- Chaves primárias UUID; CPF e CNPJ são únicos, nunca chave. A exceção é `vacancy_prices`, cuja PK é o tipo da vaga — veja o porquê acima.
- Desativação lógica (`active = false`), nunca exclusão física (RNF06).
- Datas em `timestamptz`, fuso `America/Campo_Grande`.

### Regras do candidato que valem conhecer

- **Idade mínima: 14 anos** (RN-C1), em `MIN_AGE_YEARS`, calculada no fuso de Campo Grande.
- **Visibilidade do perfil** (RN-C9): `oculto` (padrão), `so_verificados`, `publico`. **Menor de 18 não pode escolher `publico`** — travado no cadastro (validator) e na edição (service).
- **Link de currículo** (RN-C10): só `https` e só de domínios permitidos (Google Drive, OneDrive, Dropbox, LinkedIn, GitHub, Canva). O sistema **nunca armazena o arquivo**.
- **CPF** (Anexo A): o candidato vê o próprio, o administrador vê todos, o anunciante **nunca**. O helper `maskCpf` existe para a trava do anunciante (tasks 17 e 18).
- **Telefone é opcional** (RF10) e cada número carrega a marca de WhatsApp (RN-C11).

---

## Entrega e operação

### Variáveis de ambiente

Todas estão no [`.env.example`](.env.example). As que mudam por ambiente:

| variável | para quê |
|---|---|
| `DB_*` | conexão com o Postgres |
| `APP_BASE_URL` | endereço do front: links dos e-mails, redirecionamento do compartilhamento e origem liberada no CORS |
| `SHARE_BASE_URL` | endereço público desta API, usado no `shareUrl` das vagas |
| `SMTP_*`, `EMAIL_FROM` | envio de e-mail; sem `SMTP_HOST`/`SMTP_USER` o e-mail vai para o log |
| `CNPJ_LOOKUP_BASE_URL` | consulta pública de CNPJ na verificação; vazia, a consulta responde `found: false` |
| `DAILY_JOBS_INTERVAL_MS` | rotina diária dentro da API; `0` desliga (use o cron) |
| `OG_IMAGE_URL` | imagem padrão do cartão de prévia |
| `TRUST_PROXY_HOPS` | quantos proxies há na frente da API (IP real no bloqueio de login) |

### Scripts

| desenvolvimento (TypeScript, `ts-node`) | produção (JS compilado, dentro da imagem) | o que faz |
|---|---|---|
| `npm run migration:run` / `migration:revert` | `npm run migration:run:prod` / `migration:revert:prod` | aplica / desfaz a última migration |
| `npm run seed:admin` | `npm run seed:admin:prod` | cria o primeiro administrador |
| `npm run jobs:daily` | `npm run jobs:daily:prod` | roda a rotina diária uma vez (para cron) |
| `npm run dev` | `npm start` | sobe a API |
| — | — | `scripts/backup-db.sh` (roda na VPS, fora do container): backup do banco fora da VPS, com retenção de 30 dias |

A imagem de produção só leva o `dist/` e as dependências de produção, sem `src/` nem `ts-node`, por isso os scripts têm a versão `:prod`. O build de produção usa o `tsconfig.build.json` (só `src/`, saída em `dist/main.js`).

### Deploy na VPS

Arquivos: [`Dockerfile`](Dockerfile) (produção, multi-stage, roda sem root), [`docker-compose.prod.yml`](docker-compose.prod.yml) e [`deploy/Caddyfile.example`](deploy/Caddyfile.example). O `docker-compose.yml` e o `Dockerfile.dev` continuam sendo os de desenvolvimento.

No compose de produção **o banco não publica porta** (só a API o alcança, pela rede interna) e a API publica a 3000 só em `127.0.0.1`: quem fala com a internet é o proxy reverso com HTTPS.

Uma vez, na VPS (Ubuntu):

```bash
# 1. Docker e Caddy
curl -fsSL https://get.docker.com | sh
sudo apt install -y caddy
# 2. Firewall: só SSH, HTTP e HTTPS
sudo ufw allow OpenSSH && sudo ufw allow 80 && sudo ufw allow 443 && sudo ufw enable
# 3. Código e configuração
git clone <repositório> /opt/estagia && cd /opt/estagia
cp .env.example .env   # preencha: senhas fortes, URLs https, SMTP, NODE_ENV=production
```

Com o DNS do domínio (registro A) apontando para o IP da VPS:

```bash
# 4. HTTPS: copie o exemplo, troque o domínio e recarregue
sudo cp deploy/Caddyfile.example /etc/caddy/Caddyfile && sudo systemctl reload caddy
# 5. Sobe banco e API, aplica as migrations e cria o primeiro admin
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml exec api npm run migration:run:prod
docker compose -f docker-compose.prod.yml exec -e ADMIN_NAME="Nome" -e ADMIN_EMAIL="admin@dominio" -e ADMIN_PASSWORD="..." api npm run seed:admin:prod
```

Depois, pelo painel ou pela API de admin, configure `sponsorship_contact` (e, se quiser, os preços dos pacotes de destaque, `boost_price_*_days`), e agende o backup (seção abaixo).

Para atualizar:

```bash
git pull
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml exec api npm run migration:run:prod
```

A rotina diária roda dentro da API; com uma instância só, não precisa de cron.

### HTTPS (RNF02)

A API não termina TLS: fica atrás de um proxy reverso (Nginx, Caddy ou o balanceador da nuvem) que serve HTTPS e repassa para a porta 3000. O `helmet` já envia `Strict-Transport-Security`, e `TRUST_PROXY_HOPS` precisa bater com o número de proxies para o Express enxergar o IP real. O front e o `SHARE_BASE_URL` devem usar `https://` em produção.

### Backup diário (SRS 2.3, RN-L5)

[`scripts/backup-db.sh`](scripts/backup-db.sh) faz `pg_dump -Fc` do container do banco, confere que o arquivo é restaurável (`pg_restore --list`), envia para `BACKUP_REMOTE` com o [rclone](https://rclone.org) e apaga, lá e localmente, os backups com mais de 30 dias. O prazo de 30 dias é o que a política de privacidade promete (RN-L5). Sem `BACKUP_REMOTE`, o dump é feito, mas o script sai com erro, para o cron acusar que o backup ficou só na VPS.

```bash
# na VPS, uma vez: instale o rclone e configure o destino (ex.: Backblaze B2)
rclone config
# crontab -e
0 3 * * *  BACKUP_REMOTE=b2:estagia-backups /app/scripts/backup-db.sh >> /var/log/estagia-backup.log 2>&1
```

Para restaurar:

```bash
docker exec -i postgres_estagiovagas pg_restore -U "$DB_USERNAME" -d "$DB_DATABASE" --clean --if-exists < arquivo.dump
```

### Auditoria (RNF07)

| o que | quem e quando |
|---|---|
| mudança de situação da candidatura | `application_history`: situação anterior e nova, autor (vazio = sistema), observação, data |
| verificação do anunciante | `advertisers.verified_by`, `verified_at`, método e motivo da recusa |
| acelerar vaga | `vacancy_boosts.requested_by`, `paid_at`, período aplicado |
| julgamento de denúncia | `reports.resolved_by`, `resolved_at` |
| preço de vaga e configuração | `vacancy_prices.updated_by`, `settings.updated_by` |
| patrocínio | `sponsorships.created_by`, `updated_by` |
| criação de administrador | `admins.created_by` |

### Acessibilidade e responsividade (RNF05)

São metas do front. Do lado da API: as mensagens de erro vêm em português e prontas para mostrar, o mural devolve os dados para o esqueleto de carregamento (RNF04), e a Central de Segurança vem como conteúdo estruturado (títulos e itens), para o front montar com a semântica certa.

### Fora da v1

A exclusão de conta por anonimização (TASK 23) depende da pendência P5 do SRS (encarregado de dados, canal do titular e textos de termos e política). O resto do que ficou fora está na seção 9.3 do SRS.

---

## Armadilhas conhecidas

**Mexeu no `package.json`? `--build` não basta.** O compose monta `/app/node_modules` como volume anônimo e o reaproveita ao recriar o container, sobrepondo o `node_modules` novo da imagem:

```bash
docker compose rm -sfv api-vagas && docker compose up -d --build
```

O `-v` aí remove só os volumes anônimos desse serviço. **Não use `docker compose down -v`** para isso — aquele apaga o volume nomeado do Postgres e você perde o banco.

**Confira o diretório antes de rodar comandos de Docker ou npm.** Este repositório convive com outros projetos na mesma máquina; um `down -v` no diretório errado apaga o banco do projeto errado.

**O TypeScript está fixado em 5.9.** O TypeScript 7 é o porte nativo em Go e não expõe `ts.sys`, de que o `ts-node` depende — com ele, `npm run dev`, `seed:admin` e todas as migrations quebram com `Cannot read properties of undefined (reading 'fileExists')`. Não suba para 7 sem antes trocar o `ts-node` por algo compatível, e note que `tsx`/esbuild não implementam `emitDecoratorMetadata`, de que o TypeORM depende.

**Arquivos gerados pelo container nascem com dono `root`.** A pasta `src/shared/database/migrations/` foi criada pelo container e pertence a `root`, então `migration:generate` rodado no host falha com `EACCES`. Ou gere sempre pelo container, ou devolva a pasta para o seu usuário:

```bash
sudo chown -R "$USER:$USER" src/shared/database/migrations
```

**`POSTGRES_DB` só vale na primeira inicialização.** Mudou `DB_DATABASE` e o banco "não existe"? O volume foi criado com o nome antigo. Recrie o volume do Postgres daquele projeto.
