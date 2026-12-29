# Arquitetura — Ajeita

## 1. Visão geral

```
                ┌───────────────────┐        ┌──────────────────────┐
  Android  ───► │ apps/mobile (Expo)│        │ apps/web (Next.js)   │ ◄── navegador (landing / admin)
                └─────────┬─────────┘        └──────────┬───────────┘
                          │ HTTPS REST /v1 + WSS        │
                          ▼                             ▼
                ┌──────────────────────────────────────────────────┐
                │ apps/api — NestJS (monólito modular)             │
                │  auth · users · professionals · catalog · search │
                │  requests · proposals · bookings · dispatch      │
                │  chat · notifications · payments · payouts       │
                │  reviews · disputes · admin · audit · files      │
                └───┬──────────────┬──────────────┬────────────────┘
                    │              │              │
             PostgreSQL+PostGIS   Redis         S3 (MinIO em dev)
             (Prisma)          (filas BullMQ,  (fotos, documentos KYC
                                cache, pub/sub   — bucket privado)
                                socket.io)
                    │
      Provedores externos via adapters (sandbox até autorização):
      SMS (OTP) · Push (Expo/FCM) · Pagamentos com split · KYC · Mapas/geocoding
```

## 2. Princípios

1. **Monólito modular** primeiro: um deploy, módulos com fronteiras claras (cada módulo expõe um service público; nada de acessar tabelas de outro módulo diretamente fora do service). Extração para serviço separado só com métrica que justifique (DEC-003).
2. **Ports & adapters para terceiros**: `SmsProvider`, `PushProvider`, `PaymentProvider`, `KycProvider`, `GeocodingProvider`, `StorageProvider`. Cada um com implementação `Fake` (dev/test) e real (sandbox → produção).
3. **Regras de negócio puras em `@ajeita/shared`** (preço, comissão, cancelamento, máscara de contato, média bayesiana, máquina de estados do agendamento) — testáveis sem banco e reutilizadas no app.
4. **Contrato único**: schemas zod em `@ajeita/shared` validam entrada na API e formulários no app.
5. **Idempotência** em tudo que envolve dinheiro (chave `Idempotency-Key` + tabela de eventos de webhook processados).
6. **Outbox/eventos de domínio** internos (EventEmitter → BullMQ) para notificações e efeitos colaterais.

## 3. Monorepo

```
ajeita/
├── apps/
│   ├── api/           NestJS 12 — src/modules/<módulo>/{*.module,*.controller,*.service,dto}.ts
│   ├── mobile/        Expo SDK 58 + Expo Router — app/(auth), app/(client), app/(pro)
│   └── web/           Next.js 16 — app/(marketing), app/admin
├── packages/
│   ├── config/        tsconfig base/node/react-native/next + eslint flat config
│   ├── tokens/        design tokens (TS puro) + exportação CSS variables para web
│   ├── shared/        zod schemas, tipos, regras de negócio puras
│   └── db/            prisma/schema.prisma, migrations, seed, client singleton
├── infra/             docker (Dockerfile da API), scripts
├── .github/workflows/ ci.yml
├── docker-compose.yml
└── turbo.json
```

## 4. API

- Prefixo `/v1`. JSON. Paginação por cursor (`?cursor=&limit=`).
- Auth: `Authorization: Bearer <access JWT>`; guard global `JwtAuthGuard` + `RolesGuard`; `@Public()` para rotas abertas.
- Validação: `ZodValidationPipe` com schemas compartilhados.
- Erros: filtro global → `{ error: { code, message, details? } }`.
- Observabilidade: logger estruturado (pino) com `requestId`, sem PII; `/v1/health` (liveness) e `/v1/health/ready` (banco).
- Rate limit: `@nestjs/throttler` (global 120 req/min/IP; auth 5 req/min/telefone).
- WebSocket (socket.io, namespace `/rt`): salas por conversa e por agendamento; autenticação pelo mesmo JWT no handshake.

### Máquina de estados do agendamento (Booking)

```
PENDING_PAYMENT ─pay→ CONFIRMED ─pro: on_the_way→ EN_ROUTE ─pro: start→ IN_PROGRESS ─pro: finish→ AWAITING_CONFIRMATION
      │                  │                          │                                                  │
      └─timeout→ EXPIRED └─cancel→ CANCELLED ←──────┘                                     client: confirm / 48h → COMPLETED
                                                                                           client: dispute → DISPUTED → RESOLVED
```

Transições válidas definidas em `@ajeita/shared/booking-state` e verificadas no service.

### Despacho urgente

Módulo `dispatch` (DEC-034). O chamado é um `service_request` com `mode = URGENT`; `OPEN` = procurando.
Ondas de raio crescente (3 → 6 → 10 → 20 km, 30 s cada) com consulta PostGIS de profissionais online e com posição
recente (`ST_DWithin(last_location, ponto, raio)`), gravadas em `dispatch_offers` (`ON CONFLICT DO NOTHING`) e
avisadas por WebSocket (`dispatch.offer`) + notificação. As ondas avançam por um timer no processo e a cada leitura
do chamado; com várias instâncias vira job BullMQ. Aceite único: `UPDATE service_requests SET status = 'BOOKED'
WHERE status = 'OPEN'` na mesma transação que cria o agendamento (já pago, sandbox).

Rotas: `POST /v1/urgent/quote`, `POST /v1/urgent`, `GET /v1/urgent/:id`, `POST /v1/urgent/:id/cancel`;
profissional: `GET|PUT /v1/pro/presence`, `GET /v1/pro/dispatch/offers`, `POST /v1/pro/dispatch/offers/:id/accept|decline`.

Depois do aceite (`UrgentJobService`, DEC-035): `PUT /v1/bookings/:id/location` (profissional, a cada 10 s, só
`CONFIRMED`/`EN_ROUTE`; grava `bookings.pro_location` e a distância inicial `tracking_start_m`, emite `booking.location`),
`GET /v1/bookings/:id/tracking` (distância, tempo estimado, progresso; posição > 2 min some), `POST /v1/bookings/:id/final-price`
e `POST /v1/bookings/:id/final-price/answer`. Sem SDK de mapa no app: "Ver no mapa" abre o app de mapas do aparelho.

### Plano recorrente

Módulo `recurring` (DEC-036). `recurring_plans` guarda a âncora (`anchor_at`, início do atendimento de origem),
frequência, preço e status; `recurring_skips` guarda datas puladas (cliente), recusadas (profissional) ou ocupadas
(`SYSTEM`). Cada data vira um `booking` comum com `recurring_plan_id` (único por `(plano, início)`), criado pelo
`RecurringService.generate` — timer de 10 min + a cada leitura, lock por plano e por profissional. Datas calculadas
pela regra pura `occurrencesBetween` (`@ajeita/shared`), também usada pelo app para a prévia.

Rotas: `POST /v1/recurring-plans`, `GET /v1/recurring-plans?as=client|pro`, `GET /v1/recurring-plans/:id`,
`POST /v1/recurring-plans/:id/pause|resume|cancel|skip` (cliente), `.../decline|end` (profissional). Evento de tempo
real `recurring.updated`.

### Serviços de vários dias

Dentro do módulo `orders` (DEC-037). `bookings.work_days` não nulo marca um serviço por etapas; `booking_stages`
(seq, título, dias, preço/taxa/comissão por etapa, status próprio, datas de pagamento/início/entrega),
`work_sessions` (um registro por dia de São Paulo) e `change_orders` (aditivos; no máximo um `PROPOSED` por
agendamento). `payments` ganha `stage_ids` (um pagamento pode financiar várias etapas) e `disputes` ganha `stage_id`. `StagesService` executa as ações sob o lock
`booking:<id>`; `BookingsService.syncStaged` faz o status do agendamento seguir as etapas; `releaseDue` libera
etapas entregues há 48 h na leitura. Regras puras em `@ajeita/shared/multiday` (`planStages`, `stageActionsFor`,
`cancelStages`, `canReduceStage`) — as mesmas usadas pelo app e pela demonstração.

Rotas: `POST /v1/bookings/:id/stages/pay` (cliente; uma etapa ou todas),
`POST /v1/bookings/:id/stages/:stageId/start|deliver` (profissional), `.../confirm|dispute` (cliente),
`POST /v1/bookings/:id/check-in|check-out` (profissional), `POST /v1/bookings/:id/change-orders` (profissional),
`POST /v1/bookings/:id/change-orders/:changeId/answer` (cliente). `GET /v1/bookings/:id` traz `multiDay`.

### Pagamentos (núcleo financeiro)

Módulo global `payments` (DEC-038): `PaymentProvider` (hoje `FakePaymentProvider`), `LedgerService` (lança
partidas que fecham em zero; calcula o retido por agendamento/etapa) e `PaymentsService` (cobrança, captura,
webhook, reembolso, liquidação). `orders` registra um _capture handler_ — o que a captura significa (agendamento →
Confirmado; etapas → pagas) — e chama `settleBooking`/`settleStage` na conclusão, no cancelamento, na liberação em
48 h e no cancelamento proporcional. Pix vence em 30 min; cobranças abertas são expiradas sob o lock `booking:<id>`.

Rotas: `POST /v1/bookings/:id/pay` e `POST /v1/bookings/:id/stages/pay` (`{ method: 'PIX' }` ou
`{ method: 'CARD', cardToken }`), `POST /v1/webhooks/payments/:provider` (pública, corpo cru + assinatura),
`POST /v1/sandbox/payments/:id/pay-pix` (só sandbox). `GET /v1/bookings/:id` traz `pendingPayment` (Pix aberto),
`payments` (recibos, só para o cliente) e `autoReleaseAt`.

## 5. Geolocalização

- Coordenadas como `geography(Point, 4326)` (PostGIS), com índice GiST.
- Área de atendimento do profissional: ponto-base + raio em metros (MVP).
- Consultas: "profissionais que atendem este endereço" = `ST_DWithin(base_location, :ponto, service_radius_m)`.
- Prisma não suporta tipos geográficos nativamente → coluna `Unsupported("geography(Point,4326)")` e acesso via `$queryRaw` tipado em um repositório dedicado (`GeoRepository`).
- Geocoding/autocomplete por provider plugável (fake em dev).

## 6. Mobile

- Um app, dois modos (DEC-002): grupos de rotas `(client)` e `(pro)`; modo ativo salvo localmente; alternância no perfil.
- Estado de servidor: TanStack Query; estado local mínimo (zustand se necessário).
- Tokens em `expo-secure-store`; refresh automático com fila de requisições.
- Mapas: `react-native-maps` (Google Maps no Android — exige chave; fallback lista).
- Push: `expo-notifications`. Localização: `expo-location` (foreground; background só no modo Pro online).
- Build: EAS Build (perfil `preview` APK, `production` AAB) — publicação só com autorização.

## 7. Web

- Next.js App Router. `(marketing)`: landing, páginas de categoria por cidade (SEO), termos e privacidade.
- `/admin`: autenticado (papel ADMIN/SUPPORT), consome a mesma API.
- Estilo: CSS Modules + CSS variables geradas de `@ajeita/tokens`.

## 8. Ambientes

| Ambiente   | Banco                             | Provedores              |
| ---------- | --------------------------------- | ----------------------- |
| local      | docker compose ou Postgres local  | Fake                    |
| test (CI)  | serviço postgis no GitHub Actions | Fake                    |
| staging    | gerenciado (a definir)            | Sandbox                 |
| production | gerenciado, backups PITR          | Reais (com autorização) |

Hospedagem sugerida (não contratada — requer aprovação): API em container (Fly.io/Render/AWS ECS),
Postgres gerenciado com PostGIS (Neon/Supabase/RDS), Redis gerenciado, S3/R2, Vercel para web.
