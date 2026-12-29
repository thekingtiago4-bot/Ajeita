# Produto — Ajeita

Requisitos oficiais do produto. Mudanças aqui exigem entrada em `DECISIONS.md`.

## 1. Visão

"Resolver a casa e o carro com a mesma facilidade de pedir uma corrida."
Encontrar alguém confiável para limpar, consertar, socorrer ou cuidar — com preço claro, avaliação real
e pagamento protegido.

## 2. Personas

| Persona                                                  | Necessidade                                 | Dor atual                                                   |
| -------------------------------------------------------- | ------------------------------------------- | ----------------------------------------------------------- |
| **Cliente residencial** (Carla, 34, apartamento)         | Diarista quinzenal, pequenos reparos        | Indicação de grupo de WhatsApp, sem garantia, sem histórico |
| **Motorista em apuros** (Rafael, 27)                     | Pneu furado à noite, guincho                | Não sabe quem chamar nem quanto custa; medo de golpe        |
| **Dono de casa com área externa** (Sônia, 58)            | Piscineiro e jardineiro recorrentes         | Profissionais somem, sem agenda, sem recibo                 |
| **Profissional autônomo** (Josué, 41, marido de aluguel) | Mais clientes perto de casa, receber em dia | Depende de indicação, calote, deslocamento perdido          |
| **Diarista** (Marlene, 46)                               | Agenda cheia na mesma região, segurança     | Clientes que cancelam em cima, sem proteção                 |
| **Operador/Admin** (time Ajeita)                         | Aprovar profissionais, mediar disputas      | —                                                           |

## 3. Catálogo de serviços (lançamento)

Grupo → categoria (`slug`) → modo padrão.

| Grupo                    | Categorias                                                                                                                                                                                                                                               | Modo                  |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| **Limpeza**              | Diarista/faxina (`faxina`), passadoria (`passadoria`), limpeza pós-obra (`limpeza-pos-obra`), limpeza de estofados (`estofados`)                                                                                                                         | Agendado / pacote     |
| **Reparos**              | Marido de aluguel (`marido-de-aluguel`), eletricista (`eletricista`), encanador (`encanador`), montagem de móveis (`montagem-moveis`), pedreiro (`pedreiro`), gesseiro/drywall (`gesso-drywall`), vidraceiro (`vidraceiro`), serralheiro (`serralheiro`) | Agendado              |
| **Urgente**              | Chaveiro (`chaveiro`), desentupidora (`desentupimento`)                                                                                                                                                                                                  | Urgente ou agendado   |
| **Automotivo**           | Borracheiro móvel (`borracheiro`), guincho/reboque (`guincho`), bateria/carga (`bateria-auto`), chaveiro automotivo (`chaveiro-auto`)                                                                                                                    | Urgente               |
| **Área externa**         | Piscineiro (`piscina`), jardineiro (`jardinagem`), poda de árvores (`poda`), limpeza de caixa d'água (`caixa-dagua`)                                                                                                                                     | Agendado / recorrente |
| **Reforma e acabamento** | Pintor (`pintura`), instalação de ar-condicionado (`ar-condicionado`), dedetização (`dedetizacao`)                                                                                                                                                       | Agendado              |
| **Mudanças**             | Frete e pequenas mudanças (`frete`)                                                                                                                                                                                                                      | Agendado              |

O catálogo é dado (tabela `ServiceCategory`), não código: admin ativa/desativa por cidade.

## 4. Fluxos principais

### 4.1 Cadastro e acesso

1. Abrir app → onboarding de 3 telas (pulável) → "Entrar com celular".
2. Telefone → OTP por SMS (6 dígitos) → nome + aceite de Termos e Política de Privacidade.
3. Permissão de localização (explicada antes do prompt do sistema). Sem permissão → digitar CEP/endereço.
4. "Quero trabalhar no Ajeita" disponível no perfil → fluxo do profissional (4.5).

### 4.2 Contratação agendada (com propostas)

1. Cliente escolhe categoria → formulário guiado da categoria (perguntas específicas, ex.: "quantos cômodos?", "tamanho da piscina?") + fotos (até 6) + endereço + janela de datas.
2. Pedido publicado (`ServiceRequest` = `OPEN`) e notificado a profissionais **aprovados, da categoria, cuja área de atendimento cobre o endereço**, ordenados por relevância.
3. Até **5 propostas** (`Proposal`): valor, data/hora proposta, mensagem, validade 24h. Ao atingir 5, o pedido para de receber propostas.
4. Cliente compara (preço, nota, nº de serviços, distância, tempo de resposta) e aceita uma → **pagamento** (Pix ou cartão) → `Booking` = `CONFIRMED`; demais propostas → `DECLINED`.
5. Dia do serviço: profissional marca "a caminho" → "iniciado" → "concluído" (com fotos opcionais).
6. Cliente confirma conclusão (ou 48h sem contestação = confirmado automaticamente) → repasse liberado.
7. Ambos avaliam.

Pedido sem proposta em 24h → sugerir ampliar janela/raio; expira em 7 dias.

### 4.3 Contratação direta de pacote

Profissional publica pacotes com preço fixo (ex.: "Faxina completa — até 2 quartos — 6h — R$ 180").
Cliente escolhe pacote + horário livre da agenda do profissional → paga → `Booking` confirmado
(profissional tem 2h para aceitar; senão estorno automático).

### 4.4 Contratação urgente (despacho)

1. Cliente escolhe "Guincho" (ex.) → localização atual (ajustável no mapa) + destino (guincho) + tipo de veículo.
2. App mostra **faixa de preço estimada** (tabela da categoria: taxa base + R$/km) e tempo estimado.
3. Cliente confirma e autoriza pagamento (pré-autorização no cartão ou Pix).
4. Despacho: oferta enviada em ondas a profissionais **online** da categoria em raio crescente (3 → 6 → 10 → 20 km), 30 s por onda; primeiro a aceitar vence.
5. Cliente acompanha profissional no mapa (posição a cada 5–10 s); chat e ligação mascarada.
6. Preço final ≤ teto informado (+10% só com aceite explícito do cliente no app).
7. Sem aceite após última onda → aviso, sem cobrança.

Estado na Sprint 6B (2026-12-27): itens 1–4 e 7 prontos na parte 1. Local = localização atual ou endereço salvo; destino do
guincho escolhido entre os endereços salvos (busca livre de endereço e ajuste no mapa ficam para depois) e precisa
estar a pelo menos 300 m do veículo. Cancelar enquanto procura é grátis; depois do aceite vale a regra do urgente
(grátis até 2 min, depois a taxa fixa da categoria). Profissional fica online por um botão na Agenda; a posição é
enviada a cada minuto só enquanto online. Itens 5 e 6 (parte 2, DEC-035): o cliente acompanha distância, tempo de
chegada e progresso (atualização a cada 10 s) e abre a posição no app de mapas do celular — o mapa com ruas dentro do
app espera autorização de um provedor de mapas. O profissional define o valor final durante o serviço; acima do teto
(até +10 %) com motivo e aprovação do cliente. Ligação mascarada: pendente de provedor pago e autorização (contato pelo chat).

### 4.5 Cadastro do profissional

1. Dados: nome, CPF (ou CNPJ/MEI), data de nascimento, foto de perfil.
2. Categorias (até 5) + experiência + descrição + portfólio (fotos).
3. Área de atendimento: endereço-base + raio (km) — ou polígono no futuro.
4. Verificação (KYC): foto do documento + selfie (provedor de KYC, sandbox). Categorias dentro de casa exigem certidão de antecedentes.
5. Dados bancários / chave Pix para repasse (conta de recebimento no provedor de pagamento).
6. Status: `PENDING_REVIEW` → `APPROVED` | `REJECTED` (motivo) | `SUSPENDED`.
7. Aprovado → define disponibilidade (agenda semanal) e, para urgentes, alterna "Online/Offline".

### 4.6 Chat

- Por pedido/agendamento (uma conversa por par cliente–profissional–pedido).
- Texto, foto, localização. Leitura/entrega.
- **Mascaramento** de telefones, e-mails, URLs e "@" antes do pagamento (regra em `@ajeita/shared`).
- Mensagens retidas para mediação de disputas (90 dias após o encerramento).

### 4.7 Avaliações

- Só após `Booking` = `COMPLETED`. Janela de 14 dias.
- Cliente avalia: nota 1–5, tags (pontual, caprichoso, educado, preço justo, limpo...), comentário, fotos.
- Profissional avalia cliente: nota 1–5 + tags (local acessível, pagamento ok, respeitoso). Nota de cliente é visível só a profissionais.
- **Cega**: nenhuma das partes vê a avaliação da outra antes de enviar a sua ou de a janela expirar.
- Profissional pode responder publicamente uma vez.
- Exibição: média bayesiana `(C·m + Σnotas) / (C + n)` com `m = 4,5`, `C = 5`; mostrar "4,8 · 132 avaliações · 310 serviços".
- Denúncia de avaliação → moderação.

### 4.8 Cancelamento e reembolso

| Situação                                     | Regra                                                                                                |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Cliente cancela agendado ≥ 2h antes          | Reembolso total                                                                                      |
| Cliente cancela agendado < 2h antes          | Taxa de 20% do valor (mín. R$ 15) repassada ao profissional                                          |
| Profissional "a caminho" e cliente cancela   | Taxa de deslocamento: 30% (mín. R$ 20)                                                               |
| Urgente: cliente cancela ≤ 2 min após aceite | Grátis                                                                                               |
| Urgente: cliente cancela > 2 min após aceite | Taxa fixa da categoria (ex.: guincho R$ 40)                                                          |
| Profissional cancela                         | Reembolso total ao cliente; penalidade no score do profissional; 3 em 30 dias → suspensão temporária |
| Profissional não comparece (no-show)         | Reembolso total + crédito de R$ 10 ao cliente                                                        |

Regras implementadas como função pura `calculateCancellationFee` em `@ajeita/shared`.

### 4.9 Disputas

Cliente pode contestar em até 48h após "concluído": motivo + evidências. Repasse fica bloqueado.
Suporte media via painel admin: reembolso total, parcial ou liberação ao profissional.

### 4.10 Garantia Ajeita

Serviços pagos pelo app têm garantia de 30 dias para retrabalho (reparos) — mediada pelo suporte.
Fundo de garantia custeado por parte da taxa de serviço (ver MONETIZATION).

## 5. Ranking e busca

Score de relevância para listar profissionais (aplicado após filtro geográfico):

```
score = 0.35·qualidade(bayes) + 0.20·proximidade + 0.15·taxa_de_aceite
      + 0.10·tempo_de_resposta + 0.10·volume(log nº serviços) + 0.10·recência_de_atividade
      − penalidades (cancelamentos, disputas perdidas)
```

Profissionais novos recebem impulso de descoberta nos primeiros 10 pedidos ("Novo no Ajeita").
Destaque pago é sinalizado como "Patrocinado" e nunca supera profissionais com nota < 4,0.

## 6. Notificações

Push (Expo Notifications/FCM) + in-app; SMS só para OTP e eventos críticos (profissional a caminho no urgente).
Eventos: nova proposta, proposta aceita, pagamento confirmado, profissional a caminho, mensagem nova,
serviço concluído, lembrete de avaliação, repasse realizado, status de cadastro.

## 7. Painel administrativo (web)

Fila de aprovação de profissionais (documentos, selfie, antecedentes); gestão de categorias, preços-base e
comissões por cidade; pedidos e agendamentos; disputas e reembolsos; moderação de avaliações e denúncias;
usuários (suspender/banir); repasses; métricas (GMV, take rate, liquidez, NPS); auditoria de ações.

## 8. Fora do escopo do MVP

iOS (fase 2), assinaturas recorrentes automáticas de serviço (fase 2 — no MVP há "repetir pedido"),
B2B/condomínios, gorjeta (fase 2), múltiplos idiomas.

## 9. Métricas-chave

Liquidez (% pedidos com proposta/aceite), tempo até 1ª proposta, conversão proposta→pagamento, GMV,
take rate líquido, recontratação 30/90 dias, NPS cliente/profissional, ganhos médios por profissional/hora,
taxa de cancelamento e disputa.

---

## 10. Lojas parceiras — "o app da loja de material" (fase 2, planejado)

Pedido do dono do produto (2026-12-06): quem quer fazer o serviço por conta própria compra o material pelo app (tinta, rolo, pincel, peças hidráulicas, plantas, flores).

- **Terceiro tipo de conta: Loja** (papel `STORE`), com CNPJ verificado, endereço, horário, raio de entrega e taxa de entrega.
- **Catálogo**: categorias de produto (construção, elétrica, hidráulica, pintura, jardinagem, floricultura), produtos com foto, preço, estoque e variações (cor, tamanho, litragem).
- **Compra**: busca por produto ou loja perto → carrinho de **uma loja por pedido** → entrega (própria da loja ou parceira) ou retirada → pagamento no app → status (recebido, separando, saiu para entrega, entregue).
- **Integração com serviços** (diferencial): ao contratar um pintor, sugerir "comprar a tinta junto" na loja mais próxima, com entrega no dia do serviço; o profissional pode montar a **lista de material** na proposta e o cliente compra com um toque.
- **Monetização**: comissão sobre o pedido (8–15%), taxa de entrega, destaque de loja.
- **Impacto técnico**: novo módulo `stores` (catálogo, estoque, pedidos de produto), app da loja (painel web primeiro), entrega com rastreamento reaproveitando o modo urgente.

## 11. Pagamentos: cartão salvo e Pix (Sprint 8, detalhado em MONETIZATION e DEC-032)

- Cliente cadastra **cartões** e escolhe **Pix** como forma de pagamento; profissionais e lojas cadastram **chave Pix / conta** para receber.
- **Cartão nunca passa pelos nossos servidores**: o app envia o número direto ao provedor de pagamento certificado PCI-DSS, que devolve um _token_; guardamos só token, bandeira e 4 últimos dígitos. Cobranças usam o token (3-D Secure quando exigido).
- **Pix**: QR Code dinâmico por cobrança (copia-e-cola), confirmação por webhook assinado; repasse por Pix para a chave do profissional.
- **Dinheiro retido (escrow)** até a confirmação do serviço, com divisão automática (split) entre profissional, loja e plataforma.

## 12. Contratos e proteção contra incidentes (antes do lançamento; revisão jurídica obrigatória)

Objetivo: deixar claro que o Ajeita **intermedia** a contratação (não é empregador nem executa o serviço), proteger o cliente e reduzir o risco de incidentes graves (furto, dano, agressão).

Documentos (versionados, com aceite registrado em `consents`):

1. **Termos de Uso do cliente** — intermediação, pagamento, cancelamento, garantia, condutas proibidas, foro.
2. **Termo do Profissional** — autônomo/MEI, sem vínculo empregatício, responsabilidade civil pelo serviço e por danos, código de conduta, uso de dados, penalidades e banimento, obrigação de emitir nota quando aplicável.
3. **Termo da Loja** (fase 2).
4. **Política de Privacidade (LGPD)**.
5. **Contrato de cada serviço**: ao pagar, o app gera um "resumo do serviço" (partes identificadas, escopo, data, valor, endereço) aceito pelas duas partes — prova do combinado em disputas.

Prevenção e resposta:

- Verificação de identidade (documento + selfie com prova de vida) e **antecedentes criminais** para serviços dentro de casa; reverificação periódica.
- **Check-in/check-out** com localização e foto no início e no fim de cada serviço/dia.
- **Botão de segurança** durante o serviço (contato de emergência, compartilhar status, acionar suporte).
- Avaliações cegas, denúncias e banimento; histórico do profissional preservado.
- **Seguro**: avaliar seguro de responsabilidade civil / garantia para serviços pagos pelo app (custo na taxa de serviço).
- **Processo de incidente**: bloqueio imediato do profissional, preservação de evidências (chat, check-ins, pagamentos), retenção do repasse, colaboração com a polícia mediante ordem/solicitação legal, reembolso/garantia ao cliente conforme política.
- Limites de responsabilidade do Ajeita definidos com advogado (Código de Defesa do Consumidor limita cláusulas; a plataforma pode responder solidariamente em alguns casos — por isso verificação + seguro + processo).

## 13. Serviços de vários dias (obras, pintura, reformas) — Sprint 6C

- **Proposta com prazo**: o profissional informa nº de dias, datas e, opcionalmente, **etapas** ("demolição", "reboco", "pintura") com valor e prazo de cada uma.
- **Agendamento com várias sessões** (`booking_sessions`): cada dia tem check-in/check-out; a linha do tempo mostra o progresso por dia.
- **Pagamento por etapas (marcos)**: cliente paga a etapa antes de ela começar (ou tudo no início); cada etapa fica retida e é liberada quando o cliente confirma a etapa (ou 48 h sem contestação). Sinal opcional para compra de material.
- **Aditivos**: mudança de escopo, valor ou prazo vira um aditivo que o cliente aprova no app (gera nova cobrança ou reembolso parcial).
- **Cancelamento proporcional**: etapas concluídas são pagas; etapas não iniciadas são reembolsadas; taxa de cancelamento só sobre a etapa em andamento.
- **Disputas por etapa**, sem travar o restante do serviço.

> **Implementado (2026-12-29, DEC-037):** proposta com prazo e até 8 etapas; pagamento por etapa (uma ou todas) retido e liberado na confirmação ou em 48 h; "Diário de obra" com chegada/saída por dia; aditivos que aumentam (nova etapa) ou diminuem (etapa não iniciada, com reembolso); contestação por etapa; encerramento proporcional. Sinal para material fica para a Sprint 8 (pagamentos).

## 14. Serviço recorrente (MVP — Sprint 6C, DEC-029)

- Depois de um serviço concluído, o cliente pode transformar o atendimento em **plano**: "toda semana", "a cada 15 dias" ou "todo mês", no mesmo dia e horário.
- O plano gera os agendamentos das **próximas 2 semanas** automaticamente; cada ocorrência é um agendamento normal (pagamento, cancelamento e avaliação próprios).
- O cliente pode **pular uma data**, **pausar** ou **cancelar** o plano sem multa; ocorrências já geradas seguem a regra de cancelamento normal.
- Cobrança de cada ocorrência no cartão salvo ou Pix enviado 48 h antes (Sprint 8).
- Se o profissional não puder atender uma data, o app sugere substitutos avaliados só para aquela data, sem desfazer o plano.
- Profissional vê os planos ativos na agenda e pode recusar novas ocorrências com aviso mínimo de 7 dias.
- **Implementado (2026-12-28, DEC-036):** cartão "Repetir este serviço" no agendamento concluído (frequência + próximas datas), tela do plano com próximas datas e estados (agendado, pulado, profissional não pode, horário ocupado), pular, pausar/retomar, encerrar; "Seus planos" na aba Pedidos e "Clientes fixos" na Agenda. Mensal = mesma semana do mês (ex.: 1ª terça). Pendente: cobrança automática 48 h antes (Sprint 8) e convite automático de substituto (hoje: atalho para a categoria).
