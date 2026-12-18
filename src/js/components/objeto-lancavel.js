// Objeto lançável da arena (caixote, barril ou balde) com física cinemática própria:
// gravidade, piso, quique amortecido, limites do pátio, balizas e boneco.
// Contrato público:
//   raio, estado ('livre' | 'levitando' | 'puxando'), vida, vidaMaxima, tipo, pesado;
//   levitar({conjuracao}), definirAlvo(vec3), arremessar(velocidade, {conjuracao}),
//   puxar(destino, {conjuracao}), balancar(), soltar(), receberDano(n).
// Eventos ouvidos no próprio elemento: `feitico-acerto` (dano imediato, impulso e Levioso)
// e `feitico-dano` (dano contínuo). Solto ou arremessado pelo Wingardium, quebra ao tocar um boneco em
// qualquer velocidade e emite `objeto-impacto` nele; levitado, não entra no volume dos bonecos.
// PROVISÓRIO: Glacius congela o objeto no lugar por 3 s (simples) ou 5 s (completa), com
// `objeto-congelado` {objeto, duracao, conjuracao, disparo} e `objeto-descongelado`. A voz confirmada
// depois do acerto (`feitico-conjuracao` na cena, com o ID do mesmo disparo) leva o gelo a 5 s contados
// do impacto. Depulso quebra o gelo na hora e arremessa o objeto para longe do jogador, mesmo quando
// flutua depois do Accio ou do Levioso. Nenhum dos dois causa dano.
(() => {
  const TIPOS = {
    caixote: {vida: 40, raio: 0.34, colisao: 0.24, altura: 0.48, pesado: false, cores: [0x764e2e, 0xd3ac69, 0x2f363a]},
    barril: {vida: 60, raio: 0.23, colisao: 0.23, altura: 0.68, pesado: true, cores: [0x764e2e, 0x2f363a, 0xd3ac69]},
    balde: {vida: 20, raio: 0.16, colisao: 0.16, altura: 0.32, pesado: false, cores: [0x764e2e, 0xd3ac69]},
    bola: {vida: 1, raio: 0.12, colisao: 0.12, altura: 0.24, pesado: false, cores: [0xd96b27, 0x262220]}
  };
  const GRAVIDADE = 9.81;
  const LIMITE_PUXADA_MS = 2000;
  const PISO = {minX: -8, maxX: 8, minZ: -11.9, maxZ: 6.7};
  const BALIZAS = [{x: -1.5, z: -4, r: 0.12, h: 1.32}, {x: 1.5, z: -4, r: 0.12, h: 1.32}];
  // `h` cobre o topo dos dois modelos (1,78 m). `rLaco` inclui parte dos braços: barra o objeto levitado
  // e, com `folga`, define o contato do objeto solto pelo Wingardium, mesmo encostado.
  const BONECO = {r: 0.3, h: 1.8, rLaco: 0.38, folga: 0.06};
  const REBOTE = {simples: 12, completa: 24};
  const RETORNO_MS = 10000;
  // Dano imediato provisório até a tabela comum do boneco existir no código (mesma forma de retorno).
  const DANO_LOCAL = {
    expelliarmus: [10, 20], confringo: [13, 25], bombarda: [18, 35], diffindo: [23, 45], crucio: [0, 0]
  };
  const IMPULSO = {expelliarmus: 2.5, bombarda: 3.5, confringo: 2, diffindo: 1};
  // PROVISÓRIO: impulso do Depulso (m/s) e tempo do Glacius (ms) por conjuração.
  const DEPULSO = {simples: 5, completa: 7.5};
  const GLACIUS_MS = {simples: 3000, completa: 5000};
  // Janela da promoção tardia pela voz, a mesma do boneco (alvo-boneco.janelaPromocao).
  const PROMOCAO_MS = 2000;

  const chave = nome => String(nome || '').trim().toLowerCase().replace(/[\s_]+/g, '-');
  const tipoConjuracao = c => (c?.tipo || c) === 'completa' ? 'completa' : 'simples';

  function danoImediato(feitico, conjuracao) {
    const tabela = AFRAME.components['alvo-boneco']?.dano;
    if (typeof tabela === 'function') return tabela(feitico, conjuracao)?.imediato || 0;
    const linha = DANO_LOCAL[feitico];
    return linha ? linha[conjuracao === 'completa' ? 1 : 0] : 0;
  }

  AFRAME.registerComponent('objeto-lancavel', {
    schema: {
      tipo: {default: 'caixote', oneOf: Object.keys(TIPOS)},
      modelo: {default: ''},
      indestrutivel: {default: false},
      semDano: {default: false},
      colidirJogador: {default: false},
      restituicaoPiso: {default: 0.35}
    },

    init() {
      const t = TIPOS[this.data.tipo];
      this.tipo = this.data.tipo;
      this.raio = t.raio;
      this.colisao = t.colisao;
      this.altura = t.altura;
      this.pesado = t.pesado;
      this.vidaMaxima = t.vida;
      this.vida = t.vida;
      this.estado = 'livre';
      this.quebrado = false;
      this.velocidade = new THREE.Vector3();
      this.alvo = new THREE.Vector3();
      this.emVoo = false;
      this.armado = false;   // solto pelo Wingardium: quebra ao tocar um boneco, em qualquer velocidade
      this.parado = true;
      this.conjuracaoVoo = 'simples';
      this.leviosoAte = 0;
      this.flutuarAte = 0;
      this.congeladoAte = 0;
      this.balanco = null;
      this.lascas = [];
      this.origem = this.el.object3D.position.clone();
      this.rotacaoOrigem = this.el.object3D.rotation.y;
      this.boneco = this.el.sceneEl.querySelector('#training-dummy');
      this.tmp = new THREE.Vector3();
      this.colisoresExtras = [];
      this.velocidadeAngular = new THREE.Vector3();
      this.pivoteVisual = null;
      this.tmpEixo = new THREE.Vector3();
      this.tmpQuat = new THREE.Quaternion();
      this.tmpVelZero = new THREE.Vector3();
      this.tmpAntesPuxada = new THREE.Vector3();
      this.tmpDesvio = new THREE.Vector3();
      this.ultimoQuiqueMs = 0;
      this.el.classList.add('objeto-lancavel', 'alvo-feitico', 'obstaculo-feitico');
      if (this.data.modelo) {
        this.el.setAttribute('gltf-model', this.data.modelo);
      } else if (!this.el.getAttribute('gltf-model')) {
        this.criarPrimitiva(t);
      }
      this.onAcerto = this.onAcerto.bind(this);
      this.onDano = event => this.receberDano(event.detail?.dano || 0);
      this.onConjuracao = this.onConjuracao.bind(this);
    },

    // Substituto com as medidas do colisor enquanto o modelo não estiver disponível.
    criarPrimitiva(t) {
      const geometria = this.tipo === 'caixote'
        ? new THREE.BoxGeometry(t.altura, t.altura, t.altura)
        : this.tipo === 'bola'
          ? new THREE.SphereGeometry(t.colisao, 18, 14)
          : new THREE.CylinderGeometry(t.colisao, t.colisao, t.altura, 20);
      if (this.tipo !== 'bola') geometria.translate(0, t.altura / 2, 0);
      const malha = new THREE.Mesh(geometria, new THREE.MeshStandardMaterial({color: t.cores[0], roughness: 0.8}));
      if (this.tipo === 'bola') malha.position.y = t.altura / 2;
      this.el.setObject3D('mesh', malha);
    },

    adicionarColisor(fn) {
      if (typeof fn === 'function' && !this.colisoresExtras.includes(fn)) this.colisoresExtras.push(fn);
    },

    removerColisor(fn) {
      const i = this.colisoresExtras.indexOf(fn);
      if (i >= 0) this.colisoresExtras.splice(i, 1);
    },

    emitirQuique(velocidade) {
      const agora = performance.now();
      if (agora - this.ultimoQuiqueMs < 85) return;
      this.ultimoQuiqueMs = agora;
      this.el.emit('objeto-quique', {objeto: this.tipo, velocidade}, true);
    },

    sincronizarRotacaoBola(dt) {
      if (this.tipo !== 'bola') return;
      const w = this.velocidadeAngular;
      const rapidez = w.length();
      if (rapidez <= 1e-4) return;
      this.tmpEixo.copy(w).divideScalar(rapidez);
      this.tmpQuat.setFromAxisAngle(this.tmpEixo, rapidez * dt);
      const malha = this.el.getObject3D('mesh');
      if (malha) malha.quaternion.premultiply(this.tmpQuat);
      if (this.pivoteVisual) this.pivoteVisual.quaternion.premultiply(this.tmpQuat);
    },

    play() {
      this.el.addEventListener('feitico-acerto', this.onAcerto);
      this.el.addEventListener('feitico-dano', this.onDano);
      this.el.sceneEl.addEventListener('feitico-conjuracao', this.onConjuracao);
    },

    pause() {
      this.el.removeEventListener('feitico-acerto', this.onAcerto);
      this.el.removeEventListener('feitico-dano', this.onDano);
      this.el.sceneEl.removeEventListener('feitico-conjuracao', this.onConjuracao);
    },

    remove() {
      this.limparLascas();
      if (this.gelo) {
        this.gelo.removeFromParent();
        this.gelo.geometry.dispose();
        this.gelo.material.dispose();
      }
      clearTimeout(this.retorno);
    },

    centro(alvo = new THREE.Vector3()) {
      this.el.object3D.getWorldPosition(alvo);
      alvo.y += this.altura / 2;
      return alvo;
    },

    onAcerto(event) {
      if (this.quebrado) return;
      const d = event.detail || {};
      const feitico = chave(d.feitico);
      const conjuracao = tipoConjuracao(d.conjuracao);
      if (feitico === 'levioso') {
        this.levitarLevioso(conjuracao);
        return;
      }
      if (feitico === 'glacius') {
        this.congelar(conjuracao, d.disparo ?? null);
        return;
      }
      if (feitico === 'depulso') {
        this.repelir(d.direcao, conjuracao);
        return;
      }
      const forca = IMPULSO[feitico];
      if (forca && this.estado === 'livre') {
        const dir = d.direcao ? this.tmp.set(d.direcao.x, 0, d.direcao.z) : this.tmp.set(0, 0, -1);
        if (dir.lengthSq() > 1e-6) dir.normalize();
        const escala = (this.pesado ? 0.5 : 1) * (conjuracao === 'completa' ? 1.4 : 1);
        this.velocidade.addScaledVector(dir, forca * escala);
        this.velocidade.y += forca * 0.5 * escala;
        this.parado = false;
      }
      this.receberDano(danoImediato(feitico, conjuracao));
    },

    // Levioso: sobe até 1,0–1,5 m e flutua por 2 s (simples) ou 4 s (completa), depois cai.
    levitarLevioso(conjuracao) {
      if (this.estado !== 'livre') return;
      this.leviosoAte = performance.now() + (conjuracao === 'completa' ? 4000 : 2000);
      this.alturaLevioso = conjuracao === 'completa' ? 1.5 : 1.0;
      this.emVoo = false;
      this.armado = false;
      this.parado = false;
    },

    // PROVISÓRIO (Glacius): para no lugar, inclusive no ar; o tempo de um novo Glacius não encurta o atual.
    // `inicio` é o instante do impacto; na promoção, o gelo conta a partir dele.
    congelar(conjuracao, disparo = null, inicio = performance.now()) {
      const duracao = GLACIUS_MS[conjuracao];
      const fim = inicio + duracao;
      if (fim <= performance.now()) return;
      this.congeladoAte = Math.max(this.congeladoAte, fim);
      if (conjuracao === 'simples' && disparo != null) {
        this.glaciusSimples = {disparo, inicio};
      } else if (this.glaciusSimples?.disparo === disparo) {
        this.glaciusSimples = null;
      }
      this.mostrarGelo(true);
      this.el.emit('objeto-congelado', {objeto: this.tipo, duracao: duracao / 1000, conjuracao, disparo}, true);
    },

    // Voz confirmada depois do acerto: só o Glacius simples do mesmo disparo passa à completa.
    onConjuracao(event) {
      const d = event.detail || {};
      if (d.momento !== 'voz' || d.tipo !== 'completa' || chave(d.feitico) !== 'glacius') return;
      const registro = this.glaciusSimples;
      if (!registro || this.quebrado) return;
      const efeitos = this.el.sceneEl.components['efeitos-feiticos'];
      const disparo = d.disparo ?? efeitos?.disparoPromovido?.('glacius', d) ?? null;
      if (disparo !== registro.disparo || performance.now() - registro.inicio > PROMOCAO_MS) return;
      this.glaciusSimples = null;
      this.congelar('completa', disparo, registro.inicio);
    },

    descongelar() {
      if (!this.congeladoAte) return;
      this.congeladoAte = 0;
      this.glaciusSimples = null;
      this.mostrarGelo(false);
      this.el.emit('objeto-descongelado', {objeto: this.tipo}, true);
    },

    mostrarGelo(visivel) {
      if (!this.gelo && visivel) {
        const lado = this.colisao * 2 + 0.06;
        const geometria = new THREE.BoxGeometry(lado, this.altura + 0.06, lado);
        geometria.translate(0, this.altura / 2, 0);
        this.gelo = new THREE.Mesh(geometria, new THREE.MeshBasicMaterial({
          color: '#bfefff', transparent: true, opacity: 0.4, depthWrite: false
        }));
        this.gelo.name = 'spell-ignore-raycast';
        this.el.object3D.add(this.gelo);
      }
      if (this.gelo) this.gelo.visible = visivel;
    },

    // PROVISÓRIO (Depulso): quebra o gelo na hora e dá um impulso horizontal forte no sentido do
    // feitiço, com leve subida. Solta o objeto que flutua depois do Accio ou do Levioso; o laço
    // segurado não é desfeito.
    repelir(direcao, conjuracao) {
      this.descongelar();
      if (this.estado === 'levitando') return;
      if (this.estado === 'puxando') this.soltar();
      this.leviosoAte = 0;
      const dir = direcao ? this.tmp.set(direcao.x, 0, direcao.z) : this.tmp.set(0, 0, -1);
      if (dir.lengthSq() < 1e-6) dir.set(0, 0, -1);
      dir.normalize();
      const forca = DEPULSO[conjuracao] * (this.pesado ? 0.6 : 1);
      this.velocidade.copy(dir).multiplyScalar(forca);
      this.velocidade.y = forca * 0.3;
      this.emVoo = false;
      this.armado = false;
      this.parado = false;
    },

    receberDano(dano) {
      if (this.data.indestrutivel || this.quebrado || !(dano > 0)) return;
      this.vida = Math.max(0, this.vida - dano);
      this.el.emit('objeto-dano', {objeto: this.tipo, dano, vida: this.vida}, true);
      if (this.vida === 0) this.quebrar();
    },

    levitar({conjuracao} = {}) {
      if (this.quebrado) return false;
      this.estado = 'levitando';
      this.armado = false;
      this.conjuracaoVoo = tipoConjuracao(conjuracao);
      this.leviosoAte = 0;
      this.flutuarAte = 0;
      this.balanco = null;
      this.velocidade.set(0, 0, 0);
      this.centro(this.alvo);
      this.parado = false;
      return true;
    },

    // Posição desejada do centro do objeto enquanto levitado ou puxado.
    definirAlvo(ponto) {
      this.alvo.copy(ponto);
    },

    arremessar(velocidade, {conjuracao} = {}) {
      if (this.quebrado) return;
      this.estado = 'livre';
      this.conjuracaoVoo = tipoConjuracao(conjuracao);
      this.velocidade.set(velocidade.x, velocidade.y, velocidade.z);
      if (this.tipo === 'bola') {
        const vh = Math.hypot(this.velocidade.x, this.velocidade.z);
        if (vh > 0.5) {
          // Efeito de giro para trás (backspin) natural ao arremessar a bola de basquete.
          const spin = Math.min(18, vh * 0.45 / this.colisao);
          this.velocidadeAngular.set(-this.velocidade.z / vh * spin, 0, this.velocidade.x / vh * spin);
        } else {
          this.velocidadeAngular.set(0, 0, 0);
        }
      }
      this.emVoo = this.velocidade.length() > 1.5;
      this.armado = true;
      this.flutuarAte = 0;
      this.parado = false;
    },

    soltar() {
      if (this.quebrado) return;
      this.armado = this.estado === 'levitando';
      this.estado = 'livre';
      this.flutuarAte = 0;
      this.emVoo = false;
      this.parado = false;
    },

    // Accio: desloca o centro até `destino` na velocidade da conjuração e depois flutua por 6 s.
    puxar(destino, {conjuracao} = {}) {
      if (this.quebrado) return false;
      this.estado = 'puxando';
      this.armado = false;
      this.conjuracaoVoo = tipoConjuracao(conjuracao);
      this.velocidadePuxada = this.conjuracaoVoo === 'completa' ? 9 : 6;
      this.alvo.copy(destino);
      this.puxadaAte = performance.now() + LIMITE_PUXADA_MS;
      this.flutuarAte = 0;
      this.leviosoAte = 0;
      this.velocidade.set(0, 0, 0);
      this.parado = false;
      return true;
    },

    // Wingardium simples no barril: inclinação de até ±10° por 0,4 s, sem sair do chão.
    balancar() {
      if (this.quebrado) return;
      this.balanco = {inicio: performance.now(), duracao: 400, amplitude: THREE.MathUtils.degToRad(10)};
    },

    quebrar() {
      if (this.data.indestrutivel || this.quebrado) return;
      const centro = this.centro();
      this.quebrado = true;
      this.estado = 'livre';
      this.emVoo = false;
      this.armado = false;
      this.velocidade.set(0, 0, 0);
      this.descongelar();
      this.el.object3D.visible = false;
      this.el.classList.remove('alvo-feitico', 'obstaculo-feitico');
      this.criarLascas(centro);
      this.el.emit('objeto-quebrado', {objeto: this.tipo}, true);
      clearTimeout(this.retorno);
      this.retorno = setTimeout(() => this.restaurar(), RETORNO_MS);
    },

    restaurar() {
      const o = this.el.object3D;
      o.position.copy(this.origem);
      o.rotation.set(0, this.rotacaoOrigem, 0);
      o.visible = true;
      this.vida = this.vidaMaxima;
      this.quebrado = false;
      this.parado = true;
      this.estado = 'livre';
      this.el.classList.add('alvo-feitico', 'obstaculo-feitico');
      this.el.emit('objeto-restaurado', {objeto: this.tipo}, true);
    },

    criarLascas(centro) {
      const cores = TIPOS[this.tipo].cores;
      const total = 6 + Math.floor(Math.random() * 5);
      const raiz = this.el.sceneEl.object3D;
      for (let i = 0; i < total; i++) {
        const lado = this.altura * (0.12 + Math.random() * 0.14);
        const material = new THREE.MeshStandardMaterial({color: cores[i % cores.length], transparent: true, roughness: 0.85});
        const malha = new THREE.Mesh(new THREE.BoxGeometry(lado, lado * 0.4, lado * 1.6), material);
        malha.name = 'spell-ignore-raycast';
        malha.position.copy(centro);
        const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8 + 0.4, Math.random() - 0.5).normalize()
          .multiplyScalar(1.5 + Math.random() * 2);
        const giro = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(14);
        raiz.add(malha);
        this.lascas.push({malha, v, giro, idade: 0});
      }
    },

    limparLascas() {
      for (const l of this.lascas) {
        l.malha.removeFromParent();
        l.malha.geometry.dispose();
        l.malha.material.dispose();
      }
      this.lascas = [];
    },

    tick(time, delta) {
      const dt = Math.min(delta || 0, 50) / 1000;
      if (!dt) return;
      if (this.lascas.length) this.animarLascas(dt);
      if (this.quebrado) return;
      if (this.congeladoAte) {
        if (performance.now() < this.congeladoAte) return;
        this.descongelar();
      }
      const o = this.el.object3D;
      if (this.balanco) {
        const p = (performance.now() - this.balanco.inicio) / this.balanco.duracao;
        if (p >= 1) {
          o.rotation.z = 0;
          this.balanco = null;
        } else {
          o.rotation.z = this.balanco.amplitude * Math.sin(p * Math.PI * 3) * (1 - 0.3 * p);
        }
      }
      if (this.estado === 'levitando') return this.seguirAlvo(dt, 14);
      if (this.estado === 'puxando') return this.tickPuxada(dt);
      if (this.leviosoAte) return this.tickLevioso(dt);
      if (this.parado) return;
      this.integrar(dt);
    },

    // Mola criticamente amortecida até o alvo; a velocidade resultante é preservada para o arremesso.
    seguirAlvo(dt, rigidez) {
      const centro = this.centro(this.tmp);
      const k = 1 - Math.exp(-rigidez * dt);
      const dx = (this.alvo.x - centro.x) * k;
      const dy = (this.alvo.y - centro.y) * k;
      const dz = (this.alvo.z - centro.z) * k;
      this.velocidade.set(dx / dt, dy / dt, dz / dt);
      const o = this.el.object3D;
      // Subpassos curtos para não atravessar bonecos nem a estrutura fina da cesta (tabela/aro/poste).
      const passoMax = this.colisoresExtras.length ? 0.035 : 0.1;
      const passos = Math.min(32, Math.max(1, Math.ceil(Math.hypot(dx, dy, dz) / passoMax)));
      const sdt = dt / passos;
      const bonecos = this.bonecos();
      for (let i = 0; i < passos; i++) {
        const yAntes = o.position.y;
        o.position.x += dx / passos;
        o.position.y = Math.max(0, yAntes + dy / passos);
        o.position.z += dz / passos;
        this.limitar(o.position);
        if (this.data.colidirJogador) this.colidirComJogador(o.position, this.velocidade, 0);
        for (const boneco of bonecos) this.barrarNoBoneco(o.position, yAntes, boneco);
        for (const colisor of this.colisoresExtras) colisor(o.position, this.velocidade, sdt, 'levitando');
      }
    },

    // Objeto levitado: vindo de cima, apoia no topo do boneco; dos lados, desliza em volta dele.
    barrarNoBoneco(p, yAntes, boneco) {
      boneco.object3D.getWorldPosition(this.tmp);
      const topo = this.tmp.y + BONECO.h;
      const alcance = BONECO.rLaco + this.colisao;
      if (p.y >= topo || p.y + this.altura <= this.tmp.y ||
        Math.hypot(p.x - this.tmp.x, p.z - this.tmp.z) >= alcance) return;
      if (yAntes >= topo) p.y = topo;
      else this.empurrarCirculo(p, this.velocidade, this.tmp.x, this.tmp.z, alcance, Infinity, 0);
    },

    tickPuxada(dt) {
      const o = this.el.object3D;
      const comColisao = this.tipo === 'bola' || this.colisoresExtras.length > 0;
      if (this.flutuarAte) {
        if (performance.now() > this.flutuarAte) {
          this.soltar();
          return;
        }
        const fase = performance.now() / 1000;
        this.tmp.copy(this.alvo);
        this.tmp.y += 0.03 * Math.sin(fase * 2.2);
        this.alvoFlutuacao = this.alvoFlutuacao || new THREE.Vector3();
        this.alvoFlutuacao.copy(this.tmp);
        const centro = this.centro(new THREE.Vector3());
        const deslocFlut = this.alvoFlutuacao.sub(centro).multiplyScalar(1 - Math.exp(-8 * dt));
        if (!comColisao) {
          o.position.add(deslocFlut);
          return;
        }
        const passosFlut = Math.min(32, Math.max(1, Math.ceil(deslocFlut.length() / 0.035)));
        const sdtFlut = dt / passosFlut;
        for (let i = 0; i < passosFlut; i++) {
          o.position.addScaledVector(deslocFlut, 1 / passosFlut);
          o.position.y = Math.max(0, o.position.y);
          this.limitar(o.position);
          this.colidirObstaculos(o.position, this.tmpVelZero.set(0, 0, 0));
          for (const colisor of this.colisoresExtras) colisor(o.position, this.tmpVelZero.set(0, 0, 0), sdtFlut, 'puxando');
        }
        return;
      }
      const centro = this.centro(this.tmp);
      const restante = this.alvo.clone().sub(centro);
      const distancia = restante.length();
      const passo = this.velocidadePuxada * dt;
      if (!comColisao) {
        if (distancia <= passo) {
          o.position.add(restante);
          this.flutuarAte = performance.now() + 6000;
          this.el.emit('objeto-chegou', {objeto: this.tipo}, true);
          return;
        }
        o.position.addScaledVector(restante, passo / distancia);
        return;
      }
      // Puxada com subpassos e colisão contínua: traz a bola à mão sem atravessar tabela, aro, poste ou obstáculos.
      const desloc = Math.min(distancia, passo);
      const passos = Math.min(32, Math.max(1, Math.ceil(desloc / 0.035)));
      const sdt = dt / passos;
      for (let i = 0; i < passos; i++) {
        const cAtual = this.centro(this.tmp);
        restante.copy(this.alvo).sub(cAtual);
        const dRest = restante.length();
        if (dRest <= 1e-4) break;
        const avanco = Math.min(dRest, desloc / passos);
        restante.divideScalar(dRest);
        this.tmpAntesPuxada.copy(o.position);
        o.position.addScaledVector(restante, avanco);
        o.position.y = Math.max(0, o.position.y);
        this.limitar(o.position);
        this.colidirObstaculos(o.position, this.tmpVelZero.set(0, 0, 0));
        for (const colisor of this.colisoresExtras) {
          colisor(o.position, this.tmpVelZero.set(0, 0, 0), sdt, 'puxando');
        }
        // Se um obstáculo (tabela, poste, caixote ou boneco) barrar o avanço direto, desliza
        // continuamente pela tangente da face de colisão até contorná-lo sem atravessar.
        this.tmpDesvio.copy(o.position).sub(this.tmpAntesPuxada);
        const bx = restante.x * avanco - this.tmpDesvio.x;
        const by = restante.y * avanco - this.tmpDesvio.y;
        const bz = restante.z * avanco - this.tmpDesvio.z;
        const bloq = Math.hypot(bx, by, bz);
        if (bloq > avanco * 0.15) {
          // Normal de saída da superfície (oposta ao bloqueio) e tangente horizontal consistente.
          const nx = -bx / bloq;
          const nz = -bz / bloq;
          let tx = nz;
          let tz = -nx;
          const normT = Math.hypot(tx, tz);
          if (normT > 1e-4) {
            tx /= normT;
            tz /= normT;
          } else {
            tx = 1;
            tz = 0;
          }
          // Desfaz eventual deslize de volta sobre a face e segue firme pela tangente de contorno.
          o.position.copy(this.tmpAntesPuxada);
          o.position.x += tx * avanco;
          o.position.z += tz * avanco;
          o.position.y = Math.max(0, o.position.y + THREE.MathUtils.clamp(restante.y, -0.35, 0.35) * avanco);
          this.limitar(o.position);
          this.colidirObstaculos(o.position, this.tmpVelZero.set(0, 0, 0));
          for (const colisor of this.colisoresExtras) {
            colisor(o.position, this.tmpVelZero.set(0, 0, 0), sdt, 'puxando');
          }
        }
      }
      // Critério geométrico fixo (independente de dt / passo do quadro): só chega quando realmente atinge o destino.
      if (this.centro(this.tmp).distanceTo(this.alvo) <= 0.06) {
        this.flutuarAte = performance.now() + 6000;
        this.el.emit('objeto-chegou', {objeto: this.tipo}, true);
      } else if (performance.now() >= this.puxadaAte) {
        // Um destino bloqueado devolve o objeto à física livre.
        this.soltar();
      }
    },

    tickLevioso(dt) {
      const o = this.el.object3D;
      if (performance.now() > this.leviosoAte) {
        this.leviosoAte = 0;
        this.velocidade.set(0, 0, 0);
        this.parado = false;
        return;
      }
      const alvoY = this.alturaLevioso + 0.04 * Math.sin(performance.now() / 300);
      o.position.y += (alvoY - o.position.y) * (1 - Math.exp(-5 * dt));
      o.rotation.y += dt * 0.6;
    },

    integrar(dt) {
      const o = this.el.object3D;
      const p = o.position;
      const v = this.velocidade;
      const bola = this.tipo === 'bola';
      const comSubpassos = bola || this.colisoresExtras.length > 0;
      const desloc = comSubpassos ? v.length() * dt + 0.5 * GRAVIDADE * dt * dt : 0;
      const passos = comSubpassos ? Math.min(32, Math.max(1, Math.ceil(desloc / 0.035))) : 1;
      const sdt = dt / passos;

      for (let s = 0; s < passos; s++) {
        v.y -= GRAVIDADE * sdt;
        p.addScaledVector(v, sdt);
        if (!bola && this.emVoo) o.rotation.y += sdt * 4;
        if (p.y <= 0) {
          p.y = 0;
          // Contato com o piso com velocidade vertical perceptível: quique audível (som-alvos).
          if (v.y < -0.8) this.emitirQuique(-v.y);
          const limiarQuique = bola ? -0.55 : -1.2;
          if (v.y < limiarQuique) {
            v.y = -v.y * this.data.restituicaoPiso;
            if (bola) {
              // Quique de basquete: mantém boa velocidade horizontal e acopla giro ao piso.
              const r = this.colisao;
              const vContX = v.x + this.velocidadeAngular.z * r;
              const vContZ = v.z - this.velocidadeAngular.x * r;
              v.x = v.x * 0.92 - vContX * 0.08;
              v.z = v.z * 0.92 - vContZ * 0.08;
              this.velocidadeAngular.z -= (vContX / r) * 0.22;
              this.velocidadeAngular.x += (vContZ / r) * 0.22;
              this.velocidadeAngular.y *= 0.85;
            } else {
              v.x *= 0.7;
              v.z *= 0.7;
            }
          } else {
            v.y = 0;
          }
          if (v.y === 0) {
            const atrito = Math.max(0, 1 - (bola ? 1.25 : 6) * sdt);
            v.x *= atrito;
            v.z *= atrito;
            if (bola) {
              // Rolamento sem deslize no piso: ω = (vz/R, ωy amortecido, −vx/R).
              this.velocidadeAngular.set(
                v.z / this.colisao,
                this.velocidadeAngular.y * Math.max(0, 1 - 2.5 * sdt),
                -v.x / this.colisao
              );
            }
          }
          this.emVoo = this.emVoo && v.length() > 1.5;
        } else if (bola) {
          this.velocidadeAngular.multiplyScalar(Math.max(0, 1 - 0.15 * sdt));
        }
        this.limitar(p, v);
        this.colidirObstaculos(p, v);
        for (const colisor of this.colisoresExtras) colisor(p, v, sdt, 'livre');
        if (bola) this.sincronizarRotacaoBola(sdt);
        if (this.quebrado) return;
      }

      const limiarParada = bola ? 0.0009 : 0.0025;
      if (p.y === 0 && v.lengthSq() < limiarParada) {
        v.set(0, 0, 0);
        if (bola) this.velocidadeAngular.set(0, 0, 0);
        this.parado = true;
        this.emVoo = false;
        this.armado = false;
      }
    },

    // Muros do pátio: reflete a velocidade com perda.
    // Piso do pátio unido ao da ponte e ao da área da prova (tabela de locomocao-jogador). Fora de
    // todos, o objeto volta ao ponto mais próximo e reflete a velocidade no eixo da borda.
    limitar(p, v) {
      const r = this.colisao;
      const extras = AFRAME.components['locomocao-jogador']?.pisoExtra || [];
      // Os trechos caminháveis viram piso dos objetos com 0,5 m a mais de cada lado (a folga do corpo);
      // a ponte avança 1 m sobre o pátio e sobre a área, para que a passagem não prenda o objeto.
      const pisos = [{minX: PISO.minX + r, maxX: PISO.maxX - r, minZ: PISO.minZ + r, maxZ: PISO.maxZ - r}];
      for (const q of extras) {
        const ponte = q.nome === 'ponte';
        pisos.push({minX: q.minX - 0.5 + r, maxX: q.maxX + 0.5 - r,
          minZ: ponte ? q.minZ - 1 : q.minZ, maxZ: ponte ? q.maxZ + 1 : q.maxZ + 0.5 - r});
      }
      let melhor = null;
      let melhorD = Infinity;
      for (const q of pisos) {
        const x = THREE.MathUtils.clamp(p.x, q.minX, q.maxX);
        const z = THREE.MathUtils.clamp(p.z, q.minZ, q.maxZ);
        const dist = (x - p.x) ** 2 + (z - p.z) ** 2;
        if (dist === 0) return;
        if (dist < melhorD) { melhorD = dist; melhor = {x, z}; }
      }
      for (const eixo of ['x', 'z']) {
        if (melhor[eixo] === p[eixo]) continue;
        p[eixo] = melhor[eixo];
        if (v) v[eixo] = -v[eixo] * 0.4;
      }
    },

    colidirObstaculos(p, v) {
      const r = this.colisao;
      for (const b of BALIZAS) this.empurrarCirculo(p, v, b.x, b.z, b.r + r, b.h, 0.4);
      if (this.data.colidirJogador) this.colidirComJogador(p, v, 0.35);
      this.colidirObjetos(p, v);
      // Além do boneco de treino, qualquer alvo com a classe `boneco-alvo` (o espantalho da prova).
      for (const boneco of this.bonecos()) this.colidirBoneco(p, v, boneco);
    },

    colidirComJogador(p, v, restituicao) {
      const head = this.el.sceneEl.querySelector('#head');
      if (!head) return;
      head.object3D.getWorldPosition(this.tmp);
      const alturaJogador = Math.max(1.8, this.tmp.y + 0.2);
      if (p.y >= alturaJogador) return;
      this.empurrarCirculo(p, v, this.tmp.x, this.tmp.z, 0.32 + this.colisao, alturaJogador, restituicao);
    },

    bonecos() {
      const lista = this.boneco ? [this.boneco] : [];
      for (const el of this.el.sceneEl.querySelectorAll('.boneco-alvo')) {
        if (el !== this.boneco && el.object3D?.visible !== false) lista.push(el);
      }
      return lista;
    },

    colidirBoneco(p, v, boneco) {
      if (this.quebrado) return;
      const r = this.colisao;
      boneco.object3D.getWorldPosition(this.tmp);
      const base = this.tmp.y;
      const dx = p.x - this.tmp.x;
      const dz = p.z - this.tmp.z;
      const golpe = !this.data.semDano && (this.emVoo || this.armado);
      const alcance = golpe ? BONECO.rLaco + BONECO.folga + r : BONECO.r + r;
      const dentroAltura = p.y + this.altura > base && p.y < base + BONECO.h;
      if (!dentroAltura || dx * dx + dz * dz >= alcance * alcance) return;
      if (golpe) {
        this.atingirBoneco(p, v, boneco);
        return;
      }
      this.empurrarCirculo(p, v, this.tmp.x, this.tmp.z, alcance, Infinity, 0.3);
    },

    // Outros objetos lançáveis como cilindros: o primeiro contato encerra o voo (o objeto não atravessa
    // nem causa dano atrás deles) e transfere parte do impulso ao objeto atingido, se estiver livre.
    colidirObjetos(p, v) {
      for (const el of this.el.sceneEl.querySelectorAll('.objeto-lancavel')) {
        const outro = el.components['objeto-lancavel'];
        if (!outro || outro === this || outro.quebrado) continue;
        const q = outro.el.object3D.position;
        if (p.y + this.altura <= q.y || p.y >= q.y + outro.altura) continue;
        const dx = p.x - q.x;
        const dz = p.z - q.z;
        const alcance = this.colisao + outro.colisao;
        if (dx * dx + dz * dz >= alcance * alcance) continue;
        const velocidade = v.length();
        const dist = Math.hypot(dx, dz);
        const nx = dist > 1e-6 ? dx / dist : 0;
        const nz = dist > 1e-6 ? dz / dist : 1;
        const vn = v.x * nx + v.z * nz;
        this.empurrarCirculo(p, v, q.x, q.z, alcance, Infinity, 0.3);
        if (outro.estado === 'livre' && vn < 0) {
          const ganho = 0.5 * (outro.pesado ? 0.5 : 1);
          outro.velocidade.x -= vn * nx * ganho;
          outro.velocidade.z -= vn * nz * ganho;
          outro.parado = false;
        }
        this.armado = false;
        if (this.emVoo) {
          this.emVoo = false;
          this.el.emit('objeto-colisao', {objeto: this.tipo, outro: outro.tipo, velocidade}, true);
        }
      }
    },

    empurrarCirculo(p, v, cx, cz, raio, altura, restituicao) {
      if (p.y > altura) return;
      const dx = p.x - cx;
      const dz = p.z - cz;
      const dist = Math.hypot(dx, dz);
      if (dist >= raio) return;
      const nx = dist > 1e-6 ? dx / dist : 0;
      const nz = dist > 1e-6 ? dz / dist : 1;
      p.x = cx + nx * raio;
      p.z = cz + nz * raio;
      const vn = v.x * nx + v.z * nz;
      if (vn < 0) {
        v.x -= (1 + restituicao) * vn * nx;
        v.z -= (1 + restituicao) * vn * nz;
      }
    },

    // Dano do objeto lançado = vida máxima + rebote (12 na simples, 24 na completa); o objeto se quebra.
    atingirBoneco(p, v, boneco = this.boneco) {
      const centro = this.centro(new THREE.Vector3());
      const velocidade = v.length();
      // Solto parado ou caindo de cima: o impacto empurra na horizontal, do objeto para o boneco.
      const direcao = v.clone();
      if (Math.hypot(v.x, v.z) < 0.5) {
        boneco.object3D.getWorldPosition(direcao).sub(p).setY(0);
        if (direcao.lengthSq() < 1e-4) direcao.set(0, 0, -1);
      }
      direcao.normalize();
      const dano = this.vidaMaxima + REBOTE[this.conjuracaoVoo];
      boneco.emit('objeto-impacto', {
        objeto: this.tipo, objetoEl: this.el, dano, conjuracao: this.conjuracaoVoo,
        ponto: {x: centro.x, y: centro.y, z: centro.z},
        direcao: {x: direcao.x, y: direcao.y, z: direcao.z}, velocidade
      }, true);
      this.quebrar();
    },

    animarLascas(dt) {
      for (const l of this.lascas) {
        l.idade += dt;
        l.v.y -= GRAVIDADE * dt;
        l.malha.position.addScaledVector(l.v, dt);
        if (l.malha.position.y < 0.02) {
          l.malha.position.y = 0.02;
          l.v.multiplyScalar(0.4);
          l.v.y = Math.abs(l.v.y) * 0.3;
        }
        l.malha.rotation.x += l.giro.x * dt;
        l.malha.rotation.y += l.giro.y * dt;
        l.malha.rotation.z += l.giro.z * dt;
        l.malha.material.opacity = Math.max(0, 1 - l.idade / 1.2);
      }
      if (this.lascas.every(l => l.idade >= 1.2)) this.limparLascas();
    }
  });
})();
