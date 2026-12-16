/* global AFRAME, THREE */
/**
 * Componente A-Frame: queimando
 * Atributo "queimando" do Confringo, aplicável a qualquer alvo (`.alvo-feitico`): o boneco ou um
 * objeto lançável. Mostra chamas presas ao alvo e, a cada pulso, emite no próprio elemento
 * `feitico-dano` {dano, feitico: 'confringo', conjuracao, origem: 'queimadura'} (bubbles).
 * Quem recebe o evento aplica o dano à própria vida.
 *
 * Valores (da tabela `AFRAME.components['alvo-boneco'].dano`): simples, 3 em 3 s (um pulso);
 * completa, 9 em 9 s (3 a cada 3 s). Um Confringo novo renova a queimadura. Se a voz confirmar
 * depois do disparo (`feitico-conjuracao` com `momento: 'voz'`), uma queimadura simples recente
 * passa a completa sem recomeçar.
 *
 * Um objeto que quebra (`objeto-quebrado` no próprio elemento) apaga as chamas na hora.
 *
 * Chama, fumaça e faíscas usam atlas em sprites orientados à câmera. Enquanto os atlas
 * carregam ou se um deles faltar, os focos usam o modelo do Confringo ou a geometria procedural.
 *
 * Uso: `el.setAttribute('queimando', '')` e `el.components.queimando.acender('simples' | 'completa')`.
 */
(() => {
  const PALETA = ['#ff7b00', '#d90467', '#ffb347', '#fff6cc'];
  const PADRAO = {
    simples: { total: 3, duracao: 3, intervalo: 3 },
    completa: { total: 9, duracao: 9, intervalo: 3 }
  };
  // Focos em frações da caixa do alvo: x e z a partir do centro (meia largura e meia profundidade),
  // y a partir da base. Dois flancos e o ombro, cada um numa profundidade.
  const FOCOS = [
    { x: -0.85, y: 0.42, z: 0.45, fase: 0 },
    { x: 0.85, y: 0.55, z: -0.35, fase: 2.1 },
    { x: 0.75, y: 0.8, z: 0.1, fase: 4.3 }
  ];
  // Focos num boneco, em frações do tronco (x e z) e na altura indicada (`quadril`, `cintura`, `ombro`).
  // O modelo olha para +Z: o foco do ombro fica à frente da ombreira (z além da cintura), visível de frente.
  const FOCOS_TRONCO = [
    { x: -0.9, altura: 'cintura', z: 0.4, fase: 0 },
    { x: 0.9, altura: 'quadril', z: -0.4, fase: 2.1 },
    { x: 0.7, altura: 'ombro', z: 1.25, fase: 4.3 }
  ];
  // Maior fator de altura do tremor e do pulso no tick (0,85 + 0,12 + 0,06 + 0,35).
  const PICO_CHAMA = 1.38;
  const ALTURA_CHAMA_MODELO = 0.72; // altura da peça `chama` no arquivo, em metros
  let geometrias = null;

  const CARVAO = new THREE.Color('#1c140e');
  const BRILHO = new THREE.Color('#ff7b00');
  const CAMADAS = [
    { nome: 'chama', fps: 16, escala: 1, y: 0, opacidade: 1 },
    { nome: 'fumaca', fps: 12, escala: 1.25, y: 0.55, opacidade: 0.48 },
    { nome: 'brasa', fps: 16, escala: 1.25, y: 0.25, opacidade: 0.9 },
    { nome: 'coroa', fps: 16, escala: 1.22, y: 0, opacidade: 0.94 }
  ];
  const COLUNAS = 4, LINHAS = 4;
  let carregamento;
  let atlas;

  function carregarAtlas() {
    if (carregamento) return;
    const loader = new THREE.TextureLoader();
    carregamento = Promise.allSettled(['chama', 'fumaca', 'brasa'].map(nome =>
      loader.loadAsync('assets/textures/efeitos/confringo-' + nome + '.webp')
    )).then(resultados => {
      if (resultados.some(r => r.status === 'rejected')) {
        resultados.forEach(r => r.value?.dispose());
        return;
      }
      atlas = resultados.map(r => {
        const textura = r.value;
        textura.colorSpace = THREE.SRGBColorSpace;
        textura.generateMipmaps = false;
        textura.minFilter = THREE.LinearFilter;
        return textura;
      });
    });
  }

  function recursos() {
    if (geometrias) return;
    const externa = new THREE.ConeGeometry(0.07, 0.26, 6);
    externa.translate(0, 0.13, 0);
    const interna = new THREE.ConeGeometry(0.035, 0.16, 6);
    interna.translate(0, 0.08, 0);
    const brasa = new THREE.OctahedronGeometry(0.018, 0);
    geometrias = { externa, interna, brasa };
    Object.values(geometrias).forEach(g => { g.userData = { shared: true }; });
  }

  function modelos() {
    return AFRAME.components['efeitos-feiticos']?.modelos || null;
  }

  function parametros(conjuracao) {
    const tabela = AFRAME.components['alvo-boneco']?.dano?.('confringo', conjuracao)?.continuo;
    return tabela || { ...PADRAO[conjuracao] };
  }

  AFRAME.registerComponent('queimando', {
    schema: {
      // Prazo, a partir do acerto, em que a voz ainda promove a queimadura simples.
      janelaPromocao: { default: 2 }
    },

    init() {
      recursos();
      carregarAtlas();
      this.materiaisAlvo = [];
      this.ativo = false;
      this.relogio = 0;
      this.grupo = new THREE.Group();
      this.grupo.name = 'queimando';
      this.grupo.visible = false;
      this.el.object3D.add(this.grupo);
      this.chamas = [];
      this.brasas = [];
      this.onConjuracao = this.onConjuracao.bind(this);
      this.onQuebrado = this.onQuebrado.bind(this);
      this.el.sceneEl.addEventListener('feitico-conjuracao', this.onConjuracao);
      this.el.addEventListener('objeto-quebrado', this.onQuebrado);
    },

    remove() {
      this.el.sceneEl.removeEventListener('feitico-conjuracao', this.onConjuracao);
      this.el.removeEventListener('objeto-quebrado', this.onQuebrado);
      this.apagar();
      if (this.grupo.parent) this.grupo.parent.remove(this.grupo);
    },

    /** Acende ou renova a queimadura. */
    acender(conjuracao, disparo = null) {
      const tipo = conjuracao === 'completa' ? 'completa' : 'simples';
      this.estado = { conjuracao: tipo, ...parametros(tipo), elapsed: 0, aplicado: 0, pulso: 1, inicio: this.relogio, disparo };
      this.ativo = true;
      this.apagando = 0;
      this.restaurarAlvo();
      this.carbonizacao = 0;
      this.prepararAlvo();
      this.montarChamas(tipo);
      this.grupo.visible = true;
      this.el.emit('queimando-inicio', { conjuracao: tipo }, false);
    },

    /** Promove a queimadura em andamento para a completa, mantendo o que já foi aplicado. */
    promover() {
      if (!this.ativo || this.estado.conjuracao === 'completa') return false;
      Object.assign(this.estado, parametros('completa'), { conjuracao: 'completa' });
      this.montarChamas('completa');
      return true;
    },

    /**
     * Apaga imediatamente, sem novos pulsos (alvo que quebra, cai ou volta ao posto, como na prova).
     * Uma queimadura ainda acesa emite `queimando-fim` {conjuracao, motivo}, para quem a acompanha
     * (o laço de som do som-alvos) também parar.
     */
    apagar(motivo = 'apagado') {
      const acesa = this.ativo;
      const conjuracao = this.estado?.conjuracao || null;
      this.ativo = false;
      this.apagando = 0;
      this.estado = null;
      this.apagando = 0;
      this.restaurarAlvo();
      this.grupo.visible = false;
      this.limparChamas();
      if (acesa) this.el.emit('queimando-fim', { conjuracao, motivo }, false);
    },

    /** O objeto quebrou: sem novos pulsos nem chamas (o evento borbulha de filhos; só vale o próprio). */
    onQuebrado(event) {
      if (event.target !== this.el && event.detail?.objeto !== this.el) return;
      if (!this.ativo && !this.apagando) return;
      const conjuracao = this.estado?.conjuracao || null;
      const acesa = this.ativo;
      this.apagar('quebrado');
      // Já em fade, o `queimando-fim` saiu no fim natural.
      if (!acesa) this.el.emit('queimando-fim', { conjuracao, motivo: 'quebrado' }, false);
    },

    onConjuracao(event) {
      const detalhe = event.detail || {};
      if (detalhe.momento !== 'voz' || detalhe.tipo !== 'completa' || detalhe.feitico !== 'confringo') return;
      if (!this.ativo || this.relogio - this.estado.inicio > this.data.janelaPromocao) return;
      // Só a queimadura do disparo promovido. Um Confringo ainda em voo recebe a promoção e acerta
      // como completo; sem ID, nada é promovido.
      const efeitos = this.el.sceneEl.components['efeitos-feiticos'];
      const disparo = detalhe.disparo ?? efeitos?.disparoPromovido?.('confringo', detalhe) ?? null;
      if (disparo == null || this.estado.disparo !== disparo) return;
      this.promover();
    },

    /** Caixa das malhas do alvo no espaço do próprio elemento, sem efeitos visuais. */
    caixaLocal() {
      const objeto = this.el.object3D;
      objeto.updateWorldMatrix(true, true);
      const inversa = new THREE.Matrix4().copy(objeto.matrixWorld).invert();
      const caixa = new THREE.Box3();
      const parcial = new THREE.Box3();
      const matriz = new THREE.Matrix4();
      objeto.traverse(no => {
        if (!no.isMesh || no.name === 'spell-ignore-raycast' || !no.geometry) return;
        let ignorar = false;
        for (let p = no; p && p !== objeto; p = p.parent) if (p === this.grupo) ignorar = true;
        if (ignorar) return;
        if (!no.geometry.boundingBox) no.geometry.computeBoundingBox();
        parcial.copy(no.geometry.boundingBox).applyMatrix4(matriz.multiplyMatrices(inversa, no.matrixWorld));
        caixa.union(parcial);
      });
      if (caixa.isEmpty()) caixa.set(new THREE.Vector3(-0.2, 0, -0.2), new THREE.Vector3(0.2, 0.5, 0.2));
      return caixa;
    },

    prepararAlvo() {
      const raiz = this.el.getObject3D('mesh') || this.el.object3D;
      const copias = new Map();
      raiz.traverse(no => {
        if (!no.isMesh || no.name === 'spell-ignore-raycast') return;
        for (let pai = no; pai; pai = pai.parent) if (pai === this.grupo) return;
        const original = no.material;
        const copiar = material => {
          if (!material?.color) return material;
          if (!copias.has(material)) copias.set(material, material.clone());
          return copias.get(material);
        };
        const copia = Array.isArray(original) ? original.map(copiar) : copiar(original);
        no.material = copia;
        this.materiaisAlvo.push({ no, original, copia });
      });
      this.cores = copias;
    },

    restaurarAlvo() {
      for (const { no, original, copia } of this.materiaisAlvo) {
        if (no.material === copia) no.material = original;
      }
      this.cores?.forEach(copia => copia.dispose());
      this.cores = null;
      this.materiaisAlvo.length = 0;
    },

    montarSprites(focos) {
      for (const foco of focos) {
        const camadas = CAMADAS.map((c, i) => {
          const coroa = c.nome === 'coroa';
          const mapa = atlas[coroa ? 0 : i].clone();
          mapa.repeat.set(1 / COLUNAS, 1 / LINHAS);
          mapa.needsUpdate = true;
          const material = new THREE.SpriteMaterial({
            map: mapa, transparent: true, depthWrite: false,
            blending: c.nome === 'brasa' ? THREE.AdditiveBlending : THREE.NormalBlending
          });
          if (coroa) {
            material.color.set('#d90467');
            // Preserva a silhueta alfa do atlas com a cor carmim em toda a sua extens�o.
            material.onBeforeCompile = shader => {
              shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>',
                '#include <map_fragment>\ndiffuseColor.rgb = diffuse;');
            };
          }
          const sprite = new THREE.Sprite(material);
          if (coroa) sprite.renderOrder = -1;
          sprite.name = 'spell-ignore-raycast';
          sprite.center.set(0.5, 0);
          sprite.position.copy(foco.posicao);
          sprite.position.y += foco.altura * c.y;
          sprite.scale.setScalar(foco.altura * c.escala);
          this.grupo.add(sprite);
          return sprite;
        });
        this.chamas.push({ camadas, fase: foco.fase });
      }
    },

    limparChamas() {
      for (const item of [...this.chamas, ...this.brasas]) {
        if (item.camadas) {
          for (const sprite of item.camadas) {
            this.grupo.remove(sprite);
            sprite.material.map.dispose();
            sprite.material.dispose();
          }
        } else if (item.modelo) item.modelo.remover();
        else {
          this.grupo.remove(item.mesh);
          item.materiais.forEach(m => m.dispose());
        }
      }
      this.chamas = [];
      this.brasas = [];
    },

    /** Três focos de fogo sólidos sobre o alvo, maiores na completa. */
    montarChamas(tipo) {
      this.limparChamas();
      const caixa = this.caixaLocal();
      this.caixa = caixa;
      const tamanho = caixa.getSize(new THREE.Vector3());
      const centro = caixa.getCenter(new THREE.Vector3());
      const completa = tipo === 'completa';
      const tronco = this.el.components['alvo-boneco']?.troncoLocal?.() || null;
      let altura;
      let focos;
      if (tronco) {
        // Num boneco: ~0,24 m (simples) e ~0,3 m (completa) num tronco de 0,5 m de largura.
        altura = (completa ? 0.3 : 0.24) * THREE.MathUtils.clamp(tronco.meiaLargura / 0.25, 0.7, 1.3);
        focos = FOCOS_TRONCO.map(f => {
          const y = tronco[f.altura];
          return {
            fase: f.fase,
            posicao: new THREE.Vector3(tronco.x + f.x * tronco.meiaLargura, y, tronco.z + f.z * tronco.meiaProfundidade),
            // A ponta, no pico do pulso, fica abaixo do topo do boneco.
            altura: Math.min(altura, Math.max(0.05, (tronco.topo - 0.04 - y) / PICO_CHAMA))
          };
        });
      } else {
        // Altura de cada foco: ~0,29 m (simples) e ~0,43 m (completa) num alvo de 0,6 m de largura e
        // profundidade médias.
        altura = (completa ? 0.43 : 0.29) * THREE.MathUtils.clamp((tamanho.x + tamanho.z) / 2 / 0.6, 0.6, 1.6);
        focos = FOCOS.map(f => ({
          fase: f.fase,
          altura,
          posicao: new THREE.Vector3(
            centro.x + f.x * tamanho.x * 0.5,
            caixa.min.y + f.y * tamanho.y,
            centro.z + f.z * tamanho.z * 0.5
          )
        }));
      }
      this.alturaChama = altura;
      if (atlas) {
        if (!tronco) {
          for (const foco of focos) foco.posicao.y = caixa.max.y + 0.005;
        }
        this.montarSprites(focos);
        return;
      }
      const M = modelos();
      for (const foco of focos) {
        const posicao = foco.posicao;
        const modelo = M?.instanciar('confringo', 'chama', {
          // O tremor e o pulso ficam com o tick abaixo, dentro do limite de altura.
          pai: this.grupo, posicao, escala: foco.altura / ALTURA_CHAMA_MODELO, completa, perfil: { pulso: null }
        });
        if (modelo) {
          this.chamas.push({ modelo, base: foco.altura / ALTURA_CHAMA_MODELO, fase: foco.fase });
          continue;
        }
        // Sem o modelo: línguas de fogo em cone, com núcleo claro por dentro.
        const foco3d = new THREE.Group();
        foco3d.position.copy(posicao);
        const materiais = [];
        const linguas = completa ? 3 : 2;
        for (let i = 0; i < linguas; i++) {
          const externa = new THREE.MeshBasicMaterial({ color: PALETA[i % 2], transparent: true, opacity: 0.92, depthWrite: false });
          const interna = new THREE.MeshBasicMaterial({ color: PALETA[2 + (i % 2)], transparent: true, opacity: 0.95, depthWrite: false });
          materiais.push(externa, interna);
          const lingua = new THREE.Group();
          lingua.add(new THREE.Mesh(geometrias.externa, externa), new THREE.Mesh(geometrias.interna, interna));
          const a = i * 2.4 + foco.fase;
          lingua.position.set(Math.cos(a) * 0.04 * i, 0, Math.sin(a) * 0.04 * i);
          lingua.scale.setScalar(1 - 0.22 * i);
          lingua.rotation.z = (i - 1) * 0.18;
          foco3d.add(lingua);
        }
        foco3d.traverse(n => { if (n.isMesh) n.name = 'spell-ignore-raycast'; });
        const base = foco.altura / 0.26;
        foco3d.scale.setScalar(base);
        this.grupo.add(foco3d);
        this.chamas.push({ mesh: foco3d, materiais, base, fase: foco.fase });
      }
      this.pulsoVisual = 1;
      this.soltarBrasas(completa ? 6 : 3);
    },

    /** Brasas que sobem a partir dos focos (ao acender e a cada pulso de dano). */
    soltarBrasas(quantidade) {
      if (!this.chamas.length || this.chamas[0].camadas) return;
      const M = modelos();
      const escala = this.alturaChama / 0.29;
      for (let i = 0; i < quantidade; i++) {
        const foco = this.chamas[i % this.chamas.length];
        const origem = (foco.modelo ? foco.modelo.raiz : foco.mesh).position.clone();
        origem.y += this.alturaChama * (0.3 + 0.4 * Math.random());
        const velocidade = [(Math.random() - 0.5) * 0.3, 0.5 + Math.random() * 0.45, (Math.random() - 0.5) * 0.3];
        const modelo = M?.instanciar('confringo', 'brasa', {
          pai: this.grupo, posicao: origem, escala, perfil: { velocidade }
        });
        if (modelo) {
          this.brasas.push({ modelo });
          continue;
        }
        const mat = new THREE.MeshBasicMaterial({ color: PALETA[i % 2 ? 2 : 3], transparent: true, opacity: 0.95, depthWrite: false });
        const mesh = new THREE.Mesh(geometrias.brasa, mat);
        mesh.name = 'spell-ignore-raycast';
        mesh.position.copy(origem);
        mesh.scale.setScalar(escala);
        this.grupo.add(mesh);
        this.brasas.push({ mesh, materiais: [mat], vel: new THREE.Vector3(...velocidade), vida: 0, duracao: 0.9, base: escala });
      }
    },

    tick(time, delta) {
      const dt = Math.min(delta || 16, 100) / 1000;
      this.relogio += dt;
      if (!this.ativo && !this.apagando) return;

      if (this.ativo) {
        const e = this.estado;
        e.elapsed += dt;
        while (e.pulso * e.intervalo <= e.elapsed + 1e-6 && e.pulso * e.intervalo <= e.duracao + 1e-6) {
          const alvo = e.total * Math.min(1, (e.pulso * e.intervalo) / e.duracao);
          const dano = alvo - e.aplicado;
          e.aplicado = alvo;
          e.pulso++;
          this.pulsoVisual = 1;
          this.soltarBrasas(e.conjuracao === 'completa' ? 3 : 2);
          this.el.emit('feitico-dano', { dano, feitico: 'confringo', conjuracao: e.conjuracao, origem: 'queimadura' }, true);
          if (!this.ativo) return; // o alvo pode ter apagado as chamas ao quebrar ou cair
        }
        if (e.elapsed >= e.duracao) {
          this.ativo = false;
          this.apagando = 1.5;
          this.el.emit('queimando-fim', { conjuracao: e.conjuracao }, false);
        }
      } else {
        this.apagando = Math.max(0, this.apagando - dt);
        if (this.apagando === 0) {
          this.apagar();
          return;
        }
      }

      const fade = this.ativo ? 1 : THREE.MathUtils.clamp((this.apagando - 1) / 0.5, 0, 1);
      this.pulsoVisual = Math.max(0, (this.pulsoVisual || 0) - dt * 2.5);
      const t = this.relogio;
      if (this.ativo) this.carbonizacao = Math.min(1, this.carbonizacao + dt / this.estado.duracao);
      const k = 0.72 * Math.expm1(-3 * this.carbonizacao) / Math.expm1(-3);
      const peso = k * (this.ativo ? 1 : Math.min(1, this.apagando));
      const brilho = 0.18 * (1 - this.carbonizacao) * (0.7 + 0.3 * this.pulsoVisual) * fade;
      const lancador = this.el.components['lancador-treino'];
      this.cores?.forEach((copia, original) => {
        copia.color.copy(original.color).lerp(CARVAO, peso);
        if (original.emissive) {
          copia.emissive.copy(original.emissive);
          if (!lancador) {
            copia.emissive.r += BRILHO.r * brilho;
            copia.emissive.g += BRILHO.g * brilho;
            copia.emissive.b += BRILHO.b * brilho;
          }
        }
        if (original.emissiveIntensity !== undefined) copia.emissiveIntensity = original.emissiveIntensity;
      });
      if (atlas && this.ativo && !this.chamas[0]?.camadas) this.montarChamas(this.estado.conjuracao);
      for (const c of this.chamas) {
        if (c.camadas) {
          c.camadas.forEach((sprite, i) => {
            const camada = CAMADAS[i];
            const quadro = Math.floor(t * camada.fps + c.fase) % (COLUNAS * LINHAS);
            sprite.material.map.offset.set((quadro % COLUNAS) / COLUNAS,
              1 - (Math.floor(quadro / COLUNAS) + 1) / LINHAS);
            const simples = this.estado.conjuracao === 'simples';
            sprite.material.opacity = camada.opacidade * fade * (simples && camada.nome === 'coroa' ? 0.72 : 1);
          });
          continue;
        }
        const tremor = 0.85 + 0.12 * Math.sin(t * 17 + c.fase) + 0.06 * Math.sin(t * 31 + c.fase * 2);
        const alto = c.base * (tremor + 0.35 * this.pulsoVisual);
        if (c.modelo) {
          c.modelo.escala.set(c.base * (0.95 + 0.05 * Math.sin(t * 13 + c.fase)), alto, c.base);
          c.modelo.fator = fade;
          c.modelo.atualizar(dt);
          continue;
        }
        c.mesh.scale.set(c.base * (0.92 + 0.08 * Math.sin(t * 13 + c.fase)), alto, c.base);
        c.mesh.children.forEach((lingua, k) => { lingua.rotation.y += dt * (1.5 + k); });
        c.materiais.forEach((m, k) => { m.opacity = (k % 2 ? 0.95 : 0.92) * fade; });
      }
      for (let i = this.brasas.length - 1; i >= 0; i--) {
        const b = this.brasas[i];
        let viva;
        if (b.modelo) {
          b.modelo.fator = fade;
          viva = b.modelo.atualizar(dt);
          if (!viva) b.modelo.remover();
        } else {
          b.vida += dt;
          b.mesh.position.addScaledVector(b.vel, dt);
          b.mesh.rotation.x += dt * 3;
          b.mesh.rotation.y += dt * 4;
          const resto = 1 - b.vida / b.duracao;
          b.mesh.scale.setScalar(b.base * (0.4 + 0.6 * Math.max(0, resto)));
          b.materiais[0].opacity = 0.95 * Math.min(1, Math.max(0, resto) * 2.5) * fade;
          viva = b.vida < b.duracao;
          if (!viva) {
            this.grupo.remove(b.mesh);
            b.materiais[0].dispose();
          }
        }
        if (!viva) this.brasas.splice(i, 1);
      }
    }
  });
})();
