// Ambiente sonoro do pátio (sound map): vento estéreo contínuo, crepitar das seis lanternas das
// muralhas e estandartes da tribuna. Volumes baixos; os sons começam no primeiro gesto do usuário
// (evento som-pronto do sistema som). O canto dos pássaros (notas agudas curtas a cada 6–15 s)
// fica desligado por padrão: com o jogador parado, ele soava como o retorno de um acerto. Liga com
// `som-ambiente="passaros: true"`.
(() => {
  // Posições medidas no modelo patio-de-treino.glb, em metros.
  const LANTERNAS = [
    {x: -4, y: 1.94, z: -11.9}, {x: 4, y: 1.94, z: -11.9},
    {x: -8, y: 1.94, z: -2.6}, {x: 8, y: 1.94, z: -2.6},
    {x: -8, y: 1.94, z: 6.7}, {x: 8, y: 1.94, z: 6.7}
  ];
  const ESTANDARTES = {x: 8.15, y: 2.55, z: -12.55};  // centro dos estandartes da tribuna
  const PASSAROS = [
    {x: 11.7, y: 5.5, z: -8.6},   // sorveira do pátio
    {x: 9.9, y: 4.2, z: -6.2},    // sorveira, lado do pátio
    {x: -10.5, y: 3.0, z: -5.0},   // jardins da estufa
    {x: -4.0, y: 3.5, z: 10.0},    // jardins do pórtico
    {x: 4.5, y: 3.5, z: 10.0}
  ];

  // Crepitar: base grave e estalos curtos irregulares (cerca de 9 por segundo).
  function geradorCrepitar() {
    let base = 0;
    let estalo = 0;
    let tom = 0;
    return (i, t, sr) => {
      base += (Math.random() * 2 - 1 - base) * 0.02;
      if (Math.random() < 9 / sr) {
        estalo = 0.6 + Math.random() * 0.8;
        tom = 0.2 + Math.random() * 0.6;
      }
      estalo *= 0.9965;
      const ruido = Math.random() * 2 - 1;
      return base * 0.35 + estalo * ruido * tom;
    };
  }

  // Tecido tremulando: ruído com envelope de batidas irregulares, levemente filtrado.
  function geradorEstandarte() {
    let filtrado = 0;
    return (i, t) => {
      const batida = Math.abs(Math.sin(t * Math.PI * 1.7) * Math.sin(t * Math.PI * 0.63 + 1));
      const envelope = 0.15 + Math.pow(batida, 3);
      filtrado += (Math.random() * 2 - 1 - filtrado) * 0.25;
      return filtrado * envelope;
    };
  }

  AFRAME.registerComponent('som-ambiente', {
    schema: {
      passaros: {default: false},
      intervaloMin: {default: 6},
      intervaloMax: {default: 15}
    },

    init() {
      this.som = this.el.sceneEl.systems.som;
      this.loops = [];
      this.proximoPassaro = 0;
      this.iniciar = this.iniciar.bind(this);
      if (this.som.pronto) this.iniciar();
      else this.el.sceneEl.addEventListener('som-pronto', this.iniciar);
    },

    remove() {
      this.el.sceneEl.removeEventListener('som-pronto', this.iniciar);
      for (const loop of this.loops) loop?.parar(0.3);
      this.loops = [];
    },

    iniciar() {
      if (this.loops.length) return;
      this.loops.push(this.vento());
      LANTERNAS.forEach((posicao, i) => this.loops.push(this.som.loop('lanterna', (s) => {
        const buffer = s.buffer('crepitar', 5, geradorCrepitar());
        const f = s.filtro('lowpass', 3800, 0.7);
        s.tocarBuffer(buffer, {taxa: 0.9 + i * 0.04, destino: f});
        f.connect(s.fonte.entrada);
      }, {categoria: 'ambiente', posicao, alcance: 3, volume: 0.7, ataque: 1.5})));
      this.loops.push(this.som.loop('estandartes', (s) => {
        const buffer = s.buffer('estandarte', 7, geradorEstandarte());
        const f = s.filtro('bandpass', 900, 0.6);
        s.tocarBuffer(buffer, {destino: f});
        f.connect(s.fonte.entrada);
      }, {categoria: 'ambiente', posicao: ESTANDARTES, alcance: 6, volume: 0.6, ataque: 2}));
      const {intervaloMin, intervaloMax} = this.data;
      this.proximoPassaro = this.som.agora() + intervaloMin + Math.random() * (intervaloMax - intervaloMin);
    },

    // Vento: dois ruídos graves independentes, um em cada lado, com rajadas lentas.
    vento() {
      return this.som.loop('vento', (s) => {
        for (const lado of [-0.7, 0.7]) {
          const filtro = s.filtro('lowpass', 420, 0.5);
          const rajada = s.ganho(0.55);
          const pan = s.ctx.createStereoPanner();
          s.fonte.nos.push(pan);
          pan.pan.value = lado;
          s.ruidoContinuo().connect(filtro);
          filtro.connect(rajada);
          rajada.connect(pan);
          pan.connect(s.fonte.entrada);
          // LFOs lentos e diferentes em cada lado: volume e brilho da rajada.
          const lfo = s.oscilador('sine', 0.05 + Math.random() * 0.05);
          const profundidade = s.ganho(0.35);
          lfo.connect(profundidade);
          profundidade.connect(rajada.gain);
          const lfoFiltro = s.oscilador('sine', 0.03 + Math.random() * 0.04);
          const profundidadeFiltro = s.ganho(180);
          lfoFiltro.connect(profundidadeFiltro);
          profundidadeFiltro.connect(filtro.frequency);
        }
      }, {categoria: 'ambiente', volume: 0.45, ataque: 3});
    },

    // Pássaro: duas a cinco notas curtas com glissando agudo.
    cantar() {
      const posicao = PASSAROS[Math.floor(Math.random() * PASSAROS.length)];
      const base = 2400 + Math.random() * 1400;
      const notas = 2 + Math.floor(Math.random() * 4);
      this.som.tocar('passaro', (s) => {
        let atraso = 0;
        for (let i = 0; i < notas; i++) {
          const dur = 0.05 + Math.random() * 0.08;
          const freq = base * (0.85 + Math.random() * 0.35);
          s.tom({forma: 'sine', freq, freqFim: freq * (Math.random() < 0.5 ? 1.5 : 0.7), dur, ganho: 0.35, ataque: 0.008, atraso});
          atraso += dur + 0.03 + Math.random() * 0.08;
        }
        return atraso;
      }, {categoria: 'ambiente', posicao, alcance: 10, volume: 0.8});
    },

    tick() {
      if (!this.data.passaros || !this.som.pronto || !this.loops.length) return;
      const agora = this.som.agora();
      if (agora < this.proximoPassaro) return;
      this.cantar();
      const {intervaloMin, intervaloMax} = this.data;
      this.proximoPassaro = agora + intervaloMin + Math.random() * (intervaloMax - intervaloMin);
    }
  });
})();
