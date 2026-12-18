/* global AFRAME, THREE */
/**
 * Componente A-Frame: visual-prova (na a-scene)
 *
 * Camada visual da prova de combos. A lógica fica em prova-combos.js, e aqui só se desenha.
 *
 * - Quadro da espera: placa fixa junto à marca de início, com o convite para a prova, as regras de
 *   pontuação em uma linha e uma lista rol?vel dos melhores do placar (`window.HPBPlacar.top`).
 * - HUD da prova: painel diante do jogador, acima da linha dos olhos para não cobrir o espantalho, que
 *   acompanha o giro da cabeça com atraso suave. Mostra a faixa "MOMENTO DE TESTE", a rodada, a
 *   sequência da rodada (feitos, atual e próximos), o feitiço da vez em destaque (nome na cor do
 *   feitiço e traçado-guia do grimório) e o retorno imediato de cada tentativa (✓ verde / ✗ vermelho,
 *   com a moldura piscando na mesma cor).
 * - Cronômetro: plaqueta própria sobre o HUD, redesenhada 10 vezes por segundo, sem redesenhar o HUD.
 * - Contagem regressiva: 3, 2, 1 e "Já!" em letras grandes no lugar do conteúdo do HUD.
 *
 * Eventos ouvidos na cena (contrato em hpb-worktrees/sprint-05/contrato-prova.md):
 * `prova-estado` {fase, rodada, totalRodadas, passo, passos, pedido, retorno}, `prova-contagem`
 * {segundos}, `prova-tentativa` (retorno imediato, caso o estado chegue depois), `prova-iniciada`,
 * `prova-concluida`, `prova-cancelada` e `placar-salvo` (atualiza o top da placa).
 * O cronômetro lê `components['prova-combos'].estadoHud()` a cada quadro; sem essa API, conta o tempo
 * desde `prova-iniciada`, descontando as pausas entre rodadas.
 *
 * API: `estadoVisual()` devolve {fase, hudVisivel, quadroVisivel, contagem, rodada, passo, pedido,
 * retorno, cronometro} para os ensaios.
 */
(() => {
  const SERIFA = 'Georgia, "Times New Roman", serif';
  const SANS = '"Segoe UI", Arial, sans-serif';
  const CORES = {
    fundo: 'rgba(20, 30, 29, 0.94)', latao: '#d8b25a', texto: '#f5ecd2', suave: '#c9b98f',
    acerto: '#5fd17a', erro: '#ff5a5a', atual: '#f2c14e', apagado: 'rgba(255, 255, 255, 0.22)'
  };
  const HUD = {w: 1024, h: 576, largura: 1.0};
  const RELOGIO = {w: 512, h: 112, largura: 0.38};
  const QUADRO = {w: 1024, h: 640, largura: 1.2};
  const MAX_PLACAR = 200;
  const LINHAS_PLACAR = 5;
  const DISTANCIA = 1.7;          // m à frente da cabeça
  const ELEVACAO = 0.42;          // m acima da linha dos olhos
  const SEGUIR = 3;               // rapidez do atraso suave (1/s)
  const RETORNO_S = 1.4;          // s que o retorno da tentativa fica no HUD
  const TEXTOS = {
    acerto: 'Acertou!',
    'feitico-errado': 'Feitiço errado',
    'erro-mira': 'Não atingiu o espantalho',
    'nao-reconhecido': 'Gesto não reconhecido',
    excedente: 'Passo já concluído'
  };

  const paginas = () => AFRAME.components.grimorio?.PAGINAS || [];
  const pagina = chave => paginas().find(p => p.feitico === chave) || {feitico: chave, nome: chave || '', cor: CORES.texto};

  function formatarCronometro(segundos) {
    const s = Math.max(0, segundos || 0);
    const min = Math.floor(s / 60);
    const resto = (s - min * 60).toFixed(1).replace('.', ',').padStart(4, '0');
    return `${String(min).padStart(2, '0')}:${resto}`;
  }

  function caixa(ctx, x, y, w, h, r, preencher, contorno, linha = 4) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    if (preencher) { ctx.fillStyle = preencher; ctx.fill(); }
    if (contorno) { ctx.lineWidth = linha; ctx.strokeStyle = contorno; ctx.stroke(); }
  }

  function texto(ctx, t, x, y, {tamanho = 36, fonte = SANS, cor = CORES.texto, peso = '', alinhar = 'left', base = 'middle'} = {}) {
    ctx.font = `${peso} ${tamanho}px ${fonte}`.trim();
    ctx.fillStyle = cor;
    ctx.textAlign = alinhar;
    ctx.textBaseline = base;
    ctx.fillText(t, x, y);
  }

  // Reduz o corpo do texto até caber na largura.
  function caber(ctx, t, largura, tamanho, fonte, peso = '') {
    let corpo = tamanho;
    do {
      ctx.font = `${peso} ${corpo}px ${fonte}`.trim();
      if (ctx.measureText(t).width <= largura) break;
      corpo -= 4;
    } while (corpo > 20);
    return corpo;
  }

  function painel(tex, largura, nome, ordem) {
    const canvas = document.createElement('canvas');
    canvas.width = tex.w;
    canvas.height = tex.h;
    const textura = new THREE.CanvasTexture(canvas);
    textura.colorSpace = THREE.SRGBColorSpace;
    textura.generateMipmaps = false;
    textura.minFilter = THREE.LinearFilter;
    textura.anisotropy = 4;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(largura, largura * tex.h / tex.w),
      new THREE.MeshBasicMaterial({map: textura, transparent: true, toneMapped: false, fog: false, depthTest: false}));
    mesh.name = 'spell-ignore-raycast';
    mesh.renderOrder = ordem;
    mesh.userData.nome = nome;
    return {canvas, ctx: canvas.getContext('2d'), textura, mesh};
  }

  AFRAME.registerComponent('visual-prova', {
    init() {
      this.fase = 'espera';
      this.est = {rodada: 0, totalRodadas: 3, passo: 0, passos: [], pedido: null, retorno: null};
      this.contagem = null;
      this.retornoAte = 0;
      this.top = [];
      this.inicioPlacar = 0;
      this.revisaoTop = 0;
      this.eixoPlacar = 0;
      this.repetirPlacar = 0;
      this.raioPlacar = new THREE.Raycaster();
      this.raioPlacar.far = 6;
      this.quatPlacar = new THREE.Quaternion();
      this.desenhos = new Map();
      this.relogioLocal = {inicio: 0, pausado: 0, pausaDesde: null, fim: null};
      this.tmp = {cabeca: new THREE.Vector3(), dir: new THREE.Vector3(), alvo: new THREE.Vector3()};
      this.yaw = null;

      this.hud = painel(HUD, HUD.largura, 'hud', 30);
      this.relogio = painel(RELOGIO, RELOGIO.largura, 'cronometro', 31);
      this.relogio.mesh.position.set(HUD.largura / 2 - RELOGIO.largura / 2, HUD.largura * HUD.h / HUD.w / 2 + 0.07, 0);
      this.grupoHud = new THREE.Group();
      this.grupoHud.name = 'visual-prova-hud';
      this.grupoHud.visible = false;
      this.grupoHud.add(this.hud.mesh, this.relogio.mesh);
      this.el.object3D.add(this.grupoHud);

      this.quadro = painel(QUADRO, QUADRO.largura, 'quadro', 5);
      this.quadro.mesh.material.depthTest = true;
      this.quadro.mesh.name = 'visual-prova-quadro';
      this.el.object3D.add(this.quadro.mesh);

      const on = (nome, f) => {
        this.ouvintes.push([nome, f]);
        this.el.addEventListener(nome, f);
      };
      this.ouvintes = [];
      on('prova-estado', e => this.aoEstado(e.detail || {}));
      on('prova-contagem', e => this.aoContagem(e.detail || {}));
      on('prova-tentativa', e => this.aoTentativa(e.detail || {}));
      on('prova-iniciada', () => this.aoIniciar());
      on('prova-rodada-concluida', () => { this.relogioLocal.pausaDesde ??= this.agora(); });
      on('prova-rodada-iniciada', () => this.retomarRelogio());
      on('prova-concluida', () => this.aoFim('resultado'));
      on('prova-cancelada', () => this.aoFim('espera'));
      on('placar-salvo', e => {
        const lista = e.detail?.lista ?? e.detail?.top;
        if (Array.isArray(lista)) {
          this.revisaoTop++;
          this.atualizarTop(lista);
        }
      });
      this.posicionarQuadro();
      this.carregarTop();
      this.desenharQuadro();
    },

    remove() {
      for (const [nome, f] of this.ouvintes) this.el.removeEventListener(nome, f);
      for (const p of [this.hud, this.relogio, this.quadro]) {
        p.mesh.removeFromParent();
        p.mesh.geometry.dispose();
        p.mesh.material.dispose();
        p.textura.dispose();
      }
      this.grupoHud.removeFromParent();
    },

    agora() { return performance.now() / 1000; },

    // ------------------------------------------------------------------ eventos

    aoEstado(d) {
      const fase = d.fase || this.fase;
      Object.assign(this.est, {
        rodada: d.rodada ?? this.est.rodada,
        totalRodadas: d.totalRodadas ?? this.est.totalRodadas,
        passo: d.passo ?? this.est.passo,
        passos: Array.isArray(d.passos) ? d.passos : this.est.passos,
        pedido: d.pedido ?? this.est.pedido
      });
      if (d.retorno) this.mostrarRetorno(d.retorno);
      else if (d.retorno === null && fase !== this.fase) this.est.retorno = null;
      this.mudarFase(fase);
    },

    aoContagem({segundos}) {
      this.contagem = segundos;
      this.mudarFase('contagem');
      this.desenharHud();
    },

    aoTentativa(d) {
      if (!d.resultado) return;
      this.mostrarRetorno({ok: d.resultado === 'acerto', texto: TEXTOS[d.resultado] || d.resultado, resultado: d.resultado});
    },

    aoIniciar() {
      this.relogioLocal = {inicio: this.agora(), pausado: 0, pausaDesde: null, fim: null};
      this.yaw = null;
      if (this.fase === 'espera' || this.fase === 'resultado') this.mudarFase('contagem');
    },

    aoFim(fase) {
      this.relogioLocal.fim ??= this.relogioLocal.pausaDesde ?? this.agora();
      this.contagem = null;
      this.est.retorno = null;
      this.mudarFase(fase);
      if (fase === 'espera') this.carregarTop();
    },

    retomarRelogio() {
      const r = this.relogioLocal;
      if (r.pausaDesde === null) return;
      r.pausado += this.agora() - r.pausaDesde;
      r.pausaDesde = null;
    },

    mostrarRetorno(retorno) {
      this.est.retorno = retorno;
      this.retornoAte = this.agora() + RETORNO_S;
      this.piscar = {cor: retorno.ok ? CORES.acerto : CORES.erro, ate: this.retornoAte};
      this.desenharHud();
    },

    mudarFase(fase) {
      const anterior = this.fase;
      this.fase = fase;
      if (fase !== 'contagem') this.contagem = fase === 'prova' && anterior === 'contagem' ? 0 : null;
      const emProva = fase === 'contagem' || fase === 'prova' || fase === 'pausa';
      if (emProva && !this.grupoHud.visible) this.yaw = null;
      this.grupoHud.visible = emProva;
      this.quadro.mesh.visible = !emProva;
      if (emProva) this.desenharHud();
      else this.desenharQuadro();
    },

    async carregarTop() {
      const revisao = ++this.revisaoTop;
      try {
        const lista = await window.HPBPlacar?.top?.(MAX_PLACAR);
        if (revisao === this.revisaoTop && Array.isArray(lista)) this.atualizarTop(lista);
      } catch (e) { /* o placar remoto pode falhar; a placa segue com o top anterior */ }
    },

    atualizarTop(lista) {
      this.top = lista.slice(0, MAX_PLACAR);
      this.inicioPlacar = Math.min(this.inicioPlacar, Math.max(0, this.top.length - LINHAS_PLACAR));
      this.desenharQuadro();
    },

    rolarPlacar(passo) {
      const max = Math.max(0, this.top.length - LINHAS_PLACAR);
      const inicio = Math.max(0, Math.min(max, this.inicioPlacar + passo));
      if (inicio === this.inicioPlacar) return;
      this.inicioPlacar = inicio;
      this.desenharQuadro();
    },

    lerRolagemPlacar() {
      if (!this.quadro.mesh.visible || this.top.length <= LINHAS_PLACAR) {
        this.eixoPlacar = 0;
        return;
      }
      const xr = this.el.renderer?.xr;
      const direita = xr?.isPresenting && Array.from(xr.getSession()?.inputSources ?? [])
        .find(f => f.handedness === 'right' && f.targetRayMode === 'tracked-pointer' && f.gamepad && !f.hand);
      const ay = direita?.gamepad?.axes[3] ?? direita?.gamepad?.axes[1] ?? 0;
      const ax = direita?.gamepad?.axes[2] ?? direita?.gamepad?.axes[0] ?? 0;
      const dir = Math.abs(ay) > 0.55 && Math.abs(ax) < 0.4 ? Math.sign(ay) : 0;
      const modal = this.el.components['iniciais-prova']?.visivel() ||
        this.el.components['placar-prova']?.visivel() ||
        this.el.querySelector('#vr-menu')?.object3D.visible;
      if (!dir || modal || !this.olhandoQuadro(xr)) {
        this.eixoPlacar = 0;
        return;
      }
      const agora = this.agora();
      const segurando = this.eixoPlacar === dir;
      if (!segurando || agora >= this.repetirPlacar) {
        this.rolarPlacar(dir * (segurando && Math.abs(ay) > 0.9 ? 3 : 1));
        this.repetirPlacar = agora + (segurando ? 0.13 : 0.35);
      }
      this.eixoPlacar = dir;
    },

    olhandoQuadro(xr) {
      const space = xr.getReferenceSpace();
      const pose = space && this.el.frame?.getViewerPose?.(space);
      const rig = this.el.querySelector('#player-rig')?.object3D;
      if (!pose || !rig) return false;
      const {position: p, orientation: o} = pose.transform;
      const {cabeca, dir} = this.tmp;
      rig.updateWorldMatrix(true, false);
      cabeca.set(p.x, p.y, p.z).applyMatrix4(rig.matrixWorld);
      dir.set(0, 0, -1).applyQuaternion(this.quatPlacar.set(o.x, o.y, o.z, o.w)).transformDirection(rig.matrixWorld);
      this.raioPlacar.set(cabeca, dir);
      return this.raioPlacar.intersectObject(this.quadro.mesh, false).length > 0;
    },

    // ------------------------------------------------------------------ tempo

    cronometro() {
      const hud = this.el.components['prova-combos']?.estadoHud?.();
      if (hud && typeof hud.tempoDecorrido === 'number') return hud.tempoDecorrido;
      const r = this.relogioLocal;
      if (!r.inicio) return 0;
      const fim = r.fim ?? r.pausaDesde ?? this.agora();
      return fim - r.inicio - r.pausado;
    },

    // ------------------------------------------------------------------ posição

    posicionarQuadro() {
      const m = this.el.components['prova-combos']?.data?.marca || {x: 0, y: 0, z: 4.7};
      this.quadro.mesh.position.set(m.x - 1.55, 2.05, m.z + 2.4);
      this.quadro.mesh.lookAt(m.x, 1.6, m.z);
    },

    seguirCabeca(dt) {
      const {cabeca, dir, alvo} = this.tmp;
      const camera = this.el.camera;
      if (!camera) return;
      camera.getWorldPosition(cabeca);
      camera.getWorldDirection(dir);
      const yaw = Math.atan2(dir.x, dir.z);
      if (this.yaw === null) this.yaw = yaw;
      else {
        let delta = yaw - this.yaw;
        delta = Math.atan2(Math.sin(delta), Math.cos(delta));
        this.yaw += delta * (1 - Math.exp(-dt * SEGUIR));
      }
      alvo.set(cabeca.x + Math.sin(this.yaw) * DISTANCIA, cabeca.y + ELEVACAO, cabeca.z + Math.cos(this.yaw) * DISTANCIA);
      this.grupoHud.position.copy(alvo);
      this.grupoHud.lookAt(cabeca);
    },

    tick(t, dtMs) {
      if (!this.grupoHud.visible) {
        this.lerRolagemPlacar();
        return;
      }
      this.eixoPlacar = 0;
      this.seguirCabeca(Math.min(0.1, (dtMs || 16) / 1000));
      const agora = this.agora();
      if (this.est.retorno && agora > this.retornoAte) {
        this.est.retorno = null;
        this.piscar = null;
        this.desenharHud();
      }
      const decimo = Math.floor(this.cronometro() * 10);
      if (decimo !== this.decimoDesenhado) this.desenharRelogio(decimo / 10);
    },

    // ------------------------------------------------------------------ desenho

    desenhoDe(chave) {
      if (!this.desenhos.has(chave)) {
        const p = pagina(chave);
        const desenhar = AFRAME.components.grimorio?.desenharTracado;
        this.desenhos.set(chave, p.pontos && desenhar ? desenhar(p.pontos, p.cor) : null);
      }
      return this.desenhos.get(chave);
    },

    moldura(ctx, w, h, destaque) {
      ctx.clearRect(0, 0, w, h);
      caixa(ctx, 8, 8, w - 16, h - 16, 32, CORES.fundo, destaque || CORES.latao, destaque ? 14 : 6);
    },

    desenharHud() {
      const {ctx, textura} = this.hud;
      const {w, h} = HUD;
      const piscando = this.piscar && this.agora() < this.piscar.ate ? this.piscar.cor : null;
      this.moldura(ctx, w, h, piscando);

      // Faixa do momento de teste.
      caixa(ctx, 36, 30, 360, 62, 18, '#7a1f1f', CORES.latao, 3);
      texto(ctx, 'MOMENTO DE TESTE', 216, 62, {tamanho: 30, peso: 'bold', alinhar: 'center', cor: '#ffe9b0'});
      texto(ctx, 'Rápido · sem errar · completo vale mais', w - 40, 62, {tamanho: 26, cor: CORES.suave, alinhar: 'right'});

      if (this.fase === 'contagem') {
        const s = this.contagem;
        const rotulo = s === null || s === undefined ? 'Prepare-se' : s > 0 ? String(s) : 'Já!';
        texto(ctx, rotulo, w / 2, 300, {tamanho: s > 0 ? 260 : 190, fonte: SERIFA, peso: 'bold', alinhar: 'center',
          cor: s > 0 ? CORES.atual : CORES.acerto});
        texto(ctx, 'O cronômetro começa no "Já!"', w / 2, 486, {tamanho: 34, alinhar: 'center', cor: CORES.suave});
        textura.needsUpdate = true;
        this.desenharRelogio(0);
        return;
      }

      const {rodada, totalRodadas, passo, passos, pedido, retorno} = this.est;
      texto(ctx, `Rodada ${rodada || 1} de ${totalRodadas || 3}`, 40, 140, {tamanho: 36, fonte: SERIFA, cor: CORES.suave});

      // Sequência da rodada: um selo por feitiço, com o atual maior.
      const n = passos.length;
      const atual = Math.max(1, passo || 1) - 1;
      const largura = 74;
      let x = w - 40 - n * largura + largura / 2;
      passos.forEach((chave, i) => {
        const p = pagina(chave);
        const feito = i < atual || this.fase === 'pausa';
        const eAtual = i === atual && this.fase !== 'pausa';
        ctx.beginPath();
        ctx.arc(x, 140, eAtual ? 30 : 22, 0, Math.PI * 2);
        ctx.fillStyle = feito ? CORES.acerto : eAtual ? p.cor : CORES.apagado;
        ctx.fill();
        if (eAtual) { ctx.lineWidth = 5; ctx.strokeStyle = '#fff6d8'; ctx.stroke(); }
        texto(ctx, feito ? '✓' : String(i + 1), x, 141, {tamanho: eAtual ? 30 : 24, peso: 'bold', alinhar: 'center',
          cor: feito || eAtual ? '#10201a' : CORES.texto});
        x += largura;
      });

      if (this.fase === 'pausa') {
        texto(ctx, rodada >= totalRodadas ? 'Última rodada concluída!' : 'Rodada concluída!', w / 2, 300,
          {tamanho: 70, fonte: SERIFA, peso: 'bold', alinhar: 'center', cor: CORES.acerto});
        texto(ctx, rodada >= totalRodadas ? 'O resultado já vai aparecer.' : 'O espantalho vai mudar de lugar.',
          w / 2, 380, {tamanho: 36, alinhar: 'center', cor: CORES.suave});
      } else if (pedido) {
        const p = pagina(pedido.chave);
        const desenho = this.desenhoDe(pedido.chave);
        caixa(ctx, 40, 186, 270, 270, 20, 'rgba(255, 255, 255, 0.06)', 'rgba(216, 178, 90, 0.5)', 2);
        if (desenho) ctx.drawImage(desenho, 50, 196, 250, 250);
        texto(ctx, 'Conjure agora', 340, 214, {tamanho: 30, cor: CORES.suave});
        const nome = pedido.nome || p.nome;
        const corpo = caber(ctx, nome, w - 380, 104, SERIFA, 'bold');
        texto(ctx, nome, 340, 300, {tamanho: corpo, fonte: SERIFA, peso: 'bold', cor: p.cor});
        const dica = pedido.chave === 'wingardium-leviosa' ? 'Levante um objeto e arremesse no espantalho.'
          : pedido.chave === 'accio' ? 'Lace o espantalho e puxe a varinha.' : 'Acerte o espantalho.';
        texto(ctx, dica, 340, 390, {tamanho: 32, cor: CORES.texto});
      }

      // Retorno da última tentativa.
      if (retorno) {
        const cor = retorno.ok ? CORES.acerto : CORES.erro;
        caixa(ctx, 36, h - 106, w - 72, 74, 18, retorno.ok ? 'rgba(95, 209, 122, 0.18)' : 'rgba(255, 90, 90, 0.18)', cor, 4);
        texto(ctx, `${retorno.ok ? '✓' : '✗'} ${retorno.texto || TEXTOS[retorno.resultado] || ''}`, w / 2, h - 68,
          {tamanho: 46, peso: 'bold', alinhar: 'center', cor});
      } else if (this.fase === 'prova') {
        texto(ctx, 'Pontos: velocidade, precisão do traço e conjuração completa', w / 2, h - 68,
          {tamanho: 26, alinhar: 'center', cor: CORES.suave});
      }
      textura.needsUpdate = true;
    },

    desenharRelogio(segundos) {
      const {ctx, textura} = this.relogio;
      const {w, h} = RELOGIO;
      this.decimoDesenhado = Math.round(segundos * 10);
      ctx.clearRect(0, 0, w, h);
      caixa(ctx, 6, 6, w - 12, h - 12, 26, CORES.fundo, CORES.latao, 5);
      texto(ctx, '⏱', 62, h / 2 + 2, {tamanho: 52, alinhar: 'center', cor: CORES.suave});
      texto(ctx, formatarCronometro(segundos), w / 2 + 40, h / 2 + 3, {tamanho: 66, fonte: '"Consolas", "Courier New", monospace',
        peso: 'bold', alinhar: 'center', cor: '#fff6d8'});
      textura.needsUpdate = true;
    },

    desenharQuadro() {
      const {ctx, textura} = this.quadro;
      const {w, h} = QUADRO;
      this.moldura(ctx, w, h);
      const concluida = this.fase === 'resultado';
      texto(ctx, concluida ? 'Prova concluída' : 'Prova de combos', w / 2, 60,
        {tamanho: 52, fonte: SERIFA, peso: 'bold', alinhar: 'center'});
      const linhas = concluida
        ? ['Veja o resultado no painel.', 'Saia da marca e volte para jogar de novo.']
        : ['Pise na marca dourada para começar.', 'Você fica parado até a prova acabar.', 'Rápido, sem errar e completo vale mais.'];
      linhas.forEach((l, i) => texto(ctx, l, w / 2, 117 + i * 34,
        {tamanho: 29, fonte: SERIFA, alinhar: 'center', cor: CORES.suave}));

      caixa(ctx, 40, 220, w - 80, 386, 20, 'rgba(255, 255, 255, 0.05)', 'rgba(216, 178, 90, 0.5)', 2);
      texto(ctx, 'Melhores', 65, 251, {tamanho: 34, fonte: SERIFA, peso: 'bold', cor: CORES.latao});
      const inicio = this.inicioPlacar;
      const fim = Math.min(inicio + LINHAS_PLACAR, this.top.length);
      if (!this.top.length) {
        texto(ctx, 'Ninguém no placar ainda. Seja o primeiro!', w / 2, 405,
          {tamanho: 30, alinhar: 'center', cor: CORES.suave});
      } else {
        const colunas = [100, 214, 465, 660, 798, 930];
        ['Pos.', 'Nome', 'Pontos', 'Tempo', 'Acertos', 'Compl.'].forEach((nome, i) => {
          texto(ctx, nome, colunas[i], 296, {tamanho: 25, cor: CORES.suave, alinhar: 'center'});
        });
        this.top.slice(inicio, fim).forEach((r, i) => {
          const posicao = inicio + i + 1;
          const y = 341 + i * 43;
          if (i % 2 === 0) caixa(ctx, 60, y - 20, w - 120, 40, 6, 'rgba(255, 255, 255, 0.055)');
          const valores = [`${posicao}º`, r.iniciais || '???', (r.pontos ?? 0).toLocaleString('pt-BR'),
            formatarCronometro(r.tempo), String(r.acertos ?? 0), String(r.completos ?? 0)];
          valores.forEach((valor, j) => texto(ctx, valor, colunas[j], y,
            {tamanho: 30, peso: 'bold', alinhar: 'center', cor: j === 2 || posicao === 1 ? CORES.atual : CORES.texto}));
        });
        texto(ctx, `${inicio + 1}–${fim} de ${this.top.length}`, w - 66, 251,
          {tamanho: 30, peso: 'bold', alinhar: 'right', cor: CORES.latao});
        if (this.top.length > LINHAS_PLACAR) {
          texto(ctx, '▲', 84, 566, {tamanho: 32, alinhar: 'center', cor: inicio > 0 ? CORES.atual : CORES.apagado});
          texto(ctx, '▼', w - 84, 566, {tamanho: 32, alinhar: 'center', cor: fim < this.top.length ? CORES.atual : CORES.apagado});
          texto(ctx, 'Olhe a placa e role com o analógico direito ↑↓', w / 2, 566,
            {tamanho: 27, cor: CORES.suave, alinhar: 'center'});
        }
      }
      textura.needsUpdate = true;
    },

    estadoVisual() {
      return {
        fase: this.fase,
        hudVisivel: this.grupoHud.visible,
        quadroVisivel: this.quadro.mesh.visible,
        contagem: this.contagem,
        rodada: this.est.rodada,
        passo: this.est.passo,
        pedido: this.est.pedido?.chave ?? null,
        retorno: this.est.retorno ? {...this.est.retorno} : null,
        cronometro: +this.cronometro().toFixed(1),
        top: this.top.length,
        inicioPlacar: this.inicioPlacar
      };
    }
  });

  Object.assign(AFRAME.components['visual-prova'], {formatarCronometro});
})();
