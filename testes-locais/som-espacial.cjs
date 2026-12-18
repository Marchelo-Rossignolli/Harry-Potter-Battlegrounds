// Ensaio do som espacial: nada toca antes do gesto; depois, cada linha do sound map dispara a sua
// fonte (contagem do sistema som) e os sons posicionais usam PositionalAudio com HRTF.
const assert = require('node:assert/strict');
const { comNavegador, prepararMesa } = require('./entrada-mesa.cjs');

comNavegador(async (browser, url) => {
  const { page, errors, draw } = await prepararMesa(browser, url);
  const contagem = () => page.evaluate(() => ({ ...document.querySelector('a-scene').systems.som.contagem }));

  // 1. Política de autoplay: sem gesto, nenhum AudioContext é criado.
  const antes = await page.evaluate(() => {
    const som = document.querySelector('a-scene').systems.som;
    return { pronto: som.pronto, ctx: Boolean(som.ctx) };
  });
  assert.deepEqual(antes, { pronto: false, ctx: false }, 'áudio iniciou antes do gesto');
  console.log('PASS sem áudio antes do gesto');

  // 2. Primeiro gesto (traço com o botão direito) libera o áudio; os ambientes começam.
  await page.evaluate(() => document.querySelector('a-scene')
    .setAttribute('som-ambiente', { passaros: true, intervaloMin: 0.2, intervaloMax: 0.4 }));
  await draw('bombarda');
  await page.waitForFunction(() => document.querySelector('a-scene').systems.som.pronto);
  assert.equal(await page.evaluate(() => document.querySelector('a-scene').systems.som.ctx.state), 'running');
  // O primeiro canto sai 6–15 s após o início; o ensaio o antecipa.
  await page.evaluate(() => { document.querySelector('a-scene').components['som-ambiente'].proximoPassaro = 0; });
  await page.waitForTimeout(800);
  let c = await contagem();
  assert.equal(c.vento, 1);
  assert.equal(c.lanterna, 6);
  assert.equal(c.estandartes, 1);
  assert(c.passaro >= 1, 'pássaros não cantaram');
  assert(c['zumbido-traco'] >= 1, 'traço sem zumbido');
  console.log('PASS gesto libera o áudio; ambiente e zumbido do traço', JSON.stringify(c));

  // 3. Disparo real: conjuração, voo espacial e impacto no boneco.
  await page.click('#fire-spell');
  await page.waitForFunction(() => document.querySelector('a-scene').systems.som.contagem['voo-bombarda']);
  const espacial = await page.evaluate(() => {
    const som = document.querySelector('a-scene').systems.som;
    const voo = Array.from(som.ativos).find(f => f.nome === 'voo-bombarda');
    return voo && { tipo: voo.audio?.type, hrtf: voo.audio?.panner.panningModel, modelo: voo.audio?.panner.distanceModel };
  });
  assert.deepEqual(espacial, { tipo: 'Audio', hrtf: 'HRTF', modelo: 'inverse' });
  await page.waitForFunction(() => document.querySelector('a-scene').systems.som.contagem['impacto-bombarda'], null, { timeout: 5000 });
  console.log('PASS bombarda: conjuração, voo em PositionalAudio/HRTF e impacto');

  // 4. Os demais feitiços pelo evento de disparo, mirando o boneco a partir da cabeça.
  for (const feitico of ['confringo', 'levioso', 'crucio', 'expelliarmus', 'diffindo']) {
    await page.evaluate((feitico) => {
      const scene = document.querySelector('a-scene');
      scene.emit('feitico-disparado', { feitico, origem: { x: 0, y: 1.2, z: -0.5 }, direcao: { x: 0, y: 0, z: -1 } }, false);
    }, feitico);
    await page.waitForFunction((f) => document.querySelector('a-scene').systems.som.contagem['impacto-' + f], feitico, { timeout: 6000 });
    await page.waitForTimeout(300);
  }
  await page.waitForFunction(() => document.querySelector('a-scene').systems.som.contagem.fogo, null, { timeout: 4000 });
  c = await contagem();
  for (const f of ['levioso', 'bombarda', 'crucio', 'expelliarmus', 'confringo', 'diffindo']) {
    assert(c['conjuracao-' + f] >= 1, 'sem conjuração ' + f);
    assert(c['impacto-' + f] >= 1, 'sem impacto ' + f);
  }
  assert(c.palha >= 1, 'boneco sem som de palha');
  console.log('PASS conjuração, impacto, palha e fogo do Confringo', JSON.stringify(c));

  // 5. Laços reais do laco-feiticos: fonte no meio do fio (ponta → alvo), sibilo sustentado no
  // Wingardium, tensão no Accio, soltura do gatilho no Accio sem som de soltar, puxada que segue o alvo.
  const lacar = (feitico, indice) => page.evaluate(([feitico, indice]) => {
    const scene = document.querySelector('a-scene');
    const objeto = Array.from(scene.querySelectorAll('.objeto-lancavel'), el => el.components['objeto-lancavel'])[indice];
    const tip = scene.querySelector('#wand-tip').object3D;
    tip.updateWorldMatrix(true, false);
    const origem = tip.getWorldPosition(new THREE.Vector3());
    const direcao = objeto.centro(new THREE.Vector3()).sub(origem).normalize();
    scene.emit('feitico-disparado', { feitico, laco: true, disparo: 5000 + indice, origem, direcao }, false);
  }, [feitico, indice]);
  const fonteViva = (nome) => page.evaluate((nome) => {
    const som = document.querySelector('a-scene').systems.som;
    const fonte = Array.from(som.ativos).find(f => f.nome === nome && !f.parado);
    if (!fonte) return null;
    const p = fonte.audio.getWorldPosition(new THREE.Vector3());
    return { x: p.x, y: p.y, z: p.z };
  }, nome);
  const meioDoFio = () => page.evaluate(() => {
    const scene = document.querySelector('a-scene');
    const laco = scene.components['laco-feiticos'].laco;
    const tip = scene.querySelector('#wand-tip').object3D;
    const a = tip.getWorldPosition(new THREE.Vector3());
    const b = laco.objeto.centro(new THREE.Vector3());
    return a.add(b).multiplyScalar(0.5);
  });
  const perto = (a, b, tol, msg) => assert(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < tol, msg + ' ' + JSON.stringify([a, b]));

  await lacar('wingardium-leviosa', 4);  // caixote (3.15, -4.8)
  await page.waitForTimeout(400);
  const fioW = await fonteViva('laco-wingardium-sustentado');
  assert(fioW, 'Wingardium sem sibilo sustentado');
  perto(fioW, await meioDoFio(), 0.1, 'sibilo fora do meio do fio');
  let soltar = (await contagem())['laco-soltar'] || 0;
  await page.evaluate(() => document.querySelector('a-scene').emit('feitico-solto', { feitico: 'wingardium-leviosa', velocidade: null }, false));
  await page.waitForTimeout(250);
  assert.equal((await contagem())['laco-soltar'], soltar + 1, 'arremesso sem som de soltar');
  assert.equal(await fonteViva('laco-wingardium-sustentado'), null, 'sibilo continuou após o arremesso');
  console.log('PASS Wingardium: laçar no alvo, sibilo sustentado no fio, soltar no arremesso');

  await page.evaluate(() => document.querySelector('a-scene').setAttribute('laco-feiticos', 'puxadaAutomaticaMesa', false));
  await lacar('accio', 5);  // balde (2.35, -2.2)
  await page.waitForTimeout(150);
  assert(await fonteViva('laco-accio-tensao'), 'Accio sem tensão sustentada');
  perto(await fonteViva('laco-accio-tensao'), await meioDoFio(), 0.1, 'tensão fora do meio do fio');
  soltar = (await contagem())['laco-soltar'];
  await page.evaluate(() => document.querySelector('a-scene').emit('feitico-solto', { feitico: 'accio', velocidade: null }, false));
  await page.waitForTimeout(150);
  assert.equal((await contagem())['laco-soltar'], soltar, 'soltura do gatilho no Accio tocou soltar');
  assert(await fonteViva('laco-accio-tensao'), 'tensão parou com o Accio ainda aberto');
  await page.evaluate(() => document.querySelector('a-scene').setAttribute('laco-feiticos', 'puxadaAutomaticaMesa', true));
  await page.waitForFunction(() => document.querySelector('a-scene').systems.som.contagem['laco-puxao']);
  const amostras = [];
  for (let i = 0; i < 3; i++) {
    const p = await page.evaluate(() => {
      const scene = document.querySelector('a-scene');
      const som = scene.systems.som;
      const fonte = Array.from(som.ativos).find(f => f.nome === 'laco-puxao' && !f.parado);
      const balde = Array.from(scene.querySelectorAll('.objeto-lancavel'), el => el.components['objeto-lancavel'])[5];
      if (!fonte) return null;
      const a = fonte.audio.getWorldPosition(new THREE.Vector3());
      const b = balde.el.object3D.getWorldPosition(new THREE.Vector3());
      return { dx: Math.hypot(a.x - b.x, a.z - b.z), z: b.z };
    });
    if (p) amostras.push(p);
    await page.waitForTimeout(60);
  }
  assert(amostras.length >= 2 && amostras.every(a => a.dx < 0.05), 'puxão não segue o objeto ' + JSON.stringify(amostras));
  await page.waitForFunction(() => document.querySelector('a-scene').systems.som.contagem['laco-chegada'], null, { timeout: 5000 });
  assert.equal(await fonteViva('laco-puxao'), null, 'puxão continuou após a chegada');
  assert.equal(await fonteViva('laco-accio-tensao'), null, 'tensão continuou após a puxada');
  console.log('PASS Accio: tensão no fio, soltura sem som, puxão seguindo o balde até a chegada', JSON.stringify(amostras));

  // 6. Completa, alvos, interface e passos.
  const antesDaConfirmacao = await page.evaluate(() => {
    const scene = document.querySelector('a-scene');
    scene.emit('feitico-conjuracao', { feitico: 'bombarda', disparo: 999, tipo: 'completa' }, false);
    scene.emit('feitico-conjuracao', { feitico: 'bombarda', disparo: 999, tipo: 'completa' }, false);
    scene.emit('casa-escolhida', { casa: 'sonserina' }, false);
    // Os estados visuais e um resultado não confirmado são silenciosos.
    scene.emit('voz-estado', { estado: 'ouvindo' }, false);
    scene.emit('voz-estado', { estado: 'indisponivel' }, false);
    scene.emit('voz-estado', { estado: 'confirmado' }, false);
    scene.emit('feitico-voz', { feitico: 'bombarda', confirmado: false }, false);
    const antes = scene.systems.som.contagem['voz-confirmado'] || 0;
    scene.emit('feitico-voz', { feitico: 'bombarda', confirmado: true, depoisDoDisparo: false }, false);
    // O minigame reaproveita o acorde de retorno com uma identificação distinta.
    scene.components['som-interface'].voz('confirmado');
    const menu = scene.querySelector('#vr-menu');
    menu.emit('menu-aberto', { modo: 'teste' }, true);
    menu.emit('menu-clique', { id: 'aba-microfone', ponto: new THREE.Vector3(0.2, 1.4, -1) }, true);
    menu.emit('menu-clique', { id: 'fechar', ponto: null }, true);
    menu.emit('menu-fechado', {}, true);
    const objetos = Array.from(scene.querySelectorAll('.objeto-lancavel'), el => el.components['objeto-lancavel']);
    const balde = objetos.find(o => o.tipo === 'balde');
    const caixote = objetos.find(o => o.tipo === 'caixote');
    balde.el.object3D.position.y = 1.2;
    balde.velocidade.set(0, -4, 0);
    balde.parado = false;
    caixote.quebrar();
    return antes;
  });
  assert.equal(antesDaConfirmacao, 0, 'Estado visual ou fala não confirmada disparou áudio');
  await page.keyboard.press('e');
  await page.keyboard.down('w');
  await page.waitForTimeout(1500);
  await page.keyboard.up('w');
  c = await contagem();
  assert.equal(c['conjuracao-completa'], 1, 'camada completa repetida ou ausente');
  assert.equal(c['clique-menu'], 2, 'clique do painel ausente ou repetido');
  assert.equal(c['voz-ouvindo'] || 0, 0, 'Escuta com aviso sonoro');
  assert.equal(c['voz-indisponivel'] || 0, 0, 'Indisponibilidade com aviso sonoro');
  assert.equal(c['voz-confirmado'], 1, 'A confirmação efetiva deve tocar uma vez');
  assert.equal(c['cesta-marcada'], 1, 'Acorde da cesta com identificação própria');
  for (const nome of ['laco-wingardium', 'laco-accio', 'casa-escolhida',
    'objeto-quique', 'menu-aberto', 'menu-fechado', 'objeto-quebrado', 'folha-grimorio', 'passo']) {
    assert(c[nome] >= 1, 'sem som ' + nome);
  }
  console.log('PASS completa, objetos, interface e passos', JSON.stringify(c));

  // 7. Fontes terminadas são liberadas: só os loops contínuos permanecem.
  await page.evaluate(() => document.querySelector('a-scene')
    .setAttribute('som-ambiente', { intervaloMin: 60, intervaloMax: 60 }));
  await page.evaluate(() => { document.querySelector('a-scene').components['som-ambiente'].proximoPassaro = Infinity; });
  // O balde puxado pelo Accio volta a cair e quica depois da flutuação: espera o pátio silenciar.
  await page.waitForFunction(() => document.querySelector('a-scene').systems.som.ativos.size === 8, null, { timeout: 20000 })
    .catch(() => {});
  const restantes = await page.evaluate(() => Array.from(document.querySelector('a-scene').systems.som.ativos, f => f.nome));
  const esperados = ['vento', 'lanterna', 'estandartes'];
  assert(restantes.every(n => esperados.includes(n)), 'fontes presas: ' + restantes.join(', '));
  assert.equal(restantes.length, 8);
  assert.deepEqual(errors, []);
  console.log('PASS fontes liberadas e sem erros de página');
});
