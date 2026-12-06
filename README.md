# Ajeita

Marketplace de serviços residenciais e socorro automotivo (Android primeiro).

**Demonstração interativa:** https://thekingtiago4-bot.github.io/Ajeita/demo/ — app rodando no navegador com dados fictícios (código de acesso `123456`).

- Contexto para desenvolvimento (humanos e agentes): [`CLAUDE.md`](CLAUDE.md)
- Status atual: [`docs/PROJECT_STATUS.md`](docs/PROJECT_STATUS.md)
- Produto, arquitetura e design: [`docs/`](docs)

## Início rápido

```bash
pnpm install
docker compose up -d
cp apps/api/.env.example apps/api/.env
pnpm db:migrate && pnpm db:seed
pnpm dev
```
