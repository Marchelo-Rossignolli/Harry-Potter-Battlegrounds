/* global AFRAME, THREE */
/**
 * Componente A-Frame: lancador-treino
 *
 * Atacante de treino do Protego. Um cristal flutuante lança projéteis contra o jogador enquanto ele
 * está dentro da estação marcada no piso. Antes de cada disparo o cristal brilha por `aviso`
 * segundos, o que permite ensaiar o bloqueio perfeito. Atingido pelo Estupefaça (`atordoado`), fica
 * cinza, gira devagar e não dispara até o fim do atordoamento.
 *
 * Os projéteis são criados por `escudo-protego.lancar()`, o mesmo caminho que o inimigo usará.
 *
 * Eventos no próprio elemento: `atordoado-fim`.
 */
(() => {
  const COR_ATIVO = new THREE.Color('#7a4dff');
  const COR_AVISO = new THREE.Color('#d9c2ff');
  const COR_ATORDOADO = new THREE.Color('#6d6d74');

  AFRAME.registerComponent('lancador-treino', {
    schema: {
      estacao: {type: 'vec3', default: {x: 4, y: 0, z: 0.5}},  // centro da estação, no mundo
      raioEstacao: {default: 0.9},
      intervalo: {default: 2.6},   // s entre disparos
      aviso: {default: 0.6},       // s de brilho antes do disparo
      atrasoInicial: {default: 1.2},
      velocidade: {default: 4.5},  // m/s
      dano: {default: 10}
    },

    init() {
      this.relogio = 0;
      this.atordoadoAte = 0;
      this.dentro = false;
      this.agora = 0;
      this.cabeca = new THREE.Vector3();
      this.origem = new THREE.Vector3();
      this.head = document.getElementById('head');

      this.cristal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.22),
        new THREE.MeshStandardMaterial({color: COR_ATIVO.clone(), emissive: COR_ATIVO.clone(),
          emissiveIntensity: 0.35, metalness: 0.2, roughness: 0.4})
      );
      this.cristal.scale.set(1, 1.5, 1);
      this.cristal.name = 'lancador-cristal';
      this.anel = new THREE.Mesh(
        new THREE.TorusGeometry(0.36, 0.018, 8, 40),
        new THREE.MeshBasicMaterial({color: '#cbb6ff', transparent: true, opacity: 0.7})
      );
      this.anel.rotation.x = Math.PI / 2;
      this.el.object3D.add(this.cristal, this.anel);

      // Estação no piso: um anel aberto que indica onde o treino começa.
      this.marca = new THREE.Mesh(
        new THREE.RingGeometry(this.data.raioEstacao - 0.08, this.data.raioEstacao, 48),
        new THREE.MeshBasicMaterial({color: '#9fd8ff', transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false})
      );
      this.marca.rotation.x = -Math.PI / 2;
      this.marca.name = 'lancador-estacao';
      this.el.sceneEl.object3D.add(this.marca);

      this.onAtordoado = e => {
        this.atordoadoAte = this.agora + (e.detail?.duracao ?? 3);
        this.relogio = 0;
      };
      this.el.addEventListener('atordoado', this.onAtordoado);
    },

    update() {
      const e = this.data.estacao;
      this.marca.position.set(e.x, e.y + 0.02, e.z);
    },

    remove() {
      this.el.removeEventListener('atordoado', this.onAtordoado);
      for (const obj of [this.cristal, this.anel, this.marca]) {
        obj.parent?.remove(obj);
        obj.geometry.dispose();
        obj.material.dispose();
      }
    },

    atordoado() {
      return this.agora < this.atordoadoAte;
    },

    tick(time, delta) {
      const dt = Math.min(delta || 0, 100) / 1000;
      const d = this.data;
      const estavaAtordoado = this.atordoado();
      this.agora = time / 1000;
      if (estavaAtordoado && !this.atordoado()) this.el.emit('atordoado-fim', {}, false);

      this.head.object3D.updateWorldMatrix(true, false);
      this.head.object3D.getWorldPosition(this.cabeca);
      const dx = this.cabeca.x - d.estacao.x;
      const dz = this.cabeca.z - d.estacao.z;
      const dentro = dx * dx + dz * dz <= d.raioEstacao * d.raioEstacao;
      if (dentro && !this.dentro) this.relogio = d.intervalo - d.atrasoInicial;
      this.dentro = dentro;
      this.marca.material.opacity = dentro ? 0.85 : 0.55;

      // Olha para o jogador e flutua.
      this.cristal.position.y = Math.sin(this.agora * 1.6) * 0.05;
      const material = this.cristal.material;
      if (this.atordoado()) {
        this.cristal.rotation.y += dt * 0.6;
        this.anel.rotation.z += dt * 0.3;
        material.color.copy(COR_ATORDOADO);
        material.emissive.copy(COR_ATORDOADO);
        material.emissiveIntensity = 0.1;
        return;
      }
      this.cristal.rotation.y += dt * 1.8;
      this.anel.rotation.z += dt * 1.2;

      if (!dentro) {
        material.color.copy(COR_ATIVO);
        material.emissive.copy(COR_ATIVO);
        material.emissiveIntensity = 0.35;
        return;
      }
      this.relogio += dt;
      const faltam = d.intervalo - this.relogio;
      const carga = faltam <= d.aviso ? 1 - Math.max(0, faltam) / d.aviso : 0;
      material.color.copy(COR_ATIVO).lerp(COR_AVISO, carga);
      material.emissive.copy(COR_ATIVO).lerp(COR_AVISO, carga);
      material.emissiveIntensity = 0.35 + carga * 1.4;
      if (this.relogio < d.intervalo) return;
      this.relogio = 0;
      this.disparar();
    },

    disparar() {
      const escudo = this.el.sceneEl.components['escudo-protego'];
      if (!escudo) return null;
      this.cristal.getWorldPosition(this.origem);
      return escudo.lancar({
        origem: this.origem,
        velocidade: this.data.velocidade,
        dano: this.data.dano,
        atacante: this.el
      });
    }
  });
})();
