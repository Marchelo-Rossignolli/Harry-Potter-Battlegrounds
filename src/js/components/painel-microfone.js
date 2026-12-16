/* global AFRAME */
/**
 * Aba Microfone do painel (`menu-painel`): diagnóstico da voz no próprio visor.
 *
 * Mostra, de forma explícita, por que a voz funciona ou não:
 * - estado: contexto seguro (https), captura de áudio, permissão do microfone, API de
 *   reconhecimento, processamento local pt-BR e o último estado/erro da voz no jogo;
 * - seletor do dispositivo (`enumerateDevices`), salvo em `localStorage['hpb.microfone']` e
 *   repassado ao `comando-voz` (`definirFaixa`);
 * - medidor de nível (RMS em dBFS, de −60 a 0 dB, com aviso de "sem sinal");
 * - teste "Fale um feitiço": linha do tempo dos eventos do reconhecimento, transcrição ao vivo,
 *   feitiço identificado pelo mesmo classificador do jogo (`comando-voz.identificar`) e, em caso
 *   de falha, o código cru do erro com a ação recomendada.
 * Cada teste também é registrado no console como `[hpb-microfone]`, para a depuração remota.
 *
 * Na página 2D, um botão `#permitir-microfone` (opcional) pede a permissão antes de entrar em VR,
 * aquece a escuta do jogo (`comando-voz.aquecer`) e escreve o resultado em `#microfone-status`.
 */
(() => {
  const CHAVE_DISPOSITIVO = 'hpb.microfone';
  const DURACAO_TESTE = 8000;
  const DB_MIN = -60;
  const DB_SEM_SINAL = -50;
  const TEMPO_SEM_SINAL = 3000;

  // Erros do reconhecimento e da captura: mensagem e ação para o jogador.
  const ERROS = {
    'api-ausente': 'Este navegador não oferece reconhecimento de voz. O jogo continua só com gestos.',
    'not-allowed': 'Microfone bloqueado. No Quest: Configurações › Privacidade › Microfone, permita o Browser; ' +
      'depois, no cadeado da página, permita o microfone.',
    'service-not-allowed': 'O navegador bloqueou o serviço de reconhecimento de voz (política ou serviço ausente).',
    network: 'O serviço de reconhecimento na nuvem não respondeu. Se aparecer "Instalar pt-BR", instale para ' +
      'reconhecer sem rede; senão, a voz não funciona neste navegador.',
    'audio-capture': 'Nenhum microfone capturou áudio: escolha outro dispositivo ou feche apps que usam o microfone.',
    'no-speech': 'Nenhuma fala detectada: confira o medidor e fale mais perto do microfone.',
    'language-not-supported': 'O reconhecimento não aceita pt-BR neste navegador. Teste em inglês.',
    'phrases-not-supported': 'O navegador recusou a lista de nomes; o teste segue sem ela.',
    aborted: 'A escuta foi interrompida por outra sessão de voz. Tente de novo.',
    'start-falhou': 'O navegador recusou iniciar o reconhecimento.',
    NotAllowedError: 'Microfone bloqueado. No Quest: Configurações › Privacidade › Microfone, permita o Browser; ' +
      'depois, no cadeado da página, permita o microfone.',
    NotFoundError: 'Nenhum microfone encontrado.',
    NotReadableError: 'O microfone está em uso por outro app ou falhou no hardware.',
    OverconstrainedError: 'O microfone salvo não existe mais; voltando ao padrão do sistema.',
    SecurityError: 'A página não está em contexto seguro: abra pelo endereço https.',
    AbortError: 'A captura foi interrompida pelo sistema. Tente de novo.'
  };

  const ROTULO_PERMISSAO = {granted: 'permitida', prompt: 'ainda não pedida', denied: 'negada'};
  const ROTULO_LOCAL = {
    available: 'instalado', downloadable: 'pode ser instalado', downloading: 'instalando…',
    unavailable: 'indisponível', 'nao-suportado': 'não suportado', verificando: 'verificando…'
  };

  function mensagemErro(codigo) {
    return ERROS[codigo] || `Erro inesperado (${codigo}).`;
  }

  AFRAME.registerComponent('painel-microfone', {
    init() {
      this.Reconhecimento = window.SpeechRecognition || window.webkitSpeechRecognition;
      this.estado = {
        permissao: 'desconhecida', local: 'verificando', dispositivos: [], escolhido: null,
        erroCaptura: null, voz: 'inativo', vozErro: null, instalando: false
      };
      this.medidor = null;
      this.nivel = {db: DB_MIN, pico: DB_MIN, semSinalDesde: 0, ultimo: 0};
      this.teste = {fase: 'parado', eventos: [], parcial: '', alternativas: [], resultado: null, erro: null};
      this.aberta = false;
      // Geração das capturas: fechar a aba, trocar de aba ou pedir outra captura a incrementa; a resposta
      // de um getUserMedia de geração antiga é descartada e a faixa dela, parada.
      this.geracao = 0;

      this.onVozEstado = event => { this.estado.voz = event.detail.estado; this.invalidar(); };
      this.onVozErro = event => { this.estado.vozErro = event.detail; this.invalidar(); };
      this.onDevicechange = () => this.listarDispositivos();
      this.el.addEventListener('voz-estado', this.onVozEstado);
      this.el.addEventListener('voz-erro', this.onVozErro);
      navigator.mediaDevices?.addEventListener?.('devicechange', this.onDevicechange);
      this.estado.voz = this.vozJogo()?.estado || 'inativo';

      this.ligarPagina();
      this.registrar();
      this.verificar();
    },

    remove() {
      this.el.removeEventListener('voz-estado', this.onVozEstado);
      this.el.removeEventListener('voz-erro', this.onVozErro);
      navigator.mediaDevices?.removeEventListener?.('devicechange', this.onDevicechange);
      this.cancelarTeste();
      this.pararMedidor();
    },

    vozJogo() {
      return this.el.components['comando-voz'];
    },

    painel() {
      return this.el.querySelector('[menu-painel]')?.components['menu-painel'];
    },

    invalidar() {
      if (this.aberta) this.painel()?.invalidar();
    },

    registrar() {
      const registrarAba = AFRAME.components['menu-painel']?.registrarAba;
      if (!registrarAba) return;
      registrarAba({
        id: 'microfone', titulo: 'Microfone', ordem: 50,
        desenhar: (ui, caixa) => this.desenhar(ui, caixa),
        aoAbrir: () => this.aoAbrir(),
        aoFechar: () => this.aoFechar(),
        animada: () => Boolean(this.medidor) || this.teste.fase === 'ouvindo'
      });
    },

    // Botão opcional da página 2D: pede a permissão antes de entrar em VR.
    ligarPagina() {
      const botao = document.getElementById('permitir-microfone');
      const status = document.getElementById('microfone-status');
      if (!botao) return;
      botao.addEventListener('click', async () => {
        const ok = await this.permitir(false);
        // Com a permissão dada, a escuta do jogo já fica aquecida antes de entrar em VR.
        if (ok) this.vozJogo()?.aquecer?.();
        if (status) {
          status.textContent = ok ? 'Microfone ativado: fale o feitiço enquanto desenha.'
            : `Microfone indisponível: ${mensagemErro(this.estado.erroCaptura?.nome || 'api-ausente')}`;
        }
      });
    },

    // Estado --------------------------------------------------------------------

    async verificar() {
      const e = this.estado;
      try {
        const status = await navigator.permissions?.query({name: 'microphone'});
        if (status) {
          e.permissao = status.state;
          status.onchange = () => {
            e.permissao = status.state;
            if (status.state === 'granted') this.listarDispositivos();
            this.invalidar();
          };
        }
      } catch (erro) {
        e.permissao = 'desconhecida';
      }
      const disponivel = this.Reconhecimento?.available;
      if (!disponivel) {
        e.local = 'nao-suportado';
      } else {
        try {
          e.local = await disponivel.call(this.Reconhecimento, {langs: ['pt-BR'], processLocally: true});
        } catch (erro) {
          e.local = 'nao-suportado';
        }
      }
      if (e.permissao === 'granted') await this.listarDispositivos();
      this.invalidar();
    },

    async listarDispositivos() {
      if (!navigator.mediaDevices?.enumerateDevices) return;
      try {
        const lista = await navigator.mediaDevices.enumerateDevices();
        this.estado.dispositivos = lista.filter(d => d.kind === 'audioinput')
          .map((d, i) => ({id: d.deviceId, rotulo: d.label || `Microfone ${i + 1}`}));
      } catch (erro) {
        this.estado.dispositivos = [];
      }
      const salvo = localStorage.getItem(CHAVE_DISPOSITIVO);
      const existe = id => this.estado.dispositivos.some(d => d.id === id);
      if (!this.estado.escolhido || !existe(this.estado.escolhido)) {
        this.estado.escolhido = salvo && existe(salvo) ? salvo : this.estado.dispositivos[0]?.id ?? null;
      }
      this.invalidar();
    },

    // Captura ainda válida: mesma geração e, para o medidor, aba aberta. Senão, a faixa é parada.
    capturaValida(geracao, stream, medir) {
      if (geracao === this.geracao && (!medir || this.aberta)) return true;
      stream.getTracks().forEach(t => t.stop());
      return false;
    },

    // Pede o microfone; com `medir`, mantém a captura aberta para o medidor.
    async permitir(medir = true) {
      const e = this.estado;
      const geracao = medir ? ++this.geracao : this.geracao;
      if (!navigator.mediaDevices?.getUserMedia) {
        e.erroCaptura = {nome: window.isSecureContext ? 'api-ausente' : 'SecurityError'};
        this.invalidar();
        return false;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({audio: true});
        e.erroCaptura = null;
        e.permissao = 'granted';
        if (!medir) {
          stream.getTracks().forEach(t => t.stop());
          await this.listarDispositivos();
          return true;
        }
        if (!this.capturaValida(geracao, stream, true)) return true;
        await this.listarDispositivos();
        if (this.capturaValida(geracao, stream, true)) this.iniciarMedidor(stream);
        return true;
      } catch (erro) {
        if (medir && geracao !== this.geracao) return false;
        e.erroCaptura = {nome: erro.name, mensagem: erro.message};
        if (erro.name === 'NotAllowedError') e.permissao = 'denied';
        this.invalidar();
        return false;
      }
    },

    async escolher(id) {
      const e = this.estado;
      e.escolhido = id;
      localStorage.setItem(CHAVE_DISPOSITIVO, id);
      this.pararMedidor();
      const geracao = ++this.geracao;
      try {
        const stream = await navigator.mediaDevices.getUserMedia({audio: {
          deviceId: {exact: id}, echoCancellation: false, noiseSuppression: false, autoGainControl: false
        }});
        if (!this.capturaValida(geracao, stream, true)) return;
        e.erroCaptura = null;
        this.iniciarMedidor(stream);
        // O jogo recebe uma cópia da faixa; a entrada padrão dispensa a faixa própria.
        const padrao = id === 'default' || id === e.dispositivos[0]?.id;
        this.faixaJogo?.stop();
        this.faixaJogo = padrao ? null : stream.getAudioTracks()[0]?.clone() ?? null;
        this.vozJogo()?.definirFaixa?.(this.faixaJogo);
      } catch (erro) {
        if (geracao !== this.geracao) return;
        e.erroCaptura = {nome: erro.name, mensagem: erro.message};
        if (erro.name === 'OverconstrainedError' || erro.name === 'NotFoundError') {
          localStorage.removeItem(CHAVE_DISPOSITIVO);
        }
      }
      this.invalidar();
    },

    async instalar() {
      const instalar = this.Reconhecimento?.install;
      if (!instalar) return;
      this.estado.instalando = true;
      this.estado.local = 'downloading';
      this.invalidar();
      try {
        const ok = await instalar.call(this.Reconhecimento, {langs: ['pt-BR'], processLocally: true});
        this.estado.local = ok ? 'available' : 'unavailable';
        if (ok) await this.vozJogo()?.reativar?.();
      } catch (erro) {
        this.estado.local = 'unavailable';
      }
      this.estado.instalando = false;
      this.invalidar();
    },

    // Medidor ---------------------------------------------------------------------

    iniciarMedidor(stream) {
      this.pararMedidor();
      const Contexto = window.AudioContext || window.webkitAudioContext;
      if (!Contexto) {
        stream.getTracks().forEach(t => t.stop());
        return;
      }
      const contexto = new Contexto();
      contexto.resume?.();
      const analisador = contexto.createAnalyser();
      analisador.fftSize = 1024;
      contexto.createMediaStreamSource(stream).connect(analisador);
      this.medidor = {stream, contexto, analisador, dados: new Float32Array(analisador.fftSize)};
      this.nivel = {db: DB_MIN, pico: DB_MIN, semSinalDesde: performance.now(), ultimo: performance.now()};
      this.invalidar();
    },

    pararMedidor() {
      const m = this.medidor;
      if (!m) return;
      m.stream.getTracks().forEach(t => t.stop());
      m.contexto.close?.();
      this.medidor = null;
    },

    lerNivel() {
      const m = this.medidor;
      const agora = performance.now();
      const n = this.nivel;
      if (!m) return n;
      m.analisador.getFloatTimeDomainData(m.dados);
      let soma = 0;
      for (const v of m.dados) soma += v * v;
      const rms = Math.sqrt(soma / m.dados.length);
      n.db = Math.max(DB_MIN, 20 * Math.log10(rms || 1e-9));
      const dt = (agora - n.ultimo) / 1000;
      n.pico = Math.max(n.db, n.pico - 20 * dt);
      n.ultimo = agora;
      if (n.db > DB_SEM_SINAL) n.semSinalDesde = agora;
      return n;
    },

    // Teste de reconhecimento -----------------------------------------------------

    testar(idioma = 'pt-BR') {
      if (!this.Reconhecimento) {
        this.teste = {fase: 'fim', eventos: [], parcial: '', alternativas: [], resultado: null, erro: 'api-ausente'};
        this.invalidar();
        return;
      }
      this.cancelarTeste();
      const voz = this.vozJogo();
      voz?.pausarEscuta?.(true);
      const inicio = performance.now();
      const teste = this.teste = {fase: 'ouvindo', eventos: [], parcial: '', alternativas: [], resultado: null,
        erro: null, idioma, inicio};
      const registrar = nome => { teste.eventos.push({nome, t: Math.round(performance.now() - inicio)}); this.invalidar(); };
      const r = new this.Reconhecimento();
      r.lang = idioma;
      r.interimResults = true;
      r.maxAlternatives = 5;
      r.continuous = false;
      if (this.estado.local === 'available' && 'processLocally' in r) {
        r.processLocally = true;
        teste.local = true;
      }
      for (const nome of ['start', 'audiostart', 'soundstart', 'speechstart', 'speechend', 'soundend', 'audioend']) {
        r.addEventListener(nome, () => registrar(nome));
      }
      r.onresult = event => {
        registrar('result');
        const final = event.results[event.results.length - 1];
        teste.parcial = Array.from(event.results, res => res[0]?.transcript || '').join(' ').trim();
        if (final?.isFinal) {
          teste.alternativas = Array.from(final, item => ({transcript: item.transcript, confidence: item.confidence}));
          const identificar = AFRAME.components['comando-voz']?.identificar;
          teste.resultado = identificar ? identificar(teste.alternativas) : null;
        }
      };
      r.onnomatch = () => registrar('nomatch');
      r.onerror = event => {
        registrar(`error: ${event.error}`);
        teste.erro = event.error;
      };
      r.onend = () => {
        registrar('end');
        this.concluirTeste(teste);
      };
      this.reconhecimento = r;
      this.timerTeste = setTimeout(() => r.stop(), DURACAO_TESTE);
      try {
        const faixa = this.medidor?.stream.getAudioTracks()[0];
        if (faixa && this.estado.escolhido && this.estado.escolhido !== 'default') {
          try { r.start(faixa); } catch (erro) { r.start(); }
        } else {
          r.start();
        }
      } catch (erro) {
        teste.erro = 'start-falhou';
        teste.mensagem = erro.message;
        this.concluirTeste(teste);
      }
      this.invalidar();
    },

    concluirTeste(teste) {
      clearTimeout(this.timerTeste);
      if (teste !== this.teste || teste.fase === 'fim') return;
      teste.fase = 'fim';
      this.reconhecimento = null;
      const voz = this.vozJogo();
      voz?.pausarEscuta?.(false);
      // Uma transcrição recebida prova que o serviço responde: a voz do jogo volta a tentar.
      if (teste.alternativas.length || teste.parcial) voz?.reativar?.();
      console.info('[hpb-microfone]', JSON.stringify({
        agente: navigator.userAgent, seguro: window.isSecureContext, permissao: this.estado.permissao,
        api: Boolean(this.Reconhecimento), local: this.estado.local, dispositivo: this.estado.escolhido,
        idioma: teste.idioma, eventos: teste.eventos, transcricao: teste.parcial, alternativas: teste.alternativas,
        identificado: teste.resultado?.feitico ?? null, erro: teste.erro, voz: this.estado.voz,
        vozErro: this.estado.vozErro
      }));
      this.invalidar();
    },

    cancelarTeste() {
      clearTimeout(this.timerTeste);
      const r = this.reconhecimento;
      this.reconhecimento = null;
      if (r) {
        r.onend = null;
        r.abort();
        this.vozJogo()?.pausarEscuta?.(false);
      }
      if (this.teste.fase === 'ouvindo') this.teste.fase = 'parado';
    },

    // Painel ----------------------------------------------------------------------

    aoAbrir() {
      this.aberta = true;
      const geracao = this.geracao;
      this.verificar().then(() => {
        if (this.aberta && geracao === this.geracao && this.estado.permissao === 'granted' && !this.medidor && this.estado.escolhido) {
          this.escolher(this.estado.escolhido);
        }
      });
    },

    aoFechar() {
      this.aberta = false;
      this.geracao++;
      this.cancelarTeste();
      this.pararMedidor();
    },

    linhasEstado() {
      const e = this.estado;
      const voz = this.vozJogo();
      const linhas = [
        ['Conexão segura', window.isSecureContext ? 'ok' : 'erro', window.isSecureContext ? 'https' : 'abra pelo endereço https'],
        ['Captura de áudio', navigator.mediaDevices?.getUserMedia ? 'ok' : 'erro',
          navigator.mediaDevices?.getUserMedia ? 'disponível' : 'indisponível'],
        ['Permissão', e.permissao === 'granted' ? 'ok' : e.permissao === 'denied' ? 'erro' : 'aviso',
          ROTULO_PERMISSAO[e.permissao] || 'desconhecida'],
        ['Reconhecimento', this.Reconhecimento ? 'ok' : 'erro', this.Reconhecimento ? 'disponível' : 'ausente'],
        ['Local pt-BR', e.local === 'available' ? 'ok' : e.local === 'unavailable' || e.local === 'nao-suportado' ? 'neutro' : 'aviso',
          ROTULO_LOCAL[e.local] || e.local],
        ['Voz no jogo', e.voz === 'indisponivel' ? 'erro' : e.voz === 'confirmado' || e.voz === 'ouvindo' ? 'ok' : 'neutro',
          (voz ? e.voz : 'sem componente') + (e.vozErro ? ` · último erro: ${e.vozErro.erro}` : '')]
      ];
      return linhas;
    },

    desenhar(ui, c) {
      const {cores} = ui;
      const corEstado = {ok: cores.nivel[0], aviso: cores.nivel[1], erro: cores.perigo, neutro: cores.borda};
      const coluna = 520;

      // Estado ---------------------------------------------------------------------
      ui.texto('Diagnóstico', c.x, c.y, {tamanho: 36, fonte: ui.fontes.serifa, cor: cores.destaque});
      let y = c.y + 56;
      for (const [nome, nivel, valor] of this.linhasEstado()) {
        ui.ctx.fillStyle = corEstado[nivel];
        ui.ctx.beginPath();
        ui.ctx.arc(c.x + 12, y + 16, 11, 0, Math.PI * 2);
        ui.ctx.fill();
        ui.texto(nome, c.x + 36, y, {tamanho: 24, peso: 700});
        const fim = ui.texto(valor, c.x + 260, y, {tamanho: 24, cor: nivel === 'erro' ? cores.perigo : cores.texto,
          largura: coluna - 260});
        y = Math.max(y + 44, fim + 10);
      }
      if (this.estado.local === 'downloadable' && !this.estado.instalando) {
        ui.botao({id: 'mic-instalar', x: c.x, y: y + 4, w: 300, h: 58, rotulo: 'Instalar pt-BR', tamanho: 25,
          onClick: () => this.instalar()});
      }

      // Dispositivo e medidor ----------------------------------------------------------
      const x2 = c.x + coluna + 40;
      const w2 = c.w - coluna - 40;
      ui.texto('Microfone', x2, c.y, {tamanho: 36, fonte: ui.fontes.serifa, cor: cores.destaque});
      let y2 = c.y + 56;
      const e = this.estado;
      if (e.permissao !== 'granted' || !e.dispositivos.length) {
        ui.botao({id: 'mic-permitir', x: x2, y: y2, w: w2, h: 64, rotulo: 'Permitir microfone', tamanho: 27,
          onClick: () => this.permitir(true)});
        y2 += 80;
        if (e.permissao === 'prompt') {
          y2 = ui.texto('Se o pedido não aparecer no visor, saia do VR e toque em "Ativar microfone" na página.',
            x2, y2, {tamanho: 22, cor: cores.suave, largura: w2}) + 10;
        }
      } else {
        // Até 4 entradas cabem direto. Acima disso, páginas de 3 com ◀ ▶ na quarta linha,
        // ocupando a mesma altura; a página inicial é a do dispositivo escolhido.
        const lista = e.dispositivos;
        const porPagina = lista.length > 4 ? 3 : 4;
        const paginas = Math.ceil(lista.length / porPagina);
        if (this.paginaMic == null || this.paginaMic >= paginas) {
          const indice = Math.max(0, lista.findIndex(d => d.id === e.escolhido));
          this.paginaMic = Math.floor(indice / porPagina);
        }
        for (const d of lista.slice(this.paginaMic * porPagina, (this.paginaMic + 1) * porPagina)) {
          ui.botao({id: `mic-${d.id}`, x: x2, y: y2, w: w2, h: 54, rotulo: d.rotulo.slice(0, 38), tamanho: 22,
            ativo: d.id === e.escolhido, alinhamento: 'left', onClick: () => this.escolher(d.id)});
          y2 += 62;
        }
        if (paginas > 1) {
          y2 += 62 * (porPagina - Math.min(porPagina, lista.length - this.paginaMic * porPagina));
          const largBotao = 90;
          ui.botao({id: 'mic-anterior', x: x2, y: y2, w: largBotao, h: 54, rotulo: '◀', tamanho: 24,
            desabilitado: this.paginaMic === 0, onClick: () => { this.paginaMic -= 1; }});
          ui.texto(`${this.paginaMic + 1} de ${paginas} · ${lista.length} microfones`, x2 + w2 / 2, y2 + 14,
            {tamanho: 22, cor: cores.suave, alinhamento: 'center'});
          ui.botao({id: 'mic-proximo', x: x2 + w2 - largBotao, y: y2, w: largBotao, h: 54, rotulo: '▶', tamanho: 24,
            desabilitado: this.paginaMic === paginas - 1, onClick: () => { this.paginaMic += 1; }});
          y2 += 62;
        }
      }
      const n = this.lerNivel();
      const valor = (n.db - DB_MIN) / -DB_MIN;
      y2 += 6;
      ui.barra(x2, y2, w2, 34, this.medidor ? valor : 0);
      if (this.medidor) {
        const xp = x2 + 3 + (w2 - 6) * Math.max(0, (n.pico - DB_MIN) / -DB_MIN);
        ui.ctx.fillStyle = cores.texto;
        ui.ctx.fillRect(Math.min(xp, x2 + w2 - 5), y2 + 2, 3, 30);
      }
      y2 += 44;
      const semSinal = this.medidor && performance.now() - n.semSinalDesde > TEMPO_SEM_SINAL;
      ui.texto(!this.medidor ? 'Medidor parado.' : semSinal ? 'Sem sinal: confira o dispositivo ou o mudo.'
        : `Nível ${Math.round(n.db)} dB`, x2, y2, {tamanho: 23, cor: semSinal ? cores.perigo : cores.suave, largura: w2});
      if (e.erroCaptura) {
        ui.texto(`${e.erroCaptura.nome}: ${mensagemErro(e.erroCaptura.nome)}`, x2, y2 + 34,
          {tamanho: 22, cor: cores.perigo, largura: w2});
      }

      // Teste --------------------------------------------------------------------------
      const y3 = c.y + 476;
      ui.linha(c.x, y3 - 14, c.w);
      const t = this.teste;
      ui.botao({id: 'mic-testar', x: c.x, y: y3, w: 330, h: 70, tamanho: 28, ativo: t.fase === 'ouvindo',
        rotulo: t.fase === 'ouvindo' ? 'Ouvindo… fale' : 'Fale um feitiço',
        onClick: () => (t.fase === 'ouvindo' ? this.reconhecimento?.stop() : this.testar())});
      if (t.erro === 'language-not-supported') {
        ui.botao({id: 'mic-ingles', x: c.x, y: y3 + 82, w: 330, h: 56, rotulo: 'Testar em inglês', tamanho: 24,
          onClick: () => this.testar('en-US')});
      }
      const x3 = c.x + 360;
      const w3 = c.w - 360;
      const linhaTempo = t.eventos.map(ev => `${ev.nome} ${ev.t}`).join(' → ');
      let y4 = ui.texto(linhaTempo || 'A linha do tempo do reconhecimento aparece aqui.', x3, y3,
        {tamanho: 20, cor: cores.suave, largura: w3});
      if (t.parcial) {
        y4 = ui.texto(`«${t.parcial}»`, x3, y4 + 8, {tamanho: 30, italico: true, largura: w3});
      }
      if (t.fase === 'fim') {
        if (t.resultado) {
          const nome = AFRAME.components['comando-voz']?.nomes?.[t.resultado.feitico] || t.resultado.feitico;
          y4 = ui.texto(`Identificado: ${nome} (${t.resultado.pontos.toFixed(2).replace('.', ',')})`, x3, y4 + 8,
            {tamanho: 30, peso: 700, cor: cores.nivel[0], largura: w3});
        } else if (t.alternativas.length || t.parcial) {
          y4 = ui.texto('Nenhum dos 8 feitiços foi identificado.', x3, y4 + 8,
            {tamanho: 27, peso: 700, cor: cores.nivel[1], largura: w3});
        }
        if (t.alternativas.length > 1) {
          y4 = ui.texto(`Alternativas: ${t.alternativas.map(a => a.transcript.trim()).join(' · ')}`, x3, y4 + 4,
            {tamanho: 19, cor: cores.suave, largura: w3});
        }
        if (t.erro) {
          ui.texto(`${t.erro}: ${mensagemErro(t.erro)}`, x3, y4 + 8, {tamanho: 23, cor: cores.perigo, largura: w3});
        } else if (!t.alternativas.length && !t.parcial) {
          ui.texto(mensagemErro('no-speech'), x3, y4 + 8, {tamanho: 23, cor: cores.perigo, largura: w3});
        }
      }
    }
  });

  Object.assign(AFRAME.components['painel-microfone'], {ERROS, mensagemErro});
})();
