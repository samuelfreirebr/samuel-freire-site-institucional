# Design system do painel

> Extraído em 07/12/2026 da referência "Teknova" que o Samuel mandou em 02/12:
> `Meu Drive/PROJETOS : PORTFÓLIO/03-RECURSOS/BIBLIOTECA-REFERENCIAS-SITES/referencia-painel-dashboard.webp`
>
> Vale para o **painel do Samuel** (`/admin`) e para o **painel do cliente** (`/cliente`).
> Página viva com todos os componentes funcionando: `material/design-system-painel/index.html`.
> As cores foram medidas pixel a pixel na imagem. As medidas foram convertidas dividindo por 1,2 (a imagem tem 1750 px de moldura para uma tela de 1440).

## 0. O que veio da imagem e o que foi decidido

| Item | Origem |
|---|---|
| Cores, gradientes, raios, tamanhos, layout | Medidos na imagem |
| Laranja | A referência usa `#FC5C1C`, praticamente o laranja da marca. Fica `#FF4F18` |
| Fonte | A referência usa uma grotesca tipo Inter Display. Fica **Manrope** (fonte da marca), peso 600 nos títulos e números |
| Comportamento e animações | **A imagem é parada, não mostra movimento.** Tudo da seção 6 foi desenhado para combinar com ela |
| Tema escuro | A referência só mostra o botão. O tema escuro não foi desenhado |
| Emoji (👋, sino 3D) | Trocados por ícone de linha, para não ficar com cara de IA |

## 1. Cores

### Superfícies
| Token | Cor | Onde |
|---|---|---|
| `--fundo` | `#FFFFFF` | menu lateral e barra de cima |
| `--palco` | `#F7F7F7` | área cinza atrás dos cartões |
| `--cartao` | `#FFFFFF` | cartões |
| `--claro` | `#F6F6F6` | botões redondos, busca, círculo de ícone, "Mês" |
| `--mini` | `#F4F4F4` | mini cartões dentro de um cartão |
| `--linha` | `#EEEEEE` | divisórias e linhas da tabela |

### Texto
| Token | Cor | Contraste no branco |
|---|---|---|
| `--tinta` | `#0B0B0F` | 19:1 (texto e tudo que é preto) |
| `--tinta-2` | `#2B2C31` | 14:1 (itens do menu) |
| `--cinza` | `#6B6D74` | 5,3:1 (secundário, eixo do gráfico) |

Os cinzas são **neutros**. O painel hoje usa cinzas azulados (`#45556C`, do estilo AbacatePay); na implementação eles passam para estes.

### Estados
| Estado | Forte | Fundo | Texto sobre o fundo |
|---|---|---|---|
| Subiu / pago / concluído | `--verde #0E9A4E` | `--verde-fundo #E0F4E8` | `--verde-texto #0A7A3D` |
| Desceu / cancelado / contador | `--laranja #FF4F18` | `--laranja-fundo #FCE8E2` | `#B93A0C` |
| Pendente / média | `--azul #1CA9E0` | `--azul-fundo #E4F4FC` | `#0A6E96` |
| Selo "Pro/Admin" | `--menta #86F5BC` | | `#0F5132` |

Verde puro (`#0E9A4E`) não vai em texto: no branco dá 3,4:1. Texto verde usa `--verde-texto`.

## 2. Gradientes

| # | Nome | Receita | Onde |
|---|---|---|---|
| 1 | Destaque | horizontal `#FBE5DA` (pêssego) → `#FFF9F6` 42% → `#EEF8F2` 68% → `#D3EEDF` (menta); por cima, vertical transparente → branco em 62% | 1 ou 2 cartões principais por tela (gráfico principal, "mais vendidos") |
| 2 | Canelado | listras verticais brancas de 2 px a cada 11 px, 55% de opacidade, só no canto de cima à direita (máscara radial) | por cima do gradiente 1 |
| 3 | Preto brilhante | vertical `#2A2B33` → `#0B0B0F` em 62% | item ativo do menu, botão preto, dica, aviso, tema |
| 4 | Selo verde | vertical `#17A85C` → `#087F3E` | +8%, 40% |
| 4b | Selo laranja | vertical `#FF6E2E` → `#E8440C` | -5%, contador do menu, sino do aviso |
| 5 | Listra clara | diagonal 135°, `#EFEFEF` 2 px + `#FAFAFA` 8 px | barra vazia, segmento apagado, cartão claro |
| 6 | Listra escura | diagonal 135°, `#24242A` 6 px + `#08080C` 7 px | barra ativa, cartão escuro |
| 7 | Medidor | vertical `#19C569` (topo) → `#0B8F47` (base), aplicado no arco inteiro | segmentos acesos |
| 8 | Apresentação | radial pêssego `#F6E4E1` no canto esquerdo, radial menta `#CBE4DA` no direito, vertical `#F3F6F6` → `#E1E4EA` | só na tela de entrar |

Regra: gradiente só nesses lugares. Cartão comum é branco liso.

## 3. Medidas

| Peça | Medida |
|---|---|
| Menu lateral | 296 px |
| Barra de cima | 82 px |
| Item do menu | 44 px de altura, 6 px entre itens, pílula inteira |
| Busca, botões redondos, botão preto, círculo de ícone | 46 px |
| Largura da busca | até 400 px |
| Raio do palco | 32 px (só em cima) |
| Raio do cartão | 26 px |
| Raio do mini cartão e do cartão de item | 20 px |
| Raio da linha do ranking | 16 px |
| Raio das barras do gráfico | 22 px |
| Respiro dentro do cartão | 18 px |
| Respiro do palco | 16 px |
| Espaço entre cartões | 10 px |
| Selo de variação | 20 px de altura, anel branco de 3 px em volta |
| Etiqueta de situação | 30 px de altura |

Sombra só em peça preta (`0 10px 22px -10px rgba(11,11,15,.55)`) e em janela. Cartão não tem sombra nem borda.

## 4. Tipografia (Manrope)

| Uso | Tamanho | Peso | Espaçamento |
|---|---|---|---|
| Número grande do cartão | 44 px | 600 | -0,045em |
| Número do medidor | 40 px | 600 | -0,045em |
| "Bem-vindo de volta" | 30 px | 600 | -0,035em |
| Número do mini cartão | 26 px | 600 | -0,04em |
| Título do cartão | 20 px | 600 | -0,025em |
| Item do menu | 16 px | 500 (600 no ativo) | |
| Corpo e tabela | 15 px | 400 | |
| Rótulo, trilha, legenda | 13 px | 500 | |
| Título de grupo do menu ("MENU") | 12 px | 600 | caixa alta, 0,18em |
| Selo | 11 px | 600 | |

Números com algarismos de mesma largura (`font-feature-settings: "tnum"`), para não pularem quando mudam.

## 5. Componentes

1. **Barra de cima:** marca com selo, busca em pílula com atalho ⌘K, botão de filtro redondo, chave de tema (bolinha preta), sino, avatares sobrepostos com "+6", botão preto com ícone dentro de um círculo.
2. **Menu lateral:** trilha ("Painel › Início"), boas-vindas grande, grupos com título em caixa alta que abrem e fecham, item ativo em pílula preta, contador laranja à direita, usuário no rodapé com "••".
3. **Cabeçalho de cartão:** círculo de ícone + título + ações à direita ("Mês ⌄", filtro, "••"). Em cartão com gradiente, os círculos ficam brancos a 60%.
4. **Número com comparação:** número grande e, embaixo, a variação em verde com seta.
5. **Gráfico de barras:** barras em pílula com listra clara; a barra ativa é preta listrada com um ponto em cima; selo de variação dentro de cada barra; grade tracejada a cada quarto; eixo à esquerda; legenda com pontos coloridos.
6. **Dica (tooltip):** preta, cantos de 12 px, bico para baixo, mês no topo e uma linha por série com ponto colorido.
7. **Medidor em segmentos:** 13 gomos em meia-lua com cantos redondos; acesos com o gradiente 7, apagados com a listra clara; valor e legenda no meio.
8. **Mini cartão:** fundo `--mini`, rótulo cinza, selo à direita, número embaixo.
9. **Aviso preto:** pílula preta com ícone num círculo laranja, texto branco e botão de fechar redondo.
10. **Tabela:** caixa de marcar arredondada (vira verde marcada), item com miniatura e subtítulo, pessoa com foto redonda, etiqueta de situação em pílula, linha fina entre linhas, sem linha na última.
11. **Ranking com borda de progresso:** cada linha tem borda clara e, por cima, uma borda preta que só aparece até a porcentagem (o desenho fecha da esquerda para a direita). O maior fica com a borda inteira.
12. **Cartões de item:** um escuro e um claro, listrados, imagem num círculo branco e etiqueta de vidro embaixo (fundo translúcido com desfoque).

## 6. Comportamento e animações

> A imagem é parada: esta seção foi desenhada para combinar com ela, não copiada.

| O quê | Como | Tempo |
|---|---|---|
| Curva padrão | `cubic-bezier(.22, 1, .36, 1)`: sai rápido e pousa devagar | |
| Curva de "mola" | `cubic-bezier(.34, 1.56, .64, 1)`: passa um pouco e volta (selos, aviso, medidor) | |
| Entrada da tela | cartões sobem 14 px e aparecem, um depois do outro | 0,6 s, 60 ms entre cartões |
| Barras | crescem de baixo para cima, uma depois da outra; os selos surgem em seguida | 0,9 s, 70 ms entre barras |
| Barra ativa | passar o mouse numa barra a deixa preta e a dica desliza até ela | 0,45 s |
| Números | contam do zero até o valor, desacelerando no fim | 1,1 s |
| Medidor | gomos acendem em sequência até a porcentagem | 0,5 s cada, 55 ms entre gomos |
| Ranking | a borda preta desenha até a porcentagem | 1,1 s |
| Menu | a pílula preta desliza até o item clicado; o texto muda de cor junto | 0,45 s |
| Grupo do menu | abre e fecha com a altura animada; a seta gira | 0,45 s |
| Tema | a bolinha preta desliza entre sol e lua | 0,45 s |
| Aviso | entra subindo com mola; fecha descendo e sumindo | 0,45 s |
| Botões | ao clicar encolhem para 96%; no passar do mouse o fundo escurece de leve | 0,2 s |
| Caixa de marcar | ao marcar fica verde e cresce 8% | 0,2 s |
| Cartão de item | sobe 3 px no passar do mouse | 0,45 s |
| Linha da tabela | fundo `#FAFAFA` no passar do mouse | 0,2 s |
| Movimento reduzido | quem desliga animações no sistema vê tudo pronto, sem movimento | |

Cartão comum **não** sobe no passar do mouse (a referência é plana).

## 7. Diferenças em relação ao painel de hoje (`site/admin/visual.css`)

| Hoje | Passa a ser |
|---|---|
| Palco `#F3F4F6` | `#F7F7F7` |
| Cinzas azulados (`#45556C`, `#E2E8F0`) | cinzas neutros (`#6B6D74`, `#EEEEEE`) |
| Item do menu com 48 px | 44 px, pílula com brilho (gradiente 3) |
| Pílula do menu troca de lugar sem animar | desliza até o item |
| Botão preto liso | preto com brilho e ícone em círculo |
| Cartões todos brancos | 1 ou 2 por tela com o gradiente de destaque |
| Sem gráfico de barras listrado, medidor, ranking com borda, aviso preto | componentes novos, prontos para usar |
| Números aparecem prontos | contam do zero |

## 8. Onde está implementado (07/12/2026)

- `site/admin/sistema.css`: entra por último em todas as telas do `/admin` e na prospecção. Troca as variáveis antigas pelas do sistema e acerta títulos, botões, cartões, filtros, etiquetas, tabelas, campos, janelas e a barra de cima.
- Fim de `site/admin/casca.js`, o comportamento comum a todas as telas:
  - **dica preta**: qualquer elemento com `title` ou `data-dica` mostra a caixinha preta com bico ao passar o mouse. Em `data-dica`, a primeira linha vira título (`"Abr 2026\nR$ 7.500"`). No toque não aparece;
  - **pílula do menu** que desliza até o item atual;
  - **números contando** do zero nos primeiros segundos da tela;
  - **busca (Ctrl K) em toda tela**, carregando os clientes só quando é usada;
  - **faixa de ações**: os botões próprios de cada tela ficam juntos. Se não cabem, a busca vira só a lupa; se ainda não cabem, a barra vira duas linhas. No celular, as ações ficam numa linha que rola de lado.
- Tela de entrar (`site/admin/entrar.html`): fundo de apresentação, botão preto com brilho e selo menta.
- Painel do cliente (`/cliente`): ainda não recebeu o sistema.

Testado em 390, 768, 1024, 1100, 1280 e 1440 px: nada passa da tela nem se sobrepõe na barra de cima, e nenhum botão perde contraste no passar do mouse.
