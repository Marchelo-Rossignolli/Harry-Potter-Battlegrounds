/**
 * Componente A-Frame: efeitos-feiticos
 * Gerencia a carga luminosa e o badge diegético na ponta da varinha (#wand-tip / #aim-ray),
 * além do disparo de projéteis e feixes contínuos no espaço 3D (100% independentes de #head
 * e congelados na pose exata do disparo) e da detecção de impacto contra os alvos: o boneco
 * (#training-dummy) e qualquer elemento com a classe `alvo-feitico`.
 *
 * Feitiços:
 * - levioso (#8b3dff): projétil roxo rápido com rastro de partículas.
 * - bombarda (#ff3b1f + #ffe066 + #66f2ff): projétil ígneo com faíscas; na completa, onda de choque
 *   que também atinge os alvos no raio da tabela de dano.
 * - crucio (#2be84a): feixe verde contínuo (~2s) com espinhos e raios laterais verdes.
 * - expelliarmus (#e6192e): raio vermelho contínuo crepitante até o alvo.
 * - confringo (#ff7b00 + #d90467 + #fff6cc): bola de fogo; no acerto, deixa o alvo `queimando`.
 * - diffindo (#2563eb + #f0f7ff + #0f2466): lâmina em meia-lua na orientação do corte
 *   (`feitico-disparado` com `corte: {angulo, inicio, fim}`, ângulo em graus no plano da vista,
 *   0 = horizontal, positivo no sentido anti-horário; sem ela, 35°). Emite `feitico-corte` ao
 *   atingir algo. `feitico-orientado` {feitico: 'diffindo', corte} mostra a prévia do corte na ponta.
 * - accio e wingardium-leviosa: agem sobre objetos e ficam com os componentes dos objetos;
 *   aqui só há o clarão na ponta.
 * - glacius (#bfefff) e depulso (#e879f9): PROVISÓRIOS. Projétil simples (núcleo e halo); a reação
 *   (congelar e empurrar para longe) fica com alvo-boneco e objeto-lancavel. O visual final é do Design.
 *
 * Disparo: cada `feitico-disparado` traz `disparo` (inteiro único por disparo, do traçado; na
 * falta dele, um número local). O ID acompanha o efeito (`item.disparo`), o `feitico-acerto`, a
 * área da Bombarda e o `feitico-corte`. A confirmação tardia da voz promove só o disparo com o
 * mesmo ID (`disparoPromovido`), nunca um acerto de outro disparo do mesmo feitiço.
 *
 * Impacto: todo acerto num alvo desenha o efeito no ponto atingido (`spawnTargetImpact`), na cor do
 * feitiço, inclusive a puxada do Accio e o objeto arremessado pelo Wingardium. Nos alvos com
 * `alvo-boneco`, Bombarda e Confringo ficam com o desenho desse componente; o Diffindo soma os dois.
 *
 * Modelos: `ModelosEfeito` carrega uma vez o GLB de efeito de cada feitiço listado em
 * ARQUIVOS_MODELO, clona a peça a cada impacto e a anima por código; sem o arquivo, ou se ele
 * falhar, fica o efeito procedural. O alvo-boneco usa o mesmo ponto (`.modelos`).
 *
 * Conjuração: cada efeito ativo pode receber `conjuracao` ('simples' | 'completa'), preenchida
 * pelo reforço de voz. A simples é menor e mais discreta; a completa é maior e ganha camadas
 * extras. A ponta da varinha passa à completa quando chega `feitico-voz` confirmado antes do disparo.
 */
(function () {
  const DEFAULT_AIM_COLOR = '#fff1ac';
  const MAX_RAY_DISTANCE = 14.0;
  // Feixe contínuo: segue a ponta só se o disparo saiu dela (até esta distância, em metros).
  const SEGUIR_PONTA_MAX = 0.3;
  const EIXO_FEIXE = new THREE.Vector3(0, 0, -1);
  const ANGULO_CORTE_PADRAO = THREE.MathUtils.degToRad(35);
  const RAIO_BOMBARDA_PADRAO = 1.5;
  const UP = new THREE.Vector3(0, 1, 0);
  // Explosões que o próprio alvo-boneco desenha no alvo. O rasgo do Diffindo é fino demais à distância e soma o impacto.
  const IMPACTO_DO_BONECO = new Set(['bombarda', 'confringo']);

  const SPELL_META = {
    levioso: {
      id: 'levioso',
      label: 'LEVIOSO',
      color: '#8b3dff',
      accent: '#d6b3ff',
      type: 'projectile',
      speed: 14.0,
      maxLifetime: 1.3
    },
    bombarda: {
      id: 'bombarda',
      label: 'BOMBARDA',
      color: '#ff3b1f',
      accent: '#ffe066',
      cyan: '#66f2ff',
      type: 'projectile',
      speed: 12.5,
      maxLifetime: 1.4
    },
    crucio: {
      id: 'crucio',
      label: 'CRUCIO',
      color: '#2be84a',
      accent: '#9effb0',
      type: 'beam',
      duration: 2.0
    },
    expelliarmus: {
      id: 'expelliarmus',
      label: 'EXPELLIARMUS',
      color: '#e6192e',
      accent: '#ff8592',
      type: 'beam',
      duration: 0.95
    },
    confringo: {
      id: 'confringo',
      label: 'CONFRINGO',
      color: '#ff7b00',
      accent: '#d90467',
      core: '#fff6cc',
      type: 'projectile',
      speed: 11.5,
      maxLifetime: 1.5
    },
    diffindo: {
      id: 'diffindo',
      label: 'DIFFINDO',
      color: '#2563eb',
      accent: '#f0f7ff',
      edge: '#0f2466',
      type: 'projectile',
      speed: 17.0,
      maxLifetime: 1.1
    },
    accio: {
      id: 'accio',
      label: 'ACCIO',
      color: '#ffb703',
      accent: '#ffe08a',
      type: 'objeto'
    },
    'wingardium-leviosa': {
      id: 'wingardium-leviosa',
      label: 'WINGARDIUM LEVIOSA',
      color: '#38d9f5',
      accent: '#e6fbff',
      type: 'objeto'
    },
    // PROVISÓRIO: cores e velocidades provisórias até o visual definitivo de Glacius e Depulso.
    glacius: {
      id: 'glacius',
      label: 'GLACIUS',
      color: '#bfefff',
      accent: '#ffffff',
      type: 'projectile',
      speed: 12.0,
      maxLifetime: 1.4,
      provisorio: true
    },
    depulso: {
      id: 'depulso',
      label: 'DEPULSO',
      color: '#e879f9',
      accent: '#fbe7ff',
      type: 'projectile',
      speed: 15.0,
      maxLifetime: 1.2,
      provisorio: true
    }
  };

  // Escala do corpo de cada efeito por conjuração (simples, completa).
  const ESCALA_CONJURACAO = {
    padrao: { simples: 0.8, completa: 1.15 },
    diffindo: { simples: 0.6, completa: 1.5 }
  };

  const TEXTURAS = {
    brasa: 'assets/textures/efeitos/brasa-confringo.png',
    corte: 'assets/textures/efeitos/corte-diffindo.png'
  };

  /**
   * Modelos de efeito (GLB) por feitiço. Cada arquivo é pedido uma única vez; cada uso clona uma peça
   * e a anima por código (escala, giro, pulso e opacidade no tempo). Enquanto o arquivo não chega,
   * se ele faltar ou se falhar, `instanciar` devolve null e quem chama desenha o efeito procedural.
   *
   * Peças (nós com estes nomes): `projetil` (corpo em voo, cauda para +Z), `feixe` (feixe contínuo
   * de (0, 0, 0) a (0, 0, -1), esticado em Z até o alvo), `impacto` (estouro no
   * ponto atingido, em alvos e no cenário; filhos opcionais `nucleo` e `coroa` animados à parte),
   * `chama` (fogo preso ao alvo pelo `queimando`, base no pivô e ponta em +Y), `brasa` (fagulha
   * que sobe) e `marca` (o que fica no alvo: o rasgo do Diffindo, a marca do Crucio). `<peça>-completa`,
   * se existir, soma-se à peça na conjuração completa. Um arquivo sem nenhum desses nomes vale
   * inteiro como `impacto`. Uma peça ausente deixa só aquela parte no desenho procedural.
   * Eixos: a origem do objeto é o centro do impacto (a posição dele na cena do Blender é
   * ignorada), +Y para cima e -Z no sentido em que o feitiço viaja; o jogador vê a face +Z. O
   * corte do Diffindo corre ao longo de X, com 1 m de comprimento.
   * Materiais: viram MeshBasicMaterial (sem luz) com a cor de Emission, ou a Base Color sem ela,
   * mantendo cor por vértice e textura. Ação do Blender com o nome da peça toca junto.
   *
   * Só entram em ARQUIVOS_MODELO os arquivos que já existem: um arquivo ausente gera erro 404 na
   * página. `registrar(feitico, url)` troca o arquivo de um feitiço em tempo de execução.
   */
  const ARQUIVOS_MODELO = {
    confringo: 'assets/models/efeito-confringo.glb',
    diffindo: 'assets/models/efeito-diffindo.glb',
    crucio: 'assets/models/efeito-crucio.glb'
  };

  const PECAS_MODELO = ['projetil', 'feixe', 'impacto', 'chama', 'brasa', 'marca'];

  // Animação de cada peça, em segundos. `de`/`ate`: escala inicial e final (número ou [x, y, z]),
  // multiplicadas pela escala de quem chama; `crescer`: tempo de `de` até `ate`; `entrada` e
  // `saida`: tempos de aparecer e de sumir; `giro`: rad/s em X, Y e Z locais; `pulso`:
  // {amplitude, frequencia} na escala; `velocidade`: m/s em [x, y, z] no espaço do pai; `laco`:
  // dura até `encerrar()`; `aditivo`: mistura somada; `filhos`: {nome: {crescer, de, ate, saida,
  // duracao, velocidade, mover, giro}} para nós internos da peça, com escala, posição, giro e
  // opacidade próprios no mesmo relógio (velocidade no espaço da peça, durante `mover` segundos).
  // Sem `duracao`, o filho dura o mesmo que a peça.
  // Perfil-base de cada peça, antes do perfil do feitiço: o projétil vive enquanto voa.
  const PERFIL_PECA = {
    projetil: { laco: true, crescer: 0, de: 1, ate: 1, entrada: 0, saida: 0 },
    feixe: { laco: true, crescer: 0, de: 1, ate: 1, entrada: 0.05, saida: 0 }
  };
  const PERFIL_MODELO_PADRAO = {
    duracao: 0.6, crescer: 0.2, de: 0.3, ate: 1, entrada: 0.04, saida: 0.3,
    giro: null, pulso: null, velocidade: null, laco: false, aditivo: false, filhos: null
  };
  const PERFIS_MODELO = {
    confringo: {
      projetil: { laco: true, crescer: 0, de: 1, ate: 1, entrada: 0, saida: 0, giro: [0, 0, 5] },
      // O núcleo se expande em 0,08 s e a coroa se dispersa até 0,35 s desde o acerto.
      impacto: {
        duracao: 0.35, crescer: 0, de: 1, ate: 1, entrada: 0, saida: 0.1,
        filhos: {
          nucleo: { crescer: 0.08, de: 0.2, ate: 1, saida: 0.2 },
          coroa: { crescer: 0.35, de: 0.4, ate: 1.3, saida: 0.2 }
        }
      },
      chama: { laco: true, crescer: 0.25, de: 0.3, ate: 1, entrada: 0.1, saida: 0.5, pulso: { amplitude: 0.12, frequencia: 2.3 } },
      brasa: { duracao: 0.9, crescer: 0.9, de: 1, ate: 0.4, entrada: 0.05, saida: 0.4, giro: [3, 4, 0], velocidade: [0, 0.7, 0] }
    },
    diffindo: {
      // As três lascas partem da mesma origem e se dispersam em 0,2 s ao longo do corte (X) e um
      // pouco para quem lançou (+Z).
      impacto: {
        // Golpe seco: as lascas começam a sumir ainda em movimento (0,15 s) e acabam em 0,28 s.
        duracao: 0.28, crescer: 0.06, de: 0.5, ate: 1, entrada: 0, saida: 0.13,
        filhos: {
          'lasca-1': { mover: 0.2, velocidade: [-1.6, 0.5, 0.6], giro: [0, 0, 9] },
          'lasca-2': { mover: 0.2, velocidade: [1.5, -0.4, 0.7], giro: [0, 0, -10] },
          'lasca-3': { mover: 0.2, velocidade: [0.4, 1.3, 0.5], giro: [6, 0, 0] }
        }
      },
      marca: { duracao: 4, crescer: 0.12, de: [0.05, 1, 1], ate: 1, saida: 1 }
    },
    crucio: {
      // Os dois filamentos giram em sentidos opostos em torno de Z, sem soltar as pontas.
      feixe: { filhos: { 'filamento-1': { giro: [0, 0, 6] }, 'filamento-2': { giro: [0, 0, -6] } } },
      // A forquilha (alcance de 0,12 a 0,18 m no arquivo) expande até ~0,35 m e dissipa em ~0,2 s.
      impacto: { duracao: 0.22, crescer: 0.08, de: 0.7, ate: 2, entrada: 0, saida: 0.12 },
      // Contrai com espasmos; os espinhos somem em 2 s e os arcos pulsam até o fim do dano
      // (o alvo-boneco encerra a peça e ajusta `fator` a cada parcela). Peito aberto em +Z.
      marca: {
        laco: true, crescer: 0.15, de: 1.25, ate: 1, entrada: 0.08, saida: 0.6, pulso: { amplitude: 0.07, frequencia: 5 },
        filhos: { 'espinhos-1': { duracao: 2, saida: 0.3 }, 'espinhos-2': { duracao: 2, saida: 0.3 } }
      }
    }
  };

  function escalaVetor(valor) {
    return Array.isArray(valor) ? new THREE.Vector3(valor[0], valor[1], valor[2])
      : valor && valor.isVector3 ? valor.clone() : new THREE.Vector3(1, 1, 1).multiplyScalar(valor ?? 1);
  }

  function materialSemLuz(m) {
    if (!m || m.isMeshBasicMaterial) return m;
    const emissivo = m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b) > 0.01;
    const basico = new THREE.MeshBasicMaterial({
      name: m.name,
      color: emissivo ? m.emissive.clone() : (m.color ? m.color.clone() : new THREE.Color(1, 1, 1)),
      map: (emissivo ? m.emissiveMap : m.map) || m.map || null,
      vertexColors: !!m.vertexColors,
      transparent: !!m.transparent,
      opacity: m.opacity ?? 1,
      alphaTest: m.alphaTest || 0,
      side: THREE.DoubleSide
    });
    m.dispose();
    return basico;
  }

  /** Moldes das peças: geometria e textura compartilhadas pelos clones; material sem luz. */
  function prepararPecas(registro, gltf) {
    const cena = gltf.scene || gltf.scenes?.[0];
    const pecas = {};
    const nomes = PECAS_MODELO.flatMap(p => [p, p + '-completa']);
    for (const nome of nomes) {
      const no = cena.getObjectByName(nome);
      if (no) pecas[nome] = no;
    }
    if (!Object.keys(pecas).length) pecas.impacto = cena;
    for (const [nome, no] of Object.entries(pecas)) {
      if (no.parent) no.parent.remove(no);
      no.position.set(0, 0, 0);
      no.traverse(n => {
        if (n.geometry) n.geometry.userData.shared = true;
        if (!n.material) return;
        const lista = (Array.isArray(n.material) ? n.material : [n.material]).map(materialSemLuz);
        lista.forEach(mat => { if (mat.map) mat.map.userData.shared = true; });
        n.material = Array.isArray(n.material) ? lista : lista[0];
      });
      no.name = nome;
      registro.pecas[nome] = no;
    }
    registro.clipes = gltf.animations || [];
  }

  /** Um clone em cena: anima por `atualizar(dt)` (falso quando acaba) e sai com `remover()`. */
  function criarInstancia(registro, feitico, peca, opcoes) {
    const perfil = { ...PERFIL_MODELO_PADRAO, ...(PERFIL_PECA[peca] || {}), ...(PERFIS_MODELO[feitico]?.[peca] || {}), ...(opcoes.perfil || {}) };
    const raiz = new THREE.Group();
    raiz.name = `efeito-modelo-${feitico}-${peca}`;
    if (opcoes.posicao) raiz.position.copy(opcoes.posicao);
    if (opcoes.quaternion) raiz.quaternion.copy(opcoes.quaternion);
    const corpos = [];
    const materiais = [];
    const mixers = [];
    const filhos = [];
    const filhoDoMaterial = new Map();
    let duracao = perfil.duracao;
    for (const nome of opcoes.completa ? [peca, peca + '-completa'] : [peca]) {
      const molde = registro.pecas[nome];
      if (!molde) continue;
      const corpo = molde.clone(true);
      corpo.traverse(n => {
        if (!n.material) return;
        const lista = (Array.isArray(n.material) ? n.material : [n.material]).map(m => {
          const c = m.clone();
          c.userData = { opacidade: m.opacity ?? 1 };
          c.transparent = true;
          c.depthWrite = false;
          if (perfil.aditivo) c.blending = THREE.AdditiveBlending;
          materiais.push(c);
          return c;
        });
        n.material = Array.isArray(n.material) ? lista : lista[0];
      });
      const clipe = registro.clipes.find(c => c.name === nome || c.name === nome + 'Action');
      if (clipe) {
        const mixer = new THREE.AnimationMixer(corpo);
        const acao = mixer.clipAction(clipe);
        acao.setLoop(perfil.laco ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
        acao.clampWhenFinished = true;
        acao.play();
        mixer.update(0); // liga as trilhas aos nós antes da troca de nome abaixo
        mixers.push(mixer);
        if (!perfil.laco) duracao = Math.max(duracao, clipe.duration);
      }
      for (const [nomeFilho, cfg] of Object.entries(perfil.filhos || {})) {
        const no = corpo.getObjectByName(nomeFilho);
        if (!no) continue;
        const filho = { nome: nomeFilho, no, cfg: { ...PERFIL_MODELO_PADRAO, duracao: perfil.laco ? Infinity : duracao, ...cfg }, escala: no.scale.clone(), de: escalaVetor(cfg.de ?? 1), ate: escalaVetor(cfg.ate ?? 1) };
        filhos.push(filho);
        no.traverse(n => {
          if (n.material) (Array.isArray(n.material) ? n.material : [n.material]).forEach(m => filhoDoMaterial.set(m, filho));
        });
      }
      // Os raios dos feitiços ignoram malhas com esse nome.
      corpo.traverse(n => { if (n.isMesh) n.name = 'spell-ignore-raycast'; });
      corpos.push({ corpo, escala: corpo.scale.clone() });
      raiz.add(corpo);
    }
    const de = escalaVetor(perfil.de);
    const ate = escalaVetor(perfil.ate);
    const atual = new THREE.Vector3();
    const instancia = {
      feitico, peca, raiz, perfil, tempo: 0, fator: 1, fim: null,
      // Nós internos animados à parte (`filhos` do perfil), pelo nome no arquivo.
      nos: Object.fromEntries(filhos.map(f => [f.nome, f.no])),
      escala: escalaVetor(opcoes.escala),
      /** Avança `dt` segundos; devolve false quando a peça terminou. */
      atualizar(dt) {
        this.tempo += dt;
        const t = this.tempo;
        mixers.forEach(m => m.update(dt));
        const k = perfil.crescer > 0 ? easeOut(Math.min(1, t / perfil.crescer)) : 1;
        atual.lerpVectors(de, ate, k).multiply(this.escala);
        if (perfil.pulso) atual.multiplyScalar(1 + perfil.pulso.amplitude * Math.sin(t * Math.PI * 2 * perfil.pulso.frequencia));
        for (const c of corpos) {
          c.corpo.scale.copy(c.escala).multiply(atual);
          if (perfil.giro) {
            c.corpo.rotation.x += perfil.giro[0] * dt;
            c.corpo.rotation.y += perfil.giro[1] * dt;
            c.corpo.rotation.z += perfil.giro[2] * dt;
          }
        }
        if (perfil.velocidade) {
          raiz.position.x += perfil.velocidade[0] * dt;
          raiz.position.y += perfil.velocidade[1] * dt;
          raiz.position.z += perfil.velocidade[2] * dt;
        }
        const fimEm = perfil.laco ? (this.fim === null ? Infinity : this.fim + perfil.saida) : duracao;
        const entrada = perfil.entrada > 0 ? Math.min(1, t / perfil.entrada) : 1;
        const saida = perfil.saida > 0 ? Math.min(1, Math.max(0, (fimEm - t) / perfil.saida)) : (t < fimEm ? 1 : 0);
        const opacidade = entrada * saida * this.fator;
        for (const f of filhos) {
          const c = f.cfg;
          const kf = c.crescer > 0 ? easeOut(Math.min(1, t / c.crescer)) : 1;
          f.no.scale.copy(f.escala).multiply(atual.copy(f.de).lerp(f.ate, kf));
          if (c.velocidade && t - dt < (c.mover ?? Infinity)) {
            f.no.position.x += c.velocidade[0] * dt;
            f.no.position.y += c.velocidade[1] * dt;
            f.no.position.z += c.velocidade[2] * dt;
          }
          if (c.giro) {
            f.no.rotation.x += c.giro[0] * dt;
            f.no.rotation.y += c.giro[1] * dt;
            f.no.rotation.z += c.giro[2] * dt;
          }
          const fimFilho = Math.min(c.duracao, fimEm);
          f.opacidade = c.saida > 0 ? Math.min(1, Math.max(0, (fimFilho - t) / c.saida)) : (t < fimFilho ? 1 : 0);
        }
        for (const m of materiais) m.opacity = m.userData.opacidade * opacidade * (filhoDoMaterial.get(m)?.opacidade ?? 1);
        return t < fimEm;
      },
      /** Peça em laço: começa a sumir agora. */
      encerrar() { if (this.fim === null) this.fim = this.tempo; },
      remover() {
        if (raiz.parent) raiz.parent.remove(raiz);
        materiais.forEach(m => m.dispose());
        mixers.forEach(m => m.stopAllAction());
      }
    };
    instancia.atualizar(0);
    opcoes.pai.add(raiz);
    return instancia;
  }

  const ModelosEfeito = {
    arquivos: ARQUIVOS_MODELO,
    perfis: PERFIS_MODELO,
    registros: {},

    /** Pede o arquivo do feitiço uma vez e devolve o registro (`carregando`, `pronto` ou `falhou`). */
    carregar(feitico, url = ARQUIVOS_MODELO[feitico]) {
      if (!url) return null;
      const existente = this.registros[feitico];
      if (existente && existente.url === url) return existente;
      const registro = { url, estado: 'carregando', pecas: {}, clipes: [] };
      this.registros[feitico] = registro;
      if (!THREE.GLTFLoader) {
        registro.estado = 'falhou';
        return registro;
      }
      new THREE.GLTFLoader().load(url, gltf => {
        if (this.registros[feitico] !== registro) return;
        try {
          prepararPecas(registro, gltf);
          registro.estado = 'pronto';
        } catch (erro) {
          registro.estado = 'falhou';
          console.warn(`efeitos-feiticos: modelo de ${feitico} inválido (${url})`, erro);
        }
      }, undefined, () => {
        registro.estado = 'falhou';
        console.warn(`efeitos-feiticos: modelo de ${feitico} não carregou (${url}); fica o efeito procedural`);
      });
      return registro;
    },

    carregarTodos() {
      for (const feitico of Object.keys(ARQUIVOS_MODELO)) this.carregar(feitico);
    },

    /** Troca o arquivo de um feitiço (null volta ao efeito procedural). */
    registrar(feitico, url) {
      if (url) ARQUIVOS_MODELO[feitico] = url;
      else delete ARQUIVOS_MODELO[feitico];
      delete this.registros[feitico];
      return url ? this.carregar(feitico, url) : null;
    },

    pronto(feitico, peca = 'impacto') {
      const registro = this.registros[feitico];
      return registro?.estado === 'pronto' && !!registro.pecas[peca];
    },

    /**
     * Clona a peça em `opcoes.pai` ({pai, posicao, quaternion, escala, completa, perfil}) e devolve
     * a instância, ou null sem o modelo pronto. Quem chama guarda a instância e a atualiza no tick.
     */
    instanciar(feitico, peca, opcoes) {
      if (!opcoes?.pai || !this.pronto(feitico, peca)) return null;
      return criarInstancia(this.registros[feitico], feitico, peca, opcoes);
    },

    /** Atualiza uma lista de instâncias e retira as que terminaram. */
    animar(lista, dt) {
      for (let i = lista.length - 1; i >= 0; i--) {
        if (!lista[i].atualizar(dt)) {
          lista[i].remover();
          lista.splice(i, 1);
        }
      }
    },

    /** Quaternion de uma peça cujo -Z segue `direcao` (sentido do feitiço), com +Y o mais perto de cima. */
    orientacao(direcao) {
      const frente = direcao.clone().normalize();
      const cima = Math.abs(frente.y) > 0.99 ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 1, 0);
      // lookAt de Matrix4 aponta +Z do alvo para o olho: aqui, de `direcao` de volta à origem.
      const m = new THREE.Matrix4().lookAt(new THREE.Vector3(), frente, cima);
      return new THREE.Quaternion().setFromRotationMatrix(m);
    }
  };

  function normalizeSpellKey(raw) {
    if (!raw) return null;
    const s = String(raw).trim().toLowerCase();
    if (s === 'ascendio') return 'levioso';
    if (s === 'wingardium') return 'wingardium-leviosa';
    return SPELL_META[s] ? s : null;
  }

  function tipoConjuracao(conjuracao) {
    return conjuracao === 'completa' ? 'completa' : 'simples';
  }

  function toVector3(vecLike, fallback) {
    const out = new THREE.Vector3();
    if (!vecLike) {
      if (fallback) out.copy(fallback);
      return out;
    }
    if (typeof vecLike.x === 'number' && typeof vecLike.y === 'number' && typeof vecLike.z === 'number') {
      out.set(vecLike.x, vecLike.y, vecLike.z);
      return out;
    }
    if (Array.isArray(vecLike) && vecLike.length >= 3) {
      out.set(Number(vecLike[0]) || 0, Number(vecLike[1]) || 0, Number(vecLike[2]) || 0);
      return out;
    }
    if (fallback) out.copy(fallback);
    return out;
  }

  function plain(v) {
    return { x: v.x, y: v.y, z: v.z };
  }

  /**
   * Base voltada para a mira: X horizontal à direita de quem lança, Y para cima e -Z na direção
   * do disparo. Girar em Z por um ângulo positivo gira no sentido anti-horário visto pelo jogador.
   */
  function baseDaMira(direcao) {
    const frente = direcao.clone().normalize();
    const direita = new THREE.Vector3().crossVectors(frente, UP);
    if (direita.lengthSq() < 1e-6) direita.set(1, 0, 0);
    direita.normalize();
    const cima = new THREE.Vector3().crossVectors(direita, frente).normalize();
    const matriz = new THREE.Matrix4().makeBasis(direita, cima, frente.clone().negate());
    return { direita, cima, frente, quaternion: new THREE.Quaternion().setFromRotationMatrix(matriz) };
  }

  /**
   * Ângulo do corte, em radianos para uso interno: do campo `angulo` (graus, contrato do traçado)
   * ou, na falta dele, do traço `inicio` → `fim` projetado na mira.
   */
  function anguloDoCorte(corte, direcao) {
    if (corte && typeof corte.angulo === 'number' && Number.isFinite(corte.angulo)) {
      return THREE.MathUtils.degToRad(corte.angulo);
    }
    if (corte && corte.inicio && corte.fim) {
      const traco = toVector3(corte.fim).sub(toVector3(corte.inicio));
      const base = baseDaMira(direcao);
      const x = traco.dot(base.direita);
      const y = traco.dot(base.cima);
      if (x * x + y * y > 1e-6) return Math.atan2(y, x);
    }
    return ANGULO_CORTE_PADRAO;
  }

  /**
   * Libera geometrias e materiais de um grupo Three.js descartado,
   * preservando apenas geometrias compartilhadas marcadas com userData.shared = true.
   */
  function disposeObject3D(root) {
    if (!root) return;
    root.traverse(node => {
      if (node.geometry && !node.geometry.userData?.shared) {
        node.geometry.dispose();
      }
      if (node.material) {
        if (Array.isArray(node.material)) {
          node.material.forEach(m => {
            if (m && !m.userData?.shared) m.dispose();
          });
        } else if (!node.material.userData?.shared) {
          node.material.dispose();
        }
      }
    });
  }

  /** Meia-lua ao longo de X (-0,5 a 0,5), com a barriga para +Y. */
  function criarGeometriaMeiaLua(espessura) {
    const forma = new THREE.Shape();
    forma.moveTo(-0.5, 0);
    forma.quadraticCurveTo(0, 0.42, 0.5, 0);
    forma.quadraticCurveTo(0, 0.42 - espessura, -0.5, 0);
    return new THREE.ShapeGeometry(forma, 16);
  }

  AFRAME.registerComponent('efeitos-feiticos', {
    schema: {
      wandTipSelector: { type: 'string', default: '#wand-tip' },
      aimRaySelector: { type: 'string', default: '#aim-ray' },
      dummySelector: { type: 'string', default: '#training-dummy' },
      // Alvos que recebem `feitico-acerto`, além do boneco.
      targetSelector: { type: 'string', default: '.alvo-feitico' },
      // Elementos sólidos que interrompem feitiços que erram o boneco.
      obstacleSelector: { type: 'string', default: '#field-bounds, .obstaculo-feitico' },
      // Prazo, a partir da explosão, em que a voz ainda promove a Bombarda à onda de choque.
      janelaPromocao: { type: 'number', default: 2 }
    },

    init() {
      this.sceneEl = this.el.sceneEl || this.el;
      this.activeProjectiles = [];
      this.activeBeams = [];
      this.transientBursts = [];
      this.efeitosModelo = [];
      this.primedSpell = null;
      this.chargeTime = 0;
      this.tipConjuracao = 'simples';
      this.vozPendente = null;
      this.relogio = 0;
      this.ultimaBombarda = null;
      this.contadorDisparos = 0;
      this.ultimoDisparo = {};
      this.disparoAtual = null;

      this.effectsRoot = new THREE.Group();
      this.effectsRoot.name = 'spell-effects-root';
      this.sceneEl.object3D.add(this.effectsRoot);

      this.raycaster = new THREE.Raycaster();
      this._tmpOrigin = new THREE.Vector3();
      this._tmpDir = new THREE.Vector3();
      this._tmpQuat = new THREE.Quaternion();

      // Geometrias reutilizáveis (shared) para evitar alocação/descarte repetitivo na GPU do Quest
      this.sharedGeos = {
        muzzlePart: new THREE.OctahedronGeometry(0.012, 0),
        levCore: new THREE.SphereGeometry(0.055, 14, 14),
        levStreak: new THREE.CylinderGeometry(0.018, 0.062, 0.65, 12),
        levDot: new THREE.SphereGeometry(0.016, 8, 8),
        bomBody: new THREE.CylinderGeometry(0.032, 0.048, 0.58, 12),
        bomTip: new THREE.SphereGeometry(0.07, 14, 14),
        bomSpark: new THREE.ConeGeometry(0.018, 0.09, 6),
        cruThorn: new THREE.ConeGeometry(0.022, 0.24, 5),
        expJag: new THREE.OctahedronGeometry(0.042, 0),
        expRing1: new THREE.RingGeometry(0.11, 0.16, 24),
        expRing2: new THREE.RingGeometry(0.04, 0.08, 20),
        impactShock: new THREE.SphereGeometry(0.5, 18, 12),
        conCore: new THREE.SphereGeometry(0.05, 14, 14),
        conFlame: new THREE.ConeGeometry(0.035, 0.22, 7),
        plano: new THREE.PlaneGeometry(1, 1),
        meiaLua: criarGeometriaMeiaLua(0.2),
        fioMeiaLua: criarGeometriaMeiaLua(0.05),
        choqueAnel: new THREE.RingGeometry(0.42, 0.5, 40)
      };
      this.sharedGeos.levStreak.rotateX(Math.PI / 2);
      this.sharedGeos.bomBody.rotateX(Math.PI / 2);
      this.sharedGeos.conFlame.rotateX(Math.PI / 2);
      Object.values(this.sharedGeos).forEach(g => {
        g.userData = { shared: true };
      });

      this.carregarTexturas();
      ModelosEfeito.carregarTodos();

      this.onSpellRecognized = this.onSpellRecognized.bind(this);
      this.onSpellCancelled = this.onSpellCancelled.bind(this);
      this.onSpellFailed = this.onSpellFailed.bind(this);
      this.onSpellFired = this.onSpellFired.bind(this);
      this.onVoz = this.onVoz.bind(this);
      this.onConjuracao = this.onConjuracao.bind(this);
      this.onOrientado = this.onOrientado.bind(this);
      this.onLacoPuxada = this.onLacoPuxada.bind(this);
      this.onObjetoImpacto = this.onObjetoImpacto.bind(this);

      this.setupTipChargeVisuals();
      this.anguloPrevia = null;

      this.sceneEl.addEventListener('feitico-reconhecido', this.onSpellRecognized);
      this.sceneEl.addEventListener('feitico-cancelado', this.onSpellCancelled);
      this.sceneEl.addEventListener('feitico-falhou', this.onSpellFailed);
      this.sceneEl.addEventListener('feitico-disparado', this.onSpellFired);
      this.sceneEl.addEventListener('feitico-voz', this.onVoz);
      this.sceneEl.addEventListener('feitico-conjuracao', this.onConjuracao);
      this.sceneEl.addEventListener('feitico-orientado', this.onOrientado);
      this.sceneEl.addEventListener('laco-puxada', this.onLacoPuxada);
      this.sceneEl.addEventListener('objeto-impacto', this.onObjetoImpacto);

      // Atualiza a origem dos feixes logo antes do desenho do quadro, depois que locomoção e
      // controle da varinha já moveram `#player-rig` e `#wand-hand` no tick.
      const cena3D = this.sceneEl.object3D;
      this.prevBeforeRender = cena3D.onBeforeRender;
      this.onSceneBeforeRender = (...args) => {
        if (this.prevBeforeRender) this.prevBeforeRender.apply(cena3D, args);
        this.atualizarOrigemFeixes();
      };
      cena3D.onBeforeRender = this.onSceneBeforeRender;
    },

    remove() {
      const cena3D = this.sceneEl.object3D;
      if (cena3D && cena3D.onBeforeRender === this.onSceneBeforeRender) {
        cena3D.onBeforeRender = this.prevBeforeRender || (() => {});
      }
      this.sceneEl.removeEventListener('feitico-reconhecido', this.onSpellRecognized);
      this.sceneEl.removeEventListener('feitico-cancelado', this.onSpellCancelled);
      this.sceneEl.removeEventListener('feitico-falhou', this.onSpellFailed);
      this.sceneEl.removeEventListener('feitico-disparado', this.onSpellFired);
      this.sceneEl.removeEventListener('feitico-voz', this.onVoz);
      this.sceneEl.removeEventListener('feitico-conjuracao', this.onConjuracao);
      this.sceneEl.removeEventListener('feitico-orientado', this.onOrientado);
      this.sceneEl.removeEventListener('laco-puxada', this.onLacoPuxada);
      this.sceneEl.removeEventListener('objeto-impacto', this.onObjetoImpacto);

      this.clearTipCharge();
      if (this.tipChargeGroup) {
        if (this.tipChargeGroup.parent) this.tipChargeGroup.parent.remove(this.tipChargeGroup);
        disposeObject3D(this.tipChargeGroup);
      }
      if (this.badgeEl && this.badgeEl.parentNode) {
        this.badgeEl.parentNode.removeChild(this.badgeEl);
      }
      (this.activeBeams || []).forEach(beam => {
        beam.modelo?.remover();
        if (beam.group?.parent) beam.group.parent.remove(beam.group);
        disposeObject3D(beam.group);
      });
      this.activeBeams = [];
      (this.efeitosModelo || []).forEach(instancia => instancia.remover());
      this.efeitosModelo = [];
      if (this.effectsRoot) {
        if (this.effectsRoot.parent) this.effectsRoot.parent.remove(this.effectsRoot);
        disposeObject3D(this.effectsRoot);
      }
      if (this.sharedGeos) {
        Object.values(this.sharedGeos).forEach(g => g.dispose());
      }
      Object.values(this.texturas || {}).forEach(t => t.textura?.dispose());
    },

    /** Texturas do Design. Uma textura ausente deixa o efeito na versão procedural. */
    carregarTexturas() {
      const loader = new THREE.TextureLoader();
      this.texturas = {};
      for (const [nome, url] of Object.entries(TEXTURAS)) {
        const registro = { pronta: false, textura: null };
        registro.textura = loader.load(url, () => { registro.pronta = true; }, undefined, () => {});
        registro.textura.colorSpace = THREE.SRGBColorSpace;
        this.texturas[nome] = registro;
      }
    },

    /** Textura carregada pelo nome (`brasa`, `corte`), ou null enquanto não estiver disponível. */
    textura(nome) {
      const registro = this.texturas?.[nome];
      return registro?.pronta ? registro.textura : null;
    },

    getWandTipEl() {
      if (!this.wandTipEl || !this.wandTipEl.isConnected) {
        this.wandTipEl = this.sceneEl.querySelector(this.data.wandTipSelector);
      }
      return this.wandTipEl;
    },

    getAimRayEl() {
      if (!this.aimRayEl || !this.aimRayEl.isConnected) {
        this.aimRayEl = this.sceneEl.querySelector(this.data.aimRaySelector);
      }
      return this.aimRayEl;
    },

    getDummyEl() {
      if (!this.dummyEl || !this.dummyEl.isConnected) {
        this.dummyEl = this.sceneEl.querySelector(this.data.dummySelector);
      }
      return this.dummyEl;
    },

    /** Boneco e demais elementos com a classe de alvo, sem repetição. */
    getTargets() {
      const alvos = new Set();
      const dummy = this.getDummyEl();
      if (dummy) alvos.add(dummy);
      this.sceneEl.querySelectorAll(this.data.targetSelector).forEach(el => alvos.add(el));
      return [...alvos].filter(el => el.object3D && el.object3D.visible !== false);
    },

    setupTipChargeVisuals() {
      const tipEl = this.getWandTipEl();
      this.tipChargeGroup = new THREE.Group();
      this.tipChargeGroup.name = 'wand-tip-charge';
      this.tipChargeGroup.visible = false;

      // Núcleo brilhante na ponta da varinha (raio 0,024 m; 0,045 m na completa)
      const coreGeo = new THREE.SphereGeometry(0.024, 16, 16);
      this.tipCoreMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        depthTest: true
      });
      this.tipCoreMesh = new THREE.Mesh(coreGeo, this.tipCoreMat);
      this.tipCoreMesh.renderOrder = 1;
      this.tipChargeGroup.add(this.tipCoreMesh);

      // Halo externo pulsante
      const haloGeo = new THREE.SphereGeometry(0.045, 16, 16);
      this.tipHaloMat = new THREE.MeshBasicMaterial({
        color: 0x8b3dff,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        depthWrite: false,
        depthTest: true
      });
      this.tipHaloMesh = new THREE.Mesh(haloGeo, this.tipHaloMat);
      this.tipHaloMesh.renderOrder = 0;
      this.tipChargeGroup.add(this.tipHaloMesh);

      // Anel orbital na ponta
      const ringGeo = new THREE.TorusGeometry(0.048, 0.004, 8, 24);
      this.tipRingMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
        depthTest: true
      });
      this.tipRingMesh = new THREE.Mesh(ringGeo, this.tipRingMat);
      this.tipRingMesh.renderOrder = 1;
      this.tipChargeGroup.add(this.tipRingMesh);

      // Partículas orbitando a ponta
      this.tipParticles = [];
      const partGeo = new THREE.OctahedronGeometry(0.009, 0);
      partGeo.userData = { shared: true };
      this.sharedGeos.tipPart = partGeo;
      for (let i = 0; i < 8; i++) {
        const pMat = new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
          depthTest: true
        });
        const pMesh = new THREE.Mesh(partGeo, pMat);
        pMesh.renderOrder = 1;
        const angle = (i / 8) * Math.PI * 2;
        this.tipParticles.push({
          mesh: pMesh,
          mat: pMat,
          baseAngle: angle,
          radius: 0.038 + (i % 2) * 0.012,
          speed: 3.5 + (i % 3) * 0.8,
          zOffset: ((i % 3) - 1) * 0.015
        });
        this.tipChargeGroup.add(pMesh);
      }

      if (tipEl && tipEl.object3D) {
        tipEl.object3D.add(this.tipChargeGroup);
      }

      // Badge diegético sutil acima da ponta da varinha
      if (tipEl) {
        let badge = tipEl.querySelector('#wand-spell-badge');
        if (!badge) {
          badge = document.createElement('a-entity');
          badge.setAttribute('id', 'wand-spell-badge');
          badge.setAttribute('position', '0 0.075 0.04');
          badge.setAttribute('visible', 'false');

          const bg = document.createElement('a-plane');
          bg.setAttribute('width', '0.22');
          bg.setAttribute('height', '0.052');
          bg.setAttribute('material', 'shader: flat; color: #162423; opacity: 0.86; transparent: true; depthWrite: false; fog: false; side: double');
          badge.appendChild(bg);

          const border = document.createElement('a-plane');
          border.setAttribute('class', 'badge-border');
          border.setAttribute('width', '0.228');
          border.setAttribute('height', '0.058');
          border.setAttribute('position', '0 0 -0.002');
          border.setAttribute('material', 'shader: flat; color: #fff1ac; opacity: 0.7; transparent: true; depthWrite: false; fog: false; side: double');
          badge.appendChild(border);

          const txt = document.createElement('a-text');
          txt.setAttribute('class', 'badge-label');
          txt.setAttribute('value', '');
          txt.setAttribute('align', 'center');
          txt.setAttribute('color', '#f8f4e6');
          txt.setAttribute('width', '0.52');
          txt.setAttribute('position', '0 0 0.003');
          badge.appendChild(txt);

          tipEl.appendChild(badge);
        }
        this.badgeEl = badge;
        this.badgeLabelEl = badge.querySelector('.badge-label');
        this.badgeBorderEl = badge.querySelector('.badge-border');
      }
    },

    ensureTipAttached() {
      const tipEl = this.getWandTipEl();
      if (tipEl && tipEl.object3D && this.tipChargeGroup && this.tipChargeGroup.parent !== tipEl.object3D) {
        tipEl.object3D.add(this.tipChargeGroup);
      }
    },

    /**
     * Ponta da varinha por conjuração. Simples: esfera pequena e estável. Completa: núcleo maior e
     * branco, halo e anel pulsantes e faíscas na cor do feitiço.
     */
    setTipConjuracao(tipo) {
      this.tipConjuracao = tipoConjuracao(tipo);
      const completa = this.tipConjuracao === 'completa';
      const accent = this.primedSpell?.accent || '#ffffff';
      this.tipCoreMat.color.set(completa ? '#ffffff' : accent);
      this.tipHaloMesh.visible = completa;
      this.tipRingMesh.visible = completa;
      this.tipParticles.forEach(p => { p.mesh.visible = completa; });
      this.tipCoreMesh.scale.setScalar(completa ? 1.85 : 1.04);
    },

    setAimRayColor(colorStr) {
      const aimRay = this.getAimRayEl();
      if (!aimRay) return;
      aimRay.setAttribute('line', 'color', colorStr || DEFAULT_AIM_COLOR);
    },

    onSpellRecognized(event) {
      const detail = event?.detail || {};
      const key = normalizeSpellKey(detail.feitico);
      const meta = key ? SPELL_META[key] : null;
      const color = detail.cor || (meta ? meta.color : '#8b3dff');
      const accent = meta ? meta.accent : '#ffffff';
      const label = meta ? meta.label : String(detail.feitico || 'FEITICO').toUpperCase();

      this.ensureTipAttached();
      if (key !== 'diffindo') this.esconderPrevia();
      this.primedSpell = {
        key: key || String(detail.feitico || 'levioso').toLowerCase(),
        color,
        accent,
        label,
        confianca: detail.confianca ?? 1
      };
      this.chargeTime = 0;

      // Configura cores da carga na ponta
      this.tipCoreMat.color.set(accent);
      this.tipHaloMat.color.set(color);
      this.tipRingMat.color.set(color);
      this.tipParticles.forEach((p, idx) => {
        if (key === 'bombarda') {
          const palette = [meta.color, meta.accent, meta.cyan];
          p.mat.color.set(palette[idx % palette.length]);
        } else {
          p.mat.color.set(idx % 2 === 0 ? color : accent);
        }
      });
      this.setTipConjuracao(this.vozPendente && this.vozPendente === this.primedSpell.key ? 'completa' : 'simples');

      this.tipChargeGroup.visible = true;
      this.setAimRayColor(color);

      if (this.badgeEl) {
        if (this.badgeLabelEl) {
          this.badgeLabelEl.setAttribute('value', label);
          this.badgeLabelEl.setAttribute('color', accent);
        }
        if (this.badgeBorderEl) {
          this.badgeBorderEl.setAttribute('material', 'color', color);
        }
        this.badgeEl.setAttribute('visible', 'true');
        this.badgeEl.object3D.visible = true;
      }
    },

    /**
     * Voz reconhecida. Antes do disparo, a ponta passa à completa; depois do disparo, um pulso de
     * expansão na ponta confirma a promoção do feitiço lançado.
     */
    onVoz(event) {
      const detail = event?.detail || {};
      if (!detail.confirmado) return;
      const key = normalizeSpellKey(detail.feitico) || detail.feitico;
      if (detail.depoisDoDisparo) {
        const meta = SPELL_META[key];
        this.spawnTipPulse(meta ? meta.color : '#ffd76a');
        return;
      }
      this.vozPendente = key;
      if (this.primedSpell && this.primedSpell.key === key) {
        this.setTipConjuracao('completa');
        this.spawnTipPulse(this.primedSpell.color);
      }
    },

    onSpellCancelled() {
      this.vozPendente = null;
      this.clearTipCharge();
    },

    onSpellFailed() {
      this.vozPendente = null;
      this.clearTipCharge();
      const tipPose = this.getWandTipWorldRay();
      this.spawnMuzzleBurst(tipPose.origin, '#ff4d4d', '#ff9999', 6, 0.25);
    },

    clearTipCharge() {
      this.primedSpell = null;
      this.esconderPrevia();
      if (this.tipChargeGroup) {
        this.tipChargeGroup.visible = false;
      }
      if (this.badgeEl) {
        this.badgeEl.setAttribute('visible', 'false');
        if (this.badgeEl.object3D) this.badgeEl.object3D.visible = false;
      }
      this.setAimRayColor(DEFAULT_AIM_COLOR);
    },

    /**
     * Prévia do corte do Diffindo: ao fim do traço reto, uma meia-lua pequena à frente da ponta da
     * varinha, já na orientação do corte, até o disparo ou o cancelamento.
     */
    onOrientado(event) {
      const detail = event?.detail || {};
      if (normalizeSpellKey(detail.feitico) !== 'diffindo') return;
      const { direction } = this.getWandTipWorldRay();
      this.anguloPrevia = anguloDoCorte(detail.corte, direction);
      if (!this.previaCorte) this.criarPrevia();
      this.previaCorte.lamina.rotation.z = this.anguloPrevia;
      this.previaCorte.grupo.visible = true;
      this.previaCorte.tempo = 0;
      this.atualizarPrevia(0);
    },

    criarPrevia() {
      const meta = SPELL_META.diffindo;
      const grupo = new THREE.Group();
      grupo.name = 'previa-corte-diffindo';
      grupo.visible = false;
      const lamina = new THREE.Group();
      grupo.add(lamina);
      const tamanho = 0.22;
      const materiais = [];
      const camada = (geo, cor, s, z, opacidade) => {
        const mat = this.material({ color: cor, opacity: opacidade, depthWrite: false, side: THREE.DoubleSide });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.name = 'spell-ignore-raycast';
        mesh.scale.set(tamanho * s, tamanho * s, 1);
        mesh.position.set(0, -tamanho * 0.12, z);
        lamina.add(mesh);
        materiais.push({ mat, base: opacidade });
      };
      const textura = this.textura('corte');
      if (textura) {
        const plano = new THREE.Mesh(this.sharedGeos.plano, this.material({ map: textura, depthWrite: false, side: THREE.DoubleSide }));
        plano.name = 'spell-ignore-raycast';
        plano.scale.setScalar(tamanho);
        lamina.add(plano);
        materiais.push({ mat: plano.material, base: 1 });
      } else {
        camada(this.sharedGeos.meiaLua, meta.edge, 1.1, -0.001, 0.8);
        camada(this.sharedGeos.meiaLua, meta.color, 1, 0, 0.85);
        camada(this.sharedGeos.fioMeiaLua, meta.accent, 0.92, 0.001, 1);
      }
      // Fio reto ao longo do corte, para ler a orientação mesmo de lado.
      const fio = new THREE.Mesh(this.sharedGeos.plano, this.material({ color: meta.accent, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
      fio.name = 'spell-ignore-raycast';
      fio.scale.set(tamanho * 1.5, 0.004, 1);
      lamina.add(fio);
      materiais.push({ mat: fio.material, base: 0.9 });
      this.effectsRoot.add(grupo);
      this.previaCorte = { grupo, lamina, materiais, tempo: 0 };
    },

    atualizarPrevia(dt) {
      const previa = this.previaCorte;
      if (!previa || !previa.grupo.visible) return;
      previa.tempo += dt;
      const { origin, direction } = this.getWandTipWorldRay();
      previa.grupo.position.copy(origin).addScaledVector(direction, 0.24);
      previa.grupo.quaternion.copy(baseDaMira(direction).quaternion);
      const brilho = 0.8 + 0.2 * Math.sin(previa.tempo * 8);
      for (const m of previa.materiais) m.mat.opacity = m.base * brilho;
      previa.lamina.scale.setScalar(Math.min(1, 0.4 + previa.tempo * 6));
    },

    esconderPrevia() {
      this.anguloPrevia = null;
      if (this.previaCorte) this.previaCorte.grupo.visible = false;
    },

    getWandTipWorldRay() {
      const tipEl = this.getWandTipEl();
      const origin = new THREE.Vector3(0, 1.15, -0.75);
      const direction = new THREE.Vector3(0, 0, -1);

      if (tipEl && tipEl.object3D) {
        tipEl.object3D.updateMatrixWorld(true);
        tipEl.object3D.getWorldPosition(origin);
        tipEl.object3D.getWorldQuaternion(this._tmpQuat);
        direction.set(0, 0, -1).applyQuaternion(this._tmpQuat).normalize();
      }
      return { origin, direction };
    },

    /** Malhas de um alvo que contam para a colisão (sem efeitos visuais). */
    meshesOf(el) {
      const meshes = [];
      el.object3D.updateMatrixWorld(true);
      el.object3D.traverseVisible(node => {
        if (node.isMesh && node.name !== 'spell-ignore-raycast') meshes.push(node);
      });
      return meshes;
    },

    /**
     * Testa interseção do raio (origin, direction) contra os alvos: o boneco e os elementos com a
     * classe de alvo. Usa THREE.Raycaster nas malhas; o cilindro delimitador só substitui a malha
     * do boneco enquanto o modelo não estiver carregado. Devolve o alvo mais próximo em `alvoEl`.
     */
    testTargetHit(origin, direction, maxDistance = MAX_RAY_DISTANCE) {
      const miss = { hit: false, distance: maxDistance, point: origin.clone().addScaledVector(direction, maxDistance), alvoEl: null };
      const meshes = [];
      const donos = new Map();
      for (const el of this.getTargets()) {
        for (const mesh of this.meshesOf(el)) {
          meshes.push(mesh);
          donos.set(mesh, el);
        }
      }

      let melhor = null;
      if (meshes.length > 0) {
        this.raycaster.set(origin, direction);
        this.raycaster.near = 0.01;
        this.raycaster.far = maxDistance;
        const hit = this.raycaster.intersectObjects(meshes, false)[0];
        if (hit) {
          melhor = {
            hit: true,
            distance: hit.distance,
            point: hit.point.clone(),
            normal: hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : direction.clone().negate(),
            alvoEl: donos.get(hit.object)
          };
        }
      }

      // Com o modelo carregado, a malha é a referência: um disparo que a contorna erra.
      const dummyEl = this.getDummyEl();
      if (dummyEl && dummyEl.object3D && !dummyEl.getObject3D('mesh')) {
        const cilindro = this.testDummyCylinder(dummyEl, origin, direction, melhor ? melhor.distance : maxDistance);
        if (cilindro) melhor = cilindro;
      }
      return melhor || miss;
    },

    /** Compatibilidade: acerto no boneco ou em outro alvo. */
    testDummyHit(origin, direction, maxDistance = MAX_RAY_DISTANCE) {
      return this.testTargetHit(origin, direction, maxDistance);
    },

    /** Volume cilíndrico auxiliar do boneco enquanto a malha não estiver disponível (raio 0,56 m, altura 1,85 m). */
    testDummyCylinder(dummyEl, origin, direction, maxDistance) {
      dummyEl.object3D.updateMatrixWorld(true);
      const dummyPos = new THREE.Vector3();
      dummyEl.object3D.getWorldPosition(dummyPos);
      const cylRadius = 0.56;
      const minY = dummyPos.y - 0.05;
      const maxY = dummyPos.y + 1.85;

      const ox = origin.x - dummyPos.x;
      const oz = origin.z - dummyPos.z;
      const dx = direction.x;
      const dz = direction.z;

      const a = dx * dx + dz * dz;
      if (a <= 1e-6) return null;
      const b = 2 * (ox * dx + oz * dz);
      const c = ox * ox + oz * oz - cylRadius * cylRadius;
      const disc = b * b - 4 * a * c;
      if (disc < 0) return null;
      const sqrtDisc = Math.sqrt(disc);
      const t1 = (-b - sqrtDisc) / (2 * a);
      const t2 = (-b + sqrtDisc) / (2 * a);
      const tCandidate = t1 >= 0.05 ? t1 : (t2 >= 0.05 ? t2 : -1);
      if (tCandidate <= 0 || tCandidate > maxDistance) return null;
      const hitY = origin.y + direction.y * tCandidate;
      if (hitY < minY || hitY > maxY) return null;
      return {
        hit: true,
        distance: tCandidate,
        point: origin.clone().addScaledVector(direction, tCandidate),
        normal: direction.clone().negate(),
        alvoEl: dummyEl
      };
    },

    /**
     * Primeiro obstáculo do cenário (pátio, muros, piso e balizas) atingido pelo raio.
     * O próprio alvo atingido não conta como obstáculo, mesmo que também tenha a classe de obstáculo.
     * Retorna null quando nada sólido cruza a trajetória até maxDistance.
     */
    testObstacleHit(origin, direction, maxDistance = MAX_RAY_DISTANCE, ignorarEl = null) {
      const meshes = [];
      const donos = new Map();
      this.sceneEl.querySelectorAll(this.data.obstacleSelector).forEach(el => {
        if (el === ignorarEl) return;
        el.object3D.updateMatrixWorld(true);
        el.object3D.traverseVisible(node => {
          if (node.isMesh && node.name !== 'spell-ignore-raycast') {
            meshes.push(node);
            donos.set(node, el);
          }
        });
      });
      if (!meshes.length) return null;
      this.raycaster.set(origin, direction);
      this.raycaster.near = 0.01;
      this.raycaster.far = maxDistance;
      const hit = this.raycaster.intersectObjects(meshes, false)[0];
      if (!hit) return null;
      const normal = hit.face
        ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld)
        : direction.clone().negate();
      return { distance: hit.distance, point: hit.point.clone(), normal, el: donos.get(hit.object) };
    },

    /** Explosão no ponto de contato com o cenário, com o evento `feitico-impacto`. */
    spawnImpact(spellKey, point, normal, conjuracao, angulo) {
      this.desenharImpacto(spellKey, point, normal, conjuracao, false, angulo);
      this.sceneEl.emit('feitico-impacto', {
        feitico: spellKey, ponto: plain(point)
      }, false);
    },

    /**
     * Impacto visual num alvo, voltado para quem lançou e afastado da superfície para não nascer
     * dentro do modelo. Não emite `feitico-impacto`: o acerto já tem o seu evento e o seu som.
     */
    spawnTargetImpact(spellKey, point, direction, conjuracao, alvoEl, angulo) {
      if (IMPACTO_DO_BONECO.has(spellKey) && alvoEl?.components?.['alvo-boneco']) return;
      const normal = direction.lengthSq() > 1e-6 ? direction.clone().normalize().negate() : new THREE.Vector3(0, 0, 1);
      this.desenharImpacto(spellKey, point, normal, conjuracao, true, angulo);
    },

    /** Puxada do Accio: o alvo laçado (boneco ou espantalho) brilha. Os objetos têm efeitos próprios. */
    onLacoPuxada({ detail }) {
      const alvo = detail?.alvoEl;
      if (!alvo?.object3D || alvo.components['objeto-lancavel']) return;
      const ponto = alvo.object3D.getWorldPosition(new THREE.Vector3());
      ponto.y += 1.2;
      const direcao = ponto.clone().sub(this.getWandTipWorldRay().origin).normalize();
      this.spawnTargetImpact('accio', ponto.addScaledVector(direcao, -0.3), direcao, detail.conjuracao, alvo);
    },

    /** Objeto arremessado pelo Wingardium que acerta um boneco ou espantalho. */
    onObjetoImpacto(event) {
      const alvo = event.target;
      const objeto = event.detail?.objetoEl?.components?.['objeto-lancavel'];
      if (!alvo?.object3D || alvo === this.sceneEl) return;
      const centro = alvo.object3D.getWorldPosition(new THREE.Vector3());
      centro.y += 1.2;
      const ponto = objeto ? objeto.centro(new THREE.Vector3()) : centro.clone();
      const direcao = centro.sub(this.getWandTipWorldRay().origin).normalize();
      this.spawnTargetImpact('wingardium-leviosa', ponto, direcao, event.detail?.conjuracao, alvo);
    },

    /**
     * Faíscas e clarão; Bombarda tem onda de choque maior. Em alvos (`noAlvo`), maior e com um anel.
     * Com o modelo do feitiço pronto (`ModelosEfeito`), a peça `impacto` toma o lugar do desenho,
     * girada em Z pelo ângulo do corte (`angulo`, radianos) quando houver.
     */
    desenharImpacto(spellKey, point, normal, conjuracao, noAlvo = false, angulo) {
      const orientacao = ModelosEfeito.orientacao(normal.clone().negate());
      if (typeof angulo === 'number') orientacao.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), angulo));
      const modelo = ModelosEfeito.instanciar(spellKey, 'impacto', {
        pai: this.effectsRoot,
        posicao: point.clone().addScaledVector(normal, noAlvo ? 0.12 : 0.03),
        quaternion: orientacao,
        escala: (noAlvo ? 1 : 0.6) * (conjuracao === 'completa' ? 1.3 : 1),
        completa: conjuracao === 'completa'
      });
      if (modelo) {
        modelo.raiz.name = 'spell-impact-' + spellKey; // mesmo nome do desenho procedural
        this.efeitosModelo.push(modelo);
        return;
      }
      const meta = SPELL_META[spellKey] || SPELL_META.levioso;
      const bombarda = spellKey === 'bombarda';
      const completa = conjuracao === 'completa';
      const group = new THREE.Group();
      group.name = 'spell-impact-' + spellKey;
      group.position.copy(point).addScaledVector(normal, noAlvo ? 0.12 : 0.03);
      const palette = bombarda ? [meta.color, meta.accent, meta.cyan]
        : spellKey === 'confringo' ? [meta.color, meta.accent, meta.core]
          : [meta.color, meta.accent];
      const particles = [];
      const count = bombarda ? 28 : spellKey === 'confringo' ? 22 : 12;
      const geo = bombarda ? this.sharedGeos.bomSpark : spellKey === 'confringo' ? this.sharedGeos.conFlame : this.sharedGeos.muzzlePart;
      for (let i = 0; i < count; i++) {
        const mat = new THREE.MeshBasicMaterial({ color: palette[i % palette.length], transparent: true, opacity: 0.95 });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.scale.setScalar((geo === this.sharedGeos.muzzlePart ? 2.2 : 1) * (noAlvo ? 1.6 : 1));
        const vel = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5)
          .normalize().addScaledVector(normal, 0.9).normalize()
          .multiplyScalar((bombarda ? 2.2 : 1.1) * (completa ? 1.3 : 1) * (0.5 + Math.random()));
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vel.clone().normalize());
        group.add(mesh);
        particles.push({ mesh, mat, vel });
      }
      const shockMat = new THREE.MeshBasicMaterial({
        color: bombarda ? meta.accent : meta.color, transparent: true, opacity: 0.75, depthWrite: false
      });
      const shock = new THREE.Mesh(this.sharedGeos.impactShock, shockMat);
      shock.scale.setScalar(0.05);
      group.add(shock);
      this.effectsRoot.add(group);
      const base = bombarda ? 1.3 : spellKey === 'confringo' ? (noAlvo ? 0.9 : 0.6) : (noAlvo ? 0.6 : 0.35);
      const tamanho = base * (completa ? 1.3 : 1);
      const aneis = [];
      if (noAlvo) {
        const mat = new THREE.MeshBasicMaterial({
          color: meta.color, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide
        });
        const anel = new THREE.Mesh(this.sharedGeos.choqueAnel, mat);
        anel.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
        anel.scale.setScalar(0.1);
        group.add(anel);
        aneis.push({ mesh: anel, mat, de: 0.1, ate: tamanho * 1.5 });
      }
      this.transientBursts.push({
        group, particles, aneis, elapsed: 0, duration: bombarda ? 0.7 : noAlvo ? 0.6 : 0.45,
        shock: { mesh: shock, mat: shockMat, size: tamanho }
      });
    },

    /** Pulso de expansão na ponta da varinha (confirmação da voz). */
    spawnTipPulse(cor) {
      const origem = this.getWandTipWorldRay().origin;
      const group = new THREE.Group();
      group.position.copy(origem);
      const camera = this.sceneEl.camera;
      if (camera) group.quaternion.copy(camera.getWorldQuaternion(new THREE.Quaternion()));
      const anelMat = new THREE.MeshBasicMaterial({ color: cor, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
      const anel = new THREE.Mesh(this.sharedGeos.choqueAnel, anelMat);
      anel.scale.setScalar(0.04);
      group.add(anel);
      const ouroMat = new THREE.MeshBasicMaterial({ color: '#ffd76a', transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide });
      const ouro = new THREE.Mesh(this.sharedGeos.choqueAnel, ouroMat);
      ouro.scale.setScalar(0.02);
      group.add(ouro);
      this.effectsRoot.add(group);
      this.transientBursts.push({
        group, particles: [], elapsed: 0, duration: 0.4,
        aneis: [{ mesh: anel, mat: anelMat, de: 0.04, ate: 0.3 }, { mesh: ouro, mat: ouroMat, de: 0.02, ate: 0.2 }]
      });
    },

    /** Onda de choque esférica da Bombarda completa, com clarão ciano e amarelo. */
    spawnShockwave(point, raio) {
      const group = new THREE.Group();
      group.position.copy(point);
      const meta = SPELL_META.bombarda;
      const esferaMat = new THREE.MeshBasicMaterial({ color: meta.cyan, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide });
      const esfera = new THREE.Mesh(this.sharedGeos.impactShock, esferaMat);
      esfera.scale.setScalar(0.1);
      group.add(esfera);
      const flashMat = new THREE.MeshBasicMaterial({ color: meta.accent, transparent: true, opacity: 0.85, depthWrite: false });
      const clarao = new THREE.Mesh(this.sharedGeos.impactShock, flashMat);
      clarao.scale.setScalar(0.1);
      group.add(clarao);
      const aneis = [];
      for (let i = 0; i < 3; i++) {
        const mat = new THREE.MeshBasicMaterial({
          color: i === 1 ? meta.accent : meta.cyan, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide
        });
        const anel = new THREE.Mesh(this.sharedGeos.choqueAnel, mat);
        anel.rotation.set(Math.PI / 2 + (i - 1) * 0.5, (i - 1) * 0.4, 0);
        group.add(anel);
        aneis.push({ mesh: anel, mat, de: 0.1, ate: raio * 2 });
      }
      this.effectsRoot.add(group);
      this.transientBursts.push({
        group, particles: [], elapsed: 0, duration: 0.6, aneis,
        shock: { mesh: esfera, mat: esferaMat, size: raio * 2, opacidade: 0.5 },
        flash: { mesh: clarao, mat: flashMat, size: raio * 0.8 }
      });
    },

    onSpellFired(event) {
      const detail = event?.detail || {};
      const key = normalizeSpellKey(detail.feitico || this.primedSpell?.key);
      this.vozPendente = null;
      // Feitiço desconhecido: só limpa a ponta, sem lançar outro efeito no lugar.
      if (!key) {
        this.clearTipCharge();
        return;
      }
      const meta = SPELL_META[key];
      const color = detail.cor || meta.color;
      if (detail.disparo == null) detail.disparo = 'local-' + (++this.contadorDisparos);
      this.ultimoDisparo[key] = detail.disparo;
      this.disparoAtual = detail.disparo;
      try {
        this.lancar(key, meta, color, detail);
      } finally {
        this.disparoAtual = null;
      }
    },

    /**
     * Disparo que uma confirmação tardia da voz promove: o `disparo` do evento, quando vier, ou o
     * último disparo desse feitiço (o mesmo que o reforço de voz promove).
     */
    disparoPromovido(feitico, detalhe = {}) {
      if (detalhe.disparo != null) return detalhe.disparo;
      return this.ultimoDisparo[normalizeSpellKey(feitico)] ?? null;
    },

    lancar(key, meta, color, detail) {
      const tipRay = this.getWandTipWorldRay();
      const origin = toVector3(detail.origem, tipRay.origin);
      const direction = toVector3(detail.direcao, tipRay.direction);
      if (direction.lengthSq() < 1e-6) {
        direction.copy(tipRay.direction);
      } else {
        direction.normalize();
      }

      // Limpa o estado armado na ponta (guardando a orientação da prévia do Diffindo)
      const anguloPrevia = this.anguloPrevia;
      this.clearTipCharge();

      // Flash inicial na ponta da varinha
      this.spawnMuzzleBurst(origin, color, meta.accent, 10, 0.32);

      // Accio e Wingardium agem sobre objetos, nos componentes dos próprios objetos.
      if (meta.type === 'objeto') return;

      // Avalia interseção na direção real apontada pela varinha no instante do disparo
      const hitResult = this.testTargetHit(origin, direction, MAX_RAY_DISTANCE);
      // Um obstáculo à frente do alvo (ou no caminho de um erro) interrompe o feitiço.
      const obstacle = this.testObstacleHit(origin, direction, hitResult.hit ? hitResult.distance : MAX_RAY_DISTANCE, hitResult.alvoEl);
      if (obstacle) {
        hitResult.hit = false;
        hitResult.alvoEl = null;
        hitResult.distance = obstacle.distance;
        hitResult.point = obstacle.point;
        hitResult.obstacle = obstacle;
      }

      const extras = {};
      if (key === 'diffindo') {
        // Sem `corte` no disparo, vale a orientação da prévia (último traço reto).
        extras.angulo = detail.corte || anguloPrevia === null
          ? anguloDoCorte(detail.corte, direction)
          : anguloPrevia;
      }

      if (meta.type === 'projectile') {
        this.launchProjectile(key, meta, color, origin, direction, hitResult, extras);
      } else {
        this.launchContinuousBeam(key, meta, color, origin, direction, hitResult);
      }
    },

    /**
     * Acerto num alvo: `feitico-acerto` (bubbles) no elemento atingido, com a conjuração do efeito
     * quando já conhecida. O Confringo deixa o alvo `queimando`; o Diffindo emite `feitico-corte`.
     */
    notifyHit(spellKey, color, point, direction, alvoEl, item, extra = {}) {
      const payload = {
        feitico: spellKey,
        cor: color,
        ponto: plain(point),
        direcao: plain(direction),
        disparo: item?.disparo ?? this.disparoAtual ?? null,
        ...extra
      };
      if (item && item.conjuracao && !payload.conjuracao) {
        payload.conjuracao = item.conjuracao;
        if (typeof item.fator === 'number') payload.fator = item.fator;
      }
      if (spellKey === 'diffindo' && item) {
        payload.corte = { angulo: THREE.MathUtils.radToDeg(item.angulo) };
      }

      const alvo = alvoEl || this.getDummyEl();
      if (alvo) {
        alvo.emit('feitico-acerto', payload, true);
      } else {
        this.sceneEl.emit('feitico-acerto', payload, false);
      }

      const conjuracao = tipoConjuracao(payload.conjuracao);
      if (alvo) this.spawnTargetImpact(spellKey, point, direction, conjuracao, alvo, spellKey === 'diffindo' ? item?.angulo : undefined);
      if (spellKey === 'confringo' && alvo && AFRAME.components.queimando) {
        if (!alvo.components.queimando) alvo.setAttribute('queimando', '');
        alvo.components.queimando?.acender(conjuracao, payload.disparo);
      }
      if (spellKey === 'diffindo' && item) this.emitirCorte(point, direction, item, alvo);
    },

    /** Compatibilidade com chamadas antigas: acerto no boneco. */
    notifyDummyHit(spellKey, color, point, direction) {
      this.notifyHit(spellKey, color, point, direction, this.getDummyEl(), null);
    },

    /** Plano do corte do Diffindo, para elementos cortáveis (por exemplo, uma corda). */
    emitirCorte(point, direction, item, alvoEl) {
      const base = baseDaMira(direction);
      const lamina = base.direita.clone().multiplyScalar(Math.cos(item.angulo))
        .addScaledVector(base.cima, Math.sin(item.angulo));
      const normalPlano = new THREE.Vector3().crossVectors(lamina, base.frente).normalize();
      this.sceneEl.emit('feitico-corte', {
        ponto: plain(point),
        direcao: plain(base.frente),
        normalPlano: plain(normalPlano),
        angulo: THREE.MathUtils.radToDeg(item.angulo),
        conjuracao: tipoConjuracao(item.conjuracao),
        disparo: item.disparo ?? null,
        alvo: alvoEl || null
      }, false);
    },

    notifyDummyMiss(spellKey, color, origin, direction) {
      const payload = {
        feitico: spellKey,
        cor: color,
        origem: plain(origin),
        direcao: plain(direction)
      };
      this.sceneEl.emit('feitico-erro', payload, false);
    },

    /**
     * Área da Bombarda completa: `feitico-acerto` com `area: true` e `distancia` em cada alvo
     * cuja caixa fica a até `raio` metros do centro da explosão, exceto o atingido diretamente.
     */
    explosaoArea(point, alvoDireto, opcoes = {}) {
      const raio = AFRAME.components['alvo-boneco']?.dano?.('bombarda', 'completa')?.area?.raio || RAIO_BOMBARDA_PADRAO;
      this.spawnShockwave(point, raio);
      const caixa = new THREE.Box3();
      const parcial = new THREE.Box3();
      const maisPerto = new THREE.Vector3();
      const atingidos = [];
      for (const el of this.getTargets()) {
        if (el === alvoDireto) continue;
        caixa.makeEmpty();
        for (const mesh of this.meshesOf(el)) {
          if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
          parcial.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
          caixa.union(parcial);
        }
        if (caixa.isEmpty()) continue;
        const distancia = caixa.distanceToPoint(point);
        if (distancia > raio) continue;
        caixa.clampPoint(point, maisPerto);
        const direcao = maisPerto.clone().sub(point);
        if (direcao.lengthSq() < 1e-6) direcao.copy(opcoes.direcao || new THREE.Vector3(0, 0, -1));
        direcao.normalize();
        el.emit('feitico-acerto', {
          feitico: 'bombarda',
          cor: SPELL_META.bombarda.color,
          ponto: plain(maisPerto),
          direcao: plain(direcao),
          area: true,
          distancia,
          conjuracao: 'completa',
          fator: 1,
          promocao: !!opcoes.promocao,
          disparo: opcoes.disparo ?? null
        }, true);
        atingidos.push(el);
      }
      return atingidos;
    },

    /** Voz confirmada depois que a Bombarda simples já explodiu: a onda de choque sai no mesmo ponto. */
    onConjuracao(event) {
      const detail = event?.detail || {};
      if (detail.momento !== 'voz' || detail.tipo !== 'completa' || detail.feitico !== 'bombarda') return;
      const ultima = this.ultimaBombarda;
      if (!ultima || ultima.conjuracao === 'completa' || ultima.promovida) return;
      // Só a explosão do disparo promovido; sem ID, nada é promovido.
      if (ultima.disparo == null || ultima.disparo !== this.disparoPromovido('bombarda', detail)) return;
      if (this.relogio - ultima.tempo > this.data.janelaPromocao) return;
      ultima.promovida = true;
      this.explosaoArea(ultima.ponto, ultima.alvoEl, { promocao: true, direcao: ultima.direcao, disparo: ultima.disparo });
    },

    spawnMuzzleBurst(position, color, accent, count = 8, duration = 0.3) {
      const group = new THREE.Group();
      group.position.copy(position);
      const particles = [];

      for (let i = 0; i < count; i++) {
        const mat = new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? color : (accent || color),
          transparent: true,
          opacity: 0.95
        });
        const mesh = new THREE.Mesh(this.sharedGeos.muzzlePart, mat);
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.random() * Math.PI;
        const speed = 0.4 + Math.random() * 0.9;
        const vel = new THREE.Vector3(
          Math.sin(phi) * Math.cos(theta) * speed,
          Math.cos(phi) * speed,
          Math.sin(phi) * Math.sin(theta) * speed
        );
        group.add(mesh);
        particles.push({ mesh, mat, vel });
      }

      this.effectsRoot.add(group);
      this.transientBursts.push({
        group,
        particles,
        elapsed: 0,
        duration
      });
    },

    material(opcoes) {
      return new THREE.MeshBasicMaterial({ transparent: true, ...opcoes });
    },

    /**
     * Lança projétil: Levioso (roxo rápido com cauda alongada), Bombarda (projétil ígneo com
     * faíscas), Confringo (bola de fogo) ou Diffindo (lâmina em meia-lua). O `corpo` muda de escala
     * com a conjuração e `extras` só aparece na completa.
     */
    launchProjectile(spellKey, meta, color, origin, direction, hitResult, extras = {}) {
      const group = new THREE.Group();
      group.position.copy(origin);
      if (spellKey === 'diffindo') {
        group.quaternion.copy(baseDaMira(direction).quaternion);
      } else {
        group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), direction);
      }

      const corpo = new THREE.Group();
      const camadaCompleta = new THREE.Group();
      camadaCompleta.visible = false;
      group.add(corpo);
      corpo.add(camadaCompleta);

      const sparks = [];
      const flames = [];
      // Corpo em voo do modelo do feitiço, quando houver; sem ele, o desenho procedural abaixo.
      const modeloProjetil = ModelosEfeito.instanciar(spellKey, 'projetil', {
        pai: corpo,
        // A lâmina do Diffindo gira em Z pelo ângulo do corte, como a meia-lua procedural.
        quaternion: spellKey === 'diffindo'
          ? new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), extras.angulo ?? ANGULO_CORTE_PADRAO) : null
      });

      if (modeloProjetil) {
        // A peça `projetil` gira e toca a ação do arquivo no tick do projétil.
      } else if (spellKey === 'levioso') {
        // Conceito Marcelo (ascendio.tiff / Levioso): traço/projétil roxo rápido e alongado
        corpo.add(new THREE.Mesh(this.sharedGeos.levCore, this.material({ color: '#e2c4ff', opacity: 0.96 })));

        const streakMesh = new THREE.Mesh(this.sharedGeos.levStreak, this.material({
          color: color || '#8b3dff', opacity: 0.85, depthWrite: false
        }));
        streakMesh.position.z = 0.30;
        corpo.add(streakMesh);

        for (let i = 0; i < 24; i++) {
          const completa = i >= 12;
          const dMesh = new THREE.Mesh(this.sharedGeos.levDot, this.material({
            color: completa ? '#d6b3ff' : (i % 2 === 0 ? '#8b3dff' : '#b880ff'), opacity: 0.88
          }));
          const angle = ((i % 12) / 12) * Math.PI * 2 + (completa ? Math.PI / 12 : 0);
          const r = (completa ? 0.08 : 0.045) + (i % 3) * 0.018;
          dMesh.position.set(Math.cos(angle) * r, Math.sin(angle) * r, ((i % 12) / 12) * 0.55);
          (completa ? camadaCompleta : corpo).add(dMesh);
          sparks.push({ mesh: dMesh, baseAngle: angle, radius: r, z: dMesh.position.z, speed: completa ? -7 : 6 });
        }
      } else if (spellKey === 'bombarda') {
        // Conceito Marcelo (bombarda.tiff): bastão/jato vermelho incandescente com coroa explosiva de faíscas amarelo/ciano/vermelho na ponta
        const bodyMesh = new THREE.Mesh(this.sharedGeos.bomBody, this.material({ color: '#ff3b1f', opacity: 0.94 }));
        bodyMesh.position.z = 0.25;
        corpo.add(bodyMesh);
        corpo.add(new THREE.Mesh(this.sharedGeos.bomTip, this.material({ color: '#fff3b0', opacity: 0.98 })));

        const palette = ['#ff3b1f', '#ffe066', '#66f2ff'];
        for (let i = 0; i < 27; i++) {
          const completa = i >= 15;
          const sMesh = new THREE.Mesh(this.sharedGeos.bomSpark, this.material({ color: palette[i % palette.length], opacity: 0.92 }));
          const angle = (i / (completa ? 12 : 15)) * Math.PI * 2;
          const rad = (completa ? 0.13 : 0.055) + (i % 3) * 0.025;
          sMesh.position.set(Math.cos(angle) * rad, Math.sin(angle) * rad, ((i % 3) - 1) * 0.03);
          sMesh.rotation.z = angle - Math.PI / 2;
          (completa ? camadaCompleta : corpo).add(sMesh);
          sparks.push({ mesh: sMesh, baseAngle: angle, radius: rad, z: sMesh.position.z, speed: completa ? -11 : 9 });
        }
        // Halo ciano da completa
        const halo = new THREE.Mesh(this.sharedGeos.impactShock, this.material({ color: '#66f2ff', opacity: 0.3, depthWrite: false }));
        halo.scale.setScalar(0.32);
        camadaCompleta.add(halo);
      } else if (spellKey === 'confringo') {
        // Bola de fogo selvagem: núcleo #fff6cc, camadas laranja e magenta e línguas de chama para trás.
        corpo.add(new THREE.Mesh(this.sharedGeos.conCore, this.material({ color: meta.core, opacity: 0.98 })));
        const camadaLaranja = new THREE.Mesh(this.sharedGeos.impactShock, this.material({ color: meta.color, opacity: 0.6, depthWrite: false }));
        camadaLaranja.scale.setScalar(0.17);
        corpo.add(camadaLaranja);
        const brasa = this.textura('brasa');
        if (brasa) {
          const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: brasa, transparent: true, depthWrite: false }));
          sprite.scale.setScalar(0.3);
          corpo.add(sprite);
          flames.push({ mesh: sprite, sprite: true, fase: 0 });
        }
        // Coroa magenta e brasas da completa
        const coroa = new THREE.Mesh(this.sharedGeos.impactShock, this.material({ color: meta.accent, opacity: 0.4, depthWrite: false }));
        coroa.scale.setScalar(0.3);
        camadaCompleta.add(coroa);
        const paleta = [meta.color, meta.accent, '#ffb347'];
        for (let i = 0; i < 16; i++) {
          const completa = i >= 6;
          const fMesh = new THREE.Mesh(this.sharedGeos.conFlame, this.material({ color: paleta[i % paleta.length], opacity: 0.9, depthWrite: false }));
          const angle = (i / (completa ? 10 : 6)) * Math.PI * 2;
          const rad = completa ? 0.07 : 0.035;
          fMesh.position.set(Math.cos(angle) * rad, Math.sin(angle) * rad, 0.1 + (i % 3) * 0.05);
          (completa ? camadaCompleta : corpo).add(fMesh);
          flames.push({ mesh: fMesh, fase: i * 1.3, base: completa ? 1.4 : 1 });
        }
      } else if (spellKey === 'diffindo') {
        // Meia-lua safira com fio branco-gelo e contorno, girada pelo ângulo do corte.
        const lamina = new THREE.Group();
        lamina.rotation.z = extras.angulo ?? ANGULO_CORTE_PADRAO;
        corpo.add(lamina);
        const textura = this.textura('corte');
        const tamanho = 0.5;
        if (textura) {
          const plano = new THREE.Mesh(this.sharedGeos.plano, this.material({ map: textura, depthWrite: false, side: THREE.DoubleSide }));
          plano.scale.setScalar(tamanho);
          lamina.add(plano);
        } else {
          const camada = (geo, cor, sx, sy, z, opacidade) => {
            const mesh = new THREE.Mesh(geo, this.material({ color: cor, opacity: opacidade, depthWrite: false, side: THREE.DoubleSide }));
            mesh.scale.set(tamanho * sx, tamanho * sy, 1);
            mesh.position.set(0, -tamanho * 0.12, z);
            lamina.add(mesh);
          };
          camada(this.sharedGeos.meiaLua, meta.edge, 1.08, 1.12, -0.002, 0.95);
          camada(this.sharedGeos.meiaLua, meta.color, 1, 1, 0, 0.97);
          camada(this.sharedGeos.fioMeiaLua, meta.accent, 0.92, 1.02, 0.002, 1);
        }
        // Rastro incandescente da completa: cópias esmaecidas atrás da lâmina.
        for (let i = 1; i <= 3; i++) {
          const rastro = new THREE.Mesh(this.sharedGeos.meiaLua, this.material({
            color: i === 1 ? meta.accent : meta.color, opacity: 0.45 / i, depthWrite: false, side: THREE.DoubleSide
          }));
          rastro.scale.set(tamanho * (1 + i * 0.08), tamanho * (1 + i * 0.08), 1);
          rastro.position.set(0, -tamanho * 0.12, 0.12 * i);
          const giro = new THREE.Group();
          giro.rotation.z = lamina.rotation.z;
          giro.add(rastro);
          camadaCompleta.add(giro);
        }
      } else if (meta.provisorio) {
        // PROVISÓRIO (Glacius, Depulso): núcleo claro e halo na cor do feitiço; a completa ganha um halo maior.
        corpo.add(new THREE.Mesh(this.sharedGeos.conCore, this.material({ color: meta.accent, opacity: 0.98 })));
        const halo = new THREE.Mesh(this.sharedGeos.impactShock, this.material({ color: meta.color, opacity: 0.45, depthWrite: false }));
        halo.scale.setScalar(0.16);
        corpo.add(halo);
        const haloCompleta = new THREE.Mesh(this.sharedGeos.impactShock, this.material({ color: meta.color, opacity: 0.25, depthWrite: false }));
        haloCompleta.scale.setScalar(0.3);
        camadaCompleta.add(haloCompleta);
      }

      this.effectsRoot.add(group);

      const targetDistance = hitResult.hit || hitResult.obstacle ? hitResult.distance : MAX_RAY_DISTANCE;

      if (!hitResult.hit) {
        this.notifyDummyMiss(spellKey, color, origin, direction);
      }

      const escalas = ESCALA_CONJURACAO[spellKey] || ESCALA_CONJURACAO.padrao;
      corpo.scale.setScalar(escalas.simples);
      this.activeProjectiles.push({
        spellKey,
        disparo: this.disparoAtual,
        color,
        group,
        corpo,
        camadaCompleta,
        escalas,
        visualTipo: 'simples',
        origin: origin.clone(),
        direction: direction.clone(),
        speed: meta.speed,
        traveled: 0,
        targetDistance,
        hitResult,
        sparks,
        flames,
        modelo: modeloProjetil,
        angulo: extras.angulo,
        elapsed: 0,
        maxLifetime: meta.maxLifetime
      });
    },

    /**
     * Lança feixe contínuo para Crucio (verde #2be84a com espinhos/raios laterais verdes por ~2s)
     * ou Expelliarmus (raio vermelho contínuo crepitante #e6192e até o alvo).
     * O acerto, o dano e o ponto final do feixe são decididos no disparo. Enquanto o feixe dura, a
     * origem acompanha a ponta da varinha a cada quadro (mão, andar, giro e Aparato) e o feixe é
     * reorientado e esticado até o ponto final, que fica fixo. Um disparo cuja origem não estava na
     * ponta (a mais de `SEGUIR_PONTA_MAX` m dela, como nos ensaios) mantém a pose do disparo.
     */
    launchContinuousBeam(spellKey, meta, color, origin, direction, hitResult) {
      const group = new THREE.Group();
      const beamLength = hitResult.hit ? Math.max(0.4, hitResult.distance)
        : hitResult.obstacle ? Math.max(0.05, hitResult.distance) : 9.5;
      const endPoint = origin.clone().addScaledVector(direction, beamLength);

      // Posiciona e orienta o grupo do feixe fixo a partir da origem e direção do disparo
      group.position.copy(origin);
      const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), direction);
      group.quaternion.copy(quat);

      // Cilindro central do feixe (ao longo de -Z local)
      const coreGeo = new THREE.CylinderGeometry(0.022, 0.028, beamLength, 10, 1, false);
      coreGeo.rotateX(Math.PI / 2);
      coreGeo.translate(0, 0, -beamLength / 2);
      const coreMat = new THREE.MeshBasicMaterial({
        color: meta.accent,
        transparent: true,
        opacity: 0.95
      });
      const coreMesh = new THREE.Mesh(coreGeo, coreMat);
      group.add(coreMesh);

      // Aura externa do feixe
      const auraRadius = spellKey === 'expelliarmus' ? 0.068 : 0.054;
      const auraGeo = new THREE.CylinderGeometry(auraRadius, auraRadius * 1.15, beamLength, 12, 1, true);
      auraGeo.rotateX(Math.PI / 2);
      auraGeo.translate(0, 0, -beamLength / 2);
      const auraMat = new THREE.MeshBasicMaterial({
        color: color,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const auraMesh = new THREE.Mesh(auraGeo, auraMat);
      group.add(auraMesh);

      const thorns = [];
      const camadaCompleta = new THREE.Group();
      camadaCompleta.visible = false;
      group.add(camadaCompleta);

      // Feixe do modelo, esticado em Z até o alvo; com ele, o cilindro e os espinhos saem.
      const modeloFeixe = ModelosEfeito.instanciar(spellKey, 'feixe', { pai: group, escala: [1, 1, beamLength] });
      if (modeloFeixe) {
        coreMesh.visible = false;
        auraMesh.visible = false;
      }

      if (spellKey === 'crucio' && !modeloFeixe) {
        // Conceito Marcelo (crucio.tiff): feixe verde contínuo com "efeitos de espinhos" e raios laterais ao longo do feixe.
        // Na simples aparecem poucos espinhos; a completa acende todos.
        const thornCount = Math.max(12, Math.floor(beamLength * 5));
        for (let i = 0; i < thornCount; i++) {
          const tMat = new THREE.MeshBasicMaterial({
            color: i % 2 === 0 ? '#2be84a' : '#80ff98',
            transparent: true,
            opacity: 0.9
          });
          const tMesh = new THREE.Mesh(this.sharedGeos.cruThorn, tMat);
          const zPos = -0.25 - (i / thornCount) * (beamLength - 0.35);
          const angle = (i * 1.75) % (Math.PI * 2);
          const radialOffset = 0.065 + (i % 3) * 0.018;
          tMesh.position.set(Math.cos(angle) * radialOffset, Math.sin(angle) * radialOffset, zPos);
          tMesh.rotation.z = angle - Math.PI / 2;
          tMesh.rotation.x = -0.45;
          (i % 3 === 0 ? group : camadaCompleta).add(tMesh);
          thorns.push({ mesh: tMesh, mat: tMat, baseAngle: angle, zPos, radialOffset, phase: i * 0.6 });
        }
      } else if (spellKey === 'expelliarmus') {
        // Conceito Marcelo (expelliarmus.tiff): raio vermelho contínuo frisado/crepitante com anel de impacto no alvo
        const spikeCount = Math.max(18, Math.floor(beamLength * 7));
        for (let i = 0; i < spikeCount; i++) {
          const jMat = new THREE.MeshBasicMaterial({
            color: i % 3 === 0 ? '#ff7b89' : '#e6192e',
            transparent: true,
            opacity: 0.85
          });
          const jMesh = new THREE.Mesh(this.sharedGeos.expJag, jMat);
          jMesh.scale.set(1.6, 0.55, 0.55);
          const zPos = -0.15 - (i / spikeCount) * (beamLength - 0.2);
          const angle = i * 2.2;
          const radialOffset = 0.032 + (i % 2) * 0.025;
          jMesh.position.set(Math.cos(angle) * radialOffset, Math.sin(angle) * radialOffset, zPos);
          jMesh.rotation.z = angle;
          group.add(jMesh);
          thorns.push({ mesh: jMesh, mat: jMat, baseAngle: angle, zPos, radialOffset, phase: i * 0.9 });
        }

        // Alvo/cocar concêntrico vermelho no ponto de impacto (fiel ao desenho de expelliarmus.tiff)
        if (hitResult.hit) {
          const ring1 = new THREE.Mesh(
            this.sharedGeos.expRing1,
            new THREE.MeshBasicMaterial({ color: '#e6192e', side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
          );
          ring1.position.set(0, 0, -beamLength + 0.02);
          group.add(ring1);

          const ring2 = new THREE.Mesh(
            this.sharedGeos.expRing2,
            new THREE.MeshBasicMaterial({ color: '#ff9aa4', side: THREE.DoubleSide, transparent: true, opacity: 0.95 })
          );
          ring2.position.set(0, 0, -beamLength + 0.025);
          group.add(ring2);
          thorns.push({ mesh: ring1, mat: ring1.material, isRing: true, phase: 0 });
          thorns.push({ mesh: ring2, mat: ring2.material, isRing: true, phase: 1.5 });

          // Duplo anel de choque da completa, expandindo a partir do alvo.
          for (let i = 0; i < 2; i++) {
            const mat = new THREE.MeshBasicMaterial({
              color: i === 0 ? '#ff8592' : '#e6192e', side: THREE.DoubleSide, transparent: true, opacity: 0.8, depthWrite: false
            });
            const anel = new THREE.Mesh(this.sharedGeos.choqueAnel, mat);
            anel.position.set(0, 0, -beamLength + 0.03);
            camadaCompleta.add(anel);
            thorns.push({ mesh: anel, mat, isShock: true, phase: i * 0.25 });
          }
        }
      }

      this.effectsRoot.add(group);

      if (hitResult.hit) {
        this.notifyHit(spellKey, color, endPoint, direction, hitResult.alvoEl, null);
      } else {
        this.notifyDummyMiss(spellKey, color, origin, direction);
        if (hitResult.obstacle) this.spawnImpact(spellKey, endPoint, hitResult.obstacle.normal);
      }

      const ponta = this.getWandTipWorldRay().origin;
      this.activeBeams.push({
        spellKey,
        disparo: this.disparoAtual,
        segue: ponta.distanceTo(origin) <= SEGUIR_PONTA_MAX,
        group,
        coreMesh,
        coreMat,
        auraMesh,
        auraMat,
        thorns,
        camadaCompleta,
        modelo: modeloFeixe,
        visualTipo: 'simples',
        beamLength,
        hit: hitResult.hit,
        hitPoint: endPoint.clone(),
        elapsed: 0,
        duration: meta.duration
      });
    },

    /** Leva a origem do feixe (procedural e GLB) à ponta da varinha até o ponto final fixo. */
    seguirPonta(beam) {
      const tipEl = this.getWandTipEl();
      if (!tipEl?.object3D) return;
      const origem = this._origemFeixe || (this._origemFeixe = new THREE.Vector3());
      const eixo = this._eixoFeixe || (this._eixoFeixe = new THREE.Vector3());
      tipEl.object3D.updateWorldMatrix(true, false);
      tipEl.object3D.getWorldPosition(origem);
      eixo.subVectors(beam.hitPoint, origem);
      const comprimento = eixo.length();
      if (comprimento < 0.05) return;
      eixo.divideScalar(comprimento);
      beam.group.position.copy(origem);
      beam.group.quaternion.setFromUnitVectors(EIXO_FEIXE, eixo);
      // A geometria (e o GLB `feixe`, filho do grupo) tem o comprimento do disparo: escala em Z ajusta à distância atual.
      beam.group.scale.set(1, 1, comprimento / beam.beamLength);
      beam.group.updateMatrixWorld(true);
    },

    atualizarOrigemFeixes() {
      for (let i = 0; i < this.activeBeams.length; i++) {
        if (this.activeBeams[i].segue) this.seguirPonta(this.activeBeams[i]);
      }
    },

    /** Projétil chegou ao destino: acerto no alvo, impacto no cenário e área da Bombarda completa. */
    chegada(proj) {
      const conjuracao = tipoConjuracao(proj.conjuracao);
      let ponto = null;
      if (proj.hitResult.hit) {
        ponto = proj.hitResult.point;
        this.notifyHit(proj.spellKey, proj.color, ponto, proj.direction, proj.hitResult.alvoEl, proj);
      } else if (proj.hitResult.obstacle && proj.traveled >= proj.targetDistance) {
        ponto = proj.hitResult.point;
        this.spawnImpact(proj.spellKey, ponto, proj.hitResult.obstacle.normal, conjuracao, proj.spellKey === 'diffindo' ? proj.angulo : undefined);
        if (proj.spellKey === 'diffindo') this.emitirCorte(ponto, proj.direction, proj, proj.hitResult.obstacle.el || null);
      }
      if (proj.spellKey === 'bombarda' && ponto) {
        this.ultimaBombarda = {
          ponto: ponto.clone(), direcao: proj.direction.clone(), alvoEl: proj.hitResult.alvoEl || null,
          conjuracao, tempo: this.relogio, promovida: false, disparo: proj.disparo ?? null
        };
        if (conjuracao === 'completa') this.explosaoArea(ponto, proj.hitResult.alvoEl || null, { direcao: proj.direction, disparo: proj.disparo ?? null });
      }
    },

    tick(time, delta) {
      const dt = Math.min(delta || 16, 100) / 1000;
      this.relogio += dt;

      // 1. Anima carga na ponta da varinha quando um feitiço está armado (primed)
      if (this.primedSpell && this.tipChargeGroup && this.tipChargeGroup.visible) {
        this.chargeTime += dt;
        if (this.tipConjuracao === 'completa') {
          const pulse = 1 + 0.18 * Math.sin(this.chargeTime * 9);
          this.tipCoreMesh.scale.setScalar(1.85 * pulse);
          this.tipHaloMesh.scale.setScalar(1.3 + 0.35 * Math.cos(this.chargeTime * 7));
          this.tipRingMesh.scale.setScalar(1.15 + 0.2 * Math.sin(this.chargeTime * 6));
          this.tipRingMesh.rotation.z += dt * 4.2;
          this.tipRingMesh.rotation.x = Math.sin(this.chargeTime * 3) * 0.5;
          for (let i = 0; i < this.tipParticles.length; i++) {
            const p = this.tipParticles[i];
            const a = p.baseAngle + this.chargeTime * p.speed;
            const r = p.radius * 1.4;
            p.mesh.position.set(
              Math.cos(a) * r,
              Math.sin(a) * r,
              p.zOffset + Math.sin(this.chargeTime * 6 + i) * 0.008
            );
            p.mesh.rotation.y += dt * 5;
          }
        } else {
          // Simples: brilho estável.
          this.tipCoreMesh.scale.setScalar(1.04);
        }
      }

      this.atualizarPrevia(dt);

      // 2. Atualiza projéteis em voo
      for (let i = this.activeProjectiles.length - 1; i >= 0; i--) {
        const proj = this.activeProjectiles[i];
        proj.elapsed += dt;
        const step = proj.speed * dt;
        proj.traveled += step;
        proj.group.position.addScaledVector(proj.direction, step);
        if (proj.modelo) proj.modelo.atualizar(dt);

        // Visual da conjuração: a promoção pela voz pode chegar com o projétil em voo.
        const tipo = tipoConjuracao(proj.conjuracao);
        if (tipo !== proj.visualTipo) {
          proj.visualTipo = tipo;
          proj.camadaCompleta.visible = tipo === 'completa';
        }
        const alvoEscala = proj.escalas[tipo];
        const escala = THREE.MathUtils.lerp(proj.corpo.scale.x, alvoEscala, Math.min(1, dt * 14));
        proj.corpo.scale.setScalar(escala);

        // Anima faíscas do projétil
        for (let j = 0; j < proj.sparks.length; j++) {
          const s = proj.sparks[j];
          const a = s.baseAngle + proj.elapsed * s.speed;
          const r = s.radius * (0.85 + 0.25 * Math.sin(proj.elapsed * 14 + j));
          s.mesh.position.x = Math.cos(a) * r;
          s.mesh.position.y = Math.sin(a) * r;
        }
        // Chamas do Confringo: tremor rápido e irregular.
        for (let j = 0; j < proj.flames.length; j++) {
          const f = proj.flames[j];
          if (f.sprite) {
            f.mesh.material.rotation += dt * 6;
            continue;
          }
          const tremor = 0.7 + 0.5 * Math.abs(Math.sin(proj.elapsed * 23 + f.fase));
          f.mesh.scale.set(f.base, f.base, f.base * tremor * 1.4);
        }

        // Chegou na distância do alvo ou expirou?
        if (proj.traveled >= proj.targetDistance || proj.elapsed >= proj.maxLifetime) {
          // Sai da lista antes da chegada: quem reage ao acerto não o vê mais em voo.
          this.activeProjectiles.splice(i, 1);
          this.chegada(proj);
          if (proj.group.parent) proj.group.parent.remove(proj.group);
          disposeObject3D(proj.group);
        }
      }

      // 3. Atualiza feixes contínuos (Crucio / Expelliarmus): origem segue a ponta, alvo fica fixo
      for (let i = this.activeBeams.length - 1; i >= 0; i--) {
        const beam = this.activeBeams[i];
        beam.elapsed += dt;
        if (beam.segue) this.seguirPonta(beam);
        const progress = beam.elapsed / beam.duration;
        const completa = tipoConjuracao(beam.conjuracao) === 'completa';
        if (beam.visualTipo !== (completa ? 'completa' : 'simples')) {
          beam.visualTipo = completa ? 'completa' : 'simples';
          beam.camadaCompleta.visible = completa;
        }
        // Simples: feixe fino. Completa: feixe espesso e mais intenso.
        const espessura = completa ? 1.6 : 0.7;

        const fade = progress > 0.78 ? Math.max(0, 1 - (progress - 0.78) / 0.22) : 1;
        const flicker = (completa ? 0.9 : 0.85) + (completa ? 0.35 : 0.25) * Math.sin(beam.elapsed * 32);
        beam.coreMat.opacity = 0.95 * fade;
        beam.coreMesh.scale.set(espessura, espessura, 1);
        beam.auraMat.opacity = (completa ? 0.7 : 0.5) * fade * flicker;
        beam.auraMesh.scale.set(flicker * espessura, flicker * espessura, 1);
        if (beam.modelo) {
          const grossura = completa ? 1.4 : 1;
          beam.modelo.escala.set(grossura, grossura, beam.beamLength);
          beam.modelo.fator = fade;
          beam.modelo.atualizar(dt);
        }

        for (let j = 0; j < beam.thorns.length; j++) {
          const t = beam.thorns[j];
          t.mat.opacity = 0.9 * fade;
          if (t.isShock) {
            const p = ((beam.elapsed + t.phase) % 0.5) / 0.5;
            t.mesh.scale.setScalar(0.3 + p * 1.4);
            t.mat.opacity = 0.8 * (1 - p) * fade;
          } else if (t.isRing) {
            const s = 1 + 0.2 * Math.sin(beam.elapsed * 18 + t.phase);
            t.mesh.scale.setScalar(s * (completa ? 1.4 : 1));
          } else {
            const jitter = 1 + 0.28 * Math.sin(beam.elapsed * 26 + t.phase);
            t.mesh.scale.y = jitter * (completa ? 1.3 : 1);
            const a = t.baseAngle + Math.sin(beam.elapsed * 14 + t.phase) * 0.25;
            const raio = t.radialOffset * (completa ? 1.35 : 1);
            t.mesh.position.x = Math.cos(a) * raio;
            t.mesh.position.y = Math.sin(a) * raio;
          }
        }

        if (beam.elapsed >= beam.duration) {
          beam.modelo?.remover();
          if (beam.group.parent) beam.group.parent.remove(beam.group);
          disposeObject3D(beam.group);
          this.activeBeams.splice(i, 1);
        }
      }

      ModelosEfeito.animar(this.efeitosModelo, dt);

      // 4. Atualiza bursts rápidos, impactos, pulsos e ondas de choque
      for (let i = this.transientBursts.length - 1; i >= 0; i--) {
        const b = this.transientBursts[i];
        b.elapsed += dt;
        const ratio = b.elapsed / b.duration;
        for (let j = 0; j < b.particles.length; j++) {
          const p = b.particles[j];
          p.mesh.position.addScaledVector(p.vel, dt);
          p.mat.opacity = Math.max(0, 1 - ratio);
        }
        if (b.shock) {
          b.shock.mesh.scale.setScalar(0.05 + b.shock.size * Math.sqrt(Math.min(1, ratio)));
          b.shock.mat.opacity = (b.shock.opacidade ?? 0.75) * Math.max(0, 1 - ratio);
        }
        if (b.flash) {
          b.flash.mesh.scale.setScalar(0.1 + b.flash.size * Math.min(1, ratio * 3));
          b.flash.mat.opacity = 0.85 * Math.max(0, 1 - ratio * 2);
        }
        if (b.aneis) {
          for (const anel of b.aneis) {
            anel.mesh.scale.setScalar(THREE.MathUtils.lerp(anel.de, anel.ate, easeOut(Math.min(1, ratio))));
            anel.mat.opacity = 0.9 * Math.max(0, 1 - ratio);
          }
        }
        if (b.elapsed >= b.duration) {
          if (b.group.parent) b.group.parent.remove(b.group);
          disposeObject3D(b.group);
          this.transientBursts.splice(i, 1);
        }
      }
    }
  });

  function easeOut(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  AFRAME.components['efeitos-feiticos'].meta = SPELL_META;
  // Ponto único dos modelos de efeito, usado também por alvo-boneco.
  AFRAME.components['efeitos-feiticos'].modelos = ModelosEfeito;
})();
