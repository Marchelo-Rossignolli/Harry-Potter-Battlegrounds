/* global AFRAME */
// Entrada dos controles do Quest e do teclado, traduzida em eventos na cena.
//
// Lê os gamepads dos dois controles físicos (perfil xr-standard) a cada quadro e emite,
// sempre na a-scene, eventos de borda (um por aperto, sem repetição enquanto o botão é segurado):
//   controle-menu    {origem}            ☰ do controle esquerdo, ou clique no analógico direito
//   controle-dash    {direcao, origem}   Y do controle esquerdo (Aparato), no aperto; `direcao` = {x, z} no
//                                        referencial do olhar (x > 0 direita, z > 0 frente), unitário;
//                                        sem analógico, {x: 0, z: -1} (para trás)
//   protego-inicio   {origem}            X do controle esquerdo apertado
//   protego-fim      {origem}            X solto (também ao sair do VR ou perder o controle)
//   corrida          {ativa?, origem}    clique no analógico esquerdo (sem `ativa`: alterna)
// `origem` é 'controle' ou 'teclado'. Quem reage aos eventos (menu, locomoção, escudo, sons)
// não lê botões: a troca de mapeamento fica concentrada aqui.
//
// Teclado (modo de mesa), como espelho dos controles:
//   M menu · R Aparato na direção do WASD (sem WASD, para trás) · F segurado Protego ·
//   Shift segurado corrida.
//
// Índices do xr-standard nos controles Touch: 0 gatilho, 1 grip, 3 clique do analógico,
// 4 X/A, 5 Y/B; o ☰ do controle esquerdo, medido no Quest 3, chega como índice 12.
(() => {
  const BOTOES = {cliqueAnalogico: 3, x: 4, y: 5};
  const TECLAS_DIRECAO = {KeyW: [0, 1], KeyS: [0, -1], KeyA: [-1, 0], KeyD: [1, 0]};

  function controleFisico(input) {
    return (input.handedness === 'left' || input.handedness === 'right') &&
      input.gamepad && !input.hand;
  }

  // Converte o analógico (eixos 2 e 3 do xr-standard) em direção no referencial do olhar.
  function direcaoDoAnalogico(axes, zonaMorta) {
    const x = axes?.[2] ?? 0;
    const z = -(axes?.[3] ?? 0);
    const norma = Math.hypot(x, z);
    if (norma <= zonaMorta) return {x: 0, z: -1};
    return {x: x / norma, z: z / norma};
  }

  AFRAME.registerComponent('entrada-controles', {
    schema: {
      botaoMenu: {default: 12},       // índice do ☰ no gamepad esquerdo (Quest 3)
      zonaMorta: {default: 0.3}
    },

    init() {
      // Estado anterior de cada botão por lado, para detectar bordas.
      this.anterior = {left: [], right: []};
      this.protegoControle = false;
      this.teclas = new Set();
      this.protegoTeclado = false;
      this.corridaTeclado = false;
      this.onKey = this.onKey.bind(this);
      this.soltarTudo = this.soltarTudo.bind(this);
    },

    play() {
      window.addEventListener('keydown', this.onKey);
      window.addEventListener('keyup', this.onKey);
      window.addEventListener('blur', this.soltarTudo);
      this.el.sceneEl.addEventListener('enter-vr', this.soltarTudo);
      this.el.sceneEl.addEventListener('exit-vr', this.soltarTudo);
    },

    pause() {
      this.soltarTudo();
      window.removeEventListener('keydown', this.onKey);
      window.removeEventListener('keyup', this.onKey);
      window.removeEventListener('blur', this.soltarTudo);
      this.el.sceneEl.removeEventListener('enter-vr', this.soltarTudo);
      this.el.sceneEl.removeEventListener('exit-vr', this.soltarTudo);
    },

    emitir(nome, detalhe) {
      this.el.sceneEl.emit(nome, detalhe);
    },

    // Encerra o que estiver segurado (Protego e corrida) e zera as bordas.
    soltarTudo() {
      if (this.protegoControle) this.emitir('protego-fim', {origem: 'controle'});
      if (this.protegoTeclado) this.emitir('protego-fim', {origem: 'teclado'});
      if (this.corridaTeclado) this.emitir('corrida', {ativa: false, origem: 'teclado'});
      this.protegoControle = this.protegoTeclado = this.corridaTeclado = false;
      this.teclas.clear();
      this.anterior = {left: [], right: []};
    },

    // ---------------------------------------------------------------- controles

    tick() {
      const xr = this.el.sceneEl.renderer?.xr;
      if (!xr?.isPresenting) return;
      const fontes = Array.from(xr.getSession()?.inputSources ?? []).filter(controleFisico);
      const esquerdo = fontes.find(input => input.handedness === 'left');
      const direito = fontes.find(input => input.handedness === 'right');

      // Clique no analógico direito: alternativa ao ☰, caso o navegador não o entregue ao WebXR.
      if (direito) {
        const cliqueDireito = Boolean(direito.gamepad.buttons[BOTOES.cliqueAnalogico]?.pressed);
        if (cliqueDireito && !this.anterior.right[BOTOES.cliqueAnalogico]) {
          this.emitir('controle-menu', {origem: 'controle', alternativa: 'clique-analogico-direito'});
        }
        this.anterior.right = Array.from(direito.gamepad.buttons, b => Boolean(b?.pressed));
      } else {
        this.anterior.right = [];
      }

      if (!esquerdo) {
        // Controle esquerdo perdido: nada pode continuar segurado.
        if (this.protegoControle) this.emitir('protego-fim', {origem: 'controle'});
        this.protegoControle = false;
        this.anterior.left = [];
        return;
      }
      const botoes = esquerdo.gamepad.buttons;
      const antes = this.anterior.left;
      const apertado = i => Boolean(botoes[i]?.pressed);
      const borda = i => apertado(i) && !antes[i];

      if (borda(this.data.botaoMenu)) this.emitir('controle-menu', {origem: 'controle'});

      // Y: só o Aparato, emitido no aperto para o desvio responder de imediato.
      if (borda(BOTOES.y)) {
        this.emitir('controle-dash', {
          direcao: direcaoDoAnalogico(esquerdo.gamepad.axes, this.data.zonaMorta), origem: 'controle'
        });
      }

      if (borda(BOTOES.x) && !this.protegoControle) {
        this.protegoControle = true;
        this.emitir('protego-inicio', {origem: 'controle'});
      } else if (!apertado(BOTOES.x) && this.protegoControle) {
        this.protegoControle = false;
        this.emitir('protego-fim', {origem: 'controle'});
      }

      if (borda(BOTOES.cliqueAnalogico)) this.emitir('corrida', {origem: 'controle'});

      this.anterior.left = Array.from(botoes, b => Boolean(b?.pressed));
    },

    // ---------------------------------------------------------------- teclado

    onKey(event) {
      const alvo = event.target;
      const solto = event.type === 'keyup';
      if (TECLAS_DIRECAO[event.code]) {
        if (solto) this.teclas.delete(event.code);
        else this.teclas.add(event.code);
        return;
      }
      if (!solto) {
        if (event.repeat) return;
        if (['INPUT', 'SELECT', 'TEXTAREA'].includes(alvo?.tagName)) return;
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        if (this.el.sceneEl.renderer?.xr?.isPresenting) return;
      }
      switch (event.code) {
        case 'KeyM':
          if (!solto) this.emitir('controle-menu', {origem: 'teclado'});
          break;
        case 'KeyR':
          if (!solto) this.emitir('controle-dash', {direcao: this.direcaoTeclado(), origem: 'teclado'});
          break;
        case 'KeyF':
          if (!solto && !this.protegoTeclado) {
            this.protegoTeclado = true;
            this.emitir('protego-inicio', {origem: 'teclado'});
          } else if (solto && this.protegoTeclado) {
            this.protegoTeclado = false;
            this.emitir('protego-fim', {origem: 'teclado'});
          }
          break;
        case 'ShiftLeft':
        case 'ShiftRight':
          if (!solto && !this.corridaTeclado) {
            this.corridaTeclado = true;
            this.emitir('corrida', {ativa: true, origem: 'teclado'});
          } else if (solto && this.corridaTeclado && !event.shiftKey) {
            this.corridaTeclado = false;
            this.emitir('corrida', {ativa: false, origem: 'teclado'});
          }
          break;
      }
    },

    direcaoTeclado() {
      let x = 0;
      let z = 0;
      for (const code of this.teclas) {
        x += TECLAS_DIRECAO[code][0];
        z += TECLAS_DIRECAO[code][1];
      }
      const norma = Math.hypot(x, z);
      return norma ? {x: x / norma, z: z / norma} : {x: 0, z: -1};
    }
  });

  Object.assign(AFRAME.components['entrada-controles'], {BOTOES, direcaoDoAnalogico});
})();
