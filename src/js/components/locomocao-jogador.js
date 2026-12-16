// Locomoção do #player-rig (RF-MVP-05): o analógico esquerdo anda na direção do olhar e o
// analógico direito gira em passos, qualquer que seja a mão da varinha; no computador, WASD.
// Conforto: velocidade de 1 m/s, rampas de aceleração e desaceleração e vinheta nas bordas
// da visão enquanto o jogador anda; o giro em passos evita a rotação contínua.
// Corrida (evento `corrida` de entrada-controles): 1,5 m/s enquanto ativa; o clique no analógico
// alterna e a corrida termina quando o jogador para. Aparato (evento `controle-dash`): cerca de
// 2 m em 0,15 s na direção pedida, no referencial do olhar, com recarga de 1 s, sem atravessar
// obstáculos nem limites e com a vinheta mais forte durante o deslocamento.
// Eventos emitidos na cena: `corrida-estado` {ativa}; `dash-inicio` {direcao, origem};
// `dash-fim` {distancia}; `dash-recusado` {motivo: 'recarga' | 'bloqueado' | 'em-curso' | 'travado'}.
// Travas (API `travar(motivo, {girar})` / `liberar(motivo)`, usada por trava-prova.js): enquanto houver
// alguma, o jogador não anda, não corre nem usa o Aparato; o giro em passos continua só se todas as
// travas o permitirem.
(() => {
  // Raios de bloqueio em XZ, em metros, medidos a partir do centro da cabeça.
  const OBSTACULOS = [
    {x: 0, z: -4, r: 0.65},     // boneco
    {x: -1.5, z: -4, r: 0.4},   // baliza esquerda
    {x: 1.5, z: -4, r: 0.4}     // baliza direita
  ];
  // Trechos caminháveis fora do pátio, em retângulos {minX, maxX, minZ, maxZ} no mundo, conforme a planta
  // da área da prova: o corredor da mini ponte atrás do jogador (lado +Z, pela passagem da mureta e sob o
  // arco do pórtico) e a área da prova de combos, no nível do pátio. Os valores já descontam a folga do
  // corpo. objeto-lancavel usa a mesma tabela, alargada, como piso dos objetos.
  const PISO_EXTRA = [
    {nome: 'ponte', minX: -0.75, maxX: 0.75, minZ: 6.2, maxZ: 10.7},
    {nome: 'area-prova', minX: -3, maxX: 3, minZ: 10.7, maxZ: 21.2}
  ];
  const TECLAS = {KeyW: [0, 1], KeyS: [0, -1], KeyA: [-1, 0], KeyD: [1, 0]};
  // Subpasso máximo do Aparato, em metros: bem abaixo do menor raio de bloqueio (0,4 m).
  const SUBPASSO_DASH = 0.05;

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
      velocidadeCorrida: {default: 1.5},  // m/s
      tempoParadaCorrida: {default: 0.3},  // s parado (analógico solto) que encerra a corrida
      distanciaDash: {default: 2.0},  // m
      duracaoDash: {default: 0.15},   // s
      recargaDash: {default: 1.0},    // s, contados do fim do dash
      opacidadeVinhetaDash: {default: 0.95},
      tempoAceleracao: {default: 0.25},  // s, do repouso à velocidade máxima e vice-versa
      vinheta: {default: true},
      vinhetaNoComputador: {default: false},  // no computador o enjoo não ocorre; só para ensaios
      opacidadeVinheta: {default: 0.85},
      tempoVinheta: {default: 0.2},      // s, constante de tempo do fade da vinheta
      passoGiro: {default: 30},     // graus
      zonaMorta: {default: 0.2},
      limiarGiro: {default: 0.7},
      rearmeGiro: {default: 0.3},
      minX: {default: -7.5}, maxX: {default: 7.5},
      minZ: {default: -11.1}, maxZ: {default: 6.2},
      pisoExtra: {default: true}    // ponte e área da prova além do pátio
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
      this.correndo = false;
      this.tempoParado = 0;
      this.dash = null;         // {dx, dz, restante, tempo, percorrido} durante o Aparato
      this.recarga = 0;         // s até o próximo Aparato
      this.direcaoDash = new THREE.Vector3();
      this.travas = new Map();  // motivo → {girar}
      this.criarVinheta();
      this.onCorrida = event => {
        const ativa = event.detail?.ativa;
        this.definirCorrida(typeof ativa === 'boolean' ? ativa : !this.correndo);
      };
      this.onDash = event => this.iniciarDash(event.detail ?? {});
      this.onKey = this.onKey.bind(this);
      this.limpar = () => {
        this.teclas.clear();
        this.parar();
        this.definirCorrida(false);
        this.encerrarDash();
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
      this.el.sceneEl.addEventListener('corrida', this.onCorrida);
      this.el.sceneEl.addEventListener('controle-dash', this.onDash);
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
      // Durante o Aparato, entra de uma vez, mais escura e com o centro livre menor.
      const emDash = Boolean(this.dash) && this.data.vinheta;
      const alvo = emDash ? 1 : this.data.vinheta ? Math.min(this.velocidadeReal, 1) : 0;
      const k = this.data.tempoVinheta > 0 ? 1 - Math.exp(-dt / this.data.tempoVinheta) : 1;
      if (emDash) this.intensidadeVinheta = 1;
      else this.intensidadeVinheta += (alvo - this.intensidadeVinheta) * k;
      if (this.intensidadeVinheta < 0.01 && alvo === 0) this.intensidadeVinheta = 0;
      const material = this.vinheta.material;
      material.uniforms.intensidade.value = this.intensidadeVinheta;
      material.uniforms.opacidadeMaxima.value = emDash ? this.data.opacidadeVinhetaDash : this.data.opacidadeVinheta;
      material.uniforms.raioInterno.value = emDash ? 0.09 : 0.15;
      material.uniforms.raioExterno.value = emDash ? 0.28 : 0.38;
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
      this.el.sceneEl.removeEventListener('corrida', this.onCorrida);
      this.el.sceneEl.removeEventListener('controle-dash', this.onDash);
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

    // Com o menu aberto ou um objeto levitado, o deslocamento fica bloqueado.
    // O traçado acompanha o rig e pode ocorrer andando.
    bloqueado() {
      const scene = this.el.sceneEl;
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
      if (this.recarga > 0) this.recarga = Math.max(0, this.recarga - dt);
      const pedindo = Math.hypot(eixoX, eixoZ) > 0;
      this.tempoParado = pedindo ? 0 : this.tempoParado + dt;
      if (this.correndo && this.tempoParado >= this.data.tempoParadaCorrida &&
          !this.el.sceneEl.components['entrada-controles']?.corridaTeclado) {
        this.definirCorrida(false);
      }
      if (this.bloqueado()) {
        this.parar();
        this.encerrarDash();
      } else if (this.travas.size) {
        this.parar();
        if (giro && [...this.travas.values()].every(t => t.girar)) this.girar(giro);
      } else if (this.dash) {
        // Durante o Aparato, o analógico não soma ao deslocamento; o giro também espera.
        this.avancarDash(dt);
      } else {
        if (giro) this.girar(giro);
        this.acelerar(eixoX, eixoZ, dt);
        if (this.atual.x || this.atual.z) this.andar(this.atual.x, this.atual.z, dt);
      }
      if (this.el.sceneEl.renderer.xr.isPresenting) this.conterCabeca();
      this.atualizarVinheta(dt);
    },

    velocidadeAtual() {
      return this.correndo ? this.data.velocidadeCorrida : this.data.velocidade;
    },

    travar(motivo, {girar = true} = {}) {
      this.travas.set(motivo, {girar});
      this.parar();
      this.definirCorrida(false);
      this.encerrarDash();
    },

    liberar(motivo) {
      this.travas.delete(motivo);
    },

    travado() {
      return this.travas.size > 0;
    },

    definirCorrida(ativa) {
      if (ativa && this.travas.size) return;
      if (ativa === this.correndo) return;
      this.correndo = ativa;
      this.tempoParado = 0;
      this.el.sceneEl.emit('corrida-estado', {ativa});
    },

    // `direcao` = {x, z} no referencial do olhar (x > 0 direita, z > 0 frente).
    iniciarDash({direcao, origem} = {}) {
      const cena = this.el.sceneEl;
      if (this.travas.size) {
        cena.emit('dash-recusado', {motivo: 'travado'});
        return false;
      }
      if (this.dash) {
        cena.emit('dash-recusado', {motivo: 'em-curso'});
        return false;
      }
      if (this.recarga > 0) {
        cena.emit('dash-recusado', {motivo: 'recarga', restante: this.recarga});
        return false;
      }
      if (this.bloqueado()) {
        cena.emit('dash-recusado', {motivo: 'bloqueado'});
        return false;
      }
      let x = Number(direcao?.x) || 0;
      let z = Number(direcao?.z) || 0;
      if (!Math.hypot(x, z)) z = -1;
      this.head.object3D.getWorldDirection(this.frente);
      this.frente.set(-this.frente.x, 0, -this.frente.z);
      if (this.frente.lengthSq() < 1e-6) this.frente.set(0, 0, -1);
      this.frente.normalize();
      this.lado.set(-this.frente.z, 0, this.frente.x);
      this.direcaoDash.set(0, 0, 0).addScaledVector(this.frente, z).addScaledVector(this.lado, x).normalize();
      this.dash = {restante: this.data.distanciaDash, percorrido: 0, tempo: 0};
      this.parar();
      cena.emit('dash-inicio', {
        direcao: {x: this.direcaoDash.x, z: this.direcaoDash.z}, origem: origem ?? null
      });
      return true;
    },

    avancarDash(dt) {
      const d = this.data;
      const velocidade = d.duracaoDash > 0 ? d.distanciaDash / d.duracaoDash : Infinity;
      const passo = Math.min(this.dash.restante, velocidade * dt);
      // Num quadro longo, o passo chega a 1,3 m: o trajeto é varrido em subpassos menores que
      // o raio do menor obstáculo, para não saltar por cima de uma baliza.
      const subpassos = Math.max(1, Math.ceil(passo / SUBPASSO_DASH));
      const sub = passo / subpassos;
      const cabeca = this.posicaoCabeca(this.cabeca);
      let x = cabeca.x;
      let z = cabeca.z;
      let barrado = false;
      for (let i = 0; i < subpassos; i++) {
        const [nx, nz] = this.resolver(x + this.direcaoDash.x * sub, z + this.direcaoDash.z * sub);
        const andou = Math.hypot(nx - x, nz - z);
        x = nx;
        z = nz;
        this.dash.percorrido += andou;
        this.dash.restante -= sub;
        // Contra uma parede, um limite ou um obstáculo (menos de 30% do subpasso), o Aparato para ali.
        if (andou < sub * 0.3) {
          barrado = true;
          break;
        }
      }
      this.el.object3D.position.x += x - cabeca.x;
      this.el.object3D.position.z += z - cabeca.z;
      this.dash.tempo += dt;
      if (this.dash.restante <= 1e-6 || barrado || this.dash.tempo > d.duracaoDash * 3) this.encerrarDash();
    },

    encerrarDash() {
      if (!this.dash) return;
      const distancia = this.dash.percorrido;
      this.dash = null;
      this.recarga = this.data.recargaDash;
      this.el.sceneEl.emit('dash-fim', {distancia});
    },

    posicaoCabeca(alvo) {
      const scene = this.el.sceneEl;
      const xr = scene.renderer?.xr;
      const space = xr?.isPresenting && xr.getReferenceSpace();
      let pose = null;
      if (space && scene.frame?.getViewerPose) {
        try { pose = scene.frame.getViewerPose(space); } catch (erro) { /* fora do quadro XR */ }
      }
      if (pose) {
        const {x, y, z} = pose.transform.position;
        this.el.object3D.updateWorldMatrix(true, false);
        return alvo.set(x, y, z).applyMatrix4(this.el.object3D.matrixWorld);
      }
      this.head.object3D.updateWorldMatrix(true, false);
      return this.head.object3D.getWorldPosition(alvo);
    },

    // Impede que o deslocamento físico (roomscale) leve a cabeça para dentro de paredes ou obstáculos,
    // empurrando o rig de volta pelos mesmos limites da locomoção.
    conterCabeca() {
      const cabeca = this.posicaoCabeca(this.cabeca);
      const [nx, nz] = this.resolver(cabeca.x, cabeca.z);
      const dx = nx - cabeca.x;
      const dz = nz - cabeca.z;
      if (Math.hypot(dx, dz) > 1e-5) {
        this.el.object3D.position.x += dx;
        this.el.object3D.position.z += dz;
        this.el.object3D.updateWorldMatrix(true, false);
      }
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
      const velocidade = this.velocidadeAtual();
      const passo = velocidade * dt;
      const cabeca = this.posicaoCabeca(this.cabeca);
      const x = cabeca.x + (this.frente.x * eixoZ + this.lado.x * eixoX) * passo;
      const z = cabeca.z + (this.frente.z * eixoZ + this.lado.z * eixoX) * passo;
      const [nx, nz] = this.resolver(x, z);
      const dx = nx - cabeca.x;
      const dz = nz - cabeca.z;
      this.el.object3D.position.x += dx;
      this.el.object3D.position.z += dz;
      if (velocidade > 0) this.velocidadeReal = Math.hypot(dx, dz) / dt / velocidade;
    },

    // Retângulos onde o jogador pode estar: o pátio (minX…maxZ) e, se ativo, a ponte e a área da prova.
    // Os trechos se tocam (pátio e ponte em z = 4,7; ponte e área em z = 9,2), sem vão entre eles.
    regioes() {
      const d = this.data;
      const lista = [{minX: d.minX, maxX: d.maxX, minZ: d.minZ, maxZ: d.maxZ}];
      // Com o portão da passagem fechado, só o pátio é caminhável (andando ou no Aparato).
      const portao = this.el.sceneEl.querySelector('[portao-prova]')?.components['portao-prova'];
      if (!d.pisoExtra || portao?.fechado) return lista;
      for (const r of PISO_EXTRA) lista.push({minX: r.minX, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ});
      return lista;
    },

    // Mantém o ponto se ele estiver em algum retângulo; senão, leva ao ponto mais próximo entre eles.
    prenderAoPiso(x, z) {
      let melhor = null;
      let melhorD = Infinity;
      for (const r of this.regioes()) {
        const cx = THREE.MathUtils.clamp(x, r.minX, r.maxX);
        const cz = THREE.MathUtils.clamp(z, r.minZ, r.maxZ);
        const dist = (cx - x) ** 2 + (cz - z) ** 2;
        if (dist === 0) return [x, z];
        if (dist < melhorD) { melhorD = dist; melhor = [cx, cz]; }
      }
      return melhor;
    },

    // Espantalhos (`.boneco-alvo`): bloqueiam no posto, como o boneco de treino; puxados pelo Accio até
    // o jogador, não o empurram.
    espantalhos() {
      return Array.from(this.el.sceneEl.querySelectorAll('.boneco-alvo'), el => {
        const p = el.components?.['alvo-boneco']?.basePos || el.object3D.position;
        return {x: p.x, z: p.z, r: 0.65};
      });
    },

    // Poste e tabela da cesta (`#cesta-basquete`): bloqueiam a passagem andando e no roomscale.
    cestas() {
      const lista = [];
      for (const el of this.el.sceneEl.querySelectorAll('#cesta-basquete')) {
        if (el.object3D?.visible === false) continue;
        el.object3D.getWorldPosition(this.antes);
        lista.push({x: this.antes.x, z: this.antes.z, r: 0.55});
      }
      return lista;
    },

    // Empurra o ponto para fora dos círculos e o prende aos limites; o resultado desliza nas bordas.
    resolver(x, z) {
      const d = this.data;
      const obstaculos = OBSTACULOS.concat(this.espantalhos(), this.cestas(), this.objetosLancaveis()
        .filter(objeto => objeto.estado === 'livre' && objeto.raio > 0)
        .map(objeto => {
          objeto.el.object3D.getWorldPosition(this.antes);
          return {x: this.antes.x, z: this.antes.z, r: objeto.raio};
        }));
      for (let i = 0; i < 2; i++) {
        [x, z] = this.prenderAoPiso(x, z);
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
  AFRAME.components['locomocao-jogador'].pisoExtra = PISO_EXTRA;
})();
