# Testes locais

Os ensaios verificam a conjuração em modo de mesa e em WebXR emulado no computador. A execução requer Node.js 20 ou superior, npm, Google Chrome instalado e acesso à distribuição do A-Frame usada pela cena.

Na raiz do repositório, instale as dependências nas versões do arquivo de bloqueio:

```powershell
npm --prefix testes-locais ci
```

Execute os três ensaios com um único comando:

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
- `tutorial-pratico.cjs` verifica o início automático do tutorial, as dez etapas na ordem (andar, girar, correr, Aparato, painel, grimório, feitiço no boneco, conjuração completa, Protego e laço num objeto), o avanço apenas com a ação real (andar sem correr, Aparato recusado, painel só aberto, acerto em objeto e laço no boneco não concluem), a saída pelo gesto quando a voz está indisponível ou após 20 s, o fim em treino livre sem deslocar o jogador, pular e refazer pela aba Tutorial do painel, a tecla F sem entrar no VR e a faixa de instrução fora do cone de mira de ±12°. No perfil Meta Quest 3, as cinco primeiras etapas são concluídas pelos controles.

## Resultado de referência

Na base `develop` (`184f940`), os três ensaios passaram no Windows com Chrome 159.0.8154.34 e com o perfil Meta Quest 3 do IWER 2.8.0. Foram verificados quatro acertos em modo de mesa, três impactos no cenário, cinco casos de colisão e controles de mesa, oito acertos no perfil emulado (quatro por Grip e quatro por gatilho) e quatro erros laterais em WebXR. A sequência terminou com código de saída zero e sem erros de página. A referência é do computador, incluindo o WebXR emulado.
