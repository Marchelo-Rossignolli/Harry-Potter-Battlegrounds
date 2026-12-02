/* global AFRAME, THREE */
/**
 * Componente A-Frame: queimando
 * Atributo "queimando" do Confringo, aplicável a qualquer alvo (`.alvo-feitico`): o boneco ou um
 * objeto lançável. Mostra chamas presas ao alvo e, a cada pulso, emite no próprio elemento
 * `feitico-dano` {dano, feitico: 'confringo', conjuracao, origem: 'queimadura'} (bubbles).
 * Quem recebe o evento aplica o dano à própria vida.
 *
 * Valores (da tabela `AFRAME.components['alvo-boneco'].dano`): simples, 3 em 3 s (um pulso);
 * completa, 9 em 9 s (3 a cada 3 s). Um Confringo novo renova a queimadura. Se a voz confirmar
 * depois do disparo (`feitico-conjuracao` com `momento: 'voz'`), uma queimadura simples recente
 * passa a completa sem recomeçar.
 *
 * Um objeto que quebra (`objeto-quebrado` no próprio elemento) apaga as chamas na hora.
 *
 * Uso: `el.setAttribute('queimando', '')` e `el.components.queimando.acender('simples' | 'completa')`.
 */
(() => {
  const TEXTURA_BRASA = 'assets/textures/efeitos/brasa-confringo.png';
  // Arte do Design para as chamas; enquanto não existir, as chamas são cones procedurais.
  const TEXTURA_CHAMA = 'assets/textures/efeitos/chama-queimando.png';
  const PALETA = ['#ff7b00', '#d90467', '#ffb347', '#fff6cc'];
  const PADRAO = {
    simples: { total: 3, duracao: 3, intervalo: 3 },
    completa: { total: 9, duracao: 9, intervalo: 3 }
  };
  let texturaBrasa = null;
  let texturaChama = null;
  let chamaPronta = false;
  let geometriaChama = null;
  let geometriaPlanoChama = null;
  let geometriaBrasa = null;

  function recursos() {
    if (!texturaBrasa) {
      texturaBrasa = new THREE.TextureLoader().load(TEXTURA_BRASA);
      texturaBrasa.colorSpace = THREE.SRGBColorSpace;
      texturaBrasa.userData = { shared: true };
      geometriaChama = new THREE.ConeGeometry(0.045, 0.2, 7, 1, true);
      geometriaChama.translate(0, 0.1, 0);
      geometriaChama.userData = { shared: true };
      geometriaBrasa = new THREE.PlaneGeometry(1, 1);
      geometriaBrasa.userData = { shared: true };
      geometriaPlanoChama = new THREE.PlaneGeometry(0.16, 0.24);
      geometriaPlanoChama.translate(0, 0.12, 0);
      geometriaPlanoChama.userData = { shared: true };
      texturaChama = new THREE.TextureLoader().load(TEXTURA_CHAMA, () => { chamaPronta = true; }, undefined, () => {});
      texturaChama.colorSpace = THREE.SRGBColorSpace;
      texturaChama.userData = { shared: true };
    }
  }

  function parametros(conjuracao) {
    const tabela = AFRAME.components['alvo-boneco']?.dano?.('confringo', conjuracao)?.continuo;
    return tabela || { ...PADRAO[conjuracao] };
  }

  AFRAME.registerComponent('queimando', {
    schema: {
      // Prazo, a partir do acerto, em que a voz ainda promove a queimadura simples.
      janelaPromocao: { default: 2 }
    },

    init() {
      recursos();
      this.ativo = false;
      this.relogio = 0;
      this.grupo = new THREE.Group();
      this.grupo.name = 'queimando';
      this.grupo.visible = false;
      this.el.object3D.add(this.grupo);
      this.chamas = [];
      this.brasas = [];
      this.onConjuracao = this.onConjuracao.bind(this);
      this.onQuebrado = this.onQuebrado.bind(this);
      this.el.sceneEl.addEventListener('feitico-conjuracao', this.onConjuracao);
      this.el.addEventListener('objeto-quebrado', this.onQuebrado);
    },

    remove() {
      this.el.sceneEl.removeEventListener('feitico-conjuracao', this.onConjuracao);
      this.el.removeEventListener('objeto-quebrado', this.onQuebrado);
      this.limparChamas();
      if (this.grupo.parent) this.grupo.parent.remove(this.grupo);
    },

    /** Acende ou renova a queimadura. */
    acender(conjuracao, disparo = null) {
      const tipo = conjuracao === 'completa' ? 'completa' : 'simples';
      this.estado = { conjuracao: tipo, ...parametros(tipo), elapsed: 0, aplicado: 0, pulso: 1, inicio: this.relogio, disparo };
      this.ativo = true;
      this.apagando = 0;
      this.montarChamas(tipo);
      this.grupo.visible = true;
      this.el.emit('queimando-inicio', { conjuracao: tipo }, false);
    },

    /** Promove a queimadura em andamento para a completa, mantendo o que já foi aplicado. */
    promover() {
      if (!this.ativo || this.estado.conjuracao === 'completa') return false;
      Object.assign(this.estado, parametros('completa'), { conjuracao: 'completa' });
      this.montarChamas('completa');
      return true;
    },

    /** Apaga imediatamente, sem novos pulsos (por exemplo, quando o alvo quebra ou cai). */
    apagar() {
      this.ativo = false;
      this.estado = null;
      this.grupo.visible = false;
      this.limparChamas();
    },

    /** O objeto quebrou: sem novos pulsos nem chamas (o evento borbulha de filhos; só vale o próprio). */
    onQuebrado(event) {
      if (event.target !== this.el && event.detail?.objeto !== this.el) return;
      if (!this.ativo && !this.apagando) return;
      const conjuracao = this.estado?.conjuracao || null;
      this.apagar();
      this.apagando = 0;
      this.el.emit('queimando-fim', { conjuracao, motivo: 'quebrado' }, false);
    },

    onConjuracao(event) {
      const detalhe = event.detail || {};
      if (detalhe.momento !== 'voz' || detalhe.tipo !== 'completa' || detalhe.feitico !== 'confringo') return;
      if (!this.ativo || this.relogio - this.estado.inicio > this.data.janelaPromocao) return;
      // Só a queimadura do disparo promovido. Um Confringo ainda em voo recebe a promoção e acerta
      // como completo; sem ID, nada é promovido.
      const efeitos = this.el.sceneEl.components['efeitos-feiticos'];
      const disparo = detalhe.disparo ?? efeitos?.disparoPromovido?.('confringo', detalhe) ?? null;
      if (disparo == null || this.estado.disparo !== disparo) return;
      this.promover();
    },

    /** Caixa das malhas do alvo no espaço do próprio elemento, sem efeitos visuais. */
    caixaLocal() {
      const objeto = this.el.object3D;
      objeto.updateWorldMatrix(true, true);
      const inversa = new THREE.Matrix4().copy(objeto.matrixWorld).invert();
      const caixa = new THREE.Box3();
      const parcial = new THREE.Box3();
      const matriz = new THREE.Matrix4();
      objeto.traverse(no => {
        if (!no.isMesh || no.name === 'spell-ignore-raycast' || !no.geometry) return;
        let ignorar = false;
        for (let p = no; p && p !== objeto; p = p.parent) if (p === this.grupo) ignorar = true;
        if (ignorar) return;
        if (!no.geometry.boundingBox) no.geometry.computeBoundingBox();
        parcial.copy(no.geometry.boundingBox).applyMatrix4(matriz.multiplyMatrices(inversa, no.matrixWorld));
        caixa.union(parcial);
      });
      if (caixa.isEmpty()) caixa.set(new THREE.Vector3(-0.2, 0, -0.2), new THREE.Vector3(0.2, 0.5, 0.2));
      return caixa;
    },

    limparChamas() {
      for (const item of [...this.chamas, ...this.brasas]) {
        this.grupo.remove(item.mesh);
        item.mat.dispose();
      }
      this.chamas = [];
      this.brasas = [];
    },

    /** Chamas distribuídas sobre o alvo: poucas na simples, muitas e altas na completa. */
    montarChamas(tipo) {
      this.limparChamas();
      const caixa = this.caixaLocal();
      const tamanho = caixa.getSize(new THREE.Vector3());
      const centro = caixa.getCenter(new THREE.Vector3());
      const completa = tipo === 'completa';
      const quantidade = completa ? 16 : 6;
      const escala = (completa ? 1.25 : 0.8) * THREE.MathUtils.clamp(Math.max(tamanho.x, tamanho.z) / 0.6, 0.6, 1.6);
      for (let i = 0; i < quantidade; i++) {
        const angulo = (i / quantidade) * Math.PI * 2 + (i % 2) * 0.4;
        const altura = caixa.min.y + tamanho.y * (0.25 + 0.7 * ((i * 0.618) % 1));
        const mat = new THREE.MeshBasicMaterial(chamaPronta
          ? { map: texturaChama, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide }
          : { color: PALETA[i % PALETA.length], transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
        const mesh = new THREE.Mesh(chamaPronta ? geometriaPlanoChama : geometriaChama, mat);
        mesh.name = 'spell-ignore-raycast';
        mesh.position.set(centro.x + Math.cos(angulo) * tamanho.x * 0.5, altura, centro.z + Math.sin(angulo) * tamanho.z * 0.5);
        mesh.scale.setScalar(escala * (0.7 + 0.5 * ((i * 0.37) % 1)));
        this.grupo.add(mesh);
        this.chamas.push({ mesh, mat, base: mesh.scale.x, fase: i * 1.7, plano: chamaPronta });
      }
      // Brasas (textura do Design) voltadas para o jogador, que pulsam a cada parcela de dano.
      const brasas = completa ? 4 : 2;
      for (let i = 0; i < brasas; i++) {
        const mat = new THREE.MeshBasicMaterial({
          map: texturaBrasa, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide
        });
        const mesh = new THREE.Mesh(geometriaBrasa, mat);
        mesh.name = 'spell-ignore-raycast';
        const angulo = (i / brasas) * Math.PI * 2 + 0.6;
        mesh.position.set(
          centro.x + Math.cos(angulo) * tamanho.x * 0.3,
          caixa.min.y + tamanho.y * (0.45 + 0.3 * (i % 2)),
          centro.z + Math.sin(angulo) * tamanho.z * 0.3 + tamanho.z * 0.3
        );
        const lado = (completa ? 0.26 : 0.18) * escala;
        mesh.scale.setScalar(lado);
        this.grupo.add(mesh);
        this.brasas.push({ mesh, mat, base: lado, fase: i * 2.1 });
      }
      this.pulsoVisual = 1;
    },

    tick(time, delta) {
      const dt = Math.min(delta || 16, 100) / 1000;
      this.relogio += dt;
      if (!this.ativo && !this.apagando) return;

      if (this.ativo) {
        const e = this.estado;
        e.elapsed += dt;
        while (e.pulso * e.intervalo <= e.elapsed + 1e-6 && e.pulso * e.intervalo <= e.duracao + 1e-6) {
          const alvo = e.total * Math.min(1, (e.pulso * e.intervalo) / e.duracao);
          const dano = alvo - e.aplicado;
          e.aplicado = alvo;
          e.pulso++;
          this.pulsoVisual = 1;
          this.el.emit('feitico-dano', { dano, feitico: 'confringo', conjuracao: e.conjuracao, origem: 'queimadura' }, true);
          if (!this.ativo) return; // o alvo pode ter apagado as chamas ao quebrar ou cair
        }
        if (e.elapsed >= e.duracao) {
          this.ativo = false;
          this.apagando = 0.5;
          this.el.emit('queimando-fim', { conjuracao: e.conjuracao }, false);
        }
      } else {
        this.apagando = Math.max(0, this.apagando - dt);
        if (this.apagando === 0) {
          this.apagar();
          return;
        }
      }

      const fade = this.ativo ? 1 : this.apagando / 0.5;
      this.pulsoVisual = Math.max(0, (this.pulsoVisual || 0) - dt * 2.5);
      const t = this.relogio;
      for (const c of this.chamas) {
        const tremor = 0.75 + 0.35 * Math.sin(t * 17 + c.fase) + 0.15 * Math.sin(t * 31 + c.fase * 2);
        c.mesh.scale.set(c.base * (0.9 + 0.1 * Math.sin(t * 13 + c.fase)), c.base * (tremor + 0.5 * this.pulsoVisual), c.base);
        c.mat.opacity = 0.9 * fade;
      }
      // Planos voltados para a câmera, no espaço local do alvo.
      const camera = this.el.sceneEl.camera;
      const voltado = camera ? camera.getWorldQuaternion(new THREE.Quaternion())
        .premultiply(this.el.object3D.getWorldQuaternion(new THREE.Quaternion()).invert()) : null;
      if (voltado) for (const c of this.chamas) if (c.plano) c.mesh.quaternion.copy(voltado);
      for (const b of this.brasas) {
        if (voltado) b.mesh.quaternion.copy(voltado);
        b.mesh.scale.setScalar(b.base * (1 + 0.45 * this.pulsoVisual + 0.06 * Math.sin(t * 9 + b.fase)));
        b.mat.opacity = 0.95 * fade;
      }
    }
  });
})();
