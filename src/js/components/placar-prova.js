/* global AFRAME, THREE */
/**
 * Placar da prova de combos e tela de resultado. Fica na a-scene (`placar-prova`).
 *
 * Conta tentativas, acertos, precisão (acertos/tentativas), conjurações simples × completas e o
 * tempo de cada rodada e da prova inteira. Quem julga cada tentativa é prova-combos.js; o placar só
 * conta. Ao fim da prova, mostra o resultado num painel diante do jogador, com os botões
 * "Jogar de novo" e "Fechar".
 *
 * Eventos ouvidos na cena (emitidos por prova-combos.js):
 * - `prova-iniciada` {rodadas}: zera o placar e inicia o relógio total;
 * - `prova-rodada-iniciada` {rodada, passos, posicao: 'perto' | 'longe'}: inicia o relógio da rodada;
 * - `prova-tentativa` {rodada, passo, pedido, feitico, disparo, resultado, posicao, conjuracao}, com
 *   `resultado` 'acerto' | 'feitico-errado' | 'erro-mira' | 'nao-reconhecido'. `disparo` é uma chave
 *   opaca (número ou texto): tentativas e acertos com a mesma chave contam uma única vez;
 * - `prova-rodada-concluida` {rodada}: fecha o tempo da rodada; o intervalo até a próxima rodada ou até
 *   a conclusão não entra no tempo total;
 * - `prova-concluida` {}: fecha o tempo total e mostra o resultado;
 * - `prova-cancelada` {}: esconde a tela e zera, sem resultado.
 * E, de reforco-voz.js, `feitico-conjuracao` {disparo, tipo, momento}: o tipo de cada disparo. A
 * confirmação tardia da voz (`momento: 'voz'`) transforma em completo um acerto simples já contado
 * do mesmo disparo, uma única vez, sem nova tentativa nem novo acerto. Sem `feitico-conjuracao`,
 * vale o campo `conjuracao` da tentativa e, na falta dele, a simples.
 *
 * Eventos emitidos na cena:
 * - `prova-resultado` {...estado()}: na conclusão e de novo quando a voz tardia promove um acerto;
 * - `prova-jogar-de-novo` {}: botão "Jogar de novo" (ou Enter no computador, com a tela aberta);
 * - `placar-fechado` {}: botão "Fechar".
 *
 * API: `estado()` devolve {ativo, concluida, tempoTotal, rodadas: [{rodada, posicao, tempo,
 * tentativas, acertos, simples, completos}], tentativas, acertos, precisao, simples, completos},
 * com tempos em segundos e precisão de 0 a 1; `mostrarResultado()`, `esconder()` e `visivel()`.
 */
(() => {
  const LARGURA = 0.9;
  const ALTURA = 0.6;
  const TEX = {w: 1200, h: 800};
  const DISTANCIA_VR = 1.3;
  const DISTANCIA_MESA = 0.8;
  const SERIFA = 'Georgia, "Times New Roman", serif';
  const SANS = '"Segoe UI", Arial, sans-serif';
  const CORES = {
    moldura: '#1a302f', latao: '#c99e52', fundo: '#efe2c2', borda: '#9b7a4a', cartao: '#e6d5ae',
    texto: '#2b1d10', suave: '#6b5434', acento: '#1e5643', realce: '#e0cc9f', completo: '#b8860b'
  };
  const BOTOES = [
    {id: 'jogar-de-novo', rotulo: 'Jogar de novo', x: 200, y: 660, w: 420, h: 96, principal: true},
    {id: 'fechar', rotulo: 'Fechar', x: 660, y: 660, w: 340, h: 96}
  ];

  function isPhysicalController(input) {
    return (input.handedness === 'left' || input.handedness === 'right') &&
      input.targetRayMode === 'tracked-pointer' && input.gamepad && !input.hand;
  }

  const chave = disparo => (disparo === null || disparo === undefined ? null : String(disparo));
  const tipo = conjuracao => (conjuracao === 'completa' ? 'completa' : 'simples');

  function formatarTempo(segundos) {
    const s = Math.max(0, segundos || 0);
    const minutos = Math.floor(s / 60);
    const resto = (s - minutos * 60).toFixed(1).replace('.', ',');
    return minutos ? `${minutos} min ${resto.padStart(4, '0')} s` : `${resto} s`;
  }

  AFRAME.registerComponent('placar-prova', {
    init() {
      this.zerar();
      this.criarPainel();
      this.raycaster = new THREE.Raycaster();
      this.tmp = {
        origem: new THREE.Vector3(), direcao: new THREE.Vector3(), cabeca: new THREE.Vector3(),
        ponto: new THREE.Vector3(), quat: new THREE.Quaternion()
      };
      this.gatilhos = {left: false, right: false};
      this.handlers = {
        'prova-iniciada': () => this.iniciar(),
        'prova-rodada-iniciada': e => this.iniciarRodada(e.detail || {}),
        'prova-tentativa': e => this.registrarTentativa(e.detail || {}),
        'prova-rodada-concluida': e => this.concluirRodada(e.detail || {}),
        'prova-concluida': () => this.concluir(),
        'prova-cancelada': () => this.cancelar(),
        'feitico-conjuracao': e => this.registrarConjuracao(e.detail || {})
      };
      this.onMouseDown = event => {
        if (event.button === 0) this.mouse = {x: event.clientX, y: event.clientY};
      };
      this.onMouseUp = event => {
        const inicio = this.mouse;
        this.mouse = null;
        if (event.button !== 0 || !inicio || !this.visivel()) return;
        if (Math.hypot(event.clientX - inicio.x, event.clientY - inicio.y) > 6) return;
        const hit = this.intersecaoMouse(event);
        if (hit) this.clicarUv(hit.uv);
      };
      this.onTecla = event => {
        if (event.code === 'Enter' && this.visivel() && !event.repeat) this.acionar('jogar-de-novo');
      };
    },

    play() {
      for (const [nome, fn] of Object.entries(this.handlers)) this.el.addEventListener(nome, fn);
      const ligar = () => {
        this.el.canvas.addEventListener('mousedown', this.onMouseDown);
        this.el.canvas.addEventListener('mouseup', this.onMouseUp);
      };
      if (this.el.canvas) ligar();
      else this.el.addEventListener('render-target-loaded', ligar, {once: true});
      window.addEventListener('keydown', this.onTecla);
    },

    pause() {
      for (const [nome, fn] of Object.entries(this.handlers)) this.el.removeEventListener(nome, fn);
      this.el.canvas?.removeEventListener('mousedown', this.onMouseDown);
      this.el.canvas?.removeEventListener('mouseup', this.onMouseUp);
      window.removeEventListener('keydown', this.onTecla);
    },

    remove() {
      this.painel.removeFromParent();
      this.mesh.geometry.dispose();
      this.mesh.material.dispose();
      this.textura.dispose();
    },

    // ------------------------------------------------------------------ Contagem

    zerar() {
      this.ativo = false;
      this.concluida = false;
      this.inicio = 0;
      this.fim = 0;
      this.pausaDesde = null;   // início do intervalo entre rodadas em curso
      this.pausado = 0;         // s de intervalos já encerrados
      this.rodadas = [];
      // Chave do disparo → {resultado, rodada}; acertos: chave → {conjuracao, rodada}.
      this.tentativas = new Map();
      this.acertos = new Map();
      // Chave do disparo → 'simples' | 'completa', conforme reforco-voz.
      this.conjuracoes = new Map();
      this.semChave = 0;
    },

    agora() { return performance.now() / 1000; },

    iniciar() {
      this.zerar();
      this.ativo = true;
      this.inicio = this.agora();
      this.esconder();
    },

    // Encerra o intervalo entre rodadas, se houver.
    retomar() {
      if (this.pausaDesde === null) return;
      this.pausado += this.agora() - this.pausaDesde;
      this.pausaDesde = null;
    },

    rodadaAtual() { return this.rodadas[this.rodadas.length - 1] || null; },

    iniciarRodada({rodada, posicao}) {
      if (!this.ativo) return;
      this.retomar();
      const atual = this.rodadaAtual();
      if (atual && atual.fim === null) atual.fim = this.agora();
      this.rodadas.push({rodada: rodada ?? this.rodadas.length, posicao: posicao || null, inicio: this.agora(), fim: null});
    },

    concluirRodada({rodada}) {
      if (!this.ativo) return;
      const r = this.rodadas.find(x => x.rodada === rodada) || this.rodadaAtual();
      if (!r || r.fim !== null) return;
      r.fim = this.agora();
      this.pausaDesde = r.fim;
    },

    registrarTentativa(d) {
      if (!this.ativo) return;
      const k = chave(d.disparo) ?? `sem-chave-${++this.semChave}`;
      const rodada = d.rodada ?? this.rodadaAtual()?.rodada ?? 0;
      if (!this.tentativas.has(k)) this.tentativas.set(k, {resultado: d.resultado, rodada});
      if (d.resultado !== 'acerto' || this.acertos.has(k)) return;
      this.tentativas.get(k).resultado = 'acerto';
      this.acertos.set(k, {conjuracao: this.conjuracoes.get(k) ?? tipo(d.conjuracao), rodada});
    },

    registrarConjuracao({disparo, tipo: t}) {
      const k = chave(disparo);
      if (k === null) return;
      const novo = tipo(t);
      if (this.conjuracoes.get(k) !== 'completa') this.conjuracoes.set(k, novo);
      const acerto = this.acertos.get(k);
      if (!acerto || acerto.conjuracao === 'completa' || novo !== 'completa') return;
      acerto.conjuracao = 'completa';
      if (this.concluida) {
        this.desenhar();
        this.el.emit('prova-resultado', this.estado(), false);
      }
    },

    concluir() {
      if (!this.ativo) return;
      const fim = this.pausaDesde ?? this.agora();
      for (const r of this.rodadas) if (r.fim === null) r.fim = fim;
      this.fim = fim;
      this.ativo = false;
      this.concluida = true;
      this.mostrarResultado();
      this.el.emit('prova-resultado', this.estado(), false);
    },

    cancelar() {
      this.zerar();
      this.esconder();
    },

    estado() {
      const fimTotal = this.concluida ? this.fim : this.pausaDesde ?? this.agora();
      const tentativas = [...this.tentativas.values()];
      const acertos = [...this.acertos.values()];
      const contar = (lista, rodada, f = () => true) => lista.filter(x => (rodada === undefined || x.rodada === rodada) && f(x)).length;
      const completa = x => x.conjuracao === 'completa';
      const nAcertos = acertos.length;
      const completos = contar(acertos, undefined, completa);
      return {
        ativo: this.ativo,
        concluida: this.concluida,
        tempoTotal: this.inicio ? +(fimTotal - this.inicio - this.pausado).toFixed(3) : 0,
        rodadas: this.rodadas.map(r => ({
          rodada: r.rodada,
          posicao: r.posicao,
          tempo: +(((r.fim ?? fimTotal) - r.inicio)).toFixed(3),
          tentativas: contar(tentativas, r.rodada),
          acertos: contar(acertos, r.rodada),
          simples: contar(acertos, r.rodada, x => !completa(x)),
          completos: contar(acertos, r.rodada, completa)
        })),
        tentativas: tentativas.length,
        acertos: nAcertos,
        precisao: tentativas.length ? +(nAcertos / tentativas.length).toFixed(4) : 0,
        simples: nAcertos - completos,
        completos
      };
    },

    // ------------------------------------------------------------------ Tela

    criarPainel() {
      this.canvas = document.createElement('canvas');
      this.canvas.width = TEX.w;
      this.canvas.height = TEX.h;
      this.ctx = this.canvas.getContext('2d');
      this.textura = new THREE.CanvasTexture(this.canvas);
      this.textura.colorSpace = THREE.SRGBColorSpace;
      this.mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(LARGURA, ALTURA),
        new THREE.MeshBasicMaterial({map: this.textura, transparent: true, toneMapped: false, depthTest: false})
      );
      // Sempre à frente da varinha e do grimório, que ficam entre o jogador e a tela.
      this.mesh.renderOrder = 20;
      this.mesh.name = 'spell-ignore-raycast';
      this.painel = new THREE.Group();
      this.painel.name = 'placar-prova';
      this.painel.visible = false;
      this.painel.add(this.mesh);
      this.el.object3D.add(this.painel);
    },

    visivel() { return this.painel.visible; },

    mostrarResultado() {
      this.posicionarDiante();
      this.desenhar();
      this.painel.visible = true;
    },

    esconder() {
      this.painel.visible = false;
      this.hover = null;
    },

    posicionarDiante() {
      const {cabeca, direcao, ponto} = this.tmp;
      const head = this.el.camera?.el?.object3D ?? this.el.querySelector('#head')?.object3D;
      if (head) head.getWorldPosition(cabeca);
      else cabeca.set(0, 1.6, 0);
      if (this.el.camera) this.el.camera.getWorldDirection(direcao);
      else direcao.set(0, 0, -1);
      direcao.y = 0;
      if (direcao.lengthSq() < 1e-6) direcao.set(0, 0, -1);
      direcao.normalize();
      const imersivo = this.el.renderer?.xr?.isPresenting;
      ponto.copy(cabeca).addScaledVector(direcao, imersivo ? DISTANCIA_VR : DISTANCIA_MESA);
      ponto.y = cabeca.y - (imersivo ? 0.1 : 0.02);
      this.painel.position.copy(ponto);
      this.painel.lookAt(cabeca.x, ponto.y, cabeca.z);
      this.painel.updateMatrixWorld(true);
    },

    desenhar() {
      const ctx = this.ctx;
      const {w, h} = TEX;
      const e = this.estado();
      ctx.clearRect(0, 0, w, h);
      const caixa = (x, y, cw, ch, r, preencher, contorno, linha = 4) => {
        ctx.beginPath();
        ctx.roundRect(x, y, cw, ch, r);
        if (preencher) { ctx.fillStyle = preencher; ctx.fill(); }
        if (contorno) { ctx.lineWidth = linha; ctx.strokeStyle = contorno; ctx.stroke(); }
      };
      const texto = (t, x, y, {tamanho = 34, fonte = SANS, cor = CORES.texto, peso = '', alinhar = 'left'} = {}) => {
        ctx.font = `${peso} ${tamanho}px ${fonte}`.trim();
        ctx.fillStyle = cor;
        ctx.textAlign = alinhar;
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(t, x, y);
      };
      caixa(8, 8, w - 16, h - 16, 36, CORES.moldura, CORES.latao, 8);
      caixa(36, 36, w - 72, h - 72, 24, CORES.fundo, CORES.borda, 4);
      texto('Prova concluída', w / 2, 120, {tamanho: 60, fonte: SERIFA, peso: 'bold', alinhar: 'center'});

      const blocos = [
        ['Tempo', formatarTempo(e.tempoTotal), ''],
        ['Precisão', `${Math.round(e.precisao * 100)} %`, `${e.acertos} ${e.acertos === 1 ? 'acerto' : 'acertos'} em ${e.tentativas} ${e.tentativas === 1 ? 'tentativa' : 'tentativas'}`],
        ['Conjurações', `${e.simples} × ${e.completos}`, 'simples × completas']
      ];
      const larg = 330;
      blocos.forEach(([titulo, valor, nota], i) => {
        const x = 64 + i * (larg + 25);
        caixa(x, 160, larg, 200, 20, CORES.cartao, CORES.borda, 3);
        texto(titulo, x + larg / 2, 210, {tamanho: 30, cor: CORES.suave, alinhar: 'center'});
        texto(valor, x + larg / 2, 290, {tamanho: 58, fonte: SERIFA, peso: 'bold',
          cor: i === 2 ? CORES.completo : CORES.acento, alinhar: 'center'});
        if (nota) texto(nota, x + larg / 2, 338, {tamanho: 22, cor: CORES.suave, alinhar: 'center'});
      });

      let y = 420;
      for (const r of e.rodadas.slice(0, 5)) {
        const lugar = r.posicao === 'longe' ? ' · longe' : r.posicao === 'perto' ? ' · perto' : '';
        texto(`Rodada ${r.rodada + 1}${lugar}`, 90, y, {tamanho: 30, peso: 'bold'});
        texto(`${formatarTempo(r.tempo)}  ·  ${r.acertos}/${r.tentativas} acertos  ·  ${r.completos} ${r.completos === 1 ? 'completa' : 'completas'}`,
          w - 90, y, {tamanho: 30, cor: CORES.suave, alinhar: 'right'});
        y += 46;
      }

      this.regioes = BOTOES;
      for (const b of BOTOES) {
        const ativo = this.hover === b.id;
        caixa(b.x, b.y, b.w, b.h, 22, b.principal ? CORES.acento : CORES.cartao, ativo ? CORES.latao : CORES.borda, ativo ? 7 : 3);
        texto(b.rotulo, b.x + b.w / 2, b.y + 62, {tamanho: 38, peso: 'bold',
          cor: b.principal ? '#f6edd7' : CORES.texto, alinhar: 'center'});
      }
      this.textura.needsUpdate = true;
    },

    regiaoEmUv(uv) {
      const x = uv.x * TEX.w;
      const y = (1 - uv.y) * TEX.h;
      return BOTOES.find(b => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) || null;
    },

    clicarUv(uv) {
      const b = this.regiaoEmUv(uv);
      if (b) this.acionar(b.id);
    },

    acionar(id) {
      if (!this.visivel()) return;
      this.esconder();
      if (id === 'jogar-de-novo') this.el.emit('prova-jogar-de-novo', {}, false);
      else this.el.emit('placar-fechado', {}, false);
    },

    intersecaoMouse(event) {
      const camera = this.el.camera;
      const rect = this.el.canvas?.getBoundingClientRect();
      if (!camera || !rect) return null;
      const ndc = new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1);
      this.raycaster.setFromCamera(ndc, camera);
      this.raycaster.far = 10;
      return this.raycaster.intersectObject(this.mesh, false)[0] ?? null;
    },

    // Com a tela aberta no VR, o raio de cada controle aponta os botões e o gatilho aciona. Enquanto
    // um raio está sobre a tela, o traçado fica suspenso para o gatilho não começar um gesto.
    tick() {
      if (!this.visivel()) return;
      const xr = this.el.renderer?.xr;
      if (!xr?.isPresenting) return;
      const space = xr.getReferenceSpace();
      const rig = this.el.querySelector('#player-rig')?.object3D;
      const frame = this.el.frame;
      if (!space || !rig || !frame) return;
      rig.updateMatrixWorld();
      const {origem, direcao, quat} = this.tmp;
      let hover = null;
      let mirando = false;
      for (const fonte of Array.from(xr.getSession()?.inputSources ?? []).filter(isPhysicalController)) {
        const pose = frame.getPose(fonte.targetRaySpace, space);
        if (!pose) continue;
        const {position: p, orientation: o} = pose.transform;
        origem.set(p.x, p.y, p.z).applyMatrix4(rig.matrixWorld);
        quat.set(o.x, o.y, o.z, o.w);
        direcao.set(0, 0, -1).applyQuaternion(quat).transformDirection(rig.matrixWorld);
        this.raycaster.set(origem, direcao);
        this.raycaster.far = 6;
        const hit = this.raycaster.intersectObject(this.mesh, false)[0];
        const gatilho = Boolean(fonte.gamepad.buttons[0]?.pressed);
        const lado = fonte.handedness;
        if (hit) {
          mirando = true;
          const regiao = this.regiaoEmUv(hit.uv);
          if (regiao) hover = regiao.id;
          if (gatilho && !this.gatilhos[lado] && regiao) {
            this.gatilhos[lado] = gatilho;
            this.el.components['tracado-varinha']?.suspender();
            this.acionar(regiao.id);
            return;
          }
        }
        this.gatilhos[lado] = gatilho;
      }
      if (mirando) this.el.components['tracado-varinha']?.suspender();
      if (hover !== this.hover) {
        this.hover = hover;
        this.desenhar();
      }
    }
  });

  Object.assign(AFRAME.components['placar-prova'], {formatarTempo});
})();
