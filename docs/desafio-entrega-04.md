# Tutorial Prático, Desafio Cronometrado, Duelo PvE e HUD — Entrega 04

## Introdução

Este documento especifica a experiência de ponta a ponta do *vertical slice* da Entrega 04 do **Harry Potter Battlegrounds**, tendo *Hogwarts Legacy* como referência principal de ritmo de combate, leitura defensiva e clareza de interface. A especificação cobre o roteiro do tutorial prático ao vivo, a sequência do teste de combos com tempo e precisão, o duelo contra o boneco inimigo com seleção de dificuldade, o mapeamento de controles, o desenho ergonômico do HUD diegético e a tela de resultado final.

Os requisitos aqui descritos preservam o corredor de mira do campo de treino ([GDD, seção 1.5](gdd.md#15-planta-corte-e-calibração)), mantêm a identidade visual de pergaminho, verde-ardósia e latão já adotada no painel flutuante e no grimório, e operam sobre a base técnica existente em A-Frame 1.8.0.

---

## 1. Fluxo ponta a ponta e máquina de estados

A experiência integra quatro etapas encadeadas sob uma moldura leve de avaliação prática no campo de treino da casa selecionada, sem enredo paralelo ou diálogos extensos:

1. **Tutorial prático ao vivo:** aprendizado por execução guiada, uma ação por vez, com confirmação imediata a cada acerto. O menu textual permanece disponível para consulta, mas não substitui a prática.
2. **Teste de combos com tempo e precisão:** sequência cronometrada de objetivos de conjuração sobre o boneco de palha e os objetos lançáveis, contabilizando acertos sobre tentativas e bônus para conjuração completa (gesto e voz).
3. **Duelo contra boneco inimigo (PvE, etapa opcional ativável):** confronto em tempo real no pátio contra um oponente móvel que telegrafa e dispara feitiços, exigindo esquiva corporal, deslocamento, *Aparato* (*dash*), *Protego* e contra-ataque com *Estupefaça*. Quando desligado, o encerramento do teste de combos segue diretamente para a tela de resultado.
4. **Tela de resultado:** consolidação de tempo total, precisão, pontuação, bônus obtidos e dificuldade, com reinício imediato ou retorno ao treino livre.

```mermaid
stateDiagram-v2
    [*] --> Entrada
    Entrada --> Tutorial : Iniciar tutorial prático
    Entrada --> PreparacaoDesafio : Pular para desafio
    Tutorial --> PreparacaoDesafio : 7 etapas concluídas ou pular
    PreparacaoDesafio --> TesteCombos : Selecionar dificuldade e iniciar
    TesteCombos --> Resultado : Combos concluídos (duelo desligado)
    TesteCombos --> DueloPvE : Combos concluídos (duelo ligado)
    DueloPvE --> Resultado : Inimigo derrotado ou jogador sem vida
    Resultado --> PreparacaoDesafio : Jogar novamente / trocar dificuldade
    Resultado --> TreinoLivre : Voltar ao pátio livre
    TreinoLivre --> PreparacaoDesafio : Reabrir desafio pelo painel
```

### Regras gerais de transição

- **Prioridade do núcleo jogável (duelo opcional):** o caminho `Entrada → Tutorial → PreparacaoDesafio → TesteCombos → Resultado` fecha sozinho de ponta a ponta com qualidade de produto; o estado `DueloPvE` entra entre `TesteCombos` e `Resultado` somente quando estiver ligado.
- **Escolha de mão e casa:** na primeira entrada em VR, a escolha da mão da varinha pelo gatilho e a seleção de casa continuam funcionando normalmente antes do início da primeira etapa do tutorial.
- **Pausa justa em VR:** durante `TesteCombos` e `DueloPvE`, a perda de rastreamento do controle físico pausa o cronômetro e o ataque do inimigo até a retomada da pose, evitando penalidade por falha de rastreamento.
- **Critério de aceite — 5 lançamentos seguidos sem recarregar:** o sistema deve sustentar pelo menos **cinco lançamentos consecutivos sem recarregar a página**, preservando direção da mira, reconhecimento de carga/disparo e resposta do alvo. Como **regressão extra**, o botão `"Jogar novamente"` deve restaurar integralmente cronômetro, placar, precisão, objetos lançáveis, vida do boneco, estados elementais, marcadores e posição do jogador por cinco rodadas completas sem recarregar.

---

## 2. Mapeamento de controles (Quest e computador)

A tabela abaixo consolida os controles introduzidos na Entrega 04 em relação à base da Entrega 03, preservando a separação entre mão da varinha e mão do grimório.

| Ação | Controle no Meta Quest 3 | Atalho no computador | Observação operacional |
| --- | --- | --- | --- |
| Abrir / fechar menu | Botão `☰` (três barras) do controle **esquerdo** | `M` | Alternativa de segurança caso o navegador não encaminhe `☰` ao WebXR: **clique no analógico direito (`R3`)**, validada na tela de diagnóstico de botões. |
| **Aparato (*dash*)** | Botão `Y` (uso exclusivo) | `R` (direção via `WASD`) | Deslocamento rápido de `2,0 m` em `0,15 s` na direção do analógico esquerdo no Quest ou de `WASD` no computador (8 direções); sem direção ativa, recua para trás. Recarga de `1,2 s`. Não acumula função de menu. Respeita limites e obstáculos do pátio. |
| **Protego** | Botão `X` (segurar; sujeito a confirmação no visor) | `F` (segurar) | Fora do sistema de traçado e fora da voz. Mantém barreira defensiva ao redor do jogador enquanto pressionado. |
| **Protego perfeito → Estupefaça** | Iniciar `X` até `0,35 s` antes do impacto e manter pressionado | Iniciar `F` até `0,35 s` antes do impacto e manter | Bloqueia o ataque sem custo e dispara *Estupefaça* (*Stupefy*) contra o atacante, atordoando-o por `2,5–3,0 s`. |
| **Correr** | Clique no analógico esquerdo (`L3`) | `Shift` | Eleva a velocidade horizontal de `1,0 m/s` para `1,5 m/s` com rampa de `250 ms` e vinheta de conforto mantida (no computador, o traçado continua disponível pelo botão direito do mouse). |
| **Glacius** e **Depulso** | Gatilho para desenhar + Grip / toque curto para disparar (+ voz opcional) | Botão direito ou `Shift + arrastar` + `Espaço` | Gestos provisórios marcados explicitamente como provisórios até a incorporação dos desenhos definitivos. |
| Folhear grimório | Gatilho (avançar) / Grip (voltar) na mão do livro | `E` / `Q` (`G` oculta) | Mantido sem alteração em relação à Entrega 03. |

> **Nota sobre conforto:** o *Aparato* não realiza teletransporte livre em pontos arbitrários; trata-se de deslocamento direcional curto com desaceleração final e colisão contínua contra muros, balizas e boneco. A vinheta periférica permanece ativa na caminhada, na corrida e no *dash*.

---

## 3. Roteiro do tutorial prático ao vivo

O tutorial é escrito para participantes que **nunca jogaram a experiência antes** (inclusive em sessões de *playtest* cruzado sem explicação prévia fora do visor). Cada uma das **sete etapas sequenciais** exibe uma instrução direta em português simples, o botão exato da ação e uma dica curta de apoio (como o número da página no grimório), exigindo a execução real pelo jogador antes de avançar (exceto na etapa de voz, que possui saída assistida quando a API estiver indisponível).

Durante as etapas de conjuração, a faixa superior também espelha o estado imediato da varinha (**"Desenhando..."** → **"Feitiço pronto — mire e aperte Grip"** → **"Disparado!"**), tornando inequívoco para um iniciante o momento da carga e o momento do lançamento.

Ao completar uma etapa, a faixa de objetivo pisca em verde `#34c97b` por `0,6 s`, exibe a confirmação curta (`"Concluído!"`) e avança automaticamente após `1,2 s`.

| Etapa | Foco | Instrução principal no HUD | Dica de apoio para iniciantes | Sinalização no ambiente | Critério de conclusão verificável |
| --- | --- | --- | --- | --- | --- |
| **1 / 7** | Olhar, andar, girar e correr | `1/7 · Ande até o anel dourado, gire e corra` | `Quest: analógico esq. + clique L3 (correr) · PC: WASD + Shift` | Anel luminoso de latão no piso em `(0,00 ; 0,012 ; -1,80)`, `Ø 1,10 m` | O jogador percorre `≥ 1,2 m`, executa ao menos um giro de `30°` (ou rotação de câmera no PC), aciona o evento `corrida` (`{ ativa: true }`, `1,5 m/s`) por `≥ 0,5 s` e entra no anel. |
| **2 / 7** | Menu flutuante | `2/7 · Abra o menu e feche para continuar` | `Quest: botão ☰ esq. (ou clique R3) · PC: tecla M` | Destaque discreto do botão indicado no texto do HUD | Acionamento via `controle-menu` (ou `M`) produzindo `menu-aberto` seguido de `menu-fechado` na sessão. |
| **3 / 7** | Grimório diegético | `3/7 · Olhe para o livro e vire uma página` | `Mão do livro: gatilho avança, Grip volta · PC: E / Q` | Pulso de borda dourada `#efbf71` no contorno do livro | Troca de ao menos uma página válida (`E`/`Q` no computador ou gatilho/Grip na mão secundária em VR). |
| **4 / 7** | Traçar e lançar feitiço | `4/7 · Desenhe um feitiço e acerte o boneco` | `Segure o gatilho, desenhe (ex.: pág. 4) e aperte Grip` | Chevron flutuante `#efbf71` acima da barra de vida do boneco (`Y = 2,35 m`) | Sequência `tracado-iniciado` → `feitico-reconhecido` → `feitico-disparado` seguida de `feitico-acerto` no `#training-dummy`. |
| **5 / 7** | Conjuração completa (voz) | `5/7 · Repita dizendo o nome do feitiço` | `Fale em voz alta após desenhar (ex.: "Expelliarmus")` | Realce temporário no `#voz-icone` no canto inferior direito | Evento `feitico-conjuracao` com `conjuracao === 'completa'`. **Fallback obrigatório:** se o estado de voz for `indisponivel` (ou após `12 s` sem captura), exibe botão/atalho `Avançar sem microfone` para não bloquear o fluxo. |
| **6 / 7** | Aparato (*dash*) | `6/7 · Dê um impulso rápido até o anel lateral` | `Quest: analógico esq. + Y · PC: WASD + R` | Anel no piso a `2,0 m` à direita do jogador (`+X`), dentro dos limites caminháveis | Evento `dash-fim` com `distancia ≥ 1,2 m` (usa-se `dash-fim` em vez de `controle-dash`, pois este também é emitido quando o impulso é recusado por bloqueio ou recarga). |
| **7 / 7** | Protego e bloqueio | `7/7 · Segure Protego para bloquear o disparo` | `Quest: segure X antes do impacto · PC: segure F` | Boneco telegrafa um disparo lento de treino (`5,5 m/s`, evento `projetil-lancado` após alerta visual de `1,2 s`) | Evento `protego-bloqueio` (com barreira aberta por `protego-ativado`). Se ocorrer na janela de `≤ 0,35 s`, dispara `estupefaca-disparado` e destaca `"Protego perfeito! Estupefaça!"`; bloqueio comum também conclui a etapa. |

### Regras de ergonomia do tutorial

- **Atalho de saída:** o painel flutuante oferece o botão `Pular tutorial` para jogadores que já conhecem os controles.
- **Repetição segura na etapa 7:** se o projétil de treino atingir o jogador sem *Protego*, não há perda de vida nem derrota; o texto muda brevemente para `"Segure X antes do impacto — tente de novo"` e o disparo de treino se repete após `2,5 s`.
- **Coerência de rótulos:** se a validação no Quest confirmar o fallback do menu no clique do analógico direito (`R3`) ou ajustar o botão de *Protego*, o texto das etapas exibe dinamicamente o botão ativo configurado pelo componente de controles.
- **Autonomia para iniciantes:** nenhuma etapa utiliza termos internos ou siglas técnicas sem explicação contextual; sempre que um feitiço é citado, a linha de apoio indica a página correspondente no grimório.

---

## 4. Prova de combos com tempo e precisão

Após concluir (ou pular) o tutorial e escolher a dificuldade do desafio na tela de preparação, o jogador inicia a prova cronometrada no campo de treino. O cronômetro principal (`MM:SS`) e o indicador de precisão permanecem visíveis até o encerramento da rodada.

Cada objetivo informa em linguagem direta **o que fazer**, **qual feitiço usar com sua página no grimório** e destaca visualmente o alvo ativo com o chevron dourado, permitindo que um participante de fora complete toda a sequência sem intervenção verbal de terceiros.

### Sequência de objetivos do teste de combos

| Ordem | Objetivo | Instrução principal no HUD | Dica curta de página / ação | Condição de conclusão | Pontuação base |
| --- | --- | --- | --- | --- | ---: |
| **1** | Combo aéreo no boneco | `Combo 1/4 · Erga o boneco e acerte-o no ar` | `Use Levioso (pág. 1) e depois Bombarda (pág. 2) ou Diffindo (pág. 8)` | Acertar o `#training-dummy` com *Bombarda*, *Diffindo*, *Confringo* ou *Expelliarmus* enquanto o estado de *Levioso* estiver ativo. | `200 pts` |
| **2** | Alcance curto e longo com objetos | `Combo 2/4 · Traga um objeto e arremesse-o no boneco` | `Puxe de longe c/ Accio (pág. 6) ou erga perto c/ Leviosa (pág. 5)` | Aproximar ou erguer um objeto `.objeto-lancavel` (controlando distância curta ou longa de propósito) e acertar o `#training-dummy` com o arremesso. | `250 pts` |
| **3** | Controle elemental e distância | `Combo 3/4 · Congele ou queime o alvo e empurre-o` | `Glacius (pág. 9) ou Confringo (pág. 7), depois Depulso (pág. 10)` | Aplicar *Glacius* (ou *Confringo*) em um alvo válido e empurrá-lo com *Depulso* dentro de `6 s`. *(Gestos de Glacius e Depulso sinalizados como provisórios até o registro definitivo.)* | `250 pts` |
| **4** | Finalização do alvo | `Combo 4/4 · Zere a vida do boneco de treino` | `Mire no boneco · fale o nome do feitiço p/ dano extra (+50 pts)` | Reduzir a vida do `#training-dummy` a `0` (evento `boneco-derrubado`), acionando a transição para o duelo contra o boneco inimigo (ou encerrando na tela de resultado caso o modo somente combos esteja ativo). | `300 pts` |

### Fórmulas de precisão e pontuação

- **Precisão (%):**

  $$\text{Precisão} = \begin{cases} 100\%, & \text{se tentativas} = 0 \\ \text{arredondar}\!\left(\dfrac{\text{acertos}}{\text{tentativas}} \times 100\right)\%, & \text{se tentativas} > 0 \end{cases}$$

  - Conta como **tentativa**: cada disparo de projétil, feixe ou lançamento de objeto executado durante `TesteCombos` e `DueloPvE`.
  - Conta como **acerto**: tentativa que atinge o boneco de treino, um objeto lançável alvo ou o boneco inimigo.
- **Bônus de conjuração completa:** cada feitiço acertado com confirmação vocal (`conjuracao === 'completa'`) acrescenta **`+50 pts`** diretamente ao placar e exibe um selo breve `"+50 VOZ"` ao lado da pontuação por `1,0 s`.
- **Bônus defensivo no duelo:** cada **Protego perfeito → Estupefaça** acrescenta **`+100 pts`** e exibe `"+100 ESTUPEFAÇA"`.
- **Bônus de tempo e precisão na conclusão (vitória):**
  - Bônus de precisão: `Math.round(precisao * 3)` (até `+300 pts`).
  - Bônus de tempo: `Math.max(0, Math.round((180 - tempoSegundos) * 2))` (referência de 3 minutos para a prova completa).

---

## 5. Duelo PvE contra o boneco inimigo e dificuldades

Quando o duelo PvE estiver ligado, ao concluir o quarto objetivo de combos ocorre uma pausa curta de transição (`2,0 s`) com anúncio no HUD (`"Duelo · Prepare-se!"`). O boneco de treino recua ou cede lugar ao **boneco inimigo** (`src/assets/models/boneco-inimigo.glb`, variante escurecida do boneco de palha com nó articulado `braco-varinha`), posicionado na arena de duelo definida na planta do campo. Com o duelo desligado, o término do quarto objetivo encerra a rodada diretamente na tela de resultado (`desafio-fim`).

### Ciclo de comportamento legível do oponente

Inspirado nos duelos de *Hogwarts Legacy*, cada ataque do inimigo segue três fases claramente perceptíveis em primeira pessoa:

1. **Deslocamento e posicionamento:** o inimigo alterna passos laterais e de aproximação/recuo dentro da zona de arena, respeitando os limites e mantendo linha de visão livre até o jogador.
2. **Telegrafia clara:** o nó `braco-varinha` se ergue apontado ao jogador e acumula carga luminosa carmesim-escura na ponta durante a janela de telegrafia (`0,75–1,25 s`, conforme a dificuldade), sinalizando o momento de esquivar ou preparar *Protego*.
3. **Disparo e resposta:** o projétil viaja em linha visível em direção ao tronco do jogador.
   - **Esquiva física / locomoção / Aparato (`Y`):** o projétil passa sem causar dano.
   - **Protego (`X`) mantido:** o projétil se dissipa na barreira turquesa sem causar dano ao jogador.
   - **Protego perfeito (`≤ 0,35 s` antes do impacto + segurar `X`):** clarão dourado na barreira seguido de contra-ataque automático de **Estupefaça**, que atordoa o inimigo (inclinação para trás, braço abaixado e anéis de atordoamento por `2,5–3,0 s`), abrindo janela segura de contra-ataque.
   - **Impacto não bloqueado:** reduz a vida do jogador (`100 HP`) com pulso vermelho discreto nas bordas da visão (`0,25 s`, sem bloquear a mira).

### Tabela de dificuldades selecionáveis

| Parâmetro | Fácil | Médio (padrão) | Difícil |
| --- | --- | --- | --- |
| Vida do boneco inimigo | `220 HP` | `300 HP` | `380 HP` |
| Velocidade de deslocamento do inimigo | `0,8 m/s` | `1,2 m/s` | `1,6 m/s` |
| Intervalo entre ataques | `3,8 s` | `2,7 s` | `1,9 s` |
| Tempo de telegrafia antes do disparo | `1,25 s` | `0,95 s` | `0,75 s` |
| Velocidade do projétil inimigo | `6,5 m/s` | `8,5 m/s` | `10,5 m/s` |
| Precisão da mira do inimigo | Baixa (desvio angular `±6°`) | Média (desvio `±2,5°`) | Alta (desvio `±0,8°`, leve antecipação) |
| Dano por projétil no jogador (`100 HP`) | `15 HP` | `20 HP` | `25 HP` |
| Janela de *Protego* perfeito | `0,40 s` | `0,35 s` | `0,28 s` |
| Duração do atordoamento (*Estupefaça*) | `3,2 s` | `2,6 s` | `2,0 s` |
| Multiplicador de pontuação final | `1,0×` | `1,25×` | `1,5×` |

---

## 6. Especificação do HUD, marcadores diegéticos e tela de resultado

### Paleta e regras de renderização

Todos os elementos de interface seguem a identidade visual já consolidada em `menu-painel.js` e `alvo-boneco.js`:

- **Fundo escuro de alto contraste (HUD periférico):** `#1a302f` (opacidade `0,90`), moldura em latão `#c99e52` / `#efbf71`, texto principal `#f8f4e6` e texto secundário `#d9c59b`.
- **Cartões de painel e resultado (pergaminho):** fundo `#efe2c2`, cartão interno `#e6d5ae`, borda `#9b7a4a`, texto `#2b1d10`, destaque verde `#1e5643`.
- **Rampa semântica:** `#34c97b` (concluído / vida `> 50%`), `#f0ad38` (atenção / vida `25–50%`), `#e63946` (crítico / alerta `≤ 25%`).
- **Propriedades obrigatórias no A-Frame / Three.js:** `fog: false`, `toneMapped: false`, `depthWrite: false` onde aplicável, e marcação `spell-ignore-raycast` para que nenhum elemento do HUD intercepte feitiços, laços ou o raio do painel.
- **Proteção do corredor de mira:** nenhum componente do HUD pode ocupar o cone central de `±12°` em torno do eixo do olhar durante o desenho ou o combate.

### Posicionamento espacial dos elementos em VR e computador

| Elemento | Ancoragem | Dimensão (m) | Posição local (m) | Visibilidade | Conteúdo |
| --- | --- | --- | --- | --- | --- |
| **Faixa de objetivo e placar (`#hud-desafio`)** | Filho de `#head` | `0,56 × 0,135` | `0 ; +0,33 ; -1,15` (borda inferior `+12,9°`, centro `+16,0°`, topo `+19,1°`; inclinação `-12°` em X) | `Tutorial`, `TesteCombos`, `DueloPvE` | Linha 1: instrução principal em linguagem direta (`≤ 48` car.). Linha 2: dica curta para iniciantes (botão ou página do grimório) ou estado imediato da varinha (`Desenhando…` / `Pronto — aperte Grip` / `Disparado!`). Linha 3: cronômetro `MM:SS`, precisão `XX%`, pontuação e selo breve de bônus (`+50 VOZ`, `+100 ESTUPEFAÇA`). |
| **Bloco de recursos de combate (`#hud-combate`)** | Filho de `#head` | `0,22 × 0,095` | `-0,27 ; -0,24 ; -0,85` (borda superior `-12,8°`, canto mais próximo a `16,4°` do eixo; simétrico ao `#voz-icone`) | `Tutorial` (etapas 6–7), `TesteCombos` (ícones), `DueloPvE` (completo) | Barra de vida do jogador (`100 HP`, `0,18 × 0,024 m`, só no duelo) + dois medalhões circulares (`Ø 0,044 m`): **Aparato (`Y`)** em índigo/prata `#1e1b4b`/`#e2e8f0` com arco de recarga e **Protego (`X`)** em turquesa `#14b8a6` com pulso dourado `#ffe066` na janela perfeita. |
| **Indicador de voz (`#voz-icone`)** | Filho de `#head` (existente) | `0,05 × 0,05` | `+0,30 ; -0,24 ; -0,80` | Mantido sem alteração | Estados *ouvindo*, *confirmado* e *indisponível* já existentes. |
| **Anel de destino no piso** | Espaço do mundo | `Ø 1,10`, espessura `0,06` | `Y = 0,012` na coordenada da etapa | `Tutorial` (etapas 1 e 6) | Anel em latão `#efbf71` com pulso suave de opacidade (`0,55 ↔ 0,95`), sem geometria alta que bloqueie a visão. |
| **Chevron de alvo ativo** | Filho do alvo indicado | `0,16 × 0,12` | `+0,35 m` acima da barra de vida ou do objeto | `Tutorial` (etapa 4) e `TesteCombos` | Seta apontando para baixo em `#efbf71`, oscilação vertical de `±0,04 m` a `1,5 Hz`, voltada ao jogador no eixo `Y`. |
| **Barra de vida do inimigo** | Filho do `#enemy-dummy` | `0,80 × 0,115` | `Y = +2,02` | `DueloPvE` | Mesmo padrão da barra do boneco de palha, diferenciada pelo rótulo `"OPONENTE · <DIFICULDADE>"` e borda em carmesim `#7a1c24`. |
| **Painel de preparação e Tela de Resultado (`#painel-desafio`)** | Filho de `#player-rig` (mesma ergonomia do `#vr-menu`) | `0,96 × 0,60` | `0 ; 1,55 ; -1,20` (VR) / `-0,72` (PC), voltado ao jogador | `PreparacaoDesafio` e `Resultado` | Canvas `1536 × 960 px` no padrão pergaminho; acionado pelo gatilho apontado no Quest ou clique esquerdo no PC. Não abre simultaneamente ao `#vr-menu`. |

### Leiaute da tela de preparação (`PreparacaoDesafio`)

- **Cabeçalho:** título `"Desafio do Campo de Treino"` + distintivo da casa selecionada.
- **Corpo (3 cartões horizontais iguais):**
  - **Fácil** — `"Ataques espaçados · telegrafia longa · 1,0× pts"`
  - **Médio** (pré-selecionado) — `"Ritmo equilibrado · janela padrão · 1,25× pts"`
  - **Difícil** — `"Inimigo ágil · mira precisa · 1,5× pts"`
- **Rodapé de ações:** botão primário `"Iniciar desafio"` (verde `#1e5643`) e botão secundário `"Refazer tutorial"` (latão `#c99e52`).

### Leiaute da tela de resultado (`Resultado`)

- **Cabeçalho:** `"Desafio concluído"` (em vitória, destaque `#1e5643`) ou `"Duelo interrompido"` (se a vida do jogador chegar a zero, destaque `#9c2f2f`), acompanhado da dificuldade e da casa ativa.
- **Grade principal (2 × 2 cartões):**
  1. **Tempo total:** `MM:SS.d`
  2. **Precisão:** `XX%` + subtítulo `"(acertos / tentativas)"`
  3. **Pontuação final:** valor total já multiplicado pela dificuldade
  4. **Destaques técnicos:** contagem de conjurações completas (`voz`) e de *Protegos* perfeitos (*Estupefaça*)
- **Rodapé de ações (3 botões):** `"Jogar novamente"` (mesma dificuldade), `"Trocar dificuldade"` (retorna à preparação) e `"Treino livre"` (fecha o painel e libera o pátio).

---

## 7. Contratos de eventos, ganchos de áudio e verificação

### Contratos de eventos na cena

Para manter a interface desacoplada da lógica de controles, feitiços, defesa e desafio, o HUD e os marcadores escutam diretamente os eventos reais emitidos na `<a-scene>`:

| Grupo | Evento na cena | Payload mínimo | Efeito esperado no HUD / marcadores |
| --- | --- | --- | --- |
| Controles | `controle-menu` | `{}` | Alterna `#vr-menu` (produzindo `menu-aberto` / `menu-fechado`), valida a etapa 2 do tutorial e evita sobreposição com `#painel-desafio`. |
| Controles | `controle-dash` | `{ direcao }` | Solicita o impulso de *Aparato* (`2,0 m` em `0,15 s`); também é emitido quando o impulso é recusado (recarga/bloqueio), por isso não conclui sozinho a etapa 6 do tutorial. |
| Controles | `dash-fim` | `{ distancia }` | Confirma o término efetivo do *Aparato*, inicia a animação radial de recarga no medalhão de `#hud-combate` e conclui a etapa 6 do tutorial quando `distancia ≥ 1,2 m`. |
| Controles | `protego-inicio` / `protego-fim` | `{}` | Encaminham o aperto/soltura do botão de *Protego* (`X` no Quest / `F` no PC) para o sistema defensivo. |
| Controles | `corrida` | `{ ativa }` | Confirma ativação da corrida (`1,5 m/s`) na etapa 1 do tutorial. |
| Feitiços | `tracado-iniciado` | `{}` | Atualiza a linha de estado da varinha em `#hud-desafio` para `"Desenhando…"`. |
| Feitiços | `feitico-reconhecido` | `{ feitico }` | Atualiza a linha de estado para `"<Feitiço> pronto — mire e aperte Grip"` (torna explícita a fase de carga). |
| Feitiços | `feitico-falhou` | `{}` | Exibe feedback breve `"Traçado não reconhecido — consulte o grimório"`. |
| Feitiços | `feitico-disparado` | `{ feitico, disparo }` | Incrementa o contador de tentativas da precisão e confirma `"Disparado!"` na linha de estado. |
| Feitiços | `feitico-acerto` | `{ feitico, disparo, alvo }` | Incrementa o contador de acertos, atualiza a precisão e conclui a etapa 4 do tutorial e objetivos de combo. |
| Feitiços | `feitico-conjuracao` | `{ feitico, conjuracao }` | Quando `conjuracao === 'completa'`, conclui a etapa 5 do tutorial e exibe o selo `"+50 VOZ"` no placar. |
| Defesa / NPC | `protego-ativado` / `protego-desativado` | `{}` | Acende e apaga o medalhão de *Protego* em turquesa `#14b8a6` em `#hud-combate` enquanto a barreira estiver de pé. |
| Defesa / NPC | `protego-bloqueio` | `{ perfeito? }` | Conclui a etapa 7 do tutorial; quando `perfeito`, dispara clarão dourado `#ffe066` no medalhão. |
| Defesa / NPC | `estupefaca-disparado` / `estupefaca-acerto` | `{ alvo? }` | Exibe o selo `"+100 ESTUPEFAÇA"` no placar e destaca o contra-ataque bem-sucedido. |
| Defesa / NPC | `atordoado` / `atordoado-fim` | `{ alvo, duracao? }` | Exibe e remove o indicador visual de atordoamento sobre a barra de vida do oponente. |
| Defesa / NPC | `projetil-lancado` | `{ origem, alvo? }` | Sinaliza ataque em curso do boneco/oponente (alerta visual na etapa 7 do tutorial e no duelo PvE). |
| Defesa / NPC | `jogador-atingido` | `{ dano, vidaAtual?, vidaMaxima? }` | Atualiza a barra de vida do jogador em `#hud-combate` e dispara pulso vermelho periférico (`0,25 s`). |
| Desafio | `desafio-estado` | `{ estado, dificuldade, dueloAtivo? }` | Alterna visibilidade de `#hud-desafio`, `#hud-combate`, `#painel-desafio` e marcadores do mundo. |
| Desafio | `desafio-etapa` | `{ fase, indice, total, texto, dica?, alvoPos?, concluida?, tempoSeg?, acertos?, tentativas?, pontos? }` | Atualiza instrução, dica, cronômetro, precisão e placar em `#hud-desafio`, reposiciona anel/chevron e dispara pulso verde `#34c97b` quando `concluida === true`. |
| Desafio | `desafio-fim` | `{ vitoria, dificuldade, dueloAtivo, tempoSeg, acertos, tentativas, precisao, pontos, completas, protegosPerfeitos }` | Renderiza e abre a tela de resultado (`#painel-desafio`). |

### Reserva de ganchos de áudio

Conforme diretriz da Entrega 04, **nenhum som novo deve ser sintetizado ou substituído unilateralmente** nesta especificação. Os arquivos sonoros de cada feitiço e evento serão selecionados diretamente pelo responsável do projeto. Os componentes devem apenas expor ganchos limpos para os seguintes eventos novos:

- `controle-dash` / `dash-fim` (*Aparato*) e `corrida`
- `protego-ativado`, `protego-desativado`, `protego-bloqueio`, `estupefaca-disparado` e `estupefaca-acerto`
- `projetil-lancado`, `jogador-atingido`, `atordoado` e `atordoado-fim`
- `glacius` e `depulso` (sobre `feitico-reconhecido`, `feitico-disparado` e `feitico-acerto`)
- `desafio-etapa` (quando `concluida === true`) e `desafio-fim`

### Critérios de verificação e aceite (incluindo *playtest* cruzado)

1. **Computador (Chrome):**
   - **Núcleo obrigatório (`tutorial → combos → resultado`, duelo desligado):** percorrer as 7 etapas do tutorial (incluindo o fallback de voz indisponível), concluir os 4 objetivos de combo e alcançar a tela de resultado (`desafio-fim`) conferindo tempo, precisão e bônus de conjuração completa, com **5 lançamentos seguidos sem recarregar a página** e sem erros de console.
   - **Ramo opcional (`duelo → resultado`, duelo ligado):** ativar o duelo PvE, validar `projetil-lancado`, `protego-bloqueio`, `estupefaca-disparado`/`atordoado`, `jogador-atingido` e chegada à tela de resultado em vitória e derrota.
   - **Regressão extra:** executar 5 rodadas completas consecutivas via `"Jogar novamente"` sem recarregar a página e sem acúmulo de estado.
2. **WebXR emulado (IWER, perfil Meta Quest 3):** verificar legibilidade das 3 linhas de `#hud-desafio` com borda inferior acima de `+12°` (`+12,9°`), ausência de sobreposição entre `#hud-desafio`, `#hud-combate`, `#voz-icone` e o cone central de mira (`±12°`), distinção visual clara entre `tracado-iniciado`, `feitico-reconhecido` e `feitico-disparado`, além de cliques no painel de preparação e resultado pelo gatilho.
3. **Meta Quest 3 físico e *playtest* cruzado com pessoa externa:**
   - Um participante externo joga uma rodada inteira do início ao resultado sem orientação prévia além do tutorial no visor.
   - **Critérios de aceite da disciplina:** na maioria das tentativas o lançamento segue a direção pretendida; o participante consegue lançar **perto e longe de propósito**; distingue claramente quando está carregando e quando disparou; o fluxo executa **5 lançamentos seguidos sem recarregar a página**.
   - Validar o conforto da corrida (`1,5 m/s`) e do *Aparato* (`Y`), confirmar o menu no botão `☰` esquerdo (ou fallback no clique do analógico direito `R3`) e o *Protego* no botão `X`, bem como a leitura da telegrafia do inimigo a `4 m` quando o duelo estiver ligado.
   - Registrar em sessão de *playtest* cruzado: pontos de trava, erro ou desistência (observador), tempo da rodada, respostas às perguntas finais e **nota de conforto de 1 a 5** (facilitador), aplicando ajustes antes de repetir o ensaio com uma segunda pessoa externa.
