/* global AFRAME, THREE */
(() => {
  const TAP_MS = 220;
  const TAP_METERS = 0.10;
  const MAX_POINTS = 640;
  const SAMPLES = 40;
  const UP = new THREE.Vector3(0, 1, 0);

  // Limiares de aceitação: pontuação máxima do melhor modelo e diferença mínima
  // para o segundo colocado. Um traço ambíguo é rejeitado, nunca trocado.
  const LIMIAR = 0.27;
  const MARGEM = 0.045;

  // Tabela de gestos. Os pontos são as linhas centrais dos desenhos de referência,
  // na ordem do gesto, com Y para cima. As pontas de seta indicam o sentido e
  // não fazem parte do gesto. Um feitiço novo entra com uma linha nesta tabela.
  // `modo` define o que o gatilho faz com o feitiço armado: 'disparo' (padrão) lança
  // o feitiço; 'laco' abre o laço enquanto o gatilho segue apertado; 'corte' espera
  // um traço reto que define a orientação do corte antes do disparo.
  // Pares que só se distinguem pela orientação: Confringo (Z) e Diffindo (N);
  // Wingardium Leviosa (U) e Accio (arco para cima). Por isso a projeção mantém o Y para cima.
  // Modelos com `provisorio: true` são temporários; o resultado do reconhecimento repete a marca.
  const GESTOS = [
    {feitico: 'levioso', nome: 'Levioso', cor: '#8b3dff', pontos: [[0, 0], [0.9, 0], [0.9, 0.32], [0.48, 0.31],
      [0.26, 0.34], [0.12, 0.43], [0.09, 0.58], [0.12, 0.73], [0.24, 0.89], [0.44, 1]]},
    {feitico: 'bombarda', nome: 'Bombarda', cor: '#ff3b1f', pontos: [[0.91, 1], [0.55, 0.55], [0.98, 0.34],
      [0.05, 0.05], [0.38, 0.44]]},
    {feitico: 'crucio', nome: 'Crucio', cor: '#2be84a', pontos: [[0.91, 1], [0.10, 0.47], [0.96, 0.66],
      [0.09, 0.04], [1, 0.23]]},
    {feitico: 'expelliarmus', nome: 'Expelliarmus', cor: '#e6192e', pontos: [[0, 1], [0.93, 1], [0.95, 0]]},
    {feitico: 'wingardium-leviosa', nome: 'Wingardium Leviosa', cor: '#38d9f5', modo: 'laco', pontos: [[0, 1],
      [0.03, 0.75], [0.12, 0.57], [0.3, 0.47], [0.5, 0.45], [0.68, 0.52], [0.8, 0.7], [0.85, 1], [0.84, 0.5],
      [0.83, 0]]},
    {feitico: 'accio', nome: 'Accio', cor: '#ffb703', modo: 'laco', pontos: [[1, 0.05], [0.93, 0.45], [0.75, 0.78],
      [0.5, 0.9], [0.25, 0.78], [0.07, 0.45], [0, 0.05]]},
    {feitico: 'confringo', nome: 'Confringo', cor: '#ff7b00', pontos: [[0, 0.75], [1, 0.75], [0.04, 0], [1, 0]]},
    {feitico: 'diffindo', nome: 'Diffindo', cor: '#2563eb', modo: 'corte', pontos: [[0.06, 0.56], [0.52, 0.96],
      [0.5, 0.06], [0.94, 0.64]],
      // Variante em N mais íngreme (~75°), mais distante do Z do Confringo. Desligada por
      // padrão; liga-se com `tracado-varinha="alternativos: diffindo"`.
      alternativo: [[0.12, 0.06], [0.34, 0.96], [0.64, 0.04], [0.88, 0.94]]},
    // PROVISÓRIO: Glacius e Depulso usam traçados temporários até a chegada dos desenhos
    // definitivos (09/12). Glacius: círculo fechado, começando no alto e girando no sentido
    // horário. Depulso: "V" da esquerda para a direita, o inverso do arco ∩ do Accio. Uma seta ">"
    // foi descartada nos ensaios porque se confundia com o "7" do Expelliarmus no traço apressado.
    {feitico: 'glacius', nome: 'Glacius', cor: '#bfefff', provisorio: true, pontos: [[0.5, 1], [0.75, 0.93],
      [0.93, 0.75], [1, 0.5], [0.93, 0.25], [0.75, 0.07], [0.5, 0], [0.25, 0.07], [0.07, 0.25], [0, 0.5],
      [0.07, 0.75], [0.25, 0.93], [0.5, 1]]},
    {feitico: 'depulso', nome: 'Depulso', cor: '#e879f9', provisorio: true, pontos: [[0, 1], [0.5, 0], [1, 1]]}
  ];

  // Traço de orientação do corte: razão mínima entre a distância das pontas e o
  // caminho percorrido.
  const CORTE_RETIDAO = 0.85;
  // Janela usada para medir a velocidade da ponta na soltura do laço.
  const SOLTURA_MS = 100;
  // Laço disparado pelo botão ou pelo clique no modo de mesa: soltura automática.
  const LACO_MESA_MS = 700;

  // Identificador de cada disparo, para que efeitos, acertos e promoções da voz
  // se refiram sempre ao próprio disparo, mesmo com vários do mesmo feitiço.
  let ultimoDisparo = 0;

  // Modelos normalizados; `alternativos` lista os feitiços que usam a variante da tabela.
  function montarModelos(alternativos = []) {
    return GESTOS.map(({feitico, nome, cor, modo = 'disparo', provisorio = false, pontos, alternativo}) => {
      const usados = alternativo && alternativos.includes(feitico) ? alternativo : pontos;
      return {feitico, nome, cor, modo, provisorio, samples:normalize(usados.map(([x, y]) => new THREE.Vector2(x, y)))};
    });
  }

  let spells = montarModelos();

  // A distância percorrida determina a amostragem, para aceitar velocidades e
  // taxas de quadros diferentes. A escala uniforme preserva as proporções.
  function normalize(points) {
    const lengths = [0];
    const box = new THREE.Box2();
    box.expandByPoint(points[0]);
    for (let i = 1; i < points.length; i++) {
      box.expandByPoint(points[i]);
      lengths.push(lengths[i - 1] + points[i].distanceTo(points[i - 1]));
    }
    const size = box.getSize(new THREE.Vector2());
    const extent = Math.max(size.x, size.y);
    if (extent < 0.06) return null;
    const samples = [];
    const center = new THREE.Vector2();
    let end = 1;
    for (let i = 0; i < SAMPLES; i++) {
      const at = lengths[lengths.length - 1] * i / (SAMPLES - 1);
      while (end < lengths.length - 1 && lengths[end] < at) end++;
      const span = lengths[end] - lengths[end - 1];
      const point = points[end - 1].clone().lerp(points[end], span ? (at - lengths[end - 1]) / span : 0);
      samples.push(point);
      center.add(point);
    }
    center.divideScalar(SAMPLES);
    return samples.map(point => point.sub(center).divideScalar(extent));
  }

  function recognize(points, right) {
    const projected = points.map(point => new THREE.Vector2(point.dot(right), point.y));
    const samples = normalize(projected);
    if (!samples) return null;
    let best = null;
    let lowest = Infinity;
    let second = Infinity;
    for (const spell of spells) {
      let distance = 0;
      let angleError = 0;
      for (let i = 0; i < SAMPLES; i++) {
        distance += samples[i].distanceTo(spell.samples[i]);
        if (i < 3) continue;
        const actual = samples[i].clone().sub(samples[i - 3]).normalize();
        const expected = spell.samples[i].clone().sub(spell.samples[i - 3]).normalize();
        angleError += 1 - actual.dot(expected);
      }
      const score = distance / SAMPLES + 0.30 * angleError / (SAMPLES - 3);
      if (score < lowest) {
        second = lowest;
        lowest = score;
        best = spell;
      } else {
        second = Math.min(second, score);
      }
    }
    if (lowest > LIMIAR || second - lowest < MARGEM) return null;
    const resultado = {feitico: best.feitico, nome: best.nome, cor: best.cor, modo: best.modo,
      confianca: Math.max(0, 1 - lowest)};
    if (best.provisorio) resultado.provisorio = true;
    return resultado;
  }

  // Traço reto de orientação do corte: {angulo, inicio, fim} ou null. O ângulo, em
  // graus, é medido no plano da vista: 0 na horizontal, positivo no sentido anti-horário.
  function orientacao(points, right, distance) {
    if (points.length < 2 || distance < TAP_METERS) return null;
    const inicio = points[0];
    const fim = points[points.length - 1];
    const dx = fim.clone().sub(inicio).dot(right);
    const dy = fim.y - inicio.y;
    const reta = Math.hypot(dx, dy);
    if (reta < TAP_METERS || reta / distance < CORTE_RETIDAO) return null;
    const ponto = ({x, y, z}) => ({x, y, z});
    return {angulo: THREE.MathUtils.radToDeg(Math.atan2(dy, dx)), inicio: ponto(inicio), fim: ponto(fim)};
  }

  AFRAME.registerComponent('tracado-varinha', {
    schema: {
      alternativos: {type: 'array', default: []}
    },

    update() {
      spells = montarModelos(this.data.alternativos);
    },

    init() {
      this.tip = this.el.querySelector('#wand-tip');
      this.rigEl = this.el.querySelector('#player-rig');
      this.position = new THREE.Vector3();
      this.localPoint = new THREE.Vector3();
      this.lastPosition = new THREE.Vector3();
      this.right = new THREE.Vector3();
      this.rigQuat = new THREE.Quaternion();
      this.startLocal = new THREE.Vector3();
      this.endLocal = new THREE.Vector3();
      this.segment = new THREE.Object3D();
      this.axis = new THREE.Vector3();
      this.points = [];
      // Laço aberto: {feitico, cor, historico: [{t, x, y, z}]}.
      this.laco = null;
      // Restrições do tutorial: varinha ainda não coletada e feitiços liberados (null: todos).
      this.semVarinha = false;
      this.permitidos = null;
      this.geometry = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true);
      const trailParent = this.rig();
      this.trails = [false, true].map(halo => {
        const material = new THREE.MeshBasicMaterial({
          color: halo ? '#ffcd64' : '#fff4cf', toneMapped: false,
          transparent: halo, opacity: halo ? 0.22 : 1, depthWrite: !halo,
          blending: halo ? THREE.AdditiveBlending : THREE.NormalBlending
        });
        const mesh = new THREE.InstancedMesh(this.geometry, material, MAX_POINTS - 1);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.count = 0;
        mesh.frustumCulled = false;
        mesh.visible = false;
        trailParent.add(mesh);
        return mesh;
      });
      this.suspender();
    },

    rig() {
      return this.rigEl?.object3D || this.el.object3D;
    },

    paraLocal(worldPoint, target = this.localPoint) {
      const rig = this.rig();
      rig.updateWorldMatrix(true, false);
      return rig.worldToLocal(target.copy(worldPoint));
    },

    clearStroke() {
      this.drawing = false;
      this.points.length = 0;
      this.trails.forEach(mesh => { mesh.count = 0; mesh.visible = false; });
    },

    definirSemVarinha(semVarinha) {
      this.semVarinha = Boolean(semVarinha);
      if (this.semVarinha) this.suspender();
    },

    // `feiticos`: lista dos que podem ser preparados e disparados; null libera todos.
    definirPermitidos(feiticos = null) {
      this.permitidos = feiticos && new Set(feiticos);
      if (this.armed && !this.permitido(this.armed.feitico)) this.suspender();
    },

    permitido(feitico) { return !this.permitidos || this.permitidos.has(feitico); },

    suspender() {
      const canceled = this.drawing || this.armed;
      if (this.laco) this.soltarLaco(performance.now(), true);
      this.clearStroke();
      this.armed = null;
      this.source = null;
      this.waitRelease = true;
      this.trigger = false;
      this.grip = false;
      if (canceled) this.el.emit('feitico-cancelado', {}, false);
    },

    beginStroke(time) {
      this.drawing = true;
      // Avisa o início do traço: a escuta de voz abre antes do nome ser dito.
      this.el.emit('tracado-iniciado', {}, false);
      this.started = time;
      this.distance = 0;
      this.overflow = false;
      this.paraLocal(this.position, this.localPoint);
      this.lastPosition.copy(this.localPoint);
      this.points.push(this.localPoint.clone());
      // O plano vertical acompanha o #player-rig no rumo do olhar inicial, para desenhar andando.
      const camera = this.el.camera;
      const view = this.el.renderer?.xr.isPresenting ? this.el.renderer.xr.getCamera() : camera;
      const eye = view?.cameras?.[0] || view;
      if (eye) {
        // No VR, a matriz do olho já vem pronta do último quadro, com o giro do rig. Recalculá-la
        // descartaria o giro pelo analógico e espelharia o traço de quem está virado para trás.
        if (!view.isArrayCamera) eye.updateWorldMatrix(true, false);
        this.right.setFromMatrixColumn(eye.matrixWorld, 0);
        const rig = this.rig();
        rig.updateWorldMatrix(true, false);
        rig.getWorldQuaternion(this.rigQuat).invert();
        this.right.applyQuaternion(this.rigQuat);
        this.right.y = 0;
        this.right.normalize();
      }
      if (!eye || this.right.lengthSq() < 0.5) this.right.set(1, 0, 0);
    },

    sampleStroke() {
      this.paraLocal(this.position, this.localPoint);
      this.distance += this.lastPosition.distanceTo(this.localPoint);
      this.lastPosition.copy(this.localPoint);
      const previous = this.points[this.points.length - 1];
      if (previous.distanceToSquared(this.localPoint) < 0.003 ** 2) return;
      if (this.points.length >= MAX_POINTS) {
        this.overflow = true;
        return;
      }
      this.points.push(this.localPoint.clone());
      this.startLocal.copy(previous);
      this.endLocal.copy(this.localPoint);
      this.axis.subVectors(this.endLocal, this.startLocal);
      const length = this.axis.length();
      this.segment.position.copy(this.startLocal).lerp(this.endLocal, 0.5);
      this.segment.quaternion.setFromUnitVectors(UP, this.axis.normalize());
      this.trails.forEach((mesh, i) => {
        const radius = i ? 0.008 : 0.003;
        this.segment.scale.set(radius, length, radius);
        this.segment.updateMatrix();
        mesh.setMatrixAt(mesh.count++, this.segment.matrix);
        mesh.instanceMatrix.needsUpdate = true;
        mesh.visible = true;
      });
    },

    // Disparo do feitiço armado. A origem é sempre a ponta da varinha, inclusive quando
    // o traço veio do mouse. Laço: abre e fica aberto até `soltarLaco`. Corte: leva a
    // orientação desenhada (horizontal, se não houve traço de orientação).
    fire(time = performance.now()) {
      const {feitico, cor, modo, corte} = this.armed;
      this.armed = null;
      this.clearStroke();
      this.tip.object3D.updateWorldMatrix(true, false);
      this.tip.object3D.getWorldPosition(this.position);
      const direction = new THREE.Vector3(0, 0, -1).transformDirection(this.tip.object3D.matrixWorld);
      const {x, y, z} = this.position;
      const detalhe = {
        feitico, cor, disparo: ++ultimoDisparo,
        origem: {x, y, z}, direcao: {x: direction.x, y: direction.y, z: direction.z}
      };
      if (modo === 'laco') {
        detalhe.laco = true;
        this.laco = {feitico, cor, disparo: detalhe.disparo, historico: [{t: time, x, y, z}]};
      }
      if (modo === 'corte') detalhe.corte = corte || {angulo: 0};
      this.el.emit('feitico-disparado', detalhe, false);
    },

    // Registra a posição da ponta enquanto o laço está aberto.
    acompanharLaco(time) {
      const {x, y, z} = this.position;
      const historico = this.laco.historico;
      historico.push({t: time, x, y, z});
      while (historico.length > 2 && time - historico[1].t > SOLTURA_MS) historico.shift();
    },

    // Fecha o laço com a velocidade da ponta nos últimos SOLTURA_MS (m/s, no mundo).
    // Sem movimento de mão (modo de mesa), a velocidade vai nula.
    soltarLaco(time, semVelocidade = false) {
      const laco = this.laco;
      if (!laco) return;
      this.laco = null;
      clearTimeout(this.lacoMesa);
      const historico = laco.historico;
      const ultimo = historico[historico.length - 1];
      let velocidade = null;
      if (!semVelocidade && historico.length > 1) {
        const base = historico[0];
        const dt = Math.max((ultimo.t - base.t) / 1000, 1e-3);
        velocidade = {x: (ultimo.x - base.x) / dt, y: (ultimo.y - base.y) / dt, z: (ultimo.z - base.z) / dt};
      }
      this.el.emit('feitico-solto', {
        feitico: laco.feitico, disparo: laco.disparo, posicao: {x: ultimo.x, y: ultimo.y, z: ultimo.z}, velocidade
      }, false);
    },

    estaComLaco() { return Boolean(this.laco); },

    // Etapa comum ao controle e ao mouse: this.position já contém o ponto atual.
    // Retorna true quando a soltura consumiu o quadro (disparo ou reconhecimento).
    // O toque curto como disparo vale só para o controle XR; no mouse, quem decide é tracado-mesa.
    updateStroke(pressed, pressedNow, time, allowTap = true) {
      // Laço aberto: o gatilho segurado não desenha; a soltura fecha o laço.
      if (this.laco) {
        this.acompanharLaco(time);
        if (!pressed) this.soltarLaco(time);
        return true;
      }
      // Com laço armado, a pressão do gatilho abre o laço sem começar traço.
      if (pressedNow && allowTap && this.armed?.modo === 'laco') {
        this.fire(time);
        return true;
      }
      if (pressedNow) this.beginStroke(time);
      if (!this.drawing) return false;
      this.sampleStroke();
      // Enquanto ainda puder ser toque de disparo, preserve a magia armada.
      const tap = allowTap && time - this.started < TAP_MS && this.distance < TAP_METERS;
      // O corte armado espera o traço de orientação; a decisão fica para a soltura.
      const orientando = this.armed?.modo === 'corte';
      if (this.armed && !tap && !orientando) {
        this.armed = null;
        this.el.emit('feitico-cancelado', {}, false);
      }
      if (pressed) return false;
      if (tap && this.armed) {
        this.fire(time);
        return true;
      }
      if (orientando && !tap) {
        const corte = !this.overflow && orientacao(this.points, this.right, this.distance);
        if (corte) {
          this.clearStroke();
          this.armed.corte = corte;
          this.el.emit('feitico-orientado', {feitico: this.armed.feitico, corte}, false);
          return true;
        }
        // Traço que não é reto: desarma e segue como um gesto novo.
        this.armed = null;
        this.el.emit('feitico-cancelado', {}, false);
      }
      const result = !this.overflow && this.distance >= TAP_METERS && recognize(this.points, this.right);
      this.clearStroke();
      if (result && !this.permitido(result.feitico)) {
        // Feitiço conhecido, porém ainda bloqueado: encerra como falha e informa qual foi.
        this.el.emit('feitico-falhou', {motivo: 'Feitiço ainda não aprendido.', bloqueado: true}, false);
        this.el.emit('feitico-bloqueado', {feitico: result.feitico, nome: result.nome}, false);
      } else if (result) {
        this.armed = result;
        this.el.emit('feitico-reconhecido', {...result}, false);
      } else {
        this.el.emit('feitico-falhou', {motivo: 'Traçado não reconhecido.'}, false);
      }
      return true;
    },

    // Modo de mesa: o mouse projeta o traço num plano diante do jogador.
    tracarMesa(point, pressed, time) {
      if (!this.tip || this.laco || this.semVarinha) return;
      const pressedNow = pressed && !this.drawing;
      if (!pressed && !this.drawing) return;
      this.position.copy(point);
      this.updateStroke(pressed, pressedNow, time, false);
    },

    // Interrompe um traço do mouse sem reconhecê-lo (perda de foco da janela).
    cancelarMesa() {
      if (!this.drawing) return;
      // A magia armada já foi cancelada no início do arrasto; aqui só se descarta o traço.
      this.clearStroke();
      this.el.emit('feitico-falhou', {motivo: 'Traçado interrompido.'}, false);
    },

    // `segurando`: Espaço continua apertado e a soltura vem por `soltarMesa`; sem ele
    // (botão ou clique), o laço se fecha sozinho após LACO_MESA_MS.
    dispararMesa(segurando = false) {
      if (this.semVarinha || !this.armed || this.drawing || this.laco || !this.tip) return false;
      const laco = this.armed.modo === 'laco';
      this.fire();
      if (laco && !segurando) {
        this.lacoMesa = setTimeout(() => this.soltarLaco(performance.now(), true), LACO_MESA_MS);
      }
      return true;
    },

    soltarMesa() {
      if (this.laco) this.soltarLaco(performance.now(), true);
    },

    estaArmado() { return Boolean(this.armed); },

    atualizarControle(source, time) {
      const buttons = source?.gamepad?.buttons;
      if (!buttons?.[0] || !this.tip || this.semVarinha) {
        this.suspender();
        return;
      }
      if (source !== this.source) {
        this.suspender();
        this.source = source;
      }
      const trigger = buttons[0].pressed;
      const grip = Boolean(buttons[1]?.pressed);
      const triggerDown = trigger && !this.trigger;
      const gripDown = grip && !this.grip;
      this.trigger = trigger;
      this.grip = grip;
      if (this.waitRelease) {
        this.waitRelease = trigger || grip;
        return;
      }
      this.tip.object3D.getWorldPosition(this.position);
      if (this.updateStroke(trigger, triggerDown, time)) return;
      // O grip dispara o feitiço armado, exceto o laço, que depende do gatilho segurado.
      if (gripDown && this.armed && this.armed.modo !== 'laco') this.fire(time);
    },

    pause() { this.suspender(); },

    remove() {
      this.suspender();
      this.trails.forEach(mesh => {
        mesh.removeFromParent();
        mesh.dispose();
        mesh.material.dispose();
      });
      this.geometry.dispose();
    }
  });

  // Exposto para os ensaios do reconhecedor, sem depender de controle ou mouse.
  Object.assign(AFRAME.components['tracado-varinha'], {
    reconhecer: recognize,
    orientacao,
    usarAlternativos(lista = []) { spells = montarModelos(lista); },
    gestos: GESTOS,
    limiares: {limiar: LIMIAR, margem: MARGEM}
  });
})();
