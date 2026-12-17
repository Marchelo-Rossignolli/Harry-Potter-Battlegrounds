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
 * - A bola (#bola-cesta, com objeto-lancavel indestrutível e sem dano) permanece livre pela arena
 *   como os caixotes e baldes, respondendo normalmente a Levioso, Wingardium Leviosa e Accio.
 * - Passagem da bola livre pelo aro de cima para baixo conta 1 cesta, com retorno visual (anel
 *   dourado, balanço da rede e destaque no contador) e retorno sonoro reutilizando
 *   som-interface.voz('confirmado') (nenhum som novo é criado).
 * - Só volta ao ponto inicial se cair abaixo do piso ou sair dos limites da arena (inacessível).
 * - Usa cesta-basquete.glb (nós `centro-aro`, `aro`, `tabela` e `rede`) e bola-basquete.glb quando
 *   presentes, com fallback imediato em primitivas low poly (RAIO_BOLA = 0,12; RAIO_ARO = 0,24;
 *   ALTURA_ARO = 2,20).
 *
 * Eventos emitidos na cena (bubbles = false):
 * - `cesta-marcada` {cestas, posicao}
 * - `cesta-bola-retornou` {motivo, posicao}
 */
(() => {
  const RAIO_BOLA = 0.12;
  const RAIO_ARO = 0.24;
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
      this.anteriorBola = null;
      this.tmpAro = new THREE.Vector3();
      this.tmpBola = new THREE.Vector3();
      this.tmpLocal = new THREE.Vector3();
      this.tmpVel = new THREE.Vector3();
      this.tmpPoste = new THREE.Vector3();
      this.tmpInv = new THREE.Matrix4();
      this.tmpQuat = new THREE.Quaternion();
      this.tmpQuatInv = new THREE.Quaternion();

      this.areaCentro = this.el.object3D.position.clone();
      this.inicioBola = new THREE.Vector3(this.areaCentro.x, 0, this.areaCentro.z + BOLA_OFFSET_Z);

      this.montarArea();
      this.montarCesta();
      this.montarPlacar();
      this.montarFlash();
      this.prepararBola();

      this.carregarModelos = this.carregarModelos.bind(this);
      if (this.el.sceneEl.hasLoaded) this.carregarModelos();
      else this.el.sceneEl.addEventListener('loaded', this.carregarModelos, {once: true});
    },

    remove() {
      this.el.sceneEl.removeEventListener('loaded', this.carregarModelos);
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

      const aro = new THREE.Mesh(new THREE.TorusGeometry(RAIO_ARO, 0.015, 10, 28), laranja);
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
        new THREE.TorusGeometry(RAIO_ARO, 0.022, 8, 28),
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
      if (comp) comp.origem.copy(this.inicioBola);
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
      bola.emVoo = false;
      bola.armado = false;
      bola.leviosoAte = 0;
      bola.flutuarAte = 0;
      bola.parado = true;
      bola.el.object3D.position.copy(this.inicioBola);
      bola.el.object3D.rotation.set(0, 0, 0);
      this.tempoFora = 0;
      this.anteriorBola = bola.centro(new THREE.Vector3());
      this.el.sceneEl.emit('cesta-bola-retornou', {
        motivo,
        posicao: {x: this.inicioBola.x, y: this.inicioBola.y, z: this.inicioBola.z}
      }, false);
    },

    colidirEstrutura(bola, aro) {
      if (bola.estado !== 'livre' || bola.leviosoAte) return;
      const p = bola.el.object3D.position;
      const v = bola.velocidade;

      // Poste vertical atrás da tabela.
      this.cestaEl.object3D.getWorldPosition(this.tmpPoste);
      if (p.y < 2.55) {
        const dx = p.x - this.tmpPoste.x;
        const dz = p.z - this.tmpPoste.z;
        const lim = 0.06 + RAIO_BOLA;
        const dist = Math.hypot(dx, dz);
        if (dist < lim) {
          const nx = dist > 1e-5 ? dx / dist : 0;
          const nz = dist > 1e-5 ? dz / dist : -1;
          p.x = this.tmpPoste.x + nx * lim;
          p.z = this.tmpPoste.z + nz * lim;
          const vn = v.x * nx + v.z * nz;
          if (vn < 0) {
            v.x -= 1.45 * vn * nx;
            v.z -= 1.45 * vn * nz;
          }
        }
      }

      // Tabela (no referencial da cesta, face frontal em z ≈ 0,16).
      this.cestaEl.object3D.updateWorldMatrix(true, false);
      this.tmpInv.copy(this.cestaEl.object3D.matrixWorld).invert();
      this.tmpLocal.set(p.x, p.y + RAIO_BOLA, p.z).applyMatrix4(this.tmpInv);
      if (Math.abs(this.tmpLocal.x) <= 0.50 && this.tmpLocal.y >= 2.10 && this.tmpLocal.y <= 2.86 &&
          this.tmpLocal.z >= 0.12 - RAIO_BOLA && this.tmpLocal.z <= 0.16 + RAIO_BOLA) {
        this.cestaEl.object3D.getWorldQuaternion(this.tmpQuat);
        this.tmpQuatInv.copy(this.tmpQuat).invert();
        this.tmpVel.copy(v).applyQuaternion(this.tmpQuatInv);
        const lado = this.tmpLocal.z >= 0.14 ? 1 : -1;
        this.tmpLocal.z = lado > 0 ? 0.16 + RAIO_BOLA : 0.12 - RAIO_BOLA;
        if (this.tmpVel.z * lado < 0) this.tmpVel.z = -this.tmpVel.z * 0.55;
        this.tmpLocal.applyMatrix4(this.cestaEl.object3D.matrixWorld);
        p.set(this.tmpLocal.x, Math.max(0, this.tmpLocal.y - RAIO_BOLA), this.tmpLocal.z);
        v.copy(this.tmpVel).applyQuaternion(this.tmpQuat);
      }

      // Borda externa do aro: repele toques rasantes sem travar bolas que passam pelo centro.
      const cy = p.y + RAIO_BOLA;
      const dy = cy - aro.y;
      if (Math.abs(dy) < RAIO_BOLA + 0.015) {
        const dx = p.x - aro.x;
        const dz = p.z - aro.z;
        const rXZ = Math.hypot(dx, dz);
        if (rXZ > RAIO_ARO - 0.03 && rXZ < RAIO_ARO + RAIO_BOLA) {
          const rx = dx / rXZ;
          const rz = dz / rXZ;
          const distTubo = Math.hypot(rXZ - RAIO_ARO, dy);
          const raioTubo = RAIO_BOLA + 0.015;
          if (distTubo < raioTubo && distTubo > 1e-5) {
            const nr = (rXZ - RAIO_ARO) / distTubo;
            const ny = dy / distTubo;
            const empurrao = raioTubo - distTubo;
            p.x += rx * nr * empurrao;
            p.z += rz * nr * empurrao;
            p.y = Math.max(0, p.y + ny * empurrao);
            const vn = (v.x * rx + v.z * rz) * nr + v.y * ny;
            if (vn < 0) {
              v.x -= 1.4 * vn * rx * nr;
              v.z -= 1.4 * vn * rz * nr;
              v.y -= 1.4 * vn * ny;
            }
          }
        }
      }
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
      const aro = this.centroAroMundo(this.tmpAro);
      this.colidirEstrutura(bola, aro);
      const centro = bola.centro(this.tmpBola);

      // Detecção de passagem de cima para baixo pelo plano do aro (somente com a bola livre,
      // solta ou arremessada; conduzi-la levitada pelo aro não pontua).
      if (bola.estado === 'livre' && this.anteriorBola && performance.now() >= this.bloqueioCestaAte &&
          this.anteriorBola.y >= aro.y && centro.y < aro.y) {
        const dy = this.anteriorBola.y - centro.y;
        const frac = dy > 1e-6 ? (this.anteriorBola.y - aro.y) / dy : 0;
        const cx = this.anteriorBola.x + (centro.x - this.anteriorBola.x) * frac;
        const cz = this.anteriorBola.z + (centro.z - this.anteriorBola.z) * frac;
        if (Math.hypot(cx - aro.x, cz - aro.z) <= RAIO_ARO) {
          this.registrarCesta(aro);
        }
      }
      if (!this.anteriorBola) this.anteriorBola = new THREE.Vector3();
      this.anteriorBola.copy(centro);

      this.verificarRetorno(dt, bola, centro);
    }
  });

  Object.assign(AFRAME.components['minigame-cesta'], {RAIO_BOLA, RAIO_ARO, ALTURA_ARO, LADO_AREA});
})();
