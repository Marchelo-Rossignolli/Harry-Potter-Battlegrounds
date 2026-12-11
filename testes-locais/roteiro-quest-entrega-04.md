# Roteiro de validação no Meta Quest 3 · Entrega 04

O ensaio técnico previsto para a manhã de **09/12/2026** ficou sem registro no visor. Executar as verificações pendentes em **10/12/2026**, antes do playtest cruzado. O playtest cruzado de 10/12 avalia o percurso do tutorial até o resultado da prova de combos contra o espantalho.

## Ensaio técnico no visor · antes do playtest de 10/12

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

Usar o projétil de treino para comparar três situações na mesma posição.

1. Deixar um projétil chegar com X solto. Registrar o contato e a resposta da cena.
2. Segurar X com antecedência até o impacto. Confirmar a redução de metade do dano e o atacante ainda ativo. Manter X para testar a expiração da barreira em 1 s e verificar a recarga também após soltura antecipada. Durante a recarga de 1 s, tentar reativar e registrar a resposta.
3. Pressionar X até 200 ms antes do impacto e manter por pelo menos 120 ms depois do bloqueio. Repetir se necessário. Confirmar o retorno visual do bloqueio perfeito, o disparo de Estupefaça na direção do atacante, o atordoamento e a retomada do comportamento. Anotar o tempo observado de atordoamento e verificar se o próximo Protego pode ser acionado sem recarga após um bloqueio perfeito.

### 3. Voz com o microfone físico

1. Abrir a aba **Microfone**, autorizar a captura se solicitado e selecionar o microfone do visor, se houver seletor. Falar um feitiço no teste da aba. Registrar permissão, nível de entrada, estado da escuta, transcrição e feitiço identificado ou mensagem de erro.
2. Fechar o painel. No mesmo alvo e posição, desenhar e disparar Levioso em silêncio, dizendo “Levioso” durante o traço e dizendo “Bombarda” durante o traço, em três tentativas separadas. Registrar estado do ícone, gesto reconhecido e duração da suspensão. Espera-se Levioso simples no silêncio e com nome diferente, e Levioso completo quando a fala correta for confirmada.
3. Se a voz falhar, registrar em qual etapa ocorreu a falha (captura, transcrição ou confirmação) e verificar se o gesto ainda pode ser lançado. Se a falha ocorrer no tutorial, verificar se é possível avançar sem microfone.

| Bloco | Resultado | Observação ou evidência |
| --- | --- | --- |
| Diagnóstico e controles | | |
| Protego e Estupefaça | | |
| Microfone e conjuração por voz | | |

## Playtest cruzado no Quest · quinta-feira, 10/12/2026

**Participantes externos:** Gabriela e Matheus Fernandes. Usar Gabriela na rodada inicial e Matheus Fernandes na repetição após o ajuste. Se a disponibilidade inverter a ordem, registrar quem fez cada rodada. Servir a versão integrada da `develop` por HTTPS e anotar revisão, horário, navegador, mão da varinha e configuração de conforto.

O facilitador pede que a pessoa conclua a prova e cronometra desde a entrada no tutorial até o resultado. O tempo externo é registrado separadamente do tempo do jogo. O observador anota a etapa e o momento de cada trava, erro, pedido de ajuda, intervenção ou desistência. Quando houver intervenção, registrar a ajuda dada.

### Percurso observado

1. **Tutorial no pátio.** Verificar início automático e avanço após a ação pedida. Observar marcha, giro, corrida (L3), dash (A), menu (☰ ou R3), grimório, traçado e disparo no boneco de treino, confirmação vocal, Protego (X), Accio e Wingardium Leviosa sobre objetos. Em sessão separada, conferir pular e refazer pelo menu. Se a voz falhar, registrar a etapa da falha e verificar a continuação. Ao concluir, observar se a pessoa reconhece que pode jogar livremente.
2. **Ponte e início.** Observar se a pessoa encontra a mini ponte atrás do ponto inicial (+Z), atravessa no nível do pátio e inicia a prova pela marca ou pelo pedestal. O espantalho mantém a posição durante a rodada, exceto pelas reações ao feitiço. As distâncias de referência mudam entre rodadas.
3. **Combos de 2, 3 e 4 feitiços.** Conferir nome e gesto da placa com o grimório. Accio conta quando puxa o espantalho. Wingardium Leviosa conta quando o objeto erguido e arremessado atinge o espantalho. Levioso, Bombarda, Expelliarmus, Crucio, Confringo e Diffindo contam pelo acerto direto. O passo avança uma vez quando o feitiço pedido atinge o alvo pelo mecanismo previsto. Feitiço errado, erro de mira e gesto irreconhecível contam uma tentativa falha e mantêm o passo. Observar o feedback imediato de sucesso ou falha, incluindo o feitiço reconhecido. Conferir se silêncio ou nome incorreto mantêm a conjuração simples e se a confirmação válida classifica o acerto correspondente como completo.
4. **Resultado e reinício.** Comparar tempo, acertos/tentativas, precisão e acertos simples/completos com as anotações. Usar **Jogar de novo** para verificar o reinício da sequência, do relógio e dos contadores. Repetir a prova com reinício cinco vezes sem recarregar a página como verificação complementar aos cinco lançamentos consecutivos.

### Checklist de aceite dos professores

| Critério | Evidência |
| --- | --- |
| Uma pessoa externa percorre a experiência até o resultado. | Registrar tutorial, jogo livre, ponte, início da prova, combos e resultado. Anotar ajudas e a última etapa se houver interrupção. |
| A maioria dos lançamentos segue a direção pretendida. | Anotar a direção indicada antes do disparo e a observada. Registrar a fração de disparos na direção pretendida, com resultado acima de 50%. |
| A pessoa lança perto e longe deliberadamente. | Testar o espantalho a cerca de 4 m e 7,5 m da marca. Medir as distâncias e anotar a intenção e o resultado. Usar o mesmo feitiço simples para comparar as duas distâncias. Conferir também que a puxada de Accio simples conta na posição longe. |
| A pessoa percebe carregamento e disparo. | Pedir que indique quando o feitiço está sendo preparado e quando sai da varinha. Anotar os sinais que identificou. |
| A pessoa faz cinco lançamentos seguidos sem recarregar a página. | Registrar cinco disparos distintos e consecutivos na mesma sessão. É possível usar **Jogar de novo** entre rodadas. |

### Encerramento e comparação

O facilitador pergunta onde a pessoa esperava encontrar a prova, como lançou perto e longe, quais sinais indicaram a preparação e o disparo e como interpretou o resultado. Coletar **conforto de 1 a 5**, com 1 para muito desconfortável e 5 para muito confortável, e anotar o motivo. Aplicar um ajuste motivado pela primeira rodada e repetir com a outra pessoa, usando as mesmas instruções e referências de distância. Registrar o que o playtest revelou, o que mudou e o efeito no reteste.

| Registro | Gabriela | Matheus Fernandes |
| --- | --- | --- |
| Ordem, horário, revisão e navegador | | |
| Última etapa, conclusão e tempo externo | | |
| Travas, erros, intervenções ou desistência | | |
| Direção pretendida / disparos avaliáveis | | |
| Perto e longe: metros, intenção e resultado | | |
| Sinais de carregamento e disparo percebidos | | |
| Maior sequência de lançamentos sem recarregar a página | | |
| Tempo da prova, acertos/tentativas e simples/completos | | |
| Leitura do resultado e uso de **Jogar de novo** | | |
| Conforto (1 a 5) e motivo | | |

**Ajuste entre rodadas** ________________________________________________

**Efeito observado no reteste** _________________________________________
