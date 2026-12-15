# Tutorial Prático, Prova de Combos, Placa Diegética e Resultado — Entrega 04

## Introdução

Este documento especifica o fluxo ponta a ponta do *vertical slice* da Entrega 04 do **Harry Potter Battlegrounds**, tendo *Hogwarts Legacy* como referência visual e de clareza de interface. A especificação cobre o tutorial prático ao vivo em jogo livre no pátio, a travessia pela mini ponte traseira (`+Z`) até a área da prova, a prova cronometrada de combos contra o espantalho inimigo parado (em posições perto e longe), a placa flutuante de instrução com retorno imediato (`✓` / `✗`) e a tela de resultado final.

Os requisitos preservam o corredor de mira do pátio ([GDD, seção 1.5](gdd.md#15-planta-corte-e-calibração)), reutilizam os oito feitiços oficiais do grimório e mantêm a identidade visual de pergaminho, verde-ardósia e latão já consolidada no painel flutuante e no livro.

### Itens fora do escopo desta entrega

- **Cancelado:** alcance variável por tempo de carga (*charge*).
- **Backlog:** duelo com revide do inimigo, seleção de níveis de dificuldade e movimentação autônoma de NPC.
- **Fora da prova:** *Glacius* e *Depulso* permanecem apenas em caráter provisório no código e não entram nas rodadas da prova enquanto não houver traçados definitivos aprovados.
- **Áudio:** nenhum som é criado ou substituído nesta especificação; os componentes apenas expõem ganchos de eventos para os arquivos sonoros escolhidos pelo responsável do projeto.

---

## 1. Fluxo ponta a ponta e máquina de estados

A experiência encadeia quatro momentos contínuos, sem transições forçadas entre o treino e a prova:

1. **Pátio e tutorial prático ao vivo (entrada):** o jogador nasce na origem `(0, 0, 0)` com o boneco de palha à frente (`Z = -4,00 m`). Após a escolha de mão em VR, o tutorial ensina todas as funcionalidades uma por vez e encerra em **jogo livre**, sem deslocar nem empurrar o jogador para outro local. O tutorial pode ser pulado a qualquer momento e refeito pelo menu flutuante.
2. **Mini ponte (`+Z`) até a área da prova:** atrás do ponto inicial (lado `+Z`), uma ponte curta no mesmo nível do pátio (`Y = 0`, sem vão, sem altura e sem rio) conecta o pátio à área da prova, modelada separadamente em `area-prova.glb` conforme as cotas da [seção 1.5 do GDD](gdd.md#15-planta-corte-e-calibração).
3. **Área da prova e prova de combos:** após atravessar a ponte, o jogador encontra a marca/pedestal de início no chão e o **espantalho inimigo** (`src/assets/models/boneco-inimigo.glb`) parado (sem revide). Ao acionar o início na marca, executa três rodadas cronometradas de 2, 3 e 4 feitiços com a placa flutuante exibindo o feitiço pedido, o desenho do gesto e o retorno imediato (`✓` / `✗`), alternando o espantalho **entre rodadas** nas posições **perto (~4,0 m)** e **longe (~7,5 m)**.
4. **Tela de resultado:** apresenta tempo total, precisão (`acertos / tentativas`), contagem de conjurações simples e completas, e botão para jogar novamente sem recarregar a página.

```mermaid
stateDiagram-v2
    [*] --> Entrada
    Entrada --> Tutorial : Início automático (após escolha de mão em VR)
    Tutorial --> JogoLivre : 10 etapas concluídas ou pular
    JogoLivre --> Tutorial : Refazer tutorial pelo menu
    JogoLivre --> ProvaCombos : Acionar marca/pedestal na área da prova
    ProvaCombos --> Resultado : 3 rodadas concluídas (2, 3 e 4 feitiços)
    Resultado --> ProvaCombos : Jogar novamente (sem recarregar)
    Resultado --> JogoLivre : Voltar ao pátio livre
```

### Regras gerais de transição e rejogabilidade

- **Sem condução forçada:** ao encerrar o tutorial, o jogador permanece livre no pátio para treinar, folhear o grimório ou caminhar até a mini ponte quando desejar.
- **Pausa justa em VR:** durante `ProvaCombos`, a perda de rastreamento do controle físico pausa o cronômetro até a retomada da pose.
- **Critério de aceite — 5 execuções seguidas sem recarregar:** o fluxo da prova e o botão `"Jogar novamente"` devem restaurar integralmente cronômetro, acertos, tentativas, contagem de conjurações simples/completas, sequência de rodadas, posição inicial do espantalho (~4 m) e estados residuais dos feitiços, operando **cinco vezes consecutivas sem recarregar a página** (além de sustentar cinco lançamentos consecutivos estáveis no núcleo de conjuração).

---

## 2. Mapeamento de controles (Meta Quest 3 e computador)

Os controles abaixo refletem exatamente o mapeamento implementado em `entrada-controles.js`, `locomocao-jogador.js` e `escudo-protego.js`:

| Ação | Controle no Meta Quest 3 | Teclado / mouse no computador | Parâmetros operacionais |
| --- | --- | --- | --- |
| Andar | Analógico esquerdo | `W`, `A`, `S`, `D` | Velocidade base `1,0 m/s`, rampa de `250 ms` e vinheta de conforto. |
| Girar | Analógico direito | Arrastar mouse | Giro discreto em passos de `30°` no Quest (sem vinheta no giro isolado). |
| **Correr** | Clique no analógico esquerdo (`L3`) | `Shift` (segurar) | Eleva a velocidade de `1,0 m/s` para `1,5 m/s` (emite `corrida { ativa }`; encerra após `0,3 s` parado). |
| **Aparato (*dash*)** | Botão `Y` (uso exclusivo) | `R` (direção via `WASD`) | Deslocamento rápido de `2,0 m` em `0,15 s`, recarga de `1,0 s`, vinheta `0,95`; sem direção ativa, recua para trás. Respeita limites e obstáculos. |
| Abrir / fechar menu | Botão `☰` esquerdo (alternativa: clique no analógico direito `R3`) | `M` | Emite `controle-menu`; não compartilha função com o botão `Y`. |
| **Protego** | Botão `X` (segurar) | `F` (segurar) | Barreira de raio `0,90 m`, duração máxima `1,0 s`, recarga `1,0 s`, janela perfeita `0,20 s` (`parry`). Fora do traçado e da voz. |
| Folhear grimório | Gatilho (avançar) / Grip (voltar) na mão do livro | `E` / `Q` (`G` oculta) | Independente do feitiço preparado na varinha. |
| Desenhar e lançar feitiço | Segurar gatilho + desenhar + soltar; disparar no Grip ou toque curto no gatilho | Botão direito (arrastar) + `Espaço` ou clique direito | Confirmação vocal opcional promove o disparo de **simples** para **completo**. |

---

## 3. Roteiro do tutorial prático ao vivo (10 etapas)

O tutorial foi redigido para participantes externos que **nunca utilizaram a experiência antes** (inclusive em sessões de *playtest* cruzado sem instrução prévia fora do visor). Cada etapa apresenta uma instrução principal direta, uma linha de apoio com o botão exato (ou página do grimório) e avança **somente quando o jogador realiza a ação**.

Nas etapas de conjuração, a linha de apoio espelha o estado imediato da varinha (`"Desenhando…"` → `"Feitiço pronto — mire e aperte Grip"` → `"Disparado!"`), deixando evidente o momento de carga e o momento de disparo. Ao concluir cada etapa, a faixa pisca em verde `#34c97b` por `0,6 s`, mostra `"Concluído!"` e avança automaticamente após `1,0 s`.

| Etapa | Funcionalidade | Instrução principal no HUD | Dica de apoio para iniciantes | Sinalização no ambiente | Critério de conclusão verificável |
| --- | --- | --- | --- | --- | --- |
| **1 / 10** | Andar | `1/10 · Caminhe até o anel dourado no piso` | `Quest: analógico esquerdo · PC: teclas W A S D` | Anel de latão `#efbf71` no piso em `(0,00 ; 0,012 ; -1,80)`, `Ø 1,10 m` | Deslocamento efetivo `≥ 1,2 m` e entrada no anel. |
| **2 / 10** | Girar | `2/10 · Gire a visão para os lados` | `Quest: analógico direito (30°) · PC: arraste o mouse` | Setas discretas à esquerda/direita na faixa do HUD | Ao menos um giro em passo de `30°` (ou rotação horizontal `≥ 25°` no PC). |
| **3 / 10** | Correr | `3/10 · Corra enquanto caminha pelo pátio` | `Quest: clique no analógico esq. (L3) · PC: segure Shift` | Pulso breve na borda do HUD durante velocidade `1,5 m/s` | Evento `corrida` com `ativa === true` mantido em movimento por `≥ 0,5 s`. |
| **4 / 10** | Aparato (*dash*) | `4/10 · Faça um impulso rápido até o anel lateral` | `Quest: analógico esq. + Y · PC: WASD + R` | Anel no piso a `2,0 m` ao lado do jogador (`+X`), dentro dos limites | Evento `dash-fim` com `distancia ≥ 1,2 m` (usa `dash-fim`, pois `controle-dash` também é emitido quando recusado). |
| **5 / 10** | Menu flutuante | `5/10 · Abra o menu e feche para continuar` | `Quest: botão ☰ esq. (ou clique R3) · PC: tecla M` | Destaque do rótulo do botão na linha de apoio | Acionamento via `controle-menu` produzindo `menu-aberto` seguido de `menu-fechado`. |
| **6 / 10** | Grimório diegético | `6/10 · Olhe para o grimório e vire uma página` | `Mão do livro: gatilho avança, Grip volta · PC: E / Q` | Pulso dourado `#efbf71` na borda do grimório | Troca válida de ao menos uma página do grimório. |
| **7 / 10** | Traçar e lançar feitiço | `7/10 · Desenhe um feitiço e acerte o boneco` | `Segure gatilho, desenhe (ex.: pág. 4) e aperte Grip` | Chevron `#efbf71` acima da barra de vida do boneco (`Y = 2,35 m`) | Sequência `tracado-iniciado` → `feitico-reconhecido` → `feitico-disparado` seguida de `feitico-acerto` no `#training-dummy`. |
| **8 / 10** | Conjuração completa (voz) | `8/10 · Conjure dizendo o nome do feitiço` | `Fale o nome após desenhar (ex.: "Expelliarmus")` | Realce no `#voz-icone` (canto inferior direito) | Evento `feitico-conjuracao` com `conjuracao === 'completa'`. **Fallback obrigatório:** se voz estiver `indisponivel` (ou após `12 s`), exibe ação `Avançar sem microfone`. |
| **9 / 10** | Protego | `9/10 · Ative o escudo Protego` | `Quest: segure X · PC: segure F (duração 1 s)` | Destaque no anel de recarga do *Protego* | Evento `protego-ativado` confirmado na cena (e, se houver disparo de treino opcional, aceita também `protego-bloqueio`). |
| **10 / 10** | Objetos (*Accio* / *Wingardium*) | `10/10 · Mova um objeto com Accio ou Leviosa` | `Accio (pág. 6) puxa · Wingardium Leviosa (pág. 5) ergue` | Chevron `#efbf71` sobre o caixote/balde mais próximo nas alas | Laço ou arremesso válido sobre uma entidade `.objeto-lancavel` com `accio` ou `wingardium-leviosa`. |

### Encerramento do tutorial em jogo livre

- Ao completar a etapa `10 / 10`, a faixa exibe `"Tutorial concluído! Explore o pátio ou atravesse a ponte atrás de você para a prova."` por `4,0 s` e desaparece.
- O painel flutuante (`#vr-menu`) oferece em qualquer momento os botões **`Pular tutorial`** (enquanto ativo) e **`Refazer tutorial`** (em jogo livre).

---

## 4. Prova de combos na área da prova

### Geometria funcional (ponte e distâncias perto / longe)

A mini ponte traseira (`X ∈ [-1,10 ; +1,10]`, `Z ∈ [+5,20 ; +8,70]`, `Y = 0,00 m`) conduz à área da prova (`X ∈ [-3,50 ; +3,50]`, `Z ∈ [+8,70 ; +20,20]`), onde os pontos fixos acompanham integralmente as cotas da [seção 1.5 do GDD](gdd.md#15-planta-corte-e-calibração):

- **Marca / pedestal de início no chão:** posicionada em `(0,00 ; 0,00 ; +10,00)`, disco raso em latão (`Ø 1,20 m` em `Y = +0,012 m`, raio de ativação `0,65 m`) com o jogador voltado para `+Z` e indicação visual `"Iniciar prova"`. Pisar na marca e acionar o gatilho (ou botão dedicado no pedestal) inicia o cronômetro e exibe a placa da prova.
- **Espantalho inimigo (`boneco-inimigo.glb`, `rotation="0 180 0"`) parado:** permanece imóvel e **não revida** nesta entrega. O espantalho muda de posição **somente entre rodadas** (nunca entre passos da mesma rodada), alternando entre duas distâncias fixas em linha de tiro livre diante da marca:
  - **Posição perto (`4,00 m` da marca):** `(0,00 ; 0,00 ; +14,00)`.
  - **Posição longe (`7,50 m` da marca):** `(0,00 ; 0,00 ; +17,50)` (limite escolhido para permanecer dentro do alcance de `8,00 m` do *Accio* simples, garantindo que a prova nunca dependa do reconhecimento de voz, com folga de `2,20 m` até o limite caminhável sul em `Z = +19,70 m`).
- **Objeto lançável junto à marca de início:** um **caixote (`caixote.glb`) ou balde (`balde.glb`)** posicionado em `(+1,60 ; 0,00 ; +11,20)` (exatamente `2,00 m` da marca, à esquerda do jogador olhando para `+Z`, fora do corredor central livre `X ∈ [-1,25 ; +1,25]`) permite executar o combo de *Wingardium Leviosa* — levantar o objeto perto da marca e arremessá-lo contra o espantalho — sem precisar retornar ao pátio principal.

### Universo de feitiços e estrutura das 3 rodadas

A prova utiliza exclusivamente os **oito feitiços oficiais** do grimório (`1 / 8` a `8 / 8`): *Levioso*, *Bombarda*, *Crucio*, *Expelliarmus*, *Wingardium Leviosa*, *Accio*, *Confringo* e *Diffindo*.

| Rodada | Quantidade de feitiços | Posição fixa do espantalho na rodada | Propósito de verificação |
| --- | :---: | --- | --- |
| **Rodada 1** | `2 feitiços` | **Perto (~4,0 m)** | Aquecimento, leitura da placa e confirmação de direção a curta distância. |
| **Rodada 2** | `3 feitiços` | **Longe (~7,5 m)** | Precisão de mira a longa distância (*lançar longe de propósito*) preservando alcance do *Accio* simples (`≤ 8,0 m`). |
| **Rodada 3** | `4 feitiços` | **Perto (~4,0 m)** *(posição fixa durante toda a rodada; a mudança ocorre apenas na transição entre rodadas)* | Ritmo de sequência longa após retornar à distância curta, sem reposicionamento no meio da rodada. |

> **Nota sobre sequência:** em cada rodada, os feitiços são sorteados sem repetição consecutiva (ou retirados de listas balanceadas dos 8 feitiços), mantendo o espantalho imóvel durante todos os passos da rodada e mudando de posição apenas entre rodadas.

### Regras de validação por feitiço, acertos e tentativas

O passo atual **só conta e avança quando o feitiço pedido cumpre integralmente o critério da sua categoria** sobre o espantalho inimigo:

| Categoria | Feitiços | Condição obrigatória para contar como acerto | O que não conta |
| --- | --- | --- | --- |
| **Acerto direto (6 feitiços)** | *Levioso*, *Bombarda*, *Expelliarmus*, *Crucio*, *Confringo*, *Diffindo* | O feitiço pedido atinge diretamente o espantalho inimigo (`feitico-acerto`). | Feitiço diferente do pedido ou disparo que acerta piso/muro/ar. |
| **Puxada efetiva (1 feitiço)** | *Accio* | O jogador laça e executa a **puxada efetiva** do espantalho inimigo (`accio-puxada`). | Apenas prender o laço no espantalho sem efetuar a puxada, ou puxar outro objeto. |
| **Combo com objeto (1 feitiço)** | *Wingardium Leviosa* | O jogador levanta um **caixote ou balde** próximo à marca e o arremessa contra o espantalho; conta somente quando o objeto arremessado acerta o espantalho (`objeto-impacto`). | Apenas levitar o objeto sem acertar o espantalho, ou lançar contra o cenário. |

- **Registro simples × completo:** cada acerto válido é classificado como **simples** (somente gesto) ou **completo** (gesto + confirmação vocal dentro da janela de escuta). A classificação aparece imediatamente no feedback `✓` e é totalizada na tela de resultado.
- **Contagem de tentativas falhas (sem avançar o passo):**
  1. **Feitiço errado:** o jogador desenha e dispara (ou acerta o espantalho com) um feitiço diferente do pedido → `+1` tentativa falha, exibe `✗` informando qual feitiço foi reconhecido.
  2. **Erro de mira ou combo incompleto:** o jogador dispara o feitiço certo sem atingir o espantalho, arremessa o objeto para fora do espantalho no combo de *Wingardium Leviosa*, ou encerra o laço de *Accio* sem efetuar a puxada → `+1` tentativa falha, exibe `✗` indicando o erro.
  3. **Gesto não reconhecido (`feitico-falhou`):** o traçado é rejeitado pelo reconhecedor → `+1` tentativa falha, exibe `✗` orientando a seguir o desenho da placa.
- **Precisão (%):**

  $$\text{Precisão} = \begin{cases} 100\%, & \text{se tentativas} = 0 \\ \text{arredondar}\!\left(\dfrac{\text{acertos}}{\text{tentativas}} \times 100\right)\%, & \text{se tentativas} > 0 \end{cases}$$

---

## 5. Especificação visual do HUD, da placa da prova e da tela de resultado

### Paleta e regras de renderização

Todos os elementos mantêm a identidade visual consolidada em `menu-painel.js` e `alvo-boneco.js`:

- **Fundo escuro periférico:** `#1a302f` (opacidade `0,90`), moldura em latão `#c99e52` / `#efbf71`, texto claro `#f8f4e6` e texto secundário `#d9c59b`.
- **Superfícies de leitura (pergaminho):** `#efe2c2`, cartão interno `#e6d5ae`, borda `#9b7a4a`, texto `#2b1d10`, destaque positivo `#1e5643`.
- **Feedback imediato:** acerto `#34c97b` (fundo `#1e5643`), erro `#e63946` (fundo `#7a1c24`), destaque de conjuração completa `#efbf71`.
- **Propriedades obrigatórias no A-Frame / Three.js:** `fog: false`, `toneMapped: false`, `depthWrite: false` quando aplicável, e `spell-ignore-raycast` em todo elemento de interface para nunca interceptar feitiços, laços ou o raio do painel.
- **Proteção do cone central de mira (`±12°`):** nenhum elemento de HUD ou placa pode invadir o cone central de `±12°` ao redor da linha de visão entre o jogador e o centro do alvo.

### Posicionamento espacial dos elementos

| Elemento | Ancoragem | Dimensão (m) | Posição / orientação (m) | Visibilidade | Conteúdo |
| --- | --- | --- | --- | --- | --- |
| **Faixa do tutorial (`#hud-tutorial`)** | Filho de `#head` | `0,56 × 0,135` | `0 ; +0,33 ; -1,15`, inclinação `-12°` em X (borda inferior em `+12,9°`, centro `+16,0°`, topo `+19,1°`) | `Tutorial` | Linha 1: instrução da etapa (`1/10` a `10/10`). Linha 2: dica de botão/página ou estado da varinha (`Desenhando…` / `Pronto — aperte Grip` / `Disparado!`). Linha 3: progresso (`10` pontos) e aviso `"Concluído!"`. |
| **Placa flutuante da prova (`#placa-prova`)** | Espaço do mundo (área da prova) | `1,10 × 0,68` (Canvas `1100 × 680 px`) | Fixa em `(-1,35 ; 1,75 ; +13,00)` (`3,00 m` à frente da marca em `+Z` e `1,35 m` à direita do jogador voltado para `+Z`, oposta ao caixote/balde em `X = +1,60`), voltada para a marca (`rotation="0 156 0"`; borda interna a `17,0°` do eixo central, `> 12°`; distância de leitura `3,29 m`) | `ProvaCombos` | Fica à distância constante de `3,29 m` do jogador tanto na rodada perto (`4,00 m`) quanto na rodada longe (`7,50 m`), preservando legibilidade uniforme sem jamais obstruir a mira até o espantalho. |
| **Indicador de voz (`#voz-icone`)** | Filho de `#head` (existente) | `0,05 × 0,05` | `+0,30 ; -0,24 ; -0,80` | Mantido sem alteração | Estados *ouvindo*, *confirmado* e *indisponível*. |
| **Anel de recarga do Protego** | Filho de `#head` (existente em `escudo-protego.js`) | Conforme componente | Abaixo do campo de visão | Mantido sem alteração | Progresso da recarga de `1,0 s` do *Protego*. |
| **Anéis e chevrons de guia no ambiente** | Espaço do mundo / filho do alvo | Anel tutorial `Ø 1,10` (marca início `Ø 1,20`), chevron `0,16 × 0,12` | Anel no piso (`Y = +0,012`); chevron `+0,35 m` acima da barra/objeto | `Tutorial` e marca de início da prova | Orientam o participante externo sem texto extra. |
| **Tela de resultado (`#painel-resultado`)** | Filho de `#player-rig` (mesma ergonomia do `#vr-menu`) | `0,96 × 0,60` (Canvas `1536 × 960 px`) | `0 ; 1,55 ; -1,20` (VR) / `-0,72` (PC), voltado para o jogador | `Resultado` | Acionado pelo gatilho apontado no Quest ou clique esquerdo no PC. Não abre simultaneamente ao `#vr-menu`. |

### Leiaute detalhado da Placa Flutuante da Prova (`#placa-prova`, `1100 × 680 px`)

A placa divide-se em três faixas horizontais bem separadas para leitura instantânea em VR:

1. **Cabeçalho (`1100 × 96 px`, fundo `#1a302f`, filete inferior latão `#c99e52`):**
   - Esquerda: `"RODADA 2 / 3 · LONGE (~7,5 m)"` (ou `"PERTO (~4,0 m)"`), em `#efbf71`, `32 px` negrito.
   - Centro: indicadores de passo da rodada em círculos (`●` concluído em `#34c97b`, `◉` atual em `#efbf71`, `○` pendente em `#6b5434`).
   - Direita: cronômetro `MM:SS` e precisão parcial (`"88%"`) em `#f8f4e6`, `34 px` tabular.
2. **Corpo principal (`1100 × 444 px`, fundo pergaminho `#efe2c2`):**
   - **Bloco esquerdo (`380 × 380 px`, margem `32 px`, fundo escuro `#1a302f`, borda latão `#c99e52`):** desenho do gesto do feitiço pedido, gerado pela mesma função `desenharTracado(pagina.pontos, pagina.cor)` de `grimorio.js` (círculo no início do traço e seta no fim, na cor oficial do feitiço), garantindo fidelidade absoluta com o grimório e o reconhecedor.
   - **Bloco direito (`624 × 380 px`):**
     - Rótulo superior discreto: `"FEITIÇO PEDIDO · PÁG. X / 8"` (`24 px`, `#6b5434`).
     - Nome do feitiço em destaque (`64 px` Georgia negrito, cor `TINTA_FEITICO[feitico]`).
     - Pronúncia em pt-BR (`34 px` itálico, `#6b5434`, ex.: `"ex-PÉ-li-AR-mus"`) para estimular a conjuração completa por voz.
     - Linha de ação curta (`28 px`, `#2b1d10`): `"Desenhe com o gatilho e acerte o espantalho"` (para *Accio*, `"Laçe e puxe o espantalho para trás"`; para *Wingardium Leviosa*, `"Levante um caixote ou balde e arremesse no espantalho"`).
     - Selo de estado da varinha (`26 px`): alterna em tempo real entre `"Aguardando traço"`, `"Desenhando…"` (`tracado-iniciado`) e `"Pronto: <Feitiço> — mire e aperte Grip"` (`feitico-reconhecido`).
3. **Faixa inferior de feedback (`1100 × 140 px`):**
   - **Estado em espera:** fundo `#e6d5ae`, texto `#5a4428`: `"Acerte o espantalho com o feitiço acima · Fale o nome para conjuração completa"`.
   - **Acerto (`✓`, exibido por `0,8 s` antes de avançar):** fundo `#1e5643`, borda `#34c97b`, ícone `✓` grande (`56 px` em `#34c97b`) + texto `#f8f4e6`:
     - Simples: `"✓ <Feitiço> — Acerto simples"`
     - Completa: `"✓ <Feitiço> — Conjuração completa (voz)"` (selo dourado `#efbf71`).
   - **Tentativa falha (`✗`, exibido por `1,6 s` ou até o próximo traçado):** fundo `#7a1c24`, borda `#e63946`, ícone `✗` grande (`56 px` em `#ff8592`) + motivo objetivo em `#f8f4e6`:
     - Feitiço errado: `"✗ Reconhecido: <OutroFeitiço> — pedido: <FeitiçoPedido>"`
     - Erro de mira: `"✗ Disparo fora do alvo — mire no peito do espantalho"`
     - Gesto inválido: `"✗ Gesto não reconhecido — siga o traço à esquerda"`

### Leiaute da Tela de Resultado (`#painel-resultado`, `1536 × 960 px`)

- **Cabeçalho (`1536 × 132 px`, fundo `#1a302f`, moldura latão `#c99e52`):** título `"Prova de Combos Concluída"` em `#f8f4e6` + nome/brasão da casa selecionada.
- **Grade principal 2 × 2 (cartões `#e6d5ae` com borda `#9b7a4a` sobre fundo `#efe2c2`):**
  1. **Tempo total:** valor grande `MM:SS.d` (`68 px`) + subtítulo `"3 rodadas (9 feitiços)"`.
  2. **Precisão:** valor grande `XX%` (`68 px`, cor semântica `#1e5643` ≥ 75%, `#a06c00` 50–74%, `#9c2f2f` < 50%) + subtítulo `"(acertos / tentativas)"`.
  3. **Simples × Completas:** contagem explícita `"Simples: X  ·  Completas (voz): Y"` + barra horizontal dupla comparando a proporção de conjurações completas (`#c99e52`) sobre o total de acertos.
  4. **Alcance validado:** selos de conclusão `"Perto (~4,0 m): ✓"` e `"Longe (~7,5 m): ✓"`, confirmando o cumprimento das duas distâncias na rodada.
- **Rodapé de ações (`2` botões centrais amplos, `h = 84 px`):**
  - **`"Jogar novamente"`** (primário, `#1e5643`, texto `#f8f4e6`): reinicia a prova instantaneamente na marca de início **sem recarregar a página**.
  - **`"Voltar ao pátio livre"`** (secundário, `#c99e52`, texto `#2b1d10`): fecha a tela de resultado e libera o ambiente.

---

## 6. Contratos de eventos, ganchos de áudio e verificação

### Eventos na cena (`<a-scene>`)

| Grupo | Evento na cena | Payload mínimo | Uso na especificação |
| --- | --- | --- | --- |
| Controles | `controle-menu` | `{ origem }` | Conclui etapa 5 do tutorial e impede abertura simultânea de `#vr-menu` e `#painel-resultado`. |
| Controles | `controle-dash` | `{ direcao, origem }` | Solicita o impulso de *Aparato* (pode ser recusado em recarga; não conclui sozinho a etapa 4). |
| Controles | `dash-fim` | `{ distancia }` | Conclui a etapa 4 do tutorial quando `distancia ≥ 1,2 m`. |
| Controles | `corrida` | `{ ativa, origem }` | Conclui a etapa 3 do tutorial quando `ativa === true` em movimento. |
| Controles | `protego-inicio` / `protego-fim` | `{ origem }` | Encaminham o botão `X` / `F` ao componente `escudo-protego`. |
| Defesa | `protego-ativado` / `protego-desativado` | `{ origem }` / `{ duracao, motivo }` | Conclui a etapa 9 do tutorial ao ativar a barreira. |
| Defesa | `protego-bloqueio` / `protego-recarga` | `{ perfeito, reducao }` / `{ duracao }` | Mantidos ativos no núcleo de defesa para treino livre e expansão futura. |
| Feitiços | `tracado-iniciado` | `{}` | Atualiza estado da varinha na faixa do tutorial e na placa para `"Desenhando…"`. |
| Feitiços | `feitico-reconhecido` | `{ feitico }` | Atualiza estado da varinha para `"Pronto: <Feitiço> — mire e aperte Grip"`. |
| Feitiços | `feitico-falhou` | `{}` | Registra tentativa falha na prova e exibe `✗ Gesto não reconhecido` na placa. |
| Feitiços | `feitico-disparado` | `{ feitico, disparo }` | Registra tentativa na prova e confirma `"Disparado!"`; sem acerto posterior, marca erro de mira. |
| Feitiços | `feitico-acerto` | `{ feitico, disparo, alvo }` | Conclui etapa 7 do tutorial e valida o passo da prova para os 6 feitiços de acerto direto quando `feitico === pedido` e `alvo === espantalho`. |
| Feitiços | `accio-puxada` | `{ conjuracao, destino }` | Emitido no espantalho ao executar a puxada efetiva de *Accio*; valida o passo quando o pedido é `accio` (apenas prender o laço não valida). |
| Feitiços | `objeto-impacto` | `{ objeto, dano, conjuracao }` | Emitido no espantalho quando atingido por caixote ou balde arremessado; valida o passo de combo quando o pedido é `wingardium-leviosa`. |
| Feitiços | `feitico-conjuracao` | `{ feitico, conjuracao }` | Conclui etapa 8 do tutorial e classifica o acerto da prova como `simples` ou `completa`. |
| Fluxo | `desafio-estado` | `{ estado }` | Alterna visibilidade entre `Tutorial`, `JogoLivre`, `ProvaCombos` e `Resultado`. |
| Fluxo | `desafio-etapa` | `{ fase, rodada?, distancia?, indice, total, feitico?, texto?, dica?, concluida?, resultadoTentativa?, reconhecido?, tempoSeg?, acertos?, tentativas? }` | Atualiza `#hud-tutorial` ou `#placa-prova` (incluindo feedback `✓`/`✗` e posição perto/longe do espantalho). |
| Fluxo | `desafio-fim` | `{ tempoSeg, acertos, tentativas, precisao, simples, completas, rodadas }` | Renderiza e abre `#painel-resultado`. |

### Reserva de ganchos de áudio

Nenhum som novo é sintetizado ou substituído por esta especificação. Os componentes devem manter ganchos de eventos prontos para receber os arquivos sonoros escolhidos pelo responsável do projeto nos seguintes pontos:

- `controle-dash` / `dash-fim` (*Aparato*) e `corrida`
- `protego-ativado`, `protego-desativado`, `protego-bloqueio` e `estupefaca-disparado`
- `desafio-etapa` (avanço de etapa no tutorial, acerto `✓` e tentativa falha `✗` na placa da prova) e `desafio-fim`

### Critérios de verificação e aceite (incluindo *playtest* cruzado)

1. **Computador (Chrome):**
   - Percorrer as 10 etapas do tutorial prático (incluindo fallback de microfone indisponível) e confirmar encerramento em jogo livre, além de testar `Pular tutorial` e `Refazer tutorial` pelo menu.
   - Atravessar a mini ponte (`+Z`), acionar a marca de início na área da prova e concluir as 3 rodadas (2, 3 e 4 feitiços, utilizando apenas os 8 feitiços oficiais), validando acerto direto nos 6 feitiços, puxada efetiva em *Accio* (laço sem puxada não avança), combo com caixote/balde em *Wingardium Leviosa*, feedback `✓` (simples e completo), feedback `✗` (feitiço errado, erro de mira e gesto inválido) e mudança do espantalho **entre rodadas** nas posições perto (`~4,0 m`) e longe (`~7,5 m`).
   - Executar **5 vezes seguidas sem recarregar a página** (tanto cinco lançamentos consecutivos quanto cinco reinícios pelo botão `"Jogar novamente"`) sem erros de console nem acúmulo de estado.
2. **WebXR emulado (IWER, perfil Meta Quest 3):**
   - Verificar que `#hud-tutorial` (borda inferior em `+12,9°`) e `#placa-prova` (borda interna em `17,0°` a `3,29 m`, em `(-1,35 ; 1,75 ; +13,00)`) não invadem o cone central de mira de `±12°` nem interceptam disparos (`spell-ignore-raycast`).
   - Confirmar leitura clara dos gestos na placa em ambas as distâncias do espantalho (`~4,0 m` e `~7,5 m`) e acionamento da tela de resultado pelo gatilho.
3. **Meta Quest 3 físico e *playtest* cruzado com participantes externos:**
   - Um participante externo joga o fluxo inteiro (tutorial → ponte → prova de combos → resultado) sem explicação verbal prévia.
   - **Checklist de aceite:** na maioria das tentativas o lançamento segue a direção pretendida; o participante lança **perto (~4,0 m) e longe (~7,5 m) de propósito** (com alcance válido de *Accio* simples); percebe com clareza quando está carregando o gesto e quando disparou; executa **5 vezes seguidas sem recarregar a página**.
   - **Registro de *playtest* cruzado:** o observador anota onde o participante trava, erra ou desiste; o facilitador cronometra a rodada, conduz as perguntas finais e registra a **nota de conforto de 1 a 5**. Após ajustes, o ensaio é repetido com um segundo participante externo, documentando o que foi observado e o que mudou.
