// Laço de Wingardium Leviosa e Accio sobre os objetos lançáveis (na cena).
// Contrato de entrada (tracado-varinha / tracado-mesa):
//   `feitico-disparado` {feitico, origem, direcao, laco: true} abre o laço enquanto o gatilho (ou Espaço) segue apertado;
//   `feitico-solto` {feitico, posicao, velocidade} fecha o laço do Wingardium com a velocidade da ponta no mundo
//   (m/s, ou null no modo de mesa); no Accio, a soltura não fecha o laço;
//   `feitico-conjuracao` {feitico, tipo, fator, momento} informa se a conjuração é simples ou completa.
// Wingardium prende o objeto mais próximo da mira, que segue a ponta e sai com a velocidade da soltura.
// Accio laça um objeto ou o boneco e exige a puxada (ponta indo em direção à cabeça), com o gatilho
// segurado ou já solto, até 2 s após o laço. A confirmação da voz promove qualquer laço aberto do mesmo feitiço.
(() => {
  const WINGARDIUM = 'wingardium-leviosa';
  const ACCIO = 'accio';
  const chave = nome => {
    const s = String(nome || '').trim().toLowerCase().replace(/[\s_]+/g, '-');
    return s === 'wingardium' ? WINGARDIUM : s;
  };
  const COR = {[WINGARDIUM]: 0x38d9f5, [ACCIO]: 0xffb703};

  AFRAME.registerComponent('laco-feiticos', {
    schema: {
      alcanceWingardium: {default: 10},
      alcanceAccio: {default: 8},
      alcanceAccioCompleta: {default: 14},
      coneMira: {default: 14},          // graus em torno da linha de mira
      limiarPuxada: {default: 1.2},     // m/s da ponta em direção à cabeça
      tempoPuxada: {default: 2000},     // ms sem puxada até desfazer o laço
      distanciaChegada: {default: 0.8}, // m diante da cabeça
      ganhoArremesso: {default: 1.5},
      ganhoArremessoCompleta: {default: 1.8},
      velocidadeMaxima: {default: 14},
      arremessoMesa: {default: 7},      // m/s na direção da ponta quando não há velocidade de mão
      arremessoMesaCompleta: {default: 9},
      puxadaAutomaticaMesa: {default: true},
      janelaVoz: {default: 1600}
    },

    init() {
      this.conjuracoes = {};
      this.laco = null;
      this.historico = [];
      this.ponta = new THREE.Vector3();
      this.dir = new THREE.Vector3();
      this.cabeca = new THREE.Vector3();
      this.tmp = new THREE.Vector3();
      this.tip = this.el.querySelector('#wand-tip');
      this.head = this.el.querySelector('#head');
      this.boneco = this.el.querySelector('#training-dummy');
      this.onConjuracao = this.onConjuracao.bind(this);
      this.onDisparo = this.onDisparo.bind(this);
      this.onSolto = this.onSolto.bind(this);
      this.desfazer = this.desfazer.bind(this);
      this.criarFio();
    },

    play() {
      this.el.addEventListener('feitico-conjuracao', this.onConjuracao);
      this.el.addEventListener('feitico-disparado', this.onDisparo);
      this.el.addEventListener('feitico-solto', this.onSolto);
      this.el.addEventListener('feitico-cancelado', this.desfazer);
      this.el.addEventListener('exit-vr', this.desfazer);
    },

    pause() {
      this.desfazer();
      this.el.removeEventListener('feitico-conjuracao', this.onConjuracao);
      this.el.removeEventListener('feitico-disparado', this.onDisparo);
      this.el.removeEventListener('feitico-solto', this.onSolto);
      this.el.removeEventListener('feitico-cancelado', this.desfazer);
      this.el.removeEventListener('exit-vr', this.desfazer);
    },

    remove() {
      this.fio.removeFromParent();
      this.fio.geometry.dispose();
      this.fio.material.dispose();
    },

    // Fio visível da ponta ao alvo: ciano no Wingardium e âmbar no Accio.
    criarFio() {
      const geometria = new THREE.BufferGeometry();
      geometria.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(16 * 3), 3));
      this.fio = new THREE.Line(geometria, new THREE.LineBasicMaterial({transparent: true, opacity: 0.9, depthWrite: false}));
      this.fio.name = 'spell-ignore-raycast';
      this.fio.frustumCulled = false;
      this.fio.visible = false;
      this.el.object3D.add(this.fio);
    },

    atualizarFio(destino, cor, completa, tempo) {
      const pos = this.fio.geometry.attributes.position;
      const n = pos.count;
      const onda = completa ? 0.05 : 0.015;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        this.tmp.copy(this.ponta).lerp(destino, t);
        this.tmp.y += Math.sin(t * Math.PI) * (0.08 + onda * Math.sin(tempo / 90 + t * 12));
        pos.setXYZ(i, this.tmp.x, this.tmp.y, this.tmp.z);
      }
      pos.needsUpdate = true;
      this.fio.material.color.setHex(cor);
      this.fio.visible = true;
    },

    onConjuracao({detail}) {
      const feitico = chave(detail?.feitico);
      if (!feitico) return;
      this.conjuracoes[feitico] = {tipo: detail.tipo === 'completa' ? 'completa' : 'simples', momento: detail.momento};
      // Promoção por voz de qualquer laço aberto do mesmo feitiço: objeto suspenso passa ao rebote da
      // completa, Accio à espera da puxada passa a 9 m/s e o barril em espera sobe (dentro da janela).
      const laco = this.laco;
      if (detail.tipo !== 'completa' || laco?.feitico !== feitico || laco.conjuracao === 'completa') return;
      // Com o ID do disparo nos dois eventos, só o laço desse disparo é promovido.
      if (detail.disparo != null && laco.disparo != null && detail.disparo !== laco.disparo) return;
      if (laco.aguardandoVoz) {
        if (performance.now() - laco.inicio > this.data.janelaVoz) return;
        laco.aguardandoVoz = false;
        // Accio além de 8 m: a puxada passa a contar a partir da confirmação.
        if (feitico === ACCIO) laco.inicio = performance.now();
        else laco.objeto.levitar({conjuracao: 'completa'});
      } else if (laco.objeto?.estado === 'levitando') {
        laco.objeto.conjuracaoVoo = 'completa';
      }
      laco.conjuracao = 'completa';
      this.el.emit('laco-promovido', {feitico, alvo: laco.boneco ? 'boneco' : laco.objeto.tipo}, false);
    },

    conjuracao(feitico) {
      return this.conjuracoes[feitico]?.tipo || 'simples';
    },

    lerPonta() {
      this.tip.object3D.updateWorldMatrix(true, false);
      this.tip.object3D.getWorldPosition(this.ponta);
      this.dir.set(0, 0, -1).transformDirection(this.tip.object3D.matrixWorld);
    },

    // Escolhe o alvo com menor ângulo à linha de mira dentro do cone e do alcance.
    escolherAlvo(origem, direcao, alcance, incluirBoneco) {
      const limite = Math.cos(THREE.MathUtils.degToRad(this.data.coneMira));
      let melhor = null;
      let melhorCos = limite;
      const candidatos = Array.from(this.el.querySelectorAll('.objeto-lancavel'),
        el => el.components['objeto-lancavel']).filter(o => o && !o.quebrado);
      for (const objeto of candidatos) {
        const c = objeto.centro(this.tmp).sub(origem);
        const d = c.length();
        if (d > alcance || d < 0.05) continue;
        const cos = c.dot(direcao) / d;
        if (cos > melhorCos) {
          melhorCos = cos;
          melhor = {objeto, distancia: d};
        }
      }
      if (incluirBoneco && this.boneco) {
        this.boneco.object3D.getWorldPosition(this.tmp);
        this.tmp.y += 1.2;
        const c = this.tmp.sub(origem);
        const d = c.length();
        if (d <= alcance && c.dot(direcao) / d > melhorCos) melhor = {boneco: true, distancia: d};
      }
      return melhor;
    },

    onDisparo({detail}) {
      if (!detail?.laco) return;
      const feitico = chave(detail.feitico);
      if (feitico !== WINGARDIUM && feitico !== ACCIO) return;
      this.desfazer();
      this.lerPonta();
      const origem = detail.origem ? new THREE.Vector3(detail.origem.x, detail.origem.y, detail.origem.z) : this.ponta.clone();
      const direcao = detail.direcao
        ? new THREE.Vector3(detail.direcao.x, detail.direcao.y, detail.direcao.z).normalize() : this.dir.clone();
      const conjuracao = this.conjuracao(feitico);
      // O Accio procura até o alcance da completa; na simples, um alvo além de 8 m fica à espera da voz.
      const alcance = feitico === WINGARDIUM ? this.data.alcanceWingardium : this.data.alcanceAccioCompleta;
      const alvo = this.escolherAlvo(origem, direcao, alcance, feitico === ACCIO);
      if (!alvo) {
        this.el.emit('laco-falhou', {feitico, motivo: 'sem-alvo'}, false);
        return;
      }
      this.historico = [];
      this.laco = {feitico, conjuracao, disparo: detail.disparo ?? null, inicio: performance.now(), ...alvo};
      if (feitico === ACCIO && conjuracao !== 'completa' && alvo.distancia > this.data.alcanceAccio) {
        this.laco.aguardandoVoz = true;
      }
      if (feitico === WINGARDIUM) {
        const objeto = alvo.objeto;
        if (objeto.pesado && conjuracao !== 'completa') {
          objeto.balancar();
          this.laco.aguardandoVoz = true;
        } else {
          objeto.levitar({conjuracao});
        }
        this.laco.distanciaSegura = THREE.MathUtils.clamp(alvo.distancia, 1.2, 4);
      }
      this.el.emit('laco-preso', {feitico, conjuracao, alvo: alvo.boneco ? 'boneco' : alvo.objeto.tipo}, false);
    },

    onSolto({detail}) {
      const laco = this.laco;
      if (!laco || chave(detail?.feitico || laco.feitico) !== laco.feitico) return;
      // Accio: a soltura não encerra o laço; a puxada segue valendo até o fim do prazo (lida da ponta no tick).
      if (laco.feitico === ACCIO) return;
      if (laco.objeto.estado === 'levitando') {
        const completa = laco.conjuracao === 'completa';
        const v = detail?.velocidade ? new THREE.Vector3(detail.velocidade.x, detail.velocidade.y, detail.velocidade.z)
          : new THREE.Vector3();
        if (!this.el.renderer?.xr.isPresenting && v.lengthSq() < 0.25) {
          // Modo de mesa: sem velocidade de mão, o arremesso segue o eixo da varinha.
          this.lerPonta();
          v.copy(this.dir).multiplyScalar(completa ? this.data.arremessoMesaCompleta : this.data.arremessoMesa);
        } else {
          v.multiplyScalar(completa ? this.data.ganhoArremessoCompleta : this.data.ganhoArremesso);
        }
        if (v.length() > this.data.velocidadeMaxima) v.setLength(this.data.velocidadeMaxima);
        laco.objeto.arremessar(v, {conjuracao: laco.conjuracao});
        this.el.emit('laco-arremesso', {objeto: laco.objeto.tipo, velocidade: v.length(), conjuracao: laco.conjuracao}, false);
      }
      this.laco = null;
      this.fio.visible = false;
    },

    desfazer() {
      const laco = this.laco;
      if (!laco) return;
      if (laco.objeto?.estado === 'levitando') laco.objeto.soltar();
      this.laco = null;
      this.fio.visible = false;
    },

    // Velocidade da ponta em m/s nos últimos ~100 ms.
    velocidadePonta(agora) {
      this.historico.push({t: agora, p: this.ponta.clone()});
      while (this.historico.length > 2 && agora - this.historico[0].t > 100) this.historico.shift();
      const primeiro = this.historico[0];
      const dt = (agora - primeiro.t) / 1000;
      return dt > 0.02 ? this.ponta.clone().sub(primeiro.p).divideScalar(dt) : new THREE.Vector3();
    },

    destinoAccio() {
      this.head.object3D.getWorldPosition(this.cabeca);
      this.head.object3D.getWorldDirection(this.tmp);
      this.tmp.set(-this.tmp.x, 0, -this.tmp.z);
      if (this.tmp.lengthSq() < 1e-6) this.tmp.set(0, 0, -1);
      this.tmp.normalize();
      return this.cabeca.clone().addScaledVector(this.tmp, this.data.distanciaChegada).setY(this.cabeca.y - 0.35);
    },

    tick(time) {
      const laco = this.laco;
      if (!laco) return;
      const agora = performance.now();
      this.lerPonta();
      const completa = laco.conjuracao === 'completa';
      if (laco.feitico === WINGARDIUM) {
        const objeto = laco.objeto;
        if (objeto.quebrado) return this.desfazer();
        if (objeto.estado === 'levitando') {
          objeto.definirAlvo(this.tmp.copy(this.ponta).addScaledVector(this.dir, laco.distanciaSegura));
          this.atualizarFio(objeto.centro(new THREE.Vector3()), COR[WINGARDIUM], completa, time);
        } else if (agora - laco.inicio > this.data.janelaVoz) {
          // Barril na simples sem promoção: o laço se desfaz depois do balanço.
          this.desfazer();
        }
        return;
      }
      // Accio: espera a puxada por até 2 s.
      const destino = laco.boneco ? this.boneco.object3D.getWorldPosition(new THREE.Vector3()).setY(1.2)
        : laco.objeto.centro(new THREE.Vector3());
      this.atualizarFio(destino, COR[ACCIO], completa, time);
      const v = this.velocidadePonta(agora);
      if (laco.aguardandoVoz) {
        // Alvo entre 8 e 14 m na simples: sem confirmação dentro da janela, o laço se desfaz.
        if (agora - laco.inicio > this.data.janelaVoz) {
          this.el.emit('laco-falhou', {feitico: ACCIO, motivo: 'alcance'}, false);
          this.desfazer();
        }
        return;
      }
      this.head.object3D.getWorldPosition(this.cabeca);
      const paraCabeca = this.cabeca.clone().sub(this.ponta).normalize();
      const mesa = !this.el.renderer?.xr.isPresenting && this.data.puxadaAutomaticaMesa;
      const puxou = v.dot(paraCabeca) > this.data.limiarPuxada || (mesa && agora - laco.inicio > 250);
      if (puxou) {
        const alvo = this.destinoAccio();
        if (laco.boneco) {
          this.boneco.emit('accio-puxada', {conjuracao: laco.conjuracao, destino: {x: alvo.x, y: alvo.y, z: alvo.z}}, true);
        } else {
          laco.objeto.puxar(alvo, {conjuracao: laco.conjuracao});
        }
        this.el.emit('laco-puxada', {alvo: laco.boneco ? 'boneco' : laco.objeto.tipo, conjuracao: laco.conjuracao}, false);
        this.laco = null;
        this.fio.visible = false;
      } else if (agora - laco.inicio > this.data.tempoPuxada) {
        this.el.emit('laco-falhou', {feitico: ACCIO, motivo: 'sem-puxada'}, false);
        this.desfazer();
      }
    }
  });
})();
