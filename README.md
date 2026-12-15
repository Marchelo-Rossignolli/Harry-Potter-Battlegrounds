# Harry-Potter-Battlegrounds

## Introdução

Projeto individual desenvolvido por Marcelo Rossignolli para a Eletiva de Experiências Imersivas do Inteli em 2026.

## Campo de treino

A Entrega 03 reúne oito feitiços, confirmação por voz, grimório, locomoção, objetos lançáveis, vida e dano, som espacial e painel flutuante. O jogador começa a 4 m do boneco de palha e pode praticar o gesto, a mira e o disparo. [Game Design Document](docs/gdd.md) · [Planta e corte](docs/gdd.md#15-planta-corte-e-calibração) · [Sound map](docs/assets/sound-map.svg) · [Mapa de assets](docs/mapa-de-assets.md)

### Executar no computador

Na raiz do projeto, com Python 3 instalado, execute:

```powershell
python -m http.server 8000 --bind 127.0.0.1 --directory src
```

Abra [o campo de treino no PC](http://localhost:8000). Selecione a mão da varinha e clique em **Mirar no boneco** para voltar à origem do pátio e realinhar a varinha. O primeiro carregamento requer acesso à distribuição do A-Frame 1.8.0 na internet.

| Ação | Comando no computador |
| --- | --- |
| Olhar | Arrastar com o botão esquerdo |
| Andar | `W`, `A`, `S`, `D` |
| Girar o punho da varinha | Setas do teclado |
| Desenhar | Arrastar com o botão direito ou com `Shift` e o botão esquerdo |
| Disparar a magia preparada | `Espaço`, botão **Disparar** ou clique direito sem arrastar |
| Folhear o grimório | `Q` volta uma página e `E` avança |
| Exibir ou ocultar o grimório | `G` |
| Abrir ou fechar o painel flutuante | `M` |

O traço de mesa é projetado em um plano vertical a 1 m da câmera, fixado no início do arrasto. A direção do disparo segue a ponta da varinha mesmo quando o jogador olha para outro ponto.

### Executar no Quest

Com o computador e o visor na mesma rede Wi-Fi, consulte o endereço IPv4 do adaptador Wi-Fi em `ipconfig`. Na raiz do repositório, substitua o IP de exemplo pelo endereço consultado e execute os comandos com o Caddy 2 disponível no terminal.

```powershell
$env:HPB_HOST = '192.168.1.50'
caddy run --config Caddyfile
```

Abra no Meta Quest Browser o endereço HTTPS com o mesmo IP informado ao Caddy. Para estabelecer confiança no certificado HTTPS, a CA pública local do Caddy deve ser reconhecida pelo visor. Na execução padrão do Caddy para Windows, o certificado público fica em `%APPDATA%\Caddy\pki\authorities\local\root.crt`. A página do campo usa a porta TCP 443. [Instalação do Caddy](https://caddyserver.com/docs/install) · [HTTPS local com Caddy](https://caddyserver.com/docs/automatic-https#local-https)

O botão VR aparece no canto inferior direito depois que a cena carrega. Ao entrar, aperte o gatilho do controle com que deseja empunhar a varinha. O painel abre na aba **Controles**. Pressione o botão **☰** (Menu) do controle esquerdo para fechá-lo e iniciar o treino. Se o navegador não entregar o ☰ à página, o clique no analógico direito (**R3**) tem a mesma função. Se esse controle perder o rastreamento, o visor indicará qual controle ativar. A interação é retomada quando a pose volta a ser rastreada.

| Ação | Comando no Quest |
| --- | --- |
| Andar na direção do olhar | Analógico esquerdo. A velocidade chega a 1,0 m/s com aceleração gradual, e a vinheta acompanha o deslocamento em VR. |
| Correr | Clique no analógico esquerdo: 1,5 m/s até o jogador parar ou clicar de novo |
| Aparato (desvio) | **A** (controle direito): cerca de 2 m em 0,15 s na direção do analógico esquerdo; sem analógico, para trás. Recarga de 1 s; o deslocamento para em limites e obstáculos, com vinheta mais forte. |
| Protego | Segurar **X** |
| Girar | Analógico direito, em passos de 30° |
| Desenhar | Segurar o gatilho do indicador da mão da varinha, traçar e soltar |
| Lançar a magia preparada | Na mão da varinha, pressionar o **Grip** (botão lateral) ou dar um toque curto no gatilho. Os feitiços de laço usam o gatilho. |
| Folhear o grimório | Na mão oposta à varinha, o gatilho avança e o **Grip** volta |
| Abrir e fechar o menu | Botão **☰** do controle esquerdo ou, como alternativa, clique no analógico direito (**R3**) |

Os analógicos e os botões mantêm suas funções ao trocar a mão da varinha. Em **Controles › Configurar botões**, no visor, Aparato, Protego, correr e menu podem ser trocados entre A, B, X, Y, ☰ e o clique do analógico esquerdo; a escolha fica salva no navegador. No computador, **Shift** corre, **R** executa o Aparato na direção do WASD, **F** segurado ativa o Protego e **M** abre o menu. O botão **Diagnóstico** da aba Controles, ou o parâmetro `?diagnostico` no endereço, mostra um painel com todos os botões e eixos dos controles. Ao fechar a sessão VR, a posição e a rotação do jogador voltam à origem.

### Conjurar no campo de treino

1. Com a varinha, segure o gatilho e desenhe o símbolo em um movimento contínuo. Solte para preparar o feitiço. A cor da ponta indica o preparo.
2. Aponte a varinha para o alvo e dispare. O gesto basta para a **conjuração simples**. Pronunciar o nome correspondente durante o preparo ou na janela de confirmação concede a **conjuração completa**, com efeito mais intenso e os bônus da tabela de dano. Se o microfone ou o serviço estiver indisponível, o gesto continua válido.
3. Para *Wingardium Leviosa*, segure o gatilho para laçar um objeto e solte para arremessá-lo. Para *Accio*, lace o alvo e puxe a ponta da varinha de volta ao corpo, para trás ou para baixo enquanto o laço pulsa. Para orientar o corte de *Diffindo*, desenhe uma reta após preparar o feitiço.

Os oito feitiços do grimório são *Levioso*, *Bombarda*, *Crucio*, *Expelliarmus*, *Wingardium Leviosa*, *Accio*, *Confringo* e *Diffindo*. A página aberta serve como referência visual, independentemente do feitiço preparado. O boneco tem 250 pontos de vida e se recompõe em 3 s após cair. Caixotes, barris e baldes quebram ao chegar a zero e reaparecem em 10 s. [Dano e efeitos dos feitiços](docs/gdd.md#22-alvo-de-treinamento-boneco-de-palha-e-reações-específicas) · [Traçados de referência](src/assets/textures/tracados/)

### Painel, casas e som

No Quest, aponte e use o gatilho para acionar botões, ou segure o **Grip** sobre o painel para arrastá-lo. As abas incluem Introdução, Controles, Como funciona, 8 feitiços, Microfone e Casa. A aba **Microfone** permite escolher a entrada disponível, observar o nível e testar o reconhecimento com o nome de um feitiço. A aba **Casa** troca o estandarte visível na tribuna, pinta o pano da tribuna (toldo, faixas e flâmulas) com as cores da casa e salva a escolha no navegador.

Os sons são sintetizados pela Web Audio API. O áudio começa após a primeira interação. Os sons posicionais acompanham fontes como lanternas, varinha, projéteis e alvos. [Projeto sonoro](docs/gdd.md#27-som-e-posicionamento-espacial)

### Verificação

- **Computador:** a validação em Windows usou Chrome 159 e, para os controles imersivos, WebXR emulado com o perfil Quest 3 do IWER 2.8.0. Os ensaios cobriram conjuração, locomoção, dano, interação com objetos e áudio espacial. O painel integrado foi aprovado em computador. Os ensaios cobriram as seis abas, o arraste em WebXR emulado, o seletor e o diagnóstico de microfone com entradas e reconhecimento simulados, a persistência da casa e o clique espacial.
- **Meta Quest 3 físico, 03/12:** a movimentação e os feitiços funcionaram. A confirmação por voz não funcionou nessa sessão e a velocidade de deslocamento causou desconforto. No visor, seguem pendentes o conforto a 1,0 m/s, a permissão e o reconhecimento pelo microfone físico, a legibilidade e o arraste do painel e a percepção direcional do áudio. [Resultados da Entrega 03](docs/gdd.md#7-entrega-03-e-registro-da-semana-3) · [Histórico da Entrega 02](docs/gdd.md#5-entrega-02-e-registro-da-semana-2)

## Conclusão

O campo de treino permite praticar os oito gestos no computador e no visor, comparar as duas conjurações e observar o efeito dos acertos sobre o boneco e os objetos. A próxima verificação no Quest físico deve reproduzir os controles, a confirmação vocal e a locomoção com as mudanças da Entrega 03.
