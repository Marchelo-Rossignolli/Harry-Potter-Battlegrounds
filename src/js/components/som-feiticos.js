// Sons dos feitiços (sound map): conjuração com um timbre por feitiço na ponta da varinha, camada
// extra da conjuração completa, projétil ou feixe em voo, impacto por feitiço no ponto atingido e
// laço do Wingardium Leviosa e do Accio. Tudo espacial.
// Laço (fonte ponta → alvo): laçar soa no alvo; enquanto o laço está aberto, um som sustentado fica
// no meio do fio entre a ponta e o alvo (sibilo no Wingardium, tensão no Accio aguardando a puxada);
// a puxada do Accio é um som contínuo que acompanha o alvo até ele chegar; soltar soa no objeto
// quando o Wingardium o arremessa ou o larga. A soltura do gatilho no Accio não é soltar.
(() => {
  // Envelopes do sound map (m): ponta da varinha, impacto no alvo e objeto/trajetória.
  const PONTA = 2;
  const IMPACTO_ENVELOPE = 4.5;
  const OBJETO = 2.5;

  // Conjuração: assinatura curta de cada feitiço (s = blocos de síntese do sistema som).
  const CONJURACAO = {
    levioso(s) {
      [660, 880, 990].forEach((freq, i) => s.tom({freq, dur: 0.35, ganho: 0.25, atraso: i * 0.05}));
      return 0.5;
    },
    bombarda(s) {
      s.tom({forma: 'sawtooth', freq: 180, freqFim: 55, dur: 0.35, ganho: 0.35, filtrar: s.filtro('lowpass', 900)});
      s.ruido({tipo: 'lowpass', freq: 600, dur: 0.25, ganho: 0.5});
      return 0.4;
    },
    crucio(s) {
      const tremolo = s.filtro('bandpass', 700, 1.5);
      s.tom({forma: 'square', freq: 110, freqFim: 220, dur: 0.4, ganho: 0.2, filtrar: tremolo});
      for (let i = 0; i < 6; i++) s.ruido({tipo: 'highpass', freq: 3000, dur: 0.02, ganho: 0.35, atraso: i * 0.06 + Math.random() * 0.03});
      return 0.45;
    },
    expelliarmus(s) {
      s.ruido({tipo: 'highpass', freq: 1200, freqFim: 5000, dur: 0.18, ganho: 0.5, ataque: 0.01});
      s.tom({forma: 'triangle', freq: 900, freqFim: 300, dur: 0.2, ganho: 0.3});
      return 0.25;
    },
    confringo(s) {
      s.ruido({tipo: 'lowpass', freq: 300, freqFim: 2200, q: 2, dur: 0.4, ganho: 0.6, ataque: 0.05});
      s.tom({forma: 'sawtooth', freq: 110, dur: 0.35, ganho: 0.2, filtrar: s.filtro('lowpass', 400)});
      return 0.45;
    },
    diffindo(s) {
      s.ruido({tipo: 'bandpass', freq: 6500, freqFim: 2200, q: 6, dur: 0.22, ganho: 0.6});
      s.tom({freq: 1800, freqFim: 2600, dur: 0.18, ganho: 0.15});
      return 0.3;
    },
    'wingardium-leviosa'(s) {
      s.tom({freq: 400, freqFim: 820, dur: 0.5, ganho: 0.25, ataque: 0.08});
      s.ruido({tipo: 'bandpass', freq: 2500, freqFim: 5000, q: 3, dur: 0.45, ganho: 0.2, ataque: 0.1});
      return 0.55;
    },
    accio(s) {
      s.tom({forma: 'triangle', freq: 500, dur: 0.12, ganho: 0.3});
      s.tom({forma: 'triangle', freq: 750, dur: 0.18, ganho: 0.3, atraso: 0.07});
      return 0.3;
    },
    padrao(s) {
      s.tom({freq: 600, freqFim: 900, dur: 0.25, ganho: 0.25});
      return 0.3;
    }
  };

  // Impacto no alvo ou no cenário.
  const IMPACTO = {
    levioso(s) {  // sino: parciais inarmônicos de queda longa
      [[880, 0.3], [2428, 0.14], [4752, 0.07]].forEach(([freq, ganho]) => s.tom({freq, dur: 1.4, ganho, ataque: 0.002}));
      return 1.5;
    },
    bombarda(s, completa) {  // explosão grave
      const dur = completa ? 1.6 : 1.1;
      s.ruido({tipo: 'lowpass', freq: 1400, freqFim: 90, q: 0.7, dur, ganho: 0.9, ataque: 0.004});
      s.tom({freq: 70, freqFim: 28, dur: dur * 0.7, ganho: 0.8});
      return dur;
    },
    crucio(s) {  // estalos elétricos
      for (let i = 0; i < 14; i++) {
        s.ruido({tipo: 'highpass', freq: 2500 + Math.random() * 3000, dur: 0.015 + Math.random() * 0.02, ganho: 0.5, atraso: Math.random() * 0.5});
      }
      s.tom({forma: 'sawtooth', freq: 60, dur: 0.5, ganho: 0.15, filtrar: s.filtro('bandpass', 900, 2)});
      return 0.6;
    },
    expelliarmus(s) {  // estalo seco
      s.ruido({tipo: 'highpass', freq: 1500, dur: 0.05, ganho: 0.9, ataque: 0.001});
      s.tom({forma: 'triangle', freq: 320, freqFim: 140, dur: 0.06, ganho: 0.5});
      return 0.1;
    },
    confringo(s, completa) {  // rugido de fogo
      const dur = completa ? 1.4 : 1;
      s.ruido({tipo: 'lowpass', freq: 500, freqFim: 180, q: 1.5, dur, ganho: 0.9, ataque: 0.08});
      s.ruido({tipo: 'bandpass', freq: 1800, q: 1, dur: dur * 0.6, ganho: 0.3, ataque: 0.04});
      s.tom({forma: 'sawtooth', freq: 55, dur: dur * 0.8, ganho: 0.2, ataque: 0.05, filtrar: s.filtro('lowpass', 200)});
      return dur;
    },
    diffindo(s) {  // lâmina
      s.ruido({tipo: 'bandpass', freq: 8000, freqFim: 3000, q: 4, dur: 0.15, ganho: 0.7});
      [[2400, 0.15], [3700, 0.1]].forEach(([freq, ganho]) => s.tom({freq, dur: 0.45, ganho, ataque: 0.002, atraso: 0.02}));
      return 0.5;
    },
    padrao(s) {
      s.ruido({tipo: 'bandpass', freq: 900, dur: 0.15, ganho: 0.5});
      return 0.2;
    }
  };

  // Som contínuo do projétil ou feixe em voo, por feitiço: [forma, frequência, filtro do ruído].
  const VOO = {
    levioso: ['sine', 880, 4000], bombarda: ['sawtooth', 90, 500], crucio: ['square', 120, 3000],
    expelliarmus: ['triangle', 440, 2500], confringo: ['sawtooth', 70, 700], diffindo: ['sine', 1200, 6000],
    padrao: ['sine', 500, 2000]
  };

  AFRAME.registerComponent('som-feiticos', {
    init() {
      this.som = this.el.sceneEl.systems.som;
      this.voos = new Map();       // projétil ou feixe ativo → loop
      this.completas = new Set();  // disparos que já tocaram a camada completa
      this.ponta = new THREE.Vector3();
      this.alvoLaco = new THREE.Vector3();
      this.lacoAtual = null;      // laço aberto do laco-feiticos, acompanhado no tick
      this.sustentado = null;     // loop do fio
      this.puxada = null;         // {loop, alvo, fim}
      this.arremessou = false;
      // O som do fio fica num suporte movido para o meio do fio a cada quadro.
      this.meioFio = new THREE.Object3D();
      this.el.sceneEl.object3D.add(this.meioFio);
      this.handlers = {
        'feitico-disparado': e => this.conjurar(e.detail),
        'feitico-conjuracao': e => this.camadaCompleta(e.detail),
        'feitico-acerto': e => this.acerto(e.detail),
        'feitico-impacto': e => this.impacto(e.detail?.feitico, e.detail?.ponto, false),
        'laco-preso': e => this.lacoPreso(e.detail),
        'laco-puxada': e => this.puxao(e.detail),
        'laco-arremesso': e => this.arremesso(e.detail),
        'laco-falhou': e => this.falhou(),
        'objeto-chegou': e => this.chegou(e.target)
      };
      for (const [evento, fn] of Object.entries(this.handlers)) this.el.sceneEl.addEventListener(evento, fn);
    },

    remove() {
      for (const [evento, fn] of Object.entries(this.handlers)) this.el.sceneEl.removeEventListener(evento, fn);
      for (const loop of this.voos.values()) loop?.parar(0.05);
      this.sustentado?.parar(0.05);
      this.puxada?.loop?.parar(0.05);
      this.meioFio.parent?.remove(this.meioFio);
      this.voos.clear();
    },

    posicaoPonta() {
      const origem = this.el.sceneEl.components['efeitos-feiticos']?.getWandTipWorldRay?.().origin;
      return origem ? this.ponta.copy(origem) : this.som.mundo(document.getElementById('head'), this.ponta);
    },

    conjurar(detalhe = {}) {
      const receita = CONJURACAO[detalhe.feitico] || CONJURACAO.padrao;
      const posicao = detalhe.origem || this.posicaoPonta();
      this.som.tocar('conjuracao-' + (CONJURACAO[detalhe.feitico] ? detalhe.feitico : 'padrao'), receita,
        {categoria: 'feitico', posicao, envelope: PONTA, volume: 0.8});
    },

    // Camada da conjuração completa: acorde brilhante e um crescendo grave, uma vez por disparo.
    camadaCompleta(detalhe = {}) {
      if (detalhe.tipo !== 'completa') return;
      const chave = detalhe.disparo ?? detalhe.feitico + '@' + Math.round(this.som.agora() * 2);
      if (this.completas.has(chave)) return;
      this.completas.add(chave);
      if (this.completas.size > 64) this.completas.delete(this.completas.values().next().value);
      this.som.tocar('conjuracao-completa', (s) => {
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => s.tom({freq, dur: 0.9, ganho: 0.14, ataque: 0.02, atraso: i * 0.03}));
        s.tom({forma: 'sawtooth', freq: 65, dur: 0.8, ganho: 0.18, ataque: 0.25, filtrar: s.filtro('lowpass', 300)});
        s.ruido({tipo: 'highpass', freq: 6000, dur: 0.7, ganho: 0.12, ataque: 0.05});
        return 1;
      }, {categoria: 'feitico', posicao: this.posicaoPonta(), envelope: PONTA, volume: 0.8});
    },

    // Acertos de área da Bombarda completa já soam na explosão principal.
    acerto(detalhe = {}) {
      if (detalhe.area) return;
      this.impacto(detalhe.feitico, detalhe.ponto, detalhe.conjuracao === 'completa');
    },

    impacto(feitico, ponto, completa) {
      if (!ponto || feitico === 'accio' || feitico === 'wingardium-leviosa') return;
      const receita = IMPACTO[feitico] || IMPACTO.padrao;
      this.som.tocar('impacto-' + (IMPACTO[feitico] ? feitico : 'padrao'), s => receita(s, completa),
        {categoria: 'feitico', posicao: ponto, envelope: IMPACTO_ENVELOPE, volume: 0.9});
    },

    iniciarVoo(feitico, grupo) {
      const [forma, freq, freqRuido] = VOO[feitico] || VOO.padrao;
      return this.som.loop('voo-' + (VOO[feitico] ? feitico : 'padrao'), (s) => {
        const tom = s.oscilador(forma, freq);
        const filtroTom = s.filtro('lowpass', Math.max(freq * 4, 600), 1);
        const ganhoTom = s.ganho(0.18);
        tom.connect(filtroTom);
        filtroTom.connect(ganhoTom);
        ganhoTom.connect(s.fonte.entrada);
        const filtroRuido = s.filtro('bandpass', freqRuido, 1.2);
        const ganhoRuido = s.ganho(0.35);
        s.ruidoContinuo().connect(filtroRuido);
        filtroRuido.connect(ganhoRuido);
        ganhoRuido.connect(s.fonte.entrada);
        // Tremor leve, como o movimento das faíscas.
        const lfo = s.oscilador('sine', 7 + Math.random() * 4);
        const profundidade = s.ganho(0.12);
        lfo.connect(profundidade);
        profundidade.connect(ganhoRuido.gain);
      }, {categoria: 'feitico', seguir: grupo, envelope: PONTA, volume: 0.6, ataque: 0.04});
    },

    laco() { return this.el.sceneEl.components['laco-feiticos']; },

    // Ponto do alvo de um laço: centro do objeto ou peito do boneco.
    posicaoAlvo(laco, destino) {
      if (laco?.objeto) return laco.objeto.centro(destino);
      const boneco = this.laco()?.boneco || document.getElementById('training-dummy');
      const p = this.som.mundo(boneco, destino);
      p.y += 1.2;
      return p;
    },

    lacoPreso(detalhe = {}) {
      const laco = this.laco()?.laco;
      const posicao = laco ? this.posicaoAlvo(laco, this.alvoLaco) : this.posicaoPonta();
      if (detalhe.feitico === 'wingardium-leviosa') {
        this.som.tocar('laco-wingardium', (s) => {
          s.ruido({tipo: 'bandpass', freq: 3000, freqFim: 6500, q: 5, dur: 0.5, ganho: 0.5, ataque: 0.05});
          s.tom({freq: 700, freqFim: 1100, dur: 0.4, ganho: 0.12, ataque: 0.04});
          return 0.55;
        }, {categoria: 'feitico', posicao, envelope: PONTA, volume: 0.8});
      } else {
        this.som.tocar('laco-accio', (s) => {
          s.tom({forma: 'sawtooth', freq: 180, freqFim: 140, dur: 0.3, ganho: 0.35, filtrar: s.filtro('lowpass', 1200, 3)});
          s.ruido({tipo: 'bandpass', freq: 1500, dur: 0.08, ganho: 0.4});
          return 0.35;
        }, {categoria: 'feitico', posicao, envelope: PONTA, volume: 0.8});
      }
    },

    // Som sustentado do fio enquanto o laço está aberto.
    iniciarSustentado(feitico) {
      if (feitico === 'wingardium-leviosa') {
        return this.som.loop('laco-wingardium-sustentado', (s) => {
          const filtro = s.filtro('bandpass', 4500, 4);
          const ganho = s.ganho(0.5);
          s.ruidoContinuo().connect(filtro);
          filtro.connect(ganho);
          ganho.connect(s.fonte.entrada);
          const lfo = s.oscilador('sine', 0.9);
          const profundidade = s.ganho(0.2);
          lfo.connect(profundidade);
          profundidade.connect(ganho.gain);
          const lfoFiltro = s.oscilador('sine', 0.4);
          const profundidadeFiltro = s.ganho(900);
          lfoFiltro.connect(profundidadeFiltro);
          profundidadeFiltro.connect(filtro.frequency);
          const brilho = s.oscilador('sine', 1320);
          const brilhoGanho = s.ganho(0.04);
          brilho.connect(brilhoGanho);
          brilhoGanho.connect(s.fonte.entrada);
        }, {categoria: 'feitico', seguir: this.meioFio, envelope: PONTA, volume: 0.55, ataque: 0.25});
      }
      // Accio aguardando a puxada: corda tensionada, grave e trêmula.
      return this.som.loop('laco-accio-tensao', (s) => {
        const corda = s.oscilador('sawtooth', 92);
        const filtro = s.filtro('lowpass', 420, 4);
        const ganho = s.ganho(0.3);
        corda.connect(filtro);
        filtro.connect(ganho);
        ganho.connect(s.fonte.entrada);
        const tremolo = s.oscilador('sine', 6);
        const profundidade = s.ganho(0.12);
        tremolo.connect(profundidade);
        profundidade.connect(ganho.gain);
        const rangido = s.filtro('bandpass', 750, 6);
        const rangidoGanho = s.ganho(0.15);
        s.ruidoContinuo().connect(rangido);
        rangido.connect(rangidoGanho);
        rangidoGanho.connect(s.fonte.entrada);
      }, {categoria: 'feitico', seguir: this.meioFio, envelope: PONTA, volume: 0.55, ataque: 0.1});
    },

    // Puxada do Accio: som contínuo preso ao alvo enquanto ele vem até o jogador.
    puxao() {
      const laco = this.laco()?.laco;
      const el = laco?.objeto?.el || (laco?.boneco ? this.laco().boneco : null);
      this.encerrarPuxada(false);  // uma puxada anterior sai com loop e suporte
      if (!el) return;
      const suporte = new THREE.Object3D();
      suporte.position.y = laco.objeto ? 0.3 : 1.2;
      el.object3D.add(suporte);
      const loop = this.som.loop('laco-puxao', (s) => {
        const filtro = s.filtro('lowpass', 300, 2);
        filtro.frequency.setTargetAtTime(1800, s.t0, 0.25);
        s.ruidoContinuo().connect(filtro);
        const ganho = s.ganho(0.7);
        filtro.connect(ganho);
        ganho.connect(s.fonte.entrada);
        const zumbido = s.oscilador('sawtooth', 70);
        zumbido.frequency.setTargetAtTime(140, s.t0, 0.3);
        const filtroZumbido = s.filtro('lowpass', 500);
        const ganhoZumbido = s.ganho(0.2);
        zumbido.connect(filtroZumbido);
        filtroZumbido.connect(ganhoZumbido);
        ganhoZumbido.connect(s.fonte.entrada);
      }, {categoria: 'feitico', seguir: suporte, envelope: OBJETO, volume: 0.75, ataque: 0.04});
      if (!loop) return suporte.parent?.remove(suporte);
      this.puxada = {loop, suporte, objeto: laco.objeto || null, boneco: laco.boneco ? el : null, fim: this.som.agora() + 4};
    },

    encerrarPuxada(chegou) {
      const puxada = this.puxada;
      if (!puxada) return;
      this.puxada = null;
      puxada.loop.parar(0.12);
      setTimeout(() => puxada.suporte.parent?.remove(puxada.suporte), 300);
      if (!chegou) return;
      this.som.tocar('laco-chegada', (s) => {
        s.tom({freq: 150, freqFim: 90, dur: 0.12, ganho: 0.5});
        s.ruido({tipo: 'bandpass', freq: 1200, dur: 0.06, ganho: 0.3});
        return 0.15;
      }, {categoria: 'feitico', posicao: this.som.mundo(puxada.suporte, this.alvoLaco), envelope: OBJETO, volume: 0.7});
    },

    chegou(el) {
      if (this.puxada?.objeto?.el === el) this.encerrarPuxada(true);
    },

    arremesso(detalhe = {}) {
      this.arremessou = true;
      const objeto = this.lacoAtual?.objeto;
      this.soltar(objeto ? objeto.centro(this.alvoLaco) : this.posicaoPonta(), (detalhe.velocidade || 0) > 2);
    },

    // Soltar no objeto: sopro forte no arremesso, leve quando o laço apenas larga o objeto.
    soltar(posicao, forte) {
      this.som.tocar('laco-soltar', (s) => {
        s.ruido({tipo: 'bandpass', freq: 600, freqFim: 2400, q: 1.2, dur: forte ? 0.4 : 0.25, ganho: forte ? 0.7 : 0.35, ataque: 0.03});
        return 0.45;
      }, {categoria: 'feitico', posicao, envelope: OBJETO, volume: 0.7});
    },

    falhou() {
      this.som.tocar('laco-falhou', (s) => {
        s.tom({forma: 'triangle', freq: 420, freqFim: 180, dur: 0.3, ganho: 0.25});
        s.ruido({tipo: 'highpass', freq: 3000, dur: 0.2, ganho: 0.15});
        return 0.35;
      }, {categoria: 'feitico', posicao: this.posicaoPonta(), envelope: PONTA, volume: 0.6});
    },

    // Acompanha o laço aberto: inicia e encerra o som do fio e o mantém no meio do fio.
    acompanharLaco() {
      const laco = this.laco()?.laco || null;
      if (laco !== this.lacoAtual) {
        const anterior = this.lacoAtual;
        this.sustentado?.parar(0.15);
        this.sustentado = null;
        // Wingardium encerrado sem arremesso (cancelado, objeto quebrado): o objeto é largado.
        if (anterior?.feitico === 'wingardium-leviosa' && anterior.objeto && !this.arremessou && !anterior.aguardandoVoz) {
          this.soltar(anterior.objeto.centro(this.alvoLaco), false);
        }
        this.arremessou = false;
        this.lacoAtual = laco;
        if (laco) this.sustentado = this.iniciarSustentado(laco.feitico);
      }
      if (laco) {
        this.posicaoPonta();
        this.posicaoAlvo(laco, this.alvoLaco);
        this.meioFio.position.copy(this.ponta).add(this.alvoLaco).multiplyScalar(0.5);
      }
      const puxada = this.puxada;
      if (puxada) {
        // Objetos chegam pelo evento objeto-chegou; o boneco chega ao passar a flutuar diante do
        // jogador. Queda, prazo esgotado ou outro estado encerram sem som de chegada.
        const fase = puxada.boneco?.components['alvo-boneco']?.accioState?.fase;
        const vindo = puxada.objeto ? puxada.objeto.estado === 'puxando' : fase === 'vindo';
        if (!vindo || this.som.agora() > puxada.fim) this.encerrarPuxada(!puxada.objeto && fase === 'flutuando');
      }
    },

    // Projéteis e feixes vivem nas listas do efeitos-feiticos; o som acompanha cada grupo.
    tick() {
      if (!this.som.pronto) return;
      this.acompanharLaco();
      const efeitos = this.el.sceneEl.components['efeitos-feiticos'];
      if (!efeitos) return;
      const vivos = new Set();
      for (const item of [...(efeitos.activeProjectiles || []), ...(efeitos.activeBeams || [])]) {
        vivos.add(item);
        if (!this.voos.has(item) && item.group) this.voos.set(item, this.iniciarVoo(item.spellKey, item.group));
      }
      for (const [item, loop] of this.voos) {
        if (vivos.has(item)) continue;
        loop?.parar(0.06);
        this.voos.delete(item);
      }
    }
  });
})();
