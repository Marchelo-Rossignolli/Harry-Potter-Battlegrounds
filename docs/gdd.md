# Game Design Document (GDD) — Harry Potter Battlegrounds

## Introdução

Harry Potter Battlegrounds é um projeto da Eletiva de Experiências Imersivas do Inteli (2026). Este documento especifica o campo de treino, os requisitos do produto mínimo viável (MVP) e as mecânicas de duelo previstas para depois da validação do treino. Os registros das Entregas 02, 03 e 04 apresentam em separado os resultados obtidos no computador e no Meta Quest 3. [Ficha do Projeto](ficha-do-projeto.md)

## Sumário

- [1. Visão Geral e Recorte de Escopo](#1-visão-geral-e-recorte-de-escopo)
  - [1.1. Conceito Central (*High Concept*)](#11-conceito-central-high-concept)
  - [1.2. Escopo do MVP — Campo de Treinamento](#12-escopo-do-mvp--campo-de-treinamento)
  - [1.3. Diretriz de Priorização e Evolução Incremental](#13-diretriz-de-priorização-e-evolução-incremental)
  - [1.4. Inspirações e Referências](#14-inspirações-e-referências)
  - [1.5. Planta, corte e calibração](#15-planta-corte-e-calibração)
- [2. Mecânicas Centrais do MVP (*Core Loop*)](#2-mecânicas-centrais-do-mvp-core-loop)
  - [2.1. Conjuração por Movimento da Varinha (Desenho do Feitiço)](#21-conjuração-por-movimento-da-varinha-desenho-do-feitiço)
  - [2.2. Alvo de Treinamento (Boneco de Palha) e Reações Específicas](#22-alvo-de-treinamento-boneco-de-palha-e-reações-específicas)
  - [2.3. Grimório Diegético na Mão Secundária](#23-grimório-diegético-na-mão-secundária)
  - [2.4. Posicionamento e Controle Base](#24-posicionamento-e-controle-base)
  - [2.5. Pesquisa e reconhecimento do traçado](#25-pesquisa-e-reconhecimento-do-traçado)
  - [2.6. Painel flutuante e seleção de casa](#26-painel-flutuante-e-seleção-de-casa)
  - [2.7. Som e posicionamento espacial](#27-som-e-posicionamento-espacial)
  - [2.8. Tutorial prático no grimório](#28-tutorial-prático-no-grimório)
  - [2.9. Protego, bloqueio perfeito e Estupefaça](#29-protego-bloqueio-perfeito-e-estupefaça)
  - [2.10. Prova de combos](#210-prova-de-combos)
  - [2.11. Minigame da cesta de basquete](#211-minigame-da-cesta-de-basquete)
- [3. Backlog de Evolução (Funcionalidades Pós-MVP)](#3-backlog-de-evolução-funcionalidades-pós-mvp)
  - [3.1. Combinação e Criação de Feitiços e Interação entre Opositores](#31-combinação-e-criação-de-feitiços-e-interação-entre-opositores)
  - [3.2. Mobilidade e Defesa de Combate (*Dash*, *Protego* e Esquiva Física)](#32-mobilidade-e-defesa-de-combate-dash-protego-e-esquiva-física)
  - [3.3. Recursos de Combate (Medidores de Vida, *Protego* e *Dash*)](#33-recursos-de-combate-medidores-de-vida-protego-e-dash)
  - [3.4. Interação Ambiental de Arena](#34-interação-ambiental-de-arena)
  - [3.5. Modo de Batalha em Tempo Real (PvP e PvE)](#35-modo-de-batalha-em-tempo-real-pvp-e-pve)
  - [3.6. Itens retirados do planejamento](#36-itens-retirados-do-planejamento)
- [4. Matriz de Requisitos e Priorização](#4-matriz-de-requisitos-e-priorização)
  - [4.1. Requisitos Funcionais do MVP (Prioridade Alta — Escopo Atual)](#41-requisitos-funcionais-do-mvp-prioridade-alta--escopo-atual)
  - [4.2. Requisitos do Backlog (Prioridade Secundária — Expansão Futura)](#42-requisitos-do-backlog-prioridade-secundária--expansão-futura)
- [5. Entrega 02 e registro da Semana 2](#5-entrega-02-e-registro-da-semana-2)
  - [5.1. Critérios de aceitação](#51-critérios-de-aceitação)
  - [5.2. Resultados no computador](#52-resultados-no-computador)
  - [5.3. Ensaios no Quest físico](#53-ensaios-no-quest-físico)
  - [5.4. Demonstração de cinco minutos](#54-demonstração-de-cinco-minutos)
- [6. Referências da pesquisa de traçado](#6-referências-da-pesquisa-de-traçado)
- [7. Entrega 03 e registro da Semana 3](#7-entrega-03-e-registro-da-semana-3)
  - [7.1. Resultados no computador](#71-resultados-no-computador)
  - [7.2. Resultados no Quest físico](#72-resultados-no-quest-físico)
- [8. Entrega 04 e registro da Semana 4](#8-entrega-04-e-registro-da-semana-4)
  - [8.1. Resultados no computador](#81-resultados-no-computador)
  - [8.2. Resultados no Quest físico](#82-resultados-no-quest-físico)
- [Conclusão](#conclusão)

---

## 1. Visão Geral e Recorte de Escopo

### 1.1. Conceito Central (*High Concept*)

**Harry Potter Battlegrounds** é uma experiência imersiva em primeira pessoa em que o jogador traça feitiços no ar com uma varinha, pronuncia palavras de conjuração e aponta a varinha para lançar feitiços e observar suas reações no ambiente virtual.

### 1.2. Escopo do MVP — Campo de Treinamento

Para garantir profundidade técnica e solidez na mecânica principal antes da introdução de sistemas competitivos complexos, o escopo inicial do projeto concentra-se integralmente no **Campo de Treino (*Training Ground*)**:

- **Cenário Controlado:** Um ambiente de treinamento fechado ou delimitado, estruturado para calibração de gestos, leitura espacial e feedback sensorial imediato.
- O pátio mede **16 × 18,6 m**: a planta de 13 × 15,6 m (30% maior que a de 10 × 12 m) foi ampliada em 1,5 m para cada lado, com a ponte, o pórtico e a área da prova deslocados 1,5 m em +Z. O topo do castelo e o estande da Sonserina integram a composição do perímetro. O corredor de mira até o boneco permanece livre.
- **Alvo Dedicado (Boneco de Palha):** Um boneco de palha (*training dummy*) posicionado à frente do jogador funciona como receptor principal das magias lançadas.
- **Disposição do campo na prova de conceito:** O jogador inicia no centro da área de partida, com o boneco a 4 m à frente e uma baliza a 1,50 m de cada lado do alvo. Essa disposição permite observar se a mira permanece no peito do boneco quando o jogador olha para uma baliza. A escala percebida e o alinhamento da empunhadura serão verificados no visor. [Planta, corte e calibração](#15-planta-corte-e-calibração)
- **Ciclo Principal (*Core Loop*):**
  1. O jogador consulta ou recorda o traçado do feitiço desejado.
  2. Desenha o movimento específico com a varinha. Pode pronunciar o nome para obter a conjuração completa.
  3. Lança o feitiço a partir da ponta da varinha, na direção em que ela estiver apontada.
  4. O boneco de palha apresenta uma resposta física e visual compatível com o feitiço acertado, permitindo ao jogador validar precisão e efeito.

### 1.3. Diretriz de Priorização e Evolução Incremental

A estratégia de entrega adota construção incremental sobre uma base validada: primeiro consolida-se a captura confiável do movimento da varinha, o disparo direcionado e as reações distintas no boneco de palha; somente após a estabilização desse núcleo passam a ser incorporados os módulos de duelo em tempo real, defesa ativa, mobilidade tática, criação/combinação avançada de feitiços e suporte *multiplayer* listados na Seção 3.

### 1.4. Inspirações e Referências

O boneco suspenso de *Hogwarts Legacy* orienta a leitura do impacto. *War of Wizards* inspira o rastro no ar, *Mage Arena* situa o grimório no campo de visão e *Waltz of the Wizard* associa a voz à reação do ambiente. O pátio de pedra e as balizas de latão enquadram os feitiços de cores distintas. As imagens, os créditos, os estudos de gesto e a paleta estão no [moodboard do campo de treino](moodboard.md).

### 1.5. Planta, corte e calibração

![Planta do pátio, da mini ponte plana em +Z e da área da prova de combos, com corte longitudinal, marca de início, objeto lateral para Wingardium Leviosa e posições do espantalho a 4 m e 7,5 m.](assets/esboco-campo-treino-vistas.svg)

A cena usa metros. A origem fica no piso, sob o jogador. O eixo +Y aponta para cima, +X para a direita e −Z para a frente do pátio. Na planta, cada quadrícula representa 1 m (escala de 20 unidades gráficas por metro). O quadrado tracejado de 2 × 2 m indica a área física rastreada de referência. O corte longitudinal mantém escala isotrópica nos eixos vertical e longitudinal (30 unidades gráficas por metro). A extensão da Entrega 04 acrescenta, pelo lado +Z atrás do jogador, uma mini ponte plana no mesmo nível do piso (`Y = 0,00 m`, sem vão, sem altura e sem rio) conectada à área da prova de combos, modeladas como ativo separado (`src/assets/models/area-prova.glb`) sem refazer a arquitetura principal de `patio-de-treino.glb`. [Vista do pátio no computador](assets/patio-campo-pc.png)

| Elemento | Posição ou medida na cena |
| --- | --- |
| Piso do pátio existente | 16,00 × 18,60 m (`X ∈ [−8,00 ; +8,00] m`, `Z ∈ [−11,90 ; +6,70] m`), face superior em `Y = 0,00 m` (laje até `Y = −0,16 m`). O muro frontal (`Z = −11,90 m`) tem altura nominal de 1,20 m. |
| Perímetro caminhável no pátio | 15,00 × 17,30 m (`X ∈ [−7,50 ; +7,50] m`, `Z ∈ [−11,10 ; +6,20] m`), com margens de 0,50 m nas laterais e no fundo e 0,80 m diante do muro frontal. |
| Jogador, cabeça e defesa | `#player-rig` começa em (0,00; 0,00; 0,00). A câmera fica a 1,60 m no computador; em WebXR, o visor fornece a pose dos olhos. A barreira de *Protego* envolve o jogador com raio de 0,90 m (cobrindo de `Y = 0,15` a `Y = 1,95 m`). |
| Varinha e grimório | No computador, a mão da varinha parte de `X = ±0,25 m`, `Y = 1,15 m` e `Z = −0,40 m`, e o grimório ocupa a mão oposta em `X = ∓0,28 m`, `Y = 1,10 m` e `Z = −0,38 m`. No visor, acompanham os controles. A ponta da varinha fica 0,35 m à frente da empunhadura. |
| Boneco de treino (pátio) | Base em (0,00; 0,00; −4,00), a 4,00 m livres à frente da origem. Altura nominal de 1,75 m, centro do peito a 1,20 m, barra de 250 pontos de vida em `Y = 2,02 m` (0,80 × 0,115 m) e raio de bloqueio de 0,65 m. |
| Balizas | Centros dos octaedros em (±1,50; 1,20; −4,00), formando ângulos de ±20,6° com o eixo frontal a partir da origem, com raio de bloqueio de 0,40 m. |
| Objetos lançáveis (6, nas alas do pátio) | Dispostos nas alas laterais (`|X| ≥ 2,35 m`, `Z ∈ [−4,80 ; −2,10] m`), fora do corredor central: ala esquerda com balde (−2,35; −2,10), caixote (−2,60; −3,00) e barril (−3,10; −4,60); ala direita com balde (+2,35; −2,20), barril (+2,70; −3,20) e caixote (+3,15; −4,80). Alturas de 0,32 m (balde, `r = 0,16 m`), 0,48 m (caixote, `r = 0,34 m`) e 0,68 m (barril, `r = 0,23 m`). |
| Pedestal da varinha | Centro em (+1,20; 0,00; −1,80). A varinha flutua a 1,25 m de altura e é coletada quando a cabeça entra no raio horizontal de 0,80 m. |
| Estação do *Protego* e espantalho atirador | Estação marcada no piso com centro em (+4,00; 0,00; +0,50) e raio de 0,90 m. O espantalho atirador fica em (+5,20; 0,00; −4,50), girado −13,5° em torno de Y, e dispara somente enquanto o jogador está na estação. |
| Portão da passagem | Duas folhas de madeira e ferro na abertura da mureta sul, com centro em (0,00; 0,00; +6,70), vão de 2,20 m e altura de 1,90 m. Fecha durante o tutorial e, ao abrir, recolhe-se no piso em 0,8 s. |
| Mini ponte plana (`area-prova.glb`) | Extensão de 2,20 × 3,50 m (`X ∈ [−1,10 ; +1,10] m`, `Z ∈ [+6,70 ; +10,20] m`) no mesmo nível `Y = 0,00 m` (laje `Y ∈ [−0,16 ; 0,00] m`), sem vão, sem desnível e sem rio. Faixa caminhável central de 1,50 m (`X ∈ [−0,75 ; +0,75] m`, `Z ∈ [+6,20 ; +10,70] m`). O modelo é posicionado na cena com deslocamento de +1,50 m em Z. |
| Área da prova de combos (`area-prova.glb`) | Laje plana de 7,00 × 11,50 m (`X ∈ [−3,50 ; +3,50] m`, `Z ∈ [+10,20 ; +21,70] m`) em `Y = 0,00 m`, com mureta baixa perimetral de 0,20 m (`X ∈ [−3,70 ; +3,70] m`, `Z ∈ [+10,20 ; +21,90] m`, `h = 0,50 m`). Perímetro caminhável interno de 6,00 × 10,50 m (`X ∈ [−3,00 ; +3,00] m`, `Z ∈ [+10,70 ; +21,20] m`), mantendo margem de 0,50 m junto às bordas. |
| Marca / pedestal de início da prova | Disco/incrustação raso no piso em `(0,00 ; 0,00 ; +11,50)` (`Ø 1,20 m`, elevação `Y = +0,012 m`). A prova inicia quando a cabeça do jogador permanece 0,8 s dentro do raio horizontal de 0,60 m em torno do centro da marca, em qualquer orientação. A orientação recomendada para mirar é `+Z`, de frente para o espantalho. |
| Objetos lançáveis da prova (*Wingardium Leviosa*) | Quatro objetos junto à marca de início, fora do eixo livre de mira (`X ∈ [−1,10 ; +1,10] m`): caixote em (−1,40; 0,00; +12,10), balde em (+1,40; 0,00; +12,20), balde em (−2,20; 0,00; +13,10) e caixote em (+2,20; 0,00; +13,20). As faces mais próximas do eixo ficam em `X = −1,16 m` (caixote) e `X = +1,24 m` (balde). Permitem levitar um objeto junto à marca e arremessá-lo no espantalho. |
| Espantalho inimigo na prova (`boneco-inimigo.glb`) | Alvo estacionário e sem revide, com as reações da seção 2.2 e sem barra de vida, orientado para `−Z` (`rotation="0 180 0"`), alternando **apenas entre rodadas** (nunca entre passos da mesma rodada) sobre o eixo central com linha de tiro livre: **perto** em `(0,00 ; 0,00 ; +15,50)` (a 4,00 m da marca) e **longe** em `(0,00 ; 0,00 ; +19,00)` (a 7,50 m da marca, dentro do alcance de 8,00 m de *Accio* simples sem depender de voz). Mantém altura nominal de 1,75 m, torso em `Y = 1,20 m` e raio de bloqueio de 0,65 m na posição ativa. |
| Minigame da cesta (`cesta-basquete.glb`, `bola-basquete.glb`) | Área demarcada de `1,00 × 1,00 m` no canto superior esquerdo do pátio principal (visto da origem olhando para `−Z`), centrada em `(−6,00 ; 0,00 ; −9,50)`, fora do corredor central, do tutorial, da estação do *Protego*, do portão e da ponte. Poste da cesta em `(−6,00 ; 0,00 ; −9,68)` orientado para `+Z`, aro horizontal com raio interno de `0,24 m` em `Y = 2,20 m` (`centro-aro` em `−6,00 ; 2,20 ; −9,24`) e bola (`r = 0,12 m`) partindo de `(−6,00 ; 0,00 ; −9,14)`. |

#### Inspeção geométrica da borda traseira de `patio-de-treino.glb` (`Z ≈ +5,20 m`)

A verificação direta das malhas de `src/assets/models/patio-de-treino.glb` estabelece as condições exatas de emenda no lado `+Z`. Os valores abaixo referem-se à planta de 13 × 15,6 m; na planta ampliada, a mureta, a abertura, o pórtico e a vegetação descritos estão deslocados 1,50 m em +Z, mantendo as mesmas relações:

- **Mureta sul contínua (exige abertura):** o nó `Muralhas e lanternas` contém uma mureta sólida e ininterrupta de `X = −6,78` a `+6,78 m`, com espessura em `Z ∈ [+4,93 ; +5,48] m` (centrada em `Z = +5,20 m`) e altura de `1,20 m` (pilastras de canto até `2,06 m` em `|X| ≥ 6,00 m`). Não existe abertura pronta nessa borda; portanto, a conexão da mini ponte no mesmo nível requer um **corte cirúrgico central de 2,20 m** (`X ∈ [−1,10 ; +1,10] m`, `Y ∈ [0,00 ; 1,20] m`) nessa mureta em `patio-de-treino.glb`, com fechamento plano nas extremidades `X = ±1,10 m`, preservando todo o restante da malha.
- **Arco central já livre no pórtico:** o nó `Pórtico dos jardins` ocupa `Z ∈ [+6,75 ; +7,55] m` (`X ∈ [−6,13 ; +6,13] m`) e **já dispõe de um arco central desobstruído** em `X ∈ [−1,11 ; +1,11] m` (largura livre de `2,22 m` e altura livre sob o arco de `2,82 m`, com topo em `3,79 m`). A mini ponte de `2,20 m` atravessa exatamente sob esse arco sem exigir modificação no pórtico.
- **Terreno e vegetação livres no vale:** o gramado do nó `Jardins do vale` é plano em `Y = −0,14 m`, ficando 0,14 m abaixo do piso em `Y = 0,00 m`, o que evita sobreposição coplanar com a laje de `0,16 m` (`Y ∈ [−0,16 ; 0,00] m`). As árvores laterais junto ao pórtico restringem-se a `X ≤ −3,63 m` e `X ≥ +3,40 m` em `Z ∈ [+7,33 ; +8,69] m`, e as árvores ao fundo iniciam em `Z ≥ +18,79 m` (`|X| ≥ 4,75 m`) e `Z ≥ +20,18 m` (`X ∈ [−3,18 ; −1,78] m` e `X ≥ +3,80 m`). O volume combinado da mini ponte (`X ∈ [−1,10 ; +1,10] m`, `Z ∈ [+5,20 ; +8,70] m`) e da área da prova com mureta perimetral (`X ∈ [−3,70 ; +3,70] m`, `Z ∈ [+8,70 ; +20,40] m`) apresenta **zero vértices de vegetação acima de `Y = 0,05 m`**.

#### Setorização do *vertical slice*, locomoção e especificação de `area-prova.glb`

- **Pátio (tutorial prático e treino livre):** preserva integralmente o corredor livre de mira de 4,00 m entre a origem `(0,00 ; 0,00)` e o boneco `(0,00 ; −4,00)` (vão útil de 2,20 m entre os anéis das balizas), os seis objetos lançáveis nas alas (`|X| ≥ 2,35 m`), a área rastreada de 2,00 × 2,00 m, o pedestal da varinha em `(+1,20 ; −1,80)`, a estação do *Protego* em `(+4,00 ; +0,50)`, o *Aparato* (*dash* de 2,00 m em 0,15 s, recarga de 1,0 s) e a barreira de *Protego* (`r = 0,90 m`). Durante o tutorial, o portão da mureta fecha a passagem para a ponte. Ao concluir ou pular o tutorial, o portão se abre e o jogador permanece em jogo livre no pátio, podendo caminhar para trás (`+Z`) pela mini ponte até a área da prova.
- **Área da prova de combos (perto e longe):** a partir da marca de início `(0,00 ; 0,00 ; +11,50)`, com orientação recomendada para `+Z`, o eixo central `X ∈ [−1,10 ; +1,10] m` permanece inteiramente livre até o fundo da praça (`Z = +21,70 m`), garantindo linha de tiro desobstruída para o espantalho inimigo estacionário (`boneco-inimigo.glb`) tanto na posição **perto** em `(0,00 ; 0,00 ; +15,50)` (distância exata de 4,00 m) quanto na posição **longe** em `(0,00 ; 0,00 ; +19,00)` (distância exata de 7,50 m, integralmente dentro do alcance de 8,00 m de *Accio* simples e do `#aim-ray` sem depender da confirmação vocal, com 2,20 m de folga até o limite caminhável sul `Z = +21,20 m`). O espantalho altera de posição **apenas entre rodadas**, permanecendo fixo ao longo de todos os passos de uma mesma rodada. O modelo `area-prova.glb` não tem geometria acima de `Y = 0,02 m` no corredor de `X ∈ [−1,25 ; +1,25] m`, mas o caixote e o balde mais próximos da marca avançam nele até `X = −1,16 m` e `X = +1,24 m`. Junto à marca, dois caixotes e dois baldes atendem à sequência de *Wingardium Leviosa* com arremesso ao alvo. Os duelos com revide, deslocamento autônomo do oponente e seleção de dificuldades permanecem no backlog.
- **Perímetro caminhável unificado (`locomocao-jogador.js`):** o espaço navegável forma a união contínua de três retângulos alinhados aos eixos — **pátio** (`X ∈ [−7,50 ; +7,50] m`, `Z ∈ [−11,10 ; +6,20] m`), **conector da mini ponte** (`X ∈ [−0,75 ; +0,75] m`, `Z ∈ [+6,20 ; +10,70] m`) e **área da prova** (`X ∈ [−3,00 ; +3,00] m`, `Z ∈ [+10,70 ; +21,20] m`) — permitindo caminhada (1,0 m/s), corrida (1,5 m/s) e *Aparato* (2,00 m em 0,15 s) sem atravessar muros, colunas do pórtico, boneco, balizas ou o espantalho ativo. Com o portão fechado, a ponte e a área da prova saem do perímetro, tanto no andar quanto no *Aparato*.
- **Especificação técnica de modelagem (`src/assets/models/area-prova.glb`):** as coordenadas desta especificação são as do modelo; na cena, o modelo é instanciado com deslocamento de +1,50 m em Z, de modo que todos os valores de Z abaixo somam 1,50 m no mundo.
  - **Pivô e alinhamento:** pivô na origem global da cena `(0,00 ; 0,00 ; 0,00)`, escala real (`1 u = 1 m`), instanciado em `position="0 0 1.5"` para acompanhar a borda +Z do pátio ampliado.
  - **Nós e geometria:** `Piso_Mini_Ponte` (laje `2,20 × 3,50 m`, `Y ∈ [−0,16 ; 0,00] m`, guardas da ponte em `|X| ∈ [0,79 ; 1,02] m`, afastadas dos pilares do pórtico), `Piso_Area_Prova` (laje `7,00 × 11,50 m`, `Y ∈ [−0,16 ; 0,00] m`, mureta baixa perimetral de `0,20 m × 0,50 m` aberta na boca da ponte `X ∈ [−1,10 ; +1,10] m`), `Marca_Inicio_Prova` (medalhão raso `Ø 1,20 m`, `Y = +0,012 m` em `Z = +10,00 m` do modelo, `+11,50 m` na cena) e `Marcas_Espantalho` (duas bases sutis de latão no piso, `Ø 0,90 m`, `Y = +0,008 m`, em `Z = +14,00 m` e `Z = +17,50 m` do modelo, `+15,50 m` e `+19,00 m` na cena).
  - **Orçamento para Meta Quest 3:** alvo de **800 a 2.500 triângulos** (teto de 3.500 triângulos), arquivo GLB **≤ 250 KB** (alvo de 80 a 180 KB), materiais PBR em pedra e latão coerentes com `patio-de-treino.glb`, sem geometria acima de `Y = 0,02 m` no corredor central `X ∈ [−1,25 ; +1,25] m`, `Z ∈ [+9,50 ; +18,50] m` do modelo (`[+11,00 ; +20,00] m` na cena).

Na hierarquia de entidades do A-Frame, a câmera (`#head`) e a mão (`#wand-hand`) são filhas de `#player-rig`. A linha de mira (`#aim-ray`) parte de `#wand-tip` e se estende por 8,00 m no eixo −Z local. Essa disposição permite observar uma baliza enquanto a varinha continua apontada para o peito do boneco. As dimensões do piso vêm da malha do pátio e as posições, os raios de bloqueio e os limites de locomoção vêm diretamente da cena e dos componentes de movimentação e objetos. [Modelo do pátio](../src/assets/models/patio-de-treino.glb) · [Cena A-Frame](../src/index.html) · [Locomoção](../src/js/components/locomocao-jogador.js) · [Objetos lançáveis](../src/js/components/objeto-lancavel.js)

A calibração no visor verifica o alinhamento do piso virtual com o chão real, a continuidade plana em `Y = 0,00 m` na travessia da mini ponte sob o arco de `2,82 m` do pórtico, a legibilidade dos impactos a 4,00 m (boneco do pátio e posição perto da prova) e a 7,50 m (posição longe da prova, dentro do alcance de 8,00 m de *Accio* simples), bem como a contenção da locomoção e do Aparato nos três retângulos caminháveis.

---

## 2. Mecânicas Centrais do MVP (*Core Loop*)

### 2.1. Conjuração por Movimento da Varinha (Desenho do Feitiço)

A versão imersiva exige o controle físico rastreado na mão da varinha. Durante a perda de pose, a interação fica suspensa e o visor indica qual controle ativar. A varinha volta a responder quando o rastreamento é restabelecido.

O jogador segura o gatilho do indicador, traça o símbolo e solta para preparar o feitiço. A cor da ponta indica o preparo. Para lançar o feitiço preparado, o jogador pressiona o Grip, botão lateral da empunhadura, ou dá um toque curto no gatilho. A direção segue o eixo da varinha no momento do disparo, independentemente da direção da cabeça. Os projéteis e feixes terminam no primeiro contato sólido. Nos feitiços de feixe contínuo (*Crucio* e *Expelliarmus*), o alvo, o dano e o ponto de impacto permanecem fixos no ponto atingido no disparo, enquanto apenas a origem acompanha a ponta da varinha (`#wand-tip`) a cada quadro — inclusive ao mover a mão, andar, girar ou executar o *Aparato* — reorientando e ajustando o comprimento do feixe até seu encerramento completo. A Bombarda completa pode também atingir alvos na área de impacto.

Os feitiços de laço usam o gatilho da varinha para prender o alvo. Em *Wingardium Leviosa*, manter o gatilho pressionado sustenta o laço e soltá-lo arremessa o objeto. Em *Accio*, o laço aguarda até 3 s por uma puxada para trás, para baixo ou em direção ao corpo. Na espera, o fio e a argola pulsam. A soltura do gatilho preserva o laço do Accio até a puxada ou o fim da janela. Após preparar *Diffindo*, o jogador pode traçar uma reta para orientar o corte.

A **conjuração simples** usa o gesto reconhecido. A **conjuração completa** acrescenta a confirmação vocal do mesmo feitiço, intensifica o efeito audiovisual e aplica os bônus da tabela de dano. O sistema compara a fala somente com o nome do feitiço preparado. Aceita uma aproximação do nome completo, um trecho distintivo ou uma aproximação fonética. Após o disparo, o reconhecimento de voz admite uma confirmação tardia durante a janela de escuta de 1,5 s. O reforço aplica a confirmação apenas ao disparo correspondente. Silêncio, fala incompatível e serviço indisponível preservam a conjuração simples. O ícone no canto inferior do campo de visão informa o estado da escuta. Os estados do microfone têm retorno exclusivamente visual. O jogo emite o acorde de confirmação somente quando o reconhecimento confirma um feitiço. A escuta já fica aberta ao entrar no Quest, para que o nome dito durante o traço seja ouvido sem esperar o serviço iniciar. Como o Quest toca um bipe a cada nova abertura do reconhecedor, a escuta só reabre sozinha durante um traço ou enquanto um feitiço aguarda confirmação. Sem ação do jogador, ela não reabre quando o serviço a encerra e volta a abrir no início do traço seguinte, sem bipes periódicos.

#### Pronúncia de referência

A sílaba tônica está em maiúsculas. As aproximações em português brasileiro são convenções do projeto. Para *Levioso*, foi adotada a pronúncia por analogia a *Leviosa*. *Accio* usa o som de K. [Referência bibliográfica](#referência-da-pronúncia)

| Feitiço | Guia em inglês | Aproximação em pt-BR |
| --- | --- | --- |
| Levioso | lev-ee-OH-soh | lê-vi-Ô-sô |
| Bombarda | bom-BAR-dah | bom-BAR-da |
| Crucio | KROO-see-oh | CRU-ci-ô |
| Expelliarmus | ex-PELL-ee-ARE-muss | ex-PÉ-li-AR-mus |
| Wingardium Leviosa | win-GAR-dee-um lev-ee-OH-sa | uin-GAR-di-um lê-vi-Ô-sa |
| Accio | AK-ee-oh | Á-ki-ô |
| Confringo | kon-FRING-goh | con-FRIN-gô |
| Diffindo | dih-FIN-doh | di-FIN-dô |

A apresentação visual da mira está descrita no [eixo Moldura da Ficha do Projeto](ficha-do-projeto.md#moldura).

### 2.2. Alvo de Treinamento (Boneco de Palha) e Reações Específicas

O boneco de palha atua como ponto focal de validação das mecânicas do MVP, devendo responder de forma diferenciada e legível a cada feitiço implementado:

- **Reações Físicas:** Oscilação por impacto, repulsão, queda ou estabilização após o golpe.
- **Reações Elementais e de Estado:** Efeitos visuais específicos na superfície ou estrutura do boneco (por exemplo, combustão/chamuscamento, congelamento, atordoamento ou marcas de energia mágica), garantindo que movimentos diferentes causem consequências perceptivelmente distintas.

O boneco tem **250 pontos de vida** e uma barra visível com o valor atual. Ao chegar a zero, cai e se recompõe com a vida cheia em **3 s**. Enquanto está caído, não recebe dano adicional.

| Feitiço | Conjuração simples | Conjuração completa |
| --- | --- | --- |
| Levioso | Sem dano. Eleva por 2 s. | Sem dano. Eleva por 4 s. |
| Bombarda | 18 de dano no impacto. | 35 de dano no impacto, com efeito em área de até 1,5 m. |
| Crucio | 40 de dano ao longo de 10 s. | 88 de dano ao longo de 20 s. |
| Expelliarmus | 10 de dano e desarme. | 20 de dano, desarme e empurrão maior. |
| Wingardium Leviosa | Dano pelo caixote ou balde arremessado. O barril balança no chão. | Dano pelo objeto arremessado. Também permite levitar e arremessar o barril. |
| Accio | Sem dano direto. Laça até 8 m e puxa a 6 m/s. | Sem dano direto. Laça até 14 m e puxa a 9 m/s. |
| Confringo | 13 de dano no impacto e 3 de queimadura ao longo de 3 s. | 25 de dano no impacto e 9 de queimadura ao longo de 9 s, em pulsos de 3 a cada 3 s. |
| Diffindo | 23 de dano e corte visível. | 45 de dano e corte visível maior. |

Em ambas as conjurações, *Accio* mantém o alvo suspenso por 6 s após a chegada, o que permite encadear outro feitiço. Os objetos chegam a 0,8 m diante da cabeça. O boneco aproxima-se pela linha entre o alvo e o jogador, com destino à altura do peito. O cálculo busca manter a face do modelo a cerca de 1,6 m da cabeça, limita a distância horizontal ao centro a 2,0 m e preserva a posição horizontal inicial quando o alvo já está mais perto.

Os objetos têm vida própria sem barra visível. Quando chegam a zero, quebram e reaparecem na posição original com vida cheia após 10 s. Um objeto arremessado causa dano ao boneco ao acertá-lo. O dano corresponde à vida máxima do objeto somada ao rebote de 12 na conjuração simples ou 24 na completa.

| Objeto | Vida máxima | Dano no arremesso simples | Dano no arremesso completo |
| --- | ---: | ---: | ---: |
| Caixote | 40 | 52 | 64 |
| Balde | 20 | 32 | 44 |
| Barril | 60 | Sem arremesso | 84 |

Os valores vêm da implementação do [boneco](../src/js/components/alvo-boneco.js), dos [objetos](../src/js/components/objeto-lancavel.js), do [laço](../src/js/components/laco-feiticos.js) e da [queimadura](../src/js/components/queimando.js).

Os dois espantalhos inimigos, o da prova de combos e o atirador da estação do *Protego*, usam o mesmo componente de reações do boneco de palha. Cada feitiço produz a resposta da tabela acima e o impacto aparece no ponto acertado, em qualquer direção de disparo. Os espantalhos não têm barra de vida nem caem. Após a puxada de *Accio*, flutuam por 1,5 s e voltam à base. Na prova, a troca de posição entre rodadas e o cancelamento restauram a pose do espantalho.

#### Respostas na prova de conceito da Entrega 02

A prova de conceito adaptou quatro efeitos da obra ao boneco de palha. Cada resposta tinha um sinal observável em primeira pessoa.

| Feitiço e efeito de referência | Resposta na prova de conceito | O que observar no ensaio |
| --- | --- | --- |
| **Levioso** ergue o alvo e o mantém suspenso no ar. [Guia de Hogwarts Legacy](https://www.powerpyx.com/hogwarts-legacy-all-spells-guide/) | Ao ser atingido, o boneco de palha sobe cerca de 1,50 m sob uma aura roxa, permanece brevemente suspenso e retorna à posição inicial. | A subida, a suspensão e o retorno são visíveis em primeira pessoa. Ao errar o boneco, ele permanece na posição inicial. |
| **Bombarda** provoca uma pequena explosão no objeto atingido. [Enciclopédia oficial](https://www.harrypotter.com/fact-file/spells/the-bombardment-spell) | No ponto de impacto, um anel se expande, palha se dispersa e o torso recua na base. | A explosão nasce no ponto acertado. Ao errar o boneco, ele permanece imóvel. |
| **Expelliarmus** desarma o oponente. [Enciclopédia oficial](https://www.harrypotter.com/fact-file/spells/the-disarming-charm) | Um feixe vermelho alcança o boneco. Uma varinha de treino se desprende da mão dele, gira em arco e cai ao lado da base. | A mão do alvo fica vazia. A varinha do jogador continua disponível. O acessório retorna ao boneco após cerca de 2,5 s. |
| **Crucio** provoca dor intensa no alvo. [Enciclopédia oficial](https://www.harrypotter.com/fact-file/spells/the-cruciatus-curse) | Um feixe verde com espinhos atinge o torso. O boneco sofre espasmos por cerca de 2 s e a marca se dissipa após o feixe. | O boneco reage no lugar. Os espasmos e a marca temporária distinguem o efeito da explosão única de Bombarda. |

Na PoC, o rastro torna visível o gesto e a cor na ponta confirma o preparo. Após a recuperação do boneco, a conjuração pode ser repetida. A confirmação por voz foi incorporada na Entrega 03.

### 2.3. Grimório Diegético na Mão Secundária

O grimório segue a mão oposta à varinha e oferece uma página dupla por feitiço, com o traçado e as instruções de uso. A ordem das páginas segue a tabela de feitiços. No Quest, o gatilho do indicador da mão do livro avança e o Grip volta. No computador, `E` avança, `Q` volta e `G` alterna a visibilidade. A página consultada é independente do feitiço conjurado. Durante o tutorial, o grimório apresenta a instrução de cada passo e libera as páginas dos feitiços à medida que são ensinados. [Tutorial prático](#28-tutorial-prático-no-grimório)

### 2.4. Posicionamento e Controle Base

No Quest, o analógico esquerdo movimenta o jogador na direção horizontal do olhar e o direito gira em passos de 30°. Os analógicos mantêm suas funções com a varinha em qualquer mão. No computador, o movimento usa `W`, `A`, `S` e `D`. A velocidade máxima é 1,0 m/s, com aceleração e desaceleração graduais de 250 ms. Em VR, a vinheta escurece a periferia de acordo com o deslocamento efetivo e clareia quando o jogador para, inclusive ao encostar num obstáculo. Giro isolado não aciona a vinheta.

A locomoção artificial respeita os limites e obstáculos do campo e permanece ativa durante o traçado, permitindo conjurar enquanto o jogador se desloca. Com o menu aberto ou com um objeto em levitação, o deslocamento artificial fica suspenso. No computador, **Mirar no boneco** devolve o jogador à origem, remove a rotação do deslocamento e realinha a varinha. Sair do modo VR também repõe o jogador na origem.

O clique no analógico esquerdo ativa a corrida a 1,5 m/s, que termina quando o jogador para ou clica de novo. O *Aparato*, no botão A, desloca o jogador cerca de 2,00 m em 0,15 s na direção do analógico esquerdo ou, sem direção, para trás. A recarga é de 1,0 s, a vinheta fica mais forte durante o deslocamento e o movimento para em limites e obstáculos. O *Protego* fica por padrão no botão B do controle direito ([seção 2.9](#29-protego-bloqueio-perfeito-e-estupefaça)), mantendo as ações de combate fora do controle do analógico de andar. No computador, `Shift` corre, `R` executa o *Aparato* na direção de `WASD` e `F` mantém o *Protego*.

Em **Controles › Configurar botões**, *Aparato*, *Protego*, corrida e menu podem ser atribuídos aos botões A, B, X, Y, ☰ e ao clique do analógico esquerdo. Quando o botão escolhido já pertence a outra ação, as duas ações trocam de botão. Nenhuma ação é executada durante a captura. O mapa vale para as duas mãos da varinha e fica salvo no navegador, e **Restaurar padrão** volta à configuração inicial. Gatilho, Grip e o clique no analógico direito, que sempre abre o painel, permanecem fixos.

### 2.5. Pesquisa e reconhecimento do traçado

O estudo de *kanji* e *hanzi* motivou a decomposição do símbolo em segmentos com sentido definido. A caligrafia virtual sobre uma superfície também explora a resposta do pincel ao contato. No campo de treino, a mão desenha livremente no ar. O rastro luminoso permite acompanhar o gesto enquanto o alvo permanece visível. [Referências da pesquisa](#6-referências-da-pesquisa-de-traçado)

Ao pressionar o gatilho, o sistema fixa um plano vertical definido pelo eixo horizontal da visão naquele instante e pela vertical do mundo, no referencial de `#player-rig`. Os pontos e o rastro luminoso acompanham o deslocamento do jogador durante o traço, permitindo desenhar andando sem deformar o gesto. O reconhecedor projeta nesse plano a trajetória da ponta, a reamostra em **40 pontos equidistantes ao longo do percurso**, centraliza os pontos e normaliza a escala preservando as proporções. A comparação considera a distância ao modelo e o sentido dos segmentos, na orientação original, **sem aplicar rotação**. Se o melhor modelo se afasta do gesto ou dois modelos obtêm resultados muito próximos, o jogador recebe uma indicação de falha e pode tentar novamente. O modo de mesa reutiliza esse reconhecedor com o plano acompanhando o deslocamento do jogador. [Componente de traçado](../src/js/components/tracado-varinha.js)

**Assistência visual.** Uma guia de 0,45 m de largura ocupa aproximadamente 21,2° a 1,20 m dos olhos e 6,4° sobre o boneco a 4 m. Para ocupar cerca de 20° junto ao alvo, precisaria medir aproximadamente 1,40 m e encobriria parte da reação. A PoC mantém o corredor de mira livre. A alternativa proposta para prática guiada é um símbolo translúcido suspenso a 1,20 m que desaparece ao iniciar o desenho. Na Entrega 03, o grimório oferece a consulta durante o treino.

![Comparação angular entre uma guia suspensa diante da mão e uma guia projetada no boneco.](assets/comparacao-assistencia-tracado.svg)

**Ergonomia do disparo.** O último segmento de *Expelliarmus* aponta para baixo. Separar o fim do desenho do lançamento permite reconduzir a varinha até o alvo. Soltar o gatilho prepara o feitiço e o Grip efetua o disparo. A implementação também aceita um toque no gatilho com duração inferior a 220 ms e percurso inferior a 0,10 m. Um novo desenho substitui a magia preparada. Abrir o menu ou perder a pose do controle cancela o preparo e exige a soltura dos botões antes de reiniciar.

### 2.6. Painel flutuante e seleção de casa

O painel reúne as abas Introdução, Tutorial, Controles, Como funciona, 8 feitiços, Microfone e Casa. No Quest, o gatilho aciona o botão apontado e o Grip permite arrastar a janela. O botão ☰ do controle esquerdo abre ou fecha o painel, e o clique no analógico direito tem a mesma função. No computador, usa-se `M` e o mouse. A aba 8 feitiços apresenta os oito traçados. A aba Microfone seleciona uma entrada exposta pelo navegador, mostra o nível captado e executa um teste de reconhecimento do nome de um feitiço. A aba Casa permite escolher Grifinória, Sonserina, Corvinal ou Lufa-Lufa. A escolha é armazenada no navegador e só o estandarte da casa ativa fica visível na tribuna. O pano da tribuna (toldo, faixas, flâmulas do topo e painel atrás dos estandartes) recebe as cores da casa, preservando a variação de luminosidade do modelo, enquanto madeira, pedra e letras não mudam. Com a Sonserina ou sem casa escolhida, o pano mantém o verde original. Ao entrar no Quest, o painel aparece diante do jogador depois da primeira pose rastreada da cabeça, e o primeiro gatilho escolhe a mão da varinha. Com o tutorial em andamento, o painel se fecha e o grimório assume a instrução. A aba Tutorial mostra o passo atual e oferece **Pular tutorial** e **Refazer tutorial**. A aba Controles dá acesso à configuração de botões e ao diagnóstico, que exibe todos os botões e eixos dos controles.

### 2.7. Som e posicionamento espacial

A Web Audio API sintetiza todos os sons do campo. A primeira interação libera a reprodução. O vento estéreo, os passos e os avisos de voz não têm fonte espacial. As fontes posicionais usam HRTF por meio do three.js integrado ao A-Frame. Nenhum som se repete sozinho com o jogador parado: os efeitos respondem a ações do jogador ou a eventos do jogo. O canto dos pássaros na sorveira e nos jardins fica desligado, porque as notas agudas e curtas se confundiam com o retorno de acerto. As seis lanternas crepitam continuamente com alcance de 3 m, e o som dos estandartes tem alcance de 6 m. Nessas fontes ambientais, a atenuação é linear até o ganho chegar a zero no limite do alcance. Os eventos sonoros locais, como cliques e impactos, usam uma distância de referência a partir da qual o ganho diminui com a distância, por atenuação inversa.

A ponta da varinha emite o zumbido do traço e o timbre da conjuração. A versão completa acrescenta uma camada. O som de voo segue o projétil ou feixe e o impacto soa no ponto acertado. No laço, a fonte sustentada acompanha o fio. Durante a puxada de *Accio*, a fonte segue o alvo em movimento até a chegada. A virada de página soa junto ao livro e o clique do painel soa onde o jogador toca. O boneco emite sons no dano, na queda e na recomposição. Madeira e metal têm timbres próprios nas quebras, nos quiques e nas colisões entre objetos. O fogo acompanha o alvo enquanto queima. [Sound map](assets/sound-map.svg)

### 2.8. Tutorial prático no grimório

O tutorial começa automaticamente: no computador, ao carregar a cena; no Quest, depois da escolha da mão da varinha. O grimório, presente na mão secundária desde o início, apresenta um passo por vez e só avança quando a ação pedida acontece. A instrução cita o botão configurado para cada ação, e a confirmação permanece visível por 1,6 s antes do passo seguinte. Os passos 5 e 12 são exceções e avançam na hora: a virada de página já leva à lição seguinte, e o espantalho atira logo após a chegada à estação.

| Passo | Ação | Condição para avançar |
| ---: | --- | --- |
| 1 | Andar | Deslocamento de 1,5 m pelo analógico esquerdo ou por `WASD`. |
| 2 | Girar | Giro de 25° ou mais, por um passo do analógico direito ou pelo mouse. |
| 3 | Correr | 1,0 m percorrido em corrida. |
| 4 | *Aparato* | Deslocamento de pelo menos 1,2 m. Um *Aparato* recusado na recarga não conta. |
| 5 | Virar a página | Troca de página do grimório. |
| 6 | Pegar a varinha | Aproximação do pedestal brilhante. Até a coleta, a varinha não aparece na mão nem desenha. |
| 7 | *Levioso* | Acerto no boneco de treino. |
| 8 | *Expelliarmus* | Acerto no boneco de treino. |
| 9 | *Accio* | Laço e puxada de um alvo. |
| 10 | *Wingardium Leviosa* | Objeto erguido e arremessado. |
| 11 | *Protego* | Ativação do escudo. |
| 12 | Ir à estação | Entrada no círculo de luz à direita do pátio. |
| 13 | Estupefaça | Bloqueio perfeito com o botão mantido e Estupefaça no espantalho atirador. |

Nos passos 7 a 10, só o feitiço do passo prepara e dispara. Um desenho de outro feitiço recebe o aviso de que ainda não foi aprendido. O rodapé do grimório lembra que dizer o nome reforça o feitiço, sem tornar a voz obrigatória. No passo 13, cada tentativa recebe um retorno: bloqueio comum, escudo erguido cedo ou tarde demais, ou botão solto antes do contra-ataque. Após cinco tentativas sem sucesso, o passo se torna opcional e pode ser encerrado com a virada de página.

Ao concluir ou pular o tutorial, a varinha, as oito páginas e os oito feitiços ficam liberados, e o portão da ponte se abre. A mensagem final permanece 6 s no grimório e o jogador continua em jogo livre, sem deslocamento forçado. O tutorial pode ser refeito pela aba Tutorial do painel. Iniciar a prova de combos com o tutorial em andamento encerra o tutorial. [Componente do tutorial](../src/js/components/tutorial-pratico.js) · [Pedestal da varinha](../src/js/components/varinha-pedestal.js)

### 2.9. Protego, bloqueio perfeito e Estupefaça

O *Protego* é acionado por botão, fora do traçado e da voz. Enquanto o botão B do controle direito (configurável em **Controles › Configurar botões**) é mantido, uma barreira de 0,90 m de raio envolve o jogador por até 1,0 s. Ao expirar ou ser solta, a barreira entra em recarga de 1,0 s, indicada por um anel que se completa abaixo do campo de visão. Fora do tempo perfeito, o bloqueio reduz o dano pela metade.

O bloqueio perfeito ocorre quando o *Protego* começa até 200 ms antes do impacto. Nesse caso, o dano é anulado. Se o botão continuar mantido por mais 0,12 s, sai o Estupefaça contra o atacante, que fica atordoado por 3 s. Um *Protego* encerrado após um bloqueio perfeito não entra em recarga, o que permite bloqueios perfeitos em sequência. Para evitar acertos por apertos repetidos, um *Protego* iniciado menos de 0,6 s depois de outro que não foi perfeito não pode ser perfeito.

Na estação do pátio, o espantalho atirador lança um projétil a cada 2,6 s enquanto o jogador permanece no círculo, inclusive fora do tutorial. Antes de cada disparo, por 0,6 s, uma esfera de energia cresce na ponta da varinha do espantalho e o modelo brilha. O projétil viaja a 4,5 m/s e causa 10 de dano. Atordoado pelo Estupefaça, o espantalho fica cinza, curvado e imóvel, com o braço da varinha caído, e não dispara até o fim do atordoamento. [Componente do Protego](../src/js/components/escudo-protego.js) · [Espantalho atirador](../src/js/components/lancador-treino.js)

### 2.10. Prova de combos

A prova ocorre na área depois da ponte. Permanecer 0,8 s com a cabeça dentro do raio de 0,60 m da marca de início, em qualquer orientação, inicia três rodadas de 2, 3 e 4 feitiços sorteados entre os oito do grimório, sem repetição dentro da rodada. O espantalho inimigo fica perto, a 4,0 m da marca, na primeira e na terceira rodadas, e longe, a 7,5 m, na segunda. A posição muda apenas entre rodadas. A orientação recomendada para mirar é +Z, de frente para o espantalho. Uma placa flutuante mostra o nome e o desenho do feitiço pedido e o retorno de cada tentativa, com ✓ verde ou ✗ vermelho.

| Feitiço pedido | Condição para contar o acerto |
| --- | --- |
| *Levioso*, *Bombarda*, *Expelliarmus*, *Crucio*, *Confringo* e *Diffindo* | Acerto direto no espantalho. A área da *Bombarda* completa não conta. |
| *Accio* | Laço no espantalho seguido da puxada. |
| *Wingardium Leviosa* | Objeto erguido e arremessado pelo mesmo disparo que acerta o espantalho. |

Cada disparo durante a prova gera exatamente uma tentativa, classificada como acerto, feitiço errado, erro de mira, gesto não reconhecido ou excedente, quando o passo já foi concluído por outro disparo. Um disparo antigo nunca conclui o passo seguinte. O acerto que fecha uma rodada abre uma pausa de 1,5 s, descontada do tempo, para mostrar a reação do espantalho antes da troca de posição. Disparos e gestos falhos feitos durante a pausa ficam fora da contagem; os disparos lançados antes dela ainda contam. Sair da área da prova pela ponte cancela a prova.

Ao final, a tela de resultado apresenta o tempo total e o de cada rodada, acertos, tentativas, precisão e a contagem de conjurações simples e completas. A confirmação vocal tardia de um acerto já contado o promove a completo uma única vez. **Jogar de novo** reinicia a sequência, o relógio e os contadores sem recarregar a página, e **Fechar** oculta o resultado. [Componente da prova](../src/js/components/prova-combos.js) · [Placar](../src/js/components/placar-prova.js)

### 2.11. Minigame da cesta de basquete

No canto superior esquerdo do pátio principal visto da posição inicial olhando para `−Z` (área demarcada de `1,00 × 1,00 m` centrada em `−6,00 ; 0,00 ; −9,50`, livre de obstáculos do pátio e fora do corredor central de mira, do tutorial, da estação do *Protego*, do portão e da mini ponte), o minigame da cesta permite praticar o controle fino de objetos com os feitiços já existentes: *Levioso*, *Wingardium Leviosa* e *Accio*.

O poste da cesta fica no fundo da área demarcada (`−6,00 ; 0,00 ; −9,68`), orientado para `+Z` (tabela, aro de `r = 0,24 m` em `Y = 2,20 m` e rede voltados ao pátio), com contador numérico exibido acima da tabela e raio de bloqueio de `0,55 m` na locomoção e na contenção física da cabeça (poste e projeção da tabela). A bola (`r = 0,12 m`, ponto inicial em `−6,00 ; 0,00 ; −9,14`) usa `objeto-lancavel` em modo indestrutível e sem dano, com subpassos de física (≤ 3,5 cm por subpasso, evitando atravessamento em alta velocidade), quique no piso (`restituicaoPiso = 0,72`), atrito suave de rolamento com rotação visual realista, giro (*backspin*) nos arremessos, força do *Wingardium Leviosa* proporcional ao gesto (braço e pulso em VR) e puxada do *Accio* com desvio contínuo em torno da estrutura. Os colisores da estrutura são derivados diretamente dos nós do modelo carregado (`Tabela` como caixa fina 3D, `Aro` como toro real de abertura livre `r = 0,24 m` com suporte metálico e `Base_Poste` como cilindros verticais e braço traseiro), permitindo rebotes críveis na tabela e no aro. A passagem da bola **livre** (solta ou arremessada; nunca levitada) pelo aro de cima para baixo, após estar claramente acima do plano do anel, registra uma cesta (sem pontuação repetida caso a bola fique parada sobre o aro), atualiza o placar e aciona retorno visual (anel luminoso e balanço da rede) e sonoro (reaproveitando o aviso sonoro já existente da interface e o quique de objetos). Assim como os caixotes e baldes, a bola permanece livre onde ficar pela arena e só retorna automaticamente ao ponto inicial se cair abaixo do piso ou sair dos limites da arena (inacessível). Na ausência dos modelos GLB (`cesta-basquete.glb` e `bola-basquete.glb`), a cena utiliza substitutos em primitivas com as mesmas dimensões. [Componente da cesta](../src/js/components/minigame-cesta.js) · [Objetos lançáveis](../src/js/components/objeto-lancavel.js)

---

## 3. Backlog de Evolução (Funcionalidades Pós-MVP)

As funcionalidades a seguir compõem a visão expandida do projeto e permanecem preservadas em *backlog*, com implementação condicionada à conclusão prévia do MVP e à disponibilidade de tempo no cronograma da disciplina.

### 3.1. Combinação e Criação de Feitiços e Interação entre Opositores

- **Combinação e Criação de Feitiços:** Capacidade de combinar os efeitos de mais de um feitiço simultaneamente ou compor variações mágicas a partir de propriedades acumuladas.
- **Arsenal Multicategoria:** Expansão dos feitiços para além do ataque direto, incorporando categorias dedicadas a defesa, mobilidade e aplicação de efeitos táticos diversos.
- **Interação entre Feitiços Opositores:** Resolução sistêmica quando feitiços de naturezas contrárias colidem em trajetória (por exemplo, um feitiço de fogo sendo apagado ao ser interceptado por um feitiço de água).
- ***Glacius* e *Depulso*:** Existem em caráter provisório no código, fora do grimório e da prova de combos, até a aprovação dos traçados definitivos.

### 3.2. Mobilidade e Defesa de Combate (*Dash*, *Protego* e Esquiva Física)

- ***Dash* Lateral:** Manobra rápida de deslocamento lateral para evasão de projéteis e reposicionamento em duelo.
- **Esquiva Física de Cabeça:** Desvio corporal físico do jogador no espaço rastreado para evitar ataques direcionados à altura da cabeça, enquanto o *joystick* controla a locomoção geral do corpo.
- **Feitiço de Proteção (*Protego*) e Recarga Ativa:** Escudo defensivo com limite máximo de utilizações consecutivas; ao ultrapassar esse limite, entra em tempo de recarga (*cooldown*). Acertar feitiços no oponente reduz ativamente o tempo restante de recarga do *Protego*.

Na Entrega 04, o *dash* foi implementado como *Aparato* ([seção 2.4](#24-posicionamento-e-controle-base)) e o *Protego*, como bloqueio com tempo perfeito e Estupefaça ([seção 2.9](#29-protego-bloqueio-perfeito-e-estupefaça)). Permanecem no backlog a esquiva física de cabeça, o limite de usos consecutivos do *Protego* e a redução da recarga por acertos no oponente.

### 3.3. Recursos de Combate (Medidores de Vida, *Protego* e *Dash*)

Para sustentar duelos competitivos, a interface passará a incluir três medidores operacionais dedicados:

| Medidor | Finalidade no Backlog |
| :--- | :--- |
| **Medidor de Vida** | Controle de integridade dos duelistas e condição de vitória/derrota em batalha. |
| **Medidor de *Protego* (Escudo)** | Controle de cargas restantes de proteção e contagem regressiva de *cooldown*. |
| **Medidor de *Dash*** | Controle de disponibilidade para execução do *dash* lateral. |

### 3.4. Interação Ambiental de Arena

Evolução do cenário de treinamento estático para arenas interativas em que os feitiços afetam elementos estruturais contra o adversário:

- **Derrubada de Pilastras:** Colapso físico de estruturas para bloquear linhas de visão ou atingir o oponente.
- **Queima de Estruturas:** Propagação de fogo em elementos inflamáveis do local.
- **Alteração de Terreno:** Modificação do piso para tornar áreas difíceis de navegar e restringir o deslocamento inimigo.

### 3.5. Modo de Batalha em Tempo Real (PvP e PvE)

Adição do **Modo de Batalha** sobre a base do sistema de conjuração, contemplando duas modalidades de confronto em tempo real:

- **Jogador vs. Jogador (PvP / *Multiplayer*):** Duelos em rede ou arena compartilhada entre dois participantes.
- **Jogador vs. CPU (PvE):** Duelos contra oponente controlado por inteligência artificial.

O espantalho da prova de combos não revida. O revide, a movimentação autônoma do oponente e a seleção de dificuldade permanecem no backlog.

### 3.6. Itens retirados do planejamento

- ***Sectumsempra*:** substituído por *Diffindo* na Entrega 03 e descartado do planejamento. A textura `marca-sectumsempra.png` permanece no repositório sem uso na cena.
- **Alcance por tempo de carga:** a proposta de definir o alcance dos projéteis pelo tempo de preparo foi cancelada. O alcance não depende do tempo em que o feitiço permanece preparado. A distância do lançamento resulta da mira e da posição do jogador, como nas posições perto e longe da prova de combos.

---

## 4. Matriz de Requisitos e Priorização

### 4.1. Requisitos Funcionais do MVP (Prioridade Alta — Escopo Atual)

| ID | Requisito Funcional | Critério de Verificação |
| :--- | :--- | :--- |
| **RF-MVP-01** | Campo de Treinamento com boneco de palha | O jogador inicia em um cenário de treinamento contendo um boneco de palha posicionado à sua frente como alvo funcional. |
| **RF-MVP-02** | Desenho e reconhecimento do movimento da varinha | Na versão imersiva, o sistema exige um traçado válido obtido do controle físico da mão selecionada para identificar e lançar o feitiço. |
| **RF-MVP-03** | Lançamento direcionado e reação específica no alvo | O feitiço parte da ponta da varinha na direção em que ela aponta, inclusive quando o jogador olha para outro ponto, e é lançado pelo Grip. Ao atingir o boneco de palha, desencadeia a reação física e visual associada. Um obstáculo do cenário no caminho interrompe o feitiço no ponto de contato, sem reação no boneco. |
| **RF-MVP-04** | Grimório diegético com troca livre de páginas | A mão secundária exibe o grimório aberto com os movimentos de cada feitiço e permite trocar páginas livremente, sem impedir a conjuração de feitiços de outras páginas. |
| **RF-MVP-05** | Locomoção base no campo de treino | O analógico esquerdo desloca o jogador na direção do olhar até 1,0 m/s e o direito gira em passos de 30°. No computador, WASD desloca o jogador. O botão Mirar no boneco restaura a origem. |
| **RF-MVP-06** | Reconhecimento de voz na conjuração | A voz correspondente ao feitiço preparado promove o mesmo disparo à conjuração completa. Silêncio, fala incompatível e indisponibilidade do serviço preservam o disparo simples. |
| **RF-MVP-07** | Tutorial prático no grimório | O tutorial inicia automaticamente, apresenta 13 passos no grimório e avança apenas com a ação pedida. A varinha é entregue no pedestal e os feitiços são liberados à medida que são ensinados. O tutorial pode ser pulado ou refeito pelo painel, e ao final a varinha, as páginas e os oito feitiços ficam disponíveis. |
| **RF-MVP-08** | Corrida, *Aparato* e botões configuráveis | O clique no analógico esquerdo eleva a velocidade a 1,5 m/s. O botão A executa o *Aparato* de cerca de 2 m em 0,15 s, com recarga de 1 s e parada em limites e obstáculos. *Aparato*, *Protego*, corrida e menu podem trocar de botão, e a escolha permanece após recarregar a página. |
| **RF-MVP-09** | *Protego* com bloqueio perfeito e Estupefaça | Fora do tempo perfeito, o *Protego* reduz o dano à metade. Iniciado até 200 ms antes do impacto, anula o dano e, mantido, dispara o Estupefaça, que atordoa o atacante por 3 s. |
| **RF-MVP-10** | Prova de combos contra o espantalho | Na área depois da ponte, a prova executa rodadas de 2, 3 e 4 feitiços com o espantalho a 4,0 m e 7,5 m da marca. Só conta o feitiço pedido que atinge o espantalho pelo mecanismo previsto. O resultado apresenta tempo, precisão e conjurações simples e completas, e a prova reinicia sem recarregar a página. |

### 4.2. Requisitos do Backlog (Prioridade Secundária — Expansão Futura)

| ID | Requisito Funcional | Critério de Verificação |
| :--- | :--- | :--- |
| **RF-BKL-01** | Categorias estendidas, criação e combinação de feitiços | O sistema suporta feitiços de defesa, mobilidade e controle, além da combinação simultânea ou criação de efeitos compostos entre múltiplas magias. |
| **RF-BKL-02** | Colisão entre feitiços opositores | Feitiços de propriedades contrárias interagem ao se interceptarem (ex.: feitiço de água apaga feitiço de fogo). |
| **RF-BKL-03** | Esquiva física de cabeça | O jogador evita ataques direcionados à cabeça por meio do deslocamento físico real. O *dash* pelo controle foi atendido pelo *Aparato* (RF-MVP-08). |
| **RF-BKL-04** | Limite de usos e recarga ativa do *Protego* | O escudo entra em *cooldown* ao exceder seu limite de usos consecutivos e tem o tempo restante reduzido a cada feitiço acertado no oponente. O bloqueio com tempo perfeito foi atendido em RF-MVP-09. |
| **RF-BKL-05** | Medidores de combate e destrutibilidade de arena | A interface exibe os medidores de Vida, *Protego* e *Dash*; feitiços aplicados ao cenário derrubam pilastras, queimam estruturas e dificultam a navegação do terreno. |
| **RF-BKL-06** | Modo de Batalha em tempo real (PvP e PvE) | O jogo disponibiliza confrontos em tempo real selecionáveis entre **Jogador vs. Jogador (*Multiplayer*)** e **Jogador vs. CPU**. |

## 5. Entrega 02 e registro da Semana 2

Em 27 de novembro de 2026, a prova de conceito reunia desenho, preparo, mira, disparo e reação ao primeiro contato. O pátio ampliado preservou o corredor de 4 m até o boneco. O modo de mesa passou a compartilhar os quatro gestos e efeitos da sessão imersiva. O reconhecimento de voz, o grimório e a locomoção por joystick pertencem às etapas seguintes do MVP.

### 5.1. Critérios de aceitação

| Ensaio | Condição para avançar |
| --- | --- |
| Entrada e escala | O menu permite escolher a mão. O jogador vê o piso, as duas balizas e o boneco. O piso virtual coincide com o chão percebido. |
| Controle obrigatório | A perda de rastreamento desativa a varinha e identifica a mão a reativar. O retorno da pose restabelece a mira e exige um novo traçado para armar o disparo. |
| A · Girar só a cabeça | Com a mão imóvel e a varinha no peito do boneco, olhar para a baliza esquerda preserva o ponto de mira. |
| B · Girar só a mão | Com a cabeça voltada para o boneco, girar a mão leva a linha do peito até a baliza direita e de volta, com o enquadramento estável. |
| Conjuração e colisão | Os quatro símbolos preparam feitiços distintos. O Grip lança na direção da ponta. Um acerto produz a reação da seção 2.2 e permite repetir após a recuperação. Um obstáculo no caminho recebe o impacto e o boneco permanece imóvel. |

O parecer sobre a mira depende dos ensaios A e B em primeira pessoa. A aprovação integral de entrada, escala e controle depende de observar também o piso e a retomada no dispositivo. Uma falha requer registrar a condição, corrigir a causa e repetir o ensaio correspondente.

### 5.2. Resultados no computador

- **Mira e mesa.** No Chrome 159 para Windows, os ensaios A e B passaram com as duas mãos. Em 26/11, o mouse foi usado para desenhar os quatro símbolos. Com a câmera girada cerca de 18°, Espaço, botão do painel e clique direito dispararam a partir da ponta, com desvio inferior a 1 mm na origem medida. [Cabeça voltada à baliza](assets/poc-cabeca-pc.png) · [Punho voltado à baliza](assets/poc-punho-pc.png) · [Modo de mesa](assets/poc-modo-mesa-pc.png)
- **WebXR emulado.** No perfil Quest 3 do IWER 2.8.0, os quatro feitiços acertaram o peito com a cabeça girada cerca de 33°. Passaram os disparos por Grip e toque, o retorno do boneco, a rejeição do traçado inválido, a substituição do feitiço e o cancelamento por menu, perda de pose ou saída de VR. A reconexão restituiu a varinha. [Quatro conjurações no computador](assets/poc-quatro-feiticos-pc.png)
- **Primeiro contato, 27/11.** Bombarda explodiu na baliza esquerda, próximo de X = −1,46 m, Y = 1,20 m e Z = −3,92 m. Os ensaios também registraram impactos no muro lateral, em X ≈ ±6,28 m, e no piso, em Y ≈ 0. O boneco permaneceu imóvel quando havia um obstáculo no trajeto. [Impacto na baliza](assets/poc-colisao-baliza-pc.png)

### 5.3. Ensaios no Quest físico

| Data | Observação no dispositivo |
| --- | --- |
| 24–25/11 | No primeiro teste, cabeça, varinha e mira responderam, mas o piso e o menu ficaram invisíveis. Em 25/11, o pátio e o menu de seleção da mão apareceram no visor. |
| 26/11 | A gravação de 88 s no Meta Quest 3, com o controle direito, registrou a escolha da mão, a reabertura do menu pelo Y esquerdo e as quatro conjurações pelo Grip. O participante aprovou os ensaios A e B com base na gravação. |
| 27/11 | O participante confirmou no visor que o cenário interrompe o disparo. As coordenadas de impacto da seção 5.2 foram medidas no computador. |

Na gravação, o menu aparece aos 13 s, a linha cruza o peito entre 17 e 23 s e o menu reabre entre 25 e 29 s. Os impactos ocorrem na sequência *Crucio* (48–51 s), *Bombarda* (55–56 s), *Expelliarmus* (58–59 s) e *Levioso* (67–70 s). Aos 76,5 s, o visor pede a reativação do controle direito. O retorno da mira após a reconexão e a aferição do alinhamento do piso ainda precisam de registro no visor. A versão instalada do Meta Quest Browser também ficou sem leitura direta.

![Quatro quadros da gravação do Quest com o feixe de Crucio, a explosão de Bombarda, o desarme e o boneco suspenso por Levioso.](assets/poc-quest-quatro-feiticos.png)

[Menu imersivo](assets/poc-quest-menu.png) · [Mira e aviso do controle](assets/poc-quest-mira-controle.png) · [Traçado e preparo de Crucio](assets/poc-quest-tracado-armado.png)

### 5.4. Demonstração de cinco minutos

| Tempo | O que demonstrar |
| --- | --- |
| 0:00–0:40 | Com a cena carregada e o visor espelhado, entrar em VR, identificar os quatro símbolos e escolher a mão pelo gatilho. |
| 0:40–1:25 | Preparar *Levioso*, mirar no peito, olhar para a baliza esquerda e disparar pelo Grip. Observar a suspensão e o retorno. |
| 1:25–2:45 | Lançar *Bombarda* e *Crucio*. Observar a diferença entre o impacto único com recuo e o feixe que provoca espasmos. |
| 2:45–3:30 | Terminar *Expelliarmus* com o traço para baixo, apontar de novo para o peito e desarmar o boneco. |
| 3:30–4:15 | Lançar *Bombarda* contra a baliza e localizar a explosão enquanto o boneco permanece imóvel. |
| 4:15–5:00 | Apresentar um quadro do ensaio físico, a [prancha visual](moodboard.md) e a [planta com o corte](#15-planta-corte-e-calibração). |

## 6. Referências da pesquisa de traçado

- Patha Pradipa. *You, Calligrapher*. LuciiDream, 2021. Prática de caligrafia chinesa com pincel virtual. [Página do projeto na Steam](https://store.steampowered.com/app/1593700/You_Calligrapher/)
- Wu, Y., Yuan, Z., Zhou, D. e Cai, Y. *Research of virtual Chinese calligraphic learning*. IEEE International Conference on Multimedia and Expo, 2013. [DOI 10.1109/ICME.2013.6607439](https://doi.org/10.1109/ICME.2013.6607439)
- Liang, C.-W., Hsieh, M.-C. e Young, K.-Y. *A VR-based Calligraphy Writing System with Force Reflection*. International Journal of Automation and Smart Technology, v. 1, n. 2, 2011, p. 83–91. [DOI 10.5875/ausmt.v1i2.90](https://doi.org/10.5875/ausmt.v1i2.90)
- Bussiere, R. *O.K. Origin Kanji*. Aplicativo de consulta à origem visual e aos componentes dos caracteres japoneses no Meta Horizon OS. [Descrição do autor](https://devpost.com/software/o-k-origin-kanji)

### Referência da pronúncia

- WEAVER, Makayla. *All Harry Potter Spells List A to Z*. Fantasy Topics, 9 ago. 2023. [Lista e guias de pronúncia](https://fantasytopics.com/harry-potter-spells-list/)

## 7. Entrega 03 e registro da Semana 3

A versão da Entrega 03 ampliou o campo de treino de quatro para oito feitiços. A seleção do escopo incluiu *Diffindo* no lugar de *Sectumsempra*, posteriormente descartado do planejamento ([seção 3.6](#36-itens-retirados-do-planejamento)). Foram incorporados a locomoção com ajuste de conforto, o grimório, a confirmação vocal, as duas conjurações, a vida e o dano, os objetos lançáveis, o som espacial e o painel flutuante com diagnóstico de microfone e seleção de casa. [Apresentação da Semana 3](Pitchs/hpb-pitch-semana-3.html)

### 7.1. Resultados no computador

- **Reconhecimento e voz.** No estudo com microfone em português brasileiro, 80 falas geraram 68 transcrições com texto e 12 vazias. No reprocessamento offline das transcrições, 61 das 68 confirmaram o feitiço do gesto. As outras sete transcrições e as 12 vazias mantiveram a conjuração simples. Nenhuma fala selecionou um feitiço diferente do gesto. O resultado descreve a análise da amostra, com teste físico no Quest em separado.
- **Interação e dano.** Os ensaios no Chrome cobriram as duas conjurações, vida, queda e recomposição do boneco, queimadura, quebra e retorno de objetos, laços e colisões. No perfil Quest 3 emulado pelo IWER 2.8.0, foram ensaiados a entrada em WebXR, os controles e o disparo.
- **Locomoção.** O ensaio confirmou a velocidade de 1,0 m/s, o giro em passos de 30°, a redução da vinheta ao parar contra obstáculos e o retorno à origem. A percepção de conforto requer ensaio no visor.
- **Painel, microfone e casas.** O painel integrado foi aprovado no Chrome e em WebXR emulado. Foram verificados a escolha inicial da mão, as seis abas, os cliques com o gatilho, o arraste pelo Grip e a escolha da casa após recarregar. O seletor paginou seis entradas simuladas. O nível de áudio e o diagnóstico de reconhecimento foram conferidos com entradas e reconhecimento simulados.
- **Som.** O ensaio de som e a regressão comum passaram no Chrome. Foram verificados gatilhos, fontes HRTF e encerramento dos sons. Seis cliques nas abas do painel produziram seis sons. Timbre percebido, mixagem e direção sonora dependem de escuta.

[Suíte de ensaios](../testes-locais/) · [Roteiro no Quest](../testes-locais/roteiro-quest-entrega-03.md)

### 7.2. Resultados no Quest físico

No ensaio de 3 de dezembro de 2026, no Meta Quest 3, a movimentação e os feitiços funcionaram. A velocidade de deslocamento da versão ensaiada causou desconforto. A confirmação vocal não funcionou naquela sessão. A causa da indisponibilidade do microfone ficou por verificar.

O novo ensaio no Quest deve avaliar o conforto a 1,0 m/s, confirmar os controles e as duas conjurações, validar a permissão e o reconhecimento com o microfone físico, aferir a legibilidade e a ergonomia do arraste no painel e verificar a direção e o equilíbrio dos sons.

## 8. Entrega 04 e registro da Semana 4

A versão da Entrega 04 constitui o *vertical slice* do campo de treino. O tutorial passou da janela flutuante para o grimório, com 13 passos, e a varinha passou a aguardar o jogador em um pedestal. Atrás do pátio, a mini ponte, fechada por um portão durante o tutorial, leva à prova de combos contra o espantalho inimigo. Também foram incorporados a corrida, o *Aparato* no botão A, o *Protego* com bloqueio perfeito e Estupefaça, a estação com o espantalho atirador, as reações dos dois espantalhos aos feitiços, a troca de botões no painel e o pano da tribuna com as cores da casa escolhida. [Apresentação da Semana 4](Pitchs/hpb-pitch-semana-4.html)

### 8.1. Resultados no computador

Na revisão `ba22cf0` da `develop`, os nove ensaios da Entrega 04 passaram no Windows com Chrome, em modo de mesa e no perfil Meta Quest 3 emulado pelo IWER 2.8.0. A verificação abrangeu os pontos a seguir.

- **Tutorial.** Os 13 passos foram concluídos na ordem, apenas com a ação real. A varinha ficou ausente até a coleta no pedestal, um feitiço foi liberado por vez e as páginas permaneceram bloqueadas. Pular liberou todos os recursos e refazer recomeçou do primeiro passo. O desenho em VR foi verificado com as duas mãos.
- **Prova de combos e placar.** Foram verificados o início pela marca, as rodadas de 2, 3 e 4 feitiços sem repetição, as posições perto e longe, o gesto não reconhecido, o feitiço errado, o erro de mira, os acertos simples e completos, o cancelamento ao sair da área e os limites da locomoção na ponte e na área. O placar contou tentativas, acertos, precisão e conjurações por rodada e no total. Cinco provas seguidas por **Jogar de novo** dispensaram a recarga da página.
- **Protego.** Passaram o impacto sem escudo, o bloqueio parcial, a expiração em 1 s, a recarga, o bloqueio perfeito com Estupefaça, dois bloqueios perfeitos seguidos, a trava contra apertos repetidos e o espantalho atirador, inclusive sem o modelo carregado.
- **Controles.** Foram verificados a corrida, o *Aparato* para trás, para a frente, para os lados e na diagonal, a recarga, a parada em limites e obstáculos, o menu pelo ☰ e pelo analógico direito, o *Protego* no X e o diagnóstico. A troca de botões passou na captura, na troca entre ações, na persistência, na restauração do padrão e no armazenamento indisponível, com a varinha em cada mão.
- **Espantalhos.** Nos dois espantalhos, cada feitiço produziu a reação visível e a volta à pose. O impacto apareceu no espantalho da prova com os oito feitiços no modo de mesa e com os seis de acerto direto em WebXR emulado, com o jogador girado em quatro direções.
- **Traçado após girar.** O reconhecimento do traço em VR acompanhou o giro do jogador pelo analógico a 0°, 90°, 180° e 270°.

[Suíte de ensaios](../testes-locais/) · [Roteiro no Quest](../testes-locais/roteiro-quest-entrega-04.md)

### 8.2. Resultados no Quest físico

O playtest cruzado previsto com participantes externos foi substituído pelo teste no Meta Quest 3 com o professor da disciplina, em 10/12/2026. A versão testada ainda não incluía a prova de combos. O conforto foi avaliado em 4 de 5, sem relato de enjoo. As observações dessa sessão orientaram as mudanças da entrega:

| Observação no teste | Resposta na Entrega 04 |
| --- | --- |
| As instruções da janela flutuante do tutorial não eram seguidas nem enxergadas. | O tutorial passou para o grimório, mais guiado e com um passo por vez. |
| O painel abria abaixo do piso ao entrar em VR. | O painel passou a abrir depois da primeira pose rastreada da cabeça. |
| O laser do painel permanecia visível após o fechamento. | O laser passou a ser ocultado junto com o painel. |
| A ponte levava a uma área vazia, com barreira invisível. | A área recebeu a prova de combos, e o portão passou a fechar a ponte até o fim do tutorial. |
| O pano verde atrás dos estandartes não acompanhava a casa escolhida. | O pano da tribuna passou a receber as cores da casa. A correção foi verificada no computador; a verificação no Quest está pendente. |
| O treino de *Protego* usava um cristal como atacante. | O cristal foi substituído pelo espantalho atirador, do mesmo modelo do oponente da prova. |
| A barra de nível do microfone respondia, mas a confirmação vocal não ocorria. | A conjuração simples continuou disponível. A confirmação vocal no Quest permanece em investigação. |

Além dessas respostas, a varinha passou a aguardar no pedestal, de modo que o movimento e o grimório sejam aprendidos antes dos feitiços.

No ensaio de 11/12/2026 no Quest, depois de girar o jogador pelo analógico, o traço deixava de ser reconhecido. A falha foi corrigida, coberta pelo ensaio de traçado após girar e testada no visor. Em seguida, o fluxo completo, do tutorial ao resultado da prova de combos, foi aprovado no dispositivo.

Seguem pendentes no visor a confirmação vocal, a ampliação e a revisão da qualidade da arena e a revisão dos efeitos de *Confringo*, *Diffindo* e *Crucio*.

### Pontuação da prova

A pontuação é a soma de três parcelas inteiras, com limite total de 100.000 pontos.

| Parcela | Cálculo |
| --- | --- |
| Velocidade | Cada passo concluído rende `máx(0, 2000 − arred(100 × segundos do passo))`. A soma tem teto de 60.000 pontos. |
| Precisão | `arred(10000 × acertos / tentativas)`, ou zero quando não há tentativas. |
| Conjurações completas | 1.000 pontos por acerto completo, até 30.000 pontos. |

O relógio de cada passo começa no início da rodada ou no acerto anterior. Uma tentativa incorreta consome tempo e reduz a precisão. Cada identificador de disparo conta uma vez. A confirmação tardia da voz promove o acerto simples a completo e atualiza o resultado. O arredondamento usa o inteiro mais próximo, com metades arredondadas para cima.

Por exemplo, três acertos em quatro tentativas, após 2, 4 e 3 segundos, com uma conjuração completa, rendem 5.100 pontos de velocidade, 7.500 de precisão e 1.000 de conjuração, totalizando **13.600 pontos**. O tempo das rodadas soma 9 segundos, mesmo que haja uma pausa entre elas.

O placar ordena por maior pontuação, menor tempo, maior número de acertos e maior número de conjurações completas, nessa ordem. O tempo oficial soma apenas as durações das rodadas, arredondado ao centésimo de segundo e limitado ao intervalo de 5 a 3.600 segundos.

#### Placar global

Cada resultado é gravado no armazenamento local do navegador e enviado ao placar global, uma tabela do Supabase. O script [`supabase-placar.sql`](supabase-placar.sql) cria essa tabela e aplica as regras abaixo.

- **Acesso:** o jogo usa apenas a chave pública (*publishable*). O papel anônimo pode ler e inserir, mas não pode alterar nem apagar registros.
- **Validação no banco:** as iniciais seguem o padrão `^[A-Z]{3}$`. A pontuação vai de 0 a 100.000, o tempo de 5 a 3.600 s e os acertos de 0 a 100. As conjurações completas não passam do número de acertos. A data do registro é a do servidor.
- **Falha na rede:** se o envio ao placar global falhar, o registro continua salvo no aparelho.
- **Ensaios locais:** em `localhost` e `127.0.0.1`, o placar global fica desligado, a menos que a URL tenha `?placar=remoto`. Assim, os ensaios não gravam registros reais.

O quadro fixo junto à marca da prova exibe até cinco linhas por vez, com a posição, as iniciais, os pontos, o tempo, os acertos e as conjurações completas. Em VR, o eixo vertical do analógico direito percorre até 200 registros quando o jogador olha para o quadro e nenhuma tela modal está aberta. A faixa de posições e as setas indicam a continuação da lista. A tela de iniciais, após salvar, também permite percorrer o placar dentro de sua moldura.

A pontuação só fica travada na tela de iniciais na primeira vez em que a prova é concluída. Se a voz confirmar a conjuração depois, a pontuação é atualizada, mas a tela de iniciais não reabre e o jogador não volta a ser travado.

## Conclusão

A Entrega 02 verificou a separação entre desenho e disparo, a direção da varinha e a interrupção das magias no primeiro contato. A Entrega 03 ampliou o campo de treino para oito feitiços, cada um com duas formas de conjuração, e acrescentou vida, objetos e retorno audiovisual. A Entrega 04 reuniu o tutorial no grimório, a defesa com *Protego* e Estupefaça e a prova de combos contra o espantalho, aprovados em fluxo completo no Quest físico. A próxima verificação no visor deve confirmar a voz e avaliar a arena ampliada e os efeitos revisados.
