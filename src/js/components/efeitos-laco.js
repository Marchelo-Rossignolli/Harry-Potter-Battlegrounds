// Efeitos visuais do laço sobre os objetos lançáveis (na cena), lidos a cada quadro do estado de
// `laco-feiticos` e de cada `objeto-lancavel`, sem eventos próprios:
//   argola (`laco-wingardium.png` / `laco-accio.png`) em volta do alvo enquanto o laço está aberto; no Accio à
//   espera da puxada, a argola pulsa forte e pisca, como sinal de "puxe agora";
//   hélice dupla e plumas (`pluma-wingardium.png`) no Wingardium completo;
//   rastro do objeto arremessado, discreto na simples e intenso na completa;
//   halo (`halo-accio.png`) sob o objeto que flutua após o Accio completo.
// As texturas são carregadas sob demanda; se uma faltar, o efeito correspondente não aparece.
(() => {
  const PASTA = 'assets/textures/efeitos/';
  const CIANO = 0x38d9f5;
  const AMBAR = 0xffb703;
  const PONTOS_HELICE = 48;
  const PONTOS_RASTRO = 24;
  const PLUMAS = 8;

  const texturas = {};
  // Devolve a textura carregada, ou null enquanto carrega ou se o arquivo faltar.
  function textura(nome) {
    if (!(nome in texturas)) {
      texturas[nome] = null;
      new THREE.TextureLoader().load(PASTA + nome, tex => {
        tex.colorSpace = THREE.SRGBColorSpace;
        texturas[nome] = tex;
      }, undefined, () => { texturas[nome] = false; });
    }
    return texturas[nome] || null;
  }

  const materialEfeito = (cor, opacidade) => ({
    color: cor, transparent: true, opacity: opacidade, depthWrite: false, blending: THREE.NormalBlending
  });

  AFRAME.registerComponent('efeitos-laco', {
    init() {
      this.raiz = new THREE.Group();
      this.raiz.name = 'spell-ignore-raycast';
      this.el.object3D.add(this.raiz);
      this.tmp = new THREE.Vector3();
      this.centro = new THREE.Vector3();
      this.ponta = new THREE.Vector3();
      this.camera = new THREE.Vector3();
      this.tip = this.el.querySelector('#wand-tip');
      this.boneco = this.el.querySelector('#training-dummy');

      this.argola = new THREE.Sprite(new THREE.SpriteMaterial(materialEfeito(0xffffff, 0.9)));
      this.helices = [0, Math.PI].map(fase => {
        const linha = this.linha(PONTOS_HELICE, CIANO, 0.85);
        linha.userData.fase = fase;
        return linha;
      });
      this.plumas = Array.from({length: PLUMAS}, (_, i) => {
        const s = new THREE.Sprite(new THREE.SpriteMaterial(materialEfeito(0xffffff, 0)));
        s.userData = {fase: i / PLUMAS * Math.PI * 2, deriva: 0.5 + (i % 3) * 0.25};
        return s;
      });
      this.halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({...materialEfeito(0xffffff, 0.8), side: THREE.DoubleSide}));
      this.halo.rotation.x = -Math.PI / 2;
      this.rastros = new Map();
      for (const o of [this.argola, ...this.helices, ...this.plumas, this.halo]) {
        o.name = 'spell-ignore-raycast';
        o.visible = false;
        o.frustumCulled = false;
        this.raiz.add(o);
      }
    },

    remove() {
      this.raiz.traverse(o => {
        o.geometry?.dispose();
        o.material?.dispose();
      });
      this.raiz.removeFromParent();
    },

    linha(pontos, cor, opacidade) {
      const geometria = new THREE.BufferGeometry();
      geometria.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(pontos * 3), 3));
      return new THREE.Line(geometria, new THREE.LineBasicMaterial(materialEfeito(cor, opacidade)));
    },

    tick(time, delta) {
      const laco = this.el.components['laco-feiticos']?.laco || null;
      this.atualizarArgola(laco, time);
      this.atualizarHelice(laco, time);
      const objetos = Array.from(this.el.querySelectorAll('.objeto-lancavel'),
        el => el.components['objeto-lancavel']).filter(Boolean);
      this.atualizarPlumas(objetos.find(o => o.estado === 'levitando' && o.conjuracaoVoo === 'completa'), time);
      this.atualizarHalo(objetos.find(o => o.estado === 'puxando' && o.flutuarAte && o.conjuracaoVoo === 'completa'), time);
      this.atualizarRastros(objetos, Math.min(delta || 0, 100) / 1000);
    },

    // Centro do alvo laçado e raio aproximado da silhueta.
    alvoLaco(laco) {
      if (laco.boneco) {
        laco.boneco.object3D.getWorldPosition(this.centro).setY(1.2);
        return 0.45;
      }
      laco.objeto.centro(this.centro);
      return Math.max(laco.objeto.raio, laco.objeto.altura / 2);
    },

    atualizarArgola(laco, time) {
      const tex = laco && textura(laco.feitico === 'accio' ? 'laco-accio.png' : 'laco-wingardium.png');
      if (!tex || (laco.objeto && laco.objeto.quebrado)) {
        this.argola.visible = false;
        this.argola.userData.puxeAgora = false;
        return;
      }
      const raio = this.alvoLaco(laco);
      const completa = laco.conjuracao === 'completa';
      const puxeAgora = Boolean(laco.aguardandoPuxada);
      const batida = Math.abs(Math.sin(time / 140));
      const pulso = puxeAgora ? 1 + 0.22 * batida : 1 + (completa ? 0.12 : 0.05) * Math.sin(time / (completa ? 110 : 220));
      const material = this.argola.material;
      if (material.map !== tex) {
        material.map = tex;
        material.needsUpdate = true;
      }
      material.rotation = time / (completa ? 300 : 700);
      material.opacity = puxeAgora ? 0.55 + 0.45 * batida : completa ? 0.95 : 0.75;
      this.argola.userData.puxeAgora = puxeAgora;
      this.argola.position.copy(this.centro);
      this.argola.scale.setScalar(raio * 2.6 * pulso);
      this.argola.visible = true;
    },

    // Hélice dupla em torno do fio, da ponta da varinha ao objeto, só no Wingardium completo.
    atualizarHelice(laco, time) {
      const ativa = laco && laco.feitico === 'wingardium-leviosa' && laco.conjuracao === 'completa' &&
        laco.objeto?.estado === 'levitando';
      for (const h of this.helices) h.visible = !!ativa;
      if (!ativa) return;
      this.tip.object3D.getWorldPosition(this.ponta);
      laco.objeto.centro(this.centro);
      const eixo = this.tmp.copy(this.centro).sub(this.ponta);
      const comprimento = eixo.length();
      if (comprimento < 1e-3) return;
      eixo.divideScalar(comprimento);
      const u = new THREE.Vector3(0, 1, 0).cross(eixo);
      if (u.lengthSq() < 1e-6) u.set(1, 0, 0);
      u.normalize();
      const w = new THREE.Vector3().crossVectors(eixo, u);
      const voltas = Math.max(2, comprimento * 2.5);
      for (const h of this.helices) {
        const pos = h.geometry.attributes.position;
        for (let i = 0; i < PONTOS_HELICE; i++) {
          const t = i / (PONTOS_HELICE - 1);
          const ang = t * voltas * Math.PI * 2 - time / 120 + h.userData.fase;
          const r = 0.05 * Math.sin(t * Math.PI) + 0.012;
          const arco = Math.sin(t * Math.PI) * 0.08;
          pos.setXYZ(i,
            this.ponta.x + (this.centro.x - this.ponta.x) * t + (u.x * Math.cos(ang) + w.x * Math.sin(ang)) * r,
            this.ponta.y + (this.centro.y - this.ponta.y) * t + (u.y * Math.cos(ang) + w.y * Math.sin(ang)) * r + arco,
            this.ponta.z + (this.centro.z - this.ponta.z) * t + (u.z * Math.cos(ang) + w.z * Math.sin(ang)) * r);
        }
        pos.needsUpdate = true;
      }
    },

    // Plumas que sobem em espiral em volta do objeto sustentado pelo Wingardium completo.
    atualizarPlumas(objeto, time) {
      const tex = objeto && textura('pluma-wingardium.png');
      for (const p of this.plumas) {
        if (!tex) {
          p.visible = false;
          continue;
        }
        objeto.centro(this.centro);
        const ciclo = ((time / 1000) * p.userData.deriva + p.userData.fase / (Math.PI * 2)) % 1;
        const ang = p.userData.fase + time / 600;
        const r = Math.max(objeto.raio, 0.2) * (1.1 + 0.3 * ciclo);
        p.position.set(this.centro.x + Math.cos(ang) * r, this.centro.y - 0.25 + ciclo * 0.7, this.centro.z + Math.sin(ang) * r);
        if (p.material.map !== tex) {
          p.material.map = tex;
          p.material.needsUpdate = true;
        }
        p.material.opacity = Math.sin(ciclo * Math.PI) * 0.85;
        p.material.rotation = ang;
        p.scale.setScalar(0.12 + 0.06 * Math.sin(ciclo * Math.PI));
        p.visible = true;
      }
    },

    // Halo horizontal sob o objeto que flutua diante do jogador após o Accio completo.
    atualizarHalo(objeto, time) {
      const tex = objeto && textura('halo-accio.png');
      if (!tex) {
        this.halo.visible = false;
        return;
      }
      objeto.centro(this.centro);
      const material = this.halo.material;
      if (material.map !== tex) {
        material.map = tex;
        material.needsUpdate = true;
      }
      const restante = Math.min(1, (objeto.flutuarAte - performance.now()) / 600);
      material.opacity = Math.max(0, restante) * (0.7 + 0.15 * Math.sin(time / 180));
      this.halo.position.set(this.centro.x, this.centro.y - objeto.altura / 2 - 0.12, this.centro.z);
      this.halo.rotation.z = time / 900;
      this.halo.scale.setScalar(Math.max(objeto.raio, 0.2) * 3.2);
      this.halo.visible = true;
    },

    // Rastro em fita atrás de cada objeto em voo; esmaece depois do pouso ou da quebra.
    atualizarRastros(objetos, dt) {
      const camera = this.el.camera;
      if (camera) camera.getWorldPosition(this.camera);
      for (const objeto of objetos) {
        let r = this.rastros.get(objeto);
        if (objeto.emVoo && !objeto.quebrado) {
          if (!r) {
            r = this.criarRastro();
            this.rastros.set(objeto, r);
          }
          if (!r.ativo) {
            r.pontos.length = 0;
            r.ativo = true;
          }
          r.completa = objeto.conjuracaoVoo === 'completa';
          r.opacidade = 1;
          r.pontos.unshift(objeto.centro(new THREE.Vector3()));
          if (r.pontos.length > (r.completa ? PONTOS_RASTRO : PONTOS_RASTRO / 2)) r.pontos.pop();
        } else if (r?.ativo) {
          r.opacidade -= dt / 0.35;
          if (r.opacidade <= 0) r.ativo = false;
        }
        if (r) this.desenharRastro(r);
      }
    },

    criarRastro() {
      const geometria = new THREE.BufferGeometry();
      const n = PONTOS_RASTRO * 2;
      geometria.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
      geometria.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 4), 4));
      const indices = [];
      for (let i = 0; i < PONTOS_RASTRO - 1; i++) {
        const a = i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
      geometria.setIndex(indices);
      const malha = new THREE.Mesh(geometria, new THREE.MeshBasicMaterial({
        ...materialEfeito(0xffffff, 1), vertexColors: true, side: THREE.DoubleSide
      }));
      malha.name = 'spell-ignore-raycast';
      malha.frustumCulled = false;
      malha.visible = false;
      this.raiz.add(malha);
      return {malha, pontos: [], ativo: false, completa: false, opacidade: 0};
    },

    desenharRastro(r) {
      const {malha, pontos} = r;
      malha.visible = r.ativo && pontos.length > 1;
      if (!malha.visible) return;
      const pos = malha.geometry.attributes.position;
      const cor = malha.geometry.attributes.color;
      const base = new THREE.Color(CIANO);
      const largura = r.completa ? 0.22 : 0.08;
      const alfa = (r.completa ? 0.85 : 0.35) * r.opacidade;
      const lado = new THREE.Vector3();
      const visao = new THREE.Vector3();
      for (let i = 0; i < PONTOS_RASTRO; i++) {
        const p = pontos[Math.min(i, pontos.length - 1)];
        const q = pontos[Math.min(i + 1, pontos.length - 1)];
        const anterior = pontos[Math.min(Math.max(i - 1, 0), pontos.length - 1)];
        visao.copy(this.camera).sub(p);
        lado.copy(anterior).sub(q).cross(visao);
        if (lado.lengthSq() < 1e-8) lado.set(0, 1, 0);
        const t = i / (PONTOS_RASTRO - 1);
        const ativo = i < pontos.length;
        lado.setLength(largura * (1 - t) * 0.5);
        pos.setXYZ(i * 2, p.x + lado.x, p.y + lado.y, p.z + lado.z);
        pos.setXYZ(i * 2 + 1, p.x - lado.x, p.y - lado.y, p.z - lado.z);
        const a = ativo ? alfa * (1 - t) : 0;
        // Na completa, o miolo clareia para branco perto do objeto.
        const brilho = r.completa ? (1 - t) * 0.6 : 0;
        for (const k of [i * 2, i * 2 + 1]) {
          cor.setXYZW(k, base.r + (1 - base.r) * brilho, base.g + (1 - base.g) * brilho, base.b + (1 - base.b) * brilho, a);
        }
      }
      pos.needsUpdate = true;
      cor.needsUpdate = true;
    }
  });
})();
