// Locomoção do #player-rig (RF-MVP-05): o analógico esquerdo anda na direção do olhar e o
// analógico direito gira em passos, qualquer que seja a mão da varinha; no computador, WASD.
(() => {
  // Raios de bloqueio em XZ, em metros, medidos a partir do centro da cabeça.
  const OBSTACULOS = [
    {x: 0, z: -4, r: 0.65},     // boneco
    {x: -1.5, z: -4, r: 0.4},   // baliza esquerda
    {x: 1.5, z: -4, r: 0.4}     // baliza direita
  ];
  const TECLAS = {KeyW: [0, 1], KeyS: [0, -1], KeyA: [-1, 0], KeyD: [1, 0]};

  AFRAME.registerComponent('locomocao-jogador', {
    schema: {
      velocidade: {default: 1.6},   // m/s
      passoGiro: {default: 30},     // graus
      zonaMorta: {default: 0.2},
      limiarGiro: {default: 0.7},
      rearmeGiro: {default: 0.3},
      minX: {default: -6}, maxX: {default: 6},
      minZ: {default: -9.6}, maxZ: {default: 4.7}
    },

    init() {
      this.head = this.el.querySelector('#head');
      this.teclas = new Set();
      this.giroArmado = true;
      this.frente = new THREE.Vector3();
      this.lado = new THREE.Vector3();
      this.cabeca = new THREE.Vector3();
      this.antes = new THREE.Vector3();
      this.onKey = this.onKey.bind(this);
      this.limpar = () => this.teclas.clear();
      this.resetButton = document.getElementById('reset-wand');
      // "Mirar no boneco" e a saída do VR devolvem o jogador à origem dos ensaios.
      this.voltarOrigem = () => {
        this.limpar();
        this.el.object3D.position.set(0, 0, 0);
        this.el.object3D.rotation.set(0, 0, 0);
      };
    },

    play() {
      window.addEventListener('keydown', this.onKey);
      window.addEventListener('keyup', this.onKey);
      window.addEventListener('blur', this.limpar);
      this.el.sceneEl.addEventListener('enter-vr', this.limpar);
      this.el.sceneEl.addEventListener('exit-vr', this.voltarOrigem);
      this.resetButton?.addEventListener('click', this.voltarOrigem);
    },

    pause() {
      this.limpar();
      window.removeEventListener('keydown', this.onKey);
      window.removeEventListener('keyup', this.onKey);
      window.removeEventListener('blur', this.limpar);
      this.el.sceneEl.removeEventListener('enter-vr', this.limpar);
      this.el.sceneEl.removeEventListener('exit-vr', this.voltarOrigem);
      this.resetButton?.removeEventListener('click', this.voltarOrigem);
    },

    onKey(event) {
      if (!TECLAS[event.code]) return;
      if (event.type === 'keyup') {
        this.teclas.delete(event.code);
        return;
      }
      const alvo = event.target;
      if (alvo instanceof HTMLInputElement || alvo instanceof HTMLSelectElement) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (this.el.sceneEl.renderer.xr.isPresenting) return;
      this.teclas.add(event.code);
    },

    // Ponto de extensão para o objeto-lancavel: cada objeto expõe `raio` e `estado`
    // ('livre', 'levitando' ou 'puxando'). Só os livres bloqueiam a passagem.
    objetosLancaveis() {
      return Array.from(this.el.sceneEl.querySelectorAll('.objeto-lancavel'),
        el => el.components['objeto-lancavel']).filter(Boolean);
    },

    // O traço é amostrado em coordenadas de mundo: mover o rig durante o desenho o deformaria.
    // Com um objeto levitado, andar faria a mira escorregar.
    bloqueado() {
      const scene = this.el.sceneEl;
      if (scene.components['tracado-varinha']?.drawing) return true;
      if (scene.querySelector('#vr-menu')?.object3D.visible) return true;
      return this.objetosLancaveis().some(objeto => objeto.estado === 'levitando');
    },

    lerControles() {
      const session = this.el.sceneEl.renderer.xr.getSession();
      let andar = null;
      let girar = null;
      // Analógico esquerdo anda e direito gira, qualquer que seja a mão da varinha.
      for (const input of session?.inputSources ?? []) {
        const axes = input.gamepad?.axes;
        if (!axes || axes.length < 4 || input.hand) continue;
        if (input.handedness === 'left') andar = [axes[2], -axes[3]];
        else if (input.handedness === 'right') girar = axes[2];
      }
      return {andar, girar};
    },

    tick(time, delta) {
      const dt = Math.min(delta || 0, 100) / 1000;
      if (!dt) return;
      let eixoX = 0;
      let eixoZ = 0;
      let giro = 0;
      if (this.el.sceneEl.renderer.xr.isPresenting) {
        const {andar, girar} = this.lerControles();
        if (andar && Math.hypot(andar[0], andar[1]) > this.data.zonaMorta) [eixoX, eixoZ] = andar;
        if (girar !== null) {
          const intensidade = Math.abs(girar);
          if (this.giroArmado && intensidade > this.data.limiarGiro) {
            giro = -Math.sign(girar);
            this.giroArmado = false;
          } else if (intensidade < this.data.rearmeGiro) {
            this.giroArmado = true;
          }
        }
      } else {
        for (const code of this.teclas) {
          eixoX += TECLAS[code][0];
          eixoZ += TECLAS[code][1];
        }
      }
      if (this.bloqueado()) return;
      if (giro) this.girar(giro);
      if (eixoX || eixoZ) this.andar(eixoX, eixoZ, dt);
    },

    posicaoCabeca(alvo) {
      this.head.object3D.updateWorldMatrix(true, false);
      return this.head.object3D.getWorldPosition(alvo);
    },

    // Gira o rig em torno da cabeça, para que o jogador não seja arrastado de lado.
    girar(sentido) {
      const rig = this.el.object3D;
      this.posicaoCabeca(this.antes);
      rig.rotation.y += THREE.MathUtils.degToRad(this.data.passoGiro) * sentido;
      this.posicaoCabeca(this.cabeca);
      rig.position.x += this.antes.x - this.cabeca.x;
      rig.position.z += this.antes.z - this.cabeca.z;
    },

    andar(eixoX, eixoZ, dt) {
      const norma = Math.hypot(eixoX, eixoZ);
      if (norma > 1) {
        eixoX /= norma;
        eixoZ /= norma;
      }
      this.head.object3D.getWorldDirection(this.frente);
      // getWorldDirection da câmera aponta para +Z local; a frente do olhar é o oposto.
      this.frente.set(-this.frente.x, 0, -this.frente.z);
      if (this.frente.lengthSq() < 1e-6) return;
      this.frente.normalize();
      this.lado.set(-this.frente.z, 0, this.frente.x);
      const passo = this.data.velocidade * dt;
      const cabeca = this.posicaoCabeca(this.cabeca);
      const x = cabeca.x + (this.frente.x * eixoZ + this.lado.x * eixoX) * passo;
      const z = cabeca.z + (this.frente.z * eixoZ + this.lado.z * eixoX) * passo;
      const [nx, nz] = this.resolver(x, z);
      this.el.object3D.position.x += nx - cabeca.x;
      this.el.object3D.position.z += nz - cabeca.z;
    },

    // Empurra o ponto para fora dos círculos e o prende aos limites; o resultado desliza nas bordas.
    resolver(x, z) {
      const d = this.data;
      const obstaculos = OBSTACULOS.concat(this.objetosLancaveis()
        .filter(objeto => objeto.estado === 'livre' && objeto.raio > 0)
        .map(objeto => {
          objeto.el.object3D.getWorldPosition(this.antes);
          return {x: this.antes.x, z: this.antes.z, r: objeto.raio};
        }));
      for (let i = 0; i < 2; i++) {
        x = THREE.MathUtils.clamp(x, d.minX, d.maxX);
        z = THREE.MathUtils.clamp(z, d.minZ, d.maxZ);
        for (const o of obstaculos) {
          const dx = x - o.x;
          const dz = z - o.z;
          const dist = Math.hypot(dx, dz);
          if (dist >= o.r) continue;
          const ux = dist > 1e-6 ? dx / dist : 0;
          const uz = dist > 1e-6 ? dz / dist : 1;
          x = o.x + ux * o.r;
          z = o.z + uz * o.r;
        }
      }
      return [x, z];
    }
  });
})();
