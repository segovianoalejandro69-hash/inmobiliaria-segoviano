# Imagen multi-stage para la API de Nexo Inbox.
# El contexto de build es la raíz del repositorio (ver docker-compose.yml).
FROM node:20-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json* ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/

RUN npm install --prefix apps/api --no-audit --no-fund

COPY packages/shared ./packages/shared
COPY apps/api ./apps/api

RUN npm run db:generate --prefix apps/api \
 && npm run build --prefix apps/api

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3001

RUN addgroup -S nexo && adduser -S nexo -G nexo

COPY --from=builder /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/apps/api/prisma ./apps/api/prisma
COPY --from=builder /app/packages/shared ./packages/shared

USER nexo
EXPOSE 3001
CMD ["node", "apps/api/dist/apps/api/src/server.js"]
