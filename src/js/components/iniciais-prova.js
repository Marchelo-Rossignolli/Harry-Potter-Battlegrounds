/* global AFRAME, THREE */
/**
 * Componente A-Frame: iniciais-prova (na a-scene)
 *
 * Entrada de 3 letras no estilo fliperama e exibição do top 10 do placar, ao fim da prova de combos.
 *
 * Fluxo (contrato em hpb-worktrees/sprint-05/contrato-prova.md):
 * 1. `prova-pontuacao` {pontos, tempoTotal, acertos, completos, ...}: abre a tela de iniciais, à direita
 *    da tela de resultado (placar-prova), voltada para o jogador. Só a primeira pontuação de cada prova
 *    abre a tela; as seguintes (voz tardia) só atualizam os pontos mostrados.
 * 2. O jogador escolhe letra a letra (A–Z) e confirma: emite `placar-iniciais` {iniciais} e mostra
 *    "Salvando…". "Pular" emite `placar-iniciais-cancelado` {} e fecha.
 * 3. `placar-salvo` {registro, posicao, top, lista, origem}: mostra a posição do jogador e o placar, com a linha
 *    dele em destaque e a origem do placar (global ou neste aparelho).
 *    `placar-erro` {mensagem}: avisa que o placar global falhou e que o registro ficou neste aparelho.
 * `prova-iniciada`, `prova-cancelada`, `prova-jogar-de-novo` e `placar-fechado` fecham a tela.
 *
 * Controles:
 * - VR: raio de qualquer controle + gatilho nas setas ▲▼ de cada letra e nos botões; analógico
 *   ▲▼ troca a letra, ◀▶ troca a posição; A/X avança (na última letra, confirma); B/Y volta.
 * - Computador: digitar as letras, setas, Backspace, Enter confirma, Esc pula; clique nas setas e botões.
 * - Top: a lista (até 200 registros, lida de `HPBPlacar.top`) rola dentro da moldura, em linhas
 *   inteiras, com a faixa mostrada ("12–22 de 200") e uma barra com setas. VR: analógico ▲▼ (segurado,
 *   acelera), gatilho nas setas e no trilho; A/X ou o botão "Ir para Nº" centraliza a linha do jogador.
 *   Computador: roda do mouse, setas, PageUp/PageDown, Home/End e M (minha posição). Se o jogador está
 *   além da lista carregada, uma linha fixa no fim mostra a posição real dele.
 * Enquanto a tela está aberta, as teclas que ela usa não chegam aos outros componentes (andar, atalhos).
 * As últimas iniciais usadas ficam em `localStorage['hpb.iniciais']` e voltam como sugestão.
 *
 * API: `abrir(pontuacao)`, `fechar()`, `estadoIniciais()` → {fase, iniciais, cursor, visivel, posicao}.
 */
(() => {
  const CHAVE = 'hpb.iniciais';
  const LETRAS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const TEX = {w: 1024, h: 900};
  const LARGURA = 0.78;
  const DISTANCIA_VR = 1.3;
  const DISTANCIA_MESA = 0.8;
  const LARGURA_RESULTADO = 0.9;  // m, largura da tela de resultado (placar-prova), no centro
  const VAO = 0.06;               // m entre as duas telas
  const ESCALA_MESA = 0.62;       // no computador as telas ficam mais perto
  const SERIFA = 'Georgia, "Times New Roman", serif';
  const SANS = '"Segoe UI", Arial, sans-serif';
  const MONO = '"Consolas", "Courier New", monospace';
  const CORES = {
    moldura: '#1a302f', latao: '#c99e52', fundo: '#efe2c2', borda: '#9b7a4a', cartao: '#e6d5ae',
    texto: '#2b1d10', suave: '#6b5434', acento: '#1e5643', realce: '#f6d98a', erro: '#9b2323'
  };
  const SLOT = {y: 330, w: 190, h: 230, gap: 46};
  // Lista do placar com rolagem: área recortada dentro da moldura, em linhas inteiras.
  const LISTA = {x0: 64, x1: 930, y0: 272, y1: 712, linha: 40};
  const BARRA = {x: 946, w: 26, seta: 40};
  const MAX_LISTA = 200;
  const slotX = i => TEX.w / 2 - (3 * SLOT.w + 2 * SLOT.gap) / 2 + i * (SLOT.w + SLOT.gap);

  function regioesLetras() {
    const r = [];
    for (let i = 0; i < 3; i++) {
      const x = slotX(i);
      r.push({id: `cima-${i}`, x, y: SLOT.y - 96, w: SLOT.w, h: 80});
      r.push({id: `slot-${i}`, x, y: SLOT.y, w: SLOT.w, h: SLOT.h});
      r.push({id: `baixo-${i}`, x, y: SLOT.y + SLOT.h + 16, w: SLOT.w, h: 80});
    }
    r.push({id: 'confirmar', rotulo: 'Confirmar', x: 200, y: 760, w: 380, h: 100, principal: true});
    r.push({id: 'pular', rotulo: 'Pular', x: 620, y: 760, w: 220, h: 100});
    return r;
  }
  const REGIOES = {
    letras: regioesLetras(),
    top: [],
    salvando: [],
    fechada: []
  };

  function isPhysicalController(input) {
    return (input.handedness === 'left' || input.handedness === 'right') &&
      input.targetRayMode === 'tracked-pointer' && input.gamepad && !input.hand;
  }

  const numero = n => Math.round(Number(n) || 0).toLocaleString('pt-BR');
  const segundos = s => `${(Number(s) || 0).toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2})} s`;

  AFRAME.registerComponent('iniciais-prova', {
    init() {
      this.fase = 'fechada';
      this.abertaNaProva = false;
      this.letras = this.sugestao();
      this.cursor = 0;
      this.pontuacao = null;
      this.resultado = null;
      this.lista = [];
      this.rolagem = 0;
      this.aviso = '';
      this.hover = null;
      this.painel = null;
      this.mesh = null;
      this.textura = null;
      this.raycaster = new THREE.Raycaster();
      this.tmp = {origem: new THREE.Vector3(), direcao: new THREE.Vector3(), cabeca: new THREE.Vector3(),
        quat: new THREE.Quaternion()};
      this.gatilhos = {left: false, right: false};
      this.botoes = {left: [], right: []};
      this.eixo = {left: {x: 0, y: 0, ate: 0}, right: {x: 0, y: 0, ate: 0}};

      this.handlers = {
        'prova-pontuacao': e => this.aoPontuar(e.detail || {}),
        'placar-salvo': e => this.aoSalvo(e.detail || {}),
        'placar-erro': e => this.aoErro(e.detail || {}),
        'prova-iniciada': () => { this.abertaNaProva = false; this.fechar(); },
        'prova-cancelada': () => { this.abertaNaProva = false; this.fechar(); },
        'prova-jogar-de-novo': () => { this.abertaNaProva = false; this.fechar(); },
        'placar-fechado': () => this.fechar()
      };
      this.onMouseDown = ev => { if (ev.button === 0) this.mouse = {x: ev.clientX, y: ev.clientY}; };
      this.onMouseUp = ev => {
        const inicio = this.mouse;
        this.mouse = null;
        if (ev.button !== 0 || !inicio || !this.visivel()) return;
        if (Math.hypot(ev.clientX - inicio.x, ev.clientY - inicio.y) > 6) return;
        const hit = this.intersecaoMouse(ev);
        if (hit) this.clicarUv(hit.uv);
      };
      this.onTecla = ev => this.tecla(ev);
      // Roda do mouse sobre a tela do top: três linhas por passo.
      this.onRoda = ev => {
        if (!this.visivel() || this.fase !== 'top' || !this.intersecaoMouse(ev)) return;
        ev.preventDefault();
        this.rolar(Math.sign(ev.deltaY) * 3);
      };
    },

    play() {
      for (const [nome, fn] of Object.entries(this.handlers)) this.el.addEventListener(nome, fn);
      const ligar = () => {
        this.el.canvas.addEventListener('mousedown', this.onMouseDown);
        this.el.canvas.addEventListener('mouseup', this.onMouseUp);
        this.el.canvas.addEventListener('wheel', this.onRoda, {passive: false});
      };
      if (this.el.canvas) ligar();
      else this.el.addEventListener('render-target-loaded', ligar, {once: true});
      // Captura na janela: a tela de letras recebe as teclas antes de andar e dos atalhos.
      window.addEventListener('keydown', this.onTecla, true);
    },

    pause() {
      for (const [nome, fn] of Object.entries(this.handlers)) this.el.removeEventListener(nome, fn);
      this.el.canvas?.removeEventListener('mousedown', this.onMouseDown);
      this.el.canvas?.removeEventListener('mouseup', this.onMouseUp);
      this.el.canvas?.removeEventListener('wheel', this.onRoda);
      window.removeEventListener('keydown', this.onTecla, true);
    },

    remove() {
      if (!this.painel) return;
      this.painel.removeFromParent();
      this.mesh.geometry.dispose();
      this.mesh.material.dispose();
      this.textura.dispose();
      this.painel = null;
    },

    // ------------------------------------------------------------------ estado

    sugestao() {
      let salva = '';
      try { salva = localStorage.getItem(CHAVE) || ''; } catch (e) { /* sem armazenamento */ }
      return /^[A-Z]{3}$/.test(salva) ? salva.split('') : ['A', 'A', 'A'];
    },

    visivel() { return Boolean(this.painel?.visible); },

    aoPontuar(p) {
      if (this.fase === 'fechada') {
        if (!this.abertaNaProva) this.abrir(p);
      } else {
        this.pontuacao = p;
        this.desenhar();
      }
    },

    abrir(pontuacao) {
      this.criarPainel();
      this.abertaNaProva = true;
      this.pontuacao = pontuacao || {};
      this.resultado = null;
      this.aviso = '';
      this.letras = this.sugestao();
      this.cursor = 0;
      this.fase = 'letras';
      this.posicionar();
      this.desenhar();
      this.painel.visible = true;
    },

    fechar() {
      this.fase = 'fechada';
      if (this.painel) this.painel.visible = false;
      this.hover = null;
    },

    trocarLetra(i, passo) {
      const atual = LETRAS.indexOf(this.letras[i]);
      this.letras[i] = LETRAS[(atual + passo + LETRAS.length) % LETRAS.length];
      this.cursor = i;
      this.desenhar();
    },

    moverCursor(passo) {
      this.cursor = Math.max(0, Math.min(2, this.cursor + passo));
      this.desenhar();
    },

    avancar() {
      if (this.cursor < 2) this.moverCursor(1);
      else this.confirmar();
    },

    confirmar() {
      if (this.fase !== 'letras') return;
      const iniciais = this.letras.join('');
      try { localStorage.setItem(CHAVE, iniciais); } catch (e) { /* sem armazenamento */ }
      this.fase = 'salvando';
      this.desenhar();
      this.el.emit('placar-iniciais', {iniciais}, false);
    },

    pular() {
      if (this.fase !== 'letras') return;
      this.fechar();
      this.el.emit('placar-iniciais-cancelado', {}, false);
    },

    aoSalvo(d) {
      if (this.fase === 'fechada') return;
      this.resultado = d;
      this.lista = (Array.isArray(d.lista) ? d.lista : Array.isArray(d.top) ? d.top : []).slice(0, MAX_LISTA);
      this.rolagem = 0;
      this.fase = 'top';
      this.desenhar();
      this.carregarLista();
    },

    // O `placar-salvo` já traz `lista` (até MAX_LISTA, da mesma origem da posição). Só sem ela a tela
    // busca a lista, na mesma origem do registro, para o destaque cair na linha certa.
    async carregarLista() {
      const resultado = this.resultado;
      if (Array.isArray(resultado?.lista)) return;
      let lista = null;
      try { lista = await window.HPBPlacar?.top?.(MAX_LISTA, resultado?.origem === 'remoto'); } catch (e) { /* fica o top 10 */ }
      if (this.resultado !== resultado || this.fase !== 'top' || !Array.isArray(lista)) return;
      if (lista.length <= this.lista.length) return;
      this.lista = lista.slice(0, MAX_LISTA);
      this.desenhar();
    },

    // ------------------------------------------------------------------ rolagem

    // Linhas visíveis; com o jogador fora da lista carregada, duas linhas dão lugar à linha fixa dele.
    geometriaLista() {
      const pos = this.resultado?.posicao;
      const fixa = Boolean(pos && pos > this.lista.length && this.resultado?.registro);
      const visiveis = Math.floor((LISTA.y1 - LISTA.y0) / LISTA.linha) - (fixa ? 2 : 0);
      const max = Math.max(0, this.lista.length - visiveis);
      return {pos, fixa, visiveis, max};
    },

    rolar(passo) {
      const {max} = this.geometriaLista();
      const nova = Math.max(0, Math.min(max, (this.rolagem || 0) + passo));
      if (nova === this.rolagem) return false;
      this.rolagem = nova;
      this.desenhar();
      return true;
    },

    // Centraliza a linha do jogador (ou vai ao fim, se ele está na linha fixa abaixo da lista).
    irParaMinha() {
      const {pos, fixa, visiveis, max} = this.geometriaLista();
      if (!pos) return;
      this.rolagem = fixa ? max : Math.max(0, Math.min(max, pos - 1 - Math.floor(visiveis / 2)));
      this.desenhar();
    },

    aoErro({mensagem}) {
      if (this.fase === 'fechada') return;
      this.aviso = this.fase === 'top' ? 'Placar global indisponível: o resultado ficou salvo neste aparelho.'
        : 'Não foi possível salvar o resultado agora.';
      this.erro = mensagem || '';
      this.desenhar();
      // Sem `placar-salvo` (o registro não foi salvo nem neste aparelho), mostra o top atual sem
      // destacar linha. Quando só o remoto falha, o `placar-salvo` local chega antes e fica valendo.
      setTimeout(async () => {
        if (this.fase !== 'salvando') return;
        let top = [];
        try { top = (await window.HPBPlacar?.top?.(10)) || []; } catch (e) { /* segue sem top */ }
        if (this.fase !== 'salvando') return;
        this.aoSalvo({top, posicao: null, origem: 'local', registro: {iniciais: this.letras.join('')}});
      }, 1500);
    },

    acionar(id) {
      if (!this.visivel()) return;
      const [tipo, n] = id.split('-');
      if (this.fase === 'letras') {
        if (tipo === 'cima') this.trocarLetra(+n, -1);
        else if (tipo === 'baixo') this.trocarLetra(+n, 1);
        else if (tipo === 'slot') this.moverCursor(+n - this.cursor);
        else if (id === 'confirmar') this.confirmar();
        else if (id === 'pular') this.pular();
      } else if (this.fase === 'top') {
        const {visiveis} = this.geometriaLista();
        if (id === 'fechar') this.fechar();
        else if (id === 'minha') this.irParaMinha();
        else if (id === 'rolar-cima') this.rolar(-1);
        else if (id === 'rolar-baixo') this.rolar(1);
        else if (id === 'pagina-cima') this.rolar(-visiveis);
        else if (id === 'pagina-baixo') this.rolar(visiveis);
      }
    },

    tecla(ev) {
      if (!this.visivel()) return;
      if (this.fase === 'salvando') {
        if (ev.code === 'Enter' || ev.code === 'NumpadEnter') {
          ev.preventDefault();
          ev.stopImmediatePropagation();
        }
        return;
      }
      if (this.fase === 'top') {
        const {visiveis, max} = this.geometriaLista();
        const acoes = {
          Escape: () => this.fechar(),
          ArrowUp: () => this.rolar(-1),
          ArrowDown: () => this.rolar(1),
          PageUp: () => this.rolar(-visiveis),
          PageDown: () => this.rolar(visiveis),
          Home: () => this.rolar(-max),
          End: () => this.rolar(max),
          KeyM: () => this.irParaMinha()
        };
        const acao = acoes[ev.code];
        if (acao) {
          acao();
          ev.preventDefault();
          ev.stopImmediatePropagation();
        }
        return;
      }
      const letra = ev.key?.length === 1 ? ev.key.toUpperCase() : '';
      let usou = true;
      if (letra && LETRAS.includes(letra) && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
        this.letras[this.cursor] = letra;
        if (this.cursor < 2) this.cursor++;
        this.desenhar();
      } else if (ev.code === 'ArrowUp') this.trocarLetra(this.cursor, -1);
      else if (ev.code === 'ArrowDown') this.trocarLetra(this.cursor, 1);
      else if (ev.code === 'ArrowLeft' || ev.code === 'Backspace') this.moverCursor(-1);
      else if (ev.code === 'ArrowRight') this.moverCursor(1);
      else if (ev.code === 'Enter' || ev.code === 'NumpadEnter') { if (!ev.repeat) this.confirmar(); }
      else if (ev.code === 'Escape') this.pular();
      else usou = false;
      if (usou) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
      }
    },

    // ------------------------------------------------------------------ tela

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
      this.textura.anisotropy = 4;
      this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(LARGURA, LARGURA * TEX.h / TEX.w),
        new THREE.MeshBasicMaterial({map: this.textura, transparent: true, toneMapped: false, fog: false, depthTest: false}));
      this.mesh.renderOrder = 21;
      this.mesh.name = 'spell-ignore-raycast';
      this.painel = new THREE.Group();
      this.painel.name = 'iniciais-prova';
      this.painel.visible = false;
      this.painel.add(this.mesh);
      this.el.object3D.add(this.painel);
    },

    // À direita da tela de resultado (0,9 m de largura, no centro), na mesma distância, voltada
    // para o jogador e sem sobrepor a tela de resultado.
    posicionar() {
      const {cabeca, direcao} = this.tmp;
      const camera = this.el.camera;
      if (camera) {
        camera.getWorldPosition(cabeca);
        camera.getWorldDirection(direcao);
      } else {
        cabeca.set(0, 1.6, 0);
        direcao.set(0, 0, -1);
      }
      direcao.y = 0;
      if (direcao.lengthSq() < 1e-6) direcao.set(0, 0, -1);
      direcao.normalize();
      const imersivo = this.el.renderer?.xr?.isPresenting;
      const escala = imersivo ? 1 : ESCALA_MESA;
      const d = imersivo ? DISTANCIA_VR : DISTANCIA_MESA;
      const lateral = LARGURA_RESULTADO / 2 + VAO + (LARGURA * escala) / 2;
      const y = cabeca.y - (imersivo ? 0.1 : 0.02);
      // Direita no plano horizontal: frente × cima.
      this.painel.position.set(cabeca.x + direcao.x * d - direcao.z * lateral, y,
        cabeca.z + direcao.z * d + direcao.x * lateral);
      this.painel.lookAt(cabeca.x, y, cabeca.z);
      this.painel.scale.setScalar(escala);
      this.painel.updateMatrixWorld(true);
    },

    desenhar() {
      const ctx = this.ctx;
      const {w, h} = TEX;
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
      ctx.clearRect(0, 0, w, h);
      caixa(8, 8, w - 16, h - 16, 36, CORES.moldura, CORES.latao, 8);
      caixa(36, 36, w - 72, h - 72, 24, CORES.fundo, CORES.borda, 4);
      const p = this.pontuacao || {};
      const pontos = `${numero(p.pontos)} pontos`;

      if (this.fase === 'letras' || this.fase === 'salvando') {
        texto('Grave suas iniciais', w / 2, 100, {tamanho: 56, fonte: SERIFA, peso: 'bold', alinhar: 'center'});
        texto(pontos, w / 2, 172, {tamanho: 44, fonte: SERIFA, peso: 'bold', alinhar: 'center', cor: CORES.acento});
        for (let i = 0; i < 3; i++) {
          const x = slotX(i);
          const ativo = i === this.cursor && this.fase === 'letras';
          for (const [id, seta, y] of [[`cima-${i}`, '▲', SLOT.y - 56], [`baixo-${i}`, '▼', SLOT.y + SLOT.h + 56]]) {
            const sobre = this.hover === id;
            caixa(x + 30, y - 36, SLOT.w - 60, 72, 16, sobre ? CORES.realce : CORES.cartao, sobre ? CORES.latao : CORES.borda, sobre ? 5 : 2);
            texto(seta, x + SLOT.w / 2, y + 2, {tamanho: 40, alinhar: 'center', cor: ativo ? CORES.acento : CORES.suave});
          }
          caixa(x, SLOT.y, SLOT.w, SLOT.h, 22, ativo ? '#20302d' : '#2f3c38', ativo ? CORES.realce : CORES.borda, ativo ? 9 : 3);
          texto(this.letras[i], x + SLOT.w / 2, SLOT.y + SLOT.h / 2 + 8, {tamanho: 170, fonte: MONO, peso: 'bold',
            alinhar: 'center', cor: ativo ? CORES.realce : '#efe2c2'});
          if (ativo) caixa(x + 40, SLOT.y + SLOT.h - 26, SLOT.w - 80, 8, 4, CORES.realce);
        }
        if (this.fase === 'salvando') {
          texto(this.aviso || 'Salvando no placar…', w / 2, 790, {tamanho: this.aviso ? 28 : 40, peso: 'bold',
            alinhar: 'center', cor: this.aviso ? CORES.erro : CORES.acento});
          this.regioes = REGIOES.salvando;
        } else {
          texto('Analógico ▲▼ letra · ◀▶ posição · A confirma · B volta', w / 2, 712, {tamanho: 24, alinhar: 'center', cor: CORES.suave});
          this.regioes = REGIOES.letras;
          for (const b of this.regioes.filter(r => r.rotulo)) this.botao(caixa, texto, b);
        }
      } else if (this.fase === 'top') {
        const d = this.resultado || {};
        const pos = d.posicao;
        texto(pos ? `Você ficou em ${pos}º lugar!` : 'Resultado salvo', w / 2, 96, {tamanho: 52, fonte: SERIFA, peso: 'bold', alinhar: 'center'});
        texto(`${d.registro?.iniciais ?? this.letras.join('')} · ${pontos}`, w / 2, 160, {tamanho: 34, alinhar: 'center', cor: CORES.acento, peso: 'bold'});
        texto(d.origem === 'remoto' ? 'Placar global' : 'Placar neste aparelho', w / 2, 206, {tamanho: 26, alinhar: 'center', cor: CORES.suave});
        // Tabela de largura fixa: cada coluna tem limite e o texto encolhe até caber.
        const cols = [
          {t: '#', x: 136, a: 'right', larg: 80},
          {t: 'Iniciais', x: 164, a: 'left', larg: 120, mono: true},
          {t: 'Pontos', x: 440, a: 'right', larg: 150},
          {t: 'Tempo', x: 648, a: 'right', larg: 190},
          {t: 'Acertos', x: 786, a: 'right', larg: 110},
          {t: 'Compl.', x: 916, a: 'right', larg: 110}
        ];
        const celula = (t, c, y, {tamanho = 28, peso = '', cor = CORES.texto} = {}) => {
          const fonte = c.mono ? MONO : SANS;
          let corpo = tamanho;
          ctx.font = `${peso} ${corpo}px ${fonte}`.trim();
          while (corpo > 16 && ctx.measureText(t).width > c.larg) {
            corpo -= 2;
            ctx.font = `${peso} ${corpo}px ${fonte}`.trim();
          }
          texto(t, c.x, y, {tamanho: corpo, fonte, peso, alinhar: c.a, cor});
        };
        const valores = (r, posicao) => [`${posicao}º`, String(r.iniciais ?? '???'), numero(r.pontos), segundos(r.tempo),
          numero(r.acertos), numero(r.completos)];
        const linha = (r, posicao, y, meu, par) => {
          if (meu) caixa(LISTA.x0 + 2, y - 18, LISTA.x1 - LISTA.x0 - 4, 36, 10, CORES.realce, CORES.latao, 2);
          else if (par) caixa(LISTA.x0 + 2, y - 18, LISTA.x1 - LISTA.x0 - 4, 36, 8, 'rgba(155, 122, 74, 0.12)');
          valores(r, posicao).forEach((v, k) => celula(v, cols[k], y, {tamanho: k === 1 ? 30 : 28,
            peso: meu || k <= 1 ? 'bold' : ''}));
        };
        cols.forEach(c => celula(c.t, c, 252, {tamanho: 24, peso: 'bold', cor: CORES.suave}));
        const {fixa, visiveis, max} = this.geometriaLista();
        this.rolagem = Math.max(0, Math.min(max, this.rolagem || 0));
        const total = this.lista.length;
        if (!total) texto('Nenhum registro no placar ainda.', w / 2, 380, {tamanho: 30, alinhar: 'center', cor: CORES.suave});
        // Só linhas inteiras, e o recorte garante que nada passe da área da lista.
        ctx.save();
        ctx.beginPath();
        ctx.rect(LISTA.x0, LISTA.y0, LISTA.x1 - LISTA.x0, LISTA.y1 - LISTA.y0);
        ctx.clip();
        const ultima = Math.min(total, this.rolagem + visiveis);
        for (let i = this.rolagem; i < ultima; i++) {
          linha(this.lista[i], i + 1, LISTA.y0 + LISTA.linha / 2 + (i - this.rolagem) * LISTA.linha, pos === i + 1, i % 2 === 1);
        }
        // Jogador fora da lista carregada: separador e linha fixa com a posição real.
        if (fixa) {
          const y = LISTA.y1 - LISTA.linha / 2;
          texto('· · ·', (LISTA.x0 + LISTA.x1) / 2, y - LISTA.linha, {tamanho: 26, alinhar: 'center', cor: CORES.suave});
          linha(d.registro, pos, y, true, false);
        }
        ctx.restore();

        // Indicador: faixa mostrada e barra de rolagem com setas, dentro da moldura.
        const regioes = [];
        if (total) {
          texto(`${this.rolagem + 1}–${ultima} de ${total}`, LISTA.x1, 206, {tamanho: 24, alinhar: 'right', cor: CORES.suave});
        }
        if (max > 0) {
          const bx = BARRA.x;
          const trilho = {y: LISTA.y0 + BARRA.seta + 4, h: LISTA.y1 - LISTA.y0 - 2 * (BARRA.seta + 4)};
          const alt = Math.max(36, trilho.h * visiveis / total);
          const yPol = trilho.y + (trilho.h - alt) * (this.rolagem / max);
          for (const [id, rot, y, ativa] of [['rolar-cima', '▲', LISTA.y0, this.rolagem > 0],
            ['rolar-baixo', '▼', LISTA.y1 - BARRA.seta, this.rolagem < max]]) {
            const sobre = this.hover === id;
            caixa(bx, y, BARRA.w, BARRA.seta, 8, sobre ? CORES.realce : CORES.cartao, sobre ? CORES.latao : CORES.borda, 2);
            texto(rot, bx + BARRA.w / 2, y + BARRA.seta / 2 + 1, {tamanho: 20, alinhar: 'center', cor: ativa ? CORES.acento : CORES.borda});
            regioes.push({id, x: bx - 8, y, w: BARRA.w + 14, h: BARRA.seta});
          }
          caixa(bx, trilho.y, BARRA.w, trilho.h, 10, 'rgba(155, 122, 74, 0.18)');
          caixa(bx + 3, yPol, BARRA.w - 6, alt, 8, CORES.acento);
          regioes.push({id: 'pagina-cima', x: bx - 8, y: trilho.y, w: BARRA.w + 14, h: yPol - trilho.y});
          regioes.push({id: 'pagina-baixo', x: bx - 8, y: yPol + alt, w: BARRA.w + 14, h: trilho.y + trilho.h - yPol - alt});
        }
        const temMinha = Boolean(pos) && (fixa || max > 0);
        const botoes = temMinha
          ? [{id: 'fechar', rotulo: 'Fechar', x: 192, y: 790, w: 300, h: 86, principal: true},
            {id: 'minha', rotulo: `Ir para ${pos}º`, x: 532, y: 790, w: 300, h: 86}]
          : [{id: 'fechar', rotulo: 'Fechar', x: 352, y: 790, w: 320, h: 86, principal: true}];
        if (this.aviso) texto(this.aviso, w / 2, 748, {tamanho: 22, alinhar: 'center', cor: CORES.erro});
        for (const b of botoes) this.botao(caixa, texto, b);
        this.regioes = [...botoes, ...regioes];
      }
      this.textura.needsUpdate = true;
    },

    botao(caixa, texto, b) {
      const ativo = this.hover === b.id;
      caixa(b.x, b.y, b.w, b.h, 22, b.principal ? CORES.acento : CORES.cartao, ativo ? CORES.latao : CORES.borda, ativo ? 7 : 3);
      texto(b.rotulo, b.x + b.w / 2, b.y + b.h / 2 + 2, {tamanho: 38, peso: 'bold',
        cor: b.principal ? '#f6edd7' : CORES.texto, alinhar: 'center'});
    },

    regiaoEmUv(uv) {
      const x = uv.x * TEX.w;
      const y = (1 - uv.y) * TEX.h;
      return (this.regioes || []).find(b => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) || null;
    },

    clicarUv(uv) {
      const b = this.regiaoEmUv(uv);
      if (b) this.acionar(b.id);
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

    // ------------------------------------------------------------------ controles no VR

    // Analógico com repetição: ao segurar, a letra continua mudando a cada 0,22 s.
    analogico(lado, gp, agora) {
      const ax = gp.axes[2] ?? gp.axes[0] ?? 0;
      const ay = gp.axes[3] ?? gp.axes[1] ?? 0;
      const e = this.eixo[lado];
      const dirY = Math.abs(ay) > 0.6 ? Math.sign(ay) : 0;
      const dirX = Math.abs(ax) > 0.6 && !dirY ? Math.sign(ax) : 0;
      if ((dirY && (dirY !== e.y || agora > e.ate)) || (dirX && dirX !== e.x)) {
        if (dirY) this.trocarLetra(this.cursor, dirY);
        else this.moverCursor(dirX);
        e.ate = agora + (dirY === e.y ? 0.22 : 0.45);
      }
      e.x = dirX;
      e.y = dirY;
    },

    // No top, o analógico rola a lista: um toque, uma linha; segurado, repete e acelera.
    rolagemAnalogico(lado, gp, agora) {
      const ay = gp.axes[3] ?? gp.axes[1] ?? 0;
      const e = this.eixo[lado];
      const dir = Math.abs(ay) > 0.5 ? Math.sign(ay) : 0;
      if (dir && (dir !== e.y || agora > e.ate)) {
        const segurando = dir === e.y;
        this.rolar(dir * (segurando && Math.abs(ay) > 0.9 ? 3 : 1));
        e.ate = agora + (segurando ? 0.12 : 0.35);
      }
      e.y = dir;
      e.x = 0;
    },

    tick() {
      if (!this.visivel()) return;
      const xr = this.el.renderer?.xr;
      if (!xr?.isPresenting) return;
      const space = xr.getReferenceSpace();
      const rig = this.el.querySelector('#player-rig')?.object3D;
      const frame = this.el.frame;
      if (!space || !rig || !frame) return;
      rig.updateMatrixWorld();
      const agora = performance.now() / 1000;
      const {origem, direcao, quat} = this.tmp;
      let hover = null;
      let mirando = false;
      for (const fonte of Array.from(xr.getSession()?.inputSources ?? []).filter(isPhysicalController)) {
        const lado = fonte.handedness;
        const gp = fonte.gamepad;
        const antes = this.botoes[lado];
        const agoraB = gp.buttons.map(b => Boolean(b?.pressed));
        this.botoes[lado] = agoraB;
        if (this.fase === 'top') {
          this.rolagemAnalogico(lado, gp, agora);
          if (agoraB[4] && !antes[4]) this.irParaMinha();
        }
        if (this.fase === 'letras') {
          this.analogico(lado, gp, agora);
          if (agoraB[4] && !antes[4]) this.avancar();
          if (agoraB[5] && !antes[5]) this.moverCursor(-1);
        }
        const pose = frame.getPose(fonte.targetRaySpace, space);
        if (!pose) continue;
        const {position: p, orientation: o} = pose.transform;
        origem.set(p.x, p.y, p.z).applyMatrix4(rig.matrixWorld);
        quat.set(o.x, o.y, o.z, o.w);
        direcao.set(0, 0, -1).applyQuaternion(quat).transformDirection(rig.matrixWorld);
        this.raycaster.set(origem, direcao);
        this.raycaster.far = 6;
        const hit = this.raycaster.intersectObject(this.mesh, false)[0];
        const gatilho = agoraB[0];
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
      // Com a tela aberta, o gatilho não começa um traçado.
      if (mirando || this.fase === 'letras') this.el.components['tracado-varinha']?.suspender();
      if (hover !== this.hover) {
        this.hover = hover;
        this.desenhar();
      }
    },

    estadoIniciais() {
      return {
        fase: this.fase,
        iniciais: this.letras.join(''),
        cursor: this.cursor,
        visivel: this.visivel(),
        posicao: this.resultado?.posicao ?? null,
        total: this.lista?.length ?? 0,
        rolagem: this.rolagem ?? 0,
        visiveis: this.fase === 'top' ? this.geometriaLista().visiveis : 0,
        aviso: this.aviso
      };
    }
  });
})();
