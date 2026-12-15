/* global AFRAME, THREE */
// Pedestal em que a varinha aguarda o jogador durante o tutorial. Enquanto a varinha está guardada,
// ela não aparece na mão nem desenha; `disponivel` habilita a coleta por proximidade.
//
// API: guardar(), entregar(); propriedades `guardada` e `disponivel`.
// Evento emitido na cena: varinha-coletada {}.
(() => {
  AFRAME.registerComponent('varinha-pedestal', {
    schema: {
      raio: {default: 0.8},    // m, no plano, entre a cabeça e o pedestal
      altura: {default: 1.25}  // m, centro da varinha flutuante
    },

    init() {
      this.guardada = false;
      this.disponivel = false;
      this.cabeca = new THREE.Vector3();
      this.base = new THREE.Vector3();
      const grupo = this.grupo = new THREE.Group();
      const pedra = new THREE.MeshStandardMaterial({color: '#8d8577', roughness: 0.95});
      const latao = new THREE.MeshStandardMaterial({color: '#c99e52', roughness: 0.4, metalness: 0.5});
      const cilindro = (topo, pe, altura, y, material) => {
        const mesh = new THREE.Mesh(new THREE.CylinderGeometry(topo, pe, altura, 20), material);
        mesh.position.y = y;
        grupo.add(mesh);
      };
      cilindro(0.26, 0.3, 0.1, 0.05, pedra);
      cilindro(0.15, 0.19, 0.72, 0.46, pedra);
      cilindro(0.25, 0.2, 0.08, 0.86, pedra);
      cilindro(0.26, 0.26, 0.02, 0.91, latao);

      const brilho = (geometria, opacidade) => {
        const mesh = new THREE.Mesh(geometria, new THREE.MeshBasicMaterial({
          color: '#ffd27a', transparent: true, opacity: opacidade, depthWrite: false, fog: false,
          side: THREE.DoubleSide, blending: THREE.AdditiveBlending}));
        grupo.add(mesh);
        return mesh;
      };
      this.halo = brilho(new THREE.SphereGeometry(0.26, 20, 14), 0.22);
      this.halo.position.y = this.data.altura;
      this.feixe = brilho(new THREE.CylinderGeometry(0.1, 0.22, 2.4, 20, 1, true), 0.16);
      this.feixe.position.y = 2.1;
      this.anel = brilho(new THREE.RingGeometry(this.data.raio - 0.06, this.data.raio, 48), 0.5);
      this.anel.rotation.x = -Math.PI / 2;
      this.anel.position.y = 0.03;
      grupo.traverse(objeto => { objeto.name = 'spell-ignore-raycast'; });
      grupo.visible = false;
      this.el.setObject3D('pedestal', grupo);

      this.varinha = document.createElement('a-entity');
      this.varinha.setAttribute('gltf-model', '#wand-model');
      this.el.appendChild(this.varinha);
      this.varinha.object3D.scale.setScalar(1.6);
      this.varinha.object3D.rotation.order = 'YXZ';
      this.varinha.object3D.visible = false;
    },

    remove() {
      this.entregar();
      this.grupo.traverse(objeto => {
        objeto.geometry?.dispose();
        objeto.material?.dispose();
      });
      this.el.removeObject3D('pedestal');
    },

    guardar() { this.definir(true); },
    entregar() { this.definir(false); },

    definir(guardada) {
      const cena = this.el.sceneEl;
      this.guardada = guardada;
      this.disponivel = false;
      this.grupo.visible = this.varinha.object3D.visible = guardada;
      const naMao = cena.querySelector('#wand');
      if (naMao) naMao.object3D.visible = !guardada;
      cena.components['tracado-varinha']?.definirSemVarinha(guardada);
    },

    tick(time) {
      if (!this.guardada) return;
      const t = time / 1000;
      const flutuante = this.varinha.object3D;
      flutuante.visible = true;
      flutuante.position.y = this.data.altura + Math.sin(t * 1.8) * 0.05;
      flutuante.rotation.set(0.6, t * 0.9, 0);
      const pulso = 0.5 + 0.5 * Math.sin(t * 3);
      // Antes da etapa da varinha, o brilho é contido; na etapa, o pedestal chama a atenção.
      const forca = this.disponivel ? 1 : 0.35;
      this.halo.material.opacity = forca * (0.14 + 0.2 * pulso);
      this.halo.scale.setScalar(0.9 + 0.2 * pulso);
      this.feixe.material.opacity = forca * 0.18;
      this.anel.material.opacity = forca * (0.3 + 0.4 * pulso);
      if (!this.disponivel) return;

      const camera = this.el.sceneEl.camera;
      if (!camera) return;
      this.cabeca.setFromMatrixPosition(camera.matrixWorld);
      this.el.object3D.getWorldPosition(this.base);
      if (Math.hypot(this.cabeca.x - this.base.x, this.cabeca.z - this.base.z) > this.data.raio) return;
      this.entregar();
      this.el.sceneEl.emit('varinha-coletada', {}, false);
    }
  });
})();
