# Monetização — Ajeita

Todos os valores são parâmetros configuráveis por categoria e cidade no painel admin.
Cálculo implementado em `@ajeita/shared` (`pricing.ts`) com testes; valores em centavos, arredondamento
_half-up_ no centavo, e a soma das partes sempre igual ao total pago.

## 1. Fontes de receita

| Fonte                                       | Modelo                            | Padrão inicial                                                                                   |
| ------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------ |
| **Comissão do profissional**                | % sobre o valor do serviço        | 15% (urgente/automotivo 18%; limpeza recorrente 12%)                                             |
| **Taxa de serviço do cliente**              | % sobre o valor, com piso e teto  | 5%, mín. R$ 2,99, máx. R$ 19,90                                                                  |
| **Ajeita Pro** (assinatura do profissional) | mensal                            | R$ 39,90/mês: comissão −3 p.p., destaque "Pro", agenda ilimitada de pacotes, relatório de ganhos |
| **Destaque patrocinado**                    | CPC/diário por categoria e bairro | leilão simples, rotulado "Patrocinado"                                                           |
| **Repasse antecipado**                      | taxa sobre antecipação            | 2,5% para receber em D+0 em vez de D+2                                                           |

Não monetizamos: envio de propostas (o profissional **não paga para propor** — diferencial frente a
modelos de "moedas" que frustram profissionais), nem dados pessoais.

## 2. Fluxo do dinheiro (exemplo)

Faxina de R$ 180,00:

- Cliente paga: 180,00 + taxa 9,00 (5%) = **R$ 189,00**
- Comissão 15%: R$ 27,00 → profissional recebe **R$ 153,00**
- Receita bruta da plataforma: 27,00 + 9,00 = R$ 36,00 (take rate bruto 19,0% sobre o valor do serviço)
- Custos estimados: Pix ~0,99% / cartão ~3,5–4,5% + antifraude + fundo de garantia (1% do valor)

Lançamentos no razão (`LedgerEntry`): `CLIENT_PAYABLE` → `ESCROW` (captura) → na conclusão:
`ESCROW` → `PRO_RECEIVABLE` (153,00) + `PLATFORM_REVENUE` (36,00).

## 3. Escrow e repasse

- Captura no momento da confirmação do agendamento (Pix) ou pré-autorização + captura na conclusão (cartão, urgente).
- Liberação: confirmação do cliente ou 48h após "concluído" sem disputa.
- Repasse ao profissional: D+2 após liberação via split do provedor (sub-conta do profissional). Mínimo de saque: R$ 20.

**Implementado (Sprint 8 parte 1, DEC-038, sandbox):** captura → escrow; conclusão (ou 48 h sem contestação) libera
para `PRO_RECEIVABLE` + `PLATFORM_REVENUE`; cancelamento: a taxa vai ao profissional, o resto volta ao cliente;
por etapa nos serviços de vários dias. Repasse D+2 e saque mínimo ficam para a parte 2.

## 4. Provedor de pagamentos (decisão pendente — DEC-007)

Requisitos: Pix + cartão, **split/marketplace com sub-contas**, escrow/liberação manual, webhooks assinados,
sandbox, KYC de sub-contas. Candidatos a avaliar: Pagar.me, Mercado Pago (Marketplace), Asaas, Iugu, Stripe Connect (BR).
Implementação via `PaymentProvider` com adapter `FakePaymentProvider` até a escolha e autorização.

## 5. Precificação de urgentes

`estimativa = base + perKm × distância_km (+ adicional noturno 20% entre 22h–6h)`; faixa exibida ±15%.
Ex.: guincho base R$ 150 + R$ 4/km.

## 6. Metas unitárias (cidade-piloto, mês 6)

GMV R$ 400 mil/mês · ticket médio R$ 160 · take rate líquido ≥ 14% · CAC cliente ≤ R$ 25 · CAC profissional ≤ R$ 40 ·
contribuição positiva por pedido a partir do 2º pedido do cliente.

## 7. Questões fiscais (validar com contador)

Emissão de NFS-e da plataforma sobre a receita própria (comissão + taxa); profissional emite sua nota (MEI) ou
recibo; retenções conforme município. Modelo de intermediação (não somos prestadores do serviço) nos Termos de Uso.
