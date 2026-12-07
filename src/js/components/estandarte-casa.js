/* global AFRAME, THREE */
/**
 * Aba Casa do painel (`menu-painel`) e estandartes da casa na Tribuna do pátio.
 *
 * A tribuna do `patio-de-treino.glb` traz o painel verde da Sonserina (x de 4,14 a 9,16 m,
 * y de 1,6 a 3,61 m, face em z ≈ −11,09 m). Sobre ele ficam quatro conjuntos de flâmulas, um por
 * casa, cada um com quatro flâmulas de 1,2 × 2,4 m lado a lado. Sem casa escolhida, nenhum
 * conjunto aparece e vale o painel original; com uma casa escolhida, só o conjunto dela aparece.
 *
 * A escolha fica em `localStorage['hpb.casa']` e é anunciada na cena com
 * `casa-escolhida` {casa: 'grifinoria' | 'sonserina' | 'corvinal' | 'lufa-lufa' | null}.
 * As texturas são `assets/textures/casas/estandarte-<casa>.png` (512 × 1024, fundo transparente).
 */
(() => {
  const CHAVE = 'hpb.casa';
  const PASTA = 'assets/textures/casas/';
  const CASAS = [
    {id: 'grifinoria', nome: 'Grifinória', cor: '#7f0909', lema: 'Coragem e ousadia'},
    {id: 'sonserina', nome: 'Sonserina', cor: '#1a472a', lema: 'Ambição e astúcia'},
    {id: 'corvinal', nome: 'Corvinal', cor: '#0e1a40', lema: 'Sabedoria e criatividade'},
    {id: 'lufa-lufa', nome: 'Lufa-Lufa', cor: '#a07800', lema: 'Lealdade e dedicação'}
  ];
  const ids = new Set(CASAS.map(c => c.id));

  AFRAME.registerComponent('estandarte-casa', {
    schema: {
      // Centro do painel da tribuna e afastamento à frente dele, em metros.
      centro: {type: 'vec3', default: {x: 6.65, y: 2.55, z: -11.05}},
      largura: {default: 1.2},
      altura: {default: 2.4},
      quantidade: {default: 4},
      espaco: {default: 0.04}
    },

    init() {
      this.imagens = new Map();
      this.grupos = new Map();
      this.raiz = new THREE.Group();
      this.raiz.name = 'estandartes-casa';
      this.el.object3D.add(this.raiz);
      const salva = localStorage.getItem(CHAVE);
      this.casa = ids.has(salva) ? salva : null;
      this.criarEstandartes();
      this.aplicar(false);
      this.registrar();
    },

    remove() {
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
      const carregador = new THREE.TextureLoader();
      for (const casa of CASAS) {
        const grupo = new THREE.Group();
        grupo.name = `estandarte-${casa.id}`;
        grupo.visible = false;
        const textura = carregador.load(PASTA + `estandarte-${casa.id}.png`, tex => {
          this.imagens.set(casa.id, tex.image);
          this.painel()?.invalidar();
        });
        textura.colorSpace = THREE.SRGBColorSpace;
        const material = new THREE.MeshLambertMaterial({map: textura, transparent: true, alphaTest: 0.4,
          side: THREE.DoubleSide});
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
      for (const [id, grupo] of this.grupos) grupo.visible = id === this.casa;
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
      ui.texto('O estandarte da casa escolhida aparece na tribuna do pátio. A escolha fica salva neste navegador.',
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
      ui.texto(this.casa ? 'Toque de novo na casa escolhida para voltar ao estandarte original da tribuna.'
        : 'Sem casa escolhida, a tribuna mantém o estandarte original.', c.x, y + alt + 24,
      {tamanho: 22, cor: cores.suave, largura: c.w});
    }
  });

  Object.assign(AFRAME.components['estandarte-casa'], {CASAS});
})();
