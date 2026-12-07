// Locomoção do #player-rig (RF-MVP-05): o analógico esquerdo anda na direção do olhar e o
// analógico direito gira em passos, qualquer que seja a mão da varinha; no computador, WASD.
// Conforto: velocidade de 1 m/s, rampas de aceleração e desaceleração e vinheta nas bordas
// da visão enquanto o jogador anda; o giro em passos evita a rotação contínua.
(() => {
  // Raios de bloqueio em XZ, em metros, medidos a partir do centro da cabeça.
  const OBSTACULOS = [
    {x: 0, z: -4, r: 0.65},     // boneco
    {x: -1.5, z: -4, r: 0.4},   // baliza esquerda
    {x: 1.5, z: -4, r: 0.4}     // baliza direita
  ];
  const TECLAS = {KeyW: [0, 1], KeyS: [0, -1], KeyA: [-1, 0], KeyD: [1, 0]};

  // Vinheta: plano preso à câmera, com o centro livre e as bordas escurecidas. As distâncias
  // radiais estão em metros sobre o plano, a DISTANCIA_VINHETA do olho (0,15 m ≈ 27°; 0,38 m ≈ 52°).
  const DISTANCIA_VINHETA = 0.3;
  const VERTEX_VINHETA = `
    varying vec2 vPos;
    void main() {
      vPos = position.xy;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`;
  const FRAGMENT_VINHETA = `
    uniform float intensidade;
    uniform float raioInterno;
    uniform float raioExterno;
    uniform float opacidadeMaxima;
    varying vec2 vPos;
    void main() {
      float borda = smoothstep(raioInterno, raioExterno, length(vPos));
      gl_FragColor = vec4(0.0, 0.0, 0.0, borda * opacidadeMaxima * intensidade);
    }`;

  AFRAME.registerComponent('locomocao-jogador', {
    schema: {
      velocidade: {default: 1.0},   // m/s
      tempoAceleracao: {default: 0.25},  // s, do repouso à velocidade máxima e vice-versa
      vinheta: {default: true},
      vinhetaNoComputador: {default: false},  // no computador o enjoo não ocorre; só para ensaios
      opacidadeVinheta: {default: 0.85},
      tempoVinheta: {default: 0.2},      // s, constante de tempo do fade da vinheta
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
      // Velocidade atual em fração da máxima, nos eixos do olhar (lado, frente).
      this.atual = {x: 0, z: 0};
      // Fração da velocidade máxima efetivamente percorrida no último quadro (após colisões).
      this.velocidadeReal = 0;
      this.criarVinheta();
      this.onKey = this.onKey.bind(this);
      this.limpar = () => {
        this.teclas.clear();
        this.parar();
      };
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

    remove() {
      if (!this.vinheta) return;
      this.vinheta.parent?.remove(this.vinheta);
      this.vinheta.geometry.dispose();
      this.vinheta.material.dispose();
    },

    criarVinheta() {
      const material = new THREE.ShaderMaterial({
        uniforms: {
          intensidade: {value: 0},
          raioInterno: {value: 0.15},
          raioExterno: {value: 0.38},
          opacidadeMaxima: {value: this.data.opacidadeVinheta}
        },
        vertexShader: VERTEX_VINHETA,
        fragmentShader: FRAGMENT_VINHETA,
        transparent: true,
        depthTest: false,
        depthWrite: false
      });
      // 2 m a 0,3 m do olho cobrem cerca de 73° para cada lado, além do campo de visão do Quest.
      this.vinheta = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
      this.vinheta.position.set(0, 0, -DISTANCIA_VINHETA);
      this.vinheta.renderOrder = 10000;
      this.vinheta.frustumCulled = false;
      this.vinheta.visible = false;
      this.head.object3D.add(this.vinheta);
      this.intensidadeVinheta = 0;
    },

    parar() {
      this.atual.x = 0;
      this.atual.z = 0;
    },

    // Aproxima a velocidade atual do alvo com passo máximo dt / tempoAceleracao (rampa linear).
    acelerar(alvoX, alvoZ, dt) {
      const norma = Math.hypot(alvoX, alvoZ);
      if (norma > 1) {
        alvoX /= norma;
        alvoZ /= norma;
      }
      const dx = alvoX - this.atual.x;
      const dz = alvoZ - this.atual.z;
      const distancia = Math.hypot(dx, dz);
      const passo = this.data.tempoAceleracao > 0 ? dt / this.data.tempoAceleracao : Infinity;
      if (distancia <= passo) {
        this.atual.x = alvoX;
        this.atual.z = alvoZ;
      } else {
        this.atual.x += dx / distancia * passo;
        this.atual.z += dz / distancia * passo;
      }
    },

    atualizarVinheta(dt) {
      if (!this.vinheta) return;
      // Segue o deslocamento medido do rig: encostado num obstáculo ou limite, a vinheta some.
      const alvo = this.data.vinheta ? Math.min(this.velocidadeReal, 1) : 0;
      const k = this.data.tempoVinheta > 0 ? 1 - Math.exp(-dt / this.data.tempoVinheta) : 1;
      this.intensidadeVinheta += (alvo - this.intensidadeVinheta) * k;
      if (this.intensidadeVinheta < 0.01 && alvo === 0) this.intensidadeVinheta = 0;
      const material = this.vinheta.material;
      material.uniforms.intensidade.value = this.intensidadeVinheta;
      material.uniforms.opacidadeMaxima.value = this.data.opacidadeVinheta;
      const emVR = this.el.sceneEl.renderer.xr.isPresenting;
      this.vinheta.visible = this.intensidadeVinheta > 0 && (emVR || this.data.vinhetaNoComputador);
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
      // O traço e a levitação exigem o rig parado: a parada aqui é imediata.
      this.velocidadeReal = 0;
      if (this.bloqueado()) {
        this.parar();
      } else {
        if (giro) this.girar(giro);
        this.acelerar(eixoX, eixoZ, dt);
        if (this.atual.x || this.atual.z) this.andar(this.atual.x, this.atual.z, dt);
      }
      this.atualizarVinheta(dt);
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
      const dx = nx - cabeca.x;
      const dz = nz - cabeca.z;
      this.el.object3D.position.x += dx;
      this.el.object3D.position.z += dz;
      if (this.data.velocidade > 0) this.velocidadeReal = Math.hypot(dx, dz) / dt / this.data.velocidade;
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
