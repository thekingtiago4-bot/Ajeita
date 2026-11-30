# Status do projeto

_Atualizado em 2026-11-30, ao fim da sessão 1. Sprints 0, 1 e 2 concluídas._

## Resumo

| Sprint                               | Status       | Commit           |
| ------------------------------------ | ------------ | ---------------- |
| 0 — Planejamento e arquitetura       | ✅ concluída | `docs: sprint 0` |
| 1 — Monorepo, infra e design system  | ✅ concluída | `feat: sprint 1` |
| 2 — Banco, autenticação e permissões | ✅ concluída | `feat: sprint 2` |
| 3 — App do cliente                   | ⏭️ próxima   | —                |

## Funcionalidades concluídas

**Documentação:** `CLAUDE.md` e `docs/` (produto, arquitetura, design system, banco, segurança, monetização, roadmap, decisões DEC-001…016).

**Monorepo:** Turborepo + pnpm (linker `hoisted`), TS 6.0 strict, ESLint flat config compartilhado (type-checked), Prettier, ESM em todos os pacotes Node.

**`@ajeita/tokens`:** paleta Mata/Ocre/Pedra, temas claro e escuro, tipografia (Bricolage Grotesque + Figtree), espaçamento 4 pt, raios, elevação, movimento, CSS variables geradas para o web. Teste automático de contraste WCAG AA (pegou e corrigiu 3 cores reprovadas).

**`@ajeita/shared`:** dinheiro em centavos + formatação BRL, preço/comissão/taxa do cliente (plano Pro), estimativa de urgentes (noturno, faixa), cancelamento (PRODUCT §4.8), mascaramento de contato no chat (inclui números por extenso e "arroba"), média bayesiana, avaliação cega, máquina de estados do agendamento, telefone/CPF/CEP, schemas zod, catálogo de 26 categorias em 7 grupos.

**`@ajeita/db`:** schema Prisma 7 completo do MVP (31 tabelas: identidade, sessões, consentimentos LGPD, profissionais, KYC, catálogo, pedidos, propostas, agendamentos, despacho, chat, notificações, pagamentos, razão de partidas dobradas, repasses, webhooks, disputas, avaliações, denúncias, auditoria). PostGIS `geography(Point,4326)` com índices GiST, CHECKs de integridade escritos à mão, seed idempotente (catálogo + admin de dev). Sem drift entre schema e migration.

**API (NestJS 12):** `/v1/health`, `/v1/health/ready`; auth por OTP (`/auth/otp/request`, `/auth/otp/verify`, `/auth/refresh`, `/auth/logout`); `/me` (GET/PATCH); `/catalog/categories` (público); `/admin/stats` (ADMIN/SUPPORT). Guard global privado por padrão, `@Public`, `@Roles`, envelope de erro padronizado, helmet, CORS restrito, rate limit, logs pino sem PII, SMS fake com bloqueio em produção. Revisão de segurança feita por subagente; os 9 achados confirmados foram corrigidos com testes (ver SECURITY §6).

**Web (Next.js 16):** landing pública responsiva usando tokens e catálogo compartilhados, cabeçalhos de segurança.

**Mobile (Expo SDK 58 + Expo Router):** fontes, splash, tema, design system nativo (Text, Button, Card, Chip, Badge, Avatar, RatingSummary, PriceTag, CategoryTile, ProCard, TextField, ListItem, EmptyState/ErrorState/Skeleton, Screen/Section), registro de ícones curado, Home do cliente (dados de demonstração) e galeria `/design-system`.

**Infra:** `docker-compose.yml` (postgis, redis, minio, mailpit), Dockerfile multi-stage não-root da API, CI no GitHub Actions (format, build, lint, typecheck, unit, integração com PostGIS, audit), Dependabot.

## Testes executados (saída real, 2026-11-30)

- `pnpm turbo run build lint typecheck test test:integration --force` → **25/25 tarefas com sucesso**.
- tokens: 28 testes · shared: 44 · mobile: 8 (jest-expo) · API: 38 (16 unitários + 22 de integração contra PostgreSQL 16 + PostGIS 3.4).
- `pnpm format:check` → ok.
- `pnpm audit --prod --audit-level high` → 0 alta/crítica; 4 moderadas em ferramentas de build do Expo (`glob`, `minimatch`, sem exposição em runtime).
- Smoke manual: API real com OTP → verify → `/me` 200 → `/admin/stats` 403 para cliente; o log não contém o telefone completo.
- `expo export` Android (Hermes, 3,6 MB) e web ok; screenshots em `docs/screens/`.
- Imagem Docker da API construída e executada: `/v1/health/ready` ok, processo como usuário `node`.

## Arquivos principais

`CLAUDE.md`, `docs/*`, `packages/{config,tokens,shared,db}`, `apps/api/src/**`, `apps/api/test/**`, `apps/web/app/**`, `apps/mobile/{app,src}/**`, `docker-compose.yml`, `apps/api/Dockerfile`, `.github/workflows/ci.yml`.

## Problemas conhecidos / limitações

- **Nome "Ajeita" é provisório:** falta busca no INPI, na Play Store e de domínio (DEC-001). Bloqueia o lançamento, não o desenvolvimento.
- CI do GitHub ainda não rodou: o repositório não tem remoto. Localmente, o mesmo pipeline passa.
- Build Docker neste ambiente exigiu injetar a CA do proxy da sessão em um Dockerfile derivado temporário (o Dockerfile do repositório não mudou). Imagem com 420 MB; dá para otimizar (prune do Prisma CLI no runtime).
- Itens de segurança pendentes listados em SECURITY §6 (Redis no throttler, orçamento de SMS, tolerância a refresh paralelo etc.).
- Home do app usa dados de demonstração (`src/lib/demo.ts`) até a Sprint 3/5.
- Modo escuro definido nos tokens, mas desativado no app (`userInterfaceStyle: light`).

## Ambiente local (sessões de nuvem do Claude)

```bash
pg_ctlcluster 16 main start          # Postgres 16 + PostGIS (instalado via apt nesta sessão)
# usuário ajeita/ajeita_dev (superuser só local, para CREATE EXTENSION), bancos ajeita_dev e ajeita_test
cp packages/db/.env.example packages/db/.env && cp apps/api/.env.example apps/api/.env
pnpm db:deploy && pnpm db:seed
```

Se o container for novo: `apt-get install -y postgresql-16-postgis-3` e recriar usuário/bancos (comandos no histórico do CLAUDE.md §9).

## Próxima tarefa prioritária — Sprint 3 (app do cliente)

1. Cliente HTTP no app (fetch tipado com `@ajeita/shared`, refresh automático, tokens no `expo-secure-store`) + TanStack Query.
2. Fluxo de login: telefone → OTP (autofill) → nome + termos (422 `AUTH_PROFILE_REQUIRED`) → Home.
3. Navegação em abas do cliente (Início · Pedidos · Mensagens · Perfil) com grupos `(auth)` e `(client)`.
4. Catálogo vindo de `/v1/catalog/categories` com fallback local; tela de categoria e perfil do profissional (dados mock até a Sprint 5).
5. Endereços: CRUD na API (`/v1/me/addresses`, com ponto PostGIS) + tela.
6. Screenshots 360/412 com fonte 1,0× e 1,3×; estados vazio/erro/carregando.
