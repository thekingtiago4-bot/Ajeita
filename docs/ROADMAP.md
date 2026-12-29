# Roadmap — Ajeita

Cada sprint ≈ 1–2 semanas de trabalho equivalente. Critério de aceite comum a todas: Definition of Done do `CLAUDE.md` §10.

| #   | Sprint                                     | Objetivo                                                                                                                   | Depende de | Critérios de aceitação                                                                                                                                       |
| --- | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0   | Planejamento e arquitetura                 | Docs de produto, arquitetura, design, banco, segurança, monetização                                                        | —          | Todos os docs em `docs/` + `CLAUDE.md` revisados e commitados                                                                                                |
| 1   | Monorepo, infra e design system            | Turborepo+pnpm; packages config/tokens/shared/db; apps api/web/mobile esqueleto; docker-compose; CI                        | 0          | `pnpm lint typecheck test build` verdes local e CI; tokens testados (contraste AA); app Expo renderiza tela de componentes; API `/v1/health` responde        |
| 2   | Banco, autenticação e permissões           | Schema Prisma completo do MVP + PostGIS; seed do catálogo; OTP + JWT + refresh rotativo; RBAC + guards; erros padronizados | 1          | Migrations aplicam do zero; testes de integração de auth (sucesso, código errado, expirado, excesso de tentativas, reuso de refresh); rota admin nega CLIENT |
| 3   | App do cliente                             | Onboarding, login OTP, home, categorias, perfil do profissional, endereços                                                 | 2          | Fluxo login→home navegável; screenshots 360/412 revisados; estados vazio/erro/carregando                                                                     |
| 4   | App do profissional                        | Cadastro do profissional, KYC (fake), categorias, área de atendimento, agenda, pacotes; painel de aprovação mínimo         | 2, 3       | Profissional cadastrado → PENDING_REVIEW → aprovado via API admin                                                                                            |
| 5   | Catálogo, pesquisa e geolocalização        | Busca por categoria + raio (PostGIS), ranking, filtros, geocoding plugável                                                 | 4          | Consulta geográfica testada com fixtures; p95 < 150 ms com 10k profissionais                                                                                 |
| 6 ✓ | Solicitações, propostas e agendamentos     | ServiceRequest, Proposal (máx. 5), Booking + máquina de estados, cancelamento, despacho urgente                            | 5          | Testes de transição de estado; aceite único concorrente no despacho                                                                                          |
| 7 ✓ | Chat e notificações                        | WebSocket, mascaramento de contato, push (Expo), central de notificações                                                   | 6          | Mensagem em tempo real entre 2 clientes de teste; mascaramento testado                                                                                       |
| 8   | Pagamentos, comissões e repasses (sandbox) | PaymentProvider (fake + sandbox escolhido), escrow, ledger, repasses, webhooks idempotentes, disputas                      | 6          | Ledger fecha em zero em todos os cenários; webhook duplicado não duplica efeito                                                                              |
| 9   | Painel administrativo                      | Next.js `/admin`: aprovação, categorias/comissões, pedidos, disputas, moderação, métricas, auditoria                       | 8          | Ações admin auditadas; acesso negado a não-admin                                                                                                             |
| 10  | Segurança, desempenho, E2E                 | Revisão OWASP/MASVS, carga (k6), E2E (Maestro no Android / Playwright na web)                                              | 9          | Sem vulnerabilidade alta aberta; E2E do fluxo principal verde                                                                                                |
| 11  | Preparação para lançamento                 | Build AAB (EAS), ficha da Play Store, termos/privacidade, monitoramento, runbooks, cidade-piloto                           | 10         | Checklist de lançamento completo; publicação **somente com autorização**                                                                                     |

## Novos itens (pedido do dono do produto, 2026-12-06)

| #             | Etapa                                                                         | Objetivo                                                                                                                                                   | Depende de | Critérios de aceitação                                                                                         |
| ------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | -------------------------------------------------------------------------------------------------------------- |
| 6C            | Vários dias + recorrência ✅ (recorrência 2026-12-28, vários dias 2026-12-29) | Sessões por dia com check-in/out, etapas, aditivos, cancelamento proporcional (PRODUCT §13); plano recorrente que gera agendamentos (PRODUCT §14, DEC-029) | 6A         | Obra de 5 dias com 3 etapas simulada de ponta a ponta; plano semanal gera 2 ocorrências; pular/pausar testados |
| 8 (ampliada)  | Pagamentos seguros                                                            | Cartão salvo via tokenização do provedor, Pix dinâmico, chave Pix para repasses, escrow por etapa, split (PRODUCT §11, DEC-032)                            | 6C         | Nenhum dado de cartão em nossos servidores/logs; webhook duplicado sem efeito duplo; ledger fecha em zero      |
| 11 (ampliada) | Contratos e segurança jurídica                                                | Termos (cliente, profissional, loja), privacidade, resumo-contrato por serviço, check-in com foto, botão de segurança, processo de incidente (PRODUCT §12) | 10         | Documentos revisados por advogado; aceite versionado; simulação de incidente cumprida                          |
| 12–14         | Lojas parceiras (fase 2)                                                      | Conta de loja, catálogo, carrinho, entrega/retirada, lista de material na proposta (PRODUCT §10)                                                           | lançamento | Pedido de produto de ponta a ponta com entrega rastreada                                                       |

## Ajustes de ordem

- O esqueleto visual do app (design system + tela de vitrine de componentes) foi antecipado para a Sprint 1, pois as telas das Sprints 3–4 dependem dele.
- Seed do catálogo de categorias entra na Sprint 2 (necessário para telas da Sprint 3).

## Sugestões de produto (aguardando decisão do dono do produto)

1. ~~Serviço recorrente já no MVP~~ — **aprovado** em 2026-12-06 (DEC-029, Sprint 6C).
2. **Código de login também por WhatsApp**: entrega melhor e custo menor que SMS no Brasil; SMS fica como alternativa.
3. **Faixa de "preço justo" por categoria**, calculada com o histórico da cidade, exibida antes de pedir orçamento: reduz o medo de abuso e acelera a decisão.
4. **Garantia Ajeita visível** em todo o fluxo pago (selo + página explicando cobertura de 30 dias).
5. **Cidade-piloto única e foco de oferta**: recrutar ~150 profissionais em 6 categorias antes de abrir para clientes; liquidez importa mais que catálogo amplo no lançamento.

## Pós-lançamento (backlog)

iOS · gorjeta · programa de indicação · B2B/condomínios · seguro do serviço ·
emissão de NFS-e integrada · chat por voz · polígonos de área de atendimento · precificação dinâmica.
