/* global AFRAME, THREE */
// Tutorial prático: o próprio grimório conduz o jogador, com uma instrução por página. Cada passo
// avança só quando a ação real acontece (pelos eventos que os outros componentes já emitem).
//
// Passos: andar, girar, correr, Aparato e virar uma página, sem varinha; buscar a varinha no
// pedestal; Levioso, Expelliarmus, Accio e Wingardium Leviosa, um por vez, só com o feitiço do
// passo liberado; Protego. Ao final (ou ao pular), varinha, páginas e feitiços ficam liberados.
//
// Eventos emitidos na cena (sem sons próprios; servem de gancho):
//   tutorial-inicio {}, tutorial-etapa {indice, total, id, concluida}, tutorial-fim {pulado}.
// API: iniciar(), pular(), refazer(); `ativo`, `indice`, `etapaAtual()`.
(() => {
  const ESPERA_AVANCO = 1.6; // s de confirmação até o próximo passo
  const TEMPO_FIM = 6;       // s com a mensagem final no grimório

  const NOMES = {
    levioso: 'Levioso', bombarda: 'Bombarda', crucio: 'Crucio', expelliarmus: 'Expelliarmus',
    'wingardium-leviosa': 'Wingardium Leviosa', accio: 'Accio', confringo: 'Confringo',
    diffindo: 'Diffindo', glacius: 'Glacius', depulso: 'Depulso'
  };
  const nome = feitico => AFRAME.components.grimorio?.PAGINAS?.find(p => p.feitico === feitico)?.nome ??
    NOMES[feitico] ?? feitico;

  // Instrução com o botão configurado para a ação: "Aperte o botão A: salto rápido".
  const comBotao = (verbo, acao, resto) => () =>
    `${verbo} ${AFRAME.components['entrada-controles'].mapa.frase(acao)}${resto}`;

  // `vr` e `pc` são as instruções de cada plataforma (texto ou função); `ok` é a confirmação curta.
  // `feitico` marca os passos em que só aquele feitiço prepara e dispara.
  const ETAPAS = [
    {id: 'andar', titulo: 'Ande', vr: 'Analógico esquerdo', pc: 'Teclas WASD', ok: 'Muito bem!'},
    {id: 'girar', titulo: 'Gire', vr: 'Analógico direito, para o lado', pc: 'Arraste o mouse', ok: 'Muito bem!'},
    {id: 'correr', titulo: 'Corra', vr: comBotao('Ande e aperte', 'correr', ''), pc: 'Segure Shift e ande', ok: 'Muito bem!'},
    {id: 'aparato', titulo: 'Aparato', vr: comBotao('Aperte', 'aparato', ': salto rápido'), pc: 'Tecla R: salto rápido', ok: 'Muito bem!'},
    {id: 'grimorio', titulo: 'Vire a página', vr: 'Gatilho da mão do livro', pc: 'Tecla E', ok: 'Muito bem!'},
    {id: 'varinha', titulo: 'Pegue a varinha', vr: 'Vá até o pedestal brilhante', pc: 'Vá até o pedestal brilhante',
      ok: 'A varinha é sua!'},
    {id: 'levioso', feitico: 'levioso', vr: 'Segure o gatilho, desenhe e solte. Mire no boneco: Grip',
      pc: 'Botão direito: desenhe. Mire no boneco: Espaço', ok: 'Levioso aprendido!'},
    {id: 'expelliarmus', feitico: 'expelliarmus', vr: 'Segure o gatilho, desenhe e solte. Mire no boneco: Grip',
      pc: 'Botão direito: desenhe. Mire no boneco: Espaço', ok: 'Expelliarmus aprendido!'},
    {id: 'accio', feitico: 'accio', vr: 'Desenhe. Mire, segure o gatilho e puxe',
      pc: 'Desenhe. Mire e segure Espaço', ok: 'Accio aprendido!'},
    {id: 'wingardium-leviosa', feitico: 'wingardium-leviosa',
      vr: 'Desenhe. Mire num caixote, segure o gatilho, erga e solte',
      pc: 'Desenhe. Mire num caixote, segure Espaço e solte', ok: 'Wingardium aprendido!'},
    {id: 'protego', titulo: 'Protego', vr: comBotao('Segure', 'protego', ': escudo'), pc: 'Segure F: escudo', ok: 'Escudo erguido!'}
  ];
  const pagina = feitico => AFRAME.components.grimorio?.PAGINAS?.find(p => p.feitico === feitico);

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
          if (this.etapa('correr') && e.detail?.ativa) this.retorno('Continue andando');
        },
        'dash-fim': e => {
          if (this.etapa('aparato') && (e.detail?.distancia ?? 0) >= this.data.dashMinimo) this.concluir();
        },
        'dash-recusado': e => {
          if (!this.etapa('aparato')) return;
          if (e.detail?.motivo === 'recarga') this.retorno('Aguarde a recarga', 'erro');
        },
        'grimorio-pagina': () => {
          if (!this.etapa('grimorio')) return;
          // A própria virada leva à lição seguinte, sem espera.
          this.concluir();
          this.avancar();
        },
        // No VR, a escolha da mão inicia o tutorial; o painel sai da frente do grimório.
        'mao-escolhida': () => {
          if (!this.ativo && !this.encerrado && this.data.autoIniciar) this.iniciar();
          if (this.ativo) this.el.sceneEl.querySelector('#vr-menu')?.components['menu-painel']?.fechar();
        },
        'varinha-coletada': () => { if (this.etapa('varinha')) this.concluir(); },
        'tracado-iniciado': () => this.estadoVarinha('Desenhando…'),
        'feitico-reconhecido': e => this.onReconhecido(e.detail?.modo),
        'feitico-falhou': () => this.estadoVarinha('Tente o desenho de novo', 'erro'),
        'feitico-bloqueado': e => {
          const atual = this.etapaAtual()?.feitico;
          this.estadoVarinha(`${nome(e.detail?.feitico)} ainda não! Desenhe ${nome(atual)}`, 'erro');
          const status = document.getElementById('spell-status');
          if (status) status.textContent = `${nome(e.detail?.feitico)} ainda não aprendido.`;
        },
        'feitico-acerto': e => {
          const feitico = this.etapaAtual()?.feitico;
          if (!['levioso', 'expelliarmus'].includes(feitico) || e.detail?.feitico !== feitico) return;
          if (e.target?.closest?.('#training-dummy')) this.concluir();
          else this.retorno('Acerte o boneco de treino', 'erro');
        },
        'protego-ativado': () => { if (this.etapa('protego')) this.concluir(); },
        'laco-preso': e => {
          if (this.etapa('accio')) {
            this.retorno('Preso! Puxe a varinha');
          } else if (this.etapa('wingardium-leviosa')) {
            const pesado = e.detail?.alvo === 'barril' && e.detail?.conjuracao !== 'completa';
            if (pesado) this.retorno('Pesado demais: tente um caixote', 'erro');
            else this.retorno('Erguido! Mova e solte');
          }
        },
        'laco-falhou': e => this.estadoVarinha(
          e.detail?.motivo === 'sem-puxada' ? 'Faltou puxar a varinha' : 'Mire num alvo mais perto', 'erro'),
        'laco-arremesso': e => { if (this.etapa('wingardium-leviosa') && e.detail?.objeto) this.concluir(); },
        'laco-puxada': () => { if (this.etapa('accio')) this.concluir(); },
        'controles-alterados': () => { this.sujo = true; },
        'enter-vr': () => { this.sujo = true; },
        'exit-vr': () => { this.sujo = true; }
      };
      this.ouvintes = Object.entries(ouvir);
      this.registrarAba();
    },

    play() {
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

    // ---------------------------------------------------------------- fluxo

    iniciar() {
      this.ativo = true;
      this.concluindo = 0;
      this.fim = 0;
      const livro = this.livro();
      if (livro) livro.mostrar = true;
      this.pedestal()?.guardar();
      this.el.sceneEl.emit('tutorial-inicio', {});
      // Um ouvinte pode pular o tutorial já no início.
      if (this.ativo) this.entrarEtapa(0);
    },

    refazer() {
      this.iniciar();
    },

    pular() {
      if (!this.ativo) return;
      this.ativo = false;
      this.encerrado = true;
      this.concluindo = 0;
      this.fim = 0;
      this.liberarTudo();
      this.livro()?.definirLicao(null);
      this.el.sceneEl.emit('tutorial-fim', {pulado: true});
      this.invalidarMenu();
    },

    livro() { return this.el.sceneEl.querySelector('#grimorio')?.components.grimorio; },
    pedestal() { return this.el.sceneEl.querySelector('#pedestal-varinha')?.components['varinha-pedestal']; },
    tracado() { return this.el.sceneEl.components['tracado-varinha']; },

    liberarTudo() {
      this.pedestal()?.entregar();
      this.tracado()?.definirPermitidos(null);
      this.livro()?.definirAprendidos(null);
    },

    // Feitiços vistos até o passo `indice`, inclusive: são as páginas abertas do grimório.
    aprendidosAte(indice) {
      return ETAPAS.slice(0, indice + 1).map(e => e.feitico).filter(Boolean);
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
      this.acumulado = 0;
      // Referências tomadas já na entrada, para não perder um giro feito antes do próximo quadro.
      this.yawAnterior = this.rumo();
      this.posicaoRig(this.anterior);
      const etapa = ETAPAS[indice];
      const aprendidos = this.aprendidosAte(indice);
      this.tracado()?.definirPermitidos(etapa.feitico ? [etapa.feitico] : aprendidos);
      const livro = this.livro();
      livro?.definirAprendidos(aprendidos);
      const pedestal = this.pedestal();
      if (pedestal) pedestal.disponivel = etapa.id === 'varinha';
      this.desenhar();
      livro?.irParaLicao();
      this.el.sceneEl.emit('tutorial-etapa', {indice, total: ETAPAS.length, id: ETAPAS[indice].id, concluida: false});
      this.invalidarMenu();
    },

    concluir(texto) {
      if (!this.ativo || this.concluindo) return;
      const etapa = ETAPAS[this.indice];
      this.concluindo = ESPERA_AVANCO;
      this.estado = {texto: `✓ ${texto ?? etapa.ok}`, tipo: 'ok'};
      this.sujo = true;
      this.livro()?.irParaLicao();
      this.el.sceneEl.emit('tutorial-etapa', {indice: this.indice, total: ETAPAS.length, id: etapa.id, concluida: true});
    },

    avancar() {
      if (this.indice + 1 < ETAPAS.length) {
        this.entrarEtapa(this.indice + 1);
        return;
      }
      this.ativo = false;
      this.encerrado = true;
      this.concluindo = 0;
      this.fim = TEMPO_FIM;
      this.estado = null;
      this.liberarTudo();
      this.sujo = true;
      this.livro()?.irParaLicao();
      this.el.sceneEl.emit('tutorial-fim', {pulado: false});
      this.invalidarMenu();
    },

    retorno(texto, tipo = 'info') {
      if (this.concluindo) return;
      this.estado = {texto, tipo};
      this.sujo = true;
    },

    // Estado da varinha: só nos passos de feitiço.
    estadoVarinha(texto, tipo = 'info') {
      if (this.etapaAtual()?.feitico) this.retorno(texto, tipo);
    },

    onReconhecido(modo) {
      if (modo === 'laco') this.estadoVarinha(`Pronto! Mire e segure ${this.emVR() ? 'o gatilho' : 'Espaço'}`);
      else this.estadoVarinha(`Pronto! Mire e aperte ${this.emVR() ? 'o Grip' : 'Espaço'}`);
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
        if (this.fim <= 0) this.livro()?.definirLicao(null);
      }
      if (this.ativo) this.medir();
      if (this.concluindo > 0) {
        this.concluindo = Math.max(0, this.concluindo - dt);
        if (this.concluindo === 0) this.avancar();
      }
      if (this.sujo && (this.ativo || this.fim > 0)) this.desenhar();
    },

    medir() {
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
      }
    },

    // ---------------------------------------------------------------- desenho

    desenhar() {
      this.sujo = false;
      const livro = this.livro();
      if (!livro) return;
      if (!this.ativo) {
        livro.definirLicao({passo: 'Tutorial', titulo: 'Concluído!', dica: 'Todos os feitiços foram liberados',
          estado: 'Pátio livre!', tipo: 'ok'});
        return;
      }
      const etapa = ETAPAS[this.indice];
      const folha = etapa.feitico && pagina(etapa.feitico);
      livro.definirLicao({
        passo: `${this.indice + 1} de ${ETAPAS.length}`,
        titulo: folha?.nome ?? etapa.titulo,
        dica: !this.emVR() ? etapa.pc : typeof etapa.vr === 'function' ? etapa.vr() : etapa.vr,
        estado: this.estado?.texto,
        tipo: this.estado?.tipo,
        rodape: folha ? `Dizer “${folha.nome}” reforça o feitiço (opcional)` : null,
        pontos: folha?.pontos,
        cor: folha?.cor
      });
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
            ? `Em andamento: passo ${this.indice + 1} de ${ETAPAS.length}. Siga a instrução do grimório.`
            : 'O tutorial não está em andamento. Refaça quando quiser.';
          y = ui.texto(situacao, c.x, y + 18, {tamanho: 30, largura: c.w - 40});
          y = ui.texto('O grimório ensina um passo por vez: movimento, varinha, quatro feitiços e Protego. ' +
            'Pular libera a varinha, todas as páginas e os oito feitiços.',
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
