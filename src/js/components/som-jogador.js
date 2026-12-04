// Sons do jogador (sound map): passos na pedra enquanto o #player-rig anda pela locomoção e
// zumbido espacial na ponta da varinha enquanto um traço é desenhado.
(() => {
  AFRAME.registerComponent('som-jogador', {
    schema: {
      passada: {default: 0.6},       // metros percorridos por passo
      saltoMaximo: {default: 0.25}   // deslocamentos maiores num quadro (giro, reposição) não contam
    },

    init() {
      this.som = this.el.sceneEl.systems.som;
      this.rig = document.getElementById('player-rig');
      this.anterior = new THREE.Vector3();
      this.atual = new THREE.Vector3();
      this.percorrido = 0;
      this.lado = 1;
      this.temAnterior = false;
      // A ponta da varinha é seguida por um suporte próprio, atualizado a cada quadro.
      this.ponta = new THREE.Object3D();
      this.el.sceneEl.object3D.add(this.ponta);
      this.pontaAnterior = new THREE.Vector3();
      this.zumbido = null;
      this.onIniciado = () => this.iniciarZumbido();
      this.onFim = () => this.pararZumbido();
      this.el.sceneEl.addEventListener('tracado-iniciado', this.onIniciado);
      for (const evento of ['feitico-reconhecido', 'feitico-falhou', 'feitico-cancelado']) {
        this.el.sceneEl.addEventListener(evento, this.onFim);
      }
    },

    remove() {
      this.el.sceneEl.removeEventListener('tracado-iniciado', this.onIniciado);
      for (const evento of ['feitico-reconhecido', 'feitico-falhou', 'feitico-cancelado']) {
        this.el.sceneEl.removeEventListener(evento, this.onFim);
      }
      this.pararZumbido();
      this.ponta.parent?.remove(this.ponta);
    },

    posicaoPonta(destino) {
      const efeitos = this.el.sceneEl.components['efeitos-feiticos'];
      const origem = efeitos?.getWandTipWorldRay?.().origin;
      if (origem) return destino.copy(origem);
      return this.som.mundo(document.getElementById('head'), destino);
    },

    iniciarZumbido() {
      if (this.zumbido && !this.zumbido.parado) return;
      this.posicaoPonta(this.ponta.position);
      this.pontaAnterior.copy(this.ponta.position);
      this.zumbido = this.som.loop('zumbido-traco', (s) => {
        const filtro = s.filtro('lowpass', 700, 4);
        const base = s.oscilador('sawtooth', 196);
        const quinta = s.oscilador('sine', 294);
        const vibrato = s.oscilador('sine', 5.5);
        const profundidade = s.ganho(4);
        vibrato.connect(profundidade);
        profundidade.connect(base.frequency);
        const mistura = s.ganho(0.25);
        base.connect(filtro);
        quinta.connect(mistura);
        filtro.connect(mistura);
        // Brilho do traço: ruído agudo bem baixo.
        const brilho = s.filtro('bandpass', 3200, 2);
        const brilhoGanho = s.ganho(0.08);
        s.ruidoContinuo().connect(brilho);
        brilho.connect(brilhoGanho);
        brilhoGanho.connect(mistura);
        mistura.connect(s.fonte.entrada);
        // A velocidade da ponta abre o filtro e sobe o tom.
        return (velocidade) => {
          const t = s.ctx.currentTime;
          const v = Math.min(velocidade, 3);
          filtro.frequency.setTargetAtTime(700 + v * 900, t, 0.05);
          base.frequency.setTargetAtTime(196 * (1 + v * 0.12), t, 0.05);
        };
      }, {categoria: 'jogador', seguir: this.ponta, envelope: 2, volume: 0.5, ataque: 0.08});
    },

    pararZumbido() {
      this.zumbido?.parar(0.15);
      this.zumbido = null;
    },

    passo() {
      const lado = this.lado = -this.lado;
      this.som.tocar('passo', (s) => {
        const variacao = 0.9 + Math.random() * 0.2 + lado * 0.04;
        s.ruido({tipo: 'lowpass', freq: 900 * variacao, q: 0.8, dur: 0.09, ganho: 0.6, ataque: 0.004});
        s.tom({forma: 'sine', freq: 95 * variacao, freqFim: 60, dur: 0.08, ganho: 0.5});
        return 0.12;
      }, {categoria: 'jogador', volume: 0.45});
    },

    tick(time, delta) {
      if (!this.som.pronto) return;
      const dt = Math.min(delta || 0, 100) / 1000;
      if (this.rig) {
        this.atual.copy(this.rig.object3D.position);
        if (this.temAnterior) {
          const d = Math.hypot(this.atual.x - this.anterior.x, this.atual.z - this.anterior.z);
          if (d > 1e-5 && d < this.data.saltoMaximo) {
            this.percorrido += d;
            if (this.percorrido >= this.data.passada) {
              this.percorrido = 0;
              this.passo();
            }
          } else if (d <= 1e-5) {
            // Parado: o próximo passo soa logo no início da caminhada.
            this.percorrido = Math.max(this.percorrido, this.data.passada * 0.6);
          }
        }
        this.anterior.copy(this.atual);
        this.temAnterior = true;
      }
      if (this.zumbido && !this.zumbido.parado) {
        const tracado = this.el.sceneEl.components['tracado-varinha'];
        if (tracado && !tracado.drawing) return this.pararZumbido();
        this.posicaoPonta(this.ponta.position);
        const velocidade = dt ? this.ponta.position.distanceTo(this.pontaAnterior) / dt : 0;
        this.pontaAnterior.copy(this.ponta.position);
        this.zumbido.ajustar(velocidade);
      }
    }
  });
})();
