// Sons dos alvos (sound map): palha do boneco atingida, queda e recomposição; madeira (caixote,
// barril) e metal (balde) ao sofrer dano, colidir, quicar e quebrar; fogo enquanto um alvo queima.
// Os eventos dos alvos chegam à cena por propagação; os que não borbulham (queimando-*) são
// ouvidos na fase de captura.
(() => {
  const METAL = new Set(['balde']);
  // Envelopes do sound map (m): boneco e fogo, objeto lançável.
  const ALVO = 3;
  const OBJETO = 2.5;

  // Batida num objeto: madeira (grave e seca) ou metal (parciais inarmônicos), com força de 0 a 1.
  function batida(s, objeto, forca) {
    const ganho = 0.25 + forca * 0.6;
    if (METAL.has(objeto)) {
      [[520, 0.5], [1340, 0.3], [2210, 0.18]].forEach(([freq, g]) =>
        s.tom({freq: freq * (0.97 + Math.random() * 0.06), dur: 0.5 + forca * 0.4, ganho: g * ganho, ataque: 0.001}));
      s.ruido({tipo: 'highpass', freq: 3000, dur: 0.04, ganho: ganho * 0.5});
      return 0.9;
    }
    s.tom({freq: 170 + Math.random() * 40, freqFim: 110, dur: 0.12, ganho: ganho * 0.9});
    s.ruido({tipo: 'bandpass', freq: 800 + Math.random() * 400, q: 1.5, dur: 0.09, ganho: ganho * 0.7});
    return 0.15;
  }

  function quebra(s, objeto) {
    if (METAL.has(objeto)) {
      batida(s, objeto, 1);
      for (let i = 0; i < 5; i++) {
        s.tom({freq: 1800 + Math.random() * 1500, dur: 0.12, ganho: 0.12, atraso: 0.1 + i * 0.09 + Math.random() * 0.05});
      }
      return 1;
    }
    // Madeira: estalo grave e lascas em sequência rápida.
    s.tom({freq: 140, freqFim: 60, dur: 0.25, ganho: 0.8});
    for (let i = 0; i < 9; i++) {
      s.ruido({tipo: 'bandpass', freq: 1000 + Math.random() * 2500, q: 2, dur: 0.03 + Math.random() * 0.06,
        ganho: 0.5 + Math.random() * 0.3, atraso: i * 0.035 + Math.random() * 0.03});
    }
    for (let i = 0; i < 5; i++) {
      s.ruido({tipo: 'bandpass', freq: 600 + Math.random() * 600, q: 3, dur: 0.05, ganho: 0.25, atraso: 0.35 + i * 0.08 + Math.random() * 0.05});
    }
    return 0.85;
  }

  // Fogo contínuo: chiado grave com estalos, gerado uma vez.
  function geradorFogo() {
    let grave = 0;
    let medio = 0;
    let estalo = 0;
    return (i, t, sr) => {
      const r = Math.random() * 2 - 1;
      grave += (r - grave) * 0.03;
      medio += (r - medio) * 0.2;
      if (Math.random() < 14 / sr) estalo = 0.5 + Math.random() * 0.7;
      estalo *= 0.996;
      const respiracao = 0.7 + 0.3 * Math.sin(t * Math.PI * 2 * 0.8) * Math.sin(t * Math.PI * 2 * 0.37);
      return (grave * 1.6 + medio * 0.35) * respiracao + estalo * r * 0.6;
    };
  }

  AFRAME.registerComponent('som-alvos', {
    init() {
      this.som = this.el.sceneEl.systems.som;
      this.posicao = new THREE.Vector3();
      this.fogos = new Map();  // entidade queimando → {loop, suporte}
      this.handlers = {
        'boneco-dano': e => this.palha(e.target, e.detail),
        'boneco-derrubado': e => this.queda(e.target),
        'boneco-recomposto': e => this.recomposicao(e.target),
        'objeto-dano': e => this.objeto('objeto-dano', e.target, e.detail?.objeto, 0.6),
        'objeto-colisao': e => this.objeto('objeto-colisao', e.target, e.detail?.objeto, Math.min((e.detail?.velocidade || 2) / 6, 1)),
        'objeto-quique': e => this.objeto('objeto-quique', e.target, e.detail?.objeto, Math.min((e.detail?.velocidade || 1) / 5, 1) * 0.7),
        'objeto-quebrado': e => this.quebrou(e.target, e.detail?.objeto)
      };
      this.captura = {
        'queimando-inicio': e => this.acender(e.target),
        'queimando-fim': e => this.apagar(e.target)
      };
      for (const [evento, fn] of Object.entries(this.handlers)) this.el.sceneEl.addEventListener(evento, fn);
      for (const [evento, fn] of Object.entries(this.captura)) this.el.sceneEl.addEventListener(evento, fn, true);
    },

    remove() {
      for (const [evento, fn] of Object.entries(this.handlers)) this.el.sceneEl.removeEventListener(evento, fn);
      for (const [evento, fn] of Object.entries(this.captura)) this.el.sceneEl.removeEventListener(evento, fn, true);
      for (const alvo of Array.from(this.fogos.keys())) this.apagar(alvo);
    },

    // Centro aproximado do alvo: o boneco tem o peito a ~1,2 m; os objetos, a ~0,4 m do piso.
    centro(el, altura) {
      const p = this.som.mundo(el, this.posicao);
      p.y += altura;
      return p;
    },

    palha(el, detalhe = {}) {
      const forca = Math.min((detalhe.dano || 10) / 30, 1);
      this.som.tocar('palha', (s) => {
        for (let i = 0; i < 6; i++) {
          s.ruido({tipo: 'bandpass', freq: 2200 + Math.random() * 2500, q: 1.2, dur: 0.04 + Math.random() * 0.06,
            ganho: 0.3 + forca * 0.4, atraso: i * 0.025 + Math.random() * 0.02});
        }
        s.tom({freq: 130, freqFim: 80, dur: 0.12, ganho: 0.3 + forca * 0.3});
        return 0.3;
      }, {categoria: 'alvo', posicao: this.centro(el, 1.2), envelope: ALVO, volume: 0.8});
    },

    queda(el) {
      this.som.tocar('boneco-queda', (s) => {
        s.ruido({tipo: 'bandpass', freq: 2500, q: 0.8, dur: 0.6, ganho: 0.35, ataque: 0.05});
        s.tom({freq: 85, freqFim: 40, dur: 0.35, ganho: 0.9, atraso: 0.45});
        s.ruido({tipo: 'lowpass', freq: 500, dur: 0.3, ganho: 0.6, atraso: 0.45});
        return 0.9;
      }, {categoria: 'alvo', posicao: this.centro(el, 0.4), envelope: ALVO, volume: 0.9});
    },

    recomposicao(el) {
      this.som.tocar('boneco-recomposto', (s) => {
        s.ruido({tipo: 'bandpass', freq: 1500, freqFim: 4000, q: 1, dur: 0.7, ganho: 0.35, ataque: 0.2});
        [392, 523.25, 659.25].forEach((freq, i) => s.tom({freq, dur: 0.5, ganho: 0.12, atraso: 0.45 + i * 0.08}));
        return 1.2;
      }, {categoria: 'alvo', posicao: this.centro(el, 1), envelope: ALVO, volume: 0.8});
    },

    objeto(nome, el, tipo, forca) {
      if (!el?.components?.['objeto-lancavel']) return;
      this.som.tocar(nome, s => batida(s, tipo, forca),
        {categoria: 'alvo', posicao: this.centro(el, 0.3), envelope: OBJETO, volume: 0.8});
    },

    quebrou(el, tipo) {
      if (!el?.components?.['objeto-lancavel']) return;
      this.som.tocar('objeto-quebrado', s => quebra(s, tipo),
        {categoria: 'alvo', posicao: this.centro(el, 0.35), envelope: OBJETO, volume: 0.9});
    },

    acender(el) {
      if (!el?.object3D) return;
      const atual = this.fogos.get(el);
      if (atual && !atual.loop.parado) return;
      // Suporte filho do alvo, na altura das chamas.
      const suporte = new THREE.Object3D();
      suporte.position.y = el.components?.['alvo-boneco'] ? 1.1 : 0.4;
      el.object3D.add(suporte);
      const loop = this.som.loop('fogo', (s) => {
        const buffer = s.buffer('fogo', 6, geradorFogo());
        const f = s.filtro('lowpass', 2600, 0.7);
        s.tocarBuffer(buffer, {destino: f});
        f.connect(s.fonte.entrada);
      }, {categoria: 'alvo', seguir: suporte, envelope: ALVO, volume: 0.8, ataque: 0.3});
      if (!loop) return suporte.parent?.remove(suporte);
      this.fogos.set(el, {loop, suporte});
    },

    apagar(el) {
      const fogo = this.fogos.get(el);
      if (!fogo) return;
      this.fogos.delete(el);
      fogo.loop?.parar(0.4);
      setTimeout(() => fogo.suporte.parent?.remove(fogo.suporte), 600);
    }
  });
})();
