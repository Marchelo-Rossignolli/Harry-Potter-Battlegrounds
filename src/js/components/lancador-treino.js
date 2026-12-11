/* global AFRAME, THREE */
/**
 * Componente A-Frame: lancador-treino
 *
 * Atacante de treino do Protego: o espantalho inimigo (`modelo`, de frente para o +Z local) lança projéteis pela ponta da varinha contra o jogador enquanto ele está dentro da
 * estação marcada no piso. Antes de cada disparo, por `aviso` segundos, uma esfera de energia cresce
 * na ponta da varinha e o espantalho brilha, o que permite ensaiar o bloqueio perfeito. Atingido pelo
 * Estupefaça (`atordoado`), fica cinza, curvado e imóvel, com o braço caído, e não dispara até o fim
 * do atordoamento.
 *
 * Os materiais do modelo são clonados, pois o mesmo GLB é usado em outros pontos da cena. O modelo
 * só é pedido depois que a cena carrega: uma falha dele não bloqueia a entrada em VR, a esfera de
 * energia permanece visível e o treino continua funcionando.
 *
 * Os projéteis são criados por `escudo-protego.lancar()`, o mesmo caminho que o inimigo usará.
 *
 * Eventos no próprio elemento: `atordoado-fim`.
 */
(() => {
  const COR_ATIVO = new THREE.Color('#7a4dff');
  const COR_AVISO = new THREE.Color('#d9c2ff');
  const COR_ATORDOADO = new THREE.Color('#6d6d74');
  const COR_BRILHO = new THREE.Color('#4a20b0');   // emissão somada ao espantalho no aviso
  const NOME_PONTA = 'ponta-varinha-inimigo';
  const NOME_BRACO = 'braco-varinha';
  const PONTA_PADRAO = [-0.44, 1.175, 0.47];   // ponta da varinha no GLB, usada sem o modelo
  const INCLINACAO_ATORDOADO = 0.16;   // rad, corpo curvado para a frente
  const QUEDA_BRACO = 0.8;             // rad, braço da varinha caído

  AFRAME.registerComponent('lancador-treino', {
    schema: {
      estacao: {type: 'vec3', default: {x: 4, y: 0, z: 0.5}},  // centro da estação, no mundo
      modelo: {type: 'string', default: ''},                   // GLB do espantalho (seletor ou URL)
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

      // Esfera de energia: nasce na ponta da varinha e indica a carga do disparo.
      this.energia = new THREE.Mesh(
        new THREE.SphereGeometry(0.13, 16, 12),
        new THREE.MeshBasicMaterial({color: COR_ATIVO.clone(), fog: false})
      );
      // Fora da mira dos feitiços, assim como o halo.
      this.energia.name = 'spell-ignore-raycast';
      this.halo = new THREE.Mesh(
        new THREE.SphereGeometry(0.28, 16, 12),
        new THREE.MeshBasicMaterial({color: COR_ATIVO.clone(), transparent: true, opacity: 0.4,
          depthWrite: false, fog: false})
      );
      this.halo.name = 'spell-ignore-raycast';
      this.energia.add(this.halo);
      this.energia.position.fromArray(PONTA_PADRAO);
      this.el.object3D.add(this.energia);

      this.modelo = null;
      this.braco = null;
      this.materiais = [];   // {material, cor, emissao}: clones e as cores originais
      this.onModelo = e => {
        if (e.target === this.el) this.prepararModelo();
      };
      this.el.addEventListener('model-loaded', this.onModelo);
      // `carregamento-cenario` trata model-error como falha do cenário inteiro; aqui ela é tolerada.
      this.onErroModelo = e => {
        if (e.target === this.el) e.stopPropagation();
      };
      this.el.addEventListener('model-error', this.onErroModelo);
      this.carregarModelo = () => {
        if (this.data.modelo) this.el.setAttribute('gltf-model', this.data.modelo);
      };
      if (this.el.sceneEl.hasLoaded) this.carregarModelo();
      else this.el.sceneEl.addEventListener('loaded', this.carregarModelo, {once: true});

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
      this.el.removeEventListener('model-loaded', this.onModelo);
      this.el.removeEventListener('model-error', this.onErroModelo);
      this.el.sceneEl.removeEventListener('loaded', this.carregarModelo);
      for (const {material} of this.materiais) material.dispose();
      for (const obj of [this.halo, this.energia, this.marca]) {
        obj.parent?.remove(obj);
        obj.geometry.dispose();
        obj.material.dispose();
      }
    },

    // Clona os materiais do espantalho e prende a esfera de energia à ponta da varinha.
    prepararModelo() {
      const modelo = this.el.getObject3D('mesh');
      if (!modelo || modelo === this.modelo) return;
      this.modelo = modelo;
      for (const {material} of this.materiais) material.dispose();
      this.materiais = [];
      const clones = new Map();
      const clonar = original => {
        if (!clones.has(original)) {
          const material = original.clone();
          clones.set(original, material);
          this.materiais.push({material, cor: material.color?.clone(), emissao: material.emissive?.clone()});
        }
        return clones.get(original);
      };
      modelo.traverse(no => {
        if (!no.isMesh) return;
        no.material = Array.isArray(no.material) ? no.material.map(clonar) : clonar(no.material);
      });
      this.braco = modelo.getObjectByName(NOME_BRACO) || null;
      const ponta = modelo.getObjectByName(NOME_PONTA);
      if (ponta) {
        this.energia.position.set(0, 0, 0);
        ponta.add(this.energia);
      }
    },

    // Aparência do espantalho: `carga` de 0 a 1 antes do disparo; `atordoado` o deixa cinza e caído.
    atualizarVisual(carga, atordoado) {
      for (const {material, cor, emissao} of this.materiais) {
        if (cor) {
          material.color.copy(cor);
          if (atordoado) material.color.lerp(COR_ATORDOADO, 0.8);
        }
        if (emissao) {
          if (atordoado) material.emissive.setScalar(0);
          else {
            material.emissive.copy(emissao);
            material.emissive.r += COR_BRILHO.r * carga;
            material.emissive.g += COR_BRILHO.g * carga;
            material.emissive.b += COR_BRILHO.b * carga;
          }
        }
      }
      if (this.modelo) this.modelo.rotation.x = atordoado ? INCLINACAO_ATORDOADO : 0;
      if (this.braco) this.braco.rotation.x = atordoado ? QUEDA_BRACO : 0;

      this.energia.visible = !atordoado && (carga > 0 || !this.modelo);
      this.energia.scale.setScalar(0.25 + 0.75 * carga);
      this.energia.material.color.copy(COR_ATIVO).lerp(COR_AVISO, carga);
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

      if (this.atordoado()) {
        this.atualizarVisual(0, true);
        return;
      }
      if (!dentro) {
        this.atualizarVisual(0, false);
        return;
      }
      this.relogio += dt;
      const faltam = d.intervalo - this.relogio;
      const carga = faltam <= d.aviso ? 1 - Math.max(0, faltam) / d.aviso : 0;
      this.atualizarVisual(carga, false);
      if (this.relogio < d.intervalo) return;
      this.relogio = 0;
      this.disparar();
    },

    disparar() {
      const escudo = this.el.sceneEl.components['escudo-protego'];
      if (!escudo) return null;
      this.energia.getWorldPosition(this.origem);
      return escudo.lancar({
        origem: this.origem,
        velocidade: this.data.velocidade,
        dano: this.data.dano,
        atacante: this.el
      });
    }
  });
})();
