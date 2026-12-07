// Objeto lançável da arena (caixote, barril ou balde) com física cinemática própria:
// gravidade, piso, quique amortecido, limites do pátio, balizas e boneco.
// Contrato público:
//   raio, estado ('livre' | 'levitando' | 'puxando'), vida, vidaMaxima, tipo, pesado;
//   levitar({conjuracao}), definirAlvo(vec3), arremessar(velocidade, {conjuracao}),
//   puxar(destino, {conjuracao}), balancar(), soltar(), receberDano(n).
// Eventos ouvidos no próprio elemento: `feitico-acerto` (dano imediato, impulso e Levioso)
// e `feitico-dano` (dano contínuo). Ao acertar o boneco em voo, emite `objeto-impacto` nele.
(() => {
  const TIPOS = {
    caixote: {vida: 40, raio: 0.34, colisao: 0.24, altura: 0.48, pesado: false, cores: [0x764e2e, 0xd3ac69, 0x2f363a]},
    barril: {vida: 60, raio: 0.23, colisao: 0.23, altura: 0.68, pesado: true, cores: [0x764e2e, 0x2f363a, 0xd3ac69]},
    balde: {vida: 20, raio: 0.16, colisao: 0.16, altura: 0.32, pesado: false, cores: [0x764e2e, 0xd3ac69]}
  };
  const GRAVIDADE = 9.81;
  const PISO = {minX: -6.5, maxX: 6.5, minZ: -10.4, maxZ: 5.2};
  const BALIZAS = [{x: -1.5, z: -4, r: 0.12, h: 1.32}, {x: 1.5, z: -4, r: 0.12, h: 1.32}];
  const BONECO = {r: 0.3, h: 1.75};
  const REBOTE = {simples: 12, completa: 24};
  const RETORNO_MS = 10000;
  // Dano imediato provisório até a tabela comum do boneco existir no código (mesma forma de retorno).
  const DANO_LOCAL = {
    expelliarmus: [10, 20], confringo: [13, 25], bombarda: [18, 35], diffindo: [23, 45], crucio: [0, 0]
  };
  const IMPULSO = {expelliarmus: 2.5, bombarda: 3.5, confringo: 2, diffindo: 1};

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
      modelo: {default: ''}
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
      this.parado = true;
      this.conjuracaoVoo = 'simples';
      this.leviosoAte = 0;
      this.flutuarAte = 0;
      this.balanco = null;
      this.lascas = [];
      this.origem = this.el.object3D.position.clone();
      this.rotacaoOrigem = this.el.object3D.rotation.y;
      this.boneco = this.el.sceneEl.querySelector('#training-dummy');
      this.tmp = new THREE.Vector3();
      this.el.classList.add('objeto-lancavel', 'alvo-feitico', 'obstaculo-feitico');
      if (this.data.modelo) {
        this.el.setAttribute('gltf-model', this.data.modelo);
      } else if (!this.el.getAttribute('gltf-model')) {
        this.criarPrimitiva(t);
      }
      this.onAcerto = this.onAcerto.bind(this);
      this.onDano = event => this.receberDano(event.detail?.dano || 0);
    },

    // Substituto com as medidas do colisor enquanto o modelo não estiver disponível.
    criarPrimitiva(t) {
      const geometria = this.tipo === 'caixote'
        ? new THREE.BoxGeometry(t.altura, t.altura, t.altura)
        : new THREE.CylinderGeometry(t.colisao, t.colisao, t.altura, 20);
      geometria.translate(0, t.altura / 2, 0);
      const malha = new THREE.Mesh(geometria, new THREE.MeshStandardMaterial({color: t.cores[0], roughness: 0.8}));
      this.el.setObject3D('mesh', malha);
    },

    play() {
      this.el.addEventListener('feitico-acerto', this.onAcerto);
      this.el.addEventListener('feitico-dano', this.onDano);
    },

    pause() {
      this.el.removeEventListener('feitico-acerto', this.onAcerto);
      this.el.removeEventListener('feitico-dano', this.onDano);
    },

    remove() {
      this.limparLascas();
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
      this.parado = false;
    },

    receberDano(dano) {
      if (this.quebrado || !(dano > 0)) return;
      this.vida = Math.max(0, this.vida - dano);
      this.el.emit('objeto-dano', {objeto: this.tipo, dano, vida: this.vida}, true);
      if (this.vida === 0) this.quebrar();
    },

    levitar({conjuracao} = {}) {
      if (this.quebrado) return false;
      this.estado = 'levitando';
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
      this.emVoo = this.velocidade.length() > 1.5;
      this.flutuarAte = 0;
      this.parado = false;
    },

    soltar() {
      if (this.quebrado) return;
      this.estado = 'livre';
      this.flutuarAte = 0;
      this.emVoo = false;
      this.parado = false;
    },

    // Accio: desloca o centro até `destino` na velocidade da conjuração e depois flutua por 6 s.
    puxar(destino, {conjuracao} = {}) {
      if (this.quebrado) return false;
      this.estado = 'puxando';
      this.conjuracaoVoo = tipoConjuracao(conjuracao);
      this.velocidadePuxada = this.conjuracaoVoo === 'completa' ? 9 : 6;
      this.alvo.copy(destino);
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
      if (this.quebrado) return;
      const centro = this.centro();
      this.quebrado = true;
      this.estado = 'livre';
      this.emVoo = false;
      this.velocidade.set(0, 0, 0);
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
      o.position.x += dx;
      o.position.y = Math.max(0, o.position.y + dy);
      o.position.z += dz;
      this.limitar(o.position);
    },

    tickPuxada(dt) {
      const o = this.el.object3D;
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
        o.position.addScaledVector(this.alvoFlutuacao.sub(centro), 1 - Math.exp(-8 * dt));
        return;
      }
      const centro = this.centro(this.tmp);
      const restante = this.alvo.clone().sub(centro);
      const distancia = restante.length();
      const passo = this.velocidadePuxada * dt;
      if (distancia <= passo) {
        o.position.add(restante);
        this.flutuarAte = performance.now() + 6000;
        this.el.emit('objeto-chegou', {objeto: this.tipo}, true);
        return;
      }
      o.position.addScaledVector(restante, passo / distancia);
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
      v.y -= GRAVIDADE * dt;
      p.addScaledVector(v, dt);
      if (this.emVoo) o.rotation.y += dt * 4;
      if (p.y <= 0) {
        p.y = 0;
        // Contato com o piso com velocidade vertical perceptível: quique audível (som-alvos).
        if (v.y < -0.8) this.el.emit('objeto-quique', {objeto: this.tipo, velocidade: -v.y}, true);
        if (v.y < -1.2) {
          v.y = -v.y * 0.35;
          v.x *= 0.7;
          v.z *= 0.7;
        } else {
          v.y = 0;
        }
        if (v.y === 0) {
          const atrito = Math.max(0, 1 - 6 * dt);
          v.x *= atrito;
          v.z *= atrito;
        }
        this.emVoo = this.emVoo && v.length() > 1.5;
      }
      this.limitar(p, v);
      this.colidirObstaculos(p, v);
      if (p.y === 0 && v.lengthSq() < 0.0025) {
        v.set(0, 0, 0);
        this.parado = true;
        this.emVoo = false;
      }
    },

    // Muros do pátio: reflete a velocidade com perda.
    limitar(p, v) {
      const r = this.colisao;
      const eixos = [['x', PISO.minX + r, PISO.maxX - r], ['z', PISO.minZ + r, PISO.maxZ - r]];
      for (const [eixo, min, max] of eixos) {
        if (p[eixo] < min || p[eixo] > max) {
          p[eixo] = THREE.MathUtils.clamp(p[eixo], min, max);
          if (v) v[eixo] = -v[eixo] * 0.4;
        }
      }
    },

    colidirObstaculos(p, v) {
      const r = this.colisao;
      for (const b of BALIZAS) this.empurrarCirculo(p, v, b.x, b.z, b.r + r, b.h, 0.4);
      this.colidirObjetos(p, v);
      if (!this.boneco) return;
      this.boneco.object3D.getWorldPosition(this.tmp);
      const base = this.tmp.y;
      const dx = p.x - this.tmp.x;
      const dz = p.z - this.tmp.z;
      const alcance = BONECO.r + r;
      const dentroAltura = p.y + this.altura > base && p.y < base + BONECO.h;
      if (!dentroAltura || dx * dx + dz * dz >= alcance * alcance) return;
      if (this.emVoo) {
        this.atingirBoneco(p, v);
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
    atingirBoneco(p, v) {
      const centro = this.centro(new THREE.Vector3());
      const velocidade = v.length();
      const direcao = v.clone().normalize();
      const dano = this.vidaMaxima + REBOTE[this.conjuracaoVoo];
      this.boneco.emit('objeto-impacto', {
        objeto: this.tipo, dano, conjuracao: this.conjuracaoVoo,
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
