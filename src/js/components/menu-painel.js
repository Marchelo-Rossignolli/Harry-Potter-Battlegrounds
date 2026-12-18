/* global AFRAME, THREE */
// Painel flutuante do campo de treino, no estilo das janelas do Quest.
//
// A janela é um plano de 0,96 × 0,60 m, a 1,2 m dos olhos, desenhado em canvas e preso ao jogador
// (#player-rig): acompanha a locomoção e o giro, mas fica parada no espaço enquanto
// o jogador olha em volta. Cada controle projeta um raio sobre o painel:
// - gatilho: aciona abas e botões;
// - grip: pega a janela e a arrasta, mantendo a distância do raio e a face voltada
//   para a cabeça; ao soltar, a janela fica onde está.
// O painel abre e fecha com o evento `controle-menu` de entrada-controles.js: botão do menu
// (☰, se não for trocado), clique no analógico direito ou, no computador, M. No computador, o clique esquerdo aciona os botões.
//
// Modos:
// - 'mao': primeiro uso de cada sessão imersiva; o gatilho de um controle escolhe a
//   mão da varinha (tratado em controle-varinha.js) e o painel passa à Introdução;
// - 'abas': navegação normal.
// Enquanto o painel está visível, o traçado da varinha e o grimório ficam suspensos
// (os dois já consultam a visibilidade de #vr-menu).
//
// Abas extras são registradas por outros componentes:
//   AFRAME.components['menu-painel'].registrarAba({
//     id, titulo, ordem,                 // ordem crescente na coluna de abas
//     desenhar(ui, caixa),               // caixa = {x, y, w, h} em pixels do canvas
//     aoAbrir(painel), aoFechar(painel), // opcionais
//     animada: true | () => boolean      // redesenho contínuo (~15 quadros/s)
//   });
// `ui` oferece ctx, texto(), botao(), cartao(), invalidar(), painel e cores.
// Eventos na cena: `menu-aberto` {modo}, `menu-fechado`, `menu-aba` {id}, `mao-trocada` {lado} (mão da varinha trocada pelo painel).
// `menu-clique` {id, ponto} sai de #vr-menu e sobe até a cena (som da interface).
(() => {
  const LARGURA = 0.96;
  const ALTURA = 0.6;
  const TEX = {w: 1536, h: 960};
  const DISTANCIA_ABERTURA = 1.2;
  const DISTANCIA_MESA = 0.72;
  const BOTAO_GATILHO = 0;
  const BOTAO_GRIP = 1;
  const INTERVALO_ANIMACAO = 66;
  // Cabeça abaixo disso ainda não foi rastreada na sessão; o painel usa a altura padrão.
  const ALTURA_MINIMA_CABECA = 0.4;
  const ALTURA_PADRAO_CABECA = 1.6;

  // Paleta de pergaminho, coerente com o grimório.
  const CORES = {
    moldura: '#1a302f', latao: '#c99e52', latao_claro: '#efbf71',
    fundo: '#efe2c2', borda: '#9b7a4a', cartao: '#e6d5ae', campo: '#f6edd7',
    texto: '#2b1d10', suave: '#6b5434', destaque: '#2b1d10', acento: '#1e5643',
    abaInativa: '#d9c59b', abaTexto: '#5a4428', realce: '#e0cc9f',
    nivel: ['#2f8f5b', '#d49a2a', '#c93b2b'], perigo: '#9c2f2f'
  };
  // Tons escuros das cores dos feitiços, legíveis sobre o pergaminho.
  const TINTA_FEITICO = {
    levioso: '#7a2fe0', bombarda: '#c42a10', crucio: '#178a30', expelliarmus: '#b8122a',
    'wingardium-leviosa': '#0d7a93', accio: '#a06c00', confringo: '#b85200', diffindo: '#1f4fc2'
  };
  const SERIFA = 'Georgia, "Times New Roman", serif';
  const SANS = '"Segoe UI", Arial, sans-serif';

  const CAIXA = {x: 372, y: 132, w: 1140, h: 804};
  const ABA = {x: 24, y: 132, w: 324, h: 92, gap: 12};

  const abasRegistradas = new Map();

  function isPhysicalController(input) {
    return (input.handedness === 'left' || input.handedness === 'right') &&
      input.targetRayMode === 'tracked-pointer' && input.gamepad && !input.hand;
  }

  function quebrarLinhas(ctx, texto, largura) {
    const linhas = [];
    for (const paragrafo of String(texto).split('\n')) {
      let linha = '';
      for (const palavra of paragrafo.split(' ')) {
        const teste = linha ? `${linha} ${palavra}` : palavra;
        if (linha && ctx.measureText(teste).width > largura) {
          linhas.push(linha);
          linha = palavra;
        } else {
          linha = teste;
        }
      }
      linhas.push(linha);
    }
    return linhas;
  }

  // ------------------------------------------------------------------ abas nativas

  function dadosFeiticos() {
    return AFRAME.components.grimorio?.PAGINAS ?? [];
  }

  function textoDano(feitico) {
    const dano = AFRAME.components['alvo-boneco']?.dano;
    if (!dano) return null;
    const formatar = conjuracao => {
      const d = dano(feitico, conjuracao) || {};
      if (d.erguer) return `suspende ${d.erguer} s`;
      const partes = [];
      if (d.imediato) partes.push(String(d.imediato));
      if (d.continuo) {
        partes.push(d.imediato ? `${d.continuo.total} em ${d.continuo.duracao} s`
          : `${d.continuo.total} em ${d.continuo.duracao} s`);
      }
      return partes.join(' + ');
    };
    const simples = formatar('simples');
    const completa = formatar('completa');
    if (!simples && !completa) return null;
    return {simples, completa};
  }

  const mapaControles = () => AFRAME.components['entrada-controles'].mapa;
  const NOMES_ACOES = {
    aparato: ['Aparato', 'desvio rápido'],
    protego: ['Protego', 'segure para erguer o escudo'],
    correr: ['Correr', 'liga e desliga a corrida'],
    menu: ['Abrir o menu', 'abre e fecha este painel']
  };

  // Tela da aba Controles em que cada ação recebe um novo botão (só no VR).
  function desenharConfiguracao(ui, c) {
    const painel = ui.painel;
    const mapa = mapaControles();
    const entrada = painel.entradaControles();
    const emCaptura = entrada?.captura?.acao;
    const imersivo = Boolean(painel.el.sceneEl.renderer?.xr?.isPresenting);
    ui.texto('Configurar botões', c.x, c.y + 6, {tamanho: 46, fonte: SERIFA, cor: CORES.destaque});
    ui.texto(imersivo ? 'Selecione uma ação e aperte o novo botão.' : 'A troca de botões é feita no visor, com os controles.',
      c.x, c.y + 72, {tamanho: 28, cor: CORES.suave, largura: c.w});
    mapa.ACOES.forEach((acao, i) => {
      const y = c.y + 128 + i * 104;
      const [titulo, detalhe] = NOMES_ACOES[acao];
      ui.linha(c.x, y, c.w);
      ui.texto(titulo, c.x, y + 14, {tamanho: 32, peso: 700, cor: CORES.acento});
      ui.texto(detalhe, c.x, y + 56, {tamanho: 25});
      ui.botao({id: `botao-${acao}`, x: c.x + c.w - 520, y: y + 14, w: 520, h: 80,
        rotulo: emCaptura === acao ? 'Aperte o botão desejado…' : mapa.nome(acao), tamanho: 32,
        ativo: emCaptura === acao, desabilitado: !imersivo,
        onClick: () => (emCaptura === acao ? entrada.cancelarCaptura() : entrada.capturar(acao))});
    });
    ui.linha(c.x, c.y + 544, c.w);
    ui.texto(painel.avisoControles ?? '', c.x, c.y + 558, {tamanho: 28, peso: 700, cor: CORES.acento, largura: c.w});
    ui.texto('O gatilho e o Grip são fixos. O clique no analógico direito sempre abre este painel.',
      c.x, c.y + 640, {tamanho: 25, cor: CORES.suave, largura: c.w});
    ui.botao({id: 'restaurar-controles', x: c.x, y: c.y + 704, w: 400, h: 80, rotulo: 'Restaurar padrão',
      onClick: () => {
        entrada?.cancelarCaptura();
        mapa.restaurar();
        painel.avisoControles = `Botões padrão restaurados.${painel.ressalvaControles()}`;
      }});
    ui.botao({id: 'voltar-controles', x: c.x + c.w - 300, y: c.y + 704, w: 300, h: 80, rotulo: 'Voltar',
      onClick: () => painel.fecharConfiguracao()});
  }

  const ABAS_NATIVAS = [
    {
      id: 'introducao', titulo: 'Introdução', ordem: 10,
      desenhar(ui, c) {
        let y = ui.texto('Bem-vindo ao campo de treino', c.x, c.y + 10,
          {tamanho: 50, fonte: SERIFA, cor: CORES.destaque, largura: c.w});
        y = ui.texto('Aqui você pratica os oito feitiços com gestos da varinha e a própria voz, ' +
          'contra um boneco de palha e os objetos espalhados pelo pátio.', c.x, y + 18,
        {tamanho: 30, largura: c.w - 40});
        const passos = [
          ['Desenhe', 'Segure o gatilho e trace o símbolo do feitiço no ar.'],
          ['Prepare', 'Solte o gatilho: a cor na ponta da varinha mostra o feitiço pronto.'],
          ['Fale', 'Diga o nome do feitiço para uma conjuração completa, mais forte.'],
          ['Lance', 'Aponte e aperte o Grip ou toque no gatilho.']
        ];
        y += 30;
        const larg = (c.w - 3 * 24) / 4;
        passos.forEach(([titulo, texto], i) => {
          const x = c.x + i * (larg + 24);
          ui.cartao(x, y, larg, 300);
          ui.texto(String(i + 1).padStart(2, '0'), x + 22, y + 20, {tamanho: 26, cor: CORES.acento, peso: 700});
          ui.texto(titulo, x + 22, y + 58, {tamanho: 36, fonte: SERIFA, cor: CORES.destaque});
          ui.texto(texto, x + 22, y + 112, {tamanho: 26, largura: larg - 44});
        });
        ui.texto('O grimório na outra mão mostra o traçado de cada feitiço. ' +
          `Abra este painel com ${mapaControles().frase('menu')} ou clicando o analógico direito.`,
        c.x, y + 330, {tamanho: 26, cor: CORES.suave, largura: c.w - 40});
      }
    },
    {
      id: 'controles', titulo: 'Controles', ordem: 20,
      aoAbrir(painel) { painel.fecharConfiguracao(); },
      aoFechar(painel) { painel.fecharConfiguracao(); },
      desenhar(ui, c) {
        if (ui.painel.configurando) {
          desenharConfiguracao(ui, c);
          return;
        }
        const mapa = mapaControles();
        const controle = ui.painel.controleVarinha();
        const ladoVarinha = controle?.handSelect?.value === 'left' ? 'esquerda' : 'direita';
        const ladoLivro = ladoVarinha === 'direita' ? 'esquerda' : 'direita';
        const colunas = [
          [`Varinha · ${ladoVarinha}`, [
            ['Gatilho segurado', 'desenha o feitiço'],
            ['Soltar o gatilho', 'prepara o feitiço'],
            ['Grip ou toque', 'lança o feitiço'],
            ['Gatilho no laço', 'prende e arrasta o alvo']
          ]],
          [`Grimório · ${ladoLivro}`, [
            ['Gatilho', 'avança a página'],
            ['Grip', 'volta a página'],
            ['Analógico direito', 'gira 30°; clique abre o painel'],
            ['Analógico esquerdo', 'anda']
          ]],
          ['Botões', [
            [mapa.nome('aparato'), 'Aparato: desvio rápido'],
            [`${mapa.nome('protego')} segurado`, 'Protego'],
            [mapa.nome('correr'), 'corre'],
            [mapa.nome('menu'), 'abre e fecha este painel']
          ]]
        ];
        const larg = (c.w - 60) / 3;
        colunas.forEach(([titulo, linhas], i) => {
          const x = c.x + i * (larg + 30);
          ui.texto(titulo, x, c.y + 6, {tamanho: 34, fonte: SERIFA, cor: CORES.destaque, largura: larg});
          let y = c.y + 62;
          for (const [acao, efeito] of linhas) {
            ui.linha(x, y, larg);
            ui.texto(acao, x, y + 12, {tamanho: 26, peso: 700, cor: CORES.acento, largura: larg});
            ui.texto(efeito, x, y + 48, {tamanho: 26, largura: larg});
            y += 92;
          }
        });
        ui.botao({id: 'configurar-controles', x: c.x, y: c.y + 460, w: 400, h: 76,
          rotulo: 'Configurar botões', onClick: () => ui.painel.abrirConfiguracao()});
        const yPainel = c.y + 560;
        ui.linha(c.x, yPainel, c.w);
        ui.texto('No painel: o gatilho aciona os botões e o Grip pega a janela para arrastá-la.',
          c.x, yPainel + 14, {tamanho: 26, cor: CORES.suave, largura: c.w});
        ui.texto('Varinha na mão', c.x, yPainel + 92, {tamanho: 28, peso: 700, cor: CORES.texto});
        const lado = controle?.handSelect?.value;
        ui.botao({x: c.x + 260, y: yPainel + 76, w: 220, h: 70, rotulo: 'Direita', ativo: lado === 'right',
          onClick: () => ui.painel.definirMao('right')});
        ui.botao({x: c.x + 500, y: yPainel + 76, w: 220, h: 70, rotulo: 'Esquerda', ativo: lado === 'left',
          onClick: () => ui.painel.definirMao('left')});
        // Painel de diagnóstico: mostra qualquer botão ou eixo dos controles (ensaios no Quest).
        const diagnostico = ui.painel.el.sceneEl.components['diagnostico-controles'];
        if (diagnostico) {
          ui.botao({id: 'diagnostico', x: c.x + c.w - 330, y: yPainel + 76, w: 330, h: 70,
            rotulo: diagnostico.data.ativo ? 'Diagnóstico: ligado' : 'Diagnóstico: desligado',
            ativo: diagnostico.data.ativo, tamanho: 26,
            onClick: () => diagnostico.alternar()});
        }
      }
    },
    {
      id: 'como-funciona', titulo: 'Como funciona', ordem: 30,
      desenhar(ui, c) {
        const blocos = [
          ['Gesto → feitiço', 'O jogo compara o traço da ponta da varinha com os oito símbolos do grimório. ' +
            'Um novo desenho substitui o feitiço preparado.'],
          ['Simples × completa', 'Só o gesto gera a conjuração simples. Falar o nome junto com o gesto, ' +
            'ou logo após o lançamento, fortalece a conjuração: mais dano e um bônus próprio. ' +
            'Sem voz, o feitiço nunca falha.'],
          ['Vida e dano', 'O boneco tem 250 pontos de vida e uma barra acima da cabeça. ' +
            'Ao zerar, cai e se recompõe em 3 s. Confringo e Crucio continuam causando dano por alguns segundos.'],
          ['Objetos', 'Caixotes (40), barris (60) e baldes (20) quebram e voltam em 10 s. ' +
            'Wingardium Leviosa os arremessa e Accio os puxa; o objeto lançado causa dano no boneco.']
        ];
        const larg = (c.w - 24) / 2;
        const alt = (c.h - 30) / 2;
        blocos.forEach(([titulo, texto], i) => {
          const x = c.x + (i % 2) * (larg + 24);
          const y = c.y + Math.floor(i / 2) * (alt + 24);
          ui.cartao(x, y, larg, alt);
          ui.texto(titulo, x + 26, y + 22, {tamanho: 36, fonte: SERIFA, cor: CORES.destaque, largura: larg - 52});
          ui.texto(texto, x + 26, y + 80, {tamanho: 26, largura: larg - 52});
        });
      }
    },
    {
      id: 'feiticos', titulo: '8 feitiços', ordem: 40,
      desenhar(ui, c) {
        const paginas = dadosFeiticos();
        if (!paginas.length) {
          ui.texto('Os feitiços aparecem quando o grimório carregar.', c.x, c.y, {tamanho: 28, cor: CORES.suave});
          return;
        }
        const painel = ui.painel;
        const atual = Math.min(painel.feiticoSelecionado ?? 0, paginas.length - 1);
        const colunas = 4;
        const larg = (c.w - (colunas - 1) * 14) / colunas;
        const alt = 112;
        paginas.forEach((p, i) => {
          const x = c.x + (i % colunas) * (larg + 14);
          const y = c.y + Math.floor(i / colunas) * (alt + 14);
          ui.botao({x, y, w: larg, h: alt, ativo: i === atual, onClick: () => {
            painel.feiticoSelecionado = i;
          }, desenharConteudo: (ctx, b) => {
            ctx.drawImage(painel.tracado(p), b.x + 10, b.y + 10, b.h - 20, b.h - 20);
            ui.texto(p.nome, b.x + b.h, b.y + b.h / 2 - 18,
              {tamanho: p.nome.length > 10 ? 23 : 27, cor: TINTA_FEITICO[p.feitico] ?? p.cor,
                fonte: SERIFA, largura: b.w - b.h - 8});
          }});
        });
        const p = paginas[atual];
        const y0 = c.y + 2 * (alt + 14) + 12;
        ui.cartao(c.x, y0, c.w, c.y + c.h - y0);
        const lado = c.y + c.h - y0 - 40;
        ctxFundoTracado(ui.ctx, c.x + 20, y0 + 20, lado);
        ui.ctx.drawImage(painel.tracado(p), c.x + 20, y0 + 20, lado, lado);
        const xt = c.x + lado + 56;
        const lt = c.w - lado - 80;
        let y = ui.texto(p.nome, xt, y0 + 22, {tamanho: 46, fonte: SERIFA,
          cor: TINTA_FEITICO[p.feitico] ?? p.cor, largura: lt});
        y = ui.texto(p.pronuncia, xt, y + 2, {tamanho: 26, cor: CORES.suave, italico: true, largura: lt});
        y = ui.texto(p.efeito, xt, y + 16, {tamanho: 27, largura: lt});
        y = ui.texto(p.instrucao || 'Desenhe com o gatilho, solte, aponte e aperte o Grip.', xt, y + 12,
          {tamanho: 23, cor: CORES.suave, largura: lt});
        const dano = textoDano(p.feitico);
        if (dano) {
          ui.texto(`Simples: ${dano.simples}   ·   Completa: ${dano.completa}`, xt, y + 16,
            {tamanho: 25, peso: 700, cor: CORES.acento, largura: lt});
        } else {
          ui.texto('Laço: não causa dano direto; o objeto lançado causa.', xt, y + 16,
            {tamanho: 25, peso: 700, cor: CORES.acento, largura: lt});
        }
      }
    },
    {id: 'microfone', titulo: 'Microfone', ordem: 50},
    {id: 'casa', titulo: 'Casa', ordem: 60}
  ];

  function ctxFundoTracado(ctx, x, y, lado) {
    ctx.fillStyle = '#efe2c2';
    ctx.beginPath();
    ctx.roundRect(x, y, lado, lado, 12);
    ctx.fill();
  }

  for (const aba of ABAS_NATIVAS) abasRegistradas.set(aba.id, aba);

  function registrarAba(aba) {
    if (!aba?.id) throw new Error('menu-painel: a aba precisa de id.');
    const anterior = abasRegistradas.get(aba.id);
    abasRegistradas.set(aba.id, {...anterior, ...aba});
    for (const el of document.querySelectorAll('[menu-painel]')) el.components['menu-painel']?.invalidar();
  }

  // ------------------------------------------------------------------ componente

  const DESVIO_OLHAR = THREE.MathUtils.degToRad(35);
  const ACOMODACAO = 1500; // ms

  AFRAME.registerComponent('menu-painel', {
    init() {
      this.canvas = document.createElement('canvas');
      this.canvas.width = TEX.w;
      this.canvas.height = TEX.h;
      this.ctx = this.canvas.getContext('2d');
      this.textura = new THREE.CanvasTexture(this.canvas);
      this.textura.colorSpace = THREE.SRGBColorSpace;
      this.textura.generateMipmaps = false;
      this.textura.minFilter = THREE.LinearFilter;
      this.textura.anisotropy = 4;
      this.mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(LARGURA, ALTURA),
        new THREE.MeshBasicMaterial({map: this.textura, fog: false, side: THREE.DoubleSide})
      );
      this.mesh.name = 'menu-painel';
      this.el.setObject3D('mesh', this.mesh);
      this.el.object3D.visible = false;

      this.modo = 'abas';
      this.abaAtiva = 'introducao';
      this.configurando = false;   // aba Controles: tela de troca de botões
      this.avisoControles = null;
      this.feiticoSelecionado = 0;
      this.regioes = [];
      this.sujo = true;
      this.ultimoDesenho = 0;
      this.hoverIds = '';
      this.tracados = new Map();
      this.maos = {
        left: this.criarPonteiro(),
        right: this.criarPonteiro()
      };
      this.arrasto = null;
      this.acompanhando = false; // painel inicial do VR: segue o olhar até ser arrastado ou fechado
      this.tempoAberto = 0;      // ms desde a abertura do painel inicial
      this.espacoXR = null;
      this.onResetXR = () => { this.reposicionar = true; };
      this.mouse = null;
      this.raycaster = new THREE.Raycaster();
      this.tmp = {
        origem: new THREE.Vector3(), direcao: new THREE.Vector3(), ponto: new THREE.Vector3(),
        cabeca: new THREE.Vector3(), quat: new THREE.Quaternion(), quatPai: new THREE.Quaternion(),
        mat: new THREE.Matrix4(), olhar: new THREE.Object3D()
      };

      // Durante a escolha da mão (primeiro uso no VR), o comando só abre o painel.
      this.onControleMenu = () => {
        if (this.modo === 'mao' && this.el.object3D.visible) return;
        if (this.modo === 'mao') this.abrir('mao');
        else this.alternar();
      };
      this.onControlesAlterados = () => this.invalidar();
      this.onCapturaControles = ({detail: {estado, acao, trocada}}) => {
        const mapa = mapaControles();
        const titulo = NOMES_ACOES[acao][0];
        if (estado === 'inicio') this.avisoControles = `${titulo}: aperte o botão desejado.`;
        else if (estado === 'fixo') this.avisoControles = 'O clique no analógico direito é fixo. Aperte outro botão.';
        else if (estado === 'cancelada') this.avisoControles = `${titulo} continua em ${mapa.nome(acao)}.`;
        else if (trocada) {
          this.avisoControles = `Botões trocados: ${titulo} em ${mapa.nome(acao)} e ` +
            `${NOMES_ACOES[trocada][0]} em ${mapa.nome(trocada)}.${this.ressalvaControles()}`;
        } else this.avisoControles = `${titulo} agora em ${mapa.nome(acao)}.${this.ressalvaControles()}`;
        this.invalidar();
      };
      this.onMouseDown = event => {
        if (event.button === 0) this.mouse = {x: event.clientX, y: event.clientY};
      };
      this.onMouseUp = event => {
        const inicio = this.mouse;
        this.mouse = null;
        if (event.button !== 0 || !inicio || !this.el.object3D.visible) return;
        if (Math.hypot(event.clientX - inicio.x, event.clientY - inicio.y) > 6) return;
        const hit = this.intersecaoMouse(event);
        if (hit) this.clicar(hit.uv, hit.point);
      };
      this.onMouseMove = event => {
        if (!this.el.object3D.visible || this.el.sceneEl.renderer?.xr?.isPresenting) return;
        const hit = this.intersecaoMouse(event);
        this.hoverMouse = hit ? this.uvParaPixel(hit.uv) : null;
        this.atualizarHover();
      };
      this.onExitVR = () => {
        this.arrasto = null;
        for (const mao of Object.values(this.maos)) mao.grupo.visible = false;
      };
    },

    play() {
      this.el.sceneEl.addEventListener('controle-menu', this.onControleMenu);
      this.el.sceneEl.addEventListener('controles-alterados', this.onControlesAlterados);
      this.el.sceneEl.addEventListener('controles-captura', this.onCapturaControles);
      const canvas = this.el.sceneEl.canvas;
      const ligar = () => {
        const alvo = this.el.sceneEl.canvas;
        alvo.addEventListener('mousedown', this.onMouseDown);
        alvo.addEventListener('mouseup', this.onMouseUp);
        alvo.addEventListener('mousemove', this.onMouseMove);
      };
      if (canvas) ligar();
      else this.el.sceneEl.addEventListener('render-target-loaded', ligar, {once: true});
      this.el.sceneEl.addEventListener('exit-vr', this.onExitVR);
    },

    pause() {
      this.el.sceneEl.removeEventListener('controle-menu', this.onControleMenu);
      this.el.sceneEl.removeEventListener('controles-alterados', this.onControlesAlterados);
      this.el.sceneEl.removeEventListener('controles-captura', this.onCapturaControles);
      const canvas = this.el.sceneEl.canvas;
      canvas?.removeEventListener('mousedown', this.onMouseDown);
      canvas?.removeEventListener('mouseup', this.onMouseUp);
      canvas?.removeEventListener('mousemove', this.onMouseMove);
      this.el.sceneEl.removeEventListener('exit-vr', this.onExitVR);
    },

    remove() {
      this.el.removeObject3D('mesh');
      this.textura.dispose();
      for (const mao of Object.values(this.maos)) {
        mao.grupo.parent?.remove(mao.grupo);
        mao.linha.geometry.dispose();
      }
    },

    // ---------------------------------------------------------------- API pública

    visivel() {
      return this.el.object3D.visible;
    },

    abrir(modo = 'abas') {
      const estavaVisivel = this.el.object3D.visible;
      this.modo = modo;
      if (!estavaVisivel) {
        this.posicionarDiante();
        this.el.object3D.visible = true;
        this.alternarPainelHTML(false);
        this.abas().find(a => a.id === this.abaAtiva)?.aoAbrir?.(this);
        this.el.sceneEl.emit('menu-aberto', {modo});
      }
      this.invalidar();
    },

    fechar() {
      if (!this.el.object3D.visible) return;
      this.el.object3D.visible = false;
      this.arrasto = null;
      this.acompanhando = false;
      for (const mao of Object.values(this.maos)) {
        mao.grupo.visible = false;
        mao.hit = mao.pixel = null;
        // Um botão ainda pressionado não conta como clique se o painel reabrir.
        mao.gatilho = mao.grip = true;
      }
      this.alternarPainelHTML(true);
      this.abas().find(a => a.id === this.abaAtiva)?.aoFechar?.(this);
      this.el.sceneEl.emit('menu-fechado');
    },

    // No computador, o painel HTML lateral sai da frente enquanto o painel 3D está aberto.
    alternarPainelHTML(mostrar) {
      if (this.el.sceneEl.renderer?.xr?.isPresenting) return;
      const aside = document.querySelector('aside');
      if (aside) aside.hidden = !mostrar;
    },

    alternar() {
      if (this.el.object3D.visible) this.fechar();
      else this.abrir('abas');
    },

    // Chamado por controle-varinha após a escolha da mão no primeiro uso.
    concluirEscolhaMao() {
      this.modo = 'abas';
      this.selecionarAba('introducao');
      // Evita que o gatilho ainda pressionado conte como clique.
      for (const mao of Object.values(this.maos)) mao.gatilho = mao.grip = true;
      this.el.sceneEl.emit('mao-escolhida', {}, false);
    },

    selecionarAba(id) {
      if (!abasRegistradas.has(id)) return;
      if (id !== this.abaAtiva) {
        abasRegistradas.get(this.abaAtiva)?.aoFechar?.(this);
        this.abaAtiva = id;
        if (this.el.object3D.visible) abasRegistradas.get(id)?.aoAbrir?.(this);
        this.el.sceneEl.emit('menu-aba', {id});
      }
      this.invalidar();
    },

    invalidar() {
      this.sujo = true;
    },

    controleVarinha() {
      return this.el.sceneEl.querySelector('[controle-varinha]')?.components['controle-varinha'];
    },

    entradaControles() {
      return this.el.sceneEl.components['entrada-controles'];
    },

    abrirConfiguracao() {
      this.configurando = true;
      this.avisoControles = null;
      this.invalidar();
    },

    fecharConfiguracao() {
      this.entradaControles()?.cancelarCaptura();
      this.configurando = false;
      this.invalidar();
    },

    ressalvaControles() {
      return mapaControles().salvo ? '' : ' Sem armazenamento no navegador: vale só até fechar a página.';
    },

    definirMao(lado) {
      const controle = this.controleVarinha();
      if (!controle) return;
      controle.handSelect.value = lado;
      // Aviso para quem desenha pela mão da varinha (tutorial e grimório); no VR o `change` não é
      // disparado, para não reposicionar a varinha de mesa.
      this.el.sceneEl.emit('mao-trocada', {lado}, false);
      if (this.el.sceneEl.renderer?.xr?.isPresenting) {
        controle.updateHand();
      } else {
        controle.handSelect.dispatchEvent(new Event('change'));
        this.abrir('abas');
      }
      this.invalidar();
    },

    abas() {
      return Array.from(abasRegistradas.values()).sort((a, b) => (a.ordem ?? 99) - (b.ordem ?? 99));
    },

    tracado(pagina) {
      if (!this.tracados.has(pagina.feitico)) {
        const desenhar = AFRAME.components.grimorio?.desenharTracado;
        const canvas = desenhar ? desenhar(pagina.pontos, pagina.cor) : document.createElement('canvas');
        this.tracados.set(pagina.feitico, canvas);
      }
      return this.tracados.get(pagina.feitico);
    },

    // ---------------------------------------------------------------- posicionamento

    cabecaMundo(alvo) {
      const head = this.el.sceneEl.camera?.el?.object3D ?? this.el.sceneEl.querySelector('#head')?.object3D;
      if (!head) return alvo.set(0, 1.6, 0);
      return head.getWorldPosition(alvo);
    },

    // Pose da cabeça informada pela sessão imersiva neste quadro; preenche tmp.cabeca e tmp.direcao no mundo.
    // Devolve false enquanto a cabeça não é rastreada (sem pose ou na altura do piso).
    poseCabecaXR() {
      const scene = this.el.sceneEl;
      const xr = scene.renderer?.xr;
      const space = xr?.isPresenting && xr.getReferenceSpace();
      const pose = space && scene.frame?.getViewerPose?.(space);
      if (!pose) return false;
      const {position: p, orientation: o} = pose.transform;
      if (!(p.y >= ALTURA_MINIMA_CABECA)) return false;
      const rig = this.el.object3D.parent;
      rig.updateMatrixWorld();
      const {cabeca, direcao, quat} = this.tmp;
      cabeca.set(p.x, p.y, p.z).applyMatrix4(rig.matrixWorld);
      direcao.set(0, 0, -1).applyQuaternion(quat.set(o.x, o.y, o.z, o.w)).transformDirection(rig.matrixWorld);
      return true;
    },

    posicionarDiante() {
      const {cabeca, direcao, ponto} = this.tmp;
      const imersivo = this.el.sceneEl.renderer?.xr?.isPresenting;
      if (!this.poseCabecaXR()) {
        this.cabecaMundo(cabeca);
        if (imersivo && cabeca.y < ALTURA_MINIMA_CABECA) cabeca.y = ALTURA_PADRAO_CABECA;
        const camera = this.el.sceneEl.camera;
        if (camera) camera.getWorldDirection(direcao);
        else direcao.set(0, 0, -1);
      }
      direcao.y = 0;
      if (direcao.lengthSq() < 1e-6) direcao.set(0, 0, -1);
      direcao.normalize();
      // No computador, o painel fica mais perto para ocupar a tela sem a varinha na frente.
      ponto.copy(cabeca).addScaledVector(direcao, imersivo ? DISTANCIA_ABERTURA : DISTANCIA_MESA);
      ponto.y = cabeca.y - (imersivo ? 0.1 : 0.02);
      this.definirPoseMundo(ponto, cabeca);
    },

    acompanharOlhar() {
      this.acompanhando = true;
      this.tempoAberto = 0;
    },

    // Painel inicial do VR: volta para diante do jogador quando o olhar se afasta, 1,5 s após abrir
    // (a orientação pode se acomodar no início da sessão). A recentralização vale para qualquer painel.
    manterDiante(xr, delta) {
      const espaco = xr.getReferenceSpace();
      if (espaco !== this.espacoXR) {
        this.espacoXR?.removeEventListener?.('reset', this.onResetXR);
        espaco?.addEventListener?.('reset', this.onResetXR);
        this.espacoXR = espaco;
      }
      if (!this.el.object3D.visible) this.reposicionar = false;
      if (!this.el.object3D.visible || this.arrasto) return;
      let mover = this.reposicionar;
      if (this.acompanhando) {
        const antes = this.tempoAberto;
        this.tempoAberto += Math.min(delta || 0, 100);
        if (antes < ACOMODACAO && this.tempoAberto >= ACOMODACAO) mover = true;
        if (!mover && this.poseCabecaXR()) {
          const {cabeca, direcao, ponto} = this.tmp;
          this.el.object3D.getWorldPosition(ponto).sub(cabeca);
          const desvio = Math.atan2(ponto.x, ponto.z) - Math.atan2(direcao.x, direcao.z);
          mover = Math.abs(Math.atan2(Math.sin(desvio), Math.cos(desvio))) > DESVIO_OLHAR ||
            Math.hypot(ponto.x, ponto.z) > DISTANCIA_ABERTURA + 0.6;
        }
      }
      if (!mover) return;
      this.reposicionar = false;
      this.posicionarDiante();
    },

    // Coloca o centro do painel em `centro` (mundo), com a face voltada para `olhar`.
    definirPoseMundo(centro, olhar) {
      const {olhar: aux, quatPai} = this.tmp;
      aux.position.copy(centro);
      aux.lookAt(olhar.x, centro.y + (olhar.y - centro.y) * 0.5, olhar.z);
      const obj = this.el.object3D;
      const pai = obj.parent;
      pai.updateMatrixWorld();
      obj.position.copy(pai.worldToLocal(centro.clone()));
      pai.getWorldQuaternion(quatPai).invert();
      obj.quaternion.copy(quatPai).multiply(aux.quaternion);
      obj.updateMatrixWorld();
    },

    // ---------------------------------------------------------------- entrada

    criarPonteiro() {
      const grupo = new THREE.Group();
      const geometria = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]);
      const linha = new THREE.Line(geometria, new THREE.LineBasicMaterial({color: '#fff1ac', transparent: true,
        opacity: 0.85, fog: false}));
      const ponto = new THREE.Mesh(new THREE.SphereGeometry(0.009, 12, 8),
        new THREE.MeshBasicMaterial({color: '#fff1ac', fog: false}));
      grupo.add(linha, ponto);
      grupo.visible = false;
      return {grupo, linha, ponto, gatilho: false, grip: false, hit: null, pixel: null};
    },

    uvParaPixel(uv) {
      return {x: uv.x * TEX.w, y: (1 - uv.y) * TEX.h};
    },

    intersecaoMouse(event) {
      const camera = this.el.sceneEl.camera;
      const canvas = this.el.sceneEl.canvas;
      if (!camera || !canvas) return null;
      const rect = canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1);
      this.raycaster.setFromCamera(ndc, camera);
      return this.raycaster.intersectObject(this.mesh, false)[0] ?? null;
    },

    regiaoEm(pixel) {
      if (!pixel) return null;
      for (let i = this.regioes.length - 1; i >= 0; i--) {
        const r = this.regioes[i];
        if (pixel.x >= r.x && pixel.x <= r.x + r.w && pixel.y >= r.y && pixel.y <= r.y + r.h) return r;
      }
      return null;
    },

    // `ponto` é o ponto tocado no mundo; o som da interface toca o clique ali.
    clicar(uv, ponto = null) {
      const regiao = this.regiaoEm(this.uvParaPixel(uv));
      if (!regiao?.onClick) return;
      regiao.onClick();
      this.el.emit('menu-clique', {id: regiao.id, ponto: ponto?.clone() ?? null}, true);
      this.invalidar();
    },

    atualizarHover() {
      const ids = [this.hoverMouse, this.maos.left.pixel, this.maos.right.pixel]
        .map(p => this.regiaoEm(p)?.id).filter(Boolean).sort().join('|');
      if (ids !== this.hoverIds) {
        this.hoverIds = ids;
        this.invalidar();
      }
    },

    tick(time, delta) {
      const scene = this.el.sceneEl;
      const xr = scene.renderer?.xr;
      if (xr?.isPresenting) this.manterDiante(xr, delta);
      if (this.el.object3D.visible && xr?.isPresenting) this.lerControles(xr);
      if (!this.el.object3D.visible) return;
      const aba = abasRegistradas.get(this.abaAtiva);
      const animada = typeof aba?.animada === 'function' ? aba.animada(this) : aba?.animada;
      if (this.sujo || (animada && time - this.ultimoDesenho > INTERVALO_ANIMACAO)) {
        this.desenhar();
        this.ultimoDesenho = time;
      }
    },

    lerControles(xr) {
      const scene = this.el.sceneEl;
      const space = xr.getReferenceSpace();
      const rig = this.el.object3D.parent;
      rig.updateMatrixWorld();
      const {origem, direcao, ponto, quat} = this.tmp;
      const fontes = Array.from(xr.getSession()?.inputSources ?? []).filter(isPhysicalController);
      for (const lado of ['left', 'right']) {
        const mao = this.maos[lado];
        const fonte = fontes.find(input => input.handedness === lado);
        const pose = fonte && space && scene.frame?.getPose(fonte.targetRaySpace, space);
        if (!pose) {
          mao.grupo.visible = false;
          mao.hit = mao.pixel = null;
          if (this.arrasto?.lado === lado) this.arrasto = null;
          continue;
        }
        if (!mao.grupo.parent) scene.object3D.add(mao.grupo);
        // A pose do controle está no espaço do rig (#player-rig).
        const {position: p, orientation: o} = pose.transform;
        origem.set(p.x, p.y, p.z).applyMatrix4(rig.matrixWorld);
        quat.set(o.x, o.y, o.z, o.w);
        direcao.set(0, 0, -1).applyQuaternion(quat).transformDirection(rig.matrixWorld);
        this.raycaster.set(origem, direcao);
        this.raycaster.far = 6;
        const hit = this.raycaster.intersectObject(this.mesh, false)[0] ?? null;
        mao.hit = hit;
        mao.pixel = hit?.uv ? this.uvParaPixel(hit.uv) : null;

        const botoes = fonte.gamepad?.mapping === 'xr-standard' ? fonte.gamepad.buttons : [];
        const gatilho = Boolean(botoes[BOTAO_GATILHO]?.pressed);
        const grip = Boolean(botoes[BOTAO_GRIP]?.pressed);
        if (this.modo === 'abas') {
          if (gatilho && !mao.gatilho && hit?.uv && !this.arrasto) this.clicar(hit.uv, hit.point);
          // O clique pode fechar o painel (✕): nenhum ponteiro volta a aparecer.
          if (!this.el.object3D.visible) return;
          if (grip && !mao.grip && hit && !this.arrasto) {
            this.acompanhando = false;
            this.arrasto = {lado, distancia: hit.distance, local: this.mesh.worldToLocal(hit.point.clone())};
          }
        }
        if (this.arrasto?.lado === lado) {
          if (!grip) {
            this.arrasto = null;
          } else {
            this.arrastar(origem, direcao);
          }
        }
        mao.gatilho = gatilho;
        mao.grip = grip;

        const comprimento = this.arrasto?.lado === lado ? this.arrasto.distancia : (hit ? hit.distance : 0.6);
        ponto.copy(direcao).multiplyScalar(comprimento).add(origem);
        const posicoes = mao.linha.geometry.attributes.position;
        posicoes.setXYZ(0, origem.x, origem.y, origem.z);
        posicoes.setXYZ(1, ponto.x, ponto.y, ponto.z);
        posicoes.needsUpdate = true;
        mao.linha.geometry.computeBoundingSphere();
        mao.ponto.position.copy(ponto);
        mao.ponto.visible = Boolean(hit) || this.arrasto?.lado === lado;
        mao.linha.material.opacity = hit ? 0.9 : 0.35;
        mao.grupo.visible = true;
      }
      this.atualizarHover();
    },

    // Mantém o ponto pego sob o raio, na distância original, e a face voltada para a cabeça.
    arrastar(origem, direcao) {
      const {cabeca, ponto} = this.tmp;
      const alvo = ponto.copy(direcao).multiplyScalar(this.arrasto.distancia).add(origem);
      this.cabecaMundo(cabeca);
      // A orientação depende do centro e o centro depende da orientação: poucas iterações
      // levam o ponto pego para baixo do raio (o erro cai a frações de milímetro).
      const centro = alvo.clone();
      const deslocamento = new THREE.Vector3();
      for (let i = 0; i < 4; i++) {
        this.definirPoseMundo(centro, cabeca);
        deslocamento.copy(this.arrasto.local).applyQuaternion(this.mesh.getWorldQuaternion(this.tmp.quat));
        centro.copy(alvo).sub(deslocamento);
      }
      this.definirPoseMundo(centro, cabeca);
    },

    // ---------------------------------------------------------------- desenho

    desenhar() {
      const ctx = this.ctx;
      this.sujo = false;
      this.regioes = [];
      ctx.save();
      ctx.clearRect(0, 0, TEX.w, TEX.h);
      ctx.fillStyle = CORES.fundo;
      ctx.fillRect(0, 0, TEX.w, TEX.h);
      ctx.strokeStyle = CORES.moldura;
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, TEX.w - 8, TEX.h - 8);

      // Cabeçalho: título, dica de arraste e fechar.
      ctx.fillStyle = CORES.moldura;
      ctx.fillRect(0, 0, TEX.w, 110);
      ctx.fillStyle = CORES.latao;
      ctx.fillRect(0, 106, TEX.w, 4);
      const ui = this.criarUI();
      ui.texto('Campo de treino', 34, 26, {tamanho: 46, fonte: SERIFA, cor: CORES.latao_claro});
      ui.texto(this.el.sceneEl.renderer?.xr?.isPresenting ? 'Segure o Grip sobre o painel para movê-lo'
        : 'M abre ou fecha o painel', 420, 42, {tamanho: 26, cor: '#d8cfb8'});
      ui.botao({id: 'fechar', x: TEX.w - 128, y: 17, w: 96, h: 76, rotulo: '✕', tamanho: 40, escuro: true,
        onClick: () => this.fechar()});

      if (this.modo === 'mao') {
        this.desenharEscolhaMao(ui);
      } else {
        this.desenharAbas(ui);
      }
      ctx.restore();
      this.textura.needsUpdate = true;
    },

    desenharEscolhaMao(ui) {
      const c = {x: 120, y: 200, w: TEX.w - 240};
      let y = ui.texto('Qual mão segura a varinha?', c.x, c.y, {tamanho: 64, fonte: SERIFA, cor: CORES.destaque,
        largura: c.w});
      y = ui.texto('Aperte o gatilho do controle dessa mão.', c.x, y + 30, {tamanho: 40, largura: c.w});
      ui.texto('A outra mão segura o grimório com os traçados dos feitiços. ' +
        `Depois, ${mapaControles().frase('menu')} (ou o clique no analógico direito) abre este painel.`, c.x, y + 40,
      {tamanho: 30, cor: CORES.suave, largura: c.w});
    },

    desenharAbas(ui) {
      const abas = this.abas();
      abas.forEach((aba, i) => {
        ui.botao({id: `aba-${aba.id}`, x: ABA.x, y: ABA.y + i * (ABA.h + ABA.gap), w: ABA.w, h: ABA.h,
          rotulo: aba.titulo, ativo: aba.id === this.abaAtiva, alinhamento: 'left', tamanho: 32, fonte: SERIFA,
          onClick: () => this.selecionarAba(aba.id)});
      });
      const aba = abasRegistradas.get(this.abaAtiva);
      const ctx = ui.ctx;
      ctx.save();
      ctx.beginPath();
      ctx.rect(CAIXA.x, CAIXA.y, CAIXA.w, CAIXA.h);
      ctx.clip();
      if (aba?.desenhar) {
        try {
          aba.desenhar(ui, {...CAIXA});
        } catch (erro) {
          console.error('menu-painel: falha ao desenhar a aba', aba.id, erro);
          ui.texto('Não foi possível mostrar esta aba.', CAIXA.x, CAIXA.y, {tamanho: 28, cor: CORES.perigo});
        }
      } else {
        ui.texto(aba?.titulo ?? '', CAIXA.x, CAIXA.y + 10, {tamanho: 44, fonte: SERIFA, cor: CORES.destaque});
        ui.texto('Esta aba está em preparação.', CAIXA.x, CAIXA.y + 80, {tamanho: 28, cor: CORES.suave});
      }
      ctx.restore();
    },

    criarUI() {
      const painel = this;
      const ctx = this.ctx;
      const hover = new Set(this.hoverIds.split('|').filter(Boolean));
      let contador = 0;
      return {
        ctx, painel, cores: CORES, fontes: {serifa: SERIFA, sans: SANS},
        invalidar: () => painel.invalidar(),
        // Escreve texto com quebra de linha; devolve o y abaixo da última linha.
        texto(texto, x, y, op = {}) {
          const tamanho = op.tamanho ?? 26;
          ctx.font = `${op.italico ? 'italic ' : ''}${op.peso ?? 400} ${tamanho}px ${op.fonte ?? SANS}`;
          ctx.fillStyle = op.cor ?? CORES.texto;
          ctx.textAlign = op.alinhamento ?? 'left';
          ctx.textBaseline = 'top';
          const entrelinha = op.entrelinha ?? Math.round(tamanho * 1.3);
          const linhas = op.largura ? quebrarLinhas(ctx, texto, op.largura) : String(texto).split('\n');
          linhas.forEach((linha, i) => ctx.fillText(linha, x, y + i * entrelinha));
          return y + linhas.length * entrelinha;
        },
        linha(x, y, w, cor = CORES.borda) {
          ctx.fillStyle = cor;
          ctx.fillRect(x, y, w, 2);
        },
        // Medidor horizontal de 0 a 1; a cor segue as faixas de CORES.nivel.
        barra(x, y, w, h, valor, op = {}) {
          const v = Math.max(0, Math.min(1, Number(valor) || 0));
          const cores = op.cores ?? CORES.nivel;
          ctx.fillStyle = CORES.campo;
          ctx.beginPath();
          ctx.roundRect(x, y, w, h, h / 2);
          ctx.fill();
          ctx.strokeStyle = CORES.borda;
          ctx.lineWidth = 2;
          ctx.stroke();
          if (v > 0) {
            ctx.fillStyle = v < 0.6 ? cores[0] : v < 0.85 ? cores[1] : cores[2];
            ctx.beginPath();
            ctx.roundRect(x + 3, y + 3, Math.max(h - 6, (w - 6) * v), h - 6, (h - 6) / 2);
            ctx.fill();
          }
        },
        cartao(x, y, w, h, cor = CORES.cartao) {
          ctx.fillStyle = cor;
          ctx.beginPath();
          ctx.roundRect(x, y, w, h, 14);
          ctx.fill();
        },
        // Botão com área de toque; `desenharConteudo(ctx, caixa)` substitui o rótulo.
        botao(op) {
          const id = op.id ?? `b${contador++}`;
          const caixa = {x: op.x, y: op.y, w: op.w, h: op.h};
          const realce = hover.has(id);
          if (op.escuro) {
            ctx.fillStyle = realce ? '#2c4a45' : CORES.moldura;
          } else {
            ctx.fillStyle = op.ativo ? CORES.fundo : realce ? CORES.realce : CORES.abaInativa;
          }
          ctx.beginPath();
          ctx.roundRect(caixa.x, caixa.y, caixa.w, caixa.h, 12);
          ctx.fill();
          ctx.lineWidth = op.ativo || realce ? 4 : 2;
          ctx.strokeStyle = op.escuro ? (realce ? CORES.latao_claro : CORES.latao)
            : op.ativo ? CORES.texto : realce ? CORES.latao : CORES.borda;
          ctx.stroke();
          if (op.desenharConteudo) {
            op.desenharConteudo(ctx, caixa);
          } else if (op.rotulo != null) {
            const tamanho = op.tamanho ?? 28;
            ctx.font = `${op.ativo ? 700 : op.peso ?? 600} ${tamanho}px ${op.fonte ?? SANS}`;
            ctx.fillStyle = op.escuro ? CORES.latao_claro : op.desabilitado ? '#9a8664'
              : op.ativo ? CORES.texto : CORES.abaTexto;
            ctx.textBaseline = 'middle';
            if (op.alinhamento === 'left') {
              ctx.textAlign = 'left';
              ctx.fillText(op.rotulo, caixa.x + 26, caixa.y + caixa.h / 2);
            } else {
              ctx.textAlign = 'center';
              ctx.fillText(op.rotulo, caixa.x + caixa.w / 2, caixa.y + caixa.h / 2);
            }
          }
          if (!op.desabilitado) painel.regioes.push({id, ...caixa, onClick: op.onClick});
          return caixa;
        }
      };
    }
  });

  Object.assign(AFRAME.components['menu-painel'], {registrarAba, CORES, TEX});
})();
