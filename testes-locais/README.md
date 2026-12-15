# Testes locais

Os ensaios verificam a conjuração em modo de mesa e em WebXR emulado no computador. A execução requer Node.js 20 ou superior, npm, Google Chrome instalado e acesso à distribuição do A-Frame usada pela cena.

Na raiz do repositório, instale as dependências nas versões do arquivo de bloqueio:

```powershell
npm --prefix testes-locais ci
```

Execute a sequência principal de ensaios, definida em `package.json`, com um único comando:

```powershell
npm --prefix testes-locais test
```

Cada ensaio abre o Chrome em segundo plano e serve a pasta `src/` da mesma cópia do repositório em uma porta efêmera de `127.0.0.1`. Uma falha interrompe a sequência e produz código de saída diferente de zero.

## Casos cobertos

- `modo-mesa.cjs` verifica o giro da câmera com o mouse, o traçado dos quatro feitiços por clique direito ou Shift com clique esquerdo e o disparo por Espaço, botão do painel e clique direito. Confere a origem na ponta da varinha, a independência entre mira e câmera, as reações e o retorno do boneco, o erro lateral, a rejeição do desenho inválido, a substituição de feitiço preparado e os impactos na baliza, no muro e no piso.
- `colisao-feiticos.cjs` verifica o disparo rente à malha do boneco e a explosão de Bombarda no ponto de contato enquanto o boneco está suspenso. Também verifica o foco após o uso de **Mirar no boneco**, o arrasto curto com Shift e o descarte do desenho ao perder o foco.
- `conjuracao-webxr.cjs` verifica a entrada no perfil Meta Quest 3 do IWER com a varinha na mão direita, o preparo dos quatro feitiços, o disparo por Grip e toque curto no gatilho, a independência da mira em relação à cabeça, as reações do boneco, a trajetória e a dissipação após erro lateral, a rejeição de traço inválido e o cancelamento por substituição, menu (aberto pelo ☰), perda de rastreamento e saída da sessão.
- `controles-quest.cjs` verifica, no modo de mesa e no perfil Meta Quest 3 do IWER, a corrida (Shift e clique no analógico esquerdo, razão de 1,5), o Aparato por R e A nas direções trás, frente, lados e diagonal, a recarga, a parada no limite do campo, no boneco e na baliza com quadros de 100 ms e 250 ms, o menu pelo ☰ e pelo clique no analógico direito, o A exclusivo do Aparato, o Protego no X sem repetição e o painel de diagnóstico.
- `pano-casas.cjs` verifica o pano da tribuna com a cor da casa: apenas os vértices verdes da malha da tribuna mudam, a troca ocorre ao vivo para cada casa, a casa salva é aplicada na carga da página e a Sonserina ou a ausência de escolha restauram as cores originais do modelo. Com `CAPTURAS=<pasta>`, grava a tribuna de frente para cada casa.
- `configurar-controles.cjs` verifica, no perfil Meta Quest 3 do IWER, a troca de botões na aba Controles: captura, troca em caso de conflito, botões fixos, ações suspensas durante a captura, restauração do padrão, persistência e armazenamento corrompido ou indisponível, com a varinha em cada mão.
- `tutorial-pratico.cjs` verifica, no modo de mesa e no perfil Meta Quest 3 do IWER, o tutorial no grimório: os 13 passos na ordem (andar, girar, correr, Aparato, virar a página, pegar a varinha, Levioso, Expelliarmus, Accio, Wingardium Leviosa, Protego, ir à estação e Estupefaça), o avanço apenas com a ação real, a varinha ausente até a coleta no pedestal, um feitiço liberado por vez, as páginas bloqueadas, pular liberando tudo, refazer recomeçando do primeiro passo e o desenho em VR com as duas mãos. Com `CAPTURAS=<pasta>`, grava imagens do grimório.
- `protego.cjs` verifica o Protego como bloqueio com tempo perfeito: impacto sem escudo, bloqueio parcial com metade do dano, barreira que expira em 1 s mesmo segurada, recarga com sinal visual, bloqueio perfeito com Estupefaça quando o botão continua segurado, bloqueio perfeito encerrado sem recarga, dois bloqueios perfeitos seguidos, a trava contra apertos repetidos e o espantalho atirador da estação (aviso, atordoamento e falta do modelo).
- `prova-combos.cjs` verifica a prova de combos pelo fluxo real dos feitiços: início pela marca, rodadas de 2, 3 e 4 feitiços sem repetição, gesto não reconhecido, feitiço errado, erro de mira, acertos simples e completos, posições perto (4 m) e longe (7,5 m), Accio e Wingardium Leviosa pelo laço, cancelamento ao sair da área, limites da locomoção na ponte e na área, cinco provas seguidas por **Jogar de novo** e disparos simultâneos no mesmo passo.
- `placar-prova.cjs` verifica o placar e a tela de resultado: tentativas, acertos, precisão e conjurações simples e completas por rodada e no total, deduplicação pelo disparo, promoção tardia pela voz uma única vez, tempos por rodada e total, botão **Jogar de novo** em cinco provas seguidas e cancelamento sem resultado.
- `reacoes-espantalhos.cjs` verifica, nos dois espantalhos inimigos, a reação visível a cada feitiço e a volta à pose da base, sem afetar o boneco de treino nem o outro espantalho. Também cobre Accio pelo laço, caixote arremessado, colisão do jogador, disparos durante Levioso e Accio, Estupefaça durante uma reação e restauração da pose na troca de rodada e no cancelamento da prova. Com `CAPTURAS=<pasta>`, grava uma imagem por feitiço e espantalho.
- `efeito-no-alvo.cjs` verifica que o impacto aparece no espantalho da prova com os oito feitiços no modo de mesa e com os seis de acerto direto no perfil Meta Quest 3 do IWER, com o jogador girado a 0°, 90°, 180° e 270°. A comparação usa renderizações com e sem o efeito. Com `CAPTURAS=<pasta>`, grava as imagens.
- `tracado-apos-girar.cjs` verifica, no perfil Meta Quest 3 do IWER, que o reconhecimento do traço acompanha o giro do jogador pelo analógico a 0°, 90°, 180° e 270°.

## Resultado de referência

Na base `develop` (`184f940`), os três ensaios passaram no Windows com Chrome 159.0.8154.34 e com o perfil Meta Quest 3 do IWER 2.8.0. Foram verificados quatro acertos em modo de mesa, três impactos no cenário, cinco casos de colisão e controles de mesa, oito acertos no perfil emulado (quatro por Grip e quatro por gatilho) e quatro erros laterais em WebXR. A sequência terminou com código de saída zero e sem erros de página. A referência é do computador, incluindo o WebXR emulado.

Na base `develop` (`ba22cf0`), os ensaios `tutorial-pratico.cjs`, `prova-combos.cjs`, `placar-prova.cjs`, `protego.cjs`, `controles-quest.cjs`, `configurar-controles.cjs`, `reacoes-espantalhos.cjs`, `efeito-no-alvo.cjs` e `tracado-apos-girar.cjs` passaram no Windows com Chrome e com o perfil Meta Quest 3 do IWER 2.8.0, executados um por vez. A referência também é do computador.
