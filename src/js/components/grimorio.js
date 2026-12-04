/* global AFRAME, THREE */
// Grimório aberto na mão oposta à varinha. Cada página dupla apresenta um feitiço:
// o traçado à esquerda e o nome e o efeito à direita. Folhear não interfere na
// conjuração: o reconhecedor continua aceitando qualquer feitiço conhecido.
// Quest: na mão do livro, o gatilho avança e o grip volta.
// Mesa: Q volta, E avança e G mostra ou oculta o livro.
(() => {
  // Todas as páginas são desenhadas a partir dos pontos do traçado (Y para cima, na
  // ordem do gesto), os mesmos da tabela de gestos do reconhecedor.
  const LACO = 'Desenhe com o gatilho e solte. Segure o gatilho para laçar; solte para largar.';
  const PAGINAS = [
    {feitico: 'levioso', nome: 'Levioso', cor: '#8b3dff', pronuncia: 'lê-vi-Ô-sô',
      efeito: 'Uma aura roxa ergue o alvo, que fica suspenso e volta ao chão.',
      pontos: [[0, 0], [0.9, 0], [0.9, 0.32], [0.48, 0.31], [0.26, 0.34], [0.12, 0.43], [0.09, 0.58],
        [0.12, 0.73], [0.24, 0.89], [0.44, 1]]},
    {feitico: 'bombarda', nome: 'Bombarda', cor: '#ff3b1f', pronuncia: 'bom-BAR-da',
      efeito: 'Uma explosão nasce no ponto atingido e faz o alvo recuar.',
      pontos: [[0.91, 1], [0.55, 0.55], [0.98, 0.34], [0.05, 0.05], [0.38, 0.44]]},
    {feitico: 'crucio', nome: 'Crucio', cor: '#2be84a', pronuncia: 'CRU-ci-ô',
      efeito: 'Um feixe verde provoca espasmos e deixa uma marca temporária.',
      pontos: [[0.91, 1], [0.10, 0.47], [0.96, 0.66], [0.09, 0.04], [1, 0.23]]},
    {feitico: 'expelliarmus', nome: 'Expelliarmus', cor: '#e6192e', pronuncia: 'ex-PÉ-li-AR-mus',
      efeito: 'Um raio vermelho arranca a varinha da mão do alvo.',
      pontos: [[0, 1], [0.93, 1], [0.95, 0]]},
    {feitico: 'wingardium-leviosa', nome: 'Wingardium Leviosa', cor: '#38d9f5', pronuncia: 'uin-GAR-di-um lê-vi-Ô-sa',
      efeito: 'Um laço ciano prende o objeto, que segue a varinha e pode ser arremessado.', instrucao: LACO,
      pontos: [[0, 1], [0.03, 0.75], [0.12, 0.57], [0.3, 0.47], [0.5, 0.45], [0.68, 0.52], [0.8, 0.7], [0.85, 1],
        [0.84, 0.5], [0.83, 0]]},
    {feitico: 'accio', nome: 'Accio', cor: '#ffb703', pronuncia: 'Á-ki-ô',
      efeito: 'Um laço âmbar laça o alvo; puxe a varinha para trazê-lo até você.', instrucao: LACO,
      pontos: [[1, 0.05], [0.93, 0.45], [0.75, 0.78], [0.5, 0.9], [0.25, 0.78], [0.07, 0.45], [0, 0.05]]},
    {feitico: 'confringo', nome: 'Confringo', cor: '#ff7b00', pronuncia: 'con-FRIN-gô',
      efeito: 'Uma chama selvagem estoura no alvo e o deixa queimando.',
      pontos: [[0, 0.75], [1, 0.75], [0.04, 0], [1, 0]]},
    {feitico: 'diffindo', nome: 'Diffindo', cor: '#2563eb', pronuncia: 'di-FIN-dô',
      efeito: 'Uma lâmina azul rasga o alvo na direção do corte desenhado.',
      instrucao: 'Desenhe com o gatilho e solte. Trace a linha reta do corte e toque no gatilho.',
      pontos: [[0.06, 0.56], [0.52, 0.96], [0.5, 0.06], [0.94, 0.64]]}
  ];

  // Traçado-guia desenhado a partir dos pontos: linha na cor do feitiço, início
  // marcado por um círculo e seta no fim.
  function desenharTracado(pontos, cor) {
    const lado = 720;
    const margem = 90;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = lado;
    const ctx = canvas.getContext('2d');
    const xs = pontos.map(p => p[0]);
    const ys = pontos.map(p => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const escala = (lado - 2 * margem) / Math.max(x1 - x0, y1 - y0);
    const dx = (lado - (x1 - x0) * escala) / 2;
    const dy = (lado - (y1 - y0) * escala) / 2;
    const tela = pontos.map(([x, y]) => [dx + (x - x0) * escala, lado - dy - (y - y0) * escala]);
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.strokeStyle = cor;
    ctx.lineWidth = 22;
    ctx.beginPath();
    tela.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
    ctx.fillStyle = cor;
    ctx.beginPath();
    ctx.arc(tela[0][0], tela[0][1], 26, 0, Math.PI * 2);
    ctx.fill();
    const [ax, ay] = tela.at(-2);
    const [bx, by] = tela.at(-1);
    const angulo = Math.atan2(by - ay, bx - ax);
    ctx.beginPath();
    ctx.moveTo(bx + Math.cos(angulo) * 34, by + Math.sin(angulo) * 34);
    ctx.lineTo(bx + Math.cos(angulo + 2.5) * 52, by + Math.sin(angulo + 2.5) * 52);
    ctx.lineTo(bx + Math.cos(angulo - 2.5) * 52, by + Math.sin(angulo - 2.5) * 52);
    ctx.closePath();
    ctx.fill();
    return canvas;
  }

  // O livro provisório segue a proporção da página dupla do modelo (2 × 0,145 m por 0,194 m).
  const LARGURA = 0.29;
  const ALTURA = 0.194;
  const ABERTURA = THREE.MathUtils.degToRad(9);
  const TEXTURA = {largura: 2048, altura: 1365};
  // Índices do mapeamento xr-standard: 0 é o gatilho e 1 é o grip.
  const BOTAO_AVANCAR = 0;
  const BOTAO_VOLTAR = 1;

  function isPhysicalController(input) {
    return (input.handedness === 'left' || input.handedness === 'right') &&
      input.targetRayMode === 'tracked-pointer' && input.gamepad && !input.hand;
  }

  function carregarImagem(src) {
    return new Promise((resolve, reject) => {
      const imagem = new Image();
      imagem.onload = () => resolve(imagem);
      imagem.onerror = reject;
      imagem.src = src;
    });
  }

  function quebrarLinhas(ctx, texto, largura) {
    const linhas = [];
    let linha = '';
    for (const palavra of texto.split(' ')) {
      const teste = linha ? `${linha} ${palavra}` : palavra;
      if (linha && ctx.measureText(teste).width > largura) {
        linhas.push(linha);
        linha = palavra;
      } else {
        linha = teste;
      }
    }
    if (linha) linhas.push(linha);
    return linhas;
  }

  // Página desenhada em canvas; a arte final, quando configurada, tem prioridade.
  function desenharPagina(pagina, indice, total, tracado) {
    const canvas = document.createElement('canvas');
    canvas.width = TEXTURA.largura;
    canvas.height = TEXTURA.altura;
    const ctx = canvas.getContext('2d');
    const meia = TEXTURA.largura / 2;

    ctx.fillStyle = '#efe2c2';
    ctx.fillRect(0, 0, TEXTURA.largura, TEXTURA.altura);
    const lombada = ctx.createLinearGradient(meia - 140, 0, meia + 140, 0);
    lombada.addColorStop(0, 'rgba(92, 64, 32, 0)');
    lombada.addColorStop(0.5, 'rgba(92, 64, 32, 0.38)');
    lombada.addColorStop(1, 'rgba(92, 64, 32, 0)');
    ctx.fillStyle = lombada;
    ctx.fillRect(meia - 140, 0, 280, TEXTURA.altura);
    ctx.strokeStyle = '#9b7a4a';
    ctx.lineWidth = 6;
    ctx.strokeRect(60, 60, meia - 120, TEXTURA.altura - 120);
    ctx.strokeRect(meia + 60, 60, meia - 120, TEXTURA.altura - 120);

    if (tracado) {
      const lado = 720;
      ctx.drawImage(tracado, (meia - lado) / 2, (TEXTURA.altura - lado) / 2 - 20, lado, lado);
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#6b5434';
    ctx.font = '48px Georgia, serif';
    ctx.fillText(`${indice + 1} / ${total}`, meia / 2, TEXTURA.altura - 100);

    const centro = meia + meia / 2;
    ctx.fillStyle = pagina.cor;
    ctx.fillRect(centro - 260, 320, 520, 10);
    ctx.fillStyle = '#2b1d10';
    // O título encolhe até caber na moldura da página.
    let corpo = 150;
    do ctx.font = `bold ${corpo}px Georgia, serif`; while (ctx.measureText(pagina.nome).width > meia - 220 && (corpo -= 6) > 60);
    ctx.fillText(pagina.nome, centro, 270);
    let topo = 500;
    if (pagina.pronuncia) {
      ctx.fillStyle = '#6b5434';
      ctx.font = 'italic 64px Georgia, serif';
      ctx.fillText(pagina.pronuncia, centro, 430);
      ctx.fillStyle = '#2b1d10';
      topo = 560;
    }
    ctx.font = '70px Georgia, serif';
    quebrarLinhas(ctx, pagina.efeito, meia - 280).forEach((linha, i) => {
      ctx.fillText(linha, centro, topo + i * 96);
    });
    ctx.fillStyle = '#6b5434';
    ctx.font = 'italic 52px Georgia, serif';
    quebrarLinhas(ctx, pagina.instrucao || 'Desenhe com o gatilho, solte, aponte e aperte o Grip.', meia - 280)
      .forEach((linha, i) => ctx.fillText(linha, centro, 960 + i * 64));
    ctx.font = '44px Georgia, serif';
    ctx.fillText('Gatilho avança · grip volta', centro, TEXTURA.altura - 100);
    return canvas;
  }

  AFRAME.registerComponent('grimorio', {
    schema: {
      // Arte final opcional das páginas; {feitico} é substituído pelo identificador do
      // feitiço. Vazio: as oito páginas são desenhadas em canvas a partir dos pontos.
      paginas: {default: ''},
      // Pose do livro relativa à empunhadura do controle, em metros e graus.
      posicaoVR: {type: 'vec3', default: {x: 0, y: 0.07, z: -0.05}},
      rotacaoVR: {type: 'vec3', default: {x: -55, y: 0, z: 0}},
      // Pose na mesa, relativa ao jogador; X é espelhado conforme a mão da varinha.
      posicaoMesa: {type: 'vec3', default: {x: 0.27, y: 1.3, z: -0.6}}
    },

    init() {
      this.handSelect = document.getElementById('handedness');
      this.vrMenu = this.el.sceneEl.querySelector('#vr-menu');
      this.head = this.el.sceneEl.querySelector('#head');
      this.indice = 0;
      this.mostrar = true;
      this.ladoMesa = null;
      this.botoes = {voltar: false, avancar: false};
      this.fontes = new Map();
      this.texturas = new Map();
      this.offsetPos = new THREE.Vector3();
      this.offsetQuat = new THREE.Quaternion();
      this.olho = new THREE.Vector3();
      this.direcao = new THREE.Vector3();
      this.atualizarOffset();

      // Com o modelo final na entidade filha, as malhas pagina-esquerda e
      // pagina-direita recebem a textura inteira, já dividida pelas UVs.
      this.modelo = this.el.querySelector('[gltf-model]');
      this.paginasModelo = null;
      this.onModelo = () => {
        const mesh = this.modelo.getObject3D('mesh');
        const esquerda = mesh?.getObjectByName('pagina-esquerda');
        const direita = mesh?.getObjectByName('pagina-direita');
        if (!esquerda || !direita) return;
        this.paginasModelo = [esquerda, direita];
        for (const pagina of this.paginasModelo) {
          pagina.material = new THREE.MeshBasicMaterial({color: '#ffffff', fog: false});
        }
        this.aplicarPagina();
      };
      if (this.modelo) {
        this.modelo.addEventListener('model-loaded', this.onModelo);
        if (this.modelo.getObject3D('mesh')) this.onModelo();
      } else {
        this.criarProvisorio();
      }

      this.onKey = this.onKey.bind(this);
      this.onEnterVR = () => {
        this.botoes.voltar = this.botoes.avancar = true;
        // G só existe na mesa: ao entrar em VR, o livro sempre aparece.
        this.mostrar = true;
      };
      this.onExitVR = () => { this.ladoMesa = null; };
      this.aplicarPagina();
    },

    update() {
      this.atualizarOffset();
      this.ladoMesa = null;
    },

    play() {
      window.addEventListener('keydown', this.onKey);
      this.el.sceneEl.addEventListener('enter-vr', this.onEnterVR);
      this.el.sceneEl.addEventListener('exit-vr', this.onExitVR);
    },

    pause() {
      window.removeEventListener('keydown', this.onKey);
      this.el.sceneEl.removeEventListener('enter-vr', this.onEnterVR);
      this.el.sceneEl.removeEventListener('exit-vr', this.onExitVR);
    },

    remove() {
      this.modelo?.removeEventListener('model-loaded', this.onModelo);
      for (const textura of this.texturas.values()) {
        for (const item of Object.values(textura)) item.dispose();
      }
      this.el.removeObject3D('grimorio-provisorio');
    },

    atualizarOffset() {
      if (!this.offsetPos) return;
      const {posicaoVR, rotacaoVR} = this.data;
      const rad = THREE.MathUtils.degToRad;
      this.offsetPos.set(posicaoVR.x, posicaoVR.y, posicaoVR.z);
      this.offsetQuat.setFromEuler(new THREE.Euler(rad(rotacaoVR.x), rad(rotacaoVR.y), rad(rotacaoVR.z), 'YXZ'));
    },

    // Capa e duas páginas articuladas na lombada, que fica na origem da entidade.
    criarProvisorio() {
      const grupo = new THREE.Group();
      const capa = new THREE.Mesh(
        new THREE.BoxGeometry(LARGURA / 2 + 0.012, ALTURA + 0.016, 0.01),
        new THREE.MeshStandardMaterial({color: '#5b2f1d', roughness: 0.85}));
      this.folhas = [];
      for (const lado of [-1, 1]) {
        const dobra = new THREE.Group();
        dobra.rotation.y = -lado * ABERTURA;
        const metadeCapa = capa.clone();
        metadeCapa.position.set(lado * (LARGURA / 4 + 0.003), 0, -0.006);
        const folha = new THREE.Mesh(new THREE.PlaneGeometry(LARGURA / 2, ALTURA),
          new THREE.MeshBasicMaterial({color: '#ffffff', fog: false}));
        folha.position.x = lado * LARGURA / 4;
        dobra.add(metadeCapa, folha);
        grupo.add(dobra);
        this.folhas.push(folha);
      }
      this.el.setObject3D('grimorio-provisorio', grupo);
    },

    // A arte final, quando configurada, tem prioridade; sem ela, a página é desenhada
    // a partir dos pontos do traçado.
    fonte(indice) {
      if (!this.fontes.has(indice)) {
        const pagina = PAGINAS[indice];
        const desenhar = () => desenharPagina(pagina, indice, PAGINAS.length, desenharTracado(pagina.pontos, pagina.cor));
        const promessa = this.data.paginas
          ? carregarImagem(this.data.paginas.replace('{feitico}', pagina.feitico)).catch(desenhar)
          : Promise.resolve().then(desenhar);
        this.fontes.set(indice, promessa);
      }
      return this.fontes.get(indice);
    },

    texturasDe(indice, imagem) {
      if (!this.texturas.has(indice)) {
        const criar = (flipY, offsetX, repeatX) => {
          const textura = imagem instanceof HTMLCanvasElement ?
            new THREE.CanvasTexture(imagem) : new THREE.Texture(imagem);
          textura.colorSpace = THREE.SRGBColorSpace;
          textura.flipY = flipY;
          textura.offset.x = offsetX;
          textura.repeat.x = repeatX;
          textura.anisotropy = 4;
          textura.needsUpdate = true;
          return textura;
        };
        this.texturas.set(indice, this.paginasModelo ?
          {inteira: criar(false, 0, 1)} :
          {esquerda: criar(true, 0, 0.5), direita: criar(true, 0.5, 0.5)});
      }
      return this.texturas.get(indice);
    },

    aplicarPagina() {
      const indice = this.indice;
      this.fonte(indice).then(imagem => {
        if (indice !== this.indice || (!this.paginasModelo && !this.folhas)) return;
        const texturas = this.texturasDe(indice, imagem);
        if (this.paginasModelo) {
          for (const pagina of this.paginasModelo) {
            pagina.material.map = texturas.inteira;
            pagina.material.needsUpdate = true;
          }
        } else if (this.folhas) {
          this.folhas[0].material.map = texturas.esquerda;
          this.folhas[1].material.map = texturas.direita;
          for (const folha of this.folhas) folha.material.needsUpdate = true;
        }
      });
      // Pré-carrega as páginas vizinhas para que a troca seja imediata.
      this.fonte((indice + 1) % PAGINAS.length);
      this.fonte((indice + PAGINAS.length - 1) % PAGINAS.length);
      // Cada página dupla ocupa cerca de 15 MB na GPU; só a atual e as vizinhas ficam carregadas.
      const vizinhas = new Set([-1, 0, 1].map(passo => (indice + passo + PAGINAS.length) % PAGINAS.length));
      for (const [chave, textura] of this.texturas) {
        if (vizinhas.has(chave)) continue;
        for (const item of Object.values(textura)) item.dispose();
        this.texturas.delete(chave);
      }
    },

    folhear(passo) {
      this.indice = (this.indice + passo + PAGINAS.length) % PAGINAS.length;
      this.aplicarPagina();
      this.el.sceneEl.emit('grimorio-pagina', {indice: this.indice, feitico: PAGINAS[this.indice].feitico}, false);
    },

    alternar() {
      this.mostrar = !this.mostrar;
    },

    onKey(event) {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (this.el.sceneEl.renderer?.xr.isPresenting) return;
      const tag = event.target?.tagName;
      if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (event.code === 'KeyQ') this.folhear(-1);
      else if (event.code === 'KeyE') this.folhear(1);
      else if (event.code === 'KeyG') this.alternar();
    },

    ladoVarinha() {
      return this.handSelect?.value === 'left' ? -1 : 1;
    },

    // Na mesa, o livro fica do lado oposto à varinha e voltado para os olhos.
    posicionarMesa(lado) {
      const livro = this.el.object3D;
      const {posicaoMesa} = this.data;
      livro.position.set(-lado * posicaoMesa.x, posicaoMesa.y, posicaoMesa.z);
      this.olho.copy(this.head?.object3D.position ?? {x: 0, y: 1.6, z: 0});
      this.direcao.subVectors(this.olho, livro.position);
      livro.rotation.order = 'YXZ';
      livro.rotation.set(-Math.atan2(this.direcao.y, Math.hypot(this.direcao.x, this.direcao.z)),
        Math.atan2(this.direcao.x, this.direcao.z), 0);
      this.ladoMesa = lado;
    },

    tick() {
      const scene = this.el.sceneEl;
      const livro = this.el.object3D;
      const xr = scene.renderer?.xr;
      if (!xr?.isPresenting) {
        const lado = this.ladoVarinha();
        if (lado !== this.ladoMesa) this.posicionarMesa(lado);
        livro.visible = this.mostrar && !this.vrMenu?.object3D.visible;
        return;
      }

      const maoLivro = this.ladoVarinha() === 1 ? 'left' : 'right';
      const source = Array.from(xr.getSession()?.inputSources ?? [])
        .find(input => isPhysicalController(input) && input.handedness === maoLivro);
      const space = xr.getReferenceSpace();
      const pose = source && space && scene.frame?.getPose(source.gripSpace ?? source.targetRaySpace, space);
      // Com o menu de escolha da mão aberto, o livro some para não encobri-lo.
      livro.visible = this.mostrar && Boolean(pose) && !this.vrMenu?.object3D.visible;
      if (pose) {
        const {position, orientation} = pose.transform;
        livro.quaternion.set(orientation.x, orientation.y, orientation.z, orientation.w);
        livro.position.copy(this.offsetPos).applyQuaternion(livro.quaternion).add(position);
        livro.quaternion.multiply(this.offsetQuat);
      }
      this.lerBotoes(source);
    },

    // Cada botão folheia uma vez por pressão, apenas com o livro visível.
    lerBotoes(source) {
      const gamepad = source?.gamepad;
      const xrStandard = gamepad?.mapping === 'xr-standard';
      const voltar = xrStandard && Boolean(gamepad.buttons[BOTAO_VOLTAR]?.pressed);
      const avancar = xrStandard && Boolean(gamepad.buttons[BOTAO_AVANCAR]?.pressed);
      const livre = this.el.object3D.visible;
      if (livre && voltar && !this.botoes.voltar) this.folhear(-1);
      if (livre && avancar && !this.botoes.avancar) this.folhear(1);
      this.botoes.voltar = voltar;
      this.botoes.avancar = avancar;
    }
  });

  // O painel do menu reaproveita as páginas e o desenho dos traçados.
  Object.assign(AFRAME.components.grimorio, {PAGINAS, desenharTracado});
})();
