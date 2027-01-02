# Registro de decisões (ADR resumido)

Formato: **DEC-NNN — Título** · data · status · contexto → decisão → consequências.

### DEC-001 — Nome de trabalho "Ajeita"

2026-11-30 · aceita (provisória)
Contexto: o produto precisa de nome original, sem marcas existentes. Busca web rápida não encontrou app de serviços com esse nome.
Decisão: usar "Ajeita" (de "ajeitar": arrumar, consertar) como nome e escopo npm `@ajeita/*`; `applicationId` Android `com.ajeita.app` (provisório).
Consequências: **antes do lançamento** é obrigatório: busca formal no INPI (classes 35, 37, 42 e 45), checagem na Play Store, domínio e redes sociais. Se houver conflito, renomear é barato enquanto não publicado (concentrado em `packages/tokens/src/brand.ts`, `app.json` e textos).

### DEC-002 — Um único app Android com modos Cliente e Profissional

2026-11-30 · aceita
Contexto: Uber/iFood usam apps separados; para um lançamento enxuto, dois apps dobram custo de build, loja e manutenção.
Decisão: um app com grupos de rota `(client)` e `(pro)` e troca de modo no perfil.
Consequências: bundle maior; permissões de localização em segundo plano solicitadas só ao ativar o modo Pro. Reavaliar separação com > 50k profissionais ativos.

### DEC-003 — Monólito modular NestJS

2026-11-30 · aceita
Decisão: um serviço de API com módulos isolados; filas BullMQ para trabalhos assíncronos.
Consequências: deploy simples; disciplina de fronteiras entre módulos é exigida em code review.

### DEC-004 — TypeScript 6.0.x em vez de 7.x

2026-11-30 · aceita
Contexto: TS 7.0 (compilador nativo) é o `latest` no npm, mas ferramentas que usam a API do compilador (typescript-eslint, Nest CLI, ts-jest, Next) ainda podem não suportar plenamente.
Decisão: fixar `typescript@~6.0.3` no workspace. Reavaliar quando typescript-eslint e Expo declararem suporte oficial ao 7.
Consequências: nenhuma funcionalidade de linguagem perdida para este projeto.

### DEC-005 — Prisma 7 estável (não 8 RC)

2026-11-30 · aceita
Contexto: a tag `latest` do Prisma aponta para `8.0.0-rc`; a última estável é 7.10.x.
Decisão: usar Prisma 7.10.x com `@prisma/adapter-pg`. PostGIS via `Unsupported` + SQL cru em repositório dedicado.

### DEC-006 — Dinheiro em centavos inteiros + razão de partidas dobradas

2026-11-30 · aceita
Decisão: todos os valores `Int` em centavos; toda movimentação gera `LedgerEntry` balanceado.
Consequências: conciliação simples e auditável; exige helper de formatação na UI.

### DEC-007 — Provedor de pagamento: adiado

2026-11-30 · pendente
Contexto: escolher exige contrato/credenciais (autorização humana).
Decisão: implementar contra a interface `PaymentProvider` com adapter fake; avaliação comparativa documentada em MONETIZATION §4.

### DEC-008 — Autenticação por OTP via SMS

2026-11-30 · aceita
Contexto: público brasileiro usa majoritariamente o celular como identidade; senha aumenta atrito e suporte.
Decisão: login sem senha via OTP; e-mail opcional para recibos. Provedor de SMS adiado (fake em dev).
Consequências: custo por SMS; mitigar com rate limit e, no futuro, verificação via WhatsApp.

### DEC-009 — Identidade visual própria (Mata + Ocre, Bricolage + Figtree)

2026-11-30 · aceita
Decisão: paleta verde-escuro + ocre sobre neutros quentes; fontes OFL. Ver DESIGN_SYSTEM.md.
Consequências: diferenciação clara de Uber (preto), iFood (vermelho), Airbnb (coral), GetNinjas (azul/laranja).

### DEC-010 — Ambiente de desenvolvimento sem Docker daemon

2026-11-30 · aceita
Contexto: no ambiente de nuvem do Claude o daemon Docker não está ativo.
Decisão: `docker-compose.yml` é mantido para desenvolvedores; aqui usamos PostgreSQL 16 + PostGIS instalados localmente. CI usa o serviço `postgis/postgis`.

### DEC-011 — Verificação de sessão: só em rotas com papel exigido

2026-11-30 · aceita (revisada após revisão de segurança)
Contexto: consultar a sessão no banco a cada requisição custa uma query por chamada; não consultar deixa um token roubado/rebaixado válido por até 15 min.
Decisão: rotas comuns validam apenas assinatura, `iss`, `aud` e `exp` do JWT (15 min). Rotas com `@Roles(...)` revalidam no banco: família de sessão viva, conta ativa e papéis atuais — admin rebaixado ou sessão revogada perde acesso imediatamente.
Consequências: em rotas comuns, logout/suspensão levam até 15 min para cortar o acesso. Rotas sensíveis futuras (pagamento, saque) devem usar `@Roles` ou checagem explícita.

### DEC-012 — Ícones Phosphor por import profundo no app

2026-11-30 · aceita
Contexto: o Metro não faz tree-shaking; importar da raiz de `phosphor-react-native` levou o bundle comum web a 6,4 MB.
Decisão: registro curado em `apps/mobile/src/ui/icons.ts` com imports de `phosphor-react-native/src/icons/<Nome>`. Novos ícones são adicionados ali; um teste garante cobertura do catálogo.
Consequências: bundle comum caiu para 830 KB.

### DEC-013 — `THROTTLE_DISABLED` apenas em testes

2026-11-30 · aceita
Decisão: suítes de integração desligam o rate limit por IP via `THROTTLE_DISABLED=true`; a validação de ambiente recusa a flag fora de `NODE_ENV=test`. Uma suíte específica roda **com** throttling para provar o 429.

### DEC-014 — OTP: novo cadastro não consome o código

2026-11-30 · aceita
Decisão: se o telefone não tem conta e faltam nome/aceite dos termos, a API responde 422 `AUTH_PROFILE_REQUIRED` sem consumir o código; o app coleta os dados e reenvia o mesmo código. Evita um segundo SMS no cadastro.

### DEC-015 — Seed do catálogo a partir de `@ajeita/shared`

2026-11-30 · aceita
Decisão: `SERVICE_CATALOG` em `@ajeita/shared` é a fonte do seed (idempotente, por `slug`); em runtime o banco é a fonte de verdade (admin altera comissão/ativação). Web e app usam o catálogo compartilhado só como fallback/conteúdo estático.

### DEC-016 — Override de `effect` (vulnerabilidade transitiva do Prisma)

2026-11-30 · aceita
Contexto: `prisma > @prisma/config > effect@3.20.0` tem ReDoS (GHSA-7589-6fvf-x4pw, alta).
Decisão: `overrides.effect = 3.22.5` em `pnpm-workspace.yaml` (mesma major). CLI do Prisma validado (`validate`, `migrate status`, `generate`). Remover quando o Prisma atualizar a dependência.

### DEC-017 — Sessão no app: SecureStore no Android, só memória na web

2026-11-30 · aceita
Decisão: tokens no `expo-secure-store` (Android Keystore). Na web (usada só para pré-visualização e testes visuais) os tokens ficam apenas em memória — nunca em `localStorage`. Recarregar a página na web exige novo login.
Consequências: o refresh no cliente é "single-flight" (uma única renovação compartilhada entre requisições simultâneas), porque a API revoga a família em rotações paralelas (DEC-011 / SECURITY §6).

### DEC-018 — Dados de demonstração explícitos até a busca real

2026-11-30 · aceita
Decisão: categoria e perfil do profissional usam perfis de demonstração (`apps/mobile/src/lib/demo.ts`) até a Sprint 5 (busca geográfica). As telas avisam "Prévia com perfis de demonstração". Os botões de contratar mostram "chega na próxima atualização" em vez de fingir um fluxo.
Consequências: nenhuma tela simula transação. Remover `demo.ts` é critério de aceite da Sprint 5.

### DEC-019 — Logs de requisição mínimos (LGPD)

2026-11-30 · aceita
Contexto: a redação do pino não cobre os "bindings" da requisição; IP e cabeçalhos apareciam em linhas de log de outros módulos.
Decisão: serializers do `pino-http` registram apenas `id`, `method`, `url` sem query e `statusCode`. Verificado com requisição real: nenhum IP, user-agent ou telefone no log.

### DEC-020 — KYC com revisão manual e armazenamento privado local em dev

2026-11-30 · aceita
Decisão: documentos e selfie são enviados à API (multipart, máx. 8 MB, tipo validado por _magic bytes_, nunca pelo nome) e guardados por um `StorageProvider` privado — em dev/test, diretório local com permissões 0600; em produção a validação de ambiente **recusa** o driver local até existir o adaptador de object storage (S3/R2). Não há URL pública: o admin lê pelo endpoint `/v1/admin/professionals/:id/documents/:kind`, e cada acesso gera registro em `audit_logs`. A verificação é manual (painel admin); um `KycProvider` automático (biometria) fica para a fase de lançamento, com autorização.

### DEC-021 — CPF criptografado + hash para unicidade

2026-11-30 · aceita
Decisão: CPF em AES-256-GCM (`DATA_ENCRYPTION_KEY`, formato versionado `v1.`) e um HMAC-SHA256 com chave separada (`DOCUMENT_HASH_KEY`) em coluna única — impede o mesmo CPF em duas contas sem descriptografar. A API só devolve os 4 últimos dígitos.

### DEC-022 — O que o profissional pode editar após enviar

2026-11-30 · aceita
Decisão: em `DRAFT`/`REJECTED` tudo é editável (editar um cadastro reprovado volta para `DRAFT`). Em análise, nada muda. Aprovado, pode alterar nome de exibição, bio, área e raio; CPF, nascimento e serviços só via suporte (evita trocar para categoria que exige antecedentes sem nova verificação).

### DEC-023 — Migrations em ambiente não interativo

2026-11-30 · aceita
Contexto: `prisma migrate dev` recusa rodar sem TTY quando a mudança tem aviso (ex.: índice único).
Decisão: gerar o SQL com `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` numa pasta `prisma/migrations/<timestamp>_<nome>/`, revisar e aplicar com `prisma migrate deploy` (dev e teste). Confirmar ausência de drift repetindo o diff (saída vazia).

### DEC-024 — Busca geográfica em duas fases, ranking em código compartilhado

2026-11-30 · aceita
Contexto: o ranking do PRODUCT §5 precisa de componentes normalizados e deve ser testável; o PostGIS não estima a seletividade de `ST_DWithin` com raio por linha (estima 1 linha), e qualquer JOIN/EXISTS com `users` vira loop aninhado com varredura completa (medido: p95 479 ms com 10 mil profissionais).
Decisão:

- Fase 1: consulta enxuta em `professional_profiles` (pré-filtro com raio constante de 100 km para usar o índice GiST, depois o raio de cada profissional), até 500 candidatos por distância; status da conta conferido numa consulta `id = ANY(...)` separada.
- Ranking em `@ajeita/shared/ranking.ts` (mesma função testada em unidade), paginação por cursor opaco (offset).
- Fase 2: nome, categoria e preço só para os itens da página.
- Recência via coluna desnormalizada `professional_profiles.last_active_at`, atualizada no login e na renovação de sessão.
- Distâncias públicas arredondadas para cima em passos de 0,5 km (mín. 0,5) para não permitir triangular o ponto-base (geralmente a casa do profissional).
  Resultado medido (`pnpm --filter @ajeita/api perf:search`, banco local): **10 mil profissionais: p50 37 ms, p95 59 ms** (meta < 150 ms ✓). 50 mil concentrados na mesma região: p95 432 ms ✗.
  Próximo passo quando a densidade crescer: ordenar candidatos com KNN (`base_location <-> ponto`, usa GiST) e/ou particionar por cidade; cache curto por célula geográfica.

### DEC-025 — Geocodificação: centróide da cidade como fallback, sem serviço externo

2026-11-30 · aceita
Contexto: endereços digitados sem GPS não têm coordenada; geocodificação por rua exige provedor externo (custo/credencial e envio de endereços a terceiros — requer autorização).
Decisão: `GeocodingProvider` com adaptador offline de centróides (capitais + região-piloto). O endereço fica marcado `location_source = CITY` e o app avisa "distâncias aproximadas" e sugere usar a localização. Endereços com GPS ficam `GPS`.
Consequências: busca funciona sem GPS, com precisão de cidade; adaptador de rua entra com autorização (mesma interface).

### DEC-026 — Fuso horário fixo de São Paulo (UTC−3)

2026-12-01 · aceita
Decisão: datas em UTC no banco e na API; regras de agenda (disponibilidade, horários reserváveis) convertem com deslocamento fixo de −3 h (`@ajeita/shared/orders.ts`), pois o Brasil não adota horário de verão desde 2019. Exibição com `timeZone: 'America/Sao_Paulo'`. Ao expandir para fusos diferentes (AC, AM, MS/MT, Noronha), o fuso passa a ser do endereço/profissional.

### DEC-027 — Pedidos e agendamentos: SQL parametrizado e concorrência explícita

2026-12-01 · aceita
Contexto: o Prisma não gera `create` para tabelas com coluna geográfica obrigatória (`service_requests.location`, `bookings.location`).
Decisão: inserção por `INSERT ... SELECT` parametrizado, copiando o ponto do endereço do próprio cliente (posse garantida no `WHERE`). Concorrência: limite de 5 propostas com `pg_advisory_xact_lock` por pedido; aceite com compare-and-set do status do pedido (só um vence); agenda de pacotes com lock por profissional + checagem de sobreposição; transições de status com `UPDATE ... WHERE status = <esperado>` validadas pela máquina de estados compartilhada e registradas em `booking_events`.
Resultado: testes de integração com 7 propostas simultâneas (exatamente 5 aceitas) e 2 aceites simultâneos (exatamente 1 agendamento).

### DEC-028 — Pagamento simulado até a Sprint 8

2026-12-01 · **substituída pela DEC-038** (2026-12-30)
Decisão: `POST /bookings/:id/pay` registra um `Payment` com `provider = 'sandbox'` (capturado, idempotente por agendamento) e confirma o agendamento. O app avisa "Ambiente de testes: pagamento simulado". A Sprint 8 substitui pelo `PaymentProvider` real com escrow e razão contábil. Endereço completo só é revelado ao profissional após o pagamento.

### DEC-029 — Serviço recorrente entra no MVP (Sprint 6C)

2026-12-01 · proposta · 2026-12-06 · **aceita** (dono do produto: "sim")
Contexto: diarista e piscineiro semanais/quinzenais são o principal motor de recompra nesse mercado.
Decisão: entidade `RecurringPlan` (cliente, profissional, categoria, endereço, frequência semanal/quinzenal/mensal, dia da semana, horário, preço por ocorrência, status `ACTIVE | PAUSED | CANCELLED`) que gera `Booking`s comuns com antecedência de 14 dias. Cada ocorrência mantém pagamento, status, cancelamento e avaliação próprios — o fluxo atual não muda. Cobrança de cada ocorrência no cartão salvo (ou Pix enviado 48 h antes) a partir da Sprint 8; até lá, pagamento simulado como hoje.
Regras: plano criado a partir de um agendamento concluído (cliente já conhece o profissional) ou de pacote recorrente; pular uma data sem cancelar o plano; pausar/cancelar a qualquer momento sem multa (as ocorrências já geradas seguem a regra normal de cancelamento); se o profissional recusar/cancelar uma ocorrência, o cliente recebe sugestão de substituto só para aquela data.

### DEC-030 — Demonstração pública no GitHub Pages, sem backend

2026-12-06 · aceita (pedido do dono do produto: "algo palpável para apresentar")
Decisão: site estático publicado pelo workflow `pages.yml` — landing (`/`), página de apresentação com o app numa moldura de celular e roteiro (`/demo/`) e o app Expo para web em **modo demonstração** (`/app/`, `EXPO_PUBLIC_DEMO=1`). No modo demonstração o `ApiClient` usa uma API simulada em memória (`apps/mobile/src/demo/mockApi.ts`) com as mesmas rotas e contratos da API real e as regras de `@ajeita/shared` (preço, comissão, ranking, cancelamento, máquina de estados). A história avança com o tempo: propostas chegam segundos após o pedido; após o pagamento o profissional sai, inicia e conclui; no modo profissional, o cliente fictício aceita a proposta.
Garantias: faixa fixa "Demonstração · dados fictícios · nenhuma cobrança real"; nenhum dado sai do navegador; recarregar reinicia a demonstração; builds normais não ativam o modo (a flag só existe no workflow de Pages). Testes do `mockApi` mantêm a demonstração funcionando conforme o app evolui.
Consequências: o nome "Ajeita" fica público antes da busca no INPI (DEC-001) — risco aceito para a apresentação; renomear continua barato.

### DEC-031 — Conversas guardam o id de usuário do profissional

2026-12-06 · aceita
Decisão: `conversations.professional_id` armazena o **id do usuário** do profissional (não o do perfil), para checar participação com uma comparação direta. Conversas são criadas na primeira proposta (pedido + profissional) ou no agendamento de pacote. Mensagens são mascaradas até existir agendamento pago entre os dois; o texto original fica criptografado (`raw_body_encrypted`) só para mediação de disputas e nunca é retornado pela API.

### DEC-032 — Pagamentos: não processar cartão "do zero"; provedor certificado com tokenização

2026-12-06 · proposta (aguardando escolha do provedor e contrato)
Contexto: o dono do produto sugeriu criar uma API de pagamentos própria para cadastrar cartões e Pix com segurança.
Análise: processar cartão diretamente exige certificação **PCI-DSS nível 1** (auditoria anual, infraestrutura isolada, custo de centenas de milhares de reais) e credenciamento junto a adquirentes/bandeiras; um vazamento de cartões gera multas e responsabilidade civil. Para Pix, operar diretamente exige ser participante do arranjo (instituição autorizada pelo Banco Central) ou usar um PSP.
Decisão proposta: **o Ajeita constrói a própria camada de pagamentos** (carteira do cliente, escrow, split, repasses, ledger, conciliação, webhooks) — essa é a "API de pagamento" nossa — **sobre um provedor certificado** que faz a parte regulada: cofre de cartões (tokenização no app, o número do cartão nunca toca nossos servidores), cobrança, Pix dinâmico, contas de recebimento dos profissionais e split. Interface `PaymentProvider` permite trocar de provedor sem mudar o app.
Cotação feita em `docs/PAYMENT_PROVIDERS.md` (2026-12-06): Asaas como 1ª opção (escrow documentado), Pagar.me como alternativa. Contrato e credenciais exigem o dono. Candidatos avaliados: Pagar.me, Mercado Pago (marketplace), Asaas, Iugu, Stripe (Connect no Brasil), Zoop. Critérios: split/marketplace com subcontas, escrow com liberação manual, Pix + cartão com tokenização, KYC de recebedores, taxas, prazo de repasse, sandbox, webhooks assinados, suporte.

### DEC-033 — Tempo real no app: dicas viram atualização; push do aparelho depende do EAS

2026-12-06 · aceita
Decisão: o app mantém uma conexão socket.io com `/rt` enquanto logado (token lido a cada reconexão; recusa do servidor → renova o token via REST e reconecta). Os eventos só dizem "algo mudou" (ids); o app invalida as consultas afetadas (`staleKeysFor`) e relê pela API REST, então a autorização continua num lugar só. Enquanto conectado, o polling das telas de pedido/agendamento fica desligado; sem conexão, volta como plano B. Na demonstração (sem servidor), a caixa de entrada é relida a cada 3 s.
Push no aparelho (`expo-notifications`) só será ligado quando existir o projeto EAS (`projectId`), necessário para o token Expo; criar o projeto/conta é ação do dono. A API e o registro de dispositivos já estão prontos (Sprint 7 parte 1).
Segurança: `ws` < 8.23 (via socket.io-client) tinha falha de DoS (GHSA-37g9-w4hg-h9qr); forçado 8.23.1 por override no `pnpm-workspace.yaml` até o engine.io atualizar.

### DEC-034 — Chamado urgente: o pedido é a busca; o agendamento nasce no aceite

2026-12-27 · aceita
Contexto: `Booking.professionalId` é obrigatório e a máquina de estados do agendamento não tem estado "procurando"; o rascunho de `dispatch_offers` apontava para o agendamento.
Decisão: o chamado urgente é um `ServiceRequest` com `mode = URGENT` (`OPEN` = procurando). As ofertas (`dispatch_offers`) passam a apontar para o pedido (`request_id`, único por profissional). O primeiro aceite vence com um compare-and-set `OPEN → BOOKED` na mesma transação que cria o `Booking` — igual ao aceite de proposta — e o agendamento já nasce `CONFIRMED`, porque o cliente autorizou o pagamento ao chamar (sandbox até a Sprint 8, DEC-028). Sem aceite até o fim da última onda → `EXPIRED`, sem cobrança, cliente notificado.
Ondas: 3 → 6 → 10 → 20 km, 30 s cada, até 15 profissionais online por onda (mais próximos primeiro; posição com até 5 min). As ondas avançam num timer no processo (5 s) **e** a cada leitura do chamado, então um tick perdido não trava a busca; `ON CONFLICT DO NOTHING` impede oferta duplicada entre ticks concorrentes. Com mais de uma instância da API, o timer vira job BullMQ (Sprint 8).
Preço: faixa por tabela da categoria (`quoteUrgent`): guincho pelo trajeto (1,3 × linha reta), demais pela distância do profissional online mais próximo (padrão 5 km, teto 20 km), adicional noturno no horário de São Paulo. O agendamento usa a estimativa; o teto é o máximo da faixa.
Consequências: os fluxos agendados filtram `mode = SCHEDULED` (chamado urgente não aparece como oportunidade nem em "Meus pedidos"). Migração `20261227120000_dispatch_offers_by_request` (a tabela estava vazia). Acompanhamento ao vivo e preço final: DEC-035.

## DEC-035 — Acompanhamento ao vivo sem mapa embutido; preço final com teto

Data: 2026-12-27 · Status: aceita
Contexto: PRODUCT §4.4 pede o profissional "no mapa" a caminho e preço final ≤ teto (+10 % só com aprovação). Um mapa com ruas dentro do app Android exige chave de um provedor de mapas (credencial externa — CLAUDE.md §11) e a ligação mascarada exige um provedor de telefonia pago.
Decisão: (1) **sem mapa embutido por enquanto**: a tela do agendamento urgente mostra distância, tempo estimado, barra de progresso e "atualizado há X s"; "Ver no mapa" / "Abrir rota no mapa" abrem o app de mapas do próprio celular (`geo:` no Android) — grátis e sem chave. (2) Posição do profissional a cada 10 s (`PUT /v1/bookings/:id/location`, limite 30/min) **só** com o agendamento `CONFIRMED`/`EN_ROUTE`; ao iniciar o serviço a posição é apagada e novos envios dão `TRACKING_OFF`; posição com mais de 2 min não aparece. O cliente recebe a dica `booking.location` por WebSocket e relê `GET /v1/bookings/:id/tracking` (sem WebSocket, consulta a cada 10 s). (3) Teto = máximo da faixa cotada, gravado no aceite (`price_cap_cents`). Durante o serviço o profissional define o valor final uma única vez: até o teto aplica na hora (diferença estornada); até teto + 10 % precisa de motivo e da aprovação do cliente (recusa → vale o teto); acima disso `FINAL_PRICE_TOO_HIGH`. Enquanto o cliente não responde, o profissional não consegue finalizar (`PRICE_APPROVAL_PENDING`). Respostas concorrentes: compare-and-set, só uma vale. Diferença positiva vira cobrança complementar (`booking:<id>:adjust`, sandbox).
Consequências: mapa com ruas entra quando houver autorização para um provedor (ex.: chave Android de mapas) — a tela já tem o espaço. Ligação mascarada continua pendente de cotação e autorização; até lá o contato é pelo chat. Migração `20261227180000_urgent_tracking_final_price`.

## DEC-036 — Plano recorrente: regras de datas, geração e ações

Data: 2026-12-28 · Status: aceita
Contexto: PRODUCT §14 (DEC-029) pede plano "toda semana / a cada 15 dias / todo mês" criado a partir de um serviço concluído, com ocorrências que são agendamentos normais. Faltava definir datas do mês, quem gera, o que acontece com datas já criadas ao pausar e como o profissional recusa.
Decisão: (1) **Datas:** o atendimento de origem é a âncora (não é uma data do plano); semanal e quinzenal repetem dia da semana e horário de São Paulo; **mensal = mesma "n-ésima" semana do mês** (ex.: 1ª terça), com a 5ª virando a 4ª para existir todo mês. Regras puras em `@ajeita/shared/recurring` (`occurrencesBetween`, `isOccurrence`, `recurrenceLabel`). (2) **Geração:** agendamentos `PENDING_PAYMENT` com pelo menos 2 h de antecedência e até **14 dias** à frente; roda num timer de 10 min no processo **e** a cada leitura do plano (com várias instâncias vira job BullMQ, Sprint 8). Idempotente: lock consultivo por plano + índice único `(recurring_plan_id, scheduled_start)`. (3) **Conflito:** se o profissional já tiver outro serviço no horário, a data vira `UNAVAILABLE` (salto `SYSTEM`) e o cliente é avisado com atalho para outros profissionais da categoria. (4) **Cliente:** pular data (só sem pagamento — data paga se cancela pelo agendamento, com a regra normal), pausar, retomar, encerrar, sem multa; pausar/encerrar cancela as datas futuras **não pagas** e as desliga do plano (permite gerar de novo ao retomar); datas pagas continuam. (5) **Profissional:** "Não posso nesta data" com **≥ 7 dias** de aviso (`DECLINE_TOO_LATE` antes disso) e "Encerrar plano" (cancela as datas a partir de 7 dias; as mais próximas continuam). Cancelamento de data não paga feito pelo lado do profissional é registrado com ator `SYSTEM` (a máquina de estados não deixa o profissional cancelar `PENDING_PAYMENT`), `cancelledBy = PROFESSIONAL`, taxa 0. (6) **Um plano ativo/pausado** por cliente + profissional + categoria; urgentes não viram plano. (7) Profissional vê só o bairro do cliente no plano (endereço só no agendamento pago, como hoje).
Consequências: cobrança automática 48 h antes (cartão salvo/Pix) fica para a Sprint 8 — até lá cada data é paga no app como um agendamento comum. Sugerir um substituto só para uma data hoje é o atalho para a categoria (sem convite automático). Migração `20261228090000_recurring_plans`.

## DEC-037 — Serviços de vários dias: etapas, diário de obra, aditivos e cancelamento proporcional

Data: 2026-12-29 · Status: aceita
Contexto: PRODUCT §13 pede obras e pinturas com prazo de vários dias, pagamento por etapas retido, aditivos aprovados pelo cliente e cancelamento proporcional. A máquina de estados do agendamento (uma visita) não cobre isso.
Decisão: (1) **Proposta:** `multiDay { workDays 1–60, stages? (2–8) }`; a regra pura `planStages` exige que a soma das etapas seja o preço e a soma dos dias seja o prazo; vários dias sem etapas = uma etapa "Serviço completo"; **um dia sem etapas continua sendo um agendamento comum** (nada muda nos fluxos existentes). (2) **Pagamento por etapa:** cada etapa tem seu preço/taxa/comissão (`calculatePrice`), é paga antes de começar (uma ou todas de uma vez, chave de idempotência `stage:<id>:capture`) e fica retida; liberada quando o cliente confirma a etapa ou 48 h após a entrega (liberação calculada na leitura, sob lock). Sandbox até a Sprint 8 (escrow real e razão). (3) **Ordem:** o profissional só começa uma etapa paga quando nenhuma está em andamento e nenhuma anterior está por pagar/pagar começar; **etapa contestada não trava** as seguintes (a resolução fica para o admin, Sprint 9). (4) **Diário de obra:** um check-in por dia de São Paulo (`@@unique(booking, day)`), só com etapa em andamento; check-out do dia. (5) **Aditivos:** só o profissional propõe, um pendente por vez (índice único parcial); positivo vira nova etapa "Aditivo: …" a pagar; negativo reduz uma etapa **ainda não iniciada** (mínimo R$ 10) e reembolsa a diferença se ela já estava paga; dias extras somam ao prazo. Resposta com compare-and-set (duas respostas simultâneas → uma vence). (6) **Cancelamento proporcional** (`cancelStages`): concluídas/entregues são pagas; não iniciadas são reembolsadas; taxa (regra de cancelamento agendado) só sobre a etapa em andamento, ou sobre a primeira paga se nada começou e faltam < 2 h; profissional cancelando não paga taxa. Permite cancelar em andamento por uma regra explícita `staged-cancel`, sem mudar a máquina de uma visita. (7) **Status do agendamento segue as etapas** (`syncStaged`): primeira etapa paga → Confirmado; trabalho começou → Em andamento; todas entregues/concluídas/contestadas → Aguardando confirmação; todas concluídas → Concluído (+1 serviço concluído). `/pay`, `/status` e `/confirm` de uma visita → 409 `STAGED_BOOKING`.
Consequências: sinal para material, escrow real e repasse por etapa ficam para a Sprint 8; mediação de etapa contestada, para o painel admin (Sprint 9). Plano recorrente não é oferecido para serviço por etapas.

## DEC-038 — Núcleo financeiro: provedor simulado, escrow pela razão e liquidação única

Data: 2026-12-30 · Status: aceita
Contexto: até aqui o pagamento era um registro "capturado" sem dinheiro de verdade circulando (DEC-028). A Sprint 8 precisa de escrow, razão contábil e webhooks idempotentes, mas a conta sandbox do provedor (Asaas/Pagar.me, `docs/PAYMENT_PROVIDERS.md`) depende de autorização do dono — então o núcleo foi construído contra uma interface, com um provedor simulado fiel ao fluxo real.
Decisão:

1. **Interface `PaymentProvider`** (`createPix`, `chargeCard`, `refund`, `parseWebhook`) e um único adaptador hoje, `FakePaymentProvider` (`PAYMENT_PROVIDER=fake`). Em produção a API **recusa iniciar** com o provedor simulado ou com o segredo de webhook de desenvolvimento.
2. **Pix** gera uma cobrança `PENDING` com copia e cola e validade de 30 min; **só o webhook assinado confirma** (HMAC-SHA256 sobre `timestamp.corpo`, tolerância de 5 min, comparação em tempo constante). Novo toque com o mesmo valor reaproveita o mesmo código; cobrança vencida vira `EXPIRED`. No sandbox, o botão "Simular pagamento do Pix" chama `POST /v1/sandbox/payments/:id/pay-pix`, que **passa pelo mesmo webhook assinado** (só o cliente dono; 404 em produção).
3. **Cartão** é tokenizado no aparelho; a API recebe só `cardToken` e guarda bandeira + 4 últimos. Enquanto não houver SDK do provedor, o tokenizador é o de testes (`fakeTokenizeCard`, apenas cartões de teste: 4242… aprovado, 4000…0002 recusado, 4000…9995 sem limite). Recusa → 402 `CARD_DECLINED`/`INSUFFICIENT_FUNDS` com mensagem clara; cartão em processamento há < 60 s → 409 `PAYMENT_IN_PROGRESS`.
4. **Razão de partidas dobradas é a fonte da verdade do dinheiro retido.** Captura: débito `CLIENT_PAYABLE` / crédito `ESCROW`; liberação: débito `ESCROW` / crédito `PRO_RECEIVABLE` (com `professional_id`) + `PLATFORM_REVENUE`; reembolso: débito `ESCROW` / crédito `REFUNDS`. Retido = saldo credor de `ESCROW` por agendamento (ou por etapa). No banco: **gatilho adiado** que recusa qualquer transação cujo `transaction_id` não feche em zero e **gatilho append-only** (sem UPDATE de valores nem DELETE).
5. **Liquidação acontece uma vez** (compare-and-set em `settled_at`, no agendamento e na etapa): concluído → profissional recebe serviço − comissão, plataforma comissão + taxa de serviço, sobra (aditivo negativo etc.) volta ao cliente; cancelado → **a taxa de cancelamento vai inteira para o profissional** (PRODUCT §4.8), o resto (taxa de serviço incluída) é reembolsado. Conclusão automática 48 h após a entrega sem contestação (avaliada na leitura, sob lock).
6. **Pix pago tarde** (depois de cancelado ou vencido) é capturado e **reembolsado na hora**, nunca perdido. Webhook duplicado não tem segundo efeito (`webhook_events` único por provedor+evento); se o processamento falha, o registro do evento é desfeito para o reenvio do provedor funcionar.
7. **Vários dias:** um pagamento pode financiar várias etapas (`stage_ids uuid[]`); a captura lança uma linha de escrow por etapa; aditivo negativo de etapa paga reembolsa pela razão.
   Consequências / limitações (parte 2 e 3): urgente segue como "captura autorizada" sem pré-autorização real; `provider.refund` é chamado dentro da transação (com provedor real vira outbox); repasse D+2, mínimo R$ 20, chave Pix e cartão salvo, e jobs BullMQ ficam para a parte 2; adaptador do provedor real em sandbox (parte 3) depende de conta e credenciais autorizadas pelo dono.

## DEC-039 — Cartão salvo, chave Pix, repasse D+2 e reautenticação por SMS

Data: 2027-01-02 · Status: aceita
Contexto: a parte 1 da Sprint 8 (DEC-038) deixou o dinheiro correto na razão, mas o profissional não tinha como receber e o cliente digitava o cartão a cada pagamento. A liberação automática em 48 h só acontecia quando alguém abria o pedido.
Decisão:

1. **Cartão salvo:** o provedor transforma o token de uso único numa referência reutilizável (`saveCard`); guardamos só essa referência, bandeira, 4 últimos e validade (`saved_cards`, máx. 5 por conta, CHECKs de 4 dígitos e validade). Pagar com `savedCardId` só aceita cartões da própria conta (outro → 404 `CARD_NOT_FOUND`); cartão vencido → 422 `CARD_EXPIRED`. "Salvar este cartão" no pagamento só salva **depois da cobrança aprovada**; falhar ao salvar nunca derruba o pagamento.
2. **Reautenticação por SMS** (SECURITY.md): `POST /v1/auth/reauth/request` manda um código para o celular **da conta** (nunca para um número do pedido), com o mesmo intervalo e limites do login; `POST /v1/auth/reauth/verify` devolve uma prova JWT de 5 min presa ao usuário **e à sessão** (`aud=ajeita-reauth`). Rotas com `@RequireReauth()` exigem o cabeçalho `x-reauth-token` (403 `AUTH_REAUTH_REQUIRED`). Código de reautenticação tem `purpose=REAUTH` e não serve para login. Código errado responde **422** (não 401), porque o usuário está logado e 401 faria o app renovar a sessão. Exigem reautenticação: adicionar cartão fora de um pagamento, cadastrar/trocar chave Pix e sacar. **Exceção consciente:** salvar o cartão durante um pagamento aprovado não pede código (o cartão acabou de ser cobrado nesta sessão; pedir o código ali derrubaria a conversão).
3. **Chave Pix de recebimento:** validada por tipo (CPF, celular, e-mail, aleatória; `normalizePixKey`), enviada **só ao provedor** (`createRecipient`); guardamos a referência do recebedor e a chave **mascarada** (`payout_accounts`).
4. **Saldo do profissional = razão.** Linhas `PRO_RECEIVABLE` do profissional; cada crédito de liberação fica sacável **D+2** (`proBalance`); estorno de saque volta disponível na hora. "Aguardando cliente" (pago e ainda retido) é calculado dos agendamentos/etapas não liquidados.
5. **Saque:** mínimo **R$ 20** (também CHECK no banco), sob lock consultivo `payout:<profissional>` (dois toques → um saque). Na mesma transação: cria o `Payout` e lança débito `PRO_RECEIVABLE` / crédito `PAYOUTS` (linhas de `PAYOUTS` sempre com `payout_id`, CHECK). Depois chama o provedor com chave de idempotência; recusa definitiva → `FAILED` e o valor volta ao saldo **uma única vez** (compare-and-set de status). Contrato do adaptador: só lançar erro em recusa definitiva; resultado incerto → `PROCESSING`, a ser reconciliado por webhook (parte 3).
6. **Varredura:** a cada 60 s o processo conclui agendamentos e etapas entregues há 48 h sem contestação (`sweepDue`, idempotente, sob os mesmos locks), para o dinheiro ser liberado mesmo sem ninguém abrir o pedido. Pix vencido continua sendo marcado na leitura (não move dinheiro).
   Consequências: com várias instâncias da API a varredura vira job BullMQ (hoje os locks já impedem efeito duplo). Saque automático agendado, reconciliação por webhook de repasse e o adaptador real ficam para a parte 3 (credenciais do dono). Cobrança automática do plano recorrente com cartão salvo ainda não foi ligada. Migração `20270102090000_payouts_saved_cards`.
