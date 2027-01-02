# Status do projeto

_Atualizado em 2027-01-02. Sprints 0 a 5, 6A, 6B (partes 1 e 2), 6C (plano recorrente e serviços de vários dias) e 7 concluídas; Sprint 8 partes 1 e 2 (núcleo financeiro, cartão salvo, chave Pix e repasses — em sandbox) concluídas. Kit de pré-lançamento em `marketing/kit/`._

## Resumo

| Sprint                                   | Status          |
| ---------------------------------------- | --------------- |
| 0 a 5 — base, auth, apps, busca          | ✅ concluídas   |
| 6A — pedidos, propostas e agendamentos   | ✅ concluída    |
| 6B — chamado urgente (despacho em ondas) | ✅ partes 1 e 2 |
| 7 — chat, notificações e tempo real      | ✅ concluída    |
| 8 — pagamentos (sandbox)                 | 🟡 parte 2 de 3 |
| 6C — recorrência (parte 1)               | ✅ concluída    |
| 6C — vários dias (parte 2)               | ✅ concluída    |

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

**Sprint 4 — profissional:**

- API `/v1/pro/*`: perfil (rascunho → envio → `PENDING_REVIEW`), CPF criptografado + hash único, até 5 serviços com experiência, ponto-base PostGIS + raio, upload de documento/selfie/antecedentes (validação por conteúdo, 8 MB), checklist de pendências, horários semanais (sem sobreposição), pacotes com preço fechado (só de serviços oferecidos).
- API `/v1/admin/professionals`: fila de análise, detalhe, leitura auditada de documentos, aprovar (concede papel `PROFESSIONAL`) e reprovar com motivo; auditoria em `audit_logs`.
- App: entrada "Quero trabalhar no Ajeita" que reflete o status; introdução; central de etapas com progresso; etapas de dados, serviços, área (GPS ou endereço salvo + raio) e documentos (câmera/galeria); estados em análise, reprovado (com motivo) e aprovado.
- Modo profissional (troca no Perfil, persistida no aparelho, só com papel `PROFESSIONAL`): abas Agenda · Pedidos · Mensagens · Ganhos · Perfil; editor de horários por dia com presets; pacotes com cálculo do valor líquido pela comissão real da categoria.
- Infra de testes: corrida entre `db#build` e `db#lint` no turbo corrigida (dependência explícita).

**Sprint 5 — busca e geolocalização:**

- `GET /v1/search/professionals` (pública): aprovados cuja área cobre o endereço, filtro por categoria, ordenação Recomendados/Mais perto/Melhor avaliados/Menor preço, cursor, total na região; distância arredondada (privacidade). Ranking do PRODUCT §5 em `@ajeita/shared`.
- `GET /v1/professionals/:id` (pública): perfil sem dados sensíveis, pacotes ativos, horários, avaliações publicadas.
- Geocodificação offline por cidade para endereços sem GPS (`location_source`), com aviso de "distâncias aproximadas" no app.
- `pnpm db:seed:demo`: 60 profissionais fictícios aprovados na região da Av. Paulista (idempotente, recusa produção).
- App do cliente 100% com dados reais: Home ("Bem avaliados perto de você"), categoria com rolagem infinita e ordenação, perfil do profissional. `apps/mobile/src/lib/demo.ts` removido (critério de aceite).
- Desempenho: p95 de 479 → **59 ms** com 10 mil profissionais (DEC-024).

**Sprint 6A — pedidos, propostas e agendamentos:**

- API: `POST/GET /v1/requests`, cancelar pedido; `GET /v1/pro/opportunities` (pedidos abertos na categoria e no raio do profissional, sem endereço exato), enviar/retirar proposta (máx. 5, validade 24 h); `POST /v1/proposals/:id/accept` (atômico) → agendamento com preço, taxa e comissão da categoria; `POST /v1/bookings` (pacote, valida agenda, área e conflito de horário); pagar (simulado, idempotente), `status` (a caminho → iniciado → concluído), `confirm`, `cancel` (taxa pela regra compartilhada); `GET /v1/bookings?as=client|pro`.
- App do cliente: Pedir orçamentos (o que, quando, onde), página do pedido com propostas (comparar, ver perfil, contratar), contratação direta de pacote com dias e horários reais da agenda, página do agendamento com linha do tempo, valores, pagamento (Pix/Cartão simulados), confirmação e cancelamento com prévia da taxa; aba Pedidos com agendados, orçamentos e histórico.
- App do profissional: aba Pedidos com oportunidades reais, envio de proposta com valor líquido e escolha de dia/horário, retirar proposta; Agenda com próximos serviços e ações de status.
- Bug encontrado pelo teste de ponta a ponta com dois usuários e corrigido: abas não recarregavam dados ao voltar (Agenda do profissional ficava vazia). `useRefetchOnFocus` + teste de regressão que falha sem a correção.

**Demonstração pública (DEC-030):** `https://thekingtiago4-bot.github.io/Ajeita/` (landing) · `/demo/` (apresentação com roteiro) · `/app/` (app em modo demonstração, API simulada em memória, dados fictícios, código `123456`). Publicada pelo workflow `.github/workflows/pages.yml` a cada push em `main`; build local: `PAGES_BASE=/Ajeita infra/pages/build-site.sh`. Validada com Playwright num servidor que imita o Pages (rotas, 404 → volta ao app, roteiro completo de cliente e profissional, zero erros).

**Sprint 7 (parte 1 — API, 2026-12-06):** conversas por pedido/agendamento com mascaramento de contatos até o pagamento (original criptografado, nunca exposto), não lidas e leitura; notificações no app com cópia única em `@ajeita/shared`, agrupamento de mensagens, push via provedor (fake/Expo) com registro de dispositivos; WebSocket `/rt` autenticado com dicas de atualização (`notification`, `message`, `booking.updated`, `request.updated`, `opportunity.new`); eventos ligados a pedido, proposta, aceite, pagamento, etapas, confirmação e cancelamento. 85 testes na API (6 novos de chat/notificações/tempo real, incl. WebSocket real e IDOR).

**Sprint 7 (parte 2 — app, 2026-12-06):** aba Mensagens (cliente) e Mensagens (profissional) com não lidas no ícone da aba; tela de conversa (balões, avisos do sistema, "contato oculto" quando mascarado, aviso de pagamento in-app, paginação de mensagens antigas, marca como lida ao abrir); entradas pelo cartão da proposta ("Conversar"), pela proposta do profissional e pelo agendamento (ícone de chat); central de notificações com sino e contador na Início/Agenda/Mensagens, abre a tela certa ao tocar. Tempo real: `RealtimeProvider` mantém uma conexão socket.io com `/rt`, transforma as dicas do servidor em atualização das telas (`staleKeysFor`, testado) e desliga o polling de pedido/agendamento enquanto conectado (polling continua como plano B). Demonstração do Pages com chat e notificações simulados (o profissional/cliente fictício responde, mascaramento real). Push no aparelho: aguardando projeto EAS (DEC-033). Telas: `docs/screens/sprint7-*.png`.

**Sprint 6B (parte 1 — chamado urgente, 2026-12-27):** guincho, borracheiro, chaveiro e bateria pelo atalho "Precisa agora?" da Início ou pela página da categoria. Cliente escolhe o local (localização atual ou endereço salvo) e, no guincho, o destino; vê a faixa de preço, quantos profissionais estão online e o tempo estimado; escolhe Pix/Cartão e chama. Tela de busca com barra de progresso, raio atual (3 → 6 → 10 → 20 km), quantos foram avisados, tempo restante e cancelamento grátis; quando alguém aceita, abre o agendamento já pago (sandbox) com local e destino; sem aceite em 2 min → "Ninguém disponível agora. Nada foi cobrado." Profissional: botão "Chamados urgentes" na Agenda (pede localização, envia posição a cada minuto só enquanto online), cartão do chamado com distância, trajeto, valor líquido, contagem de 30 s, Aceitar/Recusar. API: módulo `dispatch` (DEC-034) com ondas por timer + avanço na leitura, aceite único por compare-and-set, um chamado ativo por cliente, taxa de cancelamento tardio da categoria, destino a ≥ 300 m. Demonstração do Pages com a história completa (o profissional fictício aceita em ~9 s; no modo profissional chega um chamado ~6 s depois de ficar online). Telas: `docs/screens/urgent/*.png`.

**Sprint 6B (parte 2 — acompanhamento e preço final, 2026-12-27, DEC-035):** com o profissional a caminho, o cliente vê "Caio está a 2,6 km · chega em cerca de 13 min", barra de progresso, "atualizado agora" e o botão "Ver no mapa" (abre o app de mapas do celular; sem mapa embutido até haver chave de provedor autorizada). O profissional vê "Marina acompanha sua chegada" e "Abrir rota no mapa"; o app envia a posição a cada 10 s só nessa fase e para ao iniciar o serviço (a posição é apagada). Durante o serviço o profissional informa o valor final: até o máximo combinado aplica na hora (estorno da diferença); até +10 % pede motivo e a aprovação do cliente, que vê um cartão "Aprovação necessária" com Aprovar/Recusar (recusa → vale o máximo); acima disso é bloqueado. Finalizar fica travado enquanto o cliente não responde. Demonstração do Pages com as duas histórias (cliente: aproximação de ~36 s e pedido de aprovação; profissional: o cliente fictício aprova em 5 s). Telas: `docs/screens/urgent/07…12`.

**Sprint 6C (parte 1 — plano recorrente, 2026-12-28, DEC-036):** no agendamento concluído aparece "Repetir este serviço" com Toda semana / A cada 15 dias / Todo mês e as próximas 3 datas; "Criar plano" abre a tela do plano (frequência em texto — "A cada 15 dias · terça-feira às 11h" —, profissional, valor por visita, próximas datas com estado: aguardando pagamento, será agendado, você pulou, profissional não pode, horário ocupado). Cliente pula uma data (só sem pagamento), pausa, retoma e encerra sem multa; cada data é um agendamento normal com o atalho "Parte do seu plano". Profissional vê "Clientes fixos" na Agenda, recusa uma data com ≥ 7 dias ("Não posso nesta data") e pode encerrar. API: módulo `recurring` (gera 14 dias à frente por timer e na leitura, idempotente sob concorrência, conflito de horário → data ocupada + aviso com atalho para outros profissionais), 4 notificações novas, evento de tempo real `recurring.updated`. Mensal = mesma semana do mês (1ª terça…). Demonstração do Pages com as duas histórias (cliente cria e pula; profissional tem a "Marina" como cliente fixa). Telas: `docs/screens/recurring/01…06`.

**Sprint 6C (parte 2 — serviços de vários dias, 2026-12-29, DEC-037):** na proposta o profissional escolhe "Um dia" ou "Vários dias", o prazo e, se quiser, "Dividir em etapas" (até 8, nome/valor/dias; o total é a soma). O cliente vê "5 dias · 3 etapas" com a lista na proposta. No agendamento: cartão "Dia X de N" com Pago / Liberado ao profissional / Reembolsado / Falta pagar; cada etapa com selo e ação — o cliente paga uma etapa ou todas (Pix/cartão simulados), confirma a etapa entregue ou contesta com motivo (sem travar as outras); sem resposta, libera em 48 h. O profissional começa as etapas em ordem, conclui, registra chegada/saída no "Diário de obra" (uma vez por dia) e propõe aditivos (aumenta → nova etapa a pagar; diminui → etapa não iniciada, com reembolso), que o cliente aprova ou recusa. "Encerrar o serviço" mostra o cálculo proporcional (etapas concluídas pagas, não iniciadas reembolsadas, taxa só sobre a etapa em andamento). API: `StagesService` com 9 rotas, 3 tabelas novas (`booking_stages`, `work_sessions`, `change_orders`) + `stage_id` em pagamentos e disputas, CHECKs e índice único parcial, status do agendamento segue as etapas, 5 notificações novas. Demonstração do Pages: pedido de **Pintor** (ou Pedreiro) recebe proposta de 5 dias em 3 etapas e o profissional fictício trabalha, entrega e pede um aditivo; no modo profissional, proposta por etapas é aceita e paga pelo cliente fictício, que confirma as entregas e aprova aditivos. Telas: `docs/screens/multiday/01…07`.

**Planejamento futuro registrado (pedido do dono do produto):** lojas parceiras (PRODUCT §10), cartão salvo + Pix com provedor certificado (§11, DEC-032), contratos e proteção contra incidentes (§12), serviços de vários dias com etapas (§13, Sprint 6C). Ver ROADMAP "Novos itens".

**Decisões de 2026-12-06 (dono do produto: "sim e sim"):** (1) cotação de provedores de pagamento feita em `docs/PAYMENT_PROVIDERS.md` — recomendação: **Asaas** (único com retenção/escrow documentada e liberação por API, menor custo público) e **Pagar.me** como alternativa; números públicos, a confirmar com o comercial; abrir conta/contrato é ação do dono. (2) **Serviço recorrente entra no MVP** (DEC-029 aceita, PRODUCT §14), junto com a Sprint 6C.

## Sprint 8 parte 2 — cartão salvo, chave Pix e repasses (2027-01-02, DEC-039)

- **Cartão salvo:** "Salvar este cartão" ao pagar (salva só depois da cobrança aprovada); próximos pagamentos escolhem o cartão salvo (`savedCardId`, só da própria conta; vencido → mensagem clara). Tela **Perfil → Pagamentos** lista e remove cartões. No banco só referência do provedor, bandeira, 4 últimos e validade.
- **Reautenticação por SMS** (SECURITY.md): código `REAUTH` para o celular da conta → prova de 5 min presa à sessão (`x-reauth-token`), exigida para adicionar cartão fora do pagamento, cadastrar/trocar chave Pix e sacar. Código de reautenticação não serve para login; mesmos limites de envio do login.
- **Ganhos do profissional a partir da razão:** disponível (D+2), a liberar, pagos e ainda protegidos, movimentações e saques. **Chave Pix** validada por tipo, guardada só mascarada. **Saque** mínimo R$ 20, um por vez (lock), lançado na razão (`PRO_RECEIVABLE` → `PAYOUTS`); recusa do provedor devolve o valor ao saldo uma única vez.
- **Varredura a cada 60 s:** conclui e libera agendamentos/etapas entregues há 48 h sem contestação, mesmo sem ninguém abrir o pedido.
- **Segurança de dependências:** 10 alertas altos novos de `ws`/`js-yaml` publicados desde a última auditoria — o `ws` 8.x está no servidor WebSocket da API (produção); corrigidos por override (ws 8.23.4 / 7.5.16, js-yaml 4.3.3 / 3.15.3).
- Demonstração (Pages) com o mesmo fluxo (3 serviços de exemplo nos ganhos). Telas: `docs/screens/payments/07…09`.

## Testes executados (saída real, 2027-01-02, após a Sprint 8 parte 2)

- `pnpm turbo run build lint typecheck test test:integration --force --continue` → `Tasks: 25 successful, 25 total` (rodado 2×: antes e depois dos overrides de dependências; a 1ª tentativa falhou no lint do app — `no-base-to-string` num teste novo — corrigido).
- tokens 28 ✓ · shared **124** ✓ (+7: saldo D+2, chave Pix, entrada com cartão salvo) · API unitários 18 ✓ · **API integração 113 ✓** (+6 em `wallet.int.test.ts`: reautenticação, chave Pix mascarada, cartão salvo/IDOR/vencido, saque D+2 com concorrência, saque recusado, varredura) · mobile **70** ✓ (+2 em `wallet-flow.test.tsx`).
- `pnpm audit --prod --audit-level high` → exit 0 após os overrides (27 vulnerabilidades: 5 baixas, 20 moderadas, 2 altas ignoradas e justificadas em SECURITY.md). Antes dos overrides: exit 1, 12 altas.
- `pnpm format:check` → "All matched files use Prettier code style!".
- `prisma migrate diff` banco × schema → migração vazia (sem divergência).
- Playwright na demonstração web local: login → modo profissional → Ganhos → chave Pix por e-mail → código SMS → saque de R$ 289; sem erros de console.

## Sprint 8 parte 1 — núcleo financeiro (2026-12-30, DEC-038)

- **API:** módulo `payments` com `PaymentProvider` + `FakePaymentProvider`; Pix com copia e cola (30 min) confirmado **só por webhook assinado** (HMAC, 5 min de tolerância, duplicado sem efeito); cartão por `cardToken` (só bandeira + 4 últimos no banco); recusa → 402 com mensagem clara.
- **Razão contábil** de partidas dobradas como fonte do valor retido (por agendamento e por etapa); no banco, gatilho que recusa transação que não fecha em zero e gatilho append-only; CHECKs nos pagamentos.
- **Liquidação única:** conclusão (ou 48 h sem contestação após a entrega) libera ao profissional (serviço − comissão) e à plataforma (comissão + taxa); cancelamento: taxa inteira ao profissional, resto reembolsado; Pix pago depois de cancelado/vencido é reembolsado na hora. Vários dias: um pagamento pode financiar várias etapas.
- **App:** escolha Pix/cartão com formulário de cartão tokenizado no aparelho (cartões de teste, dica no sandbox), card do Pix com copiar código, validade e "Simular pagamento do Pix", recibos ("Pago · retido até a conclusão" → "Pago ao profissional"), prazo de liberação automática; o mesmo para pagar etapas. Demonstração (Pages) com o mesmo fluxo.
- Telas: `docs/screens/payments/01…06`.

## Testes executados (saída real, 2026-12-30, após a Sprint 8 parte 1)

- `pnpm turbo run build lint typecheck test test:integration --force` → `Tasks: 25 successful, 25 total`.
- tokens 28 ✓ · shared 117 ✓ (+7 de pagamentos) · API unitários 18 ✓ · **API integração 107 ✓** (+8 em `payments.int.test.ts`, +ledger no cancelamento proporcional) · mobile 68 ✓.
- Teste de mutação manual: removida a liberação na liquidação → 3 testes de pagamentos falharam; código restaurado.
- `pnpm audit --prod --audit-level high` → exit 0 (16 vulnerabilidades: 1 baixa, 13 moderadas, 2 altas ignoradas e justificadas em SECURITY.md).
- `pnpm format:check` → "All matched files use Prettier code style!".
- Playwright na demonstração local: fluxo de pagamento (recusa → Pix → simulação → conclusão) e fluxo de vários dias com Pix por etapa, sem erros de console.
- **Falha intermitente observada:** 1 execução de `api:test:integration` falhou sob o turbo (1 arquivo) e **não se repetiu em 9 execuções seguintes** (4 isoladas, 3 pelo turbo, 2 do pipeline completo). O detalhe não foi capturado; fica registrada para investigação (suspeita: teste sensível a tempo sob carga).

## Testes executados (saída real, 2026-12-29, após a Sprint 6C parte 2)

- `pnpm turbo run build lint typecheck test test:integration --force` → `Tasks: 25 successful, 25 total` (lint: 0 erros; os 2 avisos antigos de `console` em `apps/api/perf/search.perf.ts`).
- tokens: `Tests 28 passed (28)` · shared: `Tests 110 passed (110)` (8 novos: plano de etapas e erros de soma/dias, ordem de início, contestação não trava, cancelamento proporcional com taxa na etapa em andamento e no início < 2 h, redução de etapa) · API unit: `Tests 18 passed (18)` · API integração (PostGIS): `Tests 99 passed (99)` (6 novos em `multiday.int.test.ts`: validação e DTO; fluxo completo com diário, 2º dia, contestação e liberação em 48 h; conclusão com +1 serviço; aditivos positivo, negativo com reembolso, respostas simultâneas e recusa; cancelamento proporcional; cancelamento pelo profissional, IDOR e `NOT_STAGED`) · mobile: `Tests: 66 passed, 66 total` (proposta por etapas, pagar/contestar etapa, aprovar aditivo + prévia proporcional, diário e aditivo do profissional; histórias da demonstração para cliente e profissional).
- `pnpm audit --prod --audit-level high` → primeiro `4 high (2 ignored)`, código 1: 2 alertas **novos** do `node-forge` 1.4.4 (GHSA-9qhm-wq3j-j774, GHSA-q5xr-2c22-5qfr) via `expo > @expo/cli` (ferramenta de desenvolvimento). Corrigido com override `node-forge@<1.5.0: 1.5.0` → `16 vulnerabilities found · Severity: 1 low | 13 moderate | 2 high (2 ignored)`, código 0; `expo --version` → `58.1.22`.
- `pnpm format:check` → `All matched files use Prettier code style!`
- Playwright na demonstração (390×844): cliente (pedido de pintura → proposta de 5 dias em 3 etapas → pagar etapa 1 → profissional começa e entrega → confirmar → pagar o resto → aditivo aprovado vira etapa 4 → prévia do encerramento) e profissional (proposta em 2 etapas → cliente aceita e paga → começar etapa → chegada/saída no diário); zero erros no console.

## Testes executados (saída real, 2026-12-28, após a Sprint 6C parte 1)

- `pnpm turbo run build lint typecheck test test:integration --force` → `Tasks: 25 successful, 25 total` (lint: 0 erros; os 2 avisos antigos de `console` em `apps/api/perf/search.perf.ts`).
- tokens: `Tests 28 passed (28)` · shared: `Tests 102 passed (102)` (7 novos: datas semanal/quinzenal/mensal, 5ª semana → 4ª, fuso de São Paulo à noite, ações e regras de pular/recusar) · API unit: `Tests 18 passed (18)` · API integração (PostGIS): `Tests 93 passed (93)` (9 novos: plano semanal gera 2 datas, leituras simultâneas sem duplicar, plano duplicado → 409, IDOR, visão do profissional sem endereço, pular/pausar/retomar/encerrar, recusa com 7 dias, horário ocupado, mensal na mesma semana) · mobile: `Tests: 60 passed, 60 total` (criar plano, atalho do plano, pular e pausar, recusar e encerrar pelo profissional; histórias da demonstração).
- `pnpm audit --prod --audit-level high` → `16 vulnerabilities found · Severity: 1 low | 13 moderate | 2 high (2 ignored)`, código de saída 0 (sem mudança).
- `pnpm format:check` → `All matched files use Prettier code style!`
- Playwright na demonstração (390×844): cliente (contratar → concluir → repetir a cada 15 dias → pular a 1ª data → "Seus planos") e profissional ("Clientes fixos" → recusar data); zero erros no console.

## Testes executados (saída real, 2026-12-27, após a Sprint 6B parte 2)

- `pnpm turbo run build lint typecheck test test:integration --force` → `Tasks: 25 successful, 25 total` (lint: 0 erros; 2 avisos antigos de `console` no script de carga `apps/api/perf/search.perf.ts`).
- tokens: `Tests 28 passed (28)` · shared: `Tests 95 passed (95)` · API unit: `Tests 18 passed (18)` · API integração (PostGIS): `Tests 84 passed (84)` (6 novos: posição só a caminho e apagada ao iniciar, IDOR, posição velha escondida, preço abaixo do teto com estorno, acima do teto com motivo + aprovação + 2 respostas simultâneas → 1 vale + cobrança complementar, recusa → teto, fora do serviço) · mobile: `Tests: 54 passed, 54 total` (cartões de acompanhamento, aprovação, valor final e envio de posição; histórias da demonstração).
- `pnpm audit --prod --audit-level high` → `16 vulnerabilities found · Severity: 1 low | 13 moderate | 2 high (2 ignored)`, código de saída 0 (sem mudança).
- `pnpm format:check` → `All matched files use Prettier code style!`
- Playwright na demonstração (390×844, GPS simulado): cliente (chamar → acompanhar ao vivo → aprovar novo valor) e profissional (aceitar → compartilhar posição → valor acima do teto → aguardando → aprovado); zero erros no console.

## Testes executados (saída real, 2026-12-27, após a Sprint 6B parte 1)

- `pnpm turbo run build lint typecheck test test:integration --force` → `Tasks: 25 successful, 25 total`.
- tokens: `Tests 28 passed (28)` · shared: `Tests 92 passed (92)` · API unit: `Tests 18 passed (18)` · API integração (PostGIS): `Tests 78 passed (78)` (11 novos de despacho: ondas, 4 aceites simultâneos → 1 vencedor, expiração sem cobrança, cancelamento, posição velha, IDOR, vazamento para fluxos agendados) · mobile: `Tests: 48 passed, 48 total` (telas de chamado e do profissional, história da demonstração).
- `pnpm audit --prod --audit-level high` → `16 vulnerabilities found · Severity: 1 low | 13 moderate | 2 high (2 ignored)`, código de saída 0. As 3 altas novas eram avisos publicados depois da Sprint 7: `mysql2` corrigido por override; `domutils` (2) é exceção justificada em SECURITY §6 (caminho vulnerável não é usado pelo app).
- `pnpm format:check` → `All matched files use Prettier code style!`
- Playwright na demonstração (390×844, GPS simulado): borracheiro (cotação → busca → aceite → agendamento) e guincho com destino (trajeto 3,9 km); modo profissional (ficar online → chamado → aceitar → agendamento); zero erros no console. A captura achou dois problemas, corrigidos: "Trajeto 0 km" quando o destino era o próprio local (agora bloqueado, `DESTINATION_TOO_CLOSE`) e cor do botão online na web.

## Testes executados (saída real, 2026-12-06, após a Sprint 7)

- `pnpm turbo run build lint typecheck test test:integration --force` → `Tasks: 25 successful, 25 total`.
- shared: `Tests 78 passed (78)` · API unit: `Tests 18 passed (18)` · API integração (PostGIS): `Tests 67 passed (67)` · mobile: `Tests: 39 passed, 39 total`.
- `pnpm audit --prod` → `9 vulnerabilities found · Severity: 1 low | 8 moderate` (nenhuma alta/crítica; `ws` corrigido por override, DEC-033).
- Playwright na demonstração (build web em modo demo, 390×844): pedido → propostas → conversa com contato mascarado → resposta do profissional → caixa de entrada → notificações; zero erros no console.

## Testes executados (anterior, 2026-12-01, após a Sprint 6A)

- `pnpm turbo run build lint typecheck test test:integration --force` → **25/25 tarefas com sucesso**.
- **217 testes**: tokens 28 · shared 70 · API 79 (18 unitários + 61 de integração com PostgreSQL 16 + PostGIS 3.4) · mobile 30 — inclui concorrência (7 propostas → 5; 2 aceites → 1 agendamento), IDOR em pedidos/agendamentos e regressão de foco das abas.
- `pnpm audit --prod --audit-level high` → 0 alta/crítica.
- E2E com **dois usuários simultâneos** (Playwright, 360 dp) contra a API real: cliente novo pede orçamento → profissional do seed vê a oportunidade e propõe → cliente compara, contrata e paga → profissional: a caminho, iniciado, concluído → cliente confirma → histórico. Zero erros de página. Capturas em `docs/screens/orders/`.

## Arquivos principais

`CLAUDE.md`, `docs/*`, `packages/{config,tokens,shared,db}`, `apps/api/src/**`, `apps/api/test/**`, `apps/web/app/**`, `apps/mobile/{app,src}/**`, `docker-compose.yml`, `apps/api/Dockerfile`, `.github/workflows/ci.yml`.

## Problemas conhecidos / limitações

- **Nome "Ajeita" é provisório:** falta busca no INPI, na Play Store e de domínio (DEC-001). Bloqueia o lançamento, não o desenvolvimento.
- Repositório: `github.com/thekingtiago4-bot/ajeita` (branch `main`). **CI do GitHub Actions verde** em 2026-11-30 (run 46377666623: format, build, lint, typecheck, unit, integração com PostGIS, audit). A primeira execução falhou no `format:check` porque o `next build` regenera `apps/web/next-env.d.ts`; corrigido ignorando o arquivo gerado no Prettier.
- Actions `checkout`/`setup-node`/`pnpm/action-setup` v4 rodam em Node 20 (aviso de descontinuação do GitHub); o Dependabot vai propor as atualizações.
- Build Docker neste ambiente exigiu injetar a CA do proxy da sessão em um Dockerfile derivado temporário (o Dockerfile do repositório não mudou). Imagem com 420 MB; dá para otimizar (prune do Prisma CLI no runtime).
- Aprovação de profissionais só via API (sem tela): o painel web de admin é a Sprint 9 (considerar antecipar uma tela mínima de fila).
- GitHub Pages está ativado no repositório e falhando no próprio GitHub (`HttpError: Not Found` no deploy); não faz parte do projeto — pode ser desativado em Settings → Pages.
- Itens de segurança pendentes listados em SECURITY §6 (Redis no throttler, orçamento de SMS, tolerância a refresh paralelo etc.).
- Categoria e perfil do profissional (visão do cliente) ainda usam dados de demonstração (DEC-018) — a Sprint 5 troca pela busca real, agora que existem profissionais aprovados com área PostGIS;
- Fonte ampliada 1,3× e comportamento nativo (teclado, SMS autofill, GPS) ainda não validados em emulador/aparelho Android — não há emulador neste ambiente.
- Recarregar o app na web exige novo login (tokens só em memória, DEC-017) — esperado.
- Pagamento roda no provedor simulado (DEC-038/039): sem dinheiro real até o adaptador do provedor em sandbox (parte 3, depende de conta/credenciais autorizadas pelo dono). Urgente ainda é "captura autorizada" sem pré-autorização real; `provider.refund` é chamado dentro da transação (com provedor real vira outbox). Liberação em 48 h agora roda numa varredura de 60 s no processo (com várias instâncias vira job BullMQ); expiração de propostas/pedidos ainda é avaliada na leitura. Saque é sob demanda (sem saque automático agendado). Salvar cartão durante um pagamento aprovado não pede código SMS (exceção consciente, DEC-039).
- Chamado urgente: sem mapa com ruas dentro do app (precisa de chave de provedor de mapas — autorização) e sem ligação mascarada (provedor pago — autorização); o acompanhamento mostra distância/tempo e abre o app de mapas do celular (DEC-035). Envio de posição só com o app aberto (em segundo plano exige permissão extra do Android — avaliar antes do lançamento). Destino do guincho só entre endereços salvos (sem busca livre/mapa). Ondas avançam por timer no processo — com mais de uma instância da API precisa virar job (BullMQ). GPS real em aparelho Android não validado (sem emulador aqui; testado com GPS simulado no navegador).
- Push no celular ainda não liga: precisa do projeto EAS (`projectId`) para gerar o token Expo (DEC-033). Notificações no app e tempo real funcionam.
- Pages: a fonte do GitHub Pages precisa estar em **Settings → Pages → Source: GitHub Actions** (mudança de configuração que este ambiente não consegue fazer pela API).
- Plano recorrente: sem cobrança automática 48 h antes (cartão salvo/Pix — Sprint 8); cada data é paga no app como um agendamento comum. Substituto para uma data é um atalho para a categoria, sem convite automático. Geração por timer no processo — com várias instâncias vira job (BullMQ).
- Vários dias: pagamento por etapa é simulado (escrow real, sinal para material e repasse por etapa na Sprint 8); etapa contestada fica parada até o painel admin (Sprint 9); liberação em 48 h é avaliada na leitura (vira job BullMQ na Sprint 8); sem fotos no diário de obra (precisa de armazenamento de arquivos — MinIO/S3 em produção).
- Modo escuro definido nos tokens, mas desativado no app (`userInterfaceStyle: light`).

## Ambiente local (sessões de nuvem do Claude)

```bash
pg_ctlcluster 16 main start          # Postgres 16 + PostGIS (instalado via apt nesta sessão)
# usuário ajeita/ajeita_dev (superuser só local, para CREATE EXTENSION), bancos ajeita_dev e ajeita_test
cp packages/db/.env.example packages/db/.env && cp apps/api/.env.example apps/api/.env
pnpm db:deploy && pnpm db:seed
```

Se o container for novo: `apt-get install -y postgresql-16-postgis-3` e recriar usuário/bancos (comandos no histórico do CLAUDE.md §9).

## Próxima tarefa prioritária

1. **Sprint 8 parte 3 — adaptador do provedor real em sandbox** (bloqueada: precisa de conta sandbox Asaas/Pagar.me e credenciais autorizadas pelo dono): tokenização pelo SDK do provedor, webhooks reais de pagamento e de repasse, reconciliação de saques `PROCESSING`, `refund` via outbox.
2. Enquanto isso (sem bloqueio): jobs BullMQ (Redis) para ondas do urgente, varredura de liberação, expirações e geração do plano recorrente; cobrança automática do plano recorrente com cartão salvo; painel admin mínimo (fila de aprovação de profissionais e disputas — Sprint 9).
3. Pendências que dependem do dono: busca INPI do nome, conta do provedor de pagamento, provedor de mapas, ligação mascarada, conta EAS (push), Play Store.
