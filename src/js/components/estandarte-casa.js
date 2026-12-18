/* global AFRAME, THREE */
/**
 * Aba Casa do painel (`menu-painel`) e estandartes da casa na Tribuna do pátio.
 *
 * A tribuna do `patio-de-treino.glb` traz o painel verde da Sonserina (x de 5,64 a 10,66 m,
 * y de 1,6 a 3,61 m, face em z ≈ −12,59 m). Sobre ele ficam quatro conjuntos de flâmulas, um por
 * casa, cada um com quatro flâmulas de 1,2 × 2,4 m lado a lado. Sem casa escolhida, o estado
 * permanece `null` (nenhuma casa selecionada no painel), mas o conjunto padrão da Sonserina
 * permanece visível para cobrir as iniciais embutidas na tribuna; com uma casa escolhida, só o
 * conjunto dela aparece.
 *
 * A escolha fica em `localStorage['hpb.casa']` e é anunciada na cena com
 * `casa-escolhida` {casa: 'grifinoria' | 'sonserina' | 'corvinal' | 'lufa-lufa' | null}.
 * Cada flâmula (512 × 1024, fundo transparente) é composta em canvas com o brasão completo da casa
 * carregado de `assets/textures/brasoes/brasao-<casa>.png`.
 *
 * O pano da tribuna (toldo, faixas, flâmulas do topo e painel atrás dos estandartes) é verde no
 * modelo, pintado por cor de vértice na malha "Tribuna da Sonserina". Os vértices de tom verde são
 * repintados com as cores `pano` e `faixa` da casa, mantendo a variação de luminosidade original;
 * madeira e pedra não mudam. Com a Sonserina ou sem casa escolhida, as cores originais voltam.
 *
 * A face do painel trazia em relevo as iniciais e o emblema antigos (cor creme e dourada), apenas
 * 4 cm atrás das flâmulas. Embora o relevo tenha sido removido do GLB, na carga quaisquer
 * triângulos não verdes remanescentes dentro da caixa do painel ainda são colapsados no índice da
 * malha como proteção, garantindo que só o brasão das flâmulas da casa escolhida fique visível.
 */
(() => {
  const CHAVE = 'hpb.casa';
  const CASA_PADRAO = 'sonserina';
  const PASTA_BRASOES = 'assets/textures/brasoes/';
  const ESTANDARTE_TEX = {w: 512, h: 1024};
  const ESTANDARTE_ESCALA = 0.5;
  const CASAS = [
    {
      id: 'grifinoria', nome: 'Grifinória', cor: '#7f0909', lema: 'Coragem e ousadia',
      tecido: '#741317', tecidoCentro: '#8b191e', borda: '#f2c14e', sombra: 'rgba(20, 4, 5, 0.45)',
      pano: '#9b2329', faixa: '#e0b453'
    },
    {
      id: 'sonserina', nome: 'Sonserina', cor: '#1a472a', lema: 'Ambição e astúcia',
      tecido: '#0c4f41', tecidoCentro: '#126453', borda: '#d3e9f5', sombra: 'rgba(3, 18, 15, 0.45)'
    },
    {
      id: 'corvinal', nome: 'Corvinal', cor: '#0e1a40', lema: 'Sabedoria e criatividade',
      tecido: '#10234d', tecidoCentro: '#193570', borda: '#cd9153', sombra: 'rgba(4, 10, 24, 0.48)',
      pano: '#2a4787', faixa: '#c99257'
    },
    {
      id: 'lufa-lufa', nome: 'Lufa-Lufa', cor: '#a07800', lema: 'Lealdade e dedicação',
      tecido: '#d9a41d', tecidoCentro: '#ebb82d', borda: '#1c1a17', sombra: 'rgba(28, 22, 6, 0.34)',
      pano: '#e0ab24', faixa: '#2b2620'
    }
  ];
  const ids = new Set(CASAS.map(c => c.id));

  // Malha da tribuna no GLB (o GLTFLoader troca espaços por sublinhados) e tons de referência do
  // pano verde em cor de vértice linear: o verde principal do toldo e a faixa clara.
  const TRIBUNA = /^Tribuna[ _]da[ _]Sonserina$/;
  const luminancia = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const REF_PANO = luminancia(9 / 255, 44 / 255, 28 / 255);
  const REF_FAIXA = luminancia(121 / 255, 141 / 255, 99 / 255);
  const ehVerde = (r, g, b) => g > r * 1.15 && g >= b;
  // Caixa (coordenadas do mundo, em metros) do relevo à frente da face do painel da tribuna.
  const RELEVO = {min: {x: 5.5, y: 1.45, z: -12.75}, max: {x: 10.8, y: 3.7, z: -12.5}};

  function tracarFlamula(ctx, margem, pontaY) {
    const w = ESTANDARTE_TEX.w;
    const baseY = pontaY - 168;
    ctx.beginPath();
    ctx.moveTo(margem, margem);
    ctx.lineTo(w - margem, margem);
    ctx.lineTo(w - margem, baseY);
    ctx.lineTo(w / 2, pontaY);
    ctx.lineTo(margem, baseY);
    ctx.closePath();
  }

  function desenharEstandarte(canvas, casa, brasao) {
    const ctx = canvas.getContext('2d');
    const {w, h} = ESTANDARTE_TEX;
    ctx.setTransform(ESTANDARTE_ESCALA, 0, 0, ESTANDARTE_ESCALA, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Corpo da flâmula com degradê vertical suave de tecido.
    tracarFlamula(ctx, 12, h - 16);
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, casa.tecido);
    grad.addColorStop(0.5, casa.tecidoCentro);
    grad.addColorStop(1, casa.tecido);
    ctx.fillStyle = grad;
    ctx.fill();

    // Moldura dupla heráldica acompanhando o recorte em ponta.
    ctx.save();
    tracarFlamula(ctx, 34, h - 46);
    ctx.strokeStyle = casa.borda;
    ctx.lineWidth = 10;
    ctx.lineJoin = 'miter';
    ctx.stroke();

    tracarFlamula(ctx, 52, h - 70);
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();

    // Ornamentos discretos superior (três tachas) e inferior (losango).
    ctx.save();
    ctx.fillStyle = casa.borda;
    const yTopo = 148;
    for (const [dx, raio] of [[-42, 9], [0, 12], [42, 9]]) {
      ctx.beginPath();
      ctx.arc(w / 2 + dx, yTopo, raio, 0, Math.PI * 2);
      ctx.fill();
    }
    const yBase = 842;
    ctx.beginPath();
    ctx.moveTo(w / 2, yBase - 20);
    ctx.lineTo(w / 2 + 13, yBase);
    ctx.lineTo(w / 2, yBase + 20);
    ctx.lineTo(w / 2 - 13, yBase);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Brasão completo da casa centralizado sobre a flâmula.
    if (brasao) {
      const lado = 416;
      const bx = (w - lado) / 2;
      const by = 264;
      ctx.save();
      ctx.shadowColor = casa.sombra;
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 8;
      ctx.drawImage(brasao, bx, by, lado, lado);
      ctx.restore();
    }
  }

  AFRAME.registerComponent('estandarte-casa', {
    schema: {
      // Centro do painel da tribuna e afastamento à frente dele, em metros.
      centro: {type: 'vec3', default: {x: 8.15, y: 2.55, z: -12.55}},
      largura: {default: 1.2},
      altura: {default: 2.4},
      quantidade: {default: 4},
      espaco: {default: 0.04}
    },

    init() {
      this.imagens = new Map();
      this.brasoes = new Map();
      this.grupos = new Map();
      this.raiz = new THREE.Group();
      this.raiz.name = 'estandartes-casa';
      this.el.object3D.add(this.raiz);
      const salva = localStorage.getItem(CHAVE);
      this.casa = ids.has(salva) ? salva : null;
      this.criarEstandartes();
      this.onModelo = () => this.prepararPano();
      this.el.addEventListener('model-loaded', this.onModelo);
      this.prepararPano();
      this.aplicar(false);
      this.registrar();
    },

    remove() {
      this.el.removeEventListener('model-loaded', this.onModelo);
      this.raiz.traverse(o => {
        o.geometry?.dispose();
        o.material?.map?.dispose();
        o.material?.dispose();
      });
      this.raiz.removeFromParent();
    },

    criarEstandartes() {
      const {centro, largura, altura, quantidade, espaco} = this.data;
      const geometria = new THREE.PlaneGeometry(largura, altura);
      for (const casa of CASAS) {
        const grupo = new THREE.Group();
        grupo.name = `estandarte-${casa.id}`;
        grupo.visible = false;

        const canvas = document.createElement('canvas');
        canvas.width = Math.round(ESTANDARTE_TEX.w * ESTANDARTE_ESCALA);
        canvas.height = Math.round(ESTANDARTE_TEX.h * ESTANDARTE_ESCALA);
        desenharEstandarte(canvas, casa, null);

        const textura = new THREE.CanvasTexture(canvas);
        textura.colorSpace = THREE.SRGBColorSpace;
        // Recorte por alphaTest no passe opaco: grava profundidade real no Z-buffer, evitando que
        // o tecido entre na fila transparente e cubra o brilho da varinha ou efeitos à frente dele.
        const material = new THREE.MeshLambertMaterial({
          map: textura, transparent: false, alphaTest: 0.4,
          depthWrite: true, depthTest: true, side: THREE.DoubleSide
        });

        const img = new Image();
        img.onload = () => {
          desenharEstandarte(canvas, casa, img);
          textura.needsUpdate = true;
          this.brasoes.set(casa.id, img);
          this.imagens.set(casa.id, canvas);
          this.painel()?.invalidar();
        };
        img.src = PASTA_BRASOES + `brasao-${casa.id}.png`;

        for (let i = 0; i < quantidade; i++) {
          const flamula = new THREE.Mesh(geometria, material);
          flamula.name = 'spell-ignore-raycast';
          flamula.position.set(centro.x + (i - (quantidade - 1) / 2) * (largura + espaco), centro.y, centro.z);
          grupo.add(flamula);
        }
        this.grupos.set(casa.id, grupo);
        this.raiz.add(grupo);
      }
    },

    // Localiza a malha da tribuna e guarda as cores originais e os vértices verdes do pano.
    prepararPano() {
      if (this.pano) return;
      let malha = null;
      this.el.object3D.traverse(o => {
        if (!malha && o.isMesh && TRIBUNA.test(o.name)) malha = o;
      });
      const cor = malha?.geometry?.attributes.color;
      if (!cor) return;
      const vertices = [];
      for (let i = 0; i < cor.count; i++) {
        const r = cor.getX(i), g = cor.getY(i), b = cor.getZ(i);
        if (!ehVerde(r, g, b)) continue;
        const faixa = Math.max(r, g, b) > 0.3;
        vertices.push({i, faixa, fator: luminancia(r, g, b) / (faixa ? REF_FAIXA : REF_PANO)});
      }
      this.pano = {cor, original: cor.array.slice(), vertices};
      this.relevo = this.removerRelevo(malha);
      this.pintarPano();
    },

    // Colapsa os triângulos das iniciais e do emblema antigos na face do painel: vértices que não
    // são do pano verde dentro da caixa RELEVO. Devolve quantos triângulos foram descartados.
    removerRelevo(malha) {
      const {position, color} = malha.geometry.attributes;
      const indice = malha.geometry.index;
      if (!indice) return 0;
      malha.updateWorldMatrix(true, false);
      const caixa = new THREE.Box3(new THREE.Vector3().copy(RELEVO.min), new THREE.Vector3().copy(RELEVO.max));
      const v = new THREE.Vector3();
      const doRelevo = new Uint8Array(position.count);
      for (let i = 0; i < position.count; i++) {
        v.fromBufferAttribute(position, i).applyMatrix4(malha.matrixWorld);
        doRelevo[i] = caixa.containsPoint(v) && !ehVerde(color.getX(i), color.getY(i), color.getZ(i)) ? 1 : 0;
      }
      let removidos = 0;
      const a = indice.array;
      for (let t = 0; t < a.length; t += 3) {
        if (!(doRelevo[a[t]] && doRelevo[a[t + 1]] && doRelevo[a[t + 2]])) continue;
        a[t + 1] = a[t + 2] = a[t];
        removidos++;
      }
      if (removidos) indice.needsUpdate = true;
      return removidos;
    },

    pintarPano() {
      if (!this.pano) return;
      const {cor, original, vertices} = this.pano;
      const casa = CASAS.find(c => c.id === (this.casa ?? CASA_PADRAO));
      if (casa.id === CASA_PADRAO) {
        cor.array.set(original);
      } else {
        const pano = new THREE.Color(casa.pano);
        const faixa = new THREE.Color(casa.faixa);
        for (const v of vertices) {
          const base = v.faixa ? faixa : pano;
          cor.setXYZ(v.i, Math.min(1, base.r * v.fator), Math.min(1, base.g * v.fator),
            Math.min(1, base.b * v.fator));
        }
      }
      cor.needsUpdate = true;
    },

    painel() {
      return this.el.querySelector('[menu-painel]')?.components['menu-painel'];
    },

    escolher(casa) {
      this.casa = ids.has(casa) ? casa : null;
      if (this.casa) localStorage.setItem(CHAVE, this.casa);
      else localStorage.removeItem(CHAVE);
      this.aplicar(true);
    },

    aplicar(anunciar) {
      const visivel = this.casa ?? CASA_PADRAO;
      for (const [id, grupo] of this.grupos) grupo.visible = id === visivel;
      this.pintarPano();
      if (anunciar) this.el.emit('casa-escolhida', {casa: this.casa}, false);
      this.painel()?.invalidar();
    },

    registrar() {
      const registrarAba = AFRAME.components['menu-painel']?.registrarAba;
      if (!registrarAba) return;
      registrarAba({id: 'casa', titulo: 'Casa', ordem: 60, desenhar: (ui, caixa) => this.desenhar(ui, caixa)});
    },

    desenhar(ui, c) {
      const {cores} = ui;
      ui.texto('Escolha sua casa', c.x, c.y, {tamanho: 40, fonte: ui.fontes.serifa, cor: cores.destaque});
      ui.texto('O estandarte com o brasão da casa escolhida aparece na tribuna do pátio. A escolha fica salva neste navegador.',
        c.x, c.y + 56, {tamanho: 24, cor: cores.suave, largura: c.w});
      const gap = 22;
      const larg = (c.w - 3 * gap) / 4;
      const y = c.y + 130;
      const alt = 560;
      CASAS.forEach((casa, i) => {
        const x = c.x + i * (larg + gap);
        ui.botao({id: `casa-${casa.id}`, x, y, w: larg, h: alt, ativo: casa.id === this.casa,
          onClick: () => this.escolher(casa.id === this.casa ? null : casa.id),
          desenharConteudo: (ctx, b) => {
            const imagem = this.imagens.get(casa.id);
            const ih = b.h - 150;
            const iw = ih / 2;
            if (imagem) {
              ctx.drawImage(imagem, b.x + (b.w - iw) / 2, b.y + 16, iw, ih);
            } else {
              ctx.fillStyle = casa.cor;
              ctx.fillRect(b.x + (b.w - iw) / 2, b.y + 16, iw, ih);
            }
            ui.texto(casa.nome, b.x + b.w / 2, b.y + b.h - 124, {tamanho: 32, fonte: ui.fontes.serifa,
              cor: casa.cor, alinhamento: 'center', peso: 700});
            ui.texto(casa.lema, b.x + b.w / 2, b.y + b.h - 78, {tamanho: 20, cor: cores.suave, alinhamento: 'center'});
            if (casa.id === this.casa) {
              ui.texto('Escolhida', b.x + b.w / 2, b.y + b.h - 44, {tamanho: 20, peso: 700, cor: cores.acento,
                alinhamento: 'center'});
            }
          }});
      });
      ui.texto(this.casa ? 'Toque de novo na casa escolhida para desfazer a seleção e voltar ao brasão padrão.'
        : 'Nenhuma casa escolhida. A tribuna exibe o brasão padrão da Sonserina.', c.x, y + alt + 24,
      {tamanho: 22, cor: cores.suave, largura: c.w});
    }
  });

  Object.assign(AFRAME.components['estandarte-casa'], {CASAS, CASA_PADRAO});
})();
