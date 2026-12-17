# Harry-Potter-Battlegrounds

## Introdução

Projeto individual desenvolvido por Marcelo Rossignolli para a Eletiva de Experiências Imersivas do Inteli em 2026.

## Campo de treino

A Entrega 04 reúne o tutorial prático no grimório, a prova de combos contra o espantalho inimigo e a defesa com *Protego* e Estupefaça, sobre a base da Entrega 03: oito feitiços, confirmação por voz, locomoção, objetos lançáveis, vida e dano, som espacial e painel flutuante. O jogador começa no pátio, a 4 m do boneco de palha. O tutorial ensina o movimento, entrega a varinha no pedestal e libera os feitiços um a um. Depois dele, a mini ponte atrás do ponto inicial leva à área da prova. [Game Design Document](docs/gdd.md) · [Planta e corte](docs/gdd.md#15-planta-corte-e-calibração) · [Sound map](docs/assets/sound-map.svg) · [Mapa de assets](docs/mapa-de-assets.md)

### Executar no computador

Na raiz do projeto, com Python 3 instalado, execute:

```powershell
python -m http.server 8000 --bind 127.0.0.1 --directory src
```

Abra [o campo de treino no PC](http://localhost:8000). O tutorial começa ao carregar a cena. Selecione a mão da varinha e clique em **Mirar no boneco** para voltar à origem do pátio e realinhar a varinha. O primeiro carregamento requer acesso à distribuição do A-Frame 1.8.0 na internet.

| Ação | Comando no computador |
| --- | --- |
| Olhar | Arrastar com o botão esquerdo |
| Andar | `W`, `A`, `S`, `D` |
| Correr | Segurar `Shift` enquanto anda |
| Aparato (desvio) | `R`, na direção de `WASD`; sem direção, para trás |
| Protego | Segurar `F` |
| Girar o punho da varinha | Setas do teclado |
| Desenhar | Arrastar com o botão direito ou com `Shift` e o botão esquerdo |
| Disparar a magia preparada | `Espaço`, botão **Disparar** ou clique direito sem arrastar |
| Folhear o grimório | `Q` volta uma página e `E` avança |
| Exibir ou ocultar o grimório | `G` |
| Abrir ou fechar o painel flutuante | `M` |

O traço de mesa é projetado em um plano vertical a 1 m da câmera, acompanhando o deslocamento do jogador durante o arrasto para permitir conjurar andando. A direção do disparo segue a ponta da varinha mesmo quando o jogador olha para outro ponto.

### Executar no Quest

A versão publicada da branch `develop` fica disponível em HTTPS no GitHub Pages, sem servidor local nem instalação de certificado: abra no Meta Quest Browser o endereço <https://marchelo-rossignolli.github.io/Harry-Potter-Battlegrounds/>. A publicação é refeita a cada atualização da `develop` pelo fluxo `.github/workflows/pages.yml`.

Para testar uma versão local, ainda não publicada, use o Caddy. Com o computador e o visor na mesma rede Wi-Fi, consulte o endereço IPv4 do adaptador Wi-Fi em `ipconfig`. Na raiz do repositório, substitua o IP de exemplo pelo endereço consultado e execute os comandos com o Caddy 2 disponível no terminal.

```powershell
$env:HPB_HOST = '192.168.1.50'
caddy run --config Caddyfile
```

Abra no Meta Quest Browser o endereço HTTPS com o mesmo IP informado ao Caddy. Para estabelecer confiança no certificado HTTPS, a CA pública local do Caddy deve ser reconhecida pelo visor. Na execução padrão do Caddy para Windows, o certificado público fica em `%APPDATA%\Caddy\pki\authorities\local\root.crt`. A página do campo usa a porta TCP 443. [Instalação do Caddy](https://caddyserver.com/docs/install) · [HTTPS local com Caddy](https://caddyserver.com/docs/automatic-https#local-https)

O botão VR aparece no canto inferior direito depois que a cena carrega. Ao entrar, o painel aparece diante do jogador. Aperte o gatilho do controle com que deseja empunhar a varinha: o painel se fecha e o tutorial começa no grimório, na outra mão. Se o controle da varinha perder o rastreamento, o visor indicará qual controle ativar. A interação é retomada quando a pose volta a ser rastreada.

| Ação | Comando no Quest |
| --- | --- |
| Andar na direção do olhar | Analógico esquerdo. A velocidade chega a 1,0 m/s com aceleração gradual, e a vinheta acompanha o deslocamento em VR. |
| Correr | Clique no analógico esquerdo: 1,5 m/s até o jogador parar ou clicar de novo |
| Aparato (desvio) | **A** (controle direito): cerca de 2 m em 0,15 s na direção do analógico esquerdo; sem direção, para trás. Recarga de 1 s; o deslocamento para em limites e obstáculos, com vinheta mais forte. |
| Protego | Segurar **B** (controle direito) |
| Girar | Analógico direito, em passos de 30° |
| Desenhar | Segurar o gatilho do indicador da mão da varinha, traçar e soltar |
| Lançar a magia preparada | Na mão da varinha, pressionar o **Grip** (botão lateral) ou dar um toque curto no gatilho. Os feitiços de laço usam o gatilho. |
| Folhear o grimório | Na mão oposta à varinha, o gatilho avança e o **Grip** volta |
| Abrir e fechar o painel | Botão **☰** do controle esquerdo ou clique no analógico direito (**R3**) |

Os analógicos e os botões mantêm suas funções ao trocar a mão da varinha. Em **Controles › Configurar botões**, no visor, Aparato, Protego, correr e menu podem ser trocados entre A, B, X, Y, ☰ e o clique do analógico esquerdo. Se o botão escolhido já pertencer a outra ação, as duas trocam de botão. A escolha fica salva no navegador e **Restaurar padrão** volta ao mapa da tabela. O gatilho, o Grip e o clique no analógico direito não são configuráveis. O botão **Diagnóstico** da aba Controles, ou o parâmetro `?diagnostico` no endereço, mostra um painel com todos os botões e eixos dos controles. Ao fechar a sessão VR, a posição e a rotação do jogador voltam à origem.

### Tutorial, ponte e prova de combos

1. **Tutorial no grimório.** O grimório mostra um passo por vez e só avança quando a ação acontece: andar, girar, correr, Aparato, virar a página, pegar a varinha no pedestal brilhante, *Levioso*, *Expelliarmus*, *Accio*, *Wingardium Leviosa*, Protego, entrar na estação à direita do pátio e contra-atacar com Estupefaça. Nos passos de feitiço, só o feitiço ensinado funciona. A aba **Tutorial** do painel permite pular ou refazer o tutorial. Ao terminar ou pular, a varinha, as oito páginas e os oito feitiços ficam liberados.
2. **Protego e Estupefaça.** Na estação, o espantalho atirador brilha e lança um projétil a cada 2,6 s. Fora do tempo certo, o Protego reduz o dano pela metade. Erguido até 200 ms antes do impacto, anula o dano e, mantido, dispara o Estupefaça, que atordoa o espantalho por 3 s.
3. **Ponte.** Durante o tutorial, um portão fecha a passagem atrás do ponto inicial. Depois dele, o portão se abre e a mini ponte leva à área da prova.
4. **Prova de combos.** Fique sobre a marca no piso, de preferência voltado para o espantalho, para iniciar três rodadas de 2, 3 e 4 feitiços. A placa mostra o nome e o desenho do feitiço pedido. Só conta o feitiço pedido que atinge o espantalho: *Accio* conta pela puxada e *Wingardium Leviosa*, pelo objeto arremessado. O espantalho fica a 4,0 m ou a 7,5 m da marca e muda de lugar apenas entre rodadas. O resultado mostra tempo, acertos, tentativas, precisão e conjurações simples e completas. **Jogar de novo** reinicia a prova sem recarregar a página.
5. **Minigame da cesta.** No canto superior esquerdo do pátio principal (`−6,00 ; 0,00 ; −9,50`, visto da origem olhando para a frente), uma área demarcada de 1 × 1 m reúne uma cesta de basquete com placar e uma bola indestrutível. Use *Levioso*, *Wingardium Leviosa* e *Accio* para levar a bola ao aro de cima para baixo; a bola permanece livre pela arena como os caixotes e baldes, retornando ao ponto inicial apenas se cair fora dos limites.

### Conjurar no campo de treino

1. Com a varinha, segure o gatilho e desenhe o símbolo em um movimento contínuo. Solte para preparar o feitiço. A cor da ponta indica o preparo.
2. Aponte a varinha para o alvo e dispare. O gesto basta para a **conjuração simples**. Pronunciar o nome correspondente durante o preparo ou na janela de confirmação concede a **conjuração completa**, com efeito mais intenso e os bônus da tabela de dano. Se o microfone ou o serviço estiver indisponível, o gesto continua válido.
3. Para *Wingardium Leviosa*, segure o gatilho para laçar um objeto e solte para arremessá-lo. Para *Accio*, lace o alvo e puxe a ponta da varinha de volta ao corpo, para trás ou para baixo enquanto o laço pulsa. Para orientar o corte de *Diffindo*, desenhe uma reta após preparar o feitiço.

Os oito feitiços do grimório são *Levioso*, *Bombarda*, *Crucio*, *Expelliarmus*, *Wingardium Leviosa*, *Accio*, *Confringo* e *Diffindo*. A página aberta serve como referência visual, independentemente do feitiço preparado. O boneco tem 250 pontos de vida e se recompõe em 3 s após cair. Os espantalhos reagem aos mesmos feitiços, sem barra de vida. Caixotes, barris e baldes quebram ao chegar a zero e reaparecem em 10 s. [Dano e efeitos dos feitiços](docs/gdd.md#22-alvo-de-treinamento-boneco-de-palha-e-reações-específicas) · [Traçados de referência](src/assets/textures/tracados/)

### Painel, casas e som

No Quest, aponte e use o gatilho para acionar botões, ou segure o **Grip** sobre o painel para arrastá-lo. As abas são Introdução, Tutorial, Controles, Como funciona, 8 feitiços, Microfone e Casa. A aba **Microfone** permite escolher a entrada disponível, observar o nível e testar o reconhecimento com o nome de um feitiço. A aba **Casa** troca o estandarte visível na tribuna, pinta o pano da tribuna (toldo, faixas e flâmulas) com as cores da casa e salva a escolha no navegador.

Os sons são sintetizados pela Web Audio API. O áudio começa após a primeira interação. Os sons posicionais acompanham fontes como lanternas, varinha, projéteis e alvos. [Projeto sonoro](docs/gdd.md#27-som-e-posicionamento-espacial)

### Verificação

- **Computador:** a validação em Windows usou Chrome e, para os controles imersivos, WebXR emulado com o perfil Quest 3 do IWER 2.8.0. Os ensaios da Entrega 04 cobriram os 13 passos do tutorial, a prova de combos e o placar, o Protego com bloqueio perfeito e Estupefaça, a corrida, o Aparato, a troca de botões, as reações dos espantalhos e o reconhecimento do traço após girar o jogador. [Suíte de ensaios](testes-locais/) · [Resultados da Entrega 04](docs/gdd.md#81-resultados-no-computador)
- **Meta Quest 3 físico:** o teste com o professor da disciplina, em 10/12, avaliou o conforto em 4 de 5, sem enjoo, e orientou a passagem do tutorial para o grimório. No ensaio de 11/12, a falha de reconhecimento do traço após girar o jogador foi corrigida e testada no visor, e o fluxo completo, do tutorial ao resultado da prova, foi aprovado. A confirmação por voz no visor segue em investigação: a captura do microfone responde, mas o reconhecimento não retorna o feitiço. [Resultados no Quest](docs/gdd.md#82-resultados-no-quest-físico) · [Roteiro da Entrega 04](testes-locais/roteiro-quest-entrega-04.md)

## Conclusão

O campo de treino permite aprender os controles e os feitiços pelo grimório, praticar a defesa com Protego e Estupefaça e completar a prova de combos contra o espantalho, no computador e no visor. A próxima verificação no Quest físico deve confirmar a voz e avaliar a arena ampliada e os efeitos revisados dos feitiços.
