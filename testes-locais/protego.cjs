// Ensaio do Protego como parry: impacto sem Protego, bloqueio parcial (metade do dano), barreira
// que expira em 1 s mesmo segurada, recarga com sinal visual, parry perfeito com Estupefaça quando o
// botão continua segurado, parry perfeito encerrado de forma síncrona pelo ouvinte do evento (sem
// recarga e sem Estupefaça pendente), dois parries perfeitos seguidos, a trava contra apertos
// repetidos depois de um aperto não perfeito e o atacante de treino na estação (espantalho,
// aviso, atordoamento e falta do modelo).
// Uso, a partir da raiz do repositório: node testes-locais/protego.cjs
const assert = require('node:assert/strict');
const { comNavegador } = require('./ambiente.cjs');

comNavegador(async (navegador, base) => {
  const page = await navegador.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(30000);
  const erros = [];
  page.on('pageerror', e => erros.push(String(e)));
  await page.goto(base);
  await page.waitForFunction(() => document.querySelector('a-scene')?.renderStarted &&
    document.querySelector('a-scene').components['escudo-protego'] &&
    document.querySelector('#lancador-treino')?.components['lancador-treino']);

  await page.evaluate(() => {
    const scene = document.querySelector('a-scene');
    window.qa = { scene, escudo: scene.components['escudo-protego'], eventos: [] };
    for (const nome of ['protego-ativado', 'protego-desativado', 'protego-bloqueio', 'jogador-atingido',
      'protego-expirado', 'protego-recarga', 'protego-negado',
      'estupefaca-disparado', 'estupefaca-acerto', 'projetil-lancado']) {
      scene.addEventListener(nome, e => qa.eventos.push({ nome, ...e.detail,
        atacante: e.detail?.atacante?.id || e.detail?.alvo?.id || null, alvo: undefined }));
    }
    // Projétil que nasce `distancia` m à frente do centro do jogador e vem na direção dele.
    qa.lancar = (distancia, atacante = null) => {
      const centro = qa.escudo.centroJogador(new THREE.Vector3());
      const origem = centro.clone().add(new THREE.Vector3(0, 0, -distancia));
      return qa.escudo.lancar({ origem, velocidade: 6, dano: 10, atacante });
    };
    qa.limpar = () => { qa.eventos.length = 0; };
    qa.de = nome => qa.eventos.filter(e => e.nome === nome);
  });

  const esperarResultado = () => page.waitForFunction(() => qa.ultimo && qa.ultimo.resultado !== null)
    .then(() => page.evaluate(() => qa.ultimo.resultado));
  const eventos = nome => page.evaluate(n => qa.de(n), nome);
  const pausa = ms => page.waitForTimeout(ms);

  // 1. Sem Protego, o projétil atinge o jogador com o dano inteiro.
  await page.evaluate(() => { qa.limpar(); qa.ultimo = qa.lancar(2.5); });
  assert.equal(await esperarResultado(), 'atingido');
  const [cheio] = await eventos('jogador-atingido');
  assert.equal(cheio.dano, 10);
  assert.equal(cheio.reducao, 0);

  // 2. Bloqueio parcial: Protego ligado há mais que o tempo perfeito reduz o dano pela metade.
  await page.keyboard.down('KeyF');
  await page.evaluate(() => qa.scene.emit('protego-inicio', { origem: 'controle' }));
  assert.ok(await page.evaluate(() => qa.escudo.estaAtivo() && qa.escudo.barreira.visible));
  assert.equal((await eventos('protego-ativado')).length, 1, 'início repetido não emite de novo');
  await pausa(300);
  await page.evaluate(() => { qa.limpar(); qa.ultimo = qa.lancar(1.4); });
  assert.equal(await esperarResultado(), 'parcial');
  const [parcial] = await eventos('protego-bloqueio');
  assert.equal(parcial.perfeito, false);
  assert.equal(parcial.reducao, 0.5);
  const [meio] = await eventos('jogador-atingido');
  assert.equal(meio.dano, 5);
  assert.equal(meio.danoOriginal, 10);
  assert.equal((await eventos('estupefaca-disparado')).length, 0);

  // 3. Expira em cerca de 1 s mesmo com F segurado e entra em recarga, com o anel visível.
  await page.waitForFunction(() => qa.de('protego-expirado').length === 1, null, { timeout: 3000 });
  const expirou = await page.evaluate(() => ({
    ativo: qa.escudo.estaAtivo(),
    duracao: qa.de('protego-desativado')[0].duracao,
    motivo: qa.de('protego-desativado')[0].motivo,
    recarga: qa.de('protego-recarga').length,
    anel: qa.escudo.indicador.visible
  }));
  assert.equal(expirou.ativo, false);
  assert.equal(expirou.motivo, 'expirado');
  assert.ok(expirou.duracao >= 1 && expirou.duracao < 1.3, `duração ${expirou.duracao}`);
  assert.equal(expirou.recarga, 1);
  assert.ok(expirou.anel);
  await page.keyboard.up('KeyF');

  // 4. Durante a recarga o Protego é negado; depois dela volta a funcionar e o anel some.
  await page.evaluate(() => { qa.limpar(); qa.scene.emit('protego-inicio'); });
  assert.equal(await page.evaluate(() => qa.escudo.estaAtivo()), false);
  assert.equal((await eventos('protego-negado')).length, 1);
  await page.waitForFunction(() => !qa.escudo.emRecarga() && !qa.escudo.indicador.visible, null, { timeout: 3000 });
  await pausa(100);

  // 5. Parry perfeito com o botão ainda segurado: nenhum dano, Estupefaça atordoa o atacante e,
  //    ao soltar, não há recarga.
  await page.evaluate(() => {
    qa.limpar();
    qa.atordoou = null;
    const alvo = document.querySelector('#lancador-treino');
    alvo.addEventListener('atordoado', e => { qa.atordoou = e.detail; }, { once: true });
    qa.ultimo = qa.lancar(1.15, alvo);   // 0,25 m até a barreira, a 6 m/s: cerca de 40 ms
    qa.scene.emit('protego-inicio', { origem: 'controle' });
  });
  assert.equal(await esperarResultado(), 'perfeito');
  await page.waitForFunction(() => qa.atordoou !== null);
  await page.evaluate(() => qa.scene.emit('protego-fim'));
  const perfeito = await page.evaluate(() => ({
    bloqueio: qa.de('protego-bloqueio')[0],
    atingido: qa.de('jogador-atingido').length,
    estupefaca: qa.de('estupefaca-acerto').length,
    recarga: qa.de('protego-recarga').length,
    duracao: qa.atordoou.duracao,
    atordoado: document.querySelector('#lancador-treino').components['lancador-treino'].atordoado()
  }));
  assert.equal(perfeito.bloqueio.perfeito, true);
  assert.equal(perfeito.bloqueio.reducao, 1);
  assert.equal(perfeito.bloqueio.danoRecebido, 0);
  assert.equal(perfeito.atingido, 0);
  assert.equal(perfeito.estupefaca, 1);
  assert.equal(perfeito.recarga, 0, 'parry perfeito não entra em recarga');
  assert.equal(perfeito.duracao, 3);
  assert.ok(perfeito.atordoado);

  // 6. Parry perfeito encerrado de forma síncrona por quem ouve protego-bloqueio: anula o dano, não
  //    inicia recarga e não deixa Estupefaça pendente para o próximo Protego.
  await pausa(700);   // intervalo mínimo entre um Protego e o próximo perfeito
  await page.evaluate(() => {
    qa.limpar();
    qa.scene.addEventListener('protego-bloqueio', () => qa.scene.emit('protego-fim'), { once: true });
    qa.ultimo = qa.lancar(1.15, document.querySelector('#lancador-treino'));
    qa.scene.emit('protego-inicio');
  });
  assert.equal(await esperarResultado(), 'perfeito');
  await pausa(500);
  assert.equal((await eventos('estupefaca-disparado')).length, 0);
  assert.equal((await eventos('jogador-atingido')).length, 0);
  const sincrono = await page.evaluate(() => ({
    recarga: qa.de('protego-recarga').length,
    emRecarga: qa.escudo.emRecarga(),
    pendente: qa.escudo.estupefacaPendente
  }));
  assert.equal(sincrono.recarga, 0, 'encerramento síncrono após perfeito não inicia recarga');
  assert.equal(sincrono.emRecarga, false);
  assert.equal(sincrono.pendente, null, 'nenhum Estupefaça pendente');
  // O próximo Protego, segurado, não dispara um Estupefaça herdado.
  await page.evaluate(() => { qa.limpar(); qa.scene.emit('protego-inicio'); });
  await pausa(400);
  await page.evaluate(() => qa.scene.emit('protego-fim'));
  assert.equal((await eventos('estupefaca-disparado')).length, 0, 'Estupefaça herdado');
  await page.waitForFunction(() => !qa.escudo.emRecarga(), null, { timeout: 3000 });

  // 6b. Dois parries perfeitos seguidos: cada Protego começa ~100 ms antes do impacto e o segundo
  //     é apertado 150 ms depois de soltar o primeiro. O segundo também é perfeito.
  await pausa(700);
  const parry = async () => {
    await page.evaluate(() => {
      qa.ultimo = qa.lancar(1.5);   // 0,6 m até a barreira, a 6 m/s: cerca de 100 ms
      qa.scene.emit('protego-inicio');
    });
    const resultado = await esperarResultado();
    await page.evaluate(() => qa.scene.emit('protego-fim'));
    return resultado;
  };
  await page.evaluate(() => qa.limpar());
  assert.equal(await parry(), 'perfeito');
  await pausa(150);
  assert.equal(await parry(), 'perfeito', 'segundo parry perfeito logo após o primeiro');
  assert.equal((await eventos('protego-recarga')).length, 0);
  assert.equal((await eventos('jogador-atingido')).length, 0);

  // 6c. Trava contra repetição: depois de um aperto sem impacto (não perfeito), um novo aperto em
  //     menos de 0,6 s não pode ser perfeito. A recarga é zerada só para isolar a trava.
  await page.evaluate(() => qa.escudo.el.setAttribute('escudo-protego', 'recarga', 0));
  await pausa(700);
  await page.evaluate(() => { qa.limpar(); qa.scene.emit('protego-inicio'); qa.scene.emit('protego-fim'); });
  await pausa(150);
  assert.equal(await parry(), 'parcial', 'trava após aperto não perfeito');
  await page.evaluate(() => qa.escudo.el.setAttribute('escudo-protego', 'recarga', 1));

  // 6d. Limite da janela perfeita com relógio fixo (início em 44,250 s): 199 ms e 200 ms dão
  //     perfeito; 201 ms dá parcial. O cálculo em ponto flutuante não pode empurrar 200 ms para fora.
  const limites = await page.evaluate(() => {
    const e = qa.escudo;
    const salvo = { agora: e.agora, tFim: e.tFim, anterior: e.anteriorPerfeito, recarga: e.recargaAte };
    const resultados = {};
    for (const [rotulo, impacto] of [['199', 44.449], ['200', 44.45], ['201', 44.451]]) {
      e.tFim = 40; e.anteriorPerfeito = false; e.recargaAte = -Infinity;
      e.agora = 44.25;
      e.iniciar('ensaio');
      e.agora = impacto;
      resultados[rotulo] = e.impacto({ dano: 10 });
      e.terminar();
    }
    Object.assign(e, { agora: salvo.agora, tFim: salvo.tFim, anteriorPerfeito: salvo.anterior, recargaAte: salvo.recarga });
    return resultados;
  });
  assert.deepEqual(limites, { 199: 'perfeito', 200: 'perfeito', 201: 'parcial' });

  // 6e. Espantalho atacante: modelo carregado, no chão, voltado para a estação e longe dos objetos e
  //     do cenário; a linha da varinha até o jogador na estação não cruza nenhuma malha, nem a dele.
  //     Também confere o id e a classe: ele não é alvo da prova.
  await page.waitForFunction(() => document.querySelector('#lancador-treino').components['lancador-treino'].modelo
    && document.querySelector('#field-bounds').getObject3D('mesh'));
  const posto = await page.evaluate(() => {
    const el = document.querySelector('#lancador-treino');
    const c = el.components['lancador-treino'];
    qa.scene.object3D.updateMatrixWorld(true);
    const caixa = new THREE.Box3().setFromObject(c.modelo);
    const ponta = c.energia.getWorldPosition(new THREE.Vector3());
    const e = c.data.estacao;
    const peito = new THREE.Vector3(e.x, 1.15, e.z);
    const rumo = peito.clone().sub(ponta);
    const frente = el.object3D.getWorldDirection(new THREE.Vector3());
    const ateEstacao = new THREE.Vector3(e.x, 0, e.z).sub(el.object3D.position).normalize();
    const obstaculos = [...document.querySelectorAll('#field-bounds, #training-dummy, .objeto-lancavel, .obstaculo-feitico')];
    const malhas = [];
    for (const o of obstaculos) o.object3D.traverse(n => { if (n.isMesh) malhas.push(n); });
    const proprias = [];
    c.modelo.traverse(n => { if (n.isMesh && n !== c.energia && n !== c.halo) proprias.push(n); });
    const tiro = new THREE.Raycaster(ponta, rumo.clone().normalize(), 0, rumo.length());
    const toques = tiro.intersectObjects(proprias, false).map(h => h.distance);
    // Folga em volta do corpo: raios horizontais, em várias alturas, a partir do eixo do espantalho.
    let folga = Infinity;
    for (const y of [0.3, 0.8, 1.3, 1.7]) for (let a = 0; a < 48; a++) {
      const dir = new THREE.Vector3(Math.cos(a * Math.PI / 24), 0, Math.sin(a * Math.PI / 24));
      const raio = new THREE.Raycaster(new THREE.Vector3(el.object3D.position.x, y, el.object3D.position.z), dir, 0, 3);
      folga = Math.min(folga, raio.intersectObjects(malhas, false)[0]?.distance ?? 3);
    }
    return { base: caixa.min.y, topo: caixa.max.y, ponta: ponta.toArray(), alinhamento: frente.dot(ateEstacao),
      cruzados: tiro.intersectObjects(malhas, false).length,
      toques, proprios: toques.filter(d => d > 0.05).length, folga, classe: el.className };
  });
  console.log('espantalho:', JSON.stringify(posto));
  assert.ok(Math.abs(posto.base) < 0.02, `pés em y = ${posto.base}`);
  assert.ok(posto.ponta[1] > 1 && posto.ponta[1] < 1.4, `disparo a ${posto.ponta[1]} m`);
  assert.ok(posto.alinhamento > 0.99, 'voltado para a estação');
  assert.equal(posto.cruzados, 0, 'linha de tiro livre');
  assert.equal(posto.proprios, 0, 'o disparo não cruza o próprio modelo');
  assert.ok(posto.folga > 0.5, `folga de ${posto.folga} m`);
  assert.equal(posto.classe, '');

  // 7. Atacante de treino: fora da estação não dispara; dentro dela, dispara contra o jogador.
  await pausa(3200);   // fim do atordoamento do passo 5
  await page.evaluate(() => {
    qa.limpar();
    qa.posicaoOriginal = document.querySelector('#player-rig').object3D.position.clone();
  });
  await pausa(1500);
  assert.equal((await eventos('projetil-lancado')).length, 0);
  await page.evaluate(() => {
    document.querySelector('#player-rig').object3D.position.set(4, 0, 0.5);
    // Registra o aviso quadro a quadro até o primeiro disparo.
    const c = document.querySelector('#lancador-treino').components['lancador-treino'];
    qa.avisos = [];
    c.atualizarVisual = new Proxy(c.atualizarVisual, { apply(f, eu, args) {
      f.apply(eu, args);
      qa.avisos.push({ t: eu.agora, carga: args[0], visivel: eu.energia.visible, escala: eu.energia.scale.x });
    } });
  });
  await page.waitForFunction(() => qa.de('projetil-lancado').some(e => e.atacante === 'lancador-treino'),
    null, { timeout: 8000 });
  await page.waitForFunction(() => qa.de('jogador-atingido').some(e => e.atacante === 'lancador-treino'),
    null, { timeout: 8000 });
  const aviso = await page.evaluate(() => {
    const fim = qa.avisos.findIndex((a, i) => i > 0 && a.carga < qa.avisos[i - 1].carga);
    const carga = qa.avisos.slice(0, fim < 0 ? undefined : fim).filter(a => a.carga > 0);
    const antes = qa.avisos.slice(0, fim < 0 ? undefined : fim).filter(a => a.carga === 0);
    return { visivel: carga.length > 1 && carga.every(a => a.visivel), ocioso: antes.some(a => a.visivel),
      inicial: carga[0]?.escala, final: carga.at(-1)?.escala, duracao: carga.at(-1)?.t - carga[0]?.t };
  });
  assert.ok(aviso.visivel && !aviso.ocioso, 'a esfera só aparece durante o aviso');
  assert.ok(aviso.final > aviso.inicial, 'a esfera cresce durante o aviso');

  // 7b. Atordoado: cinza, sem esfera e sem disparo até o fim; depois recupera as cores e a postura.
  const estado = () => page.evaluate(() => {
    const c = document.querySelector('#lancador-treino').components['lancador-treino'];
    return { atordoado: c.atordoado(), energia: c.energia.visible, inclinacao: c.modelo.rotation.x,
      original: c.materiais.every(m => m.material.color.equals(m.cor)) };
  });
  await page.evaluate(() => {
    qa.fim = 0;
    const el = document.querySelector('#lancador-treino');
    el.addEventListener('atordoado-fim', () => { qa.fim += 1; });
    qa.limpar();
    el.emit('atordoado', { duracao: 3 }, false);
  });
  await pausa(1000);
  const parado = await estado();
  assert.ok(parado.atordoado && !parado.original && parado.inclinacao > 0 && !parado.energia);
  assert.equal((await eventos('projetil-lancado')).length, 0, 'atordoado não dispara');
  await page.waitForFunction(() => qa.fim === 1, null, { timeout: 6000 });
  await pausa(200);
  const refeito = await estado();
  assert.ok(!refeito.atordoado && refeito.original && refeito.inclinacao === 0);
  await page.evaluate(() => document.querySelector('#player-rig').object3D.position.copy(qa.posicaoOriginal));

  assert.deepEqual(erros, []);
  // 8. Sem o modelo (GLB indisponível), o treino continua disparando e não gera erro.
  await page.close();
  const semModelo = await navegador.newPage();
  semModelo.on('pageerror', e => erros.push(String(e)));
  await semModelo.route('**/boneco-inimigo.glb', rota => rota.fulfill({ status: 404, body: '' }));
  await semModelo.goto(base);
  await semModelo.waitForFunction(() => document.querySelector('a-scene')?.renderStarted &&
    document.querySelector('#lancador-treino')?.components['lancador-treino']);
  await semModelo.evaluate(() => {
    window.atingido = false;
    document.querySelector('a-scene').addEventListener('jogador-atingido', () => { window.atingido = true; });
    document.querySelector('#player-rig').object3D.position.set(4, 0, 0.5);
  });
  await semModelo.waitForFunction(() => window.atingido, null, { timeout: 20000 });
  assert.equal(await semModelo.evaluate(() => Boolean(
    document.querySelector('#lancador-treino').components['lancador-treino'].modelo)), false);
  await semModelo.waitForFunction(() => document.querySelector('#scene-loading').hidden &&
    document.querySelector('a-scene').getAttribute('xr-mode-ui').enabled);
  assert.deepEqual(erros, []);

  console.log('protego: ok (espantalho, aviso, atordoado, sem modelo, atingido, parcial, expirado, recarga, perfeito + Estupefaça, fim síncrono, perfeitos seguidos, trava, limite 199/200/201 ms, estação)');
}).catch(erro => {
  console.error(erro);
  process.exit(1);
});
