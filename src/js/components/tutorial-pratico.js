/* global AFRAME, THREE */
// Tutorial prático ao vivo: ensina os controles uma etapa por vez, avançando só quando a ação
// real acontece (pelos eventos que os outros componentes já emitem), com confirmação a cada acerto.
//
// Etapas: andar, girar, correr, Aparato, painel, grimório, feitiço no boneco, conjuração completa
// (com saída pelo gesto quando a voz falha), Protego e Accio/Wingardium num objeto. Ao final,
// o jogador fica em treino livre, sem ser levado a lugar nenhum.
//
// A faixa de instrução fica presa à cabeça, acima do corredor de mira: centro a +16° do eixo do
// olhar e borda inferior a +13°, fora do cone central de ±12°. A aba "Tutorial" do painel
// permite pular e refazer.
//
// Eventos emitidos na cena (sem sons próprios; servem de gancho):
//   tutorial-inicio {}, tutorial-etapa {indice, total, id, concluida}, tutorial-fim {pulado}.
// API: iniciar(), pular(), refazer(); `ativo`, `indice`, `etapaAtual()`.
(() => {
  const TEX = {w: 1024, h: 288};
  const LARGURA = 0.56;
  const ALTURA = LARGURA * TEX.h / TEX.w;
  const POSICAO = {y: 0.36, z: -1.15};   // em relação à cabeça
  const PULSO_VERDE = 0.6;   // s de destaque verde ao concluir
  const ESPERA_AVANCO = 1.2; // s até a próxima etapa
  const TEMPO_FIM = 5;       // s com a mensagem final antes de sumir
  const TEMPO_SEM_VOZ = 20;  // s na etapa de voz antes de aceitar o gesto
  const CORES = {
    fundo: 'rgba(26, 48, 47, 0.9)', latao: '#c99e52', latao_claro: '#efbf71',
    texto: '#f8f4e6', suave: '#d9c59b', verde: '#34c97b', vermelho: '#e63946'
  };
  const SANS = '"Segoe UI", Arial, sans-serif';

  const NOMES = {
    levioso: 'Levioso', bombarda: 'Bombarda', crucio: 'Crucio', expelliarmus: 'Expelliarmus',
    'wingardium-leviosa': 'Wingardium Leviosa', accio: 'Accio', confringo: 'Confringo',
    diffindo: 'Diffindo', glacius: 'Glacius', depulso: 'Depulso'
  };
  const nome = feitico => AFRAME.components.grimorio?.PAGINAS?.find(p => p.feitico === feitico)?.nome ??
    NOMES[feitico] ?? feitico;

  // `vr` e `pc` são as dicas de cada plataforma; `ok` é a confirmação curta.
  const ETAPAS = [
    {id: 'andar', texto: 'Ande um pouco pelo pátio',
      vr: 'Analógico esquerdo: anda na direção do olhar', pc: 'W A S D andam',
      ok: 'Você andou!'},
    {id: 'girar', texto: 'Gire para olhar em volta',
      vr: 'Analógico direito para o lado: gira 30°', pc: 'Arraste o mouse para olhar em volta',
      ok: 'Giro feito!'},
    {id: 'correr', texto: 'Corra alguns passos',
      vr: 'Clique o analógico esquerdo enquanto anda', pc: 'Segure Shift enquanto anda',
      ok: 'Correndo a 1,5 m/s!'},
    {id: 'aparato', texto: 'Aparato: dê um impulso rápido',
      vr: 'Aperte Y; o analógico esquerdo escolhe a direção', pc: 'Tecla R; W A S D escolhem a direção',
      ok: 'Aparato!'},
    {id: 'menu', texto: 'Abra o painel e feche de novo',
      vr: 'Botão ☰ do controle esquerdo (ou clique no analógico direito)', pc: 'Tecla M abre e fecha',
      ok: 'Painel aberto e fechado!'},
    {id: 'grimorio', texto: 'Vire uma página do grimório',
      vr: 'Na mão do livro: gatilho avança, Grip volta', pc: 'E avança, Q volta',
      ok: 'Página virada!'},
    {id: 'feitico', texto: 'Desenhe um feitiço e acerte o boneco',
      vr: 'Segure o gatilho, desenhe o símbolo, solte, mire e aperte o Grip',
      pc: 'Segure o botão direito e desenhe; Espaço lança',
      ok: 'Acertou o boneco!'},
    {id: 'voz', texto: 'Lance de novo dizendo o nome do feitiço',
      vr: 'Fale o nome ao desenhar ou logo após lançar (ex.: "Bombarda")',
      pc: 'Fale o nome ao desenhar ou logo após lançar (ex.: "Bombarda")',
      ok: 'Conjuração completa!'},
    {id: 'protego', texto: 'Protego: levante o escudo',
      vr: 'Segure X', pc: 'Segure F',
      ok: 'Escudo erguido!'},
    {id: 'laco', texto: 'Use Accio ou Wingardium Leviosa num objeto',
      vr: 'Accio (pág. 6) puxa; Wingardium Leviosa (pág. 5) ergue e arremessa',
      pc: 'Accio (pág. 6) puxa; Wingardium Leviosa (pág. 5) ergue e arremessa',
      ok: 'Objeto dominado!'}
  ];

  const angulo = a => Math.atan2(Math.sin(a), Math.cos(a));

  AFRAME.registerComponent('tutorial-pratico', {
    schema: {
      autoIniciar: {default: true},
      distanciaAndar: {default: 1.5},   // m
      distanciaCorrida: {default: 1.0}, // m percorridos correndo
      giro: {default: 25},              // graus acumulados
      dashMinimo: {default: 1.2}        // m
    },

    init() {
      this.canvas = document.createElement('canvas');
      this.canvas.width = TEX.w;
      this.canvas.height = TEX.h;
      this.ctx = this.canvas.getContext('2d');
      this.textura = new THREE.CanvasTexture(this.canvas);
      this.textura.colorSpace = THREE.SRGBColorSpace;
      this.mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(LARGURA, ALTURA),
        new THREE.MeshBasicMaterial({map: this.textura, transparent: true, depthTest: false, depthWrite: false,
          fog: false, toneMapped: false})
      );
      // Inclinada para a face ficar voltada ao olho.
      this.mesh.name = 'spell-ignore-raycast';
      this.mesh.position.set(0, POSICAO.y, POSICAO.z);
      this.mesh.rotation.x = Math.atan2(POSICAO.y, -POSICAO.z);
      this.mesh.renderOrder = 9500;
      this.mesh.visible = false;

      this.ativo = false;
      this.indice = 0;
      this.estado = null;   // linha de estado da varinha ou de retorno
      this.concluindo = 0;  // s restantes até avançar (0 = etapa em andamento)
      this.fim = 0;         // s restantes com a mensagem final
      this.sujo = true;
      this.anterior = new THREE.Vector3();
      this.atual = new THREE.Vector3();

      const ouvir = {
        'corrida-estado': e => {
          if (this.etapa('correr') && e.detail?.ativa) this.retorno('Correndo! Continue andando.');
        },
        'dash-fim': e => {
          if (this.etapa('aparato') && (e.detail?.distancia ?? 0) >= this.data.dashMinimo) this.concluir();
        },
        'dash-recusado': e => {
          if (!this.etapa('aparato')) return;
          if (e.detail?.motivo === 'recarga') this.retorno('Aguarde a recarga e tente de novo.', 'erro');
        },
        'menu-aberto': () => {
          if (this.etapa('menu')) {
            this.menuAberto = true;
            this.retorno('Isso! Agora feche com o mesmo botão.');
          }
          this.sujo = true;
        },
        'menu-fechado': () => {
          if (this.etapa('menu') && this.menuAberto) this.concluir();
          this.sujo = true;
        },
        'grimorio-pagina': () => { if (this.etapa('grimorio')) this.concluir(); },
        'tracado-iniciado': () => this.estadoVarinha('Desenhando…'),
        'feitico-reconhecido': e => this.estadoVarinha(`${nome(e.detail?.feitico)} pronto — mire e ` +
          (this.emVR() ? 'aperte o Grip' : 'aperte Espaço')),
        'feitico-falhou': () => this.estadoVarinha('Traço não reconhecido — confira o grimório', 'erro'),
        'feitico-disparado': () => this.estadoVarinha('Disparado!'),
        'feitico-acerto': e => {
          if (this.etapa('feitico') && e.target?.id === 'training-dummy') this.concluir();
        },
        'feitico-conjuracao': e => this.onConjuracao(e.detail ?? {}),
        'voz-estado': e => {
          if (this.etapa('voz') && e.detail?.estado === 'indisponivel') this.ativarSemVoz();
        },
        'protego-ativado': () => { if (this.etapa('protego')) this.concluir(); },
        'laco-preso': e => {
          if (this.etapa('laco') && e.detail?.alvo && e.detail.alvo !== 'boneco') {
            this.retorno(e.detail.feitico === 'accio' ? 'Preso! Puxe a varinha para trás.'
              : 'Preso! Mova a varinha e solte o gatilho para arremessar.');
          }
        },
        'laco-arremesso': e => { if (this.etapa('laco') && e.detail?.objeto) this.concluir(); },
        'laco-puxada': e => {
          if (this.etapa('laco') && e.detail?.alvo && e.detail.alvo !== 'boneco') this.concluir();
        },
        'enter-vr': () => { this.sujo = true; },
        'exit-vr': () => { this.sujo = true; }
      };
      this.ouvintes = Object.entries(ouvir);
      this.registrarAba();
    },

    play() {
      const head = this.el.sceneEl.querySelector('#head');
      if (head && !this.mesh.parent) head.object3D.add(this.mesh);
      for (const [nome, fn] of this.ouvintes) this.el.sceneEl.addEventListener(nome, fn);
      if (this.data.autoIniciar && !this.iniciado) {
        this.iniciado = true;
        if (this.el.sceneEl.hasLoaded) this.iniciar();
        else this.el.sceneEl.addEventListener('loaded', () => this.iniciar(), {once: true});
      }
    },

    pause() {
      for (const [nome, fn] of this.ouvintes) this.el.sceneEl.removeEventListener(nome, fn);
    },

    remove() {
      this.mesh.parent?.remove(this.mesh);
      this.mesh.geometry.dispose();
      this.mesh.material.dispose();
      this.textura.dispose();
    },

    // ---------------------------------------------------------------- fluxo

    iniciar() {
      this.ativo = true;
      this.fim = 0;
      this.el.sceneEl.emit('tutorial-inicio', {});
      this.entrarEtapa(0);
    },

    refazer() {
      this.iniciar();
    },

    pular() {
      if (!this.ativo) return;
      this.ativo = false;
      this.concluindo = 0;
      this.fim = 0;
      this.mesh.visible = false;
      this.el.sceneEl.emit('tutorial-fim', {pulado: true});
      this.invalidarMenu();
    },

    etapaAtual() {
      return this.ativo ? ETAPAS[this.indice] : null;
    },

    // Etapa em andamento (não vale durante o pulso de conclusão).
    etapa(id) {
      return this.ativo && !this.concluindo && ETAPAS[this.indice]?.id === id;
    },

    entrarEtapa(indice) {
      this.indice = indice;
      this.concluindo = 0;
      this.estado = null;
      this.menuAberto = false;
      this.acumulado = 0;
      this.tempoEtapa = 0;
      this.simples = 0;
      this.semVoz = false;
      // Referências tomadas já na entrada, para não perder um giro feito antes do próximo quadro.
      this.yawAnterior = this.rumo();
      this.posicaoRig(this.anterior);
      if (this.etapa('voz') && this.vozIndisponivel()) this.ativarSemVoz();
      this.mesh.visible = true;
      this.sujo = true;
      this.el.sceneEl.emit('tutorial-etapa', {indice, total: ETAPAS.length, id: ETAPAS[indice].id, concluida: false});
      this.invalidarMenu();
    },

    concluir(texto) {
      if (!this.ativo || this.concluindo) return;
      const etapa = ETAPAS[this.indice];
      this.concluindo = ESPERA_AVANCO;
      this.estado = {texto: `✓ ${texto ?? etapa.ok}`, tipo: 'ok'};
      this.sujo = true;
      this.el.sceneEl.emit('tutorial-etapa', {indice: this.indice, total: ETAPAS.length, id: etapa.id, concluida: true});
    },

    avancar() {
      if (this.indice + 1 < ETAPAS.length) {
        this.entrarEtapa(this.indice + 1);
        return;
      }
      this.ativo = false;
      this.concluindo = 0;
      this.fim = TEMPO_FIM;
      this.sujo = true;
      this.el.sceneEl.emit('tutorial-fim', {pulado: false});
      this.invalidarMenu();
    },

    retorno(texto, tipo = 'info') {
      if (this.concluindo) return;
      this.estado = {texto, tipo};
      this.sujo = true;
    },

    // Estado da varinha: só nas etapas de feitiço.
    estadoVarinha(texto, tipo = 'info') {
      if (['feitico', 'voz', 'laco'].some(id => this.etapa(id))) this.retorno(texto, tipo);
    },

    vozIndisponivel() {
      const voz = this.el.sceneEl.components['comando-voz'];
      return !voz || voz.estado === 'indisponivel';
    },

    ativarSemVoz() {
      if (this.semVoz) return;
      this.semVoz = true;
      this.retorno('Sem voz? O gesto basta: lance qualquer feitiço para seguir.');
    },

    onConjuracao({tipo}) {
      if (!this.etapa('voz')) return;
      if (tipo === 'completa') {
        this.concluir();
      } else if (this.semVoz) {
        this.concluir('Conjuração simples: sem voz, o gesto já basta.');
      } else if (++this.simples >= 2) {
        this.ativarSemVoz();
      } else {
        this.retorno('Saiu simples. Fale o nome do feitiço junto com o gesto.');
      }
    },

    invalidarMenu() {
      this.el.sceneEl.querySelector('#vr-menu')?.components['menu-painel']?.invalidar();
    },

    // ---------------------------------------------------------------- medidas

    emVR() {
      return Boolean(this.el.sceneEl.renderer?.xr?.isPresenting);
    },

    posicaoRig(alvo) {
      const rig = this.el.sceneEl.querySelector('#player-rig')?.object3D;
      return rig ? alvo.set(rig.position.x, 0, rig.position.z) : alvo.set(0, 0, 0);
    },

    // Rumo do olhar: no VR, o giro é do rig (analógico direito); no computador, da câmera.
    rumo() {
      const rig = this.el.sceneEl.querySelector('#player-rig')?.object3D;
      const head = this.el.sceneEl.querySelector('#head')?.object3D;
      return (rig?.rotation.y ?? 0) + (this.emVR() ? 0 : head?.rotation.y ?? 0);
    },

    tick(time, delta) {
      const dt = Math.min(delta || 0, 100) / 1000;
      if (this.fim > 0) {
        this.fim -= dt;
        if (this.fim <= 0) this.mesh.visible = false;
      }
      if (this.ativo) this.medir(dt);
      if (this.concluindo > 0) {
        const antes = this.concluindo;
        this.concluindo = Math.max(0, this.concluindo - dt);
        if (antes > ESPERA_AVANCO - PULSO_VERDE && this.concluindo <= ESPERA_AVANCO - PULSO_VERDE) this.sujo = true;
        if (this.concluindo === 0) this.avancar();
      }
      if (this.sujo && this.mesh.visible) this.desenhar();
    },

    medir(dt) {
      this.tempoEtapa += dt;
      const loco = this.el.sceneEl.querySelector('#player-rig')?.components['locomocao-jogador'];
      this.posicaoRig(this.atual);
      const passo = this.atual.distanceTo(this.anterior);
      this.anterior.copy(this.atual);
      if (this.concluindo) return;
      // O Aparato desloca o rig de uma vez: não conta como andar nem correr.
      const andando = passo > 0 && passo < 0.5 && !loco?.dash;
      if (this.etapa('andar') && andando) {
        this.acumulado += passo;
        if (this.acumulado >= this.data.distanciaAndar) this.concluir();
      } else if (this.etapa('correr') && andando && loco?.correndo) {
        this.acumulado += passo;
        if (this.acumulado >= this.data.distanciaCorrida) this.concluir();
      } else if (this.etapa('girar')) {
        const rumo = this.rumo();
        this.acumulado += Math.abs(angulo(rumo - this.yawAnterior));
        this.yawAnterior = rumo;
        if (THREE.MathUtils.radToDeg(this.acumulado) >= this.data.giro) this.concluir();
      } else if (this.etapa('voz') && !this.semVoz && this.tempoEtapa >= TEMPO_SEM_VOZ) {
        this.ativarSemVoz();
      }
    },

    // ---------------------------------------------------------------- desenho

    desenhar() {
      this.sujo = false;
      const ctx = this.ctx;
      const {w, h} = TEX;
      const verde = this.concluindo > ESPERA_AVANCO - PULSO_VERDE;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = CORES.fundo;
      ctx.beginPath();
      ctx.roundRect(4, 4, w - 8, h - 8, 22);
      ctx.fill();
      ctx.lineWidth = verde ? 8 : 4;
      ctx.strokeStyle = verde ? CORES.verde : CORES.latao;
      ctx.stroke();
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';

      if (!this.ativo) {
        ctx.fillStyle = CORES.verde;
        ctx.font = `700 46px ${SANS}`;
        ctx.fillText('✓ Tutorial concluído!', 36, 50);
        ctx.fillStyle = CORES.suave;
        ctx.font = `32px ${SANS}`;
        this.linha('Treino livre: explore o pátio à vontade. O painel permite refazer.', 36, 128, w - 72);
        this.textura.needsUpdate = true;
        return;
      }

      const etapa = ETAPAS[this.indice];
      ctx.fillStyle = CORES.latao_claro;
      ctx.font = `700 30px ${SANS}`;
      ctx.fillText(`${this.indice + 1}/${ETAPAS.length}`, 36, 30);
      ctx.fillStyle = CORES.texto;
      ctx.font = `700 44px ${SANS}`;
      this.linha(etapa.texto, 130, 22, w - 166);

      const menuAberto = this.el.sceneEl.querySelector('#vr-menu')?.object3D.visible;
      ctx.fillStyle = CORES.suave;
      ctx.font = `30px ${SANS}`;
      const dica = menuAberto && etapa.id !== 'menu'
        ? (this.emVR() ? 'Feche o painel (☰ ou clique no analógico direito) para continuar' : 'Feche o painel (M) para continuar')
        : (this.emVR() ? etapa.vr : etapa.pc);
      this.linha(dica, 36, 100, w - 72);

      if (this.estado) {
        ctx.fillStyle = this.estado.tipo === 'ok' ? CORES.verde : this.estado.tipo === 'erro' ? CORES.vermelho
          : CORES.latao_claro;
        ctx.font = `700 32px ${SANS}`;
        this.linha(this.estado.texto, 36, 196, w - 72);
      }
      this.textura.needsUpdate = true;
    },

    // Escreve com quebra de linha simples (no máximo duas linhas).
    linha(texto, x, y, largura) {
      const ctx = this.ctx;
      const altura = parseInt(ctx.font.match(/(\d+)px/)[1], 10) * 1.2;
      let atual = '';
      let linhas = 0;
      for (const palavra of String(texto).split(' ')) {
        const teste = atual ? `${atual} ${palavra}` : palavra;
        if (atual && ctx.measureText(teste).width > largura && linhas < 1) {
          ctx.fillText(atual, x, y + linhas * altura);
          linhas++;
          atual = palavra;
        } else {
          atual = teste;
        }
      }
      ctx.fillText(atual, x, y + linhas * altura);
    },

    // ---------------------------------------------------------------- aba do painel

    registrarAba() {
      const registrar = AFRAME.components['menu-painel']?.registrarAba;
      if (!registrar) return;
      registrar({
        id: 'tutorial', titulo: 'Tutorial', ordem: 15,
        desenhar: (ui, c) => {
          const cores = ui.cores;
          let y = ui.texto('Tutorial prático', c.x, c.y + 10,
            {tamanho: 50, fonte: ui.fontes.serifa, cor: cores.destaque, largura: c.w});
          const situacao = this.ativo
            ? `Em andamento: etapa ${this.indice + 1} de ${ETAPAS.length} · ${ETAPAS[this.indice].texto}.`
            : 'O tutorial não está em andamento. Refaça quando quiser.';
          y = ui.texto(situacao, c.x, y + 18, {tamanho: 30, largura: c.w - 40});
          y = ui.texto('Cada etapa avança quando você faz a ação: andar, girar, correr, Aparato, painel, ' +
            'grimório, feitiço no boneco, voz, Protego e Accio ou Wingardium Leviosa num objeto.',
          c.x, y + 18, {tamanho: 26, cor: cores.suave, largura: c.w - 40});
          y += 40;
          ui.botao({id: 'tutorial-refazer', x: c.x, y, w: 360, h: 86, rotulo: 'Refazer tutorial', tamanho: 30,
            onClick: () => {
              this.refazer();
              ui.painel.fechar();
            }});
          ui.botao({id: 'tutorial-pular', x: c.x + 390, y, w: 360, h: 86, rotulo: 'Pular tutorial', tamanho: 30,
            desabilitado: !this.ativo, onClick: () => this.pular()});
        }
      });
    }
  });

  Object.assign(AFRAME.components['tutorial-pratico'], {ETAPAS});
})();
