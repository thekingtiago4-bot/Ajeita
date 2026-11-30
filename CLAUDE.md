# CLAUDE.md — Ajeita

> **Leia primeiro, em toda sessão:** este arquivo → `docs/PROJECT_STATUS.md` → o doc da área que vai tocar.
> Ao encerrar a sessão, atualize `docs/PROJECT_STATUS.md` (o que foi feito, testes executados, problemas, próxima tarefa).

## 1. O que é

**Ajeita** (nome de trabalho — ver DEC-001) é um marketplace de serviços residenciais e de socorro
para o Brasil. Conecta clientes a profissionais avaliados: diarista, marido de aluguel, borracheiro,
guincho, piscineiro, jardineiro, pintor, eletricista, encanador, chaveiro e outros.

Lançamento inicial: **Android**, uma cidade-piloto, depois expansão. Detalhes em `docs/PRODUCT.md`.

## 2. Objetivos comerciais

1. Liquidez local: na cidade-piloto, ≥ 70% das solicitações recebem resposta em ≤ 15 min (agendadas) e ≤ 3 min (urgentes).
2. Confiança: avaliação média ≥ 4,6, taxa de disputa < 2% dos pedidos.
3. Receita: take rate líquido de 12–18% sobre GMV + assinatura Pro (ver `docs/MONETIZATION.md`).
4. Retenção: ≥ 35% dos clientes recontratam em 90 dias.

## 3. Regras de negócio essenciais (resumo — fonte: `docs/PRODUCT.md`)

- Uma conta (telefone verificado) pode ser **cliente** e **profissional**; papéis: `CLIENT`, `PROFESSIONAL`, `ADMIN`, `SUPPORT`.
- Dois modos de contratação:
  - **Urgente** (guincho, borracheiro, chaveiro, desentupimento): despacho por proximidade a profissionais online; preço estimado por tabela da categoria; primeiro aceite vence.
  - **Agendado**: cliente descreve o serviço → até 5 profissionais enviam proposta → cliente escolhe. Ou contratação direta de **pacote** com preço fixo do profissional.
- Pagamento **sempre dentro do app** (Pix/cartão), retido (escrow) até a conclusão; repasse ao profissional após confirmação do cliente ou 48h sem contestação.
- Comissão por categoria (padrão 15%); taxa de serviço ao cliente. Valores em **centavos inteiros** (`Int`), nunca float.
- Contato (telefone/e-mail/links) é **mascarado no chat** até existir agendamento pago.
- Avaliação **mútua e cega**: só após pedido concluído, janela de 14 dias, revelada quando ambos avaliam ou a janela expira.
- Nota exibida = média bayesiana; sempre mostrar **nº de serviços concluídos** e nº de avaliações.
- Profissional só recebe pedidos após KYC (documento + selfie) aprovado; categorias "dentro de casa" exigem antecedentes.
- Cancelamento: grátis até 2h antes (agendado) / 2 min após aceite (urgente); depois, taxa conforme `docs/PRODUCT.md`.

## 4. Stack (obrigatória)

| Camada                | Tecnologia                                                           |
| --------------------- | -------------------------------------------------------------------- |
| Linguagem             | TypeScript **strict** (TS 6.0.x — ver DEC-004)                       |
| Mobile                | React Native + Expo (SDK 58) + Expo Router                           |
| Web (landing + admin) | Next.js 16 (App Router)                                              |
| API                   | NestJS 12 (monólito modular)                                         |
| Banco                 | PostgreSQL 16 + PostGIS 3                                            |
| ORM                   | Prisma 7 (adapter `pg`) — SQL cru apenas para consultas geoespaciais |
| Monorepo              | Turborepo + pnpm workspaces                                          |
| Infra                 | Docker / docker-compose, GitHub Actions                              |

**Proibido:** Flutter/Dart; floats para dinheiro; nomes, marcas, ícones ou assets de terceiros.

## 5. Arquitetura (resumo — fonte: `docs/ARCHITECTURE.md`)

```
apps/
  api/      NestJS — REST /v1 + WebSocket (chat, rastreamento)
  mobile/   Expo — um único app com modos Cliente e Profissional
  web/      Next.js — landing pública e painel admin (/admin)
packages/
  config/   tsconfig e eslint compartilhados
  tokens/   design tokens (cores, tipografia, espaçamento) — fonte única para mobile e web
  shared/   schemas zod, tipos de DTO, regras puras (preço, comissão, cancelamento, máscara de contato)
  db/       schema Prisma, migrations, seed e client
```

Regras de dependência: `apps/*` podem importar `packages/*`; `packages/*` nunca importam `apps/*`;
`shared` e `tokens` não dependem de runtime (sem Node APIs, sem React).

## 6. Padrões de desenvolvimento

- Código, nomes e commits em **inglês**; textos de UI, docs e comunicação em **português (pt-BR)**.
- Commits: Conventional Commits (`feat(api): ...`, `fix(mobile): ...`, `docs: ...`).
- Regra de negócio pura vai para `packages/shared` com teste unitário; controllers finos, services com a lógica.
- Validação de entrada **sempre** com zod (schemas de `@ajeita/shared`) — o mesmo schema valida no app e na API.
- Toda rota da API é autenticada por padrão; rotas públicas usam `@Public()` explicitamente.
- Autorização por papel (`@Roles`) **e** por posse do recurso (o service confere `ownerId`).
- Erros da API: `{ error: { code, message, details? } }` com códigos estáveis (`AUTH_INVALID_OTP`, ...).
- Datas em UTC no banco (`timestamptz`); exibição em `America/Sao_Paulo`.
- Sem `any`, sem `@ts-ignore` sem justificativa em comentário, sem testes desativados.
- Toda decisão arquitetural relevante → nova entrada em `docs/DECISIONS.md`.

## 7. Diretrizes de design (fonte: `docs/DESIGN_SYSTEM.md`)

- Identidade própria: verde "Mata" (`#0E5A47`) + acento "Ocre" (`#E8A33D`) sobre neutros quentes. Nada de preto-Uber, vermelho-iFood ou coral-Airbnb.
- Tipografia: **Bricolage Grotesque** (títulos) + **Figtree** (texto/UI). Grade de 4 pt.
- Usar **somente** tokens de `@ajeita/tokens` — nunca hex/px soltos em componentes.
- Mobile-first, área de toque ≥ 48 dp, contraste AA, suporte a fonte ampliada, estados vazios/erro/carregando em toda tela.
- Interface sóbria: sem gradientes chamativos, sem emojis como ícone, sem sombras pesadas, sem "cards dentro de cards".

## 8. Segurança (fonte: `docs/SECURITY.md`)

- LGPD: coleta mínima, base legal documentada, exclusão de conta, CPF e documentos criptografados em repouso.
- Auth: OTP por SMS (6 dígitos, 5 min, máx. 5 tentativas) → JWT de acesso (15 min) + refresh token opaco rotativo (hash argon2/sha256 no banco, detecção de reuso).
- Segredos só em variáveis de ambiente; `.env` nunca commitado; `.env.example` sempre atualizado.
- Rate limit global e reforçado em auth; logs sem PII (telefone mascarado).
- Pagamentos apenas via provedor PCI (tokenização); nunca armazenar dados de cartão.

## 9. Comandos

```bash
pnpm install                 # instala tudo
pnpm dev                     # sobe api, web e mobile (turbo)
pnpm lint | pnpm typecheck | pnpm test | pnpm build
pnpm test:integration        # testes de integração da API (precisa de Postgres)
pnpm db:migrate              # prisma migrate dev
pnpm db:seed                 # categorias e dados de demonstração
docker compose up -d         # postgres+postgis, redis, minio, mailpit
pnpm --filter @ajeita/mobile start   # Expo
```

Banco local sem Docker (ambiente de nuvem do Claude, container novo):

```bash
apt-get install -y postgresql-16-postgis-3
pg_ctlcluster 16 main start
su postgres -c "psql -c \"CREATE USER ajeita WITH PASSWORD 'ajeita_dev' SUPERUSER;\""
su postgres -c "psql -c 'CREATE DATABASE ajeita_dev OWNER ajeita;' -c 'CREATE DATABASE ajeita_test OWNER ajeita;'"
cp packages/db/.env.example packages/db/.env && cp apps/api/.env.example apps/api/.env
pnpm install && pnpm build && pnpm db:deploy && pnpm db:seed
```

`SUPERUSER` só localmente (CREATE EXTENSION postgis no banco de shadow do Prisma); no Docker/CI o usuário do container já é superusuário.

## 10. Critérios de qualidade (Definition of Done)

Uma sprint/tarefa só está pronta quando: lint ✓, typecheck ✓, testes unitários ✓, integração ✓, build ✓,
`pnpm audit --prod` sem vulnerabilidade alta/crítica não justificada, docs atualizados, commit feito,
`PROJECT_STATUS.md` atualizado **com a saída real dos comandos**. Nunca declarar sucesso sem evidência.

## 11. Restrições operacionais

Pedir autorização humana antes de: contratar serviço pago, usar credenciais externas reais, operação
destrutiva (drop de banco não-local, force push em `main`), cobrança real, publicar em produção/lojas,
alteração irreversível. Bloqueios são registrados em `PROJECT_STATUS.md` e o trabalho segue nas tarefas independentes.
Pagamentos, SMS, push e KYC rodam **apenas em sandbox/mock** até autorização explícita.
