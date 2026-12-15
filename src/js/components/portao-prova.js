/* global AFRAME, THREE */
/**
 * Componente A-Frame: portao-prova
 *
 * Portão de duas folhas na passagem da mureta (X ±1,10 m, Z ≈ 5,2 m), entre o pátio e a mini ponte.
 * Começa aberto; fecha em `tutorial-inicio` e abre em `tutorial-fim` (concluído ou pulado).
 * Enquanto `fechado` é verdadeiro, locomocao-jogador desconsidera a ponte e a área da prova, no andar
 * e no Aparato. O portão nunca prende o jogador: só fecha com a cabeça do lado do pátio e abre se o
 * tutorial não estiver ativo ou se o jogador já estiver do outro lado. Não emite sons.
 */
AFRAME.registerComponent('portao-prova', {
  schema: {
    largura: {default: 2.2},
    altura: {default: 1.9},
    duracao: {default: 0.8}   // s da animação
  },

  init() {
    this.fechado = false;
    this.pedido = false;      // o tutorial pede o portão fechado
    this.abertura = 1;        // 0 fechado, 1 aberto
    this.cabeca = new THREE.Vector3();
    this.montar();
    this.onInicio = () => { this.pedido = true; };
    this.onFim = () => {
      this.pedido = false;
      this.fechado = false;
    };
    this.el.sceneEl.addEventListener('tutorial-inicio', this.onInicio);
    this.el.sceneEl.addEventListener('tutorial-fim', this.onFim);
  },

  remove() {
    this.el.sceneEl.removeEventListener('tutorial-inicio', this.onInicio);
    this.el.sceneEl.removeEventListener('tutorial-fim', this.onFim);
    this.el.removeObject3D('portao');
    this.grupo.traverse(o => o.geometry?.dispose());
    this.madeira.dispose();
    this.ferro.dispose();
  },

  montar() {
    const {largura, altura} = this.data;
    const folha = largura / 2 - 0.03;   // folga na pedra e entre as folhas
    this.madeira = new THREE.MeshStandardMaterial({color: '#6b4a2d', roughness: 0.85});
    this.ferro = new THREE.MeshStandardMaterial({color: '#3a3633', roughness: 0.6, metalness: 0.4});
    this.grupo = new THREE.Group();
    // Dentro do corte da mureta, antes das guias da ponte.
    this.grupo.position.z = -0.1;
    for (const lado of [-1, 1]) {
      const eixo = new THREE.Group();
      eixo.position.x = lado * (largura / 2 - 0.02);
      const caixa = (w, h, d, x, y, z, material) => {
        const malha = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
        malha.position.set(-lado * x, y, z);
        eixo.add(malha);
      };
      caixa(folha, altura - 0.05, 0.06, folha / 2, altura / 2 + 0.025, 0, this.madeira);
      // Cintas de ferro nas duas faces e puxador do lado do pátio.
      for (const y of [0.35, altura - 0.3]) caixa(folha, 0.1, 0.09, folha / 2, y, 0, this.ferro);
      caixa(0.05, 0.22, 0.14, folha - 0.1, 1, 0, this.ferro);
      this.grupo.add(eixo);
    }
    this.el.setObject3D('portao', this.grupo);
    this.moverFolhas();
  },

  // O portão desce para dentro do piso, sem cruzar as muretas nem os pilares; aberto, some.
  moverFolhas() {
    const suave = this.abertura * this.abertura * (3 - 2 * this.abertura);
    this.grupo.position.y = -suave * (this.data.altura + 0.1);
    this.grupo.visible = this.abertura < 1;
  },

  tick(time, delta) {
    const tutorial = this.el.sceneEl.components['tutorial-pratico'];
    if (!tutorial?.ativo) this.pedido = false;
    document.getElementById('head')?.object3D.getWorldPosition(this.cabeca);
    const portaoZ = this.el.object3D.position.z;
    // Só fecha com o jogador afastado, do lado do pátio; do outro lado, fica aberto.
    if (!this.pedido || this.cabeca.z > portaoZ) this.fechado = false;
    else if (this.cabeca.z < portaoZ - 0.45) this.fechado = true;
    const alvo = this.fechado ? 0 : 1;
    if (this.abertura === alvo) return;
    const passo = Math.min(delta || 0, 100) / 1000 / this.data.duracao;
    this.abertura = alvo ? Math.min(1, this.abertura + passo) : Math.max(0, this.abertura - passo);
    this.moverFolhas();
  }
});
