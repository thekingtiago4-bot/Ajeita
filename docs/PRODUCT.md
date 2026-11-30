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
