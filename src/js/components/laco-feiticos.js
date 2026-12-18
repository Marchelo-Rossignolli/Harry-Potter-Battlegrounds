// Laço de Wingardium Leviosa e Accio sobre os objetos lançáveis (na cena).
// Contrato de entrada (tracado-varinha / tracado-mesa):
//   `feitico-disparado` {feitico, origem, direcao, laco: true} abre o laço enquanto o gatilho (ou Espaço) segue apertado;
//   `feitico-solto` {feitico, posicao, velocidade} fecha o laço do Wingardium com a velocidade da ponta no mundo
//   (m/s, ou null no modo de mesa); no Accio, a soltura não fecha o laço;
//   `feitico-conjuracao` {feitico, tipo, fator, momento} informa se a conjuração é simples ou completa.
// Wingardium prende o objeto mais próximo da mira, que segue a ponta e sai com a velocidade da soltura.
// Accio laça um objeto ou o boneco e exige a puxada, com o gatilho segurado ou já solto, até 3 s após o laço:
// um puxão da ponta para trás, para baixo ou em direção ao corpo. Enquanto espera, o laço pulsa ("puxe agora").
// O boneco para a 1,6–2,0 m do jogador (face mais próxima da caixa delimitadora a 1,6 m), com o centro do
// alvo na altura do peito; os objetos param a 0,8 m. A confirmação da voz promove qualquer laço aberto do mesmo feitiço.
// Além do #training-dummy, o Accio laça qualquer elemento com a classe `alvo-accio` (por exemplo, o espantalho da
// prova de combos). Nos eventos, `alvo` é 'boneco' para o boneco de treino e o id do elemento nos demais; `alvoEl`
// leva o elemento laçado. `accio-puxada` é emitido no próprio elemento.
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
      limiarPuxada: {default: 0.7},     // m/s da ponta para trás, para baixo ou em direção ao corpo
      tempoPuxada: {default: 3000},     // ms sem puxada até desfazer o laço
      distanciaChegada: {default: 0.8}, // m diante da cabeça (objetos)
      chegadaBoneco: {default: 1.6},    // m da cabeça à face mais próxima do boneco
      chegadaBonecoMaxima: {default: 2.0}, // m da cabeça ao centro do boneco, no máximo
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
      this.corpo = new THREE.Vector3();
      this.caixa = new THREE.Box3();
      this.tip = this.el.querySelector('#wand-tip');
      this.head = this.el.querySelector('#head');
      this.rig = this.el.querySelector('#player-rig');
      this.rigQuat = new THREE.Quaternion();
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
      this.el.emit('laco-promovido', {feitico, alvo: this.nomeAlvo(laco), alvoEl: laco.boneco || laco.objeto.el}, false);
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
      if (incluirBoneco) {
        const bonecos = [this.boneco, ...this.el.querySelectorAll('.alvo-accio')].filter(el => el && el.object3D?.visible !== false);
        for (const boneco of new Set(bonecos)) {
          boneco.object3D.getWorldPosition(this.tmp);
          this.tmp.y += 1.2;
          const c = this.tmp.sub(origem);
          const d = c.length();
          const cos = d > 0 ? c.dot(direcao) / d : -1;
          if (d <= alcance && cos > melhorCos) {
            melhorCos = cos;
            melhor = {boneco, distancia: d};
          }
        }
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
        this.el.emit('laco-falhou', {feitico, motivo: 'sem-alvo', disparo: detail.disparo ?? null}, false);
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
      this.el.emit('laco-preso', {feitico, conjuracao, alvo: this.nomeAlvo(alvo), alvoEl: alvo.boneco || alvo.objeto.el,
        disparo: this.laco.disparo}, false);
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
          // Em VR, o giro do pulso movimenta o objeto levitado mais do que a ponta da varinha: combina
          // com a velocidade do próprio objeto levitado para o arremesso acompanhar a força real do gesto.
          if (this.el.renderer?.xr.isPresenting && laco.objeto.velocidade) {
            const vObjeto = laco.objeto.velocidade.clone().multiplyScalar(completa ? 1.15 : 0.95);
            if (vObjeto.lengthSq() > v.lengthSq()) v.copy(vObjeto);
          }
        }
        if (v.length() > this.data.velocidadeMaxima) v.setLength(this.data.velocidadeMaxima);
        laco.objeto.arremessar(v, {conjuracao: laco.conjuracao});
        this.el.emit('laco-arremesso', {objeto: laco.objeto.tipo, objetoEl: laco.objeto.el, disparo: laco.disparo,
          velocidade: v.length(), conjuracao: laco.conjuracao}, false);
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
      this.fio.material.opacity = 0.9;
    },

    // Velocidade da ponta em m/s nos últimos ~100 ms, medida no referencial do jogador (rig) e expressa
    // em direções do mundo: andar ou girar com a mão parada não conta como gesto.
    velocidadePonta(agora) {
      const rig = this.rig?.object3D;
      rig?.updateWorldMatrix(true, false);
      const local = rig ? rig.worldToLocal(this.ponta.clone()) : this.ponta.clone();
      this.historico.push({t: agora, p: local});
      while (this.historico.length > 2 && agora - this.historico[0].t > 100) this.historico.shift();
      const primeiro = this.historico[0];
      const dt = (agora - primeiro.t) / 1000;
      if (dt <= 0.02) return new THREE.Vector3();
      const v = local.clone().sub(primeiro.p).divideScalar(dt);
      return rig ? v.applyQuaternion(rig.getWorldQuaternion(this.rigQuat)) : v;
    },

    // 'boneco' para o boneco de treino; id (ou 'alvo') para outro alvo do Accio; tipo para os objetos.
    nomeAlvo(laco) {
      if (!laco.boneco) return laco.objeto.tipo;
      return laco.boneco === this.boneco ? 'boneco' : (laco.boneco.id || 'alvo');
    },

    destinoAccio(boneco = null) {
      this.head.object3D.getWorldPosition(this.cabeca);
      const peito = this.cabeca.y - 0.35;
      if (boneco) return this.destinoBoneco(peito, boneco);
      this.head.object3D.getWorldDirection(this.tmp);
      this.tmp.set(-this.tmp.x, 0, -this.tmp.z);
      if (this.tmp.lengthSq() < 1e-6) this.tmp.set(0, 0, -1);
      this.tmp.normalize();
      return this.cabeca.clone().addScaledVector(this.tmp, this.data.distanciaChegada).setY(peito);
    },

    // O boneco (1,75 m com poste e base) vem pela linha entre ele e o jogador e para com a face mais
    // próxima da caixa delimitadora a `chegadaBoneco` da cabeça, sem passar de `chegadaBonecoMaxima`
    // nem se afastar de onde já está. O destino é o centro do alvo, na altura do peito do jogador.
    destinoBoneco(peito, boneco = this.boneco) {
      const objeto = boneco.object3D;
      objeto.updateWorldMatrix(true, true);
      // Só o modelo entra na caixa: barra de vida e efeitos presos ao boneco a inflariam.
      this.caixa.setFromObject(boneco.getObject3D('mesh') || objeto);
      const centro = objeto.getWorldPosition(new THREE.Vector3());
      const direcao = this.tmp.set(centro.x - this.cabeca.x, 0, centro.z - this.cabeca.z);
      const atual = direcao.length();
      if (atual < 1e-3) direcao.set(0, 0, -1); else direcao.divideScalar(atual);
      const meia = this.caixa.isEmpty() ? 0.3 : Math.abs(direcao.x) * (this.caixa.max.x - this.caixa.min.x) / 2 +
        Math.abs(direcao.z) * (this.caixa.max.z - this.caixa.min.z) / 2;
      const distancia = Math.min(this.data.chegadaBoneco + meia, this.data.chegadaBonecoMaxima, Math.max(atual, 0.01));
      return this.cabeca.clone().addScaledVector(direcao, distancia).setY(peito);
    },

    // Maior componente da velocidade da ponta entre as direções aceitas como puxada: em direção à cabeça,
    // em direção ao peito, para trás (do alvo ao jogador, no plano) e para baixo.
    forcaPuxada(v, destino) {
      this.head.object3D.getWorldPosition(this.cabeca);
      const paraCabeca = this.tmp.copy(this.cabeca).sub(this.ponta).normalize();
      let forca = v.dot(paraCabeca);
      const paraPeito = this.corpo.copy(this.cabeca).setY(this.cabeca.y - 0.35).sub(this.ponta).normalize();
      forca = Math.max(forca, v.dot(paraPeito), -v.y);
      const tras = this.tmp.set(this.cabeca.x - destino.x, 0, this.cabeca.z - destino.z);
      if (tras.lengthSq() > 1e-6) forca = Math.max(forca, v.dot(tras.normalize()));
      return forca;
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
      // Accio: espera a puxada por até 3 s, com o laço pulsando.
      const destino = laco.boneco ? laco.boneco.object3D.getWorldPosition(new THREE.Vector3()).setY(1.2)
        : laco.objeto.centro(new THREE.Vector3());
      this.atualizarFio(destino, COR[ACCIO], completa, time);
      const v = this.velocidadePonta(agora);
      laco.aguardandoPuxada = !laco.aguardandoVoz;
      // Sinal de "puxe agora": o fio pisca enquanto a puxada é aguardada.
      if (laco.aguardandoPuxada) this.fio.material.opacity = 0.55 + 0.45 * Math.abs(Math.sin(time / 140));
      if (laco.aguardandoVoz) {
        // Alvo entre 8 e 14 m na simples: sem confirmação dentro da janela, o laço se desfaz.
        if (agora - laco.inicio > this.data.janelaVoz) {
          this.el.emit('laco-falhou', {feitico: ACCIO, motivo: 'alcance', disparo: laco.disparo}, false);
          this.desfazer();
        }
        return;
      }
      laco.forca = this.forcaPuxada(v, destino);
      const mesa = !this.el.renderer?.xr.isPresenting && this.data.puxadaAutomaticaMesa;
      const puxou = laco.forca > this.data.limiarPuxada || (mesa && agora - laco.inicio > 250);
      if (puxou) {
        const alvo = this.destinoAccio(laco.boneco || null);
        if (laco.boneco) {
          laco.boneco.emit('accio-puxada', {conjuracao: laco.conjuracao, destino: {x: alvo.x, y: alvo.y, z: alvo.z},
            disparo: laco.disparo}, true);
        } else {
          laco.objeto.puxar(alvo, {conjuracao: laco.conjuracao});
        }
        this.el.emit('laco-puxada', {alvo: this.nomeAlvo(laco), alvoEl: laco.boneco || laco.objeto.el,
          disparo: laco.disparo, conjuracao: laco.conjuracao,
          forca: laco.forca, destino: {x: alvo.x, y: alvo.y, z: alvo.z}}, false);
        this.laco = null;
        this.fio.visible = false;
        this.fio.material.opacity = 0.9;
      } else if (agora - laco.inicio > this.data.tempoPuxada) {
        this.el.emit('laco-falhou', {feitico: ACCIO, motivo: 'sem-puxada', disparo: laco.disparo}, false);
        this.desfazer();
      }
    }
  });
})();
