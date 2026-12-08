/* global AFRAME, THREE */
/**
 * Componente A-Frame: escudo-protego (na a-scene)
 *
 * Protego por botão, fora do traçado e da voz. Enquanto o botão é mantido, uma barreira envolve o
 * jogador e detém os projéteis inimigos. Um bloqueio iniciado pouco antes do impacto (janela
 * perfeita) dispara Estupefaça contra o atacante, que recebe `atordoado` e fica parado por alguns
 * segundos.
 *
 * Entrada:
 * - `protego-inicio` e `protego-fim` na cena (emitidos pela entrada de controles: X no controle
 *   esquerdo). Início repetido e fim sem início são ignorados.
 * - Tecla F mantida, no computador.
 * - Enquanto o componente `entrada-controles` não estiver registrado, o X do controle esquerdo
 *   (buttons[4] do xr-standard) é lido aqui mesmo, para o Protego funcionar no visor de qualquer modo.
 *
 * Projéteis: `escudo.lancar({origem, alvo | direcao, velocidade, dano, atacante, cor})` cria um
 * projétil que segue em linha reta. Ao alcançar a barreira (Protego ativo) ou o corpo do jogador
 * (Protego inativo), ele é resolvido em `impacto()`.
 *
 * Eventos emitidos na cena (ganchos de som e de pontuação; nenhum som é tocado aqui):
 * - `protego-ativado` {origem} e `protego-desativado` {duracao}
 * - `projetil-lancado` {atacante}
 * - `protego-bloqueio` {perfeito, atacante, dano}
 * - `jogador-atingido` {dano, atacante}
 * - `estupefaca-disparado` {alvo} e `estupefaca-acerto` {alvo, duracao}
 * No atacante: `atordoado` {duracao, origem: 'estupefaca'}.
 */
(() => {
  const COR_ESCUDO = new THREE.Color('#9fd8ff');
  const COR_PERFEITO = new THREE.Color('#ffe28a');
  const COR_ESTUPEFACA = '#ff3b3b';

  const vertexEscudo = `
    varying vec3 vNormal;
    varying vec3 vVista;
    void main() {
      vec4 mundo = modelMatrix * vec4(position, 1.0);
      vNormal = normalize(mat3(modelMatrix) * normal);
      vVista = normalize(cameraPosition - mundo.xyz);
      gl_Position = projectionMatrix * viewMatrix * mundo;
    }`;
  const fragmentEscudo = `
    uniform vec3 cor;
    uniform float opacidade;
    uniform float brilho;
    varying vec3 vNormal;
    varying vec3 vVista;
    void main() {
      float borda = pow(1.0 - abs(dot(normalize(vNormal), normalize(vVista))), 2.2);
      float alfa = opacidade * (0.18 + 0.82 * borda) + brilho * 0.35;
      gl_FragColor = vec4(cor + brilho * 0.6, clamp(alfa, 0.0, 0.85));
    }`;

  // Ponto mais próximo de `p` no segmento a-b (evita que um quadro longo atravesse a barreira).
  const _ab = new THREE.Vector3();
  const _ap = new THREE.Vector3();
  function distanciaAoSegmento(p, a, b, destino) {
    _ab.subVectors(b, a);
    const comprimento = _ab.lengthSq();
    const t = comprimento ? THREE.MathUtils.clamp(_ap.subVectors(p, a).dot(_ab) / comprimento, 0, 1) : 0;
    destino.copy(a).addScaledVector(_ab, t);
    return destino.distanceTo(p);
  }

  AFRAME.registerComponent('escudo-protego', {
    schema: {
      raio: {default: 0.9},              // m, raio da barreira em volta do jogador
      raioCorpo: {default: 0.32},        // m, alcance do impacto sem Protego (em torno do peito)
      alturaCentro: {default: 0.45},     // m abaixo dos olhos, centro do corpo e da barreira
      janelaPerfeita: {default: 0.25},   // s entre o início do Protego e o impacto
      intervaloPerfeito: {default: 0.6}, // s sem Protego antes do início, para não premiar repetição
      atordoamento: {default: 3},        // s de Estupefaça no atacante
      velocidadeEstupefaca: {default: 14},
      tecla: {default: 'KeyF'},
      alcanceMaximo: {default: 20}       // m percorridos por um projétil antes de sumir
    },

    init() {
      this.ativo = false;
      this.tInicio = -Infinity;
      this.tFim = -Infinity;
      this.origemAtual = null;
      this.botaoX = false;
      this.agora = 0;
      this.brilho = 0;
      this.flashDano = 0;
      this.projeteis = [];
      this.raios = [];
      this.centro = new THREE.Vector3();
      this.tmp = new THREE.Vector3();
      this.tmp2 = new THREE.Vector3();
      this.head = document.getElementById('head');

      this.criarVisual();

      this.onInicio = e => this.iniciar(e.detail?.origem || 'evento');
      this.onFim = () => this.terminar();
      this.onKey = e => {
        if (e.code !== this.data.tecla || e.repeat) return;
        if (e.target?.closest?.('input, select, textarea')) return;
        if (e.type === 'keydown') this.iniciar('teclado');
        else this.terminar();
      };
      this.onSair = () => { this.botaoX = false; this.terminar(); };
      const cena = this.el;
      cena.addEventListener('protego-inicio', this.onInicio);
      cena.addEventListener('protego-fim', this.onFim);
      cena.addEventListener('exit-vr', this.onSair);
      window.addEventListener('keydown', this.onKey);
      window.addEventListener('keyup', this.onKey);
      window.addEventListener('blur', this.onSair);
    },

    remove() {
      const cena = this.el;
      cena.removeEventListener('protego-inicio', this.onInicio);
      cena.removeEventListener('protego-fim', this.onFim);
      cena.removeEventListener('exit-vr', this.onSair);
      window.removeEventListener('keydown', this.onKey);
      window.removeEventListener('keyup', this.onKey);
      window.removeEventListener('blur', this.onSair);
      for (const p of this.projeteis) this.descartar(p.malha);
      for (const r of this.raios) this.descartar(r.malha);
      this.projeteis = [];
      this.raios = [];
      this.descartar(this.barreira);
      this.descartar(this.vermelho);
    },

    criarVisual() {
      const material = new THREE.ShaderMaterial({
        uniforms: {
          cor: {value: COR_ESCUDO.clone()},
          opacidade: {value: 0.55},
          brilho: {value: 0}
        },
        vertexShader: vertexEscudo,
        fragmentShader: fragmentEscudo,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      this.barreira = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), material);
      this.barreira.name = 'protego-barreira';
      this.barreira.visible = false;
      this.barreira.renderOrder = 10;
      this.barreira.frustumCulled = false;
      this.el.object3D.add(this.barreira);

      // Aviso de dano: uma esfera vermelha justa à cabeça, vista por dentro, que some em 0,4 s.
      this.vermelho = new THREE.Mesh(
        new THREE.SphereGeometry(0.25, 16, 10),
        new THREE.MeshBasicMaterial({color: '#c0101a', transparent: true, opacity: 0, side: THREE.BackSide,
          depthTest: false, depthWrite: false, fog: false})
      );
      this.vermelho.name = 'protego-dano';
      this.vermelho.visible = false;
      this.vermelho.renderOrder = 20;
      this.vermelho.frustumCulled = false;
      this.el.object3D.add(this.vermelho);
    },

    descartar(obj) {
      if (!obj) return;
      obj.parent?.remove(obj);
      obj.traverse?.(o => {
        if (o.geometry && !o.geometry.userData?.shared) o.geometry.dispose();
        if (o.material && !o.material.userData?.shared) o.material.dispose();
      });
    },

    // Centro do corpo do jogador, no mundo.
    centroJogador(destino) {
      this.head.object3D.updateWorldMatrix(true, false);
      this.head.object3D.getWorldPosition(destino);
      destino.y -= this.data.alturaCentro;
      return destino;
    },

    estaAtivo() {
      return this.ativo;
    },

    // Distância do centro do jogador em que um projétil é resolvido.
    alcance() {
      return this.ativo ? this.data.raio : this.data.raioCorpo;
    },

    iniciar(origem) {
      if (this.ativo) return;
      this.ativo = true;
      this.tInicio = this.agora;
      this.origemAtual = origem;
      this.brilho = 0.6;
      this.barreira.visible = true;
      this.el.emit('protego-ativado', {origem}, false);
    },

    terminar() {
      if (!this.ativo) return;
      this.ativo = false;
      this.tFim = this.agora;
      this.barreira.visible = false;
      this.el.emit('protego-desativado', {duracao: this.agora - this.tInicio}, false);
    },

    // Resolve um impacto: 'perfeito', 'bloqueado' ou 'atingido'.
    impacto({atacante = null, dano = 10} = {}) {
      if (!this.ativo) {
        this.flashDano = 1;
        this.el.emit('jogador-atingido', {dano, atacante}, false);
        return 'atingido';
      }
      const d = this.data;
      const perfeito = this.agora - this.tInicio <= d.janelaPerfeita &&
        this.tInicio - this.tFim >= d.intervaloPerfeito;
      this.brilho = perfeito ? 1.4 : 0.9;
      this.barreira.material.uniforms.cor.value.copy(perfeito ? COR_PERFEITO : COR_ESCUDO);
      this.el.emit('protego-bloqueio', {perfeito, atacante, dano}, false);
      if (perfeito && atacante) this.estupefaca(atacante);
      return perfeito ? 'perfeito' : 'bloqueado';
    },

    // Centro aproximado de uma entidade (caixa da malha), para mirar o Estupefaça.
    centroDe(el, destino) {
      const obj = el.object3D;
      obj.updateWorldMatrix(true, true);
      const caixa = new THREE.Box3().setFromObject(obj);
      if (caixa.isEmpty()) return obj.getWorldPosition(destino);
      return caixa.getCenter(destino);
    },

    estupefaca(alvo) {
      const origem = new THREE.Vector3();
      const ponta = this.el.components['efeitos-feiticos']?.getWandTipWorldRay?.().origin;
      if (ponta) origem.copy(ponta);
      else this.centroJogador(origem).y += 0.2;
      const malha = new THREE.Mesh(
        new THREE.SphereGeometry(0.07, 12, 8),
        new THREE.MeshBasicMaterial({color: COR_ESTUPEFACA, fog: false})
      );
      const halo = new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 12, 8),
        new THREE.MeshBasicMaterial({color: '#ff9a9a', transparent: true, opacity: 0.35, depthWrite: false, fog: false})
      );
      malha.add(halo);
      malha.name = 'estupefaca';
      malha.position.copy(origem);
      this.el.object3D.add(malha);
      this.raios.push({malha, alvo});
      this.el.emit('estupefaca-disparado', {alvo}, false);
    },

    // Cria um projétil inimigo em linha reta. `alvo` (Vector3) ou `direcao` define o rumo.
    lancar({origem, alvo = null, direcao = null, velocidade = 4.5, dano = 10, atacante = null, cor = '#7a4dff'} = {}) {
      const inicio = new THREE.Vector3().copy(origem);
      const rumo = new THREE.Vector3();
      if (direcao) rumo.copy(direcao);
      else rumo.copy(alvo || this.centroJogador(this.tmp)).sub(inicio);
      if (rumo.lengthSq() < 1e-6) rumo.set(0, 0, 1);
      rumo.normalize();
      const malha = new THREE.Mesh(
        new THREE.SphereGeometry(0.09, 14, 10),
        new THREE.MeshBasicMaterial({color: cor, fog: false})
      );
      const aura = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 14, 10),
        new THREE.MeshBasicMaterial({color: cor, transparent: true, opacity: 0.3, depthWrite: false, fog: false})
      );
      malha.add(aura);
      malha.name = 'projetil-inimigo';
      malha.position.copy(inicio);
      this.el.object3D.add(malha);
      const projetil = {malha, rumo, velocidade, dano, atacante, percorrido: 0, anterior: inicio.clone(), resultado: null};
      this.projeteis.push(projetil);
      this.el.emit('projetil-lancado', {atacante}, false);
      return projetil;
    },

    lerBotaoX() {
      if (AFRAME.components['entrada-controles']) return;
      const xr = this.el.renderer?.xr;
      if (!xr?.isPresenting) return;
      let pressionado = false;
      for (const input of xr.getSession()?.inputSources ?? []) {
        if (input.handedness !== 'left' || input.hand || input.gamepad?.mapping !== 'xr-standard') continue;
        pressionado = Boolean(input.gamepad.buttons[4]?.pressed);
      }
      if (pressionado === this.botaoX) return;
      this.botaoX = pressionado;
      if (pressionado) this.iniciar('controle');
      else this.terminar();
    },

    tick(time, delta) {
      const dt = Math.min(delta || 0, 100) / 1000;
      this.agora = time / 1000;
      this.lerBotaoX();
      this.centroJogador(this.centro);

      // Barreira e aviso de dano acompanham o jogador.
      this.barreira.position.copy(this.centro);
      this.barreira.scale.setScalar(this.data.raio * (1 + this.brilho * 0.04));
      const u = this.barreira.material.uniforms;
      u.brilho.value = this.brilho;
      this.brilho = Math.max(0, this.brilho - dt * 2.5);
      if (this.brilho === 0) u.cor.value.lerp(COR_ESCUDO, Math.min(1, dt * 4));
      this.head.object3D.getWorldPosition(this.vermelho.position);
      this.vermelho.visible = this.flashDano > 0;
      this.vermelho.material.opacity = 0.45 * this.flashDano;
      this.flashDano = Math.max(0, this.flashDano - dt / 0.4);

      if (!dt) return;
      this.moverProjeteis(dt);
      this.moverRaios(dt);
    },

    moverProjeteis(dt) {
      const vivos = [];
      for (const p of this.projeteis) {
        const passo = p.velocidade * dt;
        p.anterior.copy(p.malha.position);
        p.malha.position.addScaledVector(p.rumo, passo);
        p.percorrido += passo;
        const distancia = distanciaAoSegmento(this.centro, p.anterior, p.malha.position, this.tmp2);
        if (distancia <= this.alcance()) {
          p.resultado = this.impacto({atacante: p.atacante, dano: p.dano});
          this.descartar(p.malha);
          continue;
        }
        if (p.percorrido > this.data.alcanceMaximo || p.malha.position.y < -1) {
          this.descartar(p.malha);
          continue;
        }
        vivos.push(p);
      }
      this.projeteis = vivos;
    },

    moverRaios(dt) {
      const vivos = [];
      for (const r of this.raios) {
        if (!r.alvo.isConnected) { this.descartar(r.malha); continue; }
        const destino = this.centroDe(r.alvo, this.tmp);
        const falta = destino.sub(r.malha.position);
        const passo = this.data.velocidadeEstupefaca * dt;
        if (falta.length() <= passo) {
          const duracao = this.data.atordoamento;
          r.alvo.emit('atordoado', {duracao, origem: 'estupefaca'}, false);
          this.el.emit('estupefaca-acerto', {alvo: r.alvo, duracao}, false);
          this.descartar(r.malha);
          continue;
        }
        r.malha.position.addScaledVector(falta.normalize(), passo);
        vivos.push(r);
      }
      this.raios = vivos;
    }
  });
})();
