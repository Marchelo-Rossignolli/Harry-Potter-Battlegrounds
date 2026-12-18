/* global AFRAME, THREE */
/**
 * Tela de resultado da prova de combos. Fica na a-scene (`placar-prova`).
 *
 * Não conta nada: quem conta e calcula os pontos é pontuacao-prova.js. A tela lê `prova-pontuacao`
 * {pontos, tempoTotal, tentativas, acertos, precisao, simples, completos, rodadas, parcelas} e mostra,
 * num painel diante do jogador, os pontos totais, as três parcelas (velocidade, precisão e
 * conjurações completas), o tempo, os acertos, a precisão, simples × completas e cada rodada, com os
 * botões "Jogar de novo" e "Fechar". A tela de iniciais (iniciais-prova) abre ao lado, à direita.
 *
 * Eventos ouvidos na cena:
 * - `prova-iniciada` {}: esconde a tela e marca a prova como ativa;
 * - `prova-pontuacao` {...}: guarda a pontuação; na primeira de cada prova abre a tela, e nas
 *   seguintes (voz tardia que promove um acerto) só redesenha;
 * - `prova-cancelada` {}: esconde a tela e zera, sem resultado.
 *
 * Eventos emitidos na cena:
 * - `prova-resultado` {...estado()}: a cada `prova-pontuacao` (compatibilidade com quem já ouvia);
 * - `prova-jogar-de-novo` {}: botão "Jogar de novo" (ou Enter no computador, com a tela aberta);
 * - `placar-fechado` {}: botão "Fechar".
 *
 * API: `estado()` devolve {ativo, concluida, pontos, tempoTotal, rodadas, tentativas, acertos,
 * precisao, simples, completos, parcelas}, com tempos em segundos e precisão de 0 a 1;
 * `mostrarResultado()`, `esconder()` e `visivel()`.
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

  const milhar = n => Math.round(n || 0).toLocaleString('pt-BR');

  function formatarTempo(segundos) {
    const s = Math.max(0, segundos || 0);
    const minutos = Math.floor(s / 60);
    const resto = (s - minutos * 60).toFixed(1).replace('.', ',');
    return minutos ? `${minutos} min ${resto.padStart(4, '0')} s` : `${resto} s`;
  }

  AFRAME.registerComponent('placar-prova', {
    init() {
      this.zerar();
      this.painel = null;
      this.mesh = null;
      this.textura = null;
      this.raycaster = new THREE.Raycaster();
      this.tmp = {
        origem: new THREE.Vector3(), direcao: new THREE.Vector3(), cabeca: new THREE.Vector3(),
        ponto: new THREE.Vector3(), quat: new THREE.Quaternion()
      };
      this.gatilhos = {left: false, right: false};
      this.handlers = {
        'prova-iniciada': () => this.iniciar(),
        'prova-pontuacao': e => this.aoPontuar(e.detail || {}),
        'prova-cancelada': () => this.cancelar()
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
      if (!this.painel) return;
      this.painel.removeFromParent();
      this.mesh.geometry.dispose();
      this.mesh.material.dispose();
      this.textura.dispose();
      this.painel = null;
    },

    // ------------------------------------------------------------------ Pontuação

    zerar() {
      this.ativo = false;
      this.pontuacao = null;
    },

    iniciar() {
      this.zerar();
      this.ativo = true;
      this.esconder();
    },

    aoPontuar(p) {
      const primeira = !this.pontuacao;
      this.ativo = false;
      this.pontuacao = p;
      if (primeira) this.mostrarResultado();
      else if (this.visivel()) this.desenhar();
      this.el.emit('prova-resultado', this.estado(), false);
    },

    cancelar() {
      this.zerar();
      this.esconder();
    },

    estado() {
      const p = this.pontuacao || {};
      return {
        ativo: this.ativo,
        concluida: Boolean(this.pontuacao),
        pontos: p.pontos ?? 0,
        tempoTotal: p.tempoTotal ?? 0,
        rodadas: (p.rodadas || []).map(r => ({...r})),
        tentativas: p.tentativas ?? 0,
        acertos: p.acertos ?? 0,
        precisao: p.precisao ?? 0,
        simples: p.simples ?? 0,
        completos: p.completos ?? 0,
        parcelas: {velocidade: 0, precisao: 0, completos: 0, ...(p.parcelas || {})}
      };
    },

    // ------------------------------------------------------------------ Tela

    criarPainel() {
      if (this.painel) return;
      this.canvas = document.createElement('canvas');
      this.canvas.width = TEX.w;
      this.canvas.height = TEX.h;
      this.ctx = this.canvas.getContext('2d');
      this.textura = new THREE.CanvasTexture(this.canvas);
      this.textura.colorSpace = THREE.SRGBColorSpace;
      this.textura.generateMipmaps = false;
      this.textura.minFilter = THREE.LinearFilter;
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

    visivel() { return Boolean(this.painel?.visible); },

    mostrarResultado() {
      this.criarPainel();
      this.posicionarDiante();
      this.desenhar();
      this.painel.visible = true;
    },

    esconder() {
      if (this.painel) this.painel.visible = false;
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
        ctx.textBaseline = 'middle';
        ctx.fillText(t, x, y);
      };
      const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
      caixa(8, 8, w - 16, h - 16, 36, CORES.moldura, CORES.latao, 8);
      caixa(36, 36, w - 72, h - 72, 24, CORES.fundo, CORES.borda, 4);

      // Pontos totais em destaque.
      texto('Prova concluída', 72, 92, {tamanho: 44, fonte: SERIFA, peso: 'bold'});
      texto(`${milhar(e.pontos)} pts`, w - 72, 96, {tamanho: 76, fonte: SERIFA, peso: 'bold', cor: CORES.acento, alinhar: 'right'});

      // Parcelas da pontuação.
      const parcelas = [
        ['Velocidade', e.parcelas.velocidade, 'acertos rápidos'],
        ['Precisão', e.parcelas.precisao, 'acertos ÷ tentativas'],
        ['Completas', e.parcelas.completos, 'gesto + voz']
      ];
      const larg = 340;
      parcelas.forEach(([titulo, valor, nota], i) => {
        const x = 64 + i * (larg + 26);
        caixa(x, 150, larg, 150, 20, CORES.cartao, CORES.borda, 3);
        texto(titulo, x + larg / 2, 182, {tamanho: 28, cor: CORES.suave, alinhar: 'center'});
        texto(`+${milhar(valor)}`, x + larg / 2, 236, {tamanho: 54, fonte: SERIFA, peso: 'bold',
          cor: i === 2 ? CORES.completo : CORES.acento, alinhar: 'center'});
        texto(nota, x + larg / 2, 278, {tamanho: 22, cor: CORES.suave, alinhar: 'center'});
      });

      // Números da prova.
      const linha = [
        ['Tempo', formatarTempo(e.tempoTotal)],
        ['Acertos', `${e.acertos}/${e.tentativas} · ${Math.round(e.precisao * 100)} %`],
        ['Simples × completas', `${e.simples} × ${e.completos}`]
      ];
      linha.forEach(([titulo, valor], i) => {
        const x = 64 + i * (larg + 26) + larg / 2;
        texto(titulo, x, 336, {tamanho: 24, cor: CORES.suave, alinhar: 'center'});
        texto(valor, x, 376, {tamanho: 38, peso: 'bold', alinhar: 'center'});
      });

      // Rodadas.
      let y = 438;
      caixa(64, 408, w - 128, 222, 16, 'rgba(255, 255, 255, 0.35)', CORES.borda, 2);
      e.rodadas.slice(0, 4).forEach((r, i) => {
        const lugar = r.posicao === 'longe' ? ' · longe' : r.posicao === 'perto' ? ' · perto' : '';
        texto(`Rodada ${i + 1}${lugar}`, 96, y + 8, {tamanho: 30, peso: 'bold'});
        texto(`${formatarTempo(r.tempo)}  ·  ${r.acertos}/${r.tentativas} acertos  ·  ${plural(r.completos, 'completa', 'completas')}`,
          w - 96, y + 8, {tamanho: 28, cor: CORES.suave, alinhar: 'right'});
        y += 50;
      });

      this.regioes = BOTOES;
      for (const b of BOTOES) {
        const ativo = this.hover === b.id;
        caixa(b.x, b.y, b.w, b.h, 22, b.principal ? CORES.acento : CORES.cartao, ativo ? CORES.latao : CORES.borda, ativo ? 7 : 3);
        texto(b.rotulo, b.x + b.w / 2, b.y + b.h / 2 + 2, {tamanho: 38, peso: 'bold',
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
