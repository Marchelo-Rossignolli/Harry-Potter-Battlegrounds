/* global AFRAME */
// Entrada dos controles do Quest e do teclado, traduzida em eventos na cena.
//
// Lê os gamepads dos dois controles físicos (perfil xr-standard) a cada quadro e emite,
// sempre na a-scene, eventos de borda (um por aperto, sem repetição enquanto o botão é segurado):
//   controle-menu    {origem}            botão do menu, ou clique no analógico direito
//   controle-dash    {direcao, origem}   Aparato, no aperto; `direcao` = {x, z} no referencial do
//                                        olhar (x > 0 direita, z > 0 frente), unitário, dada pelo
//                                        analógico esquerdo; sem analógico, {x: 0, z: -1} (para trás)
//   protego-inicio   {origem}            botão do Protego apertado
//   protego-fim      {origem}            botão solto (também ao sair do VR ou perder o controle)
//   corrida          {ativa?, origem}    botão de correr (sem `ativa`: alterna)
// `origem` é 'controle' ou 'teclado'. Quem reage aos eventos (menu, locomoção, escudo, sons)
// não lê botões: o mapa dos controles fica concentrado aqui.
//
// Mapa (ação → botão `lado:índice`), igual para destros e canhotos e salvo em
// localStorage['hpb.controles']. Padrão: Aparato no A, Protego no B (ambas as ações de combate no
// controle direito, livres do analógico de andar), menu no ☰ e correr no clique do analógico
// esquerdo. Ficam fixos o gatilho e o Grip (varinha, grimório e painel, conforme a mão da varinha)
// e o clique no analógico direito, que sempre abre o painel.
// API: AFRAME.components['entrada-controles'].mapa — botao(acao), nome(acao), frase(acao),
//   atribuir(acao, botao), restaurar(). No componente: capturar(acao), cancelarCaptura().
// Eventos na cena:
//   controles-alterados  {}                              mapa trocado ou restaurado
//   controles-captura    {estado, acao, botao, trocada}  estado: 'inicio' | 'fixo' | 'feita' |
//                                                        'cancelada'; `trocada` = ação que cedeu o botão
// Durante a captura, nenhum evento de ação é emitido.
//
// Teclado (modo de mesa), como espelho dos controles:
//   M menu · R Aparato na direção do WASD (sem WASD, para trás) · F segurado Protego ·
//   Shift segurado corrida.
//
// Índices do xr-standard nos controles Touch: 0 gatilho, 1 grip, 3 clique do analógico,
// 4 X/A, 5 Y/B; o ☰ do controle esquerdo, medido no Quest 3, chega como índice 12.
(() => {
  const CHAVE = 'hpb.controles';
  const TEMPO_CAPTURA = 10; // s sem botão até a captura ser cancelada
  const PADRAO = {aparato: 'right:4', protego: 'right:5', menu: 'left:12', correr: 'left:3'};
  const ACOES = Object.keys(PADRAO);
  const MENU_FIXO = 'right:3';
  // Botões configuráveis: nome curto (tabelas) e nome em frase (instruções).
  const BOTOES = {
    'right:4': ['A (direito)', 'o botão A'],
    'right:5': ['B (direito)', 'o botão B'],
    'left:4': ['X (esquerdo)', 'o botão X'],
    'left:5': ['Y (esquerdo)', 'o botão Y'],
    'left:12': ['☰ (esquerdo)', 'o botão ☰'],
    'left:3': ['Clique do analógico', 'o clique do analógico esquerdo']
  };

  const mapa = {
    ACOES, PADRAO, BOTOES,
    atual: {...PADRAO},
    salvo: true, // false quando o navegador não permitiu gravar

    botao(acao) { return this.atual[acao]; },
    nome(acao) { return BOTOES[this.atual[acao]][0]; },
    frase(acao) { return BOTOES[this.atual[acao]][1]; },

    valido(candidato) {
      const botoes = ACOES.map(acao => candidato?.[acao]);
      return botoes.every(botao => Object.hasOwn(BOTOES, botao)) && new Set(botoes).size === ACOES.length;
    },

    carregar() {
      this.atual = {...PADRAO};
      try {
        const lido = JSON.parse(localStorage.getItem(CHAVE));
        if (this.valido(lido)) for (const acao of ACOES) this.atual[acao] = lido[acao];
      } catch (erro) { /* sem armazenamento ou conteúdo corrompido: vale o padrão */ }
    },

    gravar() {
      try {
        localStorage.setItem(CHAVE, JSON.stringify(this.atual));
        this.salvo = true;
      } catch (erro) {
        this.salvo = false;
      }
      document.querySelector('a-scene')?.emit('controles-alterados', {}, false);
    },

    // Se o botão já pertence a outra ação, as duas trocam de botão; devolve essa ação.
    atribuir(acao, botao) {
      if (!ACOES.includes(acao) || !Object.hasOwn(BOTOES, botao)) return null;
      const outra = ACOES.find(a => a !== acao && this.atual[a] === botao) ?? null;
      if (outra) this.atual[outra] = this.atual[acao];
      this.atual[acao] = botao;
      this.gravar();
      return outra;
    },

    restaurar() {
      this.atual = {...PADRAO};
      this.gravar();
    }
  };
  mapa.carregar();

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
      zonaMorta: {default: 0.3}
    },

    init() {
      // Estado anterior de cada botão por lado, para detectar bordas.
      this.anterior = {left: [], right: []};
      this.captura = null; // {acao, resta} enquanto espera o novo botão de uma ação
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
      this.cancelarCaptura();
    },

    // ---------------------------------------------------------------- configuração

    // O próximo botão apertado passa a acionar `acao`.
    capturar(acao) {
      if (!ACOES.includes(acao) || !this.el.sceneEl.renderer?.xr?.isPresenting) return;
      if (this.protegoControle) this.emitir('protego-fim', {origem: 'controle'});
      this.protegoControle = false;
      this.captura = {acao, resta: TEMPO_CAPTURA};
      this.emitir('controles-captura', {estado: 'inicio', acao});
    },

    cancelarCaptura() {
      if (!this.captura) return;
      const {acao} = this.captura;
      this.captura = null;
      this.emitir('controles-captura', {estado: 'cancelada', acao});
    },

    // Gatilho e Grip operam o painel durante a captura; os capacitivos do Quest não têm `pressed`.
    lerCaptura(apertados, delta) {
      for (const lado of ['right', 'left']) {
        for (let i = 2; i < apertados[lado].length; i++) {
          if (!apertados[lado][i] || this.anterior[lado][i]) continue;
          const botao = `${lado}:${i}`;
          const {acao} = this.captura;
          if (botao === MENU_FIXO) {
            this.emitir('controles-captura', {estado: 'fixo', acao});
          } else if (Object.hasOwn(BOTOES, botao)) {
            this.captura = null;
            const trocada = mapa.atribuir(acao, botao);
            this.emitir('controles-captura', {estado: 'feita', acao, botao, trocada});
            return;
          }
        }
      }
      this.captura.resta -= Math.min(delta || 0, 100) / 1000;
      if (this.captura.resta <= 0) this.cancelarCaptura();
    },

    // ---------------------------------------------------------------- controles

    tick(time, delta) {
      const xr = this.el.sceneEl.renderer?.xr;
      if (!xr?.isPresenting) return;
      const fontes = Array.from(xr.getSession()?.inputSources ?? []).filter(controleFisico);
      const eixos = {};
      const apertados = {left: [], right: []};
      for (const {handedness, gamepad} of fontes) {
        apertados[handedness] = Array.from(gamepad.buttons, b => Boolean(b?.pressed));
        eixos[handedness] = gamepad.axes;
      }
      if (this.captura) this.lerCaptura(apertados, delta);
      else this.lerAcoes(apertados, eixos);
      this.anterior = apertados;
    },

    lerAcoes(apertados, eixos) {
      const estado = (quadro, botao) => {
        const [lado, indice] = botao.split(':');
        return Boolean(quadro[lado][indice]);
      };
      const apertado = botao => estado(apertados, botao);
      const borda = botao => apertado(botao) && !estado(this.anterior, botao);

      if (borda(mapa.botao('menu'))) this.emitir('controle-menu', {origem: 'controle'});
      // Alternativa fixa, caso o navegador não entregue o ☰ ao WebXR.
      if (borda(MENU_FIXO)) {
        this.emitir('controle-menu', {origem: 'controle', alternativa: 'clique-analogico-direito'});
      }

      // Aparato: emitido no aperto para o desvio responder de imediato.
      if (borda(mapa.botao('aparato'))) {
        this.emitir('controle-dash', {
          direcao: direcaoDoAnalogico(eixos.left, this.data.zonaMorta), origem: 'controle'
        });
      }

      // Controle perdido conta como botão solto: o Protego não fica preso.
      if (borda(mapa.botao('protego')) && !this.protegoControle) {
        this.protegoControle = true;
        this.emitir('protego-inicio', {origem: 'controle'});
      } else if (!apertado(mapa.botao('protego')) && this.protegoControle) {
        this.protegoControle = false;
        this.emitir('protego-fim', {origem: 'controle'});
      }

      if (borda(mapa.botao('correr'))) this.emitir('corrida', {origem: 'controle'});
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

  Object.assign(AFRAME.components['entrada-controles'], {mapa, direcaoDoAnalogico});
})();
