# Status do projeto

_Atualizado em 2026-11-30, ao fim da sessão 1. Sprints 0, 1, 2 e 3 concluídas._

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

**Sprint 3 — app do cliente:**

- API: endereços (`GET/POST/PATCH/DELETE /v1/me/addresses`) com ponto PostGIS opcional, um único endereço padrão, limite de 10 por usuário (com lock), testes negativos de posse (IDOR).
- App: cliente HTTP tipado com refresh automático "single-flight", sessão no SecureStore, TanStack Query, rotas protegidas (`Stack.Protected`).
- Fluxo de entrada: boas-vindas → celular (máscara) → código (6 caixas, autofill de SMS, reenvio em 60 s) → nome + termos → Home.
- Abas Início · Pedidos · Mensagens · Perfil; busca de serviços com acentos ignorados; categoria (agendada/urgente, ordenação); perfil do profissional com pacotes, avaliações e CTA fixo; endereços (lista, padrão, remover, novo com GPS + geocodificação reversa do Android); dados pessoais.
- Novos componentes: OtpInput, Checkbox, ScreenHeader, BottomBar, Banner, Wordmark.
- Logs da API reduzidos a id/método/URL/status (DEC-019).

## Testes executados (saída real, 2026-11-30, após a Sprint 3)

- `pnpm turbo run build lint typecheck test test:integration --force` → **25/25 tarefas com sucesso**.
- **139 testes**: tokens 28 · shared 48 · API 45 (11 unitários + 34 de integração contra PostgreSQL 16 + PostGIS 3.4) · mobile 18 (incluindo o fluxo de cadastro completo pelo roteador real).
- `pnpm audit --prod --audit-level high` → 0 alta/crítica (4 moderadas em ferramentas de build do Expo).
- Teste visual de ponta a ponta: Playwright faz login real (OTP lido do log da API fake) e navega 15 telas em 360 e 412 dp sem erros de página; capturas em `docs/screens/mobile/`.
- Log verificado após requisição real: sem IP, user-agent ou telefone.
- Uma execução do pipeline falhou uma vez em `@ajeita/mobile#test` sob carga paralela e não se reproduziu; o timeout do Jest foi elevado para 20 s (testes de fluxo renderizam o app inteiro). Se reaparecer, investigar flakiness.

## Arquivos principais

`CLAUDE.md`, `docs/*`, `packages/{config,tokens,shared,db}`, `apps/api/src/**`, `apps/api/test/**`, `apps/web/app/**`, `apps/mobile/{app,src}/**`, `docker-compose.yml`, `apps/api/Dockerfile`, `.github/workflows/ci.yml`.

## Problemas conhecidos / limitações

- **Nome "Ajeita" é provisório:** falta busca no INPI, na Play Store e de domínio (DEC-001). Bloqueia o lançamento, não o desenvolvimento.
- Repositório: `github.com/thekingtiago4-bot/ajeita` (branch `main`). **CI do GitHub Actions verde** em 2026-11-30 (run 46377666623: format, build, lint, typecheck, unit, integração com PostGIS, audit). A primeira execução falhou no `format:check` porque o `next build` regenera `apps/web/next-env.d.ts`; corrigido ignorando o arquivo gerado no Prettier.
- Actions `checkout`/`setup-node`/`pnpm/action-setup` v4 rodam em Node 20 (aviso de descontinuação do GitHub); o Dependabot vai propor as atualizações.
- Build Docker neste ambiente exigiu injetar a CA do proxy da sessão em um Dockerfile derivado temporário (o Dockerfile do repositório não mudou). Imagem com 420 MB; dá para otimizar (prune do Prisma CLI no runtime).
- Itens de segurança pendentes listados em SECURITY §6 (Redis no throttler, orçamento de SMS, tolerância a refresh paralelo etc.).
- Categoria e perfil do profissional usam dados de demonstração (DEC-018) até a Sprint 5; botões de contratar exibem aviso de "próxima atualização".
- Fonte ampliada 1,3× e comportamento nativo (teclado, SMS autofill, GPS) ainda não validados em emulador/aparelho Android — não há emulador neste ambiente.
- Recarregar o app na web exige novo login (tokens só em memória, DEC-017) — esperado.
- Modo escuro definido nos tokens, mas desativado no app (`userInterfaceStyle: light`).

## Ambiente local (sessões de nuvem do Claude)

```bash
pg_ctlcluster 16 main start          # Postgres 16 + PostGIS (instalado via apt nesta sessão)
# usuário ajeita/ajeita_dev (superuser só local, para CREATE EXTENSION), bancos ajeita_dev e ajeita_test
cp packages/db/.env.example packages/db/.env && cp apps/api/.env.example apps/api/.env
pnpm db:deploy && pnpm db:seed
```

Se o container for novo: `apt-get install -y postgresql-16-postgis-3` e recriar usuário/bancos (comandos no histórico do CLAUDE.md §9).

## Próxima tarefa prioritária — Sprint 4 (app do profissional)

1. API: `ProfessionalProfile` (rascunho → envio → `PENDING_REVIEW`), categorias, área de atendimento (ponto-base + raio via PostGIS), disponibilidade semanal, pacotes; CPF criptografado (AES-256-GCM, chave por env).
2. KYC fake: upload de documento e selfie via URL pré-assinada (MinIO em dev) — `StorageProvider` + `KycProvider` com adapters fake.
3. Endpoints admin mínimos: listar pendentes, aprovar/reprovar (com auditoria); aprovação concede o papel `PROFESSIONAL`.
4. App: "Quero trabalhar no Ajeita" → onboarding em etapas com barra de progresso; troca de modo Cliente/Profissional no Perfil (grupo `(pro)` com abas Agenda · Oportunidades · Mensagens · Ganhos · Perfil).
5. Decidir as sugestões de produto em ROADMAP (recorrência, WhatsApp, preço justo, garantia, cidade-piloto).
