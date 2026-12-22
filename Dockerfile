# Imagem de produção. Desenvolvimento usa o Dockerfile.dev.

# FASE 1: compila o TypeScript (precisa das dependências de desenvolvimento).
FROM node:22 AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

# FASE 2: só o JS compilado e as dependências de produção.
FROM node:22-slim
WORKDIR /app

ENV NODE_ENV=production
# O fuso de negócio vem de APP_TIMEZONE (padrão America/Campo_Grande) e o
# main.ts o aplica ao processo; este TZ só vale para ferramentas do container.
ENV TZ=America/Campo_Grande

COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=builder /app/dist ./dist
COPY scripts/alerts-worker.cjs ./scripts/
# Script de backup e afins ficam fora da imagem: rodam na VPS, não aqui.

# Não roda como root.
USER node

EXPOSE 3000
CMD ["node", "dist/main.js"]
