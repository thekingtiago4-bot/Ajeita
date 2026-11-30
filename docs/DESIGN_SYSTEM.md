# Design System — Ajeita

Fonte única dos valores: `packages/tokens/src`. Este documento explica **por que** e **como usar**.

## 1. Identidade

**Personalidade:** competente, calorosa, direta. O Ajeita é o "vizinho que resolve" — não uma startup
de vitrine. A interface deve parecer uma ferramenta confiável: espaço generoso, hierarquia forte,
pouca decoração, informação de confiança (nota, nº de serviços, verificação) sempre visível.

**O que evitamos:** preto absoluto como cor de marca, vermelho/coral dominante, gradientes roxos,
glassmorphism, ilustrações 3D genéricas, emojis como ícone, sombras difusas por toda parte,
"cards dentro de cards", textos de marketing vazios.

**Logotipo (provisório):** wordmark "ajeita" em Bricolage Grotesque Bold, minúsculas, com o pingo do
"i" substituído por um losango ocre (remete a uma cabeça de parafuso/ajuste). Arquivo SVG em
`apps/mobile/assets/brand/` — **a validar com designer e INPI antes do lançamento**.

## 2. Cores

### Marca

| Token                | Hex       | Uso                                                                            |
| -------------------- | --------- | ------------------------------------------------------------------------------ |
| `mata.700` (primary) | `#0E5A47` | Ações primárias, barra de navegação ativa, links                               |
| `mata.800`           | `#0A4637` | Pressed do primário                                                            |
| `mata.50`            | `#E8F3EF` | Fundos de destaque suave, chips selecionados                                   |
| `ocre.500` (accent)  | `#E8A33D` | Estrelas de avaliação, selo "Verificado", destaques pontuais (máx. 1 por tela) |
| `ocre.100`           | `#FBEBD2` | Fundo de banners de atenção leve                                               |

### Neutros quentes ("Pedra")

`pedra.0 #FFFFFF · 25 #FBFAF8 · 50 #F5F3EF · 100 #EAE6DF · 200 #D7D1C6 · 400 #A39B8D · 600 #6B6458 · 800 #3A352E · 900 #221F1B`

- Fundo de tela: `pedra.25`; superfície (cards/sheets): `pedra.0`; borda: `pedra.100`.
- Texto primário `pedra.900`, secundário `pedra.600`, desabilitado `pedra.400`.

### Semânticas

`success #1F7A4D` · `warning #9E5E00` · `danger #B33A27` · `info #2C5F8A` (cada uma com variante `-subtle` para fundo).

### Modo escuro

Definido nos tokens (`color.dark.*`) desde o início; fundo `#141311`, superfície `#1E1C19`,
primário clareado `#3FA585` (subtle `#112B23`). Lançamento com tema claro; escuro habilitado após revisão de contraste.

Contraste verificado automaticamente em `packages/tokens/test/contrast.test.ts`: `mata.700` sobre branco = 8,2:1 (AAA); `pedra.600` sobre `pedra.25` = 5,6:1 (AA).
`ocre.500` **não** é usado para texto sobre branco (contraste insuficiente) — só ícones/preenchimentos.

## 3. Tipografia

| Papel             | Fonte                         | Peso            |
| ----------------- | ----------------------------- | --------------- |
| Display / títulos | **Bricolage Grotesque** (OFL) | 600–700         |
| Texto / UI        | **Figtree** (OFL)             | 400 / 500 / 600 |

Escala (tamanho/altura de linha, em dp):
`display 32/38 · title1 26/32 · title2 21/28 · title3 18/24 · body 16/24 · bodySm 14/20 · caption 12/16 · overline 11/14 (caixa alta, +0,6 tracking)`

Números de preço/nota usam `fontVariant: ['tabular-nums']`.
Respeitar `allowFontScaling` (até 1,3× sem quebrar layout).

## 4. Espaçamento, raio, elevação

- Grade de 4 pt: `space.0..12` = `0, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96`.
- Margem lateral de tela: `space.4` (16). Espaço entre seções: `space.7` (32).
- Raio: `xs 6 · sm 10 · md 14 · lg 20 · pill 999`. Botões `md`; cards `lg`; chips `pill`.
- Elevação: só 2 níveis. `raised` (cards sobre fundo) = borda `pedra.100` + sombra mínima; `overlay` (sheets, modais) = sombra média. Nada além disso.

## 5. Movimento

Durações `fast 120ms · base 200ms · slow 320ms`; easing `standard (0.2, 0, 0, 1)`.
Feedback de toque em ≤ 100 ms (opacidade/escala 0,98). Respeitar "reduzir movimento" do sistema.

## 6. Iconografia

Phosphor Icons (MIT) via `phosphor-react-native`, peso `regular`, 24 dp; `bold` para ativo na tab bar.
Categorias têm ícone próprio do set + cor de fundo neutra (nunca uma cor por categoria — evita "arco-íris").

## 7. Componentes (mobile: `apps/mobile/src/ui`)

| Componente                                                     | Variantes / notas                                                                                                  |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `Text`                                                         | `variant` = escala tipográfica; `tone` = primary/secondary/inverse/brand/danger                                    |
| `Button`                                                       | `primary` · `secondary` (contorno) · `ghost` · `danger`; tamanhos `md` (48) e `lg` (56); `loading`; ícone opcional |
| `IconButton`                                                   | 48×48, rótulo de acessibilidade obrigatório                                                                        |
| `TextField`                                                    | label fixa acima, hint, erro, prefixo (+55), máscara                                                               |
| `OtpInput`                                                     | 6 caixas, autofill SMS                                                                                             |
| `Card`                                                         | `raised` / `flat`; padding `space.4`                                                                               |
| `ListItem`                                                     | leading (ícone/avatar), título, subtítulo, trailing (chevron/valor)                                                |
| `Chip`                                                         | filtro selecionável; `pill`                                                                                        |
| `Badge`                                                        | "Verificado", "Novo", "Patrocinado", status do pedido                                                              |
| `Avatar`                                                       | iniciais fallback, anel de verificação                                                                             |
| `RatingSummary`                                                | ★ 4,8 · 132 avaliações · 310 serviços                                                                              |
| `PriceTag`                                                     | centavos → "R$ 180" / faixa "R$ 120–160"                                                                           |
| `CategoryTile`                                                 | ícone + nome, grade 4 colunas                                                                                      |
| `ProCard`                                                      | avatar, nome, rating, distância, preço "a partir de", selos                                                        |
| `StatusTimeline`                                               | etapas do agendamento                                                                                              |
| `BottomSheet`, `EmptyState`, `ErrorState`, `Skeleton`, `Toast` | —                                                                                                                  |

Regra: toda tela tem estado de carregando (skeleton, não spinner central), vazio e erro com ação.

## 8. Navegação (mobile)

**Modo Cliente** — tab bar: `Início` · `Pedidos` · `Mensagens` · `Perfil`.

- Início: saudação + endereço atual (troca rápida), busca, "Precisa agora?" (atalhos urgentes: guincho, borracheiro, chaveiro), grade de categorias, "Contrate de novo", profissionais bem avaliados perto.
- Categoria → lista de profissionais (filtros: nota, preço, disponível hoje) **ou** "Pedir orçamentos".
- Perfil do profissional → pacotes, avaliações, portfólio, área atendida → contratar.

**Modo Profissional** — tab bar: `Agenda` · `Oportunidades` · `Mensagens` · `Ganhos` · `Perfil`.

- Toggle Online/Offline no topo (categorias urgentes).
- Oportunidades: pedidos abertos na área → enviar proposta.
- Ganhos: saldo a liberar, liberado, histórico de repasses.

## 9. Escrita (UX writing)

Tom: segunda pessoa ("você"), frases curtas, verbos de ação nos botões ("Pedir orçamentos", "Confirmar e pagar").
Valores sempre com "R$" e sem centavos quando redondos. Datas relativas ("hoje, 14h").
Mensagens de erro dizem o que fazer: "Não conseguimos enviar o código. Confira o número e tente de novo."

## 10. Revisão visual

Toda tela nova: screenshot em 360×800 (Android pequeno) e 412×915, tema claro, fonte 1,0× e 1,3×.
Capturas de referência em `docs/screens/` (geradas via Expo Web + Playwright).

### Registro de revisões

- **2026-11-30 (Sprint 3):** fluxo completo navegado pelo Playwright em 360 e 412 dp (login real contra a API). Corrigidos: subtítulo duplicado nas boas-vindas, telefone quebrando linha, CTA sem largura total na barra inferior, distância quebrando no card, filtros quebrando em duas linhas (agora em rolagem horizontal), campos estourando largura na web. Capturas em `docs/screens/mobile/`.
- Fonte ampliada (1,3×) não é simulável no export web; validar em emulador Android (pendente — sem emulador neste ambiente).
