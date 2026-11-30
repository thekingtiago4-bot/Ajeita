# syntax=docker/dockerfile:1.7
# Build from the repo root: docker build -f apps/api/Dockerfile -t ajeita-api .
FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
WORKDIR /repo

FROM base AS build
COPY . .
RUN pnpm install --frozen-lockfile --filter @ajeita/api... \
 && pnpm turbo run build --filter @ajeita/api... \
 && pnpm --filter @ajeita/api deploy --prod --legacy /out

FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /out ./
USER node
EXPOSE 3333
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:3333/v1/health || exit 1
CMD ["node", "dist/main.js"]
