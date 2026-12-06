# Cotação de provedores de pagamento — Ajeita

> Levantamento de 2026-12-06 com informações **públicas** (sites, documentação e blogs de terceiros).
> Taxas de marketplace são **negociadas**: todos os números abaixo são referência e precisam ser
> confirmados com o comercial de cada provedor. Abrir conta, assinar contrato e gerar credenciais
> é ação do dono do produto (CLAUDE.md §11). Decisão de arquitetura: DEC-032.

## 1. O que precisamos do provedor

| #   | Critério                                       | Por quê                                                                              |
| --- | ---------------------------------------------- | ------------------------------------------------------------------------------------ |
| C1  | Split/marketplace com contas de recebedor      | Profissional (e depois loja) recebe direto; nós ficamos só com a comissão            |
| C2  | **Retenção (escrow) com liberação via API**    | Dinheiro só é liberado quando o cliente confirma o serviço ou após 48 h (PRODUCT §4) |
| C3  | Cartão com tokenização no app (SDK/JS)         | Número do cartão nunca passa pelos nossos servidores (PCI SAQ-A)                     |
| C4  | Pix dinâmico + webhook assinado                | Meio de pagamento preferido no Brasil; confirmação só por webhook                    |
| C5  | KYC dos recebedores feito pelo provedor        | Exigência regulatória; reduz nosso trabalho de onboarding financeiro                 |
| C6  | Estorno parcial                                | Cancelamento proporcional e etapas de serviços longos (PRODUCT §13)                  |
| C7  | Cobrança recorrente com cartão salvo           | Serviço recorrente no MVP (DEC-029)                                                  |
| C8  | Sandbox completo, custo e prazo de recebimento | Desenvolvimento sem cobrança real; fluxo de caixa do profissional                    |

## 2. Comparativo

| Provedor         | Pix                                     | Cartão à vista                        | Mensalidade                            | Split / recebedores                                          | Escrow (C2)                                                                                          |
| ---------------- | --------------------------------------- | ------------------------------------- | -------------------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| **Asaas**        | tarifa fixa (promo R$ 0,99 por 3 meses) | R$ 0,49 + 1,99% (preço de página)     | não informada                          | Sim, só via API; recebedores precisam de subconta Asaas      | **Sim, documentado**: "Conta Escrow" retém o valor do split; liberação por API ou data de expiração  |
| **Pagar.me**     | 0,99%                                   | ~4,19% (terceiros)                    | negociada                              | Sim (recebedores + regras de split)                          | Provável via saque manual do recebedor (`transfer_enabled` desligado); **confirmar** com o comercial |
| **Mercado Pago** | 0,99%                                   | ~4,98% na hora / 3,98% em D+30        | não                                    | Sim, sem custo extra (`marketplace_fee` + OAuth do vendedor) | Liberação segue o prazo do MP (`money_release_date`); liberação por confirmação **não documentada**  |
| **Iugu**         | 0,99%                                   | 3,34% (4,28% em 2–6x; 4,79% em 7–12x) | **R$ 649/mês** (plano Essencial+Split) | Sim; subconta R$ 1/mês, R$ 2,50 por saque                    | Não encontrado em documentação pública                                                               |
| **Stripe**       | 1,19% (acesso pode ser por convite)     | 3,99% + R$ 0,39                       | não                                    | Connect (custo à parte)                                      | Manual payouts do Connect; Pix dentro do Connect no Brasil **não confirmado**                        |
| **Zoop**         | sem preço público (D+1)                 | sem preço público                     | sem preço público                      | Sim (API de split; tokenização "One Click Buy")              | Não encontrado em documentação pública                                                               |

## 3. Simulação — serviço de R$ 180,00 (comissão 15% = R$ 27,00)

Custo da transação para a plataforma, sem antecipação e sem parcelamento:

| Provedor     | Pix                   | Cartão à vista | Sobra da comissão (cartão) |
| ------------ | --------------------- | -------------- | -------------------------- |
| Asaas        | R$ 0,99 (promo)       | R$ 4,07        | R$ 22,93                   |
| Pagar.me     | R$ 1,78               | R$ 7,54        | R$ 19,46                   |
| Mercado Pago | R$ 1,78               | R$ 8,96        | R$ 18,04                   |
| Iugu         | R$ 1,78 + mensalidade | R$ 6,01        | R$ 20,99 (− R$ 649/mês)    |
| Stripe       | R$ 2,14               | R$ 7,57        | R$ 19,43                   |

Conclusão: com cartão, o provedor consome de 15% a 33% da nossa comissão. O **Pix** custa até 5× menos,
por isso o app deve oferecê-lo como opção padrão (cartão continua disponível e necessário para recorrência).

## 4. Recomendação

1. **Asaas como primeira opção para o piloto.** É o único com retenção (Conta Escrow) documentada e
   liberação por API, que é exatamente o nosso fluxo. Também tem o menor custo público.
   Atenção: novos clientes que criam subcontas via API passam por um **período de avaliação regulatória**
   com limites de operação, então a conta deve ser aberta semanas antes do lançamento.
2. **Pagar.me como alternativa** (mais maduro em marketplaces grandes). Precisa confirmar se dá para segurar
   o saldo do recebedor até a nossa confirmação.
3. **Mercado Pago** só se os outros dois não fecharem: split sem custo, mas cartão mais caro e sem liberação
   por confirmação documentada.
4. Iugu (mensalidade alta para o volume do piloto), Stripe (Pix/Connect incertos no Brasil) e Zoop (sem preço
   público) ficam fora da primeira rodada.

Independentemente da escolha, o código fica atrás da interface `PaymentProvider` (fake + sandbox), então trocar
de provedor não muda o app. **Não** vamos reter dinheiro de terceiros na conta da própria plataforma para
simular escrow: isso pode nos enquadrar como instituição de pagamento (validar com jurídico).

## 5. Perguntas para o comercial (roteiro de contato)

1. Retenção: posso segurar o valor do recebedor até eu liberar via API? Qual o prazo máximo de retenção?
2. Estorno parcial após a liberação de parte do split: quem absorve a diferença?
3. Chargeback: o débito cai no recebedor ou na plataforma? Existe proteção/seguro?
4. Taxas negociadas para marketplace com volume inicial de ~R$ 50 mil/mês de GMV, crescendo para R$ 500 mil.
5. Tokenização: existe SDK para React Native/Expo ou só JS/web? Cobrança recorrente com cartão salvo?
6. KYC dos recebedores: quais documentos, quanto tempo leva, dá para fazer pela API sem o profissional sair do app?
7. Prazo de recebimento (D+?) e custo de saque para o profissional.
8. Sandbox: tem simulação de Pix pago, chargeback e falha de cartão? Webhooks assinados com HMAC?
9. Limites e documentação exigida no período de avaliação inicial.

## 6. Fontes

- Comparativos gerais: [Nação Digital](https://nacao.digital/blog/como-escolher-gateway-de-pagamento/),
  [Konta Mais — split para marketplace](https://kontamais.com/blog/split-de-pagamento-marketplace-comparativo),
  [Mind Consulting — comparativo 2026](https://mindconsulting.com.br/2026/07/gateways-pagamento-online-brasil-comparativo-2026/),
  [Efí — custo do Pix](https://sejaefi.com.br/blog/qual-custo-do-pix)
- Asaas: [preços e taxas](https://www.asaas.com/precos-e-taxas), [split](https://materiais.asaas.com/split-de-pagamentos),
  [visão geral da API](https://docs.asaas.com/docs/visao-geral), [split com Conta Escrow](https://docs.asaas.com/docs/split-para-contas-com-conta-escrow),
  [dúvidas sobre split](https://docs.asaas.com/docs/duvidas-frequentes-split), [criação de subcontas](https://docs.asaas.com/docs/criacao-de-subcontas),
  [blog — split](https://blog.asaas.com/split-de-pagamento/)
- Pagar.me: [recebedores](https://docs.pagar.me/docs/recebedores-2), [saque (v4)](https://docs.pagar.me/v4/docs/saque-1),
  [referência de recebedores](https://docs.pagar.me/reference/recebedores-1)
- Mercado Pago: [split na conta de negócio](https://www.mercadopago.com.br/blog/split-de-pagamento-conta-negocio-divisao-comissoes),
  [split no checkout](https://www.mercadopago.com.br/blog/split-de-pagamento-checkout-divisao-comissoes),
  [relatório de liberações](https://www.mercadopago.com.br/developers/pt/docs/checkout-api/additional-content/reports/released-money/api)
- Iugu: [plano marketplace](https://iugu.com/plano-marketplace), [split por fatura](https://dev.iugu.com/docs/split-por-fatura-no-cart%C3%A3o-de-cr%C3%A9dito-por-api)
- Stripe: [taxas no Brasil (AbacatePay)](https://www.abacatepay.com/blog/taxas-da-stripe)
- Zoop: [split de pagamentos](https://docs.zoop.co/docs/implementando-split-de-pagamentos), [Pix](https://www.zoop.com.br/pix),
  [custos (InPeace)](https://help.inpeaceapp.com/pt-BR/articles/8175724-quais-sao-os-custos-operacionais-da-zoop)
