/* global AFRAME, THREE */
/**
 * Componente A-Frame: minigame-cesta
 *
 * Minigame da cesta de basquete no canto superior esquerdo do pátio principal (visto da origem
 * olhando para −Z, centro padrão em −6 0 −9.5), fora do corredor central, do tutorial, da estação
 * do Protego, do portão e da ponte.
 *
 * - Área demarcada de 1 m × 1 m no piso, cesta (tabela, aro e rede voltados para +Z) e placar de
 *   contagem acima da tabela.
 * - Colisão real da bola (com subpassos integrados em objeto-lancavel, sem atravessamento em alta
 *   velocidade, durante Wingardium ou puxada do Accio):
 *     • Tabela: caixa fina 3D derivada do nó `Tabela` do GLB (ou das primitivas no fallback).
 *     • Aro: toro real centrado em `centro-aro` (abertura livre de raio 0,24 m, nunca um disco) +
 *       suporte metálico entre a tabela e o anel.
 *     • Poste e base: cilindros verticais + braço traseiro derivados do nó `Base_Poste`.
 * - A bola (#bola-cesta, com objeto-lancavel indestrutível e sem dano) permanece livre pela arena
 *   como os caixotes e baldes, respondendo normalmente a Levioso, Wingardium Leviosa e Accio.
 * - Passagem da bola livre pelo aro de cima para baixo (armada acima do aro, sem repetição quando
 *   parada sobre o anel) conta 1 cesta, com retorno visual e sonoro reutilizando
 *   som-interface.voz('confirmado') e `objeto-quique` (nenhum som novo é criado).
 * - Só volta ao ponto inicial se cair abaixo do piso ou sair dos limites da arena (inacessível).
 *
 * Eventos emitidos na cena (bubbles = false):
 * - `cesta-marcada` {cestas, posicao}
 * - `cesta-bola-retornou` {motivo, posicao}
 */
(() => {
  const RAIO_BOLA = 0.12;
  const RAIO_ARO = 0.24;
  const RAIO_TUBO_PADRAO = 0.018;
  const ALTURA_ARO = 2.20;
  const LADO_AREA = 1.0;
  const POSTE_OFFSET_Z = -0.18;
  const ARO_LOCAL_Z = 0.438;
  const BOLA_OFFSET_Z = 0.36;
  const COOLDOWN_CESTA_MS = 800;

  function buscarNo(raiz, nome) {
    const alvo = nome.toLowerCase();
    let encontrado = null;
    raiz.traverse(n => {
      if (!encontrado && n.name && n.name.toLowerCase() === alvo) encontrado = n;
    });
    return encontrado;
  }

  // Calcula a caixa delimitadora exata (vértices das malhas) de um nó no referencial local de `ref`.
  function caixaLocalDoNo(no, invRef, filtroY = null) {
    if (!no) return null;
    no.updateWorldMatrix(true, true);
    const box = new THREE.Box3();
    const mat = new THREE.Matrix4();
    const v = new THREE.Vector3();
    let achou = false;
    no.traverse(n => {
      if (!n.isMesh || !n.geometry?.attributes?.position) return;
      mat.multiplyMatrices(invRef, n.matrixWorld);
      const pos = n.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(mat);
        if (filtroY && !filtroY(v)) continue;
        box.expandByPoint(v);
        achou = true;
      }
    });
    return achou ? box : null;
  }

  // Regiões válidas de toda a arena (pátio, ponte e área da prova), com pequena folga nas bordas,
  // para que a bola permaneça livre como caixotes e baldes e só volte se sair dos limites ou cair.
  const REGIOES_ARENA = [
    {minX: -8.15, maxX: 8.15, minZ: -12.05, maxZ: 6.85},  // pátio principal
    {minX: -1.40, maxX: 1.40, minZ: 5.20, maxZ: 11.70},   // mini ponte
    {minX: -3.65, maxX: 3.65, minZ: 10.55, maxZ: 21.85}   // área da prova
  ];

  function texturaBola() {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#d6621e';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#261a14';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 64);
    ctx.lineTo(256, 64);
    ctx.moveTo(64, 0);
    ctx.lineTo(64, 128);
    ctx.moveTo(192, 0);
    ctx.lineTo(192, 128);
    ctx.stroke();
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  AFRAME.registerComponent('minigame-cesta', {
    schema: {
      bola: {type: 'selector', default: '#bola-cesta'},
      modeloCesta: {type: 'string', default: 'assets/models/cesta-basquete.glb'},
      modeloBola: {type: 'string', default: 'assets/models/bola-basquete.glb'},
      tempoForaArena: {default: 1.0}    // s fora dos limites da arena antes de voltar
    },

    init() {
      this.cestas = 0;
      this.tempoFora = 0;
      this.bloqueioCestaAte = 0;
      this.flashRestante = 0;
      this.destaquePlacar = 0;
      this.armadoParaCesta = false;
      this.precisaSairDoAro = false;
      this.anteriorBola = null;
      this.colisorRegistrado = false;

      this.tmpAro = new THREE.Vector3();
      this.tmpBola = new THREE.Vector3();
      this.tmpLocal = new THREE.Vector3();
      this.tmpVel = new THREE.Vector3();
      this.tmpOmega = new THREE.Vector3();
      this.tmpNormal = new THREE.Vector3();
      this.tmpRel = new THREE.Vector3();
      this.tmpSurf = new THREE.Vector3();
      this.tmpInv = new THREE.Matrix4();
      this.tmpQuat = new THREE.Quaternion();
      this.tmpQuatInv = new THREE.Quaternion();

      this.areaCentro = this.el.object3D.position.clone();
      this.inicioBola = new THREE.Vector3(this.areaCentro.x, 0, this.areaCentro.z + BOLA_OFFSET_Z);
      this.colidirSubpasso = this.colidirSubpasso.bind(this);

      this.montarArea();
      this.montarCesta();
      this.montarPlacar();
      this.montarFlash();
      this.atualizarGeometriaColisao(this.cestaFallback);
      this.prepararBola();

      this.carregarModelos = this.carregarModelos.bind(this);
      if (this.el.sceneEl.hasLoaded) this.carregarModelos();
      else this.el.sceneEl.addEventListener('loaded', this.carregarModelos, {once: true});
    },

    remove() {
      this.el.sceneEl.removeEventListener('loaded', this.carregarModelos);
      const bola = this.bolaComp();
      if (bola) {
        bola.removerColisor?.(this.colidirSubpasso);
        if (bola.pivoteVisual === this.modeloBolaEl?.object3D) bola.pivoteVisual = null;
      }
      this.areaGrupo?.removeFromParent();
      this.cestaEl?.remove();
      this.flashAro?.removeFromParent();
      this.modeloBolaEl?.remove();
      if (this.texPlacar) this.texPlacar.dispose();
      if (this.texBola) this.texBola.dispose();
    },

    // ---------------------------------------------------------------- montagem visual

    montarArea() {
      const grupo = new THREE.Group();
      grupo.name = 'spell-ignore-raycast';
      const base = new THREE.Mesh(
        new THREE.PlaneGeometry(LADO_AREA - 0.04, LADO_AREA - 0.04),
        new THREE.MeshBasicMaterial({color: '#d4a24c', transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide})
      );
      base.rotation.x = -Math.PI / 2;
      base.position.y = 0.012;
      base.name = 'spell-ignore-raycast';
      grupo.add(base);

      const bordaMat = new THREE.MeshBasicMaterial({color: '#e6b85c', transparent: true, opacity: 0.78, depthWrite: false, side: THREE.DoubleSide});
      const esp = 0.04;
      const meia = LADO_AREA / 2;
      for (const [w, h, x, z] of [
        [LADO_AREA, esp, 0, -meia + esp / 2],
        [LADO_AREA, esp, 0, meia - esp / 2],
        [esp, LADO_AREA - esp * 2, -meia + esp / 2, 0],
        [esp, LADO_AREA - esp * 2, meia - esp / 2, 0]
      ]) {
        const faixa = new THREE.Mesh(new THREE.PlaneGeometry(w, h), bordaMat);
        faixa.rotation.x = -Math.PI / 2;
        faixa.position.set(x, 0.015, z);
        faixa.name = 'spell-ignore-raycast';
        grupo.add(faixa);
      }
      this.areaGrupo = grupo;
      this.el.object3D.add(grupo);
    },

    montarCesta() {
      // Poste no fundo −Z da área 1×1 m, sem giro (aro e tabela do GLB já apontam para +Z, voltados ao pátio).
      const cestaEl = document.createElement('a-entity');
      cestaEl.id = 'cesta-basquete';
      cestaEl.setAttribute('position', `0 0 ${POSTE_OFFSET_Z}`);
      cestaEl.setAttribute('rotation', '0 0 0');
      this.el.appendChild(cestaEl);
      this.cestaEl = cestaEl;

      const grupo = new THREE.Group();
      const ferro = new THREE.MeshStandardMaterial({color: '#3a3d42', roughness: 0.7, metalness: 0.3});
      const madeira = new THREE.MeshStandardMaterial({color: '#c7a474', roughness: 0.85});
      const moldura = new THREE.MeshStandardMaterial({color: '#6e3a20', roughness: 0.8});
      const laranja = new THREE.MeshStandardMaterial({color: '#d9531e', roughness: 0.5, metalness: 0.25});
      const corda = new THREE.MeshBasicMaterial({color: '#f2ead8', wireframe: true, transparent: true, opacity: 0.85});

      const base = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.08, 0.36), ferro);
      base.position.set(0, 0.04, 0);
      const poste = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 2.55, 10), ferro);
      poste.position.set(0, 1.275, 0);
      const braco = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.16), ferro);
      braco.position.set(0, 2.38, 0.08);

      const tabela = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.68, 0.04), madeira);
      tabela.name = 'tabela';
      tabela.position.set(0, 2.48, 0.14);
      const quadrado = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.32, 0.01), moldura);
      quadrado.position.set(0, 2.36, 0.162);

      const suporte = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.08), laranja);
      suporte.position.set(0, ALTURA_ARO, 0.17);

      const aro = new THREE.Mesh(new THREE.TorusGeometry(RAIO_ARO + 0.015, 0.015, 10, 28), laranja);
      aro.name = 'aro';
      aro.rotation.x = Math.PI / 2;
      aro.position.set(0, ALTURA_ARO, ARO_LOCAL_Z);

      const rede = new THREE.Mesh(new THREE.CylinderGeometry(RAIO_ARO - 0.01, 0.14, 0.36, 12, 3, true), corda);
      rede.name = 'rede';
      rede.position.set(0, ALTURA_ARO - 0.18, ARO_LOCAL_Z);

      const centroAro = new THREE.Object3D();
      centroAro.name = 'centro-aro';
      centroAro.position.set(0, ALTURA_ARO, ARO_LOCAL_Z);

      grupo.add(base, poste, braco, tabela, quadrado, suporte, aro, rede, centroAro);
      cestaEl.object3D.add(grupo);

      this.cestaFallback = grupo;
      this.centroAroNode = centroAro;
      this.redeNode = rede;
      this.usandoModeloCesta = false;
    },

    montarPlacar() {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 192;
      this.canvasPlacar = canvas;
      this.texPlacar = new THREE.CanvasTexture(canvas);
      this.texPlacar.colorSpace = THREE.SRGBColorSpace;
      const malha = new THREE.Mesh(
        new THREE.PlaneGeometry(0.76, 0.285),
        new THREE.MeshBasicMaterial({map: this.texPlacar, fog: false})
      );
      malha.name = 'spell-ignore-raycast';
      malha.position.set(0, 3.04, 0.17);
      this.cestaEl.object3D.add(malha);
      this.placarMalha = malha;
      this.desenharPlacar(false);
    },

    desenharPlacar(destaque) {
      const ctx = this.canvasPlacar.getContext('2d');
      ctx.fillStyle = destaque ? '#163826' : '#162426';
      ctx.fillRect(0, 0, 512, 192);
      ctx.strokeStyle = destaque ? '#4ade80' : '#d4a24c';
      ctx.lineWidth = 8;
      ctx.strokeRect(8, 8, 496, 176);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = destaque ? '#86efac' : '#e6c88a';
      ctx.font = 'bold 34px Georgia, serif';
      ctx.fillText(destaque ? 'CESTA! +1' : 'CESTAS', 256, 48);
      ctx.fillStyle = '#fff9eb';
      ctx.font = 'bold 92px Georgia, serif';
      ctx.fillText(String(this.cestas), 256, 128);
      this.texPlacar.needsUpdate = true;
    },

    montarFlash() {
      const anel = new THREE.Mesh(
        new THREE.TorusGeometry(RAIO_ARO + RAIO_TUBO_PADRAO, 0.022, 8, 28),
        new THREE.MeshBasicMaterial({color: '#ffd54f', transparent: true, opacity: 0, depthWrite: false, fog: false})
      );
      anel.rotation.x = Math.PI / 2;
      anel.name = 'spell-ignore-raycast';
      anel.visible = false;
      this.el.sceneEl.object3D.add(anel);
      this.flashAro = anel;
    },

    prepararBola() {
      const bolaEl = this.data.bola;
      if (!bolaEl) return;
      bolaEl.object3D.position.copy(this.inicioBola);
      const comp = bolaEl.components['objeto-lancavel'];
      if (comp) {
        comp.origem.copy(this.inicioBola);
        this.registrarColisorNaBola(comp);
      }
      const malha = bolaEl.getObject3D('mesh');
      if (malha?.material) {
        this.texBola = texturaBola();
        malha.material.map = this.texBola;
        malha.material.color.set('#ffffff');
        malha.material.roughness = 0.65;
        malha.material.needsUpdate = true;
      }
      this.bolaFallback = malha || null;
      this.usandoModeloBola = false;
    },

    registrarColisorNaBola(comp) {
      if (!comp || this.colisorRegistrado) return;
      comp.adicionarColisor?.(this.colidirSubpasso);
      if (this.modeloBolaEl?.object3D && this.usandoModeloBola) comp.pivoteVisual = this.modeloBolaEl.object3D;
      this.colisorRegistrado = true;
    },

    // Deriva os colisores exatos (tabela, suporte, toro do aro, poste e base) a partir dos nós
    // do GLB carregado (ou das primitivas no fallback), no referencial local de `#cesta-basquete`.
    atualizarGeometriaColisao(raiz) {
      this.cestaEl.object3D.updateWorldMatrix(true, true);
      const inv = this.tmpInv.copy(this.cestaEl.object3D.matrixWorld).invert();

      const tabelaNo = buscarNo(raiz, 'tabela');
      const aroNo = buscarNo(raiz, 'aro');
      const posteNo = buscarNo(raiz, 'base_poste') || buscarNo(raiz, 'poste');

      let tabela = caixaLocalDoNo(tabelaNo, inv);
      if (!tabela) {
        tabela = new THREE.Box3(new THREE.Vector3(-0.48, 2.14, 0.12), new THREE.Vector3(0.48, 2.82, 0.16));
      } else if (tabela.max.z - tabela.min.z < 0.02) {
        const cz = (tabela.min.z + tabela.max.z) / 2;
        tabela.min.z = cz - 0.015;
        tabela.max.z = cz + 0.015;
      }

      const aroLocal = new THREE.Vector3(0, ALTURA_ARO, ARO_LOCAL_Z);
      if (this.centroAroNode) {
        this.centroAroNode.updateWorldMatrix(true, false);
        this.centroAroNode.getWorldPosition(aroLocal).applyMatrix4(inv);
      }

      let raioTubo = RAIO_TUBO_PADRAO;
      const caixaAnel = caixaLocalDoNo(aroNo, inv, v => v.z > tabela.max.z + 0.05);
      if (caixaAnel) {
        const raioExterno = Math.max(Math.abs(caixaAnel.min.x - aroLocal.x), Math.abs(caixaAnel.max.x - aroLocal.x));
        const medido = (raioExterno - RAIO_ARO) / 2;
        if (Number.isFinite(medido) && medido >= 0.012 && medido <= 0.03) raioTubo = medido;
      }
      const raioToro = RAIO_ARO + raioTubo;

      // Suporte metálico entre a face frontal da tabela e a traseira do aro.
      const suporteZMax = Math.max(tabela.max.z + 0.02, aroLocal.z - RAIO_ARO);
      const suporteAro = new THREE.Box3(
        new THREE.Vector3(aroLocal.x - 0.072, aroLocal.y - 0.08, tabela.max.z),
        new THREE.Vector3(aroLocal.x + 0.072, aroLocal.y + 0.036, suporteZMax)
      );

      // Poste vertical, base octogonal e braço/estrutura traseira da tabela.
      const caixaPoste = caixaLocalDoNo(posteNo, inv);
      const caixaBase = caixaLocalDoNo(posteNo, inv, v => v.y <= 0.25);
      const posteTopo = Math.max(caixaPoste ? caixaPoste.max.y : 2.55, tabela.max.y - 0.12);
      const raioBase = caixaBase
        ? THREE.MathUtils.clamp(Math.max(Math.abs(caixaBase.min.x), Math.abs(caixaBase.max.x)), 0.18, 0.36)
        : 0.20;
      const baseTopo = caixaBase ? THREE.MathUtils.clamp(caixaBase.max.y, 0.06, 0.30) : 0.08;
      const bracoPoste = tabela.min.z > 0.015 ? new THREE.Box3(
        new THREE.Vector3(-0.22, Math.max(0.4, tabela.min.y), -0.065),
        new THREE.Vector3(0.22, Math.min(posteTopo, tabela.max.y), tabela.min.z)
      ) : null;

      this.colisores = {
        tabela,
        suporteAro,
        bracoPoste,
        aro: {x: aroLocal.x, y: aroLocal.y, z: aroLocal.z, raioInterno: RAIO_ARO, raioTubo, raioToro},
        poste: {x: 0, z: 0, raio: 0.068, topo: posteTopo},
        basePoste: {x: 0, z: 0, raio: raioBase, topo: baseTopo}
      };

      if (this.placarMalha) {
        this.placarMalha.position.set(0, tabela.max.y + 0.22, tabela.max.z + 0.02);
      }
    },

    // Carrega os GLBs após a cena pronta; 404 mantém o fallback em primitivas sem erro na cena.
    carregarModelos() {
      if (this.data.modeloCesta) {
        const el = document.createElement('a-entity');
        el.addEventListener('model-loaded', e => {
          if (e.target !== el) return;
          const mesh = el.getObject3D('mesh');
          if (!mesh) return;
          this.usandoModeloCesta = true;
          this.cestaFallback.visible = false;
          this.centroAroNode = buscarNo(mesh, 'centro-aro') || buscarNo(mesh, 'aro') || this.centroAroNode;
          this.redeNode = buscarNo(mesh, 'rede') || this.redeNode;
          this.atualizarGeometriaColisao(mesh);
        });
        el.addEventListener('model-error', e => {
          if (e.target !== el) return;
          e.stopPropagation();
          el.removeAttribute('gltf-model');
        });
        this.cestaEl.appendChild(el);
        el.setAttribute('gltf-model', this.data.modeloCesta);
      }

      const bolaEl = this.data.bola;
      if (this.data.modeloBola && bolaEl) {
        const el = document.createElement('a-entity');
        // bola-basquete.glb é centrada em (0, 0, 0); desloca Y = RAIO_BOLA para apoiar no piso em Y = 0.
        el.setAttribute('position', `0 ${RAIO_BOLA} 0`);
        el.addEventListener('model-loaded', e => {
          if (e.target !== el) return;
          if (!el.getObject3D('mesh')) return;
          this.usandoModeloBola = true;
          if (this.bolaFallback) this.bolaFallback.visible = false;
          const comp = this.bolaComp();
          if (comp) comp.pivoteVisual = el.object3D;
        });
        el.addEventListener('model-error', e => {
          if (e.target !== el) return;
          e.stopPropagation();
          el.removeAttribute('gltf-model');
        });
        bolaEl.appendChild(el);
        this.modeloBolaEl = el;
        el.setAttribute('gltf-model', this.data.modeloBola);
      }
    },

    // ---------------------------------------------------------------- lógica da cesta

    bolaComp() {
      return this.data.bola?.components?.['objeto-lancavel'] || null;
    },

    centroAroMundo(alvo = this.tmpAro) {
      this.cestaEl.object3D.updateWorldMatrix(true, true);
      if (this.centroAroNode) {
        this.centroAroNode.getWorldPosition(alvo);
        return alvo;
      }
      return alvo.set(0, ALTURA_ARO, ARO_LOCAL_Z).applyMatrix4(this.cestaEl.object3D.matrixWorld);
    },

    registrarCesta(aro) {
      this.cestas += 1;
      this.bloqueioCestaAte = performance.now() + COOLDOWN_CESTA_MS;
      this.flashRestante = 0.65;
      this.destaquePlacar = 1.2;
      this.desenharPlacar(true);
      this.flashAro.position.copy(aro);
      this.flashAro.scale.setScalar(1);
      this.flashAro.material.opacity = 0.95;
      this.flashAro.visible = true;
      // Retorno sonoro usando exclusivamente o aviso existente em som-interface (sem criar sons novos).
      this.el.sceneEl.components['som-interface']?.voz('confirmado');
      this.el.sceneEl.emit('cesta-marcada', {
        cestas: this.cestas,
        posicao: {x: aro.x, y: aro.y, z: aro.z}
      }, false);
    },

    resetarBola(motivo = 'manual') {
      const bola = this.bolaComp();
      if (!bola) return;
      bola.estado = 'livre';
      bola.velocidade.set(0, 0, 0);
      bola.velocidadeAngular?.set(0, 0, 0);
      bola.emVoo = false;
      bola.armado = false;
      bola.leviosoAte = 0;
      bola.flutuarAte = 0;
      bola.parado = true;
      bola.el.object3D.position.copy(this.inicioBola);
      bola.el.object3D.rotation.set(0, 0, 0);
      bola.el.getObject3D('mesh')?.quaternion.identity();
      this.modeloBolaEl?.object3D.quaternion.identity();
      this.tempoFora = 0;
      this.armadoParaCesta = false;
      this.precisaSairDoAro = false;
      this.anteriorBola = bola.centro(new THREE.Vector3());
      this.el.sceneEl.emit('cesta-bola-retornou', {
        motivo,
        posicao: {x: this.inicioBola.x, y: this.inicioBola.y, z: this.inicioBola.z}
      }, false);
    },

    // Aplica impulso normal + atrito tangencial + giro (backspin/sidespin) num impacto da bola.
    aplicarImpacto(vLocal, wLocal, normal, restituicao, atrito, bola) {
      const vn = vLocal.dot(normal);
      if (vn >= 0) return;
      const velocidadeImpacto = -vn;
      vLocal.addScaledVector(normal, -(1 + restituicao) * vn);
      if (atrito > 0 && wLocal) {
        // Ponto de contato relativo ao centro da bola: r = −R · n.
        this.tmpRel.copy(normal).multiplyScalar(-RAIO_BOLA);
        this.tmpSurf.crossVectors(wLocal, this.tmpRel).add(vLocal);
        const surfN = this.tmpSurf.dot(normal);
        this.tmpSurf.addScaledVector(normal, -surfN);
        vLocal.addScaledVector(this.tmpSurf, -atrito);
        // Transferência de momento tangencial para o giro da bola: Δω ∝ (r × Δv_tan) / R².
        this.tmpRel.cross(this.tmpSurf);
        wLocal.addScaledVector(this.tmpRel, -atrito / (RAIO_BOLA * RAIO_BOLA));
      }
      if (velocidadeImpacto > 0.85) bola.emitirQuique?.(velocidadeImpacto);
    },

    // Esfera vs caixa 3D (tabela, suporte do aro e braço traseiro), no referencial local da cesta.
    resolverCaixa(cLocal, vLocal, wLocal, box, restituicao, atrito, bola, comRebote) {
      if (!box) return false;
      const qx = THREE.MathUtils.clamp(cLocal.x, box.min.x, box.max.x);
      const qy = THREE.MathUtils.clamp(cLocal.y, box.min.y, box.max.y);
      const qz = THREE.MathUtils.clamp(cLocal.z, box.min.z, box.max.z);
      const dx = cLocal.x - qx;
      const dy = cLocal.y - qy;
      const dz = cLocal.z - qz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= RAIO_BOLA * RAIO_BOLA) return false;

      let nx = 0, ny = 0, nz = 1, penetracao = 0;
      if (d2 > 1e-10) {
        const d = Math.sqrt(d2);
        nx = dx / d; ny = dy / d; nz = dz / d;
        penetracao = RAIO_BOLA - d;
      } else {
        // Centro dentro da caixa: empurra pela face mais próxima.
        const dists = [
          [cLocal.x - box.min.x, -1, 0, 0],
          [box.max.x - cLocal.x, 1, 0, 0],
          [cLocal.y - box.min.y, 0, -1, 0],
          [box.max.y - cLocal.y, 0, 1, 0],
          [cLocal.z - box.min.z, 0, 0, -1],
          [box.max.z - cLocal.z, 0, 0, 1]
        ];
        dists.sort((a, b) => a[0] - b[0]);
        [, nx, ny, nz] = dists[0];
        penetracao = RAIO_BOLA + dists[0][0];
      }

      cLocal.x += nx * penetracao;
      cLocal.y += ny * penetracao;
      cLocal.z += nz * penetracao;
      if (comRebote) {
        this.tmpNormal.set(nx, ny, nz);
        this.aplicarImpacto(vLocal, wLocal, this.tmpNormal, restituicao, atrito, bola);
      }
      return true;
    },

    // Esfera vs cilindro vertical finito (poste e base octogonal), incluindo o tampo superior.
    resolverCilindro(cLocal, vLocal, wLocal, cil, restituicao, atrito, bola, comRebote) {
      if (!cil || cLocal.y - RAIO_BOLA >= cil.topo || cLocal.y + RAIO_BOLA <= 0) return false;
      const dx = cLocal.x - cil.x;
      const dz = cLocal.z - cil.z;
      const rXZ = Math.hypot(dx, dz);
      const qy = THREE.MathUtils.clamp(cLocal.y, 0, cil.topo);
      const escala = rXZ > cil.raio ? cil.raio / rXZ : 1;
      const qx = cil.x + dx * escala;
      const qz = cil.z + dz * escala;
      const vx = cLocal.x - qx;
      const vy = cLocal.y - qy;
      const vz = cLocal.z - qz;
      const d2 = vx * vx + vy * vy + vz * vz;
      if (d2 >= RAIO_BOLA * RAIO_BOLA) return false;

      let nx = 0, ny = 0, nz = 1, penetracao = 0;
      if (d2 > 1e-10) {
        const d = Math.sqrt(d2);
        nx = vx / d; ny = vy / d; nz = vz / d;
        penetracao = RAIO_BOLA - d;
      } else if (cLocal.y > cil.topo - 0.05) {
        ny = 1;
        penetracao = RAIO_BOLA + (cil.topo - cLocal.y);
      } else {
        nx = rXZ > 1e-5 ? dx / rXZ : 0;
        nz = rXZ > 1e-5 ? dz / rXZ : 1;
        penetracao = cil.raio + RAIO_BOLA - rXZ;
      }

      cLocal.x += nx * penetracao;
      cLocal.y += ny * penetracao;
      cLocal.z += nz * penetracao;
      if (comRebote) {
        this.tmpNormal.set(nx, ny, nz);
        this.aplicarImpacto(vLocal, wLocal, this.tmpNormal, restituicao, atrito, bola);
      }
      return true;
    },

    // Esfera vs toro real do aro (anel com abertura central livre de raio 0,24 m, nunca um disco).
    resolverToroAro(cLocal, vLocal, wLocal, aro, restituicao, atrito, bola, comRebote) {
      const dx = cLocal.x - aro.x;
      const dz = cLocal.z - aro.z;
      const dy = cLocal.y - aro.y;
      const rXZ = Math.hypot(dx, dz);
      const somaR = RAIO_BOLA + aro.raioTubo;
      // No eixo central (rXZ ≈ 0), a distância ao anel é ≥ raioToro (0,258 m > 0,138 m): nunca bloqueia.
      if (rXZ < 1e-5) return false;
      const dr = rXZ - aro.raioToro;
      const dist = Math.hypot(dr, dy);
      if (dist >= somaR) return false;

      const rx = dx / rXZ;
      const rz = dz / rXZ;
      let nr = 1, ny = 0;
      if (dist > 1e-6) {
        nr = dr / dist;
        ny = dy / dist;
      } else {
        nr = 0;
        ny = 1;
      }
      const nx = rx * nr;
      const nz = rz * nr;
      const penetracao = somaR - dist;
      cLocal.x += nx * penetracao;
      cLocal.y += ny * penetracao;
      cLocal.z += nz * penetracao;
      if (comRebote) {
        this.tmpNormal.set(nx, ny, nz);
        this.aplicarImpacto(vLocal, wLocal, this.tmpNormal, restituicao, atrito, bola);
      }
      return true;
    },

    // Chamado a cada subpasso (≤ 3,5 cm) por objeto-lancavel em voo livre, levitação e puxada do Accio.
    colidirSubpasso(p, v, sdt, modo) {
      const bola = this.bolaComp();
      if (!bola || !this.colisores) return false;
      this.cestaEl.object3D.updateWorldMatrix(true, false);
      this.tmpInv.copy(this.cestaEl.object3D.matrixWorld).invert();
      this.cestaEl.object3D.getWorldQuaternion(this.tmpQuat);
      this.tmpQuatInv.copy(this.tmpQuat).invert();

      const cLocal = this.tmpLocal.set(p.x, p.y + RAIO_BOLA, p.z).applyMatrix4(this.tmpInv);
      const livre = modo === 'livre';
      const vLocal = this.tmpVel.copy(v).applyQuaternion(this.tmpQuatInv);
      const wLocal = livre && bola.velocidadeAngular
        ? this.tmpOmega.copy(bola.velocidadeAngular).applyQuaternion(this.tmpQuatInv)
        : null;

      const {tabela, suporteAro, bracoPoste, aro, poste, basePoste} = this.colisores;
      let colidiu = false;
      for (let it = 0; it < 2; it++) {
        let tocou = false;
        if (this.resolverCaixa(cLocal, vLocal, wLocal, tabela, 0.62, 0.18, bola, livre)) tocou = true;
        if (this.resolverCaixa(cLocal, vLocal, wLocal, suporteAro, 0.55, 0.16, bola, livre)) tocou = true;
        if (this.resolverCaixa(cLocal, vLocal, wLocal, bracoPoste, 0.50, 0.16, bola, livre)) tocou = true;
        if (this.resolverCilindro(cLocal, vLocal, wLocal, poste, 0.55, 0.15, bola, livre)) tocou = true;
        if (this.resolverCilindro(cLocal, vLocal, wLocal, basePoste, 0.50, 0.15, bola, livre)) tocou = true;
        if (this.resolverToroAro(cLocal, vLocal, wLocal, aro, 0.58, 0.22, bola, livre)) tocou = true;
        if (tocou) colidiu = true;
        else break;
      }

      // Atrito suave da rede logo abaixo do aro (sem bloquear a queda).
      if (livre && sdt > 0) {
        const rRede = Math.hypot(cLocal.x - aro.x, cLocal.z - aro.z);
        if (cLocal.y < aro.y - 0.02 && cLocal.y > aro.y - 0.42 && rRede < RAIO_ARO - 0.02) {
          const amortXZ = Math.max(0, 1 - 2.2 * sdt);
          const amortY = Math.max(0, 1 - 0.9 * sdt);
          vLocal.x *= amortXZ;
          vLocal.z *= amortXZ;
          vLocal.y *= amortY;
        }
      }

      if (colidiu || livre) {
        cLocal.applyMatrix4(this.cestaEl.object3D.matrixWorld);
        p.set(cLocal.x, Math.max(0, cLocal.y - RAIO_BOLA), cLocal.z);
        if (livre) {
          v.copy(vLocal).applyQuaternion(this.tmpQuat);
          if (wLocal) bola.velocidadeAngular.copy(wLocal).applyQuaternion(this.tmpQuat);
        }
      }

      if (livre) {
        const aroMundo = this.centroAroMundo(this.tmpAro);
        this.tmpBola.set(p.x, p.y + RAIO_BOLA, p.z);
        this.verificarPontuacao(bola, this.tmpBola, v, aroMundo);
      } else {
        this.armadoParaCesta = false;
        if (!this.anteriorBola) this.anteriorBola = new THREE.Vector3();
        this.anteriorBola.set(p.x, p.y + RAIO_BOLA, p.z);
      }
      return colidiu;
    },

    // Máquina de estados de pontuação: só conta com a bola livre descendo de cima para baixo por dentro
    // do anel, depois de ter estado claramente acima do plano do aro; bola parada sobre o aro nunca repete ponto.
    verificarPontuacao(bola, centro, v, aro) {
      if (!this.anteriorBola) {
        this.anteriorBola = centro.clone();
        return;
      }
      if (bola.estado !== 'livre' || bola.leviosoAte) {
        this.armadoParaCesta = false;
        this.anteriorBola.copy(centro);
        return;
      }

      const rXZ = Math.hypot(centro.x - aro.x, centro.z - aro.z);

      // Depois de pontuar (ou de subir pelo aro por baixo), só re-arma após sair da zona do anel.
      if (this.precisaSairDoAro) {
        if (centro.y <= aro.y - 0.22 || centro.y >= aro.y + 0.16 || rXZ > RAIO_ARO + RAIO_BOLA + 0.18) {
          this.precisaSairDoAro = false;
        }
      }

      // Passagem de baixo para cima pelo aro desarma a pontuação.
      if (this.anteriorBola.y < aro.y && centro.y >= aro.y && rXZ <= RAIO_ARO + 0.04) {
        this.armadoParaCesta = false;
        this.precisaSairDoAro = true;
      }

      // Arma quando a bola livre está claramente acima do aro, dentro da boca de entrada.
      if (!this.precisaSairDoAro && centro.y >= aro.y + 0.06 && rXZ <= RAIO_ARO + RAIO_BOLA * 1.6) {
        this.armadoParaCesta = true;
      } else if (rXZ > RAIO_ARO + RAIO_BOLA * 3 && centro.y < aro.y - 0.10) {
        this.armadoParaCesta = false;
      }

      if (this.armadoParaCesta && !this.precisaSairDoAro &&
          performance.now() >= this.bloqueioCestaAte &&
          this.anteriorBola.y >= aro.y && centro.y < aro.y && v.y < -0.15) {
        const dy = this.anteriorBola.y - centro.y;
        const frac = dy > 1e-6 ? (this.anteriorBola.y - aro.y) / dy : 0;
        const cx = this.anteriorBola.x + (centro.x - this.anteriorBola.x) * frac;
        const cz = this.anteriorBola.z + (centro.z - this.anteriorBola.z) * frac;
        if (Math.hypot(cx - aro.x, cz - aro.z) <= RAIO_ARO - 0.01) {
          this.registrarCesta(aro);
          this.armadoParaCesta = false;
          this.precisaSairDoAro = true;
        }
      }

      this.anteriorBola.copy(centro);
    },

    dentroDaArena(p) {
      return REGIOES_ARENA.some(r => p.x >= r.minX && p.x <= r.maxX && p.z >= r.minZ && p.z <= r.maxZ);
    },

    // A bola fica livre por toda a arena (como caixotes e baldes); só retorna se cair abaixo do
    // piso, ficar com coordenadas inválidas ou sair dos limites da arena (inacessível).
    verificarRetorno(dt, bola, centro) {
      if (!Number.isFinite(centro.x) || !Number.isFinite(centro.y) || !Number.isFinite(centro.z) ||
          centro.y < -0.3 || centro.y > 25) {
        this.resetarBola('caiu');
        return;
      }
      if (bola.estado !== 'livre' || bola.leviosoAte) {
        this.tempoFora = 0;
        return;
      }
      if (!this.dentroDaArena(centro)) {
        this.tempoFora += dt;
        if (this.tempoFora >= this.data.tempoForaArena) this.resetarBola('fora-arena');
        return;
      }
      this.tempoFora = 0;
    },

    animarFeedback(dt) {
      if (this.flashRestante > 0) {
        this.flashRestante = Math.max(0, this.flashRestante - dt);
        const p = 1 - this.flashRestante / 0.65;
        this.flashAro.scale.setScalar(1 + p * 0.85);
        this.flashAro.material.opacity = (1 - p) * 0.95;
        this.flashAro.visible = this.flashRestante > 0;
        if (this.redeNode) {
          const balanco = Math.sin(p * Math.PI * 3) * (1 - p) * 0.14;
          this.redeNode.scale.set(1 + balanco, 1 - balanco * 0.5, 1 + balanco);
        }
      } else if (this.redeNode && this.redeNode.scale.x !== 1) {
        this.redeNode.scale.set(1, 1, 1);
      }
      if (this.destaquePlacar > 0) {
        this.destaquePlacar = Math.max(0, this.destaquePlacar - dt);
        if (this.destaquePlacar === 0) this.desenharPlacar(false);
      }
    },

    tick(time, delta) {
      const dt = Math.min(delta || 0, 100) / 1000;
      if (!dt) return;
      this.animarFeedback(dt);
      const bola = this.bolaComp();
      if (!bola || bola.quebrado) return;
      if (!this.colisorRegistrado) this.registrarColisorNaBola(bola);
      const centro = bola.centro(this.tmpBola);
      if (bola.estado !== 'livre' || bola.leviosoAte) {
        this.armadoParaCesta = false;
        if (!this.anteriorBola) this.anteriorBola = new THREE.Vector3();
        this.anteriorBola.copy(centro);
      }
      this.verificarRetorno(dt, bola, centro);
    }
  });

  Object.assign(AFRAME.components['minigame-cesta'], {RAIO_BOLA, RAIO_ARO, ALTURA_ARO, LADO_AREA});
})();
