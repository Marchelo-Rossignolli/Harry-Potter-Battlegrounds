# Ensaios de voz durante a conjuração

O gesto determina o feitiço. A fala compatível com o nome completo aproximado ou com um núcleo parcial do feitiço preparado concede o bônus de confirmação. A escuta abre no início do traçado e pode confirmar até 1,5 s após o disparo. O ciclo deve continuar disponível quando a fala está ausente, diverge do gesto ou chega tarde.

## Preparação no computador

Com Node.js, Chrome e a dependência `playwright-core` disponíveis, executar na pasta `testes-locais/`:

```powershell
node --test resultado-de-voz.cjs rede-no-reconhecimento.cjs pronuncias-dos-feiticos.cjs confirmacao-do-gesto.cjs
```

O teste de resultado de voz verifica a instalação do simulador antes do primeiro script da página, a seleção da API com e sem prefixo, a ausência das duas APIs e a ordem de entrega dos eventos. Para o ensaio integrado, servir `src/` em porta efêmera de `127.0.0.1` e instalar o simulador em uma página nova antes de abrir o campo:

```js
const { instalarReconhecimentoDeVoz } = require('./reconhecimento-de-voz.cjs');
await page.addInitScript(instalarReconhecimentoDeVoz, { api: 'ambas' });
await page.goto(enderecoDoCampo);
```

Selecionar a mão, desenhar com o botão direito e disparar com Espaço. Observar o preparo na ponta, o reforço visual e a identidade em `feitico-reconhecido`, `feitico-voz` e `feitico-disparado`. Cada chamada a `start()` acrescenta uma escuta a `window.ensaioVoz.sessoes`. Uma escuta pode abranger vários traçados. Guardar o índice da escuta ao abri-la. A lista de resultados acumula os trechos finais, e um parcial substitui a última hipótese ainda provisória. Em `page.evaluate`, usar `sessoes[i].resultado('Levioso', 0.95)` sobre essa lista para entregar uma transcrição final e `sessoes[i].encerrar()` para emitir o término. Após `stop()`, o ensaio controla o resultado e o término. Após `abort()`, ainda pode injetar um resultado tardio na escuta original.

## Regressão da confirmação do gesto

O arquivo `amostra-microfone-pt-br.json` contém 80 registros de uma coleta com microfone em pt-BR. O ensaio `confirmacao-do-gesto.cjs` reprocessa as alternativas de cada registro com `confirmar(alternativas, alvo)`. O mínimo é de 61 confirmações em 68 falas com texto. Cada confirmação deve corresponder ao alvo informado, e os 12 registros vazios devem permanecer neutros. O reprocessamento no Chrome confirmou 61 falas e deixou sete com texto sem confirmação.

O ensaio de escuta contínua verifica a atualização de um parcial até seu resultado final, a reutilização da escuta em outro traçado e a emissão única de `feitico-voz` por conjuração confirmada. Dentro da janela de 1500 ms após o disparo, o evento informa `depoisDoDisparo: true`. Após a janela, a fala deixa de confirmar aquele disparo. A escuta encerra após 4000 ms de ociosidade. Erros `no-speech` e `aborted` permitem prosseguir com o gesto.

## Falha de rede no reconhecimento

Em `testes-locais/`, executar `node --test rede-no-reconhecimento.cjs`. Com o idioma `pt-BR` disponível após a falha na nuvem, a mesma conjuração de Accio deve abrir uma segunda escuta local, favorecer os oito nomes e confirmar “ákio”. Se o pacote ainda requer download, a voz passa a indisponível e o gesto seguinte segue sem nova escuta. Repetir a verificação de indisponibilidade com erro na escuta local e com erro entregue após o disparo, neste último caso com o pacote ausente. Para verificar o erro tardio entre escutas, disparar A, encerrar a escuta de A, iniciar B e entregar o erro de A. A escuta de B deve continuar ouvindo e confirmar sua própria fala. O ensaio injeta os eventos no componente de voz no Chrome.

## Casos na cena integrada

| Caso | Ação | Resultado esperado |
| --- | --- | --- |
| Nome compatível | Traçar Levioso, entregar “Levioso” e disparar. | Confirmação de voz para Levioso e um disparo reforçado de Levioso. |
| Nome divergente | Traçar Levioso e entregar “Bombarda”. | Levioso continua preparado e dispara com potência normal. |
| Silêncio | Traçar Levioso e encerrar a escuta sem resultado. | Disparo normal de Levioso. |
| API ausente | Abrir página nova com `api: 'ausente'`, traçar e disparar. | Aviso de voz indisponível e disparo normal. |
| Permissão negada | Na escuta do gesto, executar `sessoes[i].falhar('not-allowed')`. | Aviso de voz indisponível e disparo normal. |
| Resultado fora de ordem | Traçar A (Levioso) e encerrar sua escuta. Iniciar B (Bombarda) e entregar pela escuta encerrada o resultado de A antes do resultado de B. Concluir B, entregar “Bombarda” à escuta B e disparar. | A entrega tardia não confirma nem substitui B. Só B recebe o reforço e há um único disparo, de Bombarda. |
| Cancelamento pelo menu | Traçar A, reabrir o menu de mão e entregar A durante o menu. Repetir em sessão nova, entregando A após fechar o menu e iniciar B. Concluir B com sua própria fala e disparar. | O menu cancela A. A resposta antiga não rearma a varinha nem confirma B. B completa normalmente com a própria fala. |
| Mesmo nome em dois traçados | Repetir o caso fora de ordem usando Levioso em A e B. Entregar só a fala de A e disparar B. | B dispara com potência normal. A igualdade do nome não permite aplicar a confirmação antiga. |

Para o cancelamento, usar a seleção de mão dentro da sessão XR com controle emulado ou físico. Registrar a sequência observada, o feitiço e a presença de reforço por disparo.

## Pronúncia dos oito feitiços

Executar `node --test pronuncias-dos-feiticos.cjs` em `testes-locais/`. Para cada combinação de feitiço e idioma, o ensaio entrega uma transcrição final ao componente `comando-voz` pelo simulador. Cada amostra deve confirmar uma única vez o feitiço preparado. Em particular, Wingardium Leviosa deve conservar o nome composto, e Accio deve aceitar o som de K. A grafia “ásio” exercita a compatibilidade com a leitura alternativa.

| Feitiço | Pronúncia em inglês | Aproximação em pt-BR | Transcrições simuladas em pt-BR | Transcrições simuladas em en-US |
| --- | --- | --- | --- | --- |
| Levioso | lev-ee-OH-soh | lê-vi-Ô-sô | leviôso | levioso, levi oh so |
| Bombarda | bom-BAR-dah | bom-BAR-da | bombarda | bombarda, bomb ardah |
| Crucio | KROO-see-oh | CRU-ci-ô | crússio, crucio, cruciu | crucio, kroo see oh, crew see oh |
| Expelliarmus | ex-PELL-ee-ARE-muss | ex-PÉ-li-AR-mus | expeliarmus | expelliarmus, expelli armus |
| Wingardium Leviosa | win-GAR-dee-um lev-ee-OH-sa | uin-GAR-di-um lê-vi-Ô-sa | uingárdium leviôsa | wingardium leviosa |
| Accio | AK-ee-oh | Á-ki-ô | áquio, aquiô, ákio, ásio | accio, akio |
| Confringo | kon-FRING-goh | con-FRIN-gô | confringo, com fringo | confringo, con fringo |
| Diffindo | dih-FIN-doh | di-FIN-dô | difindô, di findo | Diffindo, dih fin doh |

As maiúsculas indicam a sílaba tônica. Para Levioso, o projeto adota por analogia a tônica de Leviosa e a terminação em “o”. As duas últimas colunas contêm entradas sintéticas para repetir o ensaio. [Fantasy Topics, lista de feitiços](https://fantasytopics.com/harry-potter-spells-list/)

No ensaio com microfone, configurar primeiro `pt-BR` e depois `en-US`. Pronunciar os oito nomes de acordo com a coluna correspondente, dez vezes por nome e idioma. Registrar as alternativas efetivamente retornadas, os acertos, as trocas, as rejeições e a latência por configuração. Comparar em especial o som de K de Accio e a distinção entre Levioso e Wingardium Leviosa.

## Ensaio com microfone

A coleta histórica de 80 emissões inclui dez falas de Sectumsempra, hoje em backlog. Entre os sete nomes que permanecem na Entrega 03, a referência é de 51 confirmações em 58 emissões com texto e 12 vazias neutras. Diffindo tem cobertura sintética nos dois idiomas e requer coleta própria com microfone.

Abrir a cena sem o simulador, conceder acesso ao microfone no Chrome, traçar Levioso e pronunciar o nome durante o preparo. Repetir com nome divergente e com silêncio. Registrar navegador, dispositivo de entrada, idioma, transcrição obtida, feitiço disparado e reforço observado. Registrar em separado qualquer execução no Quest físico, com a versão do navegador e o controle utilizado.
