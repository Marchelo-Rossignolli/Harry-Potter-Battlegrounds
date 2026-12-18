// Sons da interface (sound map): folha do grimório ao virar a página (na mão do livro), avisos
// de voz ouvindo / confirmada / indisponível (sem posição, no canto da visão) e clique do menu
// e abertura/fechamento do painel (#vr-menu). O painel emite `menu-clique` {id, ponto} com o
// ponto do toque no mundo; sem ponto, o clique soa na posição do #vr-menu.
(() => {
  AFRAME.registerComponent('som-interface', {
    init() {
      this.som = this.el.sceneEl.systems.som;
      this.grimorio = document.getElementById('grimorio-livro') || document.getElementById('grimorio');
      this.posicao = new THREE.Vector3();
      this.handlers = {
        'grimorio-pagina': () => this.folha(),
        'voz-estado': e => this.voz(e.detail?.estado),
        'feitico-voz': () => this.voz('confirmado'),
        'menu-clique': e => this.clique(e.detail?.ponto, e.target),
        'menu-aberto': e => this.painel(true, e.target),
        'menu-fechado': e => this.painel(false, e.target),
        'casa-escolhida': () => this.casa()
      };
      for (const [evento, fn] of Object.entries(this.handlers)) this.el.sceneEl.addEventListener(evento, fn);
    },

    remove() {
      for (const [evento, fn] of Object.entries(this.handlers)) this.el.sceneEl.removeEventListener(evento, fn);
    },

    folha() {
      const posicao = this.grimorio ? this.som.mundo(this.grimorio, this.posicao) : null;
      this.som.tocar('folha-grimorio', (s) => {
        s.ruido({tipo: 'bandpass', freq: 1800, freqFim: 4200, q: 0.9, dur: 0.16, ganho: 0.5, ataque: 0.03});
        s.ruido({tipo: 'highpass', freq: 3500, dur: 0.08, ganho: 0.25, atraso: 0.14});
        return 0.25;
      }, posicao ? {categoria: 'interface', posicao, envelope: 1.5, volume: 0.7} : {categoria: 'interface', volume: 0.5});
    },

    // A confirmação chega por voz-estado e por feitico-voz: um só som a cada 0,3 s.
    // O microfone não tem som próprio: ouvindo e indisponível aparecem só no indicador visual.
    voz(estado) {
      if (estado !== 'confirmado') return;
      const agora = this.som.agora();
      if (estado === this.ultimaVoz && agora - this.momentoVoz < 0.3) return;
      this.ultimaVoz = estado;
      this.momentoVoz = agora;
      const receitas = {
        ouvindo: s => {
          s.tom({freq: 660, dur: 0.08, ganho: 0.18});
          s.tom({freq: 880, dur: 0.1, ganho: 0.18, atraso: 0.07});
          return 0.2;
        },
        confirmado: s => {
          [784, 1046.5, 1318.5].forEach((freq, i) => s.tom({freq, dur: 0.3, ganho: 0.2, atraso: i * 0.05}));
          return 0.45;
        },
        indisponivel: s => {
          s.tom({forma: 'triangle', freq: 440, dur: 0.12, ganho: 0.2});
          s.tom({forma: 'triangle', freq: 330, dur: 0.18, ganho: 0.2, atraso: 0.1});
          return 0.3;
        }
      };
      if (!receitas[estado]) return;
      this.som.tocar('voz-' + estado, receitas[estado], {categoria: 'interface', volume: 0.6});
    },

    // Posição do painel: o ponto informado, a entidade que emitiu ou o #vr-menu.
    posicaoPainel(ponto, el) {
      if (ponto && Number.isFinite(ponto.x)) return this.posicao.set(ponto.x, ponto.y, ponto.z);
      const alvo = el?.object3D && el !== this.el.sceneEl ? el : document.getElementById('vr-menu');
      return alvo ? this.som.mundo(alvo, this.posicao) : null;
    },

    clique(ponto, el) {
      const posicao = this.posicaoPainel(ponto, el);
      this.som.tocar('clique-menu', (s) => {
        s.tom({forma: 'square', freq: 1400, freqFim: 900, dur: 0.035, ganho: 0.25, filtrar: s.filtro('lowpass', 3000)});
        s.ruido({tipo: 'highpass', freq: 4000, dur: 0.02, ganho: 0.2});
        return 0.06;
      }, posicao ? {categoria: 'interface', posicao, envelope: 1.5, volume: 0.7} : {categoria: 'interface', volume: 0.5});
    },

    // Escolha da casa: fanfarra curta nos estandartes da tribuna, onde o da casa aparece.
    casa() {
      this.som.tocar('casa-escolhida', (s) => {
        [[392, 0], [523.25, 0.12], [659.25, 0.24], [783.99, 0.36]].forEach(([freq, atraso]) => {
          s.tom({forma: 'sawtooth', freq, dur: atraso === 0.36 ? 0.7 : 0.16, ganho: 0.14, atraso, ataque: 0.01, filtrar: s.filtro('lowpass', 2200)});
        });
        s.ruido({tipo: 'bandpass', freq: 900, q: 0.6, dur: 0.6, ganho: 0.3, atraso: 0.3, ataque: 0.05});
        return 1.1;
      }, {categoria: 'interface', posicao: {x: 6.65, y: 2.55, z: -11.05}, envelope: 6, volume: 0.8});
    },

    // Abrir: sopro ascendente; fechar: descendente.
    painel(aberto, el) {
      const posicao = this.posicaoPainel(null, el);
      this.som.tocar(aberto ? 'menu-aberto' : 'menu-fechado', (s) => {
        s.ruido({tipo: 'bandpass', freq: aberto ? 900 : 2600, freqFim: aberto ? 2600 : 900, q: 1.2, dur: 0.22, ganho: 0.35, ataque: 0.04});
        s.tom({freq: aberto ? 520 : 780, freqFim: aberto ? 780 : 520, dur: 0.18, ganho: 0.1, ataque: 0.02});
        return 0.3;
      }, posicao ? {categoria: 'interface', posicao, envelope: 1.5, volume: 0.6} : {categoria: 'interface', volume: 0.4});
    }
  });
})();
