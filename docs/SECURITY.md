# Segurança e privacidade — Ajeita

## 1. Modelo de ameaças (principais)

| Ameaça                                          | Mitigação                                                                                                                       |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Tomada de conta via OTP (força bruta, SIM swap) | OTP 6 dígitos, 5 min, 5 tentativas, hash no banco, rate limit por telefone+IP, bloqueio progressivo; alerta de novo dispositivo |
| Roubo de token                                  | Access JWT curto (15 min), refresh opaco rotativo com detecção de reuso, `expo-secure-store` no app                             |
| IDOR (acessar pedido/chat alheio)               | Autorização por posse em todo service; testes de integração negativos obrigatórios                                              |
| Escalada de privilégio                          | Papéis no banco, nunca do cliente; rotas admin com `@Roles(ADMIN)`; auditoria                                                   |
| Fraude de pagamento / golpe fora do app         | Pagamento só in-app, escrow, mascaramento de contato, alerta "nunca pague por fora"                                             |
| Profissional falso / criminoso                  | KYC (documento+selfie), antecedentes para serviços em casa, revisão manual                                                      |
| Vazamento de PII                                | Criptografia de CPF/documentos (AES-256-GCM, chave por env/KMS), bucket privado com URL assinada curta, logs sem PII            |
| Webhook forjado                                 | Verificação de assinatura do provedor + idempotência por `eventId`                                                              |
| Injeção SQL                                     | Prisma parametrizado; `$queryRaw` apenas com template tagged (nunca `$queryRawUnsafe` com entrada do usuário)                   |
| Upload malicioso                                | Upload direto ao S3 via URL pré-assinada com content-type e tamanho limitados; reprocessamento de imagem (remove EXIF/GPS)      |
| Abuso/spam                                      | Rate limit, limite de 5 propostas por pedido, denúncias, bloqueio de usuário                                                    |
| Segurança física                                | Botão de ajuda no serviço em andamento, compartilhar status com contato, registro de check-in/out                               |

## 2. Autenticação

- `POST /v1/auth/otp/request` → cria `OtpChallenge` (código gerado por CSPRNG, armazenado como HMAC-SHA256 com pepper).
- `POST /v1/auth/otp/verify` → compara em tempo constante; sucesso emite `{ accessToken, refreshToken }`.
- `POST /v1/auth/refresh` → rotação; o token anterior é revogado e ligado ao novo (`replacedById`). Uso de token já rotacionado ⇒ revogação da família e logout em todos os dispositivos daquela sessão.
- `POST /v1/auth/logout` → revoga a sessão.
- JWT: HS256 com segredo ≥ 32 bytes (`JWT_ACCESS_SECRET`); claims mínimas `sub`, `roles`, `sid`. Migrar para EdDSA/RS256 se outros serviços precisarem validar.
- Em dev/test o `SmsProvider` fake registra o código no log (nunca em produção — checagem de `NODE_ENV` no bootstrap).

## 3. Autorização

- RBAC: `CLIENT`, `PROFESSIONAL`, `SUPPORT`, `ADMIN`.
- ABAC no service: `booking.clientId === user.id || booking.professionalId === user.id || user.roles ∋ SUPPORT`.
- Profissional só age como tal com `ProfessionalProfile.status = APPROVED`.

## 4. LGPD

- Bases legais: execução de contrato (dados de cadastro e pedido), obrigação legal (fiscal), legítimo interesse (antifraude), consentimento (marketing, localização em segundo plano).
- Direitos do titular: exportar dados (`GET /v1/me/export`), excluir conta (`DELETE /v1/me` → anonimização + retenção mínima legal).
- Retenção: mensagens 90 dias após encerramento; documentos KYC até 5 anos após inativação (prevenção a fraudes) — **validar com jurídico**.
- Encarregado (DPO) e Política de Privacidade: pendentes de jurídico antes do lançamento.
- Localização: em primeiro plano para clientes; segundo plano só para profissional online, com aviso persistente.

## 5. Infra e operação

- HTTPS obrigatório; HSTS na web; `helmet` na API; CORS restrito às origens conhecidas.
- Segredos em gerenciador (GitHub Actions secrets / provedor); rotação documentada.
- `pnpm audit --prod` no CI; Dependabot habilitado; imagens Docker non-root, multi-stage.
- Backups diários com PITR; teste de restauração trimestral.
- Logs de auditoria para todas as ações administrativas (imutáveis para o papel SUPPORT).

## 6. Estado da implementação (Sprint 2)

Revisão independente do módulo de auth feita em 2026-11-30 (subagente de segurança). Corrigido, com teste de regressão:

- Tentativas de OTP reservadas atomicamente (`UPDATE … WHERE attempts < max RETURNING`) — palpites paralelos não passam do limite.
- Pedidos de OTP serializados por telefone (`pg_advisory_xact_lock`) — cooldown/janela não são contornáveis por concorrência.
- Respostas não revelam tentativas restantes nem distinguem "expirado" de "bloqueado".
- Rotas `@Roles` revalidam sessão, status e papéis no banco (DEC-011); JWT com `iss`/`aud`/`exp` obrigatórios.
- `NODE_ENV` obrigatório (fail-closed); produção recusa segredos de dev, SMS fake e `THROTTLE_DISABLED`.
- `TRUST_PROXY_HOPS` explícito (nunca `trust proxy = true`).
- Logs: corpo de requisição, IP e porta redigidos; erros desconhecidos logam só classe/código (sem argumentos Prisma).
- Refresh com expiração absoluta da família (rotação não estende).
- `PATCH /me` respeita conta excluída e não gera 500.

Pendente (backlog priorizado para a Sprint 10, ou antes se houver incidente):

- Throttler com armazenamento compartilhado (Redis) para múltiplas instâncias; limite por telefone+dispositivo.
- Orçamento global diário de SMS (anti SMS-pumping) e alerta de custo.
- Janela de tolerância para refresh paralelo legítimo (hoje revoga a família).
- Alerta ao usuário em detecção de reuso de refresh / novo dispositivo.
- Chave separada para hash de IP; vínculo do desafio OTP ao dispositivo.
- Verificação de e-mail antes de qualquer uso para recuperação.
- Limpeza periódica de `otp_challenges` e `sessions` expiradas; endpoints LGPD de exportação/exclusão.

### Sprint 4 — cadastro profissional

- CPF criptografado (AES-256-GCM) + hash com chave própria para unicidade; API expõe só os 4 últimos dígitos (DEC-021).
- Upload de documentos: limite de 8 MB, tipo por _magic bytes_ (rejeita script disfarçado de .jpg), chave de armazenamento gerada no servidor, proteção contra _path traversal_ testada, arquivos com permissão 0600.
- Documentos só legíveis por ADMIN/SUPPORT; todo acesso auditado (`kyc.view`). Aprovação/reprovação auditadas.
- Produção recusa `STORAGE_DRIVER=local` e chaves de dev (`DATA_ENCRYPTION_KEY`, `DOCUMENT_HASH_KEY`).
- Pendente: remover EXIF/GPS das imagens no servidor (hoje o app pede `exif: false`), antivírus em uploads, política de retenção/exclusão dos documentos KYC.

### Sprint 6B — chamado urgente e localização

- Posição do profissional só é gravada enquanto ele está **online** (toggle explícito) e só vale por 5 min (`PRESENCE_FRESH_MS`); offline não recebe chamado nem envia posição. Base legal: execução de contrato; o app explica o uso ao pedir a permissão.
- O profissional vê só distância aproximada (`publicDistanceKm`) e o valor líquido antes de aceitar; local exato e destino só depois do aceite (pagamento já autorizado).
- Aceite único por compare-and-set (`OPEN → BOOKED`), testado com 4 aceites simultâneos; oferta de outro profissional → 404 (IDOR testado).
- Um chamado ativo por cliente (lock consultivo por cliente) e limite de 10 chamados/min por usuário.
- Acompanhamento ao vivo (DEC-035): posição do profissional só é enviada a caminho (`CONFIRMED`/`EN_ROUTE`), só o cliente daquele agendamento a vê (outros → 404, testado), some após 2 min sem atualização e é **apagada** do agendamento ao iniciar o serviço. Limite de 30 envios/min. Abrir o mapa usa o app do aparelho: nenhuma coordenada vai para provedor de mapas pelo nosso servidor.
- Preço final: só o profissional define, uma vez, durante o serviço; acima do teto exige motivo e aprovação do cliente; resposta por compare-and-set (duas respostas simultâneas → uma vale, testado). Teto + 10 % no máximo — limite também na regra pura (`classifyFinalPrice`) e CHECK no banco.

### Sprint 6C — plano recorrente

- Plano só existe entre o cliente e o profissional de um agendamento **concluído** do próprio cliente; plano, datas e ações de outra pessoa → 404 (IDOR testado para cliente e profissional).
- Cada lado só tem as ações do seu papel (cliente: pular/pausar/retomar/encerrar; profissional: recusar data/encerrar) — testado.
- Profissional vê só bairro e primeiro nome do cliente no plano; endereço completo continua só no agendamento pago.
- Geração idempotente sob concorrência (lock por plano + índice único), testada com leituras simultâneas; nada é cobrado automaticamente (DEC-036).

### Sprint 6C — serviços de vários dias

- Etapas, diário e aditivos de outro agendamento → 404; cada ação exige o papel certo (cliente paga/confirma/contesta/responde aditivo; profissional começa/entrega/registra dia/propõe aditivo) — testado, inclusive IDOR.
- Toda ação roda sob lock do agendamento; resposta a aditivo com compare-and-set (respostas simultâneas testadas: uma vence, a outra recebe 409).
- Integridade no banco: CHECKs de valores, reembolso ≤ valor, dias, `paid_at` obrigatório para etapa paga, ordem de check-in/out, um aditivo pendente por agendamento (índice único parcial), um registro por dia.
- Pagamento por etapa idempotente (`stage:<id>:capture`); nenhuma cobrança real (sandbox, DEC-037).

### Dependências com alerta (revisado em 2026-12-27)

- `mysql2` (via Prisma CLI, GHSA-f763-mv98-7rv9, alta): só afeta MySQL — usamos PostgreSQL. Forçado 3.27.0 por override.
- `ws` (2027-01-02: GHSA-rx28-c24h-x234, GHSA-w7p6-25gg-jppr, GHSA-8862-65x6-997w, GHSA-25qv-j4h4-x525, altas — negação de serviço): a linha 8.x está no **servidor WebSocket da API** (`socket.io → engine.io → ws`), ou seja, em produção; forçado **8.23.4** por override. A linha 7.x (ferramentas do Expo) forçada 7.5.16.
- `js-yaml` (GHSA-2xrw-5p2q-h55j, alta): só ferramentas de build/teste (Expo CLI, Jest); forçados 4.3.3 e 3.15.3.
- `domutils` (via `react-native-svg` → `css-select@5`, GHSA-42h4-gpjh-8xhf e GHSA-67qx-9g9r-35qr, altas): negação de serviço ao processar documentos XML/RSS muito aninhados. **Exceção justificada** (`auditConfig.ignoreGhsas` no `pnpm-workspace.yaml`): o app nunca interpreta SVG/XML/RSS vindo de fora (não usa `SvgXml`, `SvgCss` nem `SvgUri`; só componentes SVG próprios). A correção exige `css-select@7`, que o `react-native-svg` 15.16.2 ainda não adotou. Remover a exceção quando ele atualizar; proibido passar a renderizar SVG remoto enquanto isso.

### Pagamentos — implementado no sandbox (DEC-038)

- O app tokeniza o cartão no aparelho; a API aceita só `cardToken` (regex `tok_…`) e guarda bandeira + 4 últimos (CHECK no banco). Teste de integração confere que nenhuma sequência de 12+ dígitos chega à tabela `payments`.
- Webhook: rota pública por provedor, corpo cru, assinatura `t=<ts>,v1=<hmac-sha256>` conferida em tempo constante, tolerância de 5 min; assinatura inválida/velha → 401 `WEBHOOK_INVALID`; evento repetido → sem efeito. `PAYMENT_WEBHOOK_SECRET` ≥ 32 caracteres; produção recusa o segredo de desenvolvimento e o provedor simulado.
- O app **nunca** confirma pagamento: Pix só vira pago por webhook. O botão de simulação existe só no sandbox, só para o cliente dono do pagamento (404 para os demais e em produção).
- Razão contábil protegida no banco (fecha em zero, append-only); liquidação única por compare-and-set.

### Pagamentos (planejado — DEC-032)

- Cartão: tokenização no app pelo SDK do provedor (número, validade e CVV vão direto ao provedor); guardamos só `token`, bandeira, últimos 4 dígitos e validade mês/ano. Nunca logar nem trafegar PAN/CVV pela nossa API (escopo PCI SAQ-A).
- Pix: cobranças com QR dinâmico e expiração; confirmação **somente** por webhook assinado + consulta ao provedor (nunca pelo app).
- Chaves Pix e dados bancários de recebedores ficam no provedor (subconta); localmente só referência e últimos dígitos.
- Ações sensíveis (adicionar cartão, trocar chave Pix de recebimento, saque) exigem reautenticação por OTP: código `REAUTH` enviado ao celular da conta → prova de 5 min presa à sessão, no cabeçalho `x-reauth-token` (DEC-039). Exceção: salvar o cartão durante um pagamento aprovado.
- Chave Pix de recebimento fica no provedor; no banco só a referência do recebedor e a chave mascarada. Cartão salvo: só referência do provedor, bandeira, 4 últimos e validade.

## 7. Checklist por PR

- [ ] Entrada validada com zod
- [ ] Rota protegida ou `@Public()` justificado
- [ ] Verificação de posse do recurso + teste negativo
- [ ] Sem PII em logs
- [ ] Sem segredo no código
