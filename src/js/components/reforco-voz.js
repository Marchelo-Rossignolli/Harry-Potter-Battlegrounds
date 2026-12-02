/* global AFRAME, THREE */
/**
 * Conjuração simples ou completa e retorno da voz.
 *
 * Cada disparo é uma conjuração simples (só o gesto) ou completa (gesto e voz
 * confirmada). A voz nunca impede o feitiço: sem confirmação, sai a simples.
 *
 * Contrato com os demais componentes:
 * - evento `feitico-conjuracao` na cena {feitico, disparo, tipo: 'simples' | 'completa', fator, momento},
 *   emitido no disparo (`momento: 'disparo'`) e de novo quando uma confirmação tardia,
 *   dentro de `janela` segundos após o disparo, promove o feitiço lançado
 *   (`momento: 'voz'`). `disparo` é o identificador do `feitico-disparado` a que a
 *   conjuração se refere: a promoção vale só para o efeito, o acerto ou a área desse disparo;
 * - cada efeito ativo de `efeitos-feiticos` (projétil ou feixe) recebe `conjuracao` e `fator`;
 * - `feitico-acerto` recebe `conjuracao`, `fator`, `voz` e, se faltar, `disparo` antes de o alvo reagir.
 * O fator é 0,5 na simples e 1 na completa; quem aplica o dano é o alvo.
 *
 * Visual: a simples encolhe o projétil ou afina o feixe (`escalaSimples`); a completa
 * acende um anel dourado na ponta da varinha e amplia o efeito (`escalaCompleta`).
 */
(() => {
  const ICONES = {
    ouvindo: 'assets/textures/voz/voz-ouvindo.png',
    confirmado: 'assets/textures/voz/voz-confirmado.png',
    indisponivel: 'assets/textures/voz/voz-indisponivel.png'
  };

  AFRAME.registerComponent('reforco-voz', {
    schema: {
      anel: {default: true},
      cor: {type: 'color', default: '#ffd76a'},
      escalaSimples: {default: 0.8},
      escalaCompleta: {default: 1.15},
      fatorSimples: {default: 0.5},
      fatorCompleta: {default: 1},
      // Intervalo após o disparo em que a confirmação ainda promove o feitiço lançado.
      janela: {default: 1.6},
      icone: {type: 'selector', default: '#voz-icone'},
      ponta: {type: 'selector', default: '#wand-tip'}
    },

    init() {
      this.pendente = null;
      // Último disparo de cada feitiço: {tempo, tipo}.
      this.disparos = {};
      this.aneis = [];
      this.posicao = new THREE.Vector3();
      this.quaternion = new THREE.Quaternion();
      this.geometria = new THREE.RingGeometry(0.8, 1, 32);
      this.onEstado = event => this.mostrarEstado(event.detail.estado);
      this.onVoz = event => this.confirmar(event.detail);
      // O disparo é visto antes (captura) e depois do `efeitos-feiticos`: antes,
      // fixa o tipo deste disparo; depois, marca o efeito que ele criou.
      this.onDisparoInicio = event => this.iniciarDisparo(event.detail);
      this.onDisparoFim = event => this.concluirDisparo(event.detail);
      this.onCancelado = () => { this.pendente = null; };
      this.onAcerto = event => this.marcarAcerto(event);
      this.el.addEventListener('voz-estado', this.onEstado);
      this.el.addEventListener('feitico-voz', this.onVoz);
      this.el.addEventListener('feitico-disparado', this.onDisparoInicio, true);
      this.el.addEventListener('feitico-disparado', this.onDisparoFim);
      this.el.addEventListener('feitico-cancelado', this.onCancelado);
      this.el.addEventListener('feitico-falhou', this.onCancelado);
      // Fase de captura: os valores chegam ao alvo antes de ele reagir ao acerto.
      this.el.addEventListener('feitico-acerto', this.onAcerto, true);
      this.mostrarEstado(this.el.components['comando-voz']?.estado || 'inativo');
    },

    remove() {
      this.el.removeEventListener('voz-estado', this.onEstado);
      this.el.removeEventListener('feitico-voz', this.onVoz);
      this.el.removeEventListener('feitico-disparado', this.onDisparoInicio, true);
      this.el.removeEventListener('feitico-disparado', this.onDisparoFim);
      this.el.removeEventListener('feitico-cancelado', this.onCancelado);
      this.el.removeEventListener('feitico-falhou', this.onCancelado);
      this.el.removeEventListener('feitico-acerto', this.onAcerto, true);
      this.aneis.forEach(anel => { anel.mesh.parent?.remove(anel.mesh); anel.mesh.material.dispose(); });
      this.geometria.dispose();
    },

    // O ícone acende ("ouvindo") quando o gatilho inicia o traço.
    mostrarEstado(estado) {
      const icone = this.data.icone;
      if (!icone) return;
      const imagem = ICONES[estado];
      icone.object3D.visible = !!imagem;
      if (imagem) icone.setAttribute('material', 'src', imagem);
    },

    fator(tipo) {
      return tipo === 'completa' ? this.data.fatorCompleta : this.data.fatorSimples;
    },

    efeitos() {
      return this.el.components['efeitos-feiticos'] || null;
    },

    ativos() {
      const efeitos = this.efeitos();
      return efeitos ? [...efeitos.activeProjectiles, ...efeitos.activeBeams] : [];
    },

    // Efeito ainda ativo e dentro da janela criado por esse disparo. Sem ID, nenhum efeito
    // é promovido, para não alcançar o projétil de outro disparo do mesmo feitiço.
    lancado(feitico, disparo) {
      if (disparo === undefined || disparo === null) return null;
      return this.ativos()
        .find(item => item.spellKey === feitico && item.disparo === disparo &&
          (item.elapsed || 0) <= this.data.janela) || null;
    },

    confirmar(detalhe) {
      if (!detalhe.confirmado) return;
      if (this.data.anel) this.criarAnel();
      if (!detalhe.depoisDoDisparo) {
        this.pendente = detalhe.feitico;
        return;
      }
      // Confirmação tardia: promove o feitiço lançado, mesmo que o efeito já tenha
      // acertado e sumido; quem recebeu o acerto aplica a diferença pelo evento.
      const disparo = this.disparos[detalhe.feitico];
      if (!disparo || disparo.tipo === 'completa') return;
      if (performance.now() - disparo.tempo > this.data.janela * 1000) return;
      disparo.tipo = 'completa';
      const item = this.lancado(detalhe.feitico, disparo.disparo);
      if (item && item.conjuracao !== 'completa') this.aplicar(item, 'completa');
      this.anunciar(detalhe.feitico, 'completa', 'voz', disparo.disparo);
    },

    iniciarDisparo(detalhe) {
      const feitico = detalhe.feitico;
      const tipo = this.pendente && this.pendente === feitico ? 'completa' : 'simples';
      this.pendente = null;
      const disparo = detalhe.disparo;
      this.disparos[feitico] = {tempo: performance.now(), tipo, disparo};
      // Vale para os acertos emitidos durante o próprio disparo (feixes).
      this.emDisparo = {feitico, tipo, disparo};
      this.anunciar(feitico, tipo, 'disparo', disparo);
    },

    concluirDisparo(detalhe) {
      const atual = this.emDisparo;
      this.emDisparo = null;
      if (!atual || atual.feitico !== detalhe.feitico) return;
      // Disparo sem ID do traçado: vale o ID local que os efeitos atribuíram ao evento.
      atual.disparo ??= detalhe.disparo;
      if (this.disparos[atual.feitico]) this.disparos[atual.feitico].disparo ??= detalhe.disparo;
      // O efeito mais recente ainda sem marca é o criado por este disparo.
      const item = this.ativos().filter(i => i.spellKey === atual.feitico && !i.conjuracao).at(-1);
      if (!item) return;
      item.disparo ??= atual.disparo;
      this.aplicar(item, atual.tipo);
    },

    anunciar(feitico, tipo, momento, disparo) {
      this.el.emit('feitico-conjuracao', {feitico, disparo, tipo, fator: this.fator(tipo), momento}, false);
    },

    aplicar(item, tipo) {
      const anterior = item.conjuracao;
      item.conjuracao = tipo;
      item.fator = this.fator(tipo);
      if (!item.group) return;
      const escalaAnterior = anterior === 'simples' ? this.data.escalaSimples
        : anterior === 'completa' ? this.data.escalaCompleta : 1;
      const escala = (tipo === 'completa' ? this.data.escalaCompleta : this.data.escalaSimples) / escalaAnterior;
      if (escala === 1) return;
      // Feixes mudam de espessura sem mudar o comprimento; projéteis mudam por inteiro.
      if (this.efeitos()?.activeBeams.includes(item)) {
        item.group.scale.x *= escala;
        item.group.scale.y *= escala;
      } else {
        item.group.scale.multiplyScalar(escala);
      }
    },

    marcarAcerto(event) {
      const detalhe = event.detail;
      if (!detalhe?.feitico) return;
      // Um acerto que já traz a conjuração (por exemplo, área gerada por uma
      // promoção tardia) é mantido como veio.
      if (detalhe.conjuracao) {
        detalhe.fator ??= this.fator(detalhe.conjuracao);
        detalhe.voz ??= detalhe.conjuracao === 'completa';
        return;
      }
      let tipo = 'simples';
      if (this.emDisparo?.feitico === detalhe.feitico) {
        // Acerto no próprio disparo (feixe): vale o tipo deste disparo.
        tipo = this.emDisparo.tipo;
        detalhe.disparo ??= this.emDisparo.disparo;
      } else {
        // Projétil: o efeito desse feitiço mais próximo do ponto de acerto.
        const ponto = detalhe.ponto && new THREE.Vector3(detalhe.ponto.x, detalhe.ponto.y, detalhe.ponto.z);
        let melhor = null;
        let menor = Infinity;
        for (const item of this.ativos()) {
          if (item.spellKey !== detalhe.feitico || !item.conjuracao) continue;
          const d = ponto && item.group ? item.group.position.distanceToSquared(ponto) : 0;
          if (d < menor) { menor = d; melhor = item; }
        }
        if (melhor) {
          tipo = melhor.conjuracao;
          detalhe.disparo ??= melhor.disparo;
        }
      }
      detalhe.conjuracao = tipo;
      detalhe.fator = this.fator(tipo);
      detalhe.voz = tipo === 'completa';
    },

    criarAnel() {
      const ponta = this.data.ponta;
      if (!ponta) return;
      ponta.object3D.updateWorldMatrix(true, false);
      ponta.object3D.getWorldPosition(this.posicao);
      ponta.object3D.getWorldQuaternion(this.quaternion);
      const material = new THREE.MeshBasicMaterial({
        color: this.data.cor, transparent: true, opacity: 0.85, depthWrite: false,
        blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false
      });
      const mesh = new THREE.Mesh(this.geometria, material);
      mesh.position.copy(this.posicao);
      mesh.quaternion.copy(this.quaternion);
      mesh.scale.setScalar(0.03);
      this.el.object3D.add(mesh);
      this.aneis.push({mesh, idade: 0});
    },

    tick(time, delta) {
      if (!this.aneis.length) return;
      const dt = Math.min(delta, 50) / 1000;
      this.aneis = this.aneis.filter(anel => {
        anel.idade += dt;
        const t = anel.idade / 0.35;
        if (t >= 1) {
          anel.mesh.parent?.remove(anel.mesh);
          anel.mesh.material.dispose();
          return false;
        }
        anel.mesh.scale.setScalar(0.03 + 0.12 * t);
        anel.mesh.material.opacity = 0.85 * (1 - t);
        return true;
      });
    }
  });
})();
