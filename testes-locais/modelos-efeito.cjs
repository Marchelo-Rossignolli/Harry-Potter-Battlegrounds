// Modelos de efeito (GLB) dos feitiços: carga única por feitiço, clone a cada impacto com geometria
// compartilhada, animação por código, ação do arquivo, orientação, retorno ao efeito procedural sem o
// arquivo ou com falha, e uso pelo alvo-boneco (Confringo, Diffindo e Crucio).
// O GLB do ensaio é gerado aqui: uma caixa nas peças `impacto` e `marca`, com uma ação `impacto`.
// Uso, a partir da raiz do repositório: node testes-locais/modelos-efeito.cjs
const ambiente = require('./ambiente.cjs');

function gerarGlb() {
  const v = [-1, -1, -1, 1, -1, -1, 1, 1, -1, -1, 1, -1, -1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1].map(x => x * 0.1);
  const f = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5];
  const tempos = [0, 1.2];
  const posicoes = [0, 0, 0, 0, 0.5, 0];
  const partes = [new Float32Array(v), new Uint16Array(f), new Float32Array(tempos), new Float32Array(posicoes)];
  const views = [];
  let deslocamento = 0;
  const blocos = partes.map(p => {
    const b = Buffer.from(p.buffer);
    const pad = Buffer.alloc((4 - (b.length % 4)) % 4);
    views.push({ buffer: 0, byteOffset: deslocamento, byteLength: b.length });
    deslocamento += b.length + pad.length;
    return Buffer.concat([b, pad]);
  });
  const bin = Buffer.concat(blocos);
  const json = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0, 1] }],
    nodes: [{ name: 'impacto', mesh: 0, translation: [5, 5, 5] }, { name: 'marca', mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [0.2, 0.2, 0.2, 1] }, emissiveFactor: [1, 0.48, 0] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 8, type: 'VEC3', min: [-0.1, -0.1, -0.1], max: [0.1, 0.1, 0.1] },
      { bufferView: 1, componentType: 5123, count: 36, type: 'SCALAR' },
      { bufferView: 2, componentType: 5126, count: 2, type: 'SCALAR', min: [0], max: [1.2] },
      { bufferView: 3, componentType: 5126, count: 2, type: 'VEC3' }
    ],
    animations: [{
      name: 'impacto',
      samplers: [{ input: 2, output: 3, interpolation: 'LINEAR' }],
      channels: [{ sampler: 0, target: { node: 0, path: 'translation' } }]
    }],
    bufferViews: views,
    buffers: [{ byteLength: bin.length }]
  };
  let texto = Buffer.from(JSON.stringify(json));
  texto = Buffer.concat([texto, Buffer.alloc((4 - (texto.length % 4)) % 4, 0x20)]);
  const cab = Buffer.alloc(12);
  cab.writeUInt32LE(0x46546c67, 0);
  cab.writeUInt32LE(2, 4);
  cab.writeUInt32LE(12 + 8 + texto.length + 8 + bin.length, 8);
  const pedaco = (tipo, dados) => {
    const c = Buffer.alloc(8);
    c.writeUInt32LE(dados.length, 0);
    c.writeUInt32LE(tipo, 4);
    return Buffer.concat([c, dados]);
  };
  return Buffer.concat([cab, pedaco(0x4e4f534a, texto), pedaco(0x004e4942, bin)]);
}

const resultados = [];
const check = (nome, ok, info = '') => resultados.push([ok ? 'PASSA' : 'FALHA', nome, ok ? '' : info]);

ambiente.comNavegador(async (navegador, base) => {
  const page = await navegador.newPage({ viewport: { width: 640, height: 480 } });
  page.setDefaultTimeout(30000);
  const erros = [];
  page.on('pageerror', e => erros.push(String(e.stack || e)));
  const glb = gerarGlb();
  let pedidos = 0;
  await page.route('**/ensaio-efeito.glb', rota => {
    pedidos++;
    return rota.fulfill({ status: 200, contentType: 'model/gltf-binary', body: glb });
  });
  // Exercita o modelo e a geometria de reserva quando o atlas de chama falta.
  await page.route('**/confringo-chama.webp', rota => rota.fulfill({ status: 404 }));
  await page.route('**/ensaio-ausente.glb', rota => rota.fulfill({ status: 404, body: '' }));
  await page.goto(base);
  await page.waitForFunction(() => document.querySelector('a-scene')?.renderStarted &&
    document.querySelector('#training-dummy')?.getObject3D('mesh'), null, { timeout: 90000 });

  const r = await page.evaluate(async () => {
    const scene = document.querySelector('a-scene');
    const fx = scene.components['efeitos-feiticos'];
    const M = AFRAME.components['efeitos-feiticos'].modelos;
    const boneco = document.querySelector('#training-dummy');
    const ab = boneco.components['alvo-boneco'];
    const esperar = ms => new Promise(res => setTimeout(res, ms));
    const ate = async (cond, ms = 10000) => {
      const fim = performance.now() + ms;
      while (performance.now() < fim) { if (cond()) return true; await esperar(10); }
      return false;
    };
    const out = {};
    // O jogo pausa os ticks enquanto o ensaio anima as peças à mão.
    scene.pause();
    const P = new THREE.Vector3(0, 1.2, -3);
    const N = new THREE.Vector3(0, 0, 1);
    const malhas = o => { const l = []; o.traverse(n => { if (n.isMesh) l.push(n); }); return l; };

    // Arquivo real do Confringo, listado no jogo e pedido na abertura.
    out.real = await ate(() => M.pronto('confringo'));
    out.pecasReais = Object.keys(M.registros.confringo?.pecas || {}).sort().join(',');
    out.listados = Object.keys(M.arquivos).join(',');
    await ate(() => M.pronto('diffindo'));
    out.diffindoReal = Object.keys(M.registros.diffindo?.pecas || {}).sort().join(',');
    await ate(() => M.pronto('crucio'));
    out.crucioReal = Object.keys(M.registros.crucio?.pecas || {}).sort().join(',');
    M.registrar('confringo', null);
    const antes = fx.transientBursts.length;
    fx.desenharImpacto('confringo', P, N, 'simples', true);
    out.semModelo = { bursts: fx.transientBursts.length - antes, modelos: fx.efeitosModelo.length };

    for (const f of ['confringo', 'diffindo', 'crucio']) M.registrar(f, 'ensaio-efeito.glb');
    out.carregou = await ate(() => ['confringo', 'diffindo', 'crucio'].every(f => M.pronto(f)));
    out.mesmoRegistro = M.carregar('confringo', 'ensaio-efeito.glb') === M.registros.confringo && M.registros.confringo.estado === 'pronto';
    out.pecas = Object.keys(M.registros.confringo.pecas).sort().join(',');

    const b0 = fx.transientBursts.length;
    fx.desenharImpacto('crucio', P, N, 'simples', true);
    fx.desenharImpacto('crucio', P, N, 'completa', true);
    const [a, b] = fx.efeitosModelo;
    const ma = malhas(a.raiz)[0], mb = malhas(b.raiz)[0];
    out.clones = {
      n: fx.efeitosModelo.length, bursts: fx.transientBursts.length - b0,
      geometria: ma.geometry === mb.geometry, material: ma.material !== mb.material,
      nomes: [...malhas(a.raiz), ...malhas(b.raiz)].every(m => m.name === 'spell-ignore-raycast'),
      basico: ma.material.isMeshBasicMaterial, cor: ma.material.color.toArray().map(x => +x.toFixed(2)).join(),
      pai: a.raiz.parent === fx.effectsRoot
    };
    // -Z da peça no sentido do feitiço (oposto à normal), +Y para cima.
    const frente = new THREE.Vector3(0, 0, -1).applyQuaternion(a.raiz.quaternion);
    const cima = new THREE.Vector3(0, 1, 0).applyQuaternion(a.raiz.quaternion);
    out.eixos = { frente: frente.toArray().map(x => +x.toFixed(3)), cima: cima.toArray().map(x => +x.toFixed(3)) };
    const lado = M.orientacao(new THREE.Vector3(1, 0, 0));
    out.lado = new THREE.Vector3(0, 0, -1).applyQuaternion(lado).toArray().map(x => +x.toFixed(3));
    const chao = M.orientacao(new THREE.Vector3(0, -1, 0));
    out.chao = new THREE.Vector3(0, 0, -1).applyQuaternion(chao).toArray().map(x => +x.toFixed(3));

    // Animação por código: escala cresce, opacidade cai a zero no fim; a ação do arquivo move a peça.
    const corpo = a.raiz.children[0];
    const e0 = corpo.scale.x, y0 = corpo.position.y;
    a.atualizar(0.3);
    const e1 = corpo.scale.x, y1 = corpo.position.y, o1 = ma.material.opacity;
    a.atualizar(0.75);
    out.anima = { e0, e1, y0, y1, o1, vivoAntesDaAcao: a.atualizar(0) };
    let passos = 0;
    while (fx.efeitosModelo.length && passos++ < 200) M.animar(fx.efeitosModelo, 0.05);
    out.fim = { restantes: fx.efeitosModelo.length, fora: !a.raiz.parent && !b.raiz.parent, opacidade: ma.material.opacity };
    out.completa = b.escala.x;

    // Falha no arquivo: volta ao procedural.
    M.registrar('confringo', 'ensaio-ausente.glb');
    out.falhou = await ate(() => M.registros.confringo.estado === 'falhou');
    const b1 = fx.transientBursts.length;
    fx.desenharImpacto('confringo', P, N, 'simples', true);
    out.posFalha = { bursts: fx.transientBursts.length - b1, modelos: fx.efeitosModelo.length };
    M.registrar('confringo', 'ensaio-efeito.glb');
    await ate(() => M.pronto('confringo'));

    // alvo-boneco: Confringo, Diffindo e Crucio.
    const ponto = boneco.object3D.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 1.2, 0.3));
    const dir = new THREE.Vector3(0, 0, -1);
    const ex0 = ab.activeBursts.length;
    ab.triggerConfringo(ponto.clone(), dir.clone(), false);
    const conf = ab.efeitosModelo.at(-1);
    out.confringo = { peca: conf?.peca, mundo: conf?.raiz.parent === ab.worldFxGroup, procedural: ab.activeBursts.length - ex0 };
    const r0 = ab.rasgos.length;
    for (let i = 0; i < 8; i++) ab.triggerDiffindo(ponto.clone(), dir.clone(), i % 2 === 1, { angulo: 30 });
    const marcas = ab.efeitosModelo.filter(i => i.feitico === 'diffindo' && i.peca === 'marca');
    out.diffindo = { marcas: marcas.length, rasgos: ab.rasgos.length - r0, preso: marcas.every(m => m.raiz.parent === ab.attachedFxGroup),
      escala: marcas.map(m => m.escala.x).slice(-2) };
    ab.triggerCrucio(false, false);
    const cru = ab.crucioModelo;
    out.crucio = { modelo: !!cru, aura: ab.crucioAuraGroup.visible, laco: cru?.perfil.laco };
    ab.triggerCrucio(true, true);
    out.crucioPromovido = cru?.escala.x;
    for (let i = 0; i < 5; i++) cru.atualizar(1);
    out.crucioVivo = cru.atualizar(0);
    // Fim do estado do Crucio: a marca começa a sumir e sai.
    scene.play();
    ab.crucioState.elapsed = 99;
    out.crucioEncerra = await ate(() => !ab.crucioModelo && !ab.efeitosModelo.includes(cru) && !cru.raiz.parent, 5000);
    scene.pause();
    // Troca de base: o estouro fica no mundo; o reset tira as peças presas ao boneco.
    ab.triggerConfringo(ponto.clone(), dir.clone(), true);
    const estouro = ab.efeitosModelo.at(-1);
    ab.redefinirBase();
    out.base = { estouroNaCena: estouro.raiz.parent === scene.object3D, presos: ab.efeitosModelo.filter(i => i.raiz.parent === ab.attachedFxGroup).length };
    scene.play();

    // Caminho completo: acerto de Crucio no boneco desenha o impacto em modelo e a marca.
    const m0 = fx.efeitosModelo.length;
    ab.resetDummyImmediate();
    fx.notifyHit('crucio', '#2be84a', ponto.clone(), dir.clone(), boneco, null);
    out.acerto = { impacto: fx.efeitosModelo.length - m0, marca: !!ab.crucioModelo };
    // Arquivo real: gota no voo, estouro com núcleo e coroa, três chamas e brasas no queimando.
    M.registrar('confringo', 'assets/models/efeito-confringo.glb');
    await ate(() => M.pronto('confringo'));
    scene.pause();
    const origem = new THREE.Vector3(0, 1.3, 0);
    fx.launchProjectile('confringo', AFRAME.components['efeitos-feiticos'].meta.confringo, '#ff7b00',
      origem, new THREE.Vector3(0, 0, -1), { hit: false, distance: 30 });
    const proj = fx.activeProjectiles.at(-1);
    out.projetil = { modelo: !!proj.modelo, chamas: proj.flames.length,
      frente: (() => { proj.group.updateMatrixWorld(true); const c = new THREE.Box3().setFromObject(proj.modelo.raiz); return [+c.min.z.toFixed(2), +c.max.z.toFixed(2)]; })() };
    fx.activeProjectiles.pop();
    proj.group.parent.remove(proj.group);
    const n0 = fx.efeitosModelo.length;
    fx.desenharImpacto('confringo', P, N, 'simples', true);
    const imp = fx.efeitosModelo[n0];
    const { nucleo, coroa } = imp.nos;
    const passo = dt => { imp.atualizar(dt); return { n: +nucleo.scale.x.toFixed(2), c: +coroa.scale.x.toFixed(2) }; };
    out.impacto = { t0: passo(0), t008: passo(0.08), t02: passo(0.12), vivo035: imp.atualizar(0.149), fim: imp.atualizar(0.002) };
    M.animar(fx.efeitosModelo, 1);
    // Diffindo real: lâmina girada pelo corte e lascas que se afastam da mesma origem.
    M.registrar('diffindo', 'assets/models/efeito-diffindo.glb');
    await ate(() => M.pronto('diffindo'));
    fx.launchProjectile('diffindo', AFRAME.components['efeitos-feiticos'].meta.diffindo, '#2563eb',
      origem, new THREE.Vector3(0, 0, -1), { hit: false, distance: 30 }, { angulo: Math.PI / 2 });
    const projD = fx.activeProjectiles.pop();
    projD.group.parent.remove(projD.group);
    const giroD = new THREE.Euler().setFromQuaternion(projD.modelo.raiz.quaternion).z;
    const nd = fx.efeitosModelo.length;
    fx.desenharImpacto('diffindo', P, N, 'simples', true, Math.PI / 4);
    const impD = fx.efeitosModelo[nd];
    impD.atualizar(0.1);
    const ps = ['lasca-1', 'lasca-2', 'lasca-3'].map(n => impD.nos[n].position.clone());
    out.diffindoModelo = { projetil: !!projD.modelo, giro: +giroD.toFixed(3),
      angulo: +new THREE.Euler().setFromQuaternion(impD.raiz.quaternion).z.toFixed(3),
      afastadas: Math.min(ps[0].distanceTo(ps[1]), ps[1].distanceTo(ps[2]), ps[0].distanceTo(ps[2])), viva02: impD.atualizar(0.1) };
    const p02 = impD.nos['lasca-1'].position.clone();
    let opacidade02 = 1;
    impD.raiz.traverse(o => { if (o.material) opacidade02 = Math.min(opacidade02, o.material.opacity); });
    out.diffindoModelo.sumindo02 = opacidade02 < 1 && opacidade02 > 0;
    out.diffindoModelo.paradas = impD.atualizar(0.05) && impD.nos['lasca-1'].position.distanceTo(p02) < 1e-9;
    out.diffindoModelo.fim = impD.atualizar(0.05);
    M.animar(fx.efeitosModelo, 1);
    // Crucio real: feixe de 3 m, marca no boneco.
    M.registrar('crucio', 'assets/models/efeito-crucio.glb');
    await ate(() => M.pronto('crucio') && M.pronto('crucio', 'feixe'));
    fx.launchContinuousBeam('crucio', AFRAME.components['efeitos-feiticos'].meta.crucio, '#2be84a', origem,
      new THREE.Vector3(0, 0, -1), { hit: false, obstacle: { normal: N }, distance: 3, point: new THREE.Vector3(0, 1.3, -3) });
    const feixe = fx.activeBeams.at(-1);
    fx.tick(0, 100);
    const f1 = feixe.modelo.nos['filamento-1'], f2 = feixe.modelo.nos['filamento-2'];
    const caixa = new THREE.Box3().setFromObject(feixe.modelo.raiz);
    out.crucioModelo = { feixe: !!feixe.modelo, nucleoVisivel: feixe.coreMesh.visible, comprimento: caixa.max.z - caixa.min.z,
      giraOposto: f1.rotation.z > 0 && f2.rotation.z < 0 };
    fx.activeBeams.pop();
    feixe.group.parent.remove(feixe.group);
    M.animar(fx.efeitosModelo, 1);
    ab.resetDummyImmediate();
    ab.triggerCrucio(false, false, new THREE.Vector3(1, 0, 0));
    const cm = ab.crucioModelo;
    const opac = no => { let o = 0; no.traverse(n => { if (n.material) o = Math.max(o, n.material.opacity); }); return o; };
    cm.atualizar(1);
    out.crucioModelo.espinhos1 = opac(cm.nos['espinhos-1']);
    cm.atualizar(1.5);
    out.crucioModelo.espinhos25 = opac(cm.nos['espinhos-1']);
    const deEspinhos = new Set();
    ['espinhos-1', 'espinhos-2'].forEach(k => cm.nos[k].traverse(n => { if (n.material) deEspinhos.add(n.material); }));
    let arcos = 0;
    cm.raiz.traverse(n => { if (n.material && !deEspinhos.has(n.material)) arcos = Math.max(arcos, n.material.opacity); });
    out.crucioModelo.arcos25 = arcos;
    // +Z da marca (peito aberto) voltado para quem lançou: o feitiço veio em +X, o jogador está em -X.
    cm.raiz.updateMatrixWorld(true);
    const peito = new THREE.Vector3(0, 0, 1).transformDirection(cm.raiz.matrixWorld);
    out.crucioModelo.peito = peito.dot(new THREE.Vector3(-1, 0, 0));
    ab.resetDummyImmediate();
    scene.play();
    await esperar(100); // passa o quadro da troca de base, que apaga fogo novo
    ab.resetDummyImmediate();
    boneco.setAttribute('queimando', '');
    const q = boneco.components.queimando;
    q.acender('completa');
    out.queimando = { focos: q.chamas.length, modelos: q.chamas.every(c => c.modelo && c.modelo.peca === 'chama'),
      brasas: q.brasas.length, brasaModelo: q.brasas.every(b => b.modelo),
      profundidades: q.chamas.map(c => +c.modelo.raiz.position.z.toFixed(2)) };
    const b0q = q.brasas.length;
    await ate(() => q.brasas.length > 0 && q.estado && q.estado.pulso > 1, 4000);
    out.queimando.pulsoSoltou = q.brasas.length > 0;
    const subida = q.brasas[0] ? q.brasas[0].modelo.raiz.position.y : 0;
    await esperar(150);
    out.queimando.sobe = q.brasas[0] ? q.brasas[0].modelo.raiz.position.y > subida : false;
    // Focos no tronco dos dois bonecos: dentro da largura da cintura, ponta abaixo do topo no pico do
    // tremor e do pulso, e a chama do quadril termina antes do foco do ombro.
    out.tronco = [];
    for (const id of ['training-dummy', 'espantalho']) {
      const el = document.getElementById(id);
      const t = el.components['alvo-boneco'].troncoLocal();
      if (!el.components.queimando) el.setAttribute('queimando', '');
      const qq = el.components.queimando;
      qq.acender('completa');
      const focos = qq.chamas.map(c => ({ x: c.modelo.raiz.position.x, y: c.modelo.raiz.position.y, ponta: c.modelo.raiz.position.y + c.base * 0.72 * 1.38 }));
      out.tronco.push({ id, largura: +t.meiaLargura.toFixed(2), topo: +t.topo.toFixed(2),
        dentro: focos.every(f => Math.abs(f.x - t.x) <= t.meiaLargura + 1e-6),
        abaixoDoTopo: focos.every(f => f.ponta <= t.topo + 1e-6),
        separados: focos[1].ponta < focos[2].y,
        alturas: focos.map(f => +f.y.toFixed(2)), pontas: focos.map(f => +f.ponta.toFixed(2)) });
      qq.apagar();
    }
    q.apagar();
    out.queimando.apagou = { focos: q.chamas.length, brasas: q.brasas.length, filhos: q.grupo.children.length };
    // Sem o modelo: três focos sólidos procedurais, sem planos.
    M.registrar('confringo', null);
    q.acender('simples');
    const planos = []; q.grupo.traverse(n => { if (n.isMesh && n.geometry.type === 'PlaneGeometry') planos.push(n); });
    out.procedural = { focos: q.chamas.length, semModelo: q.chamas.every(c => !c.modelo), planos: planos.length, brasas: q.brasas.length };
    q.apagar();
    M.registrar('confringo', 'assets/models/efeito-confringo.glb');
    out.raio = ab.efeitosModelo.flatMap(i => malhas(i.raiz)).filter(m => m.name !== 'spell-ignore-raycast').length;
    return out;
  });

  check('Confringo, Diffindo e Crucio listados; os GLB reais carregam com as peças', r.listados === 'confringo,diffindo,crucio' && r.real && r.diffindoReal === 'impacto,marca,projetil' &&
    r.crucioReal === 'feixe,impacto,marca' &&
    r.pecasReais === 'brasa,chama,impacto,projetil', JSON.stringify([r.listados, r.real, r.pecasReais, r.diffindoReal, r.crucioReal]));
  check('Sem modelo, fica o impacto procedural', r.semModelo.bursts === 1 && r.semModelo.modelos === 0, JSON.stringify(r.semModelo));
  check('Carrega e prepara as peças', r.carregou && r.pecas === 'impacto,marca', JSON.stringify(r));
  check('Carga única: o arquivo é pedido uma vez e não é refeito', pedidos === 1 && r.mesmoRegistro, String(pedidos));
  check('Clona a cada impacto, com geometria compartilhada e material próprio', r.clones.n === 2 && r.clones.bursts === 0 &&
    r.clones.geometria && r.clones.material && r.clones.pai, JSON.stringify(r.clones));
  check('Malhas ignoradas pelos raios', r.clones.nomes, JSON.stringify(r.clones));
  check('Material sem luz com a cor de Emission', r.clones.basico && r.clones.cor === '1,0.48,0', JSON.stringify(r.clones));
  check('-Z no sentido do feitiço e +Y para cima', r.eixos.frente.join() === '0,0,-1' && r.eixos.cima.join() === '0,1,0' &&
    r.lado.join() === '1,0,0' && r.chao.join() === '0,-1,0', JSON.stringify([r.eixos, r.lado, r.chao]));
  check('Escala cresce, ação do arquivo move a peça e a duração cobre a ação',
    r.anima.e1 > r.anima.e0 && r.anima.y1 > r.anima.y0 + 0.05 && r.anima.o1 > 0.5 && r.anima.vivoAntesDaAcao, JSON.stringify(r.anima));
  check('Some e sai de cena no fim', r.fim.restantes === 0 && r.fim.fora && r.fim.opacidade < 0.01, JSON.stringify(r.fim));
  check('Completa maior', r.completa > 1.2, String(r.completa));
  check('Arquivo com falha volta ao procedural', r.falhou && r.posFalha.bursts === 1 && r.posFalha.modelos === 0, JSON.stringify(r));
  check('Boneco: Confringo em modelo, sem o estouro procedural', r.confringo.peca === 'impacto' && r.confringo.mundo && r.confringo.procedural === 0,
    JSON.stringify(r.confringo));
  check('Boneco: Diffindo com marca presa, no máximo 6, sem rasgo procedural', r.diffindo.marcas === 6 && r.diffindo.rasgos === 0 &&
    r.diffindo.preso && r.diffindo.escala[0] === 0.3 && r.diffindo.escala[1] === 0.75, JSON.stringify(r.diffindo));
  check('Boneco: Crucio com marca em laço no lugar da grade', r.crucio.modelo && !r.crucio.aura && r.crucio.laco &&
    r.crucioPromovido === 1.3 && r.crucioVivo, JSON.stringify(r));
  check('Boneco: marca do Crucio sai no fim do dano', r.crucioEncerra, '');
  check('Boneco: troca de base deixa o estouro no mundo e tira as peças presas', r.base.estouroNaCena && r.base.presos === 0, JSON.stringify(r.base));
  check('Acerto de Crucio desenha impacto e marca em modelo', r.acerto.impacto === 1 && r.acerto.marca, JSON.stringify(r.acerto));
  check('Peças do boneco ignoradas pelos raios', r.raio === 0, String(r.raio));
  check('GLB real: gota no voo no lugar da bola procedural, cauda para trás', r.projetil.modelo && r.projetil.chamas === 0 &&
    r.projetil.frente[1] > 0.3, JSON.stringify(r.projetil));
  check('GLB real: núcleo cheio em 0,08 s, coroa cresce até 0,35 s e o estouro acaba', r.impacto.t0.n < 0.5 && r.impacto.t008.n === 1 &&
    r.impacto.t02.c > r.impacto.t008.c && r.impacto.vivo035 && !r.impacto.fim, JSON.stringify(r.impacto));
  check('GLB real: três chamas sólidas em profundidades diferentes e brasas ao acender', r.queimando.focos === 3 && r.queimando.modelos &&
    new Set(r.queimando.profundidades).size === 3 && r.queimando.brasas === 6 && r.queimando.brasaModelo, JSON.stringify(r.queimando));
  check('Brasas sobem e voltam a cada pulso', r.queimando.pulsoSoltou && r.queimando.sobe, JSON.stringify(r.queimando));
  check('Boneco e espantalho: focos no tronco, ponta abaixo do topo no pulso, quadril e ombro separados',
    r.tronco.length === 2 && r.tronco.every(t => t.dentro && t.abaixoDoTopo && t.separados && t.largura > 0.15 && t.largura < 0.35),
    JSON.stringify(r.tronco));
  check('Apagar tira chamas e brasas na hora', r.queimando.apagou.focos === 0 && r.queimando.apagou.brasas === 0 &&
    r.queimando.apagou.filhos === 0, JSON.stringify(r.queimando.apagou));
  check('Sem o GLB: três focos sólidos procedurais, sem planos', r.procedural.focos === 3 && r.procedural.semModelo &&
    r.procedural.planos === 0 && r.procedural.brasas === 3, JSON.stringify(r.procedural));
  check('Diffindo real: lâmina e impacto girados pelo corte; lascas se dispersam por 0,2 s, já sumindo, e acabam até 0,30 s', r.diffindoModelo.projetil &&
    r.diffindoModelo.giro === 1.571 && r.diffindoModelo.angulo === 0.785 && r.diffindoModelo.afastadas > 0.1 &&
    r.diffindoModelo.viva02 && r.diffindoModelo.sumindo02 && r.diffindoModelo.paradas && !r.diffindoModelo.fim, JSON.stringify(r.diffindoModelo));
  check('Crucio real: feixe esticado até o alvo, filamentos girando, espinhos somem em 2 s e peito voltado para quem lança',
    r.crucioModelo.feixe && !r.crucioModelo.nucleoVisivel && Math.abs(r.crucioModelo.comprimento - 3) < 0.01 && r.crucioModelo.giraOposto &&
    r.crucioModelo.espinhos1 > 0.5 && r.crucioModelo.espinhos25 === 0 && r.crucioModelo.arcos25 > 0.5 && r.crucioModelo.peito > 0.99,
    JSON.stringify(r.crucioModelo));
  check('Sem erros de página', erros.length === 0, erros.join(' | '));
}).catch(e => { console.error(e); process.exitCode = 1; }).finally(() => {
  for (const linha of resultados) console.log(linha.filter(Boolean).join(' · '));
  if (!resultados.length || resultados.some(l => l[0] !== 'PASSA')) process.exitCode = 1;
  else console.log('modelos-efeito: ok');
});
