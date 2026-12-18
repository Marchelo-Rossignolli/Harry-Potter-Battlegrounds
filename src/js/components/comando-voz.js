/* global AFRAME */
/**
 * Confirma por voz o feitiço preparado pelo gesto.
 *
 * A voz é um bônus de confirmação: compara a fala apenas com o feitiço do gesto,
 * nunca escolhe nem troca o feitiço e nunca causa falha. Silêncio, transcrição
 * vazia, fala não reconhecida ou serviço indisponível deixam o feitiço sair
 * normalmente pelo gesto, sem penalidade.
 *
 * A escuta abre no início do traço (`tracado-iniciado`), segue enquanto o feitiço
 * está preparado e permanece aberta por um breve intervalo após o disparo, para
 * captar a fala dita junto com o movimento.
 *
 * Escuta contínua (`continua`, padrão): depois de aquecida (primeiro traço, entrada em VR ou
 * `aquecer()` após a permissão do microfone na página 2D), a escuta fica aberta durante a sessão e
 * reabre sozinha quando o serviço a encerra (`end`), para que a fala dita durante o traço já seja
 * ouvida, sem esperar o serviço iniciar. O estado `ouvindo` continua restrito à conjuração; fora dela,
 * a escuta aquecida fica em `inativo`. Encerramentos muito rápidos em sequência (5 abaixo de 1 s)
 * desligam o aquecimento até o próximo traço; a página oculta também o desliga.
 * Repouso (`repouso`, ms): no Quest, cada `start()` do reconhecedor toca um bipe do sistema. Sem
 * traço, preparo ou disparo há mais de `repouso`, a escuta aquecida deixa de reabrir quando o serviço
 * a encerra e volta a abrir no próximo traço. Assim, com o jogador parado, não há bipes periódicos.
 * Com `repouso: 0` (padrão), a escuta só reabre sozinha enquanto há um traço em curso (do
 * `tracado-iniciado` ao reconhecimento, cancelamento ou falha, no máximo `TRACO_MAX`) ou um feitiço a
 * confirmar; a fala dita durante o traço continua valendo.
 * Latência: cada confirmação leva `latencia` (ms do fim da fala, `speechend`, até a confirmação; 0
 * quando a confirmação chega com a fala ainda em curso) e `aquecida` (se a escuta já estava aberta no
 * início do traço). As últimas medições ficam em `medicoes` e no console (`[hpb-voz]`).
 *
 * Eventos emitidos na cena:
 * - `voz-estado` {estado: 'inativo' | 'ouvindo' | 'confirmado' | 'indisponivel'};
 * - `feitico-voz` {feitico, falado, pontos, confianca, confirmado: true, depoisDoDisparo},
 *   apenas quando a fala confirma o feitiço preparado;
 * - `voz-erro` {erro, local, mensagem}, a cada erro do reconhecimento, inclusive os neutros,
 *   para o diagnóstico da aba Microfone; o último fica em `ultimoErro`.
 *
 * API usada pela aba Microfone do painel:
 * - `definirFaixa(track)`: microfone escolhido (MediaStreamTrack), passado a `start()` quando o
 *   navegador aceita; null volta à entrada padrão;
 * - `pausarEscuta(pausar)`: encerra e impede a escuta enquanto o teste de reconhecimento usa o serviço;
 * - `reativar()`: sai do estado `indisponivel` depois de um teste bem-sucedido ou de uma nova permissão.
 * - `aquecer()`: abre a escuta contínua antes do primeiro traço (botão "Ativar microfone" da página 2D).
 */
(() => {
  const NOMES = {
    levioso: 'Levioso',
    bombarda: 'Bombarda',
    crucio: 'Crucio',
    expelliarmus: 'Expelliarmus',
    'wingardium-leviosa': 'Wingardium Leviosa',
    accio: 'Accio',
    confringo: 'Confringo',
    diffindo: 'Diffindo',
    // PROVISÓRIO: Glacius e Depulso entram com gestos temporários (ver tracado-varinha.js).
    glacius: 'Glacius',
    depulso: 'Depulso'
  };

  // Chaves de pronúncia: a primeira segue a pronúncia de referência do GDD
  // (Accio com som de K, "AK-ee-oh"); as demais aceitam a grafia literal e as
  // transcrições aportuguesadas mais comuns.
  const PRONUNCIAS = {
    levioso: ['leviôso', 'Levioso'],
    bombarda: ['Bombarda'],
    crucio: ['crussio', 'Crucio'],
    expelliarmus: ['expeliarmus', 'Expelliarmus'],
    'wingardium-leviosa': ['uingardium leviosa', 'Wingardium Leviosa'],
    accio: ['akio', 'Accio'],
    confringo: ['Confringo'],
    diffindo: ['difindô', 'Diffindo'],
    // Glacius: "GLAY-shee-us"; em pt-BR também sai "glácius" ou "glêicius".
    glacius: ['gleicius', 'Glacius'],
    // Depulso: "deh-PUL-soh"; a transcrição em pt-BR costuma separar "de pulso".
    depulso: ['Depulso'],
    // Fora da Entrega 03 (backlog): mantido para reavaliar as falas já gravadas.
    sectumsempra: ['sektum sempra', 'Sectumsempra']
  };

  // Aproxima grafias que o reconhecimento em pt-BR e en-US costuma trocar.
  function chaveFonetica(texto) {
    return texto
      .normalize('NFD').replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z ]+/g, ' ')
      .replace(/(^| )u(?=[aeio])/g, '$1v')
      .replace(/ph/g, 'f')
      .replace(/(ch|sh|x)/g, 's')
      .replace(/qu|q|ck|c(?![eiy])|k/g, 'k')
      .replace(/c/g, 's')
      .replace(/z/g, 's')
      .replace(/w/g, 'v')
      .replace(/y/g, 'i')
      .replace(/h/g, '')
      // Leituras segmentadas em inglês: "kroo see oh" equivale a "crucio".
      .replace(/oo/g, 'u')
      .replace(/ee/g, 'i')
      .replace(/([a-z])\1+/g, '$1')
      // Vogal átona final: "armus" e "armos", "cruciu" e "crucio" se equivalem.
      .replace(/u(?=s?( |$))/g, 'o')
      // Nasal antes de consoante ou no fim da palavra: "com" e "con", "sempra" e "senpra".
      .replace(/m(?=[^aeiou ]|$| )/g, 'n')
      .replace(/ +/g, ' ')
      .trim();
  }

  // Esqueleto da palavra: vogais preservadas e consoantes agrupadas pelo ponto
  // de articulação, sem a nasal que só alonga a vogal. "supra" e "sempra" ficam
  // próximos, pois mantêm a sequência de sons principal.
  function esqueleto(chave) {
    return chave
      .replace(/n(?=[^aeiou ]|$)/g, '')
      .replace(/[pbmfv]/g, 'B')
      .replace(/[tdnszlr]/g, 'T')
      .replace(/[kgj]/g, 'K')
      .replace(/([A-Z])\1+/g, '$1');
  }

  function distancia(a, b) {
    const linha = Array.from({length: b.length + 1}, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      let diagonal = linha[0];
      linha[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const acima = linha[j];
        linha[j] = Math.min(linha[j] + 1, linha[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
        diagonal = acima;
      }
    }
    return linha[b.length];
  }

  function semelhanca(a, b) {
    if (!a || !b) return 0;
    return 1 - distancia(a, b) / Math.max(a.length, b.length);
  }

  // Forma oral: sem a nasal que só alonga a vogal ("tum sempra" e "tu supra").
  const oral = chave => chave.replace(/n(?=[^aeiou]|$)/g, '');

  const juntar = texto => texto.replace(/ /g, '').replace(/([a-z])\1+/g, '$1');

  // Chaves de todos os nomes com pronúncia; a classificação usa só os ativos (NOMES).
  const CHAVES = Object.entries(PRONUNCIAS).flatMap(([feitico, formas]) => formas.map(forma => {
    const chave = chaveFonetica(forma);
    return {feitico, chave: juntar(chave), palavras: chave.split(' ').length};
  }));

  // Trechos de cada chave aceitos como núcleo parcial da fala: o início do nome
  // a partir de 3 letras ("com" em Confringo, "levio" em Levioso) e qualquer
  // trecho a partir de 4 letras ("garde", "sempra", "leviosa"). Um trecho é
  // comparado inteiro com cada palavra ou sequência de palavras da fala.
  function trechos(chave, minimoInicio, minimoMeio) {
    const lista = [];
    for (let inicio = 0; inicio < chave.length; inicio++) {
      const minimo = inicio === 0 ? minimoInicio : minimoMeio;
      for (let fim = inicio + minimo; fim <= chave.length; fim++) {
        if (fim - inicio < chave.length) lista.push(chave.slice(inicio, fim));
      }
    }
    return [...new Set(lista)];
  }

  const ALVOS = {};
  for (const {feitico, chave, palavras} of CHAVES) {
    (ALVOS[feitico] ||= []).push({
      chave,
      palavras,
      trechos: trechos(chave, 3, 4),
      orais: trechos(oral(chave), 4, 4),
      esqueletos: trechos(esqueleto(chave), 4, 4)
    });
  }

  // Limiares da confirmação: nome completo aproximado, núcleo parcial quase exato
  // ou esqueleto do núcleo quase exato. Núcleos de 3 letras exigem igualdade.
  const CONFIRMACAO = {completo: 0.55, parcial: 0.8, esqueleto: 0.85};

  function melhorTrecho(janela, lista, limiar) {
    let melhor = 0;
    for (const trecho of lista) {
      if (Math.abs(trecho.length - janela.length) > 2) continue;
      const pontos = semelhanca(janela, trecho);
      if (trecho.length === 3 && pontos < 1) continue;
      if (pontos >= limiar && pontos > melhor) melhor = pontos;
    }
    return melhor;
  }

  /**
   * Pontua a fala apenas contra o feitiço preparado.
   * Retorna o melhor critério atendido, ou null quando nenhum é atendido.
   */
  function pontuarAlvo(texto, feitico, limites = CONFIRMACAO) {
    const palavras = chaveFonetica(texto).split(' ').filter(Boolean);
    let melhor = null;
    const considerar = (criterio, pontos, limiar, janela) => {
      if (pontos < limiar) return;
      const folga = pontos - limiar;
      if (!melhor || folga > melhor.folga) melhor = {criterio, pontos, folga, janela};
    };
    for (const alvo of ALVOS[feitico] || []) {
      for (let tamanho = 1; tamanho <= alvo.palavras + 2; tamanho++) {
        for (let i = 0; i + tamanho <= palavras.length; i++) {
          const janela = juntar(palavras.slice(i, i + tamanho).join(' '));
          considerar('completo', semelhanca(janela, alvo.chave), limites.completo, janela);
          if (janela.length < 3) continue;
          considerar('parcial', melhorTrecho(janela, alvo.trechos, limites.parcial), limites.parcial, janela);
          const semNasal = oral(janela);
          if (semNasal.length >= 4) {
            considerar('parcial', melhorTrecho(semNasal, alvo.orais, limites.parcial), limites.parcial, janela);
          }
          const forma = esqueleto(janela);
          if (forma.length >= 6) {
            considerar('esqueleto', melhorTrecho(forma, alvo.esqueletos, limites.esqueleto), limites.esqueleto, janela);
          }
        }
      }
    }
    return melhor;
  }

  /**
   * Confirma o feitiço preparado a partir das transcrições disponíveis.
   * Cada item é {transcript, confidence}. Retorna null quando nenhuma confirma.
   */
  function confirmar(alternativas, feitico, limites = CONFIRMACAO) {
    let resultado = null;
    alternativas.forEach(({transcript, confidence}) => {
      if (!transcript || !transcript.trim()) return;
      const achado = pontuarAlvo(transcript, feitico, limites);
      if (achado && (!resultado || achado.folga > resultado.folga)) {
        resultado = {feitico, falado: transcript, pontos: achado.pontos, criterio: achado.criterio,
          folga: achado.folga, confianca: confidence};
      }
    });
    return resultado;
  }

  // Classificação entre os 8 nomes, mantida para os ensaios de pronúncia.
  // Compara janelas de até duas palavras além do tamanho do nome, sem espaços.
  // Nomes curtos exigem semelhança maior, pois um erro pesa mais neles.
  function pontuar(texto, limiar) {
    const palavras = chaveFonetica(texto).split(' ').filter(Boolean);
    const porFeitico = new Map();
    for (const {feitico, chave, palavras: n} of CHAVES) {
      if (!NOMES[feitico]) continue;
      const minimo = limiar + (chave.length <= 5 ? 0.12 : 0);
      for (let tamanho = Math.max(1, n - 1); tamanho <= n + 2; tamanho++) {
        for (let i = 0; i + tamanho <= palavras.length; i++) {
          const pontos = semelhanca(juntar(palavras.slice(i, i + tamanho).join(' ')), chave);
          const atual = porFeitico.get(feitico);
          if (!atual || pontos - minimo > atual.pontos - atual.minimo) {
            porFeitico.set(feitico, {feitico, pontos, minimo, inicio: i, fim: i + tamanho});
          }
        }
      }
    }
    const candidatos = Object.keys(NOMES).map(feitico =>
      porFeitico.get(feitico) || {feitico, pontos: 0, minimo: 1, inicio: 0, fim: 0});
    // Um nome contido no trecho de outro nome aceito cede a vez ao mais longo:
    // "wingardium leviosa" não concorre com "Levioso" pela palavra "leviosa".
    const aceitos = candidatos.filter(c => c.pontos >= c.minimo);
    return candidatos
      .filter(c => !aceitos.some(o => o !== c && o.fim - o.inicio > c.fim - c.inicio &&
        o.inicio <= c.inicio && c.fim <= o.fim))
      .sort((a, b) => b.pontos - a.pontos);
  }

  function identificar(alternativas, limiar = 0.62, margem = 0.12) {
    let resultado = null;
    alternativas.forEach(({transcript, confidence}, ordem) => {
      const [primeiro, segundo = {pontos: 0}] = pontuar(transcript, limiar);
      const pontos = primeiro.pontos * (1 - 0.04 * ordem);
      if (primeiro.pontos < primeiro.minimo || primeiro.pontos - segundo.pontos < margem) return;
      if (!resultado || pontos > resultado.pontos) {
        resultado = {feitico: primeiro.feitico, falado: transcript, pontos, confianca: confidence};
      }
    });
    return resultado;
  }

  // Uma fala começada até este tempo (ms) antes do traço ainda vale para ele.
  const ANTECIPACAO = 1500;
  // Traço sem reconhecimento, cancelamento nem falha deixa de contar como em curso depois deste tempo.
  const TRACO_MAX = 10000;

  // Erros que impedem a escuta em qualquer modo.
  const ERROS_FATAIS = ['not-allowed', 'service-not-allowed', 'language-not-supported'];
  // Erros do serviço em nuvem: a escuta passa ao processamento local, se instalado.
  const ERROS_NUVEM = ['network'];
  // Erros neutros: silêncio ou escuta interrompida não alteram o feitiço nem o estado.
  // ('no-speech', 'aborted', 'audio-capture' e demais caem aqui.)

  AFRAME.registerComponent('comando-voz', {
    schema: {
      idioma: {default: 'pt-BR'},
      local: {default: true},
      // Tempo de escuta após o disparo, para a fala dita junto com o movimento.
      graca: {default: 1500},
      // Tempo sem conjuração até a escuta fechar (ou, na escuta contínua, voltar a `inativo`).
      ocioso: {default: 4000},
      // Mantém a escuta aberta durante a sessão, reabrindo no `end`.
      continua: {default: true},
      repouso: {default: 0}
    },

    init() {
      this.Reconhecimento = window.SpeechRecognition || window.webkitSpeechRecognition;
      this.sessao = 0;
      this.alvo = null;
      this.armado = false;
      this.confirmado = false;
      this.falas = [];
      this.inicio = 0;
      this.inicioTraco = 0;
      this.reinicios = 0;
      this.aquecida = false;        // escuta contínua ligada
      this.reaquecer = false;       // religar ao sair da pausa da aba Microfone
      this.falhasRapidas = 0;
      this.fimDaFala = 0;           // último `speechend` da escuta atual
      this.tracoAquecido = false;   // a escuta já estava aberta no início do traço
      this.medicoes = [];
      this.onTraco = () => this.iniciarTraco();
      this.onEnterVR = () => this.aquecer();
      this.onVisibilidade = () => {
        if (document.visibilityState === 'hidden') this.desaquecer();
      };
      this.el.addEventListener('enter-vr', this.onEnterVR);
      document.addEventListener('visibilitychange', this.onVisibilidade);
      this.onReconhecido = event => this.preparar(event.detail.feitico);
      this.onDisparado = () => this.disparar();
      this.onCancelado = () => this.cancelar();
      this.onFalhou = () => this.cancelar(true);
      this.el.addEventListener('tracado-iniciado', this.onTraco);
      this.el.addEventListener('feitico-reconhecido', this.onReconhecido);
      this.el.addEventListener('feitico-disparado', this.onDisparado);
      this.el.addEventListener('feitico-cancelado', this.onCancelado);
      this.el.addEventListener('feitico-falhou', this.onFalhou);
      this.definirEstado(this.Reconhecimento ? 'inativo' : 'indisponivel');
      // O processamento local só é usado quando o idioma já está instalado;
      // caso contrário, a escuta segue pela nuvem.
      this.localDisponivel = false;
      this.nuvemIndisponivel = false;
      this.pausada = false;
      this.ultimoErro = null;
      this.verificarLocal();
    },

    // API da aba Microfone ---------------------------------------------------------

    definirFaixa(faixa) {
      this.faixa = faixa || null;
      // A escuta aberta segue com a entrada antiga; a próxima já usa a faixa nova.
      if (this.reconhecimento && !this.armado && !this.alvo) {
        this.encerrar();
        // Escuta contínua: reabre já com a faixa nova.
        if (this.aquecida) this.abrir(false);
      }
    },

    pausarEscuta(pausar = true) {
      const estava = this.pausada;
      this.pausada = Boolean(pausar);
      if (this.pausada) {
        if (!estava) this.reaquecer = this.aquecida;
        this.encerrar();
      } else if (estava && this.reaquecer) {
        this.reaquecer = false;
        this.aquecer();
      }
    },

    // Abre a escuta contínua sem conjuração em curso: o estado segue `inativo`.
    aquecer() {
      if (!this.data.continua || !this.Reconhecimento) return;
      this.aquecida = true;
      this.falhasRapidas = 0;
      this.ultimaAcao = performance.now();
      this.abrir(false);
    },

    // Desliga a escuta contínua; uma conjuração em curso termina normalmente.
    desaquecer() {
      this.aquecida = false;
      if (!this.alvo && !this.armado) this.encerrar();
    },

    reativar() {
      this.nuvemIndisponivel = false;
      this.ultimoErro = null;
      return this.verificarLocal().then(() => {
        if (this.Reconhecimento && this.estado === 'indisponivel') this.definirEstado('inativo');
        return this.estado;
      });
    },

    remove() {
      this.aquecida = false;
      this.encerrar();
      this.el.removeEventListener('enter-vr', this.onEnterVR);
      document.removeEventListener('visibilitychange', this.onVisibilidade);
      this.el.removeEventListener('tracado-iniciado', this.onTraco);
      this.el.removeEventListener('feitico-reconhecido', this.onReconhecido);
      this.el.removeEventListener('feitico-disparado', this.onDisparado);
      this.el.removeEventListener('feitico-cancelado', this.onCancelado);
      this.el.removeEventListener('feitico-falhou', this.onFalhou);
    },

    definirEstado(estado) {
      if (this.estado === estado) return;
      this.estado = estado;
      this.el.emit('voz-estado', {estado}, false);
    },

    verificarLocal() {
      const disponivel = this.Reconhecimento?.available;
      if (!this.data.local || !disponivel) return Promise.resolve(this.localDisponivel = false);
      return disponivel.call(this.Reconhecimento, {langs: [this.data.idioma], processLocally: true})
        .then(estado => { this.localDisponivel = estado === 'available'; })
        .catch(() => { this.localDisponivel = false; })
        .then(() => this.localDisponivel);
    },

    // Traço começado e ainda sem reconhecimento, cancelamento ou falha.
    tracando() {
      return Boolean(this.tracoEmCurso) && performance.now() - this.inicioTraco < TRACO_MAX;
    },

    // Sem ação do jogador há mais de `repouso`: a escuta aquecida espera o próximo traço.
    emRepouso() {
      return performance.now() - (this.ultimaAcao ?? 0) >= this.data.repouso;
    },

    // Ciclo da conjuração -------------------------------------------------------

    iniciarTraco() {
      clearTimeout(this.timerOcioso);
      this.inicioTraco = performance.now();
      this.ultimaAcao = this.inicioTraco;
      this.tracoEmCurso = true;
      this.tracoAquecido = Boolean(this.reconhecimento);
      if (this.data.continua && this.Reconhecimento) {
        this.aquecida = true;
        this.falhasRapidas = 0;
      }
      // Com um feitiço armado, o novo toque pode ser só o disparo: as falas
      // anteriores continuam valendo até o traço novo cancelar o feitiço.
      if (!this.armado) {
        // Um feitiço disparado há pouco, sem confirmação, pode ainda ter fala
        // pendente no serviço: a escuta é reiniciada para não atribuí-la ao novo traço.
        // Na escuta contínua, a escuta não é reiniciada (o serviço demoraria a voltar): as falas
        // anteriores são descartadas e só trechos novos contam.
        const pendente = this.alvo && !this.confirmado;
        clearTimeout(this.timerGraca);
        this.alvo = null;
        this.confirmado = false;
        this.falas = [];
        this.inicio = this.inicioTraco;
        if (pendente && !this.data.continua) this.reiniciarEscuta();
      }
      this.abrir();
    },

    preparar(feitico) {
      clearTimeout(this.timerOcioso);
      clearTimeout(this.timerGraca);
      this.alvo = feitico;
      this.armado = true;
      this.tracoEmCurso = false;
      this.ultimaAcao = performance.now();
      this.confirmado = false;
      this.reinicios = 0;
      this.abrir();
      this.avaliar();
    },

    disparar() {
      this.armado = false;
      this.tracoEmCurso = false;
      this.ultimaAcao = performance.now();
      if (this.confirmado || !this.alvo) {
        this.alvo = null;
        this.agendarFechamento();
        return;
      }
      // A fala costuma acompanhar o disparo: a confirmação ainda vale por um instante.
      this.timerGraca = setTimeout(() => {
        this.alvo = null;
        this.agendarFechamento();
      }, this.data.graca);
    },

    cancelar(falhou = false) {
      this.armado = false;
      this.tracoEmCurso = false;
      this.alvo = null;
      this.confirmado = false;
      clearTimeout(this.timerGraca);
      this.inicio = performance.now();
      this.falas = [];
      // Uma fala do feitiço cancelado ainda pode chegar depois, sem como ser
      // distinguida de uma fala nova. A escuta é reiniciada para descartá-la.
      if (this.reconhecimento) {
        // Na escuta contínua, basta descartar as falas: reiniciar atrasaria a próxima conjuração.
        if (!this.data.continua) this.reiniciarEscuta();
        // Substituição por um traço novo, já em andamento: a escuta reabre para ele.
        // Menu, perda de rastreamento e saída da sessão cancelam sem traço.
        const tracando = !falhou && Boolean(this.el.components['tracado-varinha']?.drawing);
        if (tracando) {
          this.inicio = this.inicioTraco;
          this.abrir();
          return;
        }
        if (this.estado !== 'indisponivel') this.definirEstado('inativo');
      }
      this.agendarFechamento();
    },

    // Descarta a escuta atual e tudo o que ela ainda entregaria.
    reiniciarEscuta() {
      if (!this.reconhecimento) return;
      this.sessao++;
      const antigo = this.reconhecimento;
      this.reconhecimento = null;
      antigo.abort();
    },

    agendarFechamento() {
      clearTimeout(this.timerOcioso);
      this.timerOcioso = setTimeout(() => {
        if (this.alvo || this.armado) return;
        // Escuta contínua: a escuta segue aberta; só o estado volta a `inativo`.
        if (this.aquecida && this.reconhecimento) {
          this.falas = [];
          this.confirmado = false;
          if (this.estado !== 'indisponivel') this.definirEstado('inativo');
          return;
        }
        this.encerrar();
      }, this.data.ocioso);
    },

    // Latência da confirmação: do fim da fala (`speechend`) até agora; 0 se a fala ainda não terminou.
    medir() {
      const agora = performance.now();
      const latencia = this.fimDaFala >= this.inicio ? Math.round(agora - this.fimDaFala) : 0;
      const medicao = {latencia, aquecida: this.tracoAquecido, desdeTraco: Math.round(agora - this.inicioTraco)};
      this.medicoes.push(medicao);
      if (this.medicoes.length > 20) this.medicoes.shift();
      console.debug?.('[hpb-voz]', JSON.stringify(medicao));
      return medicao;
    },

    avaliar() {
      if (!this.alvo || this.confirmado) return;
      const recentes = this.falas.filter(fala => fala.tempo >= this.inicio);
      if (!recentes.length) return;
      // Cada trecho isolado e a sequência inteira, para falas partidas em dois resultados.
      const alternativas = recentes.flatMap(fala => fala.alternativas);
      alternativas.push({transcript: recentes.map(fala => fala.alternativas[0]?.transcript || '').join(' '),
        confidence: 0});
      const achado = confirmar(alternativas, this.alvo);
      if (!achado) return;
      this.confirmado = true;
      const {latencia, aquecida} = this.medir();
      this.el.emit('feitico-voz', {
        feitico: achado.feitico, falado: achado.falado, pontos: achado.pontos,
        confianca: achado.confianca, confirmado: true, depoisDoDisparo: !this.armado, latencia, aquecida
      }, false);
      this.definirEstado('confirmado');
      if (!this.armado) {
        clearTimeout(this.timerGraca);
        this.alvo = null;
        this.agendarFechamento();
      }
    },

    // Escuta ---------------------------------------------------------------------

    // `ouvir`: há conjuração em curso e o estado passa a `ouvindo`; sem ela (aquecimento), o estado
    // não muda.
    abrir(ouvir = true) {
      if (this.pausada || this.estado === 'indisponivel' || this.verificandoLocal) return;
      if (this.nuvemIndisponivel && !this.localDisponivel) {
        this.aquecida = false;
        this.definirEstado('indisponivel');
        return;
      }
      if (this.reconhecimento) {
        if (ouvir && !this.confirmado && this.estado !== 'ouvindo') this.definirEstado('ouvindo');
        return;
      }
      const sessao = ++this.sessao;
      const inicioSessao = performance.now();
      this.fimDaFala = 0;
      const reconhecimento = new this.Reconhecimento();
      reconhecimento.lang = this.data.idioma;
      reconhecimento.maxAlternatives = 5;
      reconhecimento.continuous = true;
      // Resultados parciais chegam antes do fim da fala e cobrem falas rápidas,
      // interrompidas pelo disparo.
      reconhecimento.interimResults = true;
      // A lista de nomes favorecidos só é aceita no processamento local; na nuvem,
      // o Chrome responde com o erro `phrases-not-supported`.
      const local = this.data.local && this.localDisponivel && 'processLocally' in reconhecimento;
      if (local) reconhecimento.processLocally = true;
      if (local && window.SpeechRecognitionPhrase && 'phrases' in reconhecimento) {
        reconhecimento.phrases = Object.values(NOMES).map(nome => new window.SpeechRecognitionPhrase(nome, 5));
      }
      const trechosDaSessao = [];
      reconhecimento.onresult = event => {
        // Um resultado atrasado de uma escuta anterior é descartado.
        if (sessao !== this.sessao) return;
        // Um resultado pela nuvem mostra que o serviço voltou a responder.
        if (!local) this.nuvemIndisponivel = false;
        const agora = performance.now();
        for (let i = event.resultIndex ?? 0; i < event.results.length; i++) {
          const resultado = event.results[i];
          const alternativas = Array.from(resultado, item => ({transcript: item.transcript, confidence: item.confidence}));
          // Resultados parciais do mesmo trecho substituem o anterior.
          const trecho = trechosDaSessao[i];
          if (trecho) {
            Object.assign(trecho, {tempo: agora, alternativas});
            // Fala em andamento quando o traço começou (as falas foram zeradas): volta a valer se
            // começou até `ANTECIPACAO` ms antes do traço; falas mais antigas continuam descartadas.
            if (!this.falas.includes(trecho) && trecho.criado >= this.inicio - ANTECIPACAO) {
              this.falas.push(trecho);
            }
          } else {
            trechosDaSessao[i] = {tempo: agora, criado: agora, alternativas};
            this.falas.push(trechosDaSessao[i]);
          }
        }
        this.avaliar();
      };
      reconhecimento.onspeechend = () => {
        if (sessao === this.sessao) this.fimDaFala = performance.now();
      };
      reconhecimento.onerror = event => {
        this.ultimoErro = {erro: event.error, local, mensagem: event.message || '', tempo: Date.now()};
        this.el.emit('voz-erro', {erro: event.error, local, mensagem: event.message || ''}, false);
        // Uma falha da nuvem vale mesmo quando chega depois do disparo: ela indica
        // que as próximas escutas em nuvem também falharão.
        if (ERROS_NUVEM.includes(event.error) && !local) {
          // A escuta que falhou é descartada antes do próprio encerramento,
          // para não reabrir pela nuvem.
          if (sessao === this.sessao) {
            this.sessao++;
            this.reconhecimento = null;
          }
          this.recorrerAoLocal();
          return;
        }
        if (sessao !== this.sessao) return;
        if (ERROS_NUVEM.includes(event.error) || ERROS_FATAIS.includes(event.error)) {
          // No modo local, um erro de rede não tem alternativa.
          this.aquecida = false;
          this.definirEstado('indisponivel');
          this.encerrar();
        }
        // Demais erros, como 'no-speech' e 'aborted', são neutros.
      };
      reconhecimento.onend = () => {
        if (sessao !== this.sessao) return;
        this.reconhecimento = null;
        // O serviço encerra a escuta contínua após um silêncio; ela é reaberta enquanto ainda houver
        // feitiço a confirmar e, na escuta contínua, enquanto estiver aquecida. Encerramentos muito
        // rápidos em sequência (serviço recusando) desligam o aquecimento até o próximo traço.
        this.falhasRapidas = performance.now() - inicioSessao < 1000 ? this.falhasRapidas + 1 : 0;
        if (this.falhasRapidas >= 5) this.aquecida = false;
        const conjurando = Boolean(this.armado || this.alvo);
        if (this.estado === 'indisponivel') return;
        if (conjurando && this.reinicios++ < 3) {
          this.abrir();
        } else if (this.aquecida && (conjurando || this.tracando() || !this.emRepouso())) {
          this.abrir(conjurando || this.estado === 'ouvindo');
        } else if (this.estado === 'ouvindo') {
          this.definirEstado('inativo');
        }
      };
      this.reconhecimento = reconhecimento;
      try {
        // Uma faixa de microfone escolhida (`faixa`, MediaStreamTrack) é usada quando
        // o navegador aceita; caso contrário, vale a entrada padrão do sistema.
        if (this.faixa?.readyState === 'live') {
          try {
            reconhecimento.start(this.faixa);
          } catch (erro) {
            reconhecimento.start();
          }
        } else {
          reconhecimento.start();
        }
        if (this.confirmado) this.definirEstado('confirmado');
        else if (ouvir) this.definirEstado('ouvindo');
      } catch (erro) {
        this.reconhecimento = null;
        this.aquecida = false;
        this.definirEstado('indisponivel');
      }
    },

    // Falha da nuvem: reabre a escuta no processamento local, se o idioma estiver
    // instalado; caso contrário, a voz fica indisponível e vale só o gesto.
    recorrerAoLocal() {
      this.nuvemIndisponivel = true;
      this.verificandoLocal = true;
      this.verificarLocal().then(local => {
        this.verificandoLocal = false;
        // Uma escuta mais recente já aberta segue até o fim: se a nuvem voltar,
        // ela ainda confirma; se falhar, o próprio erro decide.
        if (this.reconhecimento) return;
        if (local) {
          if (this.armado || this.alvo) this.abrir();
          return;
        }
        this.aquecida = false;
        this.definirEstado('indisponivel');
        this.encerrar();
      });
    },

    encerrar() {
      clearTimeout(this.timerOcioso);
      clearTimeout(this.timerGraca);
      this.sessao++;
      this.alvo = null;
      this.armado = false;
      this.confirmado = false;
      this.falas = [];
      const reconhecimento = this.reconhecimento;
      this.reconhecimento = null;
      reconhecimento?.abort();
      if (this.estado !== 'indisponivel') this.definirEstado('inativo');
    }
  });

  Object.assign(AFRAME.components['comando-voz'], {
    confirmar, identificar, chaveFonetica, esqueleto, nomes: NOMES, limites: CONFIRMACAO
  });
})();
