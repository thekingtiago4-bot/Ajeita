# Banco de dados — Ajeita

PostgreSQL 16 + PostGIS 3 + extensão `citext`. Schema em `packages/db/prisma/schema.prisma`.

## Convenções

- IDs: `uuid` (v7 gerado na aplicação quando ordenação importa; `gen_random_uuid()` padrão).
- Tabelas `snake_case` plural via `@@map`; campos `camelCase` no Prisma, `snake_case` no banco via `@map`.
- `created_at`/`updated_at` em toda tabela (`timestamptz`).
- Dinheiro: `Int` em **centavos** (`amount_cents`), moeda implícita BRL.
- Soft delete apenas em `users` (`deleted_at`, para LGPD: anonimização em vez de remoção física quando há obrigação fiscal).
- Enum do Prisma para estados; transições validadas na aplicação.
- Geografia: `geography(Point,4326)` + índice GiST, via `Unsupported` no Prisma e SQL cru na migration.

## Modelo (entidades)

### Identidade e acesso

- **User** — `id, phone (único, E.164), phoneVerifiedAt, name, email?, avatarUrl?, roles Role[], status (ACTIVE/SUSPENDED/BANNED), deletedAt`.
- **OtpChallenge** — `id, phone, codeHash, purpose, attempts, expiresAt, consumedAt`. Rate limit por telefone/IP.
- **Session (RefreshToken)** — `id, userId, family, tokenHash, userAgent, ipHash, expiresAt, revokedAt, replacedById`. Reuso de token revogado ⇒ revoga a família inteira.
- **Consent** — `userId, document (TERMS/PRIVACY/MARKETING), version, acceptedAt` (LGPD).
- **Address** — `id, userId, label, street, number, complement, district, city, state, zip, location geography`.
- **DeviceToken** — `userId, token (Expo push), platform, lastSeenAt`.

### Profissionais e catálogo

- **ServiceGroup** — `slug, name, sortOrder`.
- **ServiceCategory** — `slug, groupId, name, description, icon, mode (SCHEDULED/URGENT/BOTH), requiresBackgroundCheck, commissionBps (padrão 1500), basePriceCents?, perKmCents?, cancellationFeeCents?, active`.
- **ProfessionalProfile** — `userId (1:1), displayName, bio, documentType (CPF/CNPJ), documentEncrypted, documentLast4, birthDate, status (DRAFT/PENDING_REVIEW/APPROVED/REJECTED/SUSPENDED), rejectionReason, baseLocation geography, serviceRadiusM, isOnline, lastLocation geography, lastLocationAt, ratingSum, ratingCount, completedJobs, acceptanceRate, avgResponseSec, verifiedAt`.
- **ProfessionalCategory** — `professionalId, categoryId, yearsExperience` (PK composta).
- **ServicePackage** — `professionalId, categoryId, title, description, priceCents, durationMin, active`.
- **AvailabilitySlot** — `professionalId, weekday, startMinute, endMinute`.
- **KycSubmission** — `professionalId, provider, providerRef, status, documentFileKey, selfieFileKey, backgroundCheckFileKey, reviewedById, reviewedAt`.
- **PortfolioPhoto** — `professionalId, fileKey, caption`.

### Pedidos e agendamentos

- **ServiceRequest** — `id, clientId, categoryId, mode, title, description, answers jsonb, addressId, location geography, preferredStart, preferredEnd, budgetHintCents?, status (OPEN/PROPOSALS_CLOSED/BOOKED/EXPIRED/CANCELLED), maxProposals=5, expiresAt`.
- **RequestPhoto** — `requestId, fileKey`.
- **Proposal** — `id, requestId, professionalId, priceCents, proposedStart, message, status (SENT/ACCEPTED/DECLINED/WITHDRAWN/EXPIRED), expiresAt`. Único (`requestId, professionalId`).
- **Booking** — `id, clientId, professionalId, categoryId, requestId?, proposalId?, packageId?, scheduledStart, addressId, location, priceCents, clientFeeCents, commissionCents, status (ver ARCHITECTURE), statusHistory (tabela BookingEvent), cancelledBy?, cancellationFeeCents?`.
- **BookingEvent** — `bookingId, fromStatus, toStatus, actorId, at, meta jsonb` (auditoria de transições).
- **Proposal (vários dias)** — `workDays` (padrão 1) e `stages jsonb?` (etapas propostas: título, valor, dias).
- **Booking (vários dias)** — `workDays?` (não nulo = serviço por etapas, DEC-037).
- **BookingStage** — `bookingId, seq, title, days, priceCents, clientFeeCents, commissionCents, status (PENDING_PAYMENT/PAID/IN_PROGRESS/AWAITING_CONFIRMATION/COMPLETED/DISPUTED/REFUNDED/CANCELLED), changeOrderId? (único), paidAt, startedAt, deliveredAt, completedAt, refundedCents, cancellationFeeCents`. Único (`bookingId, seq`); CHECK `paid_at` obrigatório fora de PENDING_PAYMENT/CANCELLED.
- **WorkSession** — `bookingId, day (date, dia de São Paulo), checkInAt, checkOutAt?`. Único (`bookingId, day`); CHECK saída ≥ chegada.
- **ChangeOrder** — aditivo: `bookingId, description, deltaCents (≠ 0), extraDays, targetStageId?, status (PROPOSED/APPROVED/REJECTED), answeredAt`. Índice único parcial: um `PROPOSED` por agendamento.
- **DispatchOffer** (urgente) — `bookingId, professionalId, wave, offeredAt, respondedAt, response`.

### Comunicação

- **Conversation** — `id, bookingId?, requestId?, clientId, professionalId`.
- **Message** — `id, conversationId, senderId, kind (TEXT/IMAGE/LOCATION/SYSTEM), body (já mascarado), rawBodyEncrypted? (para disputas), fileKey?, createdAt, readAt`.
- **Notification** — `userId, type, title, body, data jsonb, readAt`.

### Dinheiro

- **Payment** — `id, bookingId, stageIds uuid[] (GIN), purpose (BOOKING/ADJUSTMENT), provider, providerPaymentId, method (PIX/CARD), amountCents, refundedCents, status (PENDING/AUTHORIZED/CAPTURED/REFUNDED/PARTIALLY_REFUNDED/FAILED/EXPIRED), pixCopyPaste?, pixExpiresAt?, cardBrand?, cardLast4?, failureCode?, capturedAt?, idempotencyKey (único)`. CHECKs: campos de cartão só em CARD e `card_last4` com 4 dígitos; Pix com código e validade; `captured_at` preenchido exatamente nos status capturados; reembolso só de pagamento capturado (DEC-038).
- **LedgerEntry** — razão contábil de partidas dobradas: `id, transactionId, bookingId?, stageId?, paymentId?, professionalId? (só PRO_RECEIVABLE), account (CLIENT_PAYABLE/ESCROW/PRO_RECEIVABLE/PLATFORM_REVENUE/REFUNDS/PAYOUTS), direction (DEBIT/CREDIT), amountCents > 0, memo, createdAt`. **Gatilho adiado: cada `transaction_id` fecha em zero no commit; gatilho append-only** (sem DELETE nem alteração de valores). Retido = crédito − débito de `ESCROW` por agendamento/etapa.
- `bookings.delivered_at` (início das 48 h) e `bookings.settled_at` / `booking_stages.settled_at` (liquidação única; CHECK: agendamento só liquidado se Concluído ou Cancelado).
- **Payout** — `professionalId, amountCents ≥ 2000 (CHECK), status (SCHEDULED/PROCESSING/PAID/FAILED), provider, providerRef, scheduledFor, pixKeyMasked, idempotencyKey (único), failureCode?, paidAt` (CHECK: `paid_at` exatamente em PAID). Linhas `PAYOUTS` da razão sempre têm `payout_id` (CHECK) (DEC-039).
- **PayoutAccount** — um por profissional: `providerRecipientId, pixKeyType (CPF/PHONE/EMAIL/RANDOM, CHECK), pixKeyMasked, holderName`. A chave completa fica só no provedor.
- **SavedCard** — `userId, provider, providerCardId, brand, last4 (CHECK 4 dígitos), expMonth, expYear (CHECK)`, único (`userId, providerCardId`), máx. 5 por conta (regra no service).
- **OtpChallenge.purpose** — `LOGIN` ou `REAUTH` (reautenticação para ações sensíveis; um código de um propósito não vale para o outro).
- **WebhookEvent** — `provider, eventId (único), payload jsonb, processedAt` (idempotência).
- **Dispute** — `bookingId, stageId?, openedById, reason, description, status, resolution, refundCents, resolvedById`.

### Reputação e moderação

- **Review** — `id, bookingId, authorId, targetId, direction (CLIENT_TO_PRO/PRO_TO_CLIENT), rating 1..5, tags text[], comment, publishedAt (null até revelar), reply, replyAt`. Único (`bookingId, direction`).
- **Report** — denúncias (usuário, avaliação, mensagem).
- **AuditLog** — `actorId, action, entity, entityId, before jsonb, after jsonb, ip_hash, at` (ações administrativas).

## Índices críticos

- `professional_profiles USING GIST (base_location)`, `USING GIST (last_location) WHERE is_online`.
- `service_requests USING GIST (location) WHERE status = 'OPEN'`.
- `bookings (professional_id, scheduled_start)`, `bookings (client_id, created_at desc)`.
- `messages (conversation_id, created_at)`.
- `otp_challenges (phone, created_at)`.

## Migrations

- `prisma migrate dev` local; `prisma migrate deploy` em CI/produção.
- Migrations com SQL cru (PostGIS, índices GiST, CHECKs) são editadas à mão após `--create-only` e revisadas.
- Sem terminal interativo (agentes/CI), gerar via `prisma migrate diff` e aplicar com `migrate deploy` (DEC-023).
- `professional_profiles.document_hash` (HMAC do CPF, único) — ver DEC-021.
- Nunca editar migration já aplicada em produção.
