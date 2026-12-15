# Roteiro de validação no Meta Quest 3 · Entrega 04

Este roteiro registra as sessões no visor da Entrega 04 e mantém as verificações para as próximas sessões. O playtest cruzado previsto para 10/12/2026 com participantes externos foi substituído pelo teste no Meta Quest 3 com o professor da disciplina. A prova de combos foi integrada depois desse teste e verificada no ensaio de 11/12/2026.

## Registro das sessões no visor

### Teste com o professor · 10/12/2026

A versão testada tinha o tutorial em janela flutuante, o treino de Protego com um cristal atacante e a mini ponte ainda sem a prova de combos. O conforto foi avaliado em **4 de 5**, sem relato de enjoo.

| Observação | Encaminhamento |
| --- | --- |
| As instruções do tutorial na janela flutuante não eram seguidas nem enxergadas. | Tutorial transferido para o grimório, com um passo por vez e avanço apenas com a ação pedida. |
| O painel abria abaixo do piso ao entrar em VR. | Abertura adiada até a primeira pose rastreada da cabeça. |
| O laser do painel permanecia visível depois do fechamento. | Laser ocultado junto com o painel. |
| A ponte levava a uma área vazia, com barreira invisível. | Prova de combos integrada à área e portão fechando a ponte até o fim do tutorial. |
| O treino de Protego usava um cristal como atacante. | Cristal substituído pelo espantalho atirador. |
| A barra de nível do microfone respondia, mas a confirmação vocal não ocorria. | Conjuração simples mantida. A confirmação vocal no visor segue em investigação. |

A sessão também levou à varinha no pedestal, coletada depois dos passos de movimento e do grimório, e à liberação progressiva dos feitiços no tutorial.

### Ensaio da versão integrada · 11/12/2026

Depois de girar o jogador pelo analógico direito, o traço deixava de ser reconhecido. A falha foi corrigida, coberta pelo ensaio `tracado-apos-girar.cjs` no computador e testada no visor. Em seguida, o fluxo completo, do tutorial no grimório ao resultado da prova de combos, foi aprovado no dispositivo.

| Bloco | Resultado | Observação |
| --- | --- | --- |
| Traçado após girar o jogador | Passou | Falha corrigida e testada no visor. |
| Tutorial, ponte e prova de combos | Passou | Fluxo do tutorial ao resultado da prova aprovado. |
| Microfone e conjuração por voz | Pendente | Desde o teste de 10/12, a captura responde, mas o reconhecimento não retorna o feitiço. A conjuração simples permanece disponível. |

As verificações individuais das seções 1 a 3 do ensaio técnico seguem como referência para a próxima sessão no visor.

## Ensaio técnico no visor

Abrir pelo Meta Quest Browser a versão integrada servida por HTTPS. Registrar horário, revisão da versão servida, versão do navegador, mão da varinha e ajustes de conforto. Entrar em VR com os dois controles ativos. Marcar cada caso como **passou**, **divergiu** ou **bloqueado** e anotar o comportamento observado.

### 1. Diagnóstico e controles

Com o diagnóstico de botões disponível, acionar um controle por vez e registrar a mão, o botão detectado e a ação no jogo. Em seguida, confirmar as ações na cena com o painel fechado.

| Entrada | Ação esperada no Quest |
| --- | --- |
| **A direito** | Um toque inicia o Aparato (*dash*) imediatamente. Manter pressionado aciona um único dash e deixa o menu fechado. Repetir após a recarga e testar o deslocamento próximo a um limite ou obstáculo. |
| **Controles › Configurar botões** | Trocar Aparato e Protego de botão: conferir o aviso de troca, as ações nos novos botões, o texto do tutorial e a permanência após recarregar. Nenhuma ação dispara durante a captura. Restaurar o padrão ao final. |
| **☰ esquerdo** | Abre e fecha o painel quando o navegador entrega o botão ao jogo. Se o sistema interceptar o clique, registrar o que abriu no visor e usar o analógico direito para prosseguir. |
| **Clique do analógico direito (R3)** | Abre e fecha o painel como alternativa ao ☰, sem corrida nem dash. |
| **Clique do analógico esquerdo (L3)** | Aciona somente a corrida. Comparar com a caminhada mantendo a mesma direção e verificar que o menu fica fechado e o dash não dispara. |
| **X esquerdo** | Ativa Protego ao pressionar e encerra a barreira ao soltar. A sequência abaixo verifica a interceptação do projétil. |

### 2. Protego e Estupefaça

Entrar na estação à direita do pátio e usar os projéteis do espantalho atirador para comparar três situações na mesma posição.

1. Deixar um projétil chegar com X solto. Registrar o contato e a resposta da cena.
2. Segurar X com antecedência até o impacto. Confirmar a redução de metade do dano e o atacante ainda ativo. Manter X para testar a expiração da barreira em 1 s e verificar a recarga também após soltura antecipada. Durante a recarga de 1 s, tentar reativar e registrar a resposta.
3. Pressionar X até 200 ms antes do impacto e manter por pelo menos 120 ms depois do bloqueio. Repetir se necessário. Confirmar o retorno visual do bloqueio perfeito, o disparo de Estupefaça na direção do espantalho, o atordoamento de 3 s e a retomada dos disparos. Verificar se o próximo Protego pode ser acionado sem recarga após um bloqueio perfeito.

### 3. Voz com o microfone físico

1. Abrir a aba **Microfone**, autorizar a captura se solicitado e selecionar o microfone do visor, se houver seletor. Falar um feitiço no teste da aba. Registrar permissão, nível de entrada, estado da escuta, transcrição e feitiço identificado ou mensagem de erro.
2. Fechar o painel. No mesmo alvo e posição, desenhar e disparar Levioso em silêncio, dizendo “Levioso” durante o traço e dizendo “Bombarda” durante o traço, em três tentativas separadas. Registrar estado do ícone, gesto reconhecido e duração da suspensão. Espera-se Levioso simples no silêncio e com nome diferente, e Levioso completo quando a fala correta for confirmada.
3. Se a voz falhar, registrar em qual etapa ocorreu a falha (captura, transcrição ou confirmação) e verificar se o gesto ainda pode ser lançado.

## Sessão com participante externo

O percurso e o checklist a seguir orientam a próxima sessão com uma pessoa que não conhece a experiência. Servir a versão integrada por HTTPS e anotar revisão, horário, navegador, mão da varinha e configuração de conforto. O facilitador pede que a pessoa conclua a prova e cronometra desde a entrada no tutorial até o resultado. O tempo externo é registrado separadamente do tempo do jogo. O observador anota a etapa e o momento de cada trava, erro, pedido de ajuda, intervenção ou desistência.

### Percurso observado

1. **Tutorial no grimório.** Verificar o início após a escolha da mão e o avanço de cada um dos 13 passos apenas com a ação pedida: andar, girar, correr, Aparato, virar a página, pegar a varinha no pedestal, Levioso, Expelliarmus, Accio, Wingardium Leviosa, Protego, ir à estação e Estupefaça. Observar se a pessoa lê o grimório sem ajuda. Em sessão separada, conferir pular e refazer pela aba Tutorial. Ao concluir, observar se a pessoa reconhece que pode jogar livremente.
2. **Portão, ponte e início.** Verificar que o portão permanece fechado durante o tutorial e se abre ao final. Observar se a pessoa encontra a mini ponte atrás do ponto inicial (+Z), atravessa no nível do pátio e inicia a prova pela marca. O espantalho mantém a posição durante a rodada, exceto pelas reações ao feitiço.
3. **Combos de 2, 3 e 4 feitiços.** Conferir nome e gesto da placa com o grimório. Accio conta quando puxa o espantalho. Wingardium Leviosa conta quando o objeto erguido e arremessado atinge o espantalho. Levioso, Bombarda, Expelliarmus, Crucio, Confringo e Diffindo contam pelo acerto direto. Feitiço errado, erro de mira e gesto irreconhecível contam uma tentativa falha e mantêm o passo. Observar o retorno imediato de sucesso ou falha e a reação do espantalho a cada feitiço.
4. **Resultado e reinício.** Comparar tempo, acertos/tentativas, precisão e acertos simples/completos com as anotações. Usar **Jogar de novo** para verificar o reinício da sequência, do relógio e dos contadores.

### Checklist de aceite dos professores

| Critério | Evidência |
| --- | --- |
| Uma pessoa externa percorre a experiência até o resultado. | Registrar tutorial, jogo livre, ponte, início da prova, combos e resultado. Anotar ajudas e a última etapa se houver interrupção. |
| A maioria dos lançamentos segue a direção pretendida. | Anotar a direção indicada antes do disparo e a observada. Registrar a fração de disparos na direção pretendida, com resultado acima de 50%. |
| A pessoa lança perto e longe deliberadamente. | Usar o espantalho a 4,0 m e a 7,5 m da marca. Anotar a intenção e o resultado com o mesmo feitiço simples nas duas distâncias. Conferir também que a puxada de Accio simples conta na posição longe. |
| A pessoa percebe carregamento e disparo. | Pedir que indique quando o feitiço está sendo preparado e quando sai da varinha. Anotar os sinais que identificou. |
| A pessoa faz cinco lançamentos seguidos sem recarregar a página. | Registrar cinco disparos distintos e consecutivos na mesma sessão. É possível usar **Jogar de novo** entre rodadas. |

Ao final, perguntar onde a pessoa esperava encontrar a prova, como lançou perto e longe, quais sinais indicaram a preparação e o disparo e como interpretou o resultado. Coletar o **conforto de 1 a 5**, com 1 para muito desconfortável e 5 para muito confortável, e anotar o motivo.
