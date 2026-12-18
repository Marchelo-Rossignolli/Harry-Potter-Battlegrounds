/**
 * Componente A-Frame: alvo-boneco
 * Controla a vida, a barra de vida, as reações físicas cinemáticas e os efeitos visuais de um boneco,
 * a partir dos conceitos desenhados em docs/assets/conceito-feitico/. Cada entidade tem a sua
 * instância, sem estado compartilhado: o boneco de palha (#training-dummy), o espantalho do treino
 * do Protego (#lancador-treino) e o da prova (#espantalho).
 *
 * Com `barra: false`, o boneco não tem vida: reage e emite `boneco-dano`, mas não cai.
 * A pose é recalculada a cada quadro a partir da base. Quem muda o boneco de lugar altera o object3D e
 * chama `redefinirBase()`, que encerra as reações e restaura a pose; `tremor` (0 a 1) soma um tremor.
 *
 * Vida: 250 pontos, com barra presa ao boneco. Ao zerar, o boneco cai e se recompõe em 3 s.
 * O dano de cada feitiço depende da conjuração: simples (só o gesto) ou completa (gesto e voz).
 * A tabela fica em `AFRAME.components['alvo-boneco'].dano(feitico, conjuracao)`, compartilhada
 * com os objetos lançáveis. Sem `conjuracao` no evento, vale a simples.
 *
 * Reações:
 * 1. levioso (#8b3dff): sobe até +1,50 m e fica suspenso por 2 s (simples) ou 4 s (completa).
 * 2. bombarda (#ff3b1f + #ffe066 + #66f2ff): explosão radial com anéis, raios e palha; recuo forte.
 * 3. crucio (#2be84a): contrações durante o feixe e marca verde enquanto dura o dano contínuo
 *    (40 em 10 s na simples, 88 em 20 s na completa).
 * 4. expelliarmus (#e6192e): a varinha de treino se desprende; a completa empurra mais o boneco.
 * 5. confringo (#ff7b00 + #d90467): estouro de fogo no ponto de impacto; a queimadura fica com o
 *    componente `queimando`, quando presente.
 * 6. diffindo (#2563eb + #f0f7ff + #0f2466): rasgo na orientação do corte (`corte.angulo` em graus,
 *    anti-horário visto pelo jogador), curto na simples e longo na completa.
 * 7. accio (`accio-puxada` {conjuracao, destino}): vem até o destino diante do jogador a 6 m/s
 *    (simples) ou 9 m/s (completa), flutua por 6 s, como os objetos, e volta à base.
 * 8. glacius (#bfefff, PROVISÓRIO): congela a pose por 3 s (simples) ou 5 s (completa), com uma casca
 *    de gelo translúcida. O dano contínuo segue. A promoção tardia pela voz segue o ID do disparo e
 *    leva o gelo a 5 s contados do impacto.
 * 9. depulso (#e879f9, PROVISÓRIO): quebra o gelo do Glacius na hora, empurra o boneco para longe do
 *    jogador, mais que o Expelliarmus, e desfaz a puxada do Accio. Glacius e Depulso ainda não causam dano (reação mínima).
 *
 * Modelos de efeito: com o GLB do feitiço pronto (`AFRAME.components['efeitos-feiticos'].modelos`),
 * a peça `impacto` substitui o estouro do Confringo e a peça `marca` substitui o rasgo do Diffindo e a
 * marca do Crucio. Sem o modelo, ficam os desenhos procedurais. A reação do corpo não muda.
 *
 * Eventos recebidos no boneco: `feitico-acerto`, `objeto-impacto` {objeto, dano, conjuracao},
 * `accio-puxada` e `feitico-dano` {dano, feitico, conjuracao, origem}. Na cena: `feitico-conjuracao` com `momento: 'voz'` promove o último
 * acerto simples do feitiço, aplicando a diferença de dano e o bônus da completa.
 * Eventos emitidos no boneco: `boneco-reagiu`, `boneco-dano`, `boneco-derrubado`,
 * `boneco-recomposto`, `boneco-reset`, `boneco-congelado` {duracao, conjuracao} e `boneco-descongelado`.
 */
(function () {
  const RAIO_BOMBARDA = 1.5;

  // Valores finais por conjuração. `continuo` distribui `total` em pulsos a cada `intervalo` segundos.
  const TABELA_DANO = {
    expelliarmus: { simples: { imediato: 10 }, completa: { imediato: 20 } },
    confringo: {
      simples: { imediato: 13, continuo: { total: 3, duracao: 3, intervalo: 3 } },
      completa: { imediato: 25, continuo: { total: 9, duracao: 9, intervalo: 3 } }
    },
    bombarda: { simples: { imediato: 18 }, completa: { imediato: 35, area: { raio: RAIO_BOMBARDA } } },
    diffindo: { simples: { imediato: 23 }, completa: { imediato: 45 } },
    crucio: {
      simples: { continuo: { total: 40, duracao: 10, intervalo: 0.5 } },
      completa: { continuo: { total: 88, duracao: 20, intervalo: 0.5 } }
    },
    levioso: { simples: { erguer: 2 }, completa: { erguer: 4 } }
  };

  const CORES_BARRA = { alta: '#34c97b', media: '#f0ad38', baixa: '#e63946' };

  function normalizeSpellKey(raw) {
    if (!raw) return 'levioso';
    const s = String(raw).trim().toLowerCase();
    if (s === 'ascendio') return 'levioso';
    return s;
  }

  function tipoConjuracao(conjuracao) {
    return conjuracao === 'completa' ? 'completa' : 'simples';
  }

  /** Dano de um feitiço numa conjuração: valores finais, já com a diferença entre simples e completa. */
  function danoFeitico(feitico, conjuracao) {
    const linha = TABELA_DANO[normalizeSpellKey(feitico)]?.[tipoConjuracao(conjuracao)] || {};
    return {
      imediato: linha.imediato || 0,
      continuo: linha.continuo ? { ...linha.continuo } : null,
      area: linha.area ? { ...linha.area } : null,
      erguer: linha.erguer || 0
    };
  }

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  function easeInOutQuad(t) {
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  }

  function easeInQuad(t) {
    return t * t;
  }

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
          if (node.material.map && !node.material.map.userData?.shared) node.material.map.dispose();
          node.material.dispose();
        }
      }
    });
  }

  function toVector3(vecLike, fallback) {
    if (vecLike && typeof vecLike.x === 'number') return new THREE.Vector3(vecLike.x, vecLike.y, vecLike.z);
    return fallback.clone();
  }

  /** Lâmina em forma de lente, ao longo de X, para o rasgo do Diffindo. */
  function criarGeometriaRasgo() {
    const forma = new THREE.Shape();
    forma.moveTo(-0.5, 0);
    forma.quadraticCurveTo(0, 0.5, 0.5, 0);
    forma.quadraticCurveTo(0, -0.5, -0.5, 0);
    return new THREE.ShapeGeometry(forma, 12);
  }

  AFRAME.registerComponent('alvo-boneco', {
    schema: {
      // Barra de vida e vida. Desligada, o boneco só reage.
      barra: { type: 'boolean', default: true },
      levitateHeight: { type: 'number', default: 1.5 },
      levitateRiseTime: { type: 'number', default: 0.55 },
      levitateHoldTime: { type: 'number', default: 2 },
      levitateDropTime: { type: 'number', default: 0.5 },
      vidaMaxima: { type: 'number', default: 250 },
      // Tempo entre zerar a vida e voltar de pé com a vida cheia.
      tempoRecomposicao: { type: 'number', default: 3 },
      // Prazo, a partir do acerto, em que a voz ainda promove um acerto simples.
      janelaPromocao: { type: 'number', default: 2 },
      alturaBarra: { type: 'number', default: 2.02 },
      // Accio: altura do peito do boneco, que chega ao destino da puxada; velocidade e tempo no ar.
      accioAlturaPeito: { type: 'number', default: 1.1 },
      accioVelocidadeSimples: { type: 'number', default: 6 },
      accioVelocidadeCompleta: { type: 'number', default: 9 },
      accioFlutuarSimples: { type: 'number', default: 6 },
      accioFlutuarCompleta: { type: 'number', default: 6 }
    },

    init() {
      this.sceneEl = this.el.sceneEl || this.el;
      this.dummyEl = this.el;

      this.basePos = new THREE.Vector3(0, 0, -4);
      this.baseRot = new THREE.Euler(0, 0, 0, 'YXZ');
      if (this.dummyEl && this.dummyEl.object3D) {
        this.basePos.copy(this.dummyEl.object3D.position);
        this.baseRot.copy(this.dummyEl.object3D.rotation);
      }

      this.vida = this.data.vidaMaxima;
      this.relogio = 0;
      this.tremor = 0;
      // Acertos recentes por ID do disparo, para a promoção tardia da voz.
      this.acertosPorDisparo = new Map();
      this.danosContinuos = [];

      // Estados independentes e combináveis
      this.leviosoState = null;
      this.recuoState = null;
      this.crucioState = null;
      this.expelliarmusState = null;
      this.empurraoState = null;
      this.quedaState = null;
      this.accioState = null;
      this.congeladoState = null;
      this.activeBursts = [];
      this.rasgos = [];
      // Peças dos modelos de efeito em cena (ver `instanciarModelo`).
      this.efeitosModelo = [];
      this.crucioModelo = null;

      // Geometrias compartilhadas
      this.sharedBurstGeos = {
        ring0: new THREE.RingGeometry(0.08, 0.15, 24),
        ring1: new THREE.RingGeometry(0.12, 0.20, 24),
        ring2: new THREE.RingGeometry(0.16, 0.25, 24),
        bolt: new THREE.ConeGeometry(0.032, 0.36, 4),
        straw: new THREE.BoxGeometry(0.016, 0.14, 0.016),
        flame: new THREE.ConeGeometry(0.03, 0.16, 6),
        flash: new THREE.SphereGeometry(0.5, 16, 12),
        rasgo: criarGeometriaRasgo()
      };
      Object.values(this.sharedBurstGeos).forEach(g => {
        g.userData = { shared: true };
      });

      // Grupo fixo no mundo na base do boneco (para partículas no chão e varinha ejetada)
      this.worldFxGroup = new THREE.Group();
      this.worldFxGroup.name = 'dummy-world-fx';
      this.worldFxGroup.position.copy(this.basePos);
      this.worldFxGroup.rotation.y = this.baseRot.y;
      this.sceneEl.object3D.add(this.worldFxGroup);

      // Grupo acoplado ao boneco (acompanha subida e inclinação do boneco)
      this.attachedFxGroup = new THREE.Group();
      this.attachedFxGroup.name = 'dummy-attached-fx';
      if (this.dummyEl && this.dummyEl.object3D) {
        this.dummyEl.object3D.add(this.attachedFxGroup);
      }

      this.setupDummyPropWand();
      this.setupLeviosoAura();
      this.setupCrucioResidualMark();
      this.setupGeloGlacius();
      if (this.data.barra) this.criarBarra();

      this.onSpellHit = this.onSpellHit.bind(this);
      this.onObjetoImpacto = this.onObjetoImpacto.bind(this);
      this.onFeiticoDano = this.onFeiticoDano.bind(this);
      this.onConjuracao = this.onConjuracao.bind(this);
      this.onAccioPuxada = this.onAccioPuxada.bind(this);
      // O fogo do Confringo é aceso logo depois do acerto: se o próprio acerto trocou a base (fim de
      // rodada da prova), as chamas não seguem para o novo lugar.
      this.baseRecente = false;
      this.onQueimando = () => {
        if (this.baseRecente) this.el.components.queimando?.apagar?.();
      };
      this.el.addEventListener('queimando-inicio', this.onQueimando);
      this.el.addEventListener('feitico-acerto', this.onSpellHit);
      this.el.addEventListener('accio-puxada', this.onAccioPuxada);
      this.el.addEventListener('objeto-impacto', this.onObjetoImpacto);
      this.el.addEventListener('feitico-dano', this.onFeiticoDano);
      this.sceneEl.addEventListener('feitico-conjuracao', this.onConjuracao);
    },

    remove() {
      this.el.removeEventListener('queimando-inicio', this.onQueimando);
      this.el.removeEventListener('feitico-acerto', this.onSpellHit);
      this.el.removeEventListener('objeto-impacto', this.onObjetoImpacto);
      this.el.removeEventListener('feitico-dano', this.onFeiticoDano);
      this.el.removeEventListener('accio-puxada', this.onAccioPuxada);
      this.sceneEl.removeEventListener('feitico-conjuracao', this.onConjuracao);
      this.resetDummyImmediate();
      this.efeitosModelo.forEach(instancia => instancia.remover());
      this.efeitosModelo = [];
      for (const explosao of this.activeBursts) this.worldFxGroup.add(explosao.group);
      for (const grupo of [this.worldFxGroup, this.attachedFxGroup, this.barra?.grupo]) {
        if (!grupo) continue;
        if (grupo.parent) grupo.parent.remove(grupo);
        disposeObject3D(grupo);
      }
      if (this.barra) this.barra.textura.dispose();
      if (this.sharedBurstGeos) {
        Object.values(this.sharedBurstGeos).forEach(g => g.dispose());
      }
    },

    /**
     * Cria a varinha de treino presa à mão direita do boneco de palha para o Expelliarmus.
     */
    setupDummyPropWand() {
      // Centro do punho do modelo de palha. A varinha removível aponta para a frente e para cima.
      this.propWandRestPos = new THREE.Vector3(0.44, 1.19, 0.185);
      this.propWandRestRot = new THREE.Euler(1.104, -0.178, 0, 'YXZ');

      this.propWandGroup = new THREE.Group();
      this.propWandGroup.name = 'dummy-training-wand';
      this.propWandGroup.position.copy(this.propWandRestPos);
      this.propWandGroup.rotation.copy(this.propWandRestRot);

      // Cabo da varinha de treino
      const handleGeo = new THREE.CylinderGeometry(0.014, 0.018, 0.11, 10);
      const handleMat = new THREE.MeshStandardMaterial({
        color: '#4a2e1b',
        roughness: 0.7,
        metalness: 0.1
      });
      const handleMesh = new THREE.Mesh(handleGeo, handleMat);
      handleMesh.name = 'spell-ignore-raycast';
      this.propWandGroup.add(handleMesh);

      // Haste da varinha de treino
      const shaftGeo = new THREE.CylinderGeometry(0.006, 0.013, 0.28, 10);
      const shaftMat = new THREE.MeshStandardMaterial({
        color: '#7a5033',
        roughness: 0.6,
        metalness: 0.1
      });
      const shaftMesh = new THREE.Mesh(shaftGeo, shaftMat);
      shaftMesh.name = 'spell-ignore-raycast';
      shaftMesh.position.y = 0.18;
      this.propWandGroup.add(shaftMesh);

      // Ponta dourada sutil para facilitar a leitura visual a 4 metros no Quest
      const tipGeo = new THREE.SphereGeometry(0.014, 10, 10);
      const tipMat = new THREE.MeshBasicMaterial({
        color: '#ffd97d'
      });
      const tipMesh = new THREE.Mesh(tipGeo, tipMat);
      tipMesh.name = 'spell-ignore-raycast';
      tipMesh.position.y = 0.32;
      this.propWandGroup.add(tipMesh);

      this.attachedFxGroup.add(this.propWandGroup);
    },

    /**
     * Espantalho inimigo: o modelo já tem varinha, presa ao nó `braco-varinha`. Ela substitui a de
     * treino, que só aparece enquanto voa no Expelliarmus, no lugar da varinha do modelo.
     */
    prepararVarinhaDoModelo() {
      const modelo = this.el.getObject3D('mesh');
      if (!modelo || modelo === this.modeloPreparado) return;
      this.modeloPreparado = modelo;
      this.varinhaModelo = [];
      const braco = modelo.getObjectByName('braco-varinha');
      const ponta = modelo.getObjectByName('ponta-varinha-inimigo');
      if (!braco || !ponta) return;
      // A varinha é a parte fina do braço que termina na ponta: haste e brilho.
      const caixa = new THREE.Box3();
      const tamanho = new THREE.Vector3();
      braco.traverse(no => {
        if (!no.isMesh || no.name === 'spell-ignore-raycast') return;
        if (!no.geometry.boundingBox) no.geometry.computeBoundingBox();
        caixa.copy(no.geometry.boundingBox);
        caixa.getSize(tamanho);
        if (tamanho.x < 0.05 && tamanho.y < 0.05) this.varinhaModelo.push(no);
      });
      if (!this.varinhaModelo.length) return;
      this.el.object3D.updateWorldMatrix(true, true);
      this.propWandRestPos.copy(this.el.object3D.worldToLocal(ponta.getWorldPosition(new THREE.Vector3())));
      this.propWandRestPos.z -= 0.32;
      this.propWandRestRot.set(Math.PI / 2, 0, 0);
      this.mostrarVarinhaNaMao();
    },

    /** Varinha de volta à mão: a de treino no boneco de palha, a do próprio modelo no espantalho. */
    mostrarVarinhaNaMao() {
      if (this.propWandGroup.parent !== this.attachedFxGroup) this.attachedFxGroup.add(this.propWandGroup);
      this.propWandGroup.position.copy(this.propWandRestPos);
      this.propWandGroup.rotation.copy(this.propWandRestRot);
      const propria = Boolean(this.varinhaModelo?.length);
      this.propWandGroup.visible = !propria;
      if (propria) for (const malha of this.varinhaModelo) malha.visible = true;
    },

    /**
     * Adota a pose atual do object3D como base, encerra as reações e restaura a aparência. As
     * explosões em andamento terminam onde começaram.
     */
    redefinirBase() {
      const o = this.el.object3D;
      this.basePos.copy(o.position);
      this.baseRot.copy(o.rotation);
      for (const explosao of this.activeBursts) this.sceneEl.object3D.attach(explosao.group);
      for (const instancia of this.efeitosModelo) {
        if (instancia.raiz.parent === this.worldFxGroup) this.sceneEl.object3D.attach(instancia.raiz);
      }
      this.worldFxGroup.position.copy(this.basePos);
      this.worldFxGroup.rotation.y = this.baseRot.y;
      this.descongelar();
      this.el.components.queimando?.apagar?.();
      this.acertosPorDisparo.clear();
      this.baseRecente = true;
      this.resetDummyImmediate();
    },

    /**
     * Cria a nuvem/aura pontilhada roxa ao redor da base do boneco (conforme desenho em ascendio.tiff / Levioso).
     * A segunda espiral (#d6b3ff) aparece só na conjuração completa.
     */
    setupLeviosoAura() {
      this.leviosoAuraGroup = new THREE.Group();
      this.leviosoAuraGroup.name = 'levioso-aura';
      this.leviosoAuraGroup.visible = false;

      this.leviosoDots = [];
      const dotGeo = new THREE.SphereGeometry(0.026, 8, 8);
      dotGeo.userData = { shared: true };
      this.sharedBurstGeos.levDot = dotGeo;

      // Duas asas/arcos laterais pontilhados roxos ao redor da base do espantalho, idênticos ao esboço
      for (let i = 0; i < 36; i++) {
        const mat = new THREE.MeshBasicMaterial({
          color: i % 3 === 0 ? '#b77bff' : '#8b3dff',
          transparent: true,
          opacity: 0.88
        });
        const mesh = new THREE.Mesh(dotGeo, mat);
        mesh.name = 'spell-ignore-raycast';

        const side = i < 18 ? -1 : 1;
        const idx = i % 18;
        const t = idx / 17;
        const x = side * (0.18 + t * 0.55);
        const y = 0.16 + Math.pow(t, 1.4) * 0.42 + ((idx % 3) - 1) * 0.045;
        const z = ((idx % 5) - 2) * 0.08;

        mesh.position.set(x, y, z);
        this.leviosoAuraGroup.add(mesh);
        this.leviosoDots.push({
          mesh,
          mat,
          basePos: new THREE.Vector3(x, y, z),
          phase: i * 0.45
        });
      }

      // Espiral dupla da completa: pontos #8b3dff e #d6b3ff girando ao redor do corpo
      this.leviosoEspiral = [];
      this.leviosoEspiralGroup = new THREE.Group();
      this.leviosoEspiralGroup.visible = false;
      for (let i = 0; i < 32; i++) {
        const mat = new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? '#8b3dff' : '#d6b3ff',
          transparent: true,
          opacity: 0.9
        });
        const mesh = new THREE.Mesh(dotGeo, mat);
        mesh.name = 'spell-ignore-raycast';
        mesh.scale.setScalar(0.8);
        this.leviosoEspiralGroup.add(mesh);
        this.leviosoEspiral.push({ mesh, mat, fase: (i % 2) * Math.PI, altura: (Math.floor(i / 2) / 15) * 1.7 });
      }
      this.leviosoAuraGroup.add(this.leviosoEspiralGroup);

      // Anel roxo brilhante sob a base suspensa
      const ringGeo = new THREE.RingGeometry(0.28, 0.48, 28);
      ringGeo.rotateX(-Math.PI / 2);
      this.leviosoRingMat = new THREE.MeshBasicMaterial({
        color: '#8b3dff',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.7,
        depthWrite: false
      });
      this.leviosoRingMesh = new THREE.Mesh(ringGeo, this.leviosoRingMat);
      this.leviosoRingMesh.name = 'spell-ignore-raycast';
      this.leviosoRingMesh.position.y = 0.08;
      this.leviosoAuraGroup.add(this.leviosoRingMesh);

      this.attachedFxGroup.add(this.leviosoAuraGroup);
    },

    /**
     * Cria a malha/marca verde e os espinhos de agonia ao redor do torso do boneco (conforme crucio.tiff).
     * Na simples aparece metade dos espinhos; na completa, todos.
     */
    setupCrucioResidualMark() {
      this.crucioAuraGroup = new THREE.Group();
      this.crucioAuraGroup.name = 'crucio-mark';
      this.crucioAuraGroup.visible = false;
      this.crucioAuraGroup.position.set(0, 1.18, 0);

      // Esfera em wireframe (grade esverdeada que envolve o torso/cabeça como no desenho de crucio.tiff)
      const cageGeo = new THREE.IcosahedronGeometry(0.62, 2);
      this.crucioCageMat = new THREE.MeshBasicMaterial({
        color: '#2be84a',
        wireframe: true,
        transparent: true,
        opacity: 0.65
      });
      this.crucioCageMesh = new THREE.Mesh(cageGeo, this.crucioCageMat);
      this.crucioCageMesh.name = 'spell-ignore-raycast';
      this.crucioAuraGroup.add(this.crucioCageMesh);

      // Espinhos e raios verdes saindo do torso durante o efeito ativo
      this.crucioSpikes = [];
      const spikeGeo = new THREE.ConeGeometry(0.025, 0.32, 5);
      spikeGeo.userData = { shared: true };
      this.sharedBurstGeos.cruSpike = spikeGeo;

      for (let i = 0; i < 14; i++) {
        const sMat = new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? '#2be84a' : '#a6ffba',
          transparent: true,
          opacity: 0.9
        });
        const sMesh = new THREE.Mesh(spikeGeo, sMat);
        sMesh.name = 'spell-ignore-raycast';
        const angle = (i / 14) * Math.PI * 2;
        const yOff = ((i % 5) - 2) * 0.14;
        sMesh.position.set(Math.cos(angle) * 0.42, yOff, Math.sin(angle) * 0.32);
        sMesh.rotation.z = angle - Math.PI / 2;
        this.crucioAuraGroup.add(sMesh);
        this.crucioSpikes.push({ mesh: sMesh, mat: sMat, baseAngle: angle, phase: i * 0.7, completa: i % 2 === 1 });
      }

      this.attachedFxGroup.add(this.crucioAuraGroup);
    },

    // ---------------------------------------------------------------- Barra de vida

    /**
     * Barra presa ao boneco, voltada para o jogador só pelo eixo Y. Placa 0,80 × 0,115 m com filete
     * de latão, trilha 0,74 × 0,056 m com divisórias a cada 50 pontos, barra fantasma e contador.
     */
    criarBarra() {
      const grupo = new THREE.Group();
      grupo.name = 'barra-vida-boneco';
      let ordem = 10;
      const plano = (largura, altura, cor, opacidade, z, ancoraEsquerda = false) => {
        const geo = new THREE.PlaneGeometry(largura, altura);
        if (ancoraEsquerda) geo.translate(largura / 2, 0, 0);
        const mat = new THREE.MeshBasicMaterial({
          color: cor, transparent: true, opacity: opacidade, depthWrite: false, fog: false, toneMapped: false
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.name = 'spell-ignore-raycast';
        mesh.position.z = z;
        mesh.renderOrder = ordem++;
        grupo.add(mesh);
        return mesh;
      };

      const LARGURA = 0.74;
      plano(0.812, 0.127, '#d3ac69', 1, 0);
      plano(0.80, 0.115, '#1a302f', 0.92, 0.001);
      plano(LARGURA, 0.056, '#0d1a19', 1, 0.002);
      const fantasma = plano(LARGURA, 0.056, '#fff1ac', 0.9, 0.003, true);
      const preenchimento = plano(LARGURA, 0.056, CORES_BARRA.alta, 1, 0.004, true);
      fantasma.position.x = preenchimento.position.x = -LARGURA / 2;
      for (let k = 1; k < 5; k++) {
        const divisoria = plano(0.004, 0.056, '#1a302f', 0.85, 0.005);
        divisoria.position.x = -LARGURA / 2 + (LARGURA * k) / 5;
      }

      // Contador "250 / 250" desenhado num canvas, sem acentos.
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 48;
      const textura = new THREE.CanvasTexture(canvas);
      textura.colorSpace = THREE.SRGBColorSpace;
      const texto = plano(0.26, 0.26 * 48 / 256, '#ffffff', 1, 0.006);
      texto.material.map = textura;

      this.sceneEl.object3D.add(grupo);
      this.barra = {
        grupo, preenchimento, fantasma, texto, canvas, textura,
        fantasmaDe: this.data.vidaMaxima, fantasmaTempo: 1, valorMostrado: null,
        piscar: 0, oculta: false
      };
      this._camPos = new THREE.Vector3();
      this._bonecoPos = new THREE.Vector3();
      this.desenharContador();
    },

    desenharContador() {
      const b = this.barra;
      const valor = Math.ceil(this.vida);
      if (b.valorMostrado === valor) return;
      b.valorMostrado = valor;
      const ctx = b.canvas.getContext('2d');
      ctx.clearRect(0, 0, b.canvas.width, b.canvas.height);
      ctx.font = 'bold 34px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(13, 26, 25, 0.85)';
      const rotulo = `${valor} / ${this.data.vidaMaxima}`;
      ctx.strokeText(rotulo, 128, 26);
      ctx.fillStyle = '#f8f4e6';
      ctx.fillText(rotulo, 128, 26);
      b.textura.needsUpdate = true;
    },

    atualizarBarra(dt) {
      const b = this.barra;
      const dummyObj = this.dummyEl.object3D;
      dummyObj.getWorldPosition(this._bonecoPos);
      b.grupo.position.set(this._bonecoPos.x, this._bonecoPos.y + this.data.alturaBarra, this._bonecoPos.z);
      const camera = this.sceneEl.camera;
      if (camera) {
        camera.getWorldPosition(this._camPos);
        b.grupo.rotation.set(0, Math.atan2(this._camPos.x - b.grupo.position.x, this._camPos.z - b.grupo.position.z), 0);
      }

      const max = this.data.vidaMaxima;
      const fracao = Math.max(0, this.vida) / max;
      b.fantasmaTempo = Math.min(1, b.fantasmaTempo + dt / 0.35);
      const fantasma = THREE.MathUtils.lerp(b.fantasmaDe, this.vida, b.fantasmaTempo);
      b.preenchimento.scale.x = Math.max(1e-4, fracao);
      b.fantasma.scale.x = Math.max(1e-4, Math.max(fantasma, this.vida) / max);
      b.preenchimento.material.color.set(fracao > 0.5 ? CORES_BARRA.alta : fracao > 0.25 ? CORES_BARRA.media : CORES_BARRA.baixa);

      // Ao zerar: pisca em vermelho e some até a recomposição.
      if (b.piscar > 0) {
        b.piscar = Math.max(0, b.piscar - dt);
        b.preenchimento.scale.x = 1;
        b.preenchimento.material.color.set(CORES_BARRA.baixa);
        b.grupo.visible = Math.floor(b.piscar / 0.075) % 2 === 0;
        if (b.piscar === 0) b.oculta = true;
      } else {
        b.grupo.visible = !b.oculta;
      }
      this.desenharContador();
    },

    // ---------------------------------------------------------------- Vida e dano

    /** Aplica dano à vida. Durante a queda o boneco não recebe dano. Devolve o dano aplicado. */
    aplicarDano(valor, origem = {}) {
      if (!(valor > 0) || this.quedaState) return 0;
      if (!this.barra) {
        this.el.emit('boneco-dano', {
          ...origem, dano: valor, vida: this.vida, vidaMaxima: this.data.vidaMaxima
        }, true);
        return valor;
      }
      const antes = this.vida;
      this.vida = Math.max(0, this.vida - valor);
      const aplicado = antes - this.vida;
      // A barra fantasma recua a partir do valor que estava na tela.
      const b = this.barra;
      b.fantasmaDe = Math.max(THREE.MathUtils.lerp(b.fantasmaDe, antes, b.fantasmaTempo), this.vida);
      b.fantasmaTempo = 0;
      this.el.emit('boneco-dano', {
        ...origem, dano: aplicado, vida: this.vida, vidaMaxima: this.data.vidaMaxima
      }, true);
      if (this.vida <= 0) this.derrubar();
      return aplicado;
    },

    /** Vida zerada: o boneco cai para trás, fica no chão e se levanta com a vida cheia. */
    derrubar() {
      const liftY = this.dummyEl ? this.dummyEl.object3D.position.y - this.basePos.y : 0;
      this.leviosoState = null;
      this.crucioState = null;
      this.recuoState = null;
      this.empurraoState = null;
      this.descongelar();
      this.danosContinuos = [];
      this.leviosoAuraGroup.visible = false;
      this.crucioAuraGroup.visible = false;
      this.encerrarModeloCrucio();
      this.dummyEl.components?.queimando?.apagar?.();
      // Puxado pelo Accio, cai onde está e só volta à base depois de se levantar.
      if (this.accioState) this.accioState.fase = 'caido';
      this.quedaState = {
        elapsed: 0,
        startY: Math.max(0, liftY),
        roll: (Math.random() - 0.5) * 0.3,
        total: this.data.tempoRecomposicao
      };
      this.barra.piscar = 0.45;
      this.el.emit('boneco-derrubado', { vidaMaxima: this.data.vidaMaxima }, true);
    },

    recompor() {
      this.quedaState = null;
      if (this.accioState) this.iniciarVoltaAccio(false);
      this.vida = this.data.vidaMaxima;
      this.barra.oculta = false;
      this.barra.piscar = 0;
      this.barra.fantasmaDe = this.vida;
      this.barra.fantasmaTempo = 1;
      this.el.emit('boneco-recomposto', { vida: this.vida }, true);
      this.el.emit('boneco-reset', { feitico: 'queda' }, true);
    },

    /** Inicia ou atualiza o dano contínuo de um feitiço (Crucio; Confringo sem o componente `queimando`). */
    iniciarContinuo(feitico, conjuracao, continuo) {
      this.danosContinuos = this.danosContinuos.filter(d => d.feitico !== feitico);
      this.danosContinuos.push({
        feitico, conjuracao, ...continuo, elapsed: 0, aplicado: 0, pulso: 1
      });
    },

    /** Promove um dano contínuo em andamento: o restante do novo total segue nos pulsos seguintes. */
    promoverContinuo(feitico, continuo) {
      const atual = this.danosContinuos.find(d => d.feitico === feitico);
      if (!atual) return false;
      Object.assign(atual, continuo, { conjuracao: 'completa' });
      return true;
    },

    atualizarContinuos(dt) {
      for (let i = this.danosContinuos.length - 1; i >= 0; i--) {
        const d = this.danosContinuos[i];
        d.elapsed += dt;
        while (d.pulso * d.intervalo <= d.elapsed + 1e-6 && d.pulso * d.intervalo <= d.duracao + 1e-6) {
          const alvo = d.total * Math.min(1, (d.pulso * d.intervalo) / d.duracao);
          const parcela = alvo - d.aplicado;
          d.aplicado = alvo;
          d.pulso++;
          if (d.feitico === 'crucio') this.pulsoCrucio = 1;
          this.aplicarDano(parcela, { feitico: d.feitico, conjuracao: d.conjuracao, continuo: true });
          if (this.quedaState) return;
        }
        if (d.elapsed >= d.duracao) this.danosContinuos.splice(i, 1);
      }
    },

    // ---------------------------------------------------------------- Eventos

    onSpellHit(event) {
      const detail = event?.detail || {};
      if (this.quedaState) return;
      const key = normalizeSpellKey(detail.feitico);
      const p = toVector3(detail.ponto, new THREE.Vector3(this.basePos.x, this.basePos.y + 1.2, this.basePos.z));
      const d = toVector3(detail.direcao, new THREE.Vector3(0, 0, -1));
      this.reagir(key, p, d, tipoConjuracao(detail.conjuracao), {
        cor: detail.cor, area: !!detail.area, corte: detail.corte, promocao: !!detail.promocao,
        disparo: detail.disparo ?? null
      });
    },

    /** Objeto arremessado pelo jogador: o dano já vem calculado. */
    onObjetoImpacto(event) {
      const detail = event?.detail || {};
      if (this.quedaState) return;
      const direcao = toVector3(detail.direcao, new THREE.Vector3(0, 0, -1));
      const ponto = toVector3(detail.ponto, new THREE.Vector3(this.basePos.x, this.basePos.y + 1.1, this.basePos.z));
      const conjuracao = tipoConjuracao(detail.conjuracao ?? detail.tipoConjuracao);
      const dano = Number(detail.dano) || 0;
      this.iniciarRecuo(-0.16 - Math.min(0.3, dano / 300), 0.9, null);
      this.iniciarEmpurrao(direcao, Math.min(0.3, 0.06 + dano / 400), 0.9);
      this.estourarPalha(ponto, 10);
      const aplicado = this.aplicarDano(dano, { objeto: detail.objeto || null, conjuracao });
      this.el.emit('boneco-reagiu', {
        objeto: detail.objeto || null, conjuracao, dano: aplicado, vida: this.vida,
        ponto: { x: ponto.x, y: ponto.y, z: ponto.z }
      }, true);
    },

    /** Dano contínuo emitido no boneco, por exemplo a queimadura do componente `queimando`. */
    onFeiticoDano(event) {
      const detail = event?.detail || {};
      this.aplicarDano(Number(detail.dano) || 0, {
        feitico: detail.feitico || null, conjuracao: tipoConjuracao(detail.conjuracao),
        origem: detail.origem || 'continuo', continuo: true
      });
    },

    /**
     * Voz confirmada depois do disparo. Se o efeito ainda estiver em voo, a promoção vale para ele
     * e o acerto já chega completo; se já acertou como simples, aplica a diferença uma única vez.
     */
    onConjuracao(event) {
      const detail = event?.detail || {};
      if (detail.momento !== 'voz' || detail.tipo !== 'completa' || this.quedaState) return;
      const key = normalizeSpellKey(detail.feitico);
      const efeitos = this.sceneEl.components['efeitos-feiticos'];
      // Só o acerto do disparo promovido. Se esse disparo errou ou ainda está em voo, nenhum outro
      // acerto do mesmo feitiço é promovido; sem ID, nada é promovido.
      const disparo = detail.disparo ?? efeitos?.disparoPromovido?.(key, detail) ?? null;
      if (disparo == null) return;
      const registro = this.acertosPorDisparo.get(disparo);
      if (!registro || registro.feitico !== key || registro.conjuracao !== 'simples' || registro.promovido) return;
      if (this.relogio - registro.tempo > this.data.janelaPromocao) return;
      registro.promovido = true;
      this.reagir(key, registro.ponto, registro.direcao, 'completa', {
        promocao: true, cor: registro.cor, corte: registro.corte, decorrido: this.relogio - registro.tempo
      });
    },

    /**
     * Aplica o dano e a reação de um feitiço. Com `promocao`, aplica só a diferença entre a
     * simples já recebida e a completa, mais o bônus visual da completa.
     */
    reagir(key, ponto, direcao, conjuracao, opcoes = {}) {
      const dano = danoFeitico(key, conjuracao);
      const base = opcoes.promocao ? danoFeitico(key, 'simples') : null;
      const completa = conjuracao === 'completa';
      const hitPoint = ponto.clone();

      if (key === 'levioso') {
        this.triggerLevioso(dano.erguer || this.data.levitateHoldTime, completa, opcoes.promocao);
      } else if (key === 'bombarda') {
        this.triggerBombarda(hitPoint, completa);
      } else if (key === 'crucio') {
        this.triggerCrucio(completa, opcoes.promocao, direcao);
      } else if (key === 'expelliarmus') {
        this.triggerExpelliarmus(direcao, completa, opcoes.promocao);
      } else if (key === 'confringo') {
        this.triggerConfringo(hitPoint, direcao, completa);
      } else if (key === 'diffindo') {
        this.triggerDiffindo(hitPoint, direcao, completa, opcoes.corte);
      } else if (key === 'glacius') {
        this.triggerGlacius(completa, opcoes.decorrido || 0);
      } else if (key === 'depulso') {
        this.triggerDepulso(direcao, completa);
      }

      // Dano contínuo: o Crucio fica no boneco; a queimadura do Confringo fica com o componente
      // `queimando` quando ele está carregado.
      const queimandoNoAlvo = key === 'confringo' && AFRAME.components.queimando;
      if (dano.continuo && !queimandoNoAlvo) {
        if (!(opcoes.promocao && this.promoverContinuo(key, dano.continuo))) {
          this.iniciarContinuo(key, conjuracao, dano.continuo);
        }
      }
      if (this.crucioState && key === 'crucio') {
        this.crucioState.residualDuration = Math.max(0, (dano.continuo?.duracao || 2) - this.crucioState.activeDuration);
      }

      const imediato = Math.max(0, dano.imediato - (base ? base.imediato : 0));
      const aplicado = this.aplicarDano(imediato, { feitico: key, conjuracao, area: !!opcoes.area, promocao: !!opcoes.promocao });

      if (!opcoes.promocao && opcoes.disparo != null) {
        for (const [id, r] of this.acertosPorDisparo) {
          if (this.relogio - r.tempo > this.data.janelaPromocao) this.acertosPorDisparo.delete(id);
        }
        // A área da Bombarda no boneco não substitui o acerto direto do mesmo disparo.
        if (!(opcoes.area && this.acertosPorDisparo.has(opcoes.disparo))) this.acertosPorDisparo.set(opcoes.disparo, {
          feitico: key,
          conjuracao, tempo: this.relogio, ponto: hitPoint.clone(), direcao: direcao.clone(),
          cor: opcoes.cor || null, corte: opcoes.corte || null, promovido: false
        });
      }

      this.el.emit('boneco-reagiu', {
        feitico: key,
        cor: opcoes.cor || null,
        ponto: { x: hitPoint.x, y: hitPoint.y, z: hitPoint.z },
        conjuracao,
        dano: aplicado,
        vida: this.vida,
        area: !!opcoes.area,
        promocao: !!opcoes.promocao
      }, true);
    },

    /** Compatibilidade com chamadas diretas: reação simples, sem dados extras. */
    aplicarFeitico(feitico, pontoImpacto, direcao, cor) {
      const ponto = pontoImpacto instanceof THREE.Vector3
        ? pontoImpacto
        : toVector3(pontoImpacto, new THREE.Vector3(this.basePos.x, this.basePos.y + 1.2, this.basePos.z));
      const dir = direcao instanceof THREE.Vector3 ? direcao : toVector3(direcao, new THREE.Vector3(0, 0, -1));
      this.reagir(normalizeSpellKey(feitico), ponto, dir, 'simples', { cor });
    },

    // ---------------------------------------------------------------- Reações

    /**
     * LEVIOSO: sobe até +1,50 m, flutua por `segundos` com aura roxa e desce suavemente.
     * Na promoção, estende o tempo no ar em vez de recomeçar a subida.
     */
    triggerLevioso(segundos, completa, promocao) {
      const st = this.leviosoState;
      if (promocao && st && st.elapsed <= st.riseTime + st.holdTime) {
        st.holdTime += Math.max(0, segundos - st.segundos);
        st.segundos = segundos;
        st.completa = true;
        this.leviosoEspiralGroup.visible = true;
        return;
      }
      const currentY = this.dummyEl ? this.dummyEl.object3D.position.y - this.basePos.y : 0;
      this.leviosoState = {
        elapsed: 0,
        startY: Math.max(0, currentY),
        targetY: this.data.levitateHeight,
        riseTime: this.data.levitateRiseTime,
        holdTime: segundos,
        segundos,
        dropTime: this.data.levitateDropTime,
        completa
      };
      this.leviosoAuraGroup.visible = true;
      this.leviosoEspiralGroup.visible = completa;
    },

    /**
     * ACCIO: `accio-puxada` {conjuracao, destino}. O peito do boneco vai até o destino (1,6 a 2,0 m
     * diante da cabeça do jogador, na altura do peito, calculado por `laco-feiticos`), flutua para permitir combo e depois volta à base.
     */
    onAccioPuxada(event) {
      const detail = event.detail || {};
      if (event.target !== this.el || this.quedaState || !detail.destino) return;
      const completa = detail.conjuracao === 'completa';
      const destino = toVector3(detail.destino, this.basePos);
      const alvo = new THREE.Vector3(
        destino.x - this.basePos.x,
        Math.max(0, destino.y - this.basePos.y - this.data.accioAlturaPeito),
        destino.z - this.basePos.z
      );
      const atual = this.dummyEl.object3D.position.clone().sub(this.basePos);
      atual.y = Math.max(0, atual.y);
      this.accioState = {
        fase: 'vindo',
        elapsed: 0,
        completa,
        atual,
        alvo,
        velocidade: completa ? this.data.accioVelocidadeCompleta : this.data.accioVelocidadeSimples,
        flutuar: completa ? this.data.accioFlutuarCompleta : this.data.accioFlutuarSimples
      };
      this.el.emit('boneco-reagiu', { feitico: 'accio', conjuracao: completa ? 'completa' : 'simples' }, true);
    },

    /** Volta à base a ~2,5 m/s; depois da queda, já parte do chão. */
    iniciarVoltaAccio(doAr) {
      const st = this.accioState;
      if (!st) return;
      const origem = st.atual.clone();
      if (!doAr) origem.y = 0;
      st.fase = 'voltando';
      st.elapsed = 0;
      st.origem = origem;
      st.duracao = THREE.MathUtils.clamp(origem.length() / 2.5, 0.8, 2.5);
    },

    /** PROVISÓRIO: casca de gelo do Glacius, um cilindro translúcido em volta do boneco. */
    setupGeloGlacius() {
      this.geloGroup = new THREE.Group();
      this.geloGroup.name = 'glacius-gelo';
      this.geloGroup.visible = false;
      this.geloMat = new THREE.MeshBasicMaterial({
        color: '#bfefff', transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide
      });
      const casca = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 1.9, 8, 1), this.geloMat);
      casca.position.y = 0.95;
      casca.name = 'spell-ignore-raycast';
      this.geloGroup.add(casca);
      this.attachedFxGroup.add(this.geloGroup);
    },

    /**
     * GLACIUS (PROVISÓRIO): congela a pose atual. Um novo Glacius estende o tempo até o da conjuração
     * mais forte, sem encurtar o que resta. Na promoção pela voz, `decorrido` (s) é o tempo desde o
     * impacto do mesmo disparo: o gelo passa a durar 5 s contados do impacto, e não da voz.
     */
    triggerGlacius(completa, decorrido = 0) {
      const duracao = completa ? 5 : 3;
      const restante = duracao - decorrido;
      if (restante <= 0) return;
      const st = this.congeladoState;
      if (st) {
        st.restante = Math.max(st.restante, restante);
        st.completa = st.completa || completa;
      } else {
        this.congeladoState = { restante, completa };
      }
      this.geloGroup.visible = true;
      this.el.emit('boneco-congelado', { duracao, conjuracao: completa ? 'completa' : 'simples' }, true);
    },

    descongelar() {
      if (!this.congeladoState) return;
      this.congeladoState = null;
      this.geloGroup.visible = false;
      this.el.emit('boneco-descongelado', {}, true);
      this.el.emit('boneco-reset', { feitico: 'glacius' }, true);
    },

    /**
     * DEPULSO (PROVISÓRIO): quebra o gelo do Glacius na hora, empurra para longe do jogador e desfaz a
     * puxada do Accio.
     */
    triggerDepulso(direcao, completa) {
      this.descongelar();
      if (this.accioState && this.accioState.fase !== 'voltando' && this.accioState.fase !== 'caido') {
        this.iniciarVoltaAccio(true);
      }
      this.iniciarRecuo(completa ? -0.42 : -0.3, completa ? 1.2 : 1.0, 'depulso');
      this.iniciarEmpurrao(direcao, completa ? 1.4 : 0.8, completa ? 1.8 : 1.3);
    },

    iniciarRecuo(maxPitch, duration, feitico) {
      // Um recuo mais forte em andamento não é substituído por um mais fraco.
      if (this.recuoState && this.recuoState.maxPitch < maxPitch && this.recuoState.elapsed < this.recuoState.duration * 0.5) return;
      this.recuoState = {
        elapsed: 0,
        duration,
        maxPitch,
        maxRoll: (Math.random() - 0.5) * 0.18,
        feitico
      };
    },

    /** Deslocamento horizontal no sentido do golpe, com retorno à base. */
    iniciarEmpurrao(direcao, distancia, duracao) {
      const horizontal = new THREE.Vector3(direcao.x, 0, direcao.z);
      if (horizontal.lengthSq() < 1e-6) horizontal.set(0, 0, -1);
      horizontal.normalize();
      const atual = this.empurraoState;
      if (atual && atual.distancia > distancia && atual.elapsed < atual.duracao * 0.4) return;
      this.empurraoState = { elapsed: 0, distancia, duracao, direcao: horizontal };
    },

    /** Ponto de impacto no espaço do grupo de efeitos, limitado ao corpo do boneco. */
    impactoLocal(worldHitPoint) {
      this.worldFxGroup.updateWorldMatrix(true, false);
      const localImpact = this.worldFxGroup.worldToLocal(worldHitPoint.clone());
      const lift = this.dummyEl ? this.dummyEl.object3D.position.y - this.basePos.y : 0;
      localImpact.y = THREE.MathUtils.clamp(localImpact.y, 0.5 + lift, 1.65 + lift);
      localImpact.z = THREE.MathUtils.clamp(localImpact.z, -0.35, 0.45);
      return localImpact;
    },

    /**
     * BOMBARDA: Explosão multicolorida (vermelho #ff3b1f, amarelo #ffe066, ciano #66f2ff),
     * palha espalhada e recuo angular forte do torso na base. A completa amplia a explosão.
     */
    triggerBombarda(worldHitPoint, completa) {
      this.iniciarRecuo(completa ? -0.58 : -0.46, completa ? 1.6 : 1.35, 'bombarda');

      const explosionGroup = new THREE.Group();
      explosionGroup.position.copy(this.impactoLocal(worldHitPoint));
      if (completa) explosionGroup.scale.setScalar(1.45);

      const ringColors = ['#ff3b1f', '#ffe066', '#66f2ff'];
      const ringGeos = [this.sharedBurstGeos.ring0, this.sharedBurstGeos.ring1, this.sharedBurstGeos.ring2];
      const rings = [];
      for (let i = 0; i < 3; i++) {
        const rMat = new THREE.MeshBasicMaterial({
          color: ringColors[i],
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.95,
          depthWrite: false
        });
        const rMesh = new THREE.Mesh(ringGeos[i], rMat);
        rMesh.name = 'spell-ignore-raycast';
        rMesh.rotation.x = (i - 1) * 0.28;
        rMesh.rotation.y = (i - 1) * 0.22;
        explosionGroup.add(rMesh);
        rings.push({ mesh: rMesh, mat: rMat, speed: 2.6 + i * 0.65 });
      }

      const bolts = [];
      for (let i = 0; i < 18; i++) {
        const bMat = new THREE.MeshBasicMaterial({
          color: ringColors[i % 3],
          transparent: true,
          opacity: 0.95
        });
        const bMesh = new THREE.Mesh(this.sharedBurstGeos.bolt, bMat);
        bMesh.name = 'spell-ignore-raycast';
        const angle = (i / 18) * Math.PI * 2;
        const speed = 2.0 + (i % 3) * 0.85;
        const vel = new THREE.Vector3(
          Math.cos(angle) * speed,
          Math.sin(angle) * speed,
          ((i % 3) - 1) * 0.7
        );
        bMesh.rotation.z = angle - Math.PI / 2;
        explosionGroup.add(bMesh);
        bolts.push({ mesh: bMesh, mat: bMat, vel });
      }

      const straws = this.criarPalha(explosionGroup, 24);
      this.worldFxGroup.add(explosionGroup);
      this.activeBursts.push({
        group: explosionGroup,
        rings,
        bolts,
        straws,
        elapsed: 0,
        duration: 0.95
      });
    },

    criarPalha(grupo, quantidade) {
      const straws = [];
      for (let i = 0; i < quantidade; i++) {
        const sMat = new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? '#e6c26e' : '#c99e46',
          transparent: true,
          opacity: 0.95
        });
        const sMesh = new THREE.Mesh(this.sharedBurstGeos.straw, sMat);
        sMesh.name = 'spell-ignore-raycast';
        const theta = Math.random() * Math.PI * 2;
        const speed = 1.4 + Math.random() * 2.2;
        const vel = new THREE.Vector3(
          Math.cos(theta) * speed,
          1.0 + Math.random() * 2.0,
          Math.sin(theta) * speed + 0.6
        );
        const rotVel = new THREE.Vector3(
          (Math.random() - 0.5) * 10,
          (Math.random() - 0.5) * 10,
          (Math.random() - 0.5) * 10
        );
        grupo.add(sMesh);
        straws.push({ mesh: sMesh, mat: sMat, vel, rotVel });
      }
      return straws;
    },

    /** Palha solta no ponto do golpe, sem anéis nem raios. */
    estourarPalha(worldHitPoint, quantidade) {
      const grupo = new THREE.Group();
      grupo.position.copy(this.impactoLocal(worldHitPoint));
      const straws = this.criarPalha(grupo, quantidade);
      this.worldFxGroup.add(grupo);
      this.activeBursts.push({ group: grupo, rings: [], bolts: [], straws, elapsed: 0, duration: 0.8 });
    },

    /**
     * CRUCIO: contrações enquanto o feixe dura (~2 s) e marca verde até o fim do dano contínuo.
     * Na promoção, o estado em andamento passa a completo e a marca dura até o novo fim.
     */
    /**
     * Clona a peça do modelo de efeito do feitiço em `opcoes.pai` ({pai, posicao, quaternion ou
     * direcao, escala, completa}) e a guarda para o tick. Sem o modelo pronto, devolve null e quem
     * chama desenha o efeito procedural.
     */
    instanciarModelo(feitico, peca, opcoes) {
      const modelos = AFRAME.components['efeitos-feiticos']?.modelos;
      if (!modelos) return null;
      const quaternion = opcoes.quaternion || (opcoes.direcao ? modelos.orientacao(opcoes.direcao) : null);
      const instancia = modelos.instanciar(feitico, peca, { ...opcoes, quaternion });
      if (instancia) this.efeitosModelo.push(instancia);
      return instancia;
    },

    /**
     * Tronco do boneco no espaço do próprio elemento, para efeitos presos ao corpo (o fogo do
     * `queimando`): {x, z (centro), meiaLargura, meiaProfundidade, quadril, cintura, ombro, topo}.
     * Medido uma vez nos vértices do modelo; a largura vem da cintura, sem os braços. Null sem o modelo.
     */
    troncoLocal() {
      const malha = this.el.getObject3D('mesh');
      if (!malha) return null;
      if (this.tronco && this.troncoMalha === malha) return this.tronco;
      const objeto = this.el.object3D;
      objeto.updateWorldMatrix(true, true);
      const inversa = objeto.matrixWorld.clone().invert();
      const matriz = new THREE.Matrix4();
      const v = new THREE.Vector3();
      const pontos = [];
      malha.traverse(n => {
        const posicoes = n.isMesh && n.geometry?.attributes?.position;
        if (!posicoes) return;
        matriz.multiplyMatrices(inversa, n.matrixWorld);
        for (let i = 0; i < posicoes.count; i++) {
          v.fromBufferAttribute(posicoes, i).applyMatrix4(matriz);
          pontos.push(v.x, v.y, v.z);
        }
      });
      if (!pontos.length) return null;
      let base = Infinity;
      let topo = -Infinity;
      for (let i = 1; i < pontos.length; i += 3) {
        base = Math.min(base, pontos[i]);
        topo = Math.max(topo, pontos[i]);
      }
      const altura = topo - base;
      // Cintura: faixa de 46 % a 54 % da altura, abaixo das mãos pendentes.
      const faixa = new THREE.Box3();
      for (let i = 0; i < pontos.length; i += 3) {
        const y = pontos[i + 1];
        if (y >= base + 0.46 * altura && y <= base + 0.54 * altura) faixa.expandByPoint(v.set(pontos[i], y, pontos[i + 2]));
      }
      if (faixa.isEmpty()) return null;
      this.troncoMalha = malha;
      this.tronco = {
        x: (faixa.min.x + faixa.max.x) / 2,
        z: (faixa.min.z + faixa.max.z) / 2,
        meiaLargura: (faixa.max.x - faixa.min.x) / 2,
        meiaProfundidade: (faixa.max.z - faixa.min.z) / 2,
        quadril: base + 0.42 * altura,
        cintura: base + 0.54 * altura,
        ombro: base + 0.7 * altura,
        topo
      };
      return this.tronco;
    },

    /** A marca do Crucio em modelo começa a sumir. */
    encerrarModeloCrucio() {
      if (this.crucioModelo) this.crucioModelo.encerrar();
      this.crucioModelo = null;
    },

    triggerCrucio(completa, promocao, direcao) {
      if (promocao && this.crucioState) {
        this.crucioState.completa = true;
        if (this.crucioModelo) this.crucioModelo.escala.setScalar(1.3);
        return;
      }
      this.crucioState = {
        elapsed: 0,
        activeDuration: 2.0,
        residualDuration: 2.0,
        completa
      };
      this.encerrarModeloCrucio();
      // Peito aberto (+Z da peça) voltado para quem lançou, só no giro em Y.
      let quaternion = null;
      if (direcao && Math.hypot(direcao.x, direcao.z) > 1e-6) {
        const mundo = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-direcao.x, -direcao.z));
        quaternion = this.dummyEl.object3D.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(mundo);
      }
      // Arcos 6 cm à frente (+Z da peça, para quem lançou), para não sumirem atrás do corpo.
      const posicao = this.crucioAuraGroup.position.clone()
        .add(new THREE.Vector3(0, 0, 0.06).applyQuaternion(quaternion || new THREE.Quaternion()));
      this.crucioModelo = this.instanciarModelo('crucio', 'marca', {
        pai: this.attachedFxGroup, posicao, quaternion, escala: completa ? 1.3 : 1, completa
      });
      this.crucioAuraGroup.visible = !this.crucioModelo;
    },

    /**
     * EXPELLIARMUS: A varinha de treino se desprende da mão do boneco, gira em arco parabólico,
     * quica ao lado da base e retorna à mão após ~2.5 s. A completa empurra o boneco para trás.
     */
    triggerExpelliarmus(direcao, completa, promocao) {
      this.iniciarEmpurrao(direcao, completa ? 0.42 : 0.12, completa ? 1.3 : 0.8);
      if (promocao) {
        this.iniciarRecuo(-0.3, 0.8, null);
        return;
      }
      this.prepararVarinhaDoModelo();
      const currentLiftY = this.dummyEl ? (this.dummyEl.object3D.position.y - this.basePos.y) : 0;
      const startPos = this.propWandRestPos.clone();
      startPos.y += currentLiftY;

      if (this.propWandGroup.parent !== this.worldFxGroup) {
        this.worldFxGroup.add(this.propWandGroup);
      }
      this.propWandGroup.position.copy(startPos);
      this.propWandGroup.rotation.copy(this.propWandRestRot);
      this.propWandGroup.visible = true;
      for (const malha of this.varinhaModelo || []) malha.visible = false;

      this.expelliarmusState = {
        elapsed: 0,
        flightTime: 0.95,
        groundHoldTime: 1.55,
        totalDuration: 2.5,
        startPos,
        vel: new THREE.Vector3((completa ? 1.6 : 1.15) * Math.sign(startPos.x || 1), completa ? 2.9 : 2.35, 0.45),
        gravity: -7.8,
        spin: new THREE.Vector3(11.5, 6.0, -14.0),
        landed: false
      };
      this.iniciarRecuo(completa ? -0.3 : -0.18, completa ? 0.85 : 0.65, null);
    },

    /**
     * CONFRINGO: estouro de fogo no ponto de impacto (laranja #ff7b00, magenta #d90467 e núcleo
     * #fff6cc) com línguas de chama que sobem. A queimadura que fica no alvo é do componente
     * `queimando`.
     */
    triggerConfringo(worldHitPoint, direcao, completa) {
      this.iniciarRecuo(completa ? -0.36 : -0.24, completa ? 1.1 : 0.85, 'confringo');
      const grupo = new THREE.Group();
      grupo.position.copy(this.impactoLocal(worldHitPoint));
      const escala = completa ? 1.35 : 0.85;
      // O grupo de efeitos acompanha o giro da base; a direção vem no mundo.
      const direcaoLocal = direcao.clone().applyQuaternion(this.worldFxGroup.quaternion.clone().invert());
      if (this.instanciarModelo('confringo', 'impacto', {
        pai: this.worldFxGroup, posicao: grupo.position, direcao: direcaoLocal, escala, completa
      })) return;

      const flashMat = new THREE.MeshBasicMaterial({ color: '#ff7b00', transparent: true, opacity: 0.85, depthWrite: false });
      const flash = new THREE.Mesh(this.sharedBurstGeos.flash, flashMat);
      flash.name = 'spell-ignore-raycast';
      flash.scale.setScalar(0.05);
      grupo.add(flash);
      const nucleoMat = new THREE.MeshBasicMaterial({ color: '#fff6cc', transparent: true, opacity: 0.95, depthWrite: false });
      const nucleo = new THREE.Mesh(this.sharedBurstGeos.flash, nucleoMat);
      nucleo.name = 'spell-ignore-raycast';
      nucleo.scale.setScalar(0.03);
      grupo.add(nucleo);

      const chamas = [];
      const paleta = ['#ff7b00', '#d90467', '#ffb347', '#fff6cc'];
      const quantidade = completa ? 26 : 14;
      for (let i = 0; i < quantidade; i++) {
        const mat = new THREE.MeshBasicMaterial({ color: paleta[i % paleta.length], transparent: true, opacity: 0.95, depthWrite: false });
        const mesh = new THREE.Mesh(this.sharedBurstGeos.flame, mat);
        mesh.name = 'spell-ignore-raycast';
        const vel = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.6, Math.random() - 0.5)
          .normalize().addScaledVector(direcaoLocal, -0.5).normalize().multiplyScalar((1.1 + Math.random() * 1.4) * escala);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vel.clone().normalize());
        mesh.scale.setScalar(escala * (0.7 + Math.random() * 0.6));
        grupo.add(mesh);
        chamas.push({ mesh, mat, vel });
      }

      this.worldFxGroup.add(grupo);
      this.activeBursts.push({
        group: grupo, rings: [], bolts: [], straws: [], elapsed: 0, duration: completa ? 0.9 : 0.65,
        chamas, flash: { mesh: flash, mat: flashMat, tamanho: 0.55 * escala }, nucleo: { mesh: nucleo, mat: nucleoMat, tamanho: 0.22 * escala }
      });
    },

    /**
     * DIFFINDO: rasgo em safira (#2563eb) com fio branco-gelo (#f0f7ff) e contorno (#0f2466),
     * preso ao boneco na orientação do corte. Curto na simples (0,6×) e longo na completa (1,5×).
     */
    triggerDiffindo(worldHitPoint, direcao, completa, corte) {
      this.iniciarRecuo(completa ? -0.28 : -0.16, 0.7, 'diffindo');
      const dummyObj = this.dummyEl.object3D;
      dummyObj.updateWorldMatrix(true, false);
      const ponto = dummyObj.worldToLocal(worldHitPoint.clone().addScaledVector(direcao, -0.02));
      ponto.y = THREE.MathUtils.clamp(ponto.y, 0.45, 1.75);

      // O rasgo fica no plano voltado para quem lançou, com X horizontal à direita do jogador,
      // girado pelo ângulo do corte (positivo no sentido anti-horário visto pelo jogador).
      const frente = direcao.clone().normalize();
      const direita = new THREE.Vector3().crossVectors(frente, new THREE.Vector3(0, 1, 0));
      if (direita.lengthSq() < 1e-6) direita.set(1, 0, 0);
      direita.normalize();
      const cima = new THREE.Vector3().crossVectors(direita, frente).normalize();
      const quaternionMundo = new THREE.Quaternion().setFromRotationMatrix(
        new THREE.Matrix4().makeBasis(direita, cima, frente.clone().negate()));
      const quaternionBoneco = dummyObj.getWorldQuaternion(new THREE.Quaternion());
      const angulo = THREE.MathUtils.degToRad(typeof corte?.angulo === 'number' && Number.isFinite(corte.angulo) ? corte.angulo : 35);

      const grupo = new THREE.Group();
      grupo.position.copy(ponto);
      grupo.quaternion.copy(quaternionBoneco.invert().multiply(quaternionMundo));
      grupo.rotateZ(angulo);
      const comprimento = completa ? 0.75 : 0.3;
      // A marca simples fica 1,3× mais espessa (Y) para o fio claro não se partir de longe.
      const marca = this.instanciarModelo('diffindo', 'marca', {
        pai: this.attachedFxGroup, posicao: ponto, quaternion: grupo.quaternion,
        escala: [comprimento, comprimento * (completa ? 1 : 1.3), comprimento], completa
      });
      if (marca) {
        const marcas = this.efeitosModelo.filter(i => i.feitico === 'diffindo' && i.peca === 'marca');
        while (marcas.length > 6) {
          const antiga = marcas.shift();
          antiga.remover();
          this.efeitosModelo.splice(this.efeitosModelo.indexOf(antiga), 1);
        }
        this.estourarPalha(worldHitPoint, completa ? 12 : 6);
        return;
      }
      grupo.scale.set(0.05, comprimento * (completa ? 0.16 : 0.12), 1);

      const camada = (cor, sx, sy, z, opacidade) => {
        const mat = new THREE.MeshBasicMaterial({ color: cor, transparent: true, opacity: opacidade, depthWrite: false, side: THREE.DoubleSide });
        const mesh = new THREE.Mesh(this.sharedBurstGeos.rasgo, mat);
        mesh.name = 'spell-ignore-raycast';
        mesh.scale.set(sx, sy, 1);
        mesh.position.z = z;
        grupo.add(mesh);
        return mat;
      };
      const materiais = [
        camada('#0f2466', 1.08, 1.5, 0, 0.95),
        camada('#2563eb', 1, 1, 0.002, 0.98),
        camada('#f0f7ff', 0.86, 0.28, 0.004, 1)
      ];
      this.attachedFxGroup.add(grupo);
      this.rasgos.push({ grupo, materiais, elapsed: 0, comprimento, duracao: 4, abertura: 0.12 });
      while (this.rasgos.length > 6) this.removerRasgo(0);

      // Fiapos de palha soltos pelo corte.
      this.estourarPalha(worldHitPoint, completa ? 12 : 6);
    },

    removerRasgo(indice) {
      const rasgo = this.rasgos[indice];
      if (rasgo.grupo.parent) rasgo.grupo.parent.remove(rasgo.grupo);
      disposeObject3D(rasgo.grupo);
      this.rasgos.splice(indice, 1);
    },

    resetDummyImmediate() {
      this.leviosoState = null;
      this.recuoState = null;
      this.crucioState = null;
      this.expelliarmusState = null;
      this.empurraoState = null;
      this.quedaState = null;
      this.accioState = null;
      this.congeladoState = null;
      if (this.geloGroup) this.geloGroup.visible = false;
      this.danosContinuos = [];
      this.vida = this.data.vidaMaxima;
      if (this.barra) {
        this.barra.oculta = false;
        this.barra.piscar = 0;
        this.barra.fantasmaDe = this.vida;
        this.barra.fantasmaTempo = 1;
      }
      while (this.rasgos?.length) this.removerRasgo(0);
      this.crucioModelo = null;
      for (let i = (this.efeitosModelo?.length || 0) - 1; i >= 0; i--) {
        const instancia = this.efeitosModelo[i];
        if (instancia.raiz.parent !== this.attachedFxGroup) continue;
        instancia.remover();
        this.efeitosModelo.splice(i, 1);
      }

      if (this.dummyEl && this.dummyEl.object3D) {
        this.dummyEl.object3D.position.copy(this.basePos);
        this.dummyEl.object3D.rotation.copy(this.baseRot);
        this.dummyEl.object3D.scale.set(1, 1, 1);
      }
      if (this.leviosoAuraGroup) this.leviosoAuraGroup.visible = false;
      if (this.crucioAuraGroup) this.crucioAuraGroup.visible = false;
      if (this.propWandGroup) this.mostrarVarinhaNaMao();
    },

    tick(time, delta) {
      if (!this.dummyEl || !this.dummyEl.object3D) return;
      const dt = Math.min(delta || 16, 100) / 1000;
      this.relogio += dt;
      this.baseRecente = false;
      const dummyObj = this.dummyEl.object3D;
      this.prepararVarinhaDoModelo();

      let offsetY = 0;
      let offsetX = 0;
      let offsetZ = 0;
      let rotX = this.baseRot.x;
      let rotY = this.baseRot.y;
      let rotZ = this.baseRot.z;
      let scaleX = 1;
      let scaleY = 1;
      let scaleZ = 1;

      this.atualizarContinuos(dt);

      // Glacius (PROVISÓRIO): congelado, os estados do corpo param no tempo e a pose fica fixa. O
      // empurrão (5) e a queda (6) seguem com o tempo real.
      if (this.congeladoState) {
        this.congeladoState.restante -= dt;
        this.geloMat.opacity = 0.35 * Math.min(1, Math.max(0, this.congeladoState.restante) / 0.4);
        if (this.congeladoState.restante <= 0) this.descongelar();
      }
      const dtCorpo = this.congeladoState ? 0 : dt;

      // 1. Máquina de estados: LEVIOSO (Subida -> Suspensão em +1.50 m -> Descida)
      if (this.leviosoState) {
        const st = this.leviosoState;
        st.elapsed += dtCorpo;
        const t1 = st.riseTime;
        const t2 = st.riseTime + st.holdTime;
        const t3 = t2 + st.dropTime;

        let auraAlpha = 1;
        if (st.elapsed <= t1) {
          const p = easeOutCubic(st.elapsed / t1);
          offsetY = THREE.MathUtils.lerp(st.startY, st.targetY, p);
          rotZ += Math.sin(p * Math.PI) * 0.05;
          auraAlpha = p;
        } else if (st.elapsed <= t2) {
          const hoverT = st.elapsed - t1;
          offsetY = st.targetY + Math.sin(hoverT * 3.6) * 0.06;
          rotZ += Math.sin(hoverT * 2.4) * 0.045;
          rotX += Math.cos(hoverT * 2.0) * 0.03;
          auraAlpha = 1;
        } else if (st.elapsed <= t3) {
          const p = easeInOutQuad((st.elapsed - t2) / st.dropTime);
          offsetY = THREE.MathUtils.lerp(st.targetY, 0, p);
          auraAlpha = 1 - p;
        } else {
          offsetY = 0;
          this.leviosoAuraGroup.visible = false;
          this.leviosoState = null;
          this.el.emit('boneco-reset', { feitico: 'levioso' }, true);
        }

        if (this.leviosoState) {
          this.leviosoRingMesh.rotation.z += dtCorpo * (st.completa ? 4 : 2.4);
          this.leviosoRingMat.opacity = 0.7 * auraAlpha;
          for (let i = 0; i < this.leviosoDots.length; i++) {
            const d = this.leviosoDots[i];
            d.mat.opacity = 0.88 * auraAlpha;
            d.mesh.position.y = d.basePos.y + Math.sin(st.elapsed * 5 + d.phase) * 0.035;
          }
          if (st.completa) {
            for (let i = 0; i < this.leviosoEspiral.length; i++) {
              const e = this.leviosoEspiral[i];
              const a = e.fase + e.altura * 3.2 + st.elapsed * 3;
              e.mesh.position.set(Math.cos(a) * 0.5, 0.1 + e.altura, Math.sin(a) * 0.42);
              e.mat.opacity = 0.9 * auraAlpha;
            }
          }
        }
      }

      // 2. Máquina de estados: RECUO (Recuo elástico amortecido na base)
      if (this.recuoState) {
        const st = this.recuoState;
        st.elapsed += dtCorpo;
        if (st.elapsed >= st.duration) {
          this.recuoState = null;
          if (st.feitico) this.el.emit('boneco-reset', { feitico: st.feitico }, true);
        } else {
          const p = st.elapsed / st.duration;
          const damp = Math.exp(-3.6 * p);
          const wave = Math.sin(p * Math.PI * 2.5);
          rotX += st.maxPitch * damp * wave;
          rotZ += st.maxRoll * damp * Math.cos(p * Math.PI * 3);
        }
      }

      // 3. Máquina de estados: CRUCIO (contração durante o feixe + marca verde até o fim do dano)
      if (this.crucioState) {
        const st = this.crucioState;
        st.elapsed += dtCorpo;
        const total = st.activeDuration + st.residualDuration;
        const intensidade = st.completa ? 1.5 : 1;
        this.pulsoCrucio = Math.max(0, (this.pulsoCrucio || 0) - dtCorpo * 3);

        if (st.elapsed <= st.activeDuration) {
          const tremor = Math.sin(st.elapsed * 48) * 0.045 * intensidade;
          const twitch = Math.cos(st.elapsed * 34) * 0.035 * intensidade;
          rotZ += tremor;
          rotY += twitch;
          rotX += 0.1 + Math.sin(st.elapsed * 22) * 0.05;
          offsetX += Math.sin(st.elapsed * 55) * 0.018;

          const squeeze = 1 - 0.06 * intensidade * (0.5 + 0.5 * Math.sin(st.elapsed * 16));
          scaleX = squeeze;
          scaleZ = squeeze;
          scaleY = 1 + (1 - squeeze) * 0.5;

          this.crucioCageMat.opacity = 0.55 + 0.35 * Math.sin(st.elapsed * 20);
          this.crucioCageMesh.rotation.y += dtCorpo * 2.5 * intensidade;
          for (let i = 0; i < this.crucioSpikes.length; i++) {
            const sp = this.crucioSpikes[i];
            sp.mesh.visible = st.completa || !sp.completa;
            sp.mat.opacity = 0.9;
            sp.mesh.scale.y = (0.8 + 0.5 * Math.sin(st.elapsed * 28 + sp.phase)) * (st.completa ? 1.3 : 1);
          }
        } else if (st.elapsed <= total) {
          // Marca residual: pulsa a cada parcela de dano e some no último segundo.
          const restante = total - st.elapsed;
          const fade = Math.min(1, restante);
          const pulso = this.pulsoCrucio;
          rotZ += Math.sin(st.elapsed * 40) * 0.02 * pulso * intensidade;
          this.crucioCageMat.opacity = (0.3 + 0.35 * pulso) * fade;
          this.crucioCageMesh.rotation.y += dtCorpo * 0.6;
          for (let i = 0; i < this.crucioSpikes.length; i++) {
            const sp = this.crucioSpikes[i];
            sp.mesh.visible = st.completa || !sp.completa;
            sp.mat.opacity = (0.25 + 0.5 * pulso) * fade;
            sp.mesh.scale.y = 0.45 + 0.6 * pulso;
          }
        } else {
          this.crucioAuraGroup.visible = false;
          this.crucioState = null;
          this.encerrarModeloCrucio();
          this.el.emit('boneco-reset', { feitico: 'crucio' }, true);
        }
      }

      // Marca do Crucio em modelo: some com o dano residual e pulsa a cada parcela.
      if (this.crucioModelo) {
        const st = this.crucioState;
        if (!st) this.encerrarModeloCrucio();
        else if (st.elapsed > st.activeDuration) {
          const fade = Math.min(1, Math.max(0, st.activeDuration + st.residualDuration - st.elapsed));
          this.crucioModelo.fator = (0.5 + 0.5 * (this.pulsoCrucio || 0)) * fade;
        }
      }

      // 4. Máquina de estados: EXPELLIARMUS (Voo parabólico da varinha do boneco + queda + reposição)
      if (this.expelliarmusState) {
        const st = this.expelliarmusState;
        st.elapsed += dtCorpo;

        if (!st.landed) {
          const t = Math.min(st.elapsed, st.flightTime);
          const x = st.startPos.x + st.vel.x * t;
          const y = st.startPos.y + st.vel.y * t + 0.5 * st.gravity * t * t;
          const z = st.startPos.z + st.vel.z * t;

          if (y <= 0.03 || st.elapsed >= st.flightTime) {
            st.landed = true;
            this.propWandGroup.position.set(x, 0.025, z);
            this.propWandGroup.rotation.set(Math.PI / 2, 0.4, 1.1);
          } else {
            this.propWandGroup.position.set(x, y, z);
            this.propWandGroup.rotation.x += st.spin.x * dtCorpo;
            this.propWandGroup.rotation.y += st.spin.y * dtCorpo;
            this.propWandGroup.rotation.z += st.spin.z * dtCorpo;
          }
        }

        if (st.elapsed >= st.totalDuration) {
          this.mostrarVarinhaNaMao();
          this.expelliarmusState = null;
          this.el.emit('boneco-reset', { feitico: 'expelliarmus' }, true);
        }
      }

      // 5. Empurrão: sai rápido no sentido do golpe e volta suavemente à base.
      if (this.empurraoState) {
        const st = this.empurraoState;
        st.elapsed += dt;
        const p = st.elapsed / st.duracao;
        if (p >= 1) {
          this.empurraoState = null;
        } else {
          const ida = 0.18;
          const forma = p < ida ? easeOutCubic(p / ida) : 1 - easeInOutQuad((p - ida) / (1 - ida));
          offsetX += st.direcao.x * st.distancia * forma;
          offsetZ += st.direcao.z * st.distancia * forma;
        }
      }

      // 5b. Accio: vem até o jogador, flutua e volta à base.
      if (this.accioState) {
        const st = this.accioState;
        st.elapsed += dtCorpo;
        if (st.fase === 'vindo') {
          const falta = st.alvo.clone().sub(st.atual);
          const passo = st.velocidade * dtCorpo;
          if (falta.length() <= passo) {
            st.atual.copy(st.alvo);
            st.fase = 'flutuando';
            st.elapsed = 0;
          } else {
            st.atual.addScaledVector(falta.normalize(), passo);
          }
          rotX -= 0.18; // inclina para a frente, puxado pelo laço
        } else if (st.fase === 'flutuando') {
          st.atual.set(st.alvo.x, st.alvo.y + Math.sin(st.elapsed * 3.2) * 0.05, st.alvo.z);
          rotZ += Math.sin(st.elapsed * 2.2) * 0.05;
          rotX += Math.cos(st.elapsed * 1.8) * 0.03;
          if (st.elapsed >= st.flutuar) this.iniciarVoltaAccio(true);
        } else if (st.fase === 'voltando') {
          const p = Math.min(1, st.elapsed / st.duracao);
          const forma = easeInOutQuad(p);
          st.atual.copy(st.origem).multiplyScalar(1 - forma);
          // Descida antes do deslize, para não atravessar o chão.
          st.atual.y = st.origem.y * (1 - easeOutCubic(Math.min(1, p * 2)));
          if (p >= 1) {
            this.accioState = null;
            this.el.emit('boneco-reset', { feitico: 'accio' }, true);
          }
        }
        if (this.accioState) {
          offsetX += st.atual.x;
          offsetZ += st.atual.z;
          if (st.fase !== 'caido') offsetY = Math.max(offsetY, st.atual.y);
        }
      }

      // 6. Queda ao zerar a vida: cai para trás, fica no chão e se levanta.
      if (this.quedaState) {
        const st = this.quedaState;
        st.elapsed += dt;
        const cair = 0.55;
        const levantar = 0.75;
        const deitado = -1.42;
        let pitch;
        if (st.elapsed <= cair) {
          const p = easeInQuad(st.elapsed / cair);
          pitch = deitado * p;
          offsetY = THREE.MathUtils.lerp(st.startY, 0, p);
        } else if (st.elapsed <= st.total - levantar) {
          const t = st.elapsed - cair;
          pitch = deitado + Math.sin(t * 14) * 0.06 * Math.exp(-t * 5);
          offsetY = 0;
        } else {
          const p = easeInOutQuad(Math.min(1, (st.elapsed - (st.total - levantar)) / levantar));
          pitch = deitado * (1 - p);
          offsetY = 0;
        }
        rotX = this.baseRot.x + pitch;
        rotY = this.baseRot.y;
        rotZ = this.baseRot.z + st.roll * Math.min(1, st.elapsed / cair);
        scaleX = scaleY = scaleZ = 1;
        if (st.elapsed >= st.total) {
          rotX = this.baseRot.x;
          rotZ = this.baseRot.z;
          this.recompor();
        }
      }

      // 7. Explosões, estouros de fogo e palha: atualiza e faz dispose de materiais ao encerrar
      for (let i = this.activeBursts.length - 1; i >= 0; i--) {
        const b = this.activeBursts[i];
        b.elapsed += dt;
        const p = b.elapsed / b.duration;
        const fade = Math.max(0, 1 - p);

        for (let j = 0; j < b.rings.length; j++) {
          const r = b.rings[j];
          const s = 1 + b.elapsed * r.speed * 2.5;
          r.mesh.scale.setScalar(s);
          r.mat.opacity = 0.95 * fade;
        }
        for (let j = 0; j < b.bolts.length; j++) {
          const bolt = b.bolts[j];
          bolt.mesh.position.addScaledVector(bolt.vel, dt);
          bolt.mat.opacity = 0.95 * fade;
        }
        for (let j = 0; j < b.straws.length; j++) {
          const st = b.straws[j];
          st.vel.y -= 5.8 * dt;
          st.mesh.position.addScaledVector(st.vel, dt);
          st.mesh.rotation.x += st.rotVel.x * dt;
          st.mesh.rotation.y += st.rotVel.y * dt;
          st.mesh.rotation.z += st.rotVel.z * dt;
          st.mat.opacity = 0.95 * fade;
        }
        if (b.chamas) {
          for (let j = 0; j < b.chamas.length; j++) {
            const c = b.chamas[j];
            c.vel.y += 1.6 * dt; // o fogo sobe
            c.mesh.position.addScaledVector(c.vel, dt);
            c.mat.opacity = 0.95 * fade;
          }
          b.flash.mesh.scale.setScalar(0.05 + b.flash.tamanho * Math.sqrt(Math.min(1, p * 1.6)));
          b.flash.mat.opacity = 0.85 * fade * fade;
          b.nucleo.mesh.scale.setScalar(0.03 + b.nucleo.tamanho * Math.min(1, p * 3));
          b.nucleo.mat.opacity = 0.95 * Math.max(0, 1 - p * 2);
        }

        if (b.elapsed >= b.duration) {
          if (b.group.parent) b.group.parent.remove(b.group);
          disposeObject3D(b.group);
          this.activeBursts.splice(i, 1);
        }
      }

      // 8. Rasgos do Diffindo: abrem rápido, ficam e somem no último segundo.
      for (let i = this.rasgos.length - 1; i >= 0; i--) {
        const r = this.rasgos[i];
        r.elapsed += dt;
        const abertura = easeOutCubic(Math.min(1, r.elapsed / r.abertura));
        r.grupo.scale.x = Math.max(0.05, r.comprimento * abertura);
        const fade = Math.min(1, Math.max(0, r.duracao - r.elapsed));
        r.materiais.forEach((m, k) => { m.opacity = [0.95, 0.98, 1][k] * fade; });
        if (r.elapsed >= r.duracao) this.removerRasgo(i);
      }

      // 9. Peças dos modelos de efeito.
      AFRAME.components['efeitos-feiticos']?.modelos?.animar(this.efeitosModelo, dt);

      // Tremor pedido por fora (retorno de acerto da prova).
      if (this.tremor > 0 && !this.quedaState) {
        rotZ += Math.sin(this.relogio * 38) * 0.12 * this.tremor;
        rotY += Math.sin(this.relogio * 23) * 0.08 * this.tremor;
      }

      dummyObj.position.set(this.basePos.x + offsetX, this.basePos.y + offsetY, this.basePos.z + offsetZ);
      dummyObj.rotation.set(rotX, rotY, rotZ);
      dummyObj.scale.set(scaleX, scaleY, scaleZ);

      if (this.barra) this.atualizarBarra(dt);
    }
  });

  // Tabela compartilhada com os objetos lançáveis: função pura, sem estado do componente.
  AFRAME.components['alvo-boneco'].dano = danoFeitico;
})();
