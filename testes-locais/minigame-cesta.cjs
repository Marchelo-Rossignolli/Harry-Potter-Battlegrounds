// Ensaio do minigame da cesta (M1): posição sem interferir na prova nem no Protego, pontuação ao
// passar pelo aro de cima para baixo com Wingardium Leviosa, recusa de passagem de baixo para cima,
// Levioso e Accio na bola, bola indestrutível e sem dano, colisão com paredes e jogador, retorno
// automático ao ponto inicial e fallback em primitivas quando os GLBs retornam 404.
// Uso, a partir da raiz da worktree: node testes-locais/minigame-cesta.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { comNavegador } = require('./ambiente.cjs');

comNavegador(async (browser, url) => {
  const erros = [];
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(30000);
  page.on('pageerror', (e) => erros.push(String(e)));

  await page.goto(url);
  await page.waitForFunction(() =>
    document.querySelector('a-scene')?.renderStarted &&
    document.querySelector('#field-bounds')?.getObject3D('mesh') &&
    document.querySelector('#minigame-cesta')?.components['minigame-cesta']?.usandoModeloCesta &&
    document.querySelector('#minigame-cesta')?.components['minigame-cesta']?.usandoModeloBola &&
    document.querySelector('#bola-cesta')?.components['objeto-lancavel']);

  await page.evaluate(() => {
    const scene = document.querySelector('a-scene');
    const cesta = document.querySelector('#minigame-cesta').components['minigame-cesta'];
    const bola = document.querySelector('#bola-cesta').components['objeto-lancavel'];
    window.qa = { scene, cesta, bola, eventos: [], sonsConfirmados: 0 };
    for (const nome of ['cesta-marcada', 'cesta-bola-retornou', 'objeto-impacto', 'objeto-quebrado',
      'objeto-dano', 'laco-preso', 'laco-puxada', 'objeto-chegou']) {
      scene.addEventListener(nome, (e) => qa.eventos.push({ nome, detalhe: e.detail }));
    }
    const somIf = scene.components['som-interface'];
    if (somIf) {
      const orig = somIf.voz.bind(somIf);
      somIf.voz = (estado) => {
        if (estado === 'confirmado') qa.sonsConfirmados += 1;
        return orig(estado);
      };
    }
    qa.de = (nome) => qa.eventos.filter((e) => e.nome === nome);
    qa.limpar = () => { qa.eventos.length = 0; };
  });

  // 1. Posição confirmada em (-2, 0, 15,5): dentro da área da prova, fora da linha da prova e do Protego.
  const geometria = await page.evaluate(() => {
    const { scene, cesta, bola } = qa;
    scene.object3D.updateMatrixWorld(true);
    const aro = cesta.centroAroMundo(new THREE.Vector3());
    const area = cesta.el.object3D.position;
    const malhasCesta = [];
    cesta.el.object3D.traverse((n) => { if (n.isMesh && n.name !== 'spell-ignore-raycast') malhasCesta.push(n); });
    bola.el.object3D.traverse((n) => { if (n.isMesh && n.name !== 'spell-ignore-raycast') malhasCesta.push(n); });

    const cruzar = (a, b) => {
      const d = b.clone().sub(a);
      const raio = new THREE.Raycaster(a, d.clone().normalize(), 0, d.length());
      return raio.intersectObjects(malhasCesta, false).length;
    };
    const linhaPerto = cruzar(new THREE.Vector3(0, 1.2, 11.5), new THREE.Vector3(0, 1.2, 15.5));
    const linhaLonge = cruzar(new THREE.Vector3(0, 1.2, 11.5), new THREE.Vector3(0, 1.2, 19.0));
    const linhaProtego = cruzar(new THREE.Vector3(5.2, 1.175, -4.5), new THREE.Vector3(4.0, 1.15, 0.5));

    return {
      area: { x: area.x, y: area.y, z: area.z },
      aro: { x: +aro.x.toFixed(3), y: +aro.y.toFixed(3), z: +aro.z.toFixed(3) },
      bolaInicio: bola.el.object3D.position.toArray().map((n) => +n.toFixed(2)),
      glbCesta: cesta.usandoModeloCesta,
      glbBola: cesta.usandoModeloBola,
      noCentroAro: cesta.centroAroNode?.name ?? null,
      noRede: cesta.redeNode?.name ?? null,
      objetosProva: document.querySelectorAll('#objetos-prova .objeto-lancavel').length,
      linhaPerto, linhaLonge, linhaProtego,
    };
  });
  assert.deepEqual(geometria.area, { x: -2, y: 0, z: 15.5 });
  assert.equal(geometria.glbCesta, true, 'cesta-basquete.glb carregado');
  assert.equal(geometria.glbBola, true, 'bola-basquete.glb carregada');
  assert.equal(geometria.noCentroAro, 'centro-aro', 'nó centro-aro encontrado no GLB');
  assert(Math.abs(geometria.aro.y - 2.2) < 0.05, `altura do aro ~2,20 m: ${JSON.stringify(geometria.aro)}`);
  assert(geometria.area.x >= -3 && geometria.area.x <= 3 && geometria.area.z >= 10.7 && geometria.area.z <= 21.2);
  assert.equal(geometria.objetosProva, 4, 'bola não entra em #objetos-prova');
  assert.equal(geometria.linhaPerto, 0, 'fora da linha de tiro perto da prova');
  assert.equal(geometria.linhaLonge, 0, 'fora da linha de tiro longe da prova');
  assert.equal(geometria.linhaProtego, 0, 'fora da linha de tiro do Protego');
  console.log('PASS posição:', JSON.stringify(geometria));

  // 2. Levitar com Wingardium Leviosa e soltar sobre o aro conta 1 cesta (com retorno visual e sonoro).
  await page.evaluate(() => {
    qa.limpar();
    const { scene, bola } = qa;
    const rig = document.querySelector('#player-rig').object3D;
    rig.position.set(-2, 0, 13.5);
    rig.rotation.set(0, Math.PI, 0);
    rig.updateWorldMatrix(true, true);
    const origem = new THREE.Vector3(-2, 1.25, 13.9);
    const dir = bola.centro(new THREE.Vector3()).sub(origem).normalize();
    scene.emit('feitico-disparado', {
      feitico: 'wingardium-leviosa', laco: true, disparo: 101,
      origem: { x: origem.x, y: origem.y, z: origem.z },
      direcao: { x: dir.x, y: dir.y, z: dir.z },
    }, false);
  });
  await page.waitForTimeout(120);
  assert.equal(await page.evaluate(() => qa.bola.estado), 'levitando');
  await page.evaluate(() => {
    const { scene, cesta, bola } = qa;
    const aro = cesta.centroAroMundo(new THREE.Vector3());
    bola.el.object3D.position.set(aro.x, aro.y + 0.3, aro.z);
    cesta.anteriorBola = bola.centro(new THREE.Vector3());
    const c = bola.centro(new THREE.Vector3());
    scene.emit('feitico-solto', {
      feitico: 'wingardium-leviosa',
      posicao: { x: c.x, y: c.y, z: c.z },
      velocidade: { x: 0, y: -1.0, z: 0 },
    }, false);
  });
  await page.waitForFunction(() => qa.cesta.cestas === 1, null, { timeout: 5000 });
  const marcou = await page.evaluate(() => {
    document.querySelector('#player-rig').object3D.position.set(0, 0, 0);
    document.querySelector('#player-rig').object3D.rotation.set(0, 0, 0);
    return {
      cestas: qa.cesta.cestas,
      eventos: qa.de('cesta-marcada').length,
      sons: qa.sonsConfirmados,
      destaque: qa.cesta.destaquePlacar > 0,
    };
  });
  assert.equal(marcou.cestas, 1);
  assert.equal(marcou.eventos, 1);
  assert(marcou.sons >= 1, 'som existente tocado ao marcar cesta');
  assert.equal(marcou.destaque, true, 'placar destacado ao marcar cesta');
  console.log('PASS cesta com Wingardium Leviosa:', JSON.stringify(marcou));

  // 3. Passagem de baixo para cima NÃO conta cesta.
  await page.waitForTimeout(900);
  await page.evaluate(async () => {
    const { cesta, bola } = qa;
    const aro = cesta.centroAroMundo(new THREE.Vector3());
    bola.estado = 'livre';
    bola.parado = false;
    bola.el.object3D.position.set(aro.x, aro.y - 0.4, aro.z);
    bola.velocidade.set(0, 3.2, 0);
    cesta.anteriorBola = bola.centro(new THREE.Vector3());
    // Simula subida atravessando o aro por baixo e para antes de cair de volta.
    for (let i = 0; i < 15; i++) {
      await new Promise((r) => requestAnimationFrame(r));
      if (bola.centro(new THREE.Vector3()).y > aro.y + 0.15) {
        bola.el.object3D.position.set(-2, 0, 15.15);
        bola.velocidade.set(0, 0, 0);
        bola.parado = true;
        cesta.anteriorBola = bola.centro(new THREE.Vector3());
        break;
      }
    }
  });
  assert.equal(await page.evaluate(() => qa.cesta.cestas), 1, 'subida pelo aro não pode contar');
  console.log('PASS passagem de baixo para cima ignorada.');

  // 3b. Bola levitando (Wingardium) passando pelo aro de cima para baixo NÃO conta cesta.
  await page.waitForTimeout(900);
  await page.evaluate(async () => {
    const { cesta, bola } = qa;
    const aro = cesta.centroAroMundo(new THREE.Vector3());
    bola.levitar({ conjuracao: 'simples' });
    // Conduz a bola levitada acima do aro, desce atravessando o aro e sobe de novo.
    for (const yAlvo of [aro.y + 0.35, aro.y - 0.35, aro.y + 0.35, aro.y - 0.35]) {
      bola.definirAlvo(new THREE.Vector3(aro.x, yAlvo, aro.z));
      for (let i = 0; i < 16; i++) await new Promise((r) => requestAnimationFrame(r));
    }
    bola.soltar();
    cesta.resetarBola('teste');
  });
  assert.equal(await page.evaluate(() => qa.cesta.cestas), 1, 'bola levitando pelo aro não pode contar');
  console.log('PASS bola levitando passando pelo aro não conta cesta.');

  // 4. Levioso ergue a bola sem danificá-la.
  await page.evaluate(() => {
    qa.cesta.resetarBola('teste');
    qa.bola.el.emit('feitico-acerto', { feitico: 'levioso', conjuracao: 'simples' }, false);
  });
  await page.waitForTimeout(700);
  const yLevioso = await page.evaluate(() => qa.bola.el.object3D.position.y);
  assert(yLevioso > 0.6, `Levioso deveria erguer a bola (y=${yLevioso.toFixed(2)})`);
  await page.evaluate(() => qa.cesta.resetarBola('teste'));
  console.log(`PASS Levioso ergueu a bola (y = ${yLevioso.toFixed(2)} m).`);

  // 5. Accio puxa a bola até o jogador.
  await page.evaluate(() => {
    qa.limpar();
    const rig = document.querySelector('#player-rig').object3D;
    rig.position.set(-2, 0, 12.2);
    rig.rotation.set(0, Math.PI, 0);
    rig.updateWorldMatrix(true, true);
    const origem = new THREE.Vector3(-2, 1.25, 12.5);
    const dir = qa.bola.centro(new THREE.Vector3()).sub(origem).normalize();
    qa.scene.emit('feitico-disparado', {
      feitico: 'accio', laco: true, disparo: 102,
      origem: { x: origem.x, y: origem.y, z: origem.z },
      direcao: { x: dir.x, y: dir.y, z: dir.z },
    }, false);
  });
  await page.waitForFunction(() => qa.de('objeto-chegou').length >= 1, null, { timeout: 6000 });
  const accioRes = await page.evaluate(() => {
    const h = document.querySelector('#head').object3D.getWorldPosition(new THREE.Vector3());
    const c = qa.bola.centro(new THREE.Vector3());
    const r = { estado: qa.bola.estado, dist: Math.hypot(c.x - h.x, c.z - h.z) };
    document.querySelector('#player-rig').object3D.position.set(0, 0, 0);
    document.querySelector('#player-rig').object3D.rotation.set(0, 0, 0);
    qa.cesta.resetarBola('teste');
    return r;
  });
  assert.equal(accioRes.estado, 'puxando');
  assert(accioRes.dist < 1.2, `Accio puxou a bola até ${accioRes.dist.toFixed(2)} m`);
  console.log(`PASS Accio puxou a bola (dist = ${accioRes.dist.toFixed(2)} m).`);

  // 6. Bola não quebra, não causa dano no espantalho, não atravessa parede nem o jogador.
  const protecoes = await page.evaluate(async () => {
    qa.limpar();
    const { bola } = qa;
    // Dano direto e contínuo: não quebra nem emite dano.
    bola.el.emit('feitico-acerto', { feitico: 'bombarda', conjuracao: 'completa', direcao: { x: 0, y: 0, z: 1 } }, false);
    bola.el.emit('feitico-dano', { dano: 200, feitico: 'confringo' }, false);
    const aposDano = { quebrado: bola.quebrado, danos: qa.de('objeto-dano').length, quebras: qa.de('objeto-quebrado').length };

    // Arremesso contra o espantalho (0, 0, 15.5): não emite objeto-impacto nem quebra.
    bola.el.object3D.position.set(-1.1, 0.9, 15.5);
    bola.arremessar({ x: 8, y: 0.2, z: 0 }, { conjuracao: 'completa' });
    for (let i = 0; i < 30; i++) await new Promise((r) => requestAnimationFrame(r));
    const aposEspantalho = { impactos: qa.de('objeto-impacto').length, quebrado: bola.quebrado };

    // Arremesso contra a parede lateral (-3,5): permanece dentro da arena.
    bola.el.object3D.position.set(-2.6, 0.6, 15.5);
    bola.arremessar({ x: -12, y: 0.5, z: 0 }, { conjuracao: 'simples' });
    let minX = Infinity;
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => requestAnimationFrame(r));
      minX = Math.min(minX, bola.el.object3D.position.x);
    }

    // Colisão com o jogador: lançada contra #head não atravessa o cilindro do jogador.
    const rig = document.querySelector('#player-rig').object3D;
    rig.position.set(-2, 0, 14.0);
    rig.updateWorldMatrix(true, true);
    bola.el.object3D.position.set(-2, 0.8, 15.0);
    bola.arremessar({ x: 0, y: 0, z: -6 }, { conjuracao: 'simples' });
    let minDistJogador = Infinity;
    for (let i = 0; i < 25; i++) {
      await new Promise((r) => requestAnimationFrame(r));
      const p = bola.el.object3D.position;
      minDistJogador = Math.min(minDistJogador, Math.hypot(p.x - (-2), p.z - 14.0));
    }
    rig.position.set(0, 0, 0);
    return { aposDano, aposEspantalho, minX, minDistJogador };
  });
  assert.deepEqual(protecoes.aposDano, { quebrado: false, danos: 0, quebras: 0 });
  assert.deepEqual(protecoes.aposEspantalho, { impactos: 0, quebrado: false });
  assert(protecoes.minX >= -3.5 + 0.11, `bola atravessou parede: minX=${protecoes.minX.toFixed(3)}`);
  assert(protecoes.minDistJogador >= 0.42, `bola atravessou jogador: minDist=${protecoes.minDistJogador.toFixed(3)}`);
  console.log('PASS indestrutível, sem dano, parede e jogador:', JSON.stringify(protecoes));

  // 7. Retorno automático: parada dentro da área não reseta; parada no chão longe da cesta, fora da
  //    arena (ponte) e caída abaixo do piso voltam ao ponto inicial [-2, 0, 15.14].
  await page.evaluate(() => {
    qa.limpar();
    qa.cesta.el.setAttribute('minigame-cesta', 'tempoRetorno: 0.5; tempoForaArena: 0.3');
    qa.bola.estado = 'livre';
    qa.bola.el.object3D.position.set(-1.8, 0, 15.3);
    qa.bola.velocidade.set(0, 0, 0);
    qa.bola.parado = true;
  });
  await page.waitForTimeout(700);
  assert.equal(await page.evaluate(() => qa.de('cesta-bola-retornou').length), 0,
    'bola parada dentro da área 1×1 m não deve retornar');

  // Parada no chão longe da cesta (5 m de distância, em (2, 0, 18,5)): espera e volta ao ponto inicial.
  await page.evaluate(() => {
    qa.limpar();
    qa.bola.estado = 'livre';
    qa.bola.el.object3D.position.set(2.0, 0, 18.5);
    qa.bola.velocidade.set(0, 0, 0);
    qa.bola.parado = true;
  });
  await page.waitForTimeout(150);
  assert.equal(await page.evaluate(() => qa.de('cesta-bola-retornou').length), 0,
    'bola parada longe da cesta aguarda o tempo antes de voltar');
  await page.waitForFunction(() => qa.de('cesta-bola-retornou').length >= 1, null, { timeout: 5000 });
  const voltouLonge = await page.evaluate(() => ({
    motivo: qa.de('cesta-bola-retornou').at(-1).detalhe.motivo,
    pos: qa.bola.el.object3D.position.toArray().map((n) => +n.toFixed(2)),
  }));
  assert.equal(voltouLonge.motivo, 'fora-area');
  assert.deepEqual(voltouLonge.pos, [-2, 0, 15.14]);

  // Fora dos limites da área da prova (na ponte, z = 9,0): volta por fora-arena.
  await page.evaluate(() => {
    qa.limpar();
    qa.bola.estado = 'livre';
    qa.bola.el.object3D.position.set(0, 0, 9.0);
    qa.bola.velocidade.set(0, 0, 0);
    qa.bola.parado = true;
  });
  await page.waitForFunction(() => qa.de('cesta-bola-retornou').length >= 1, null, { timeout: 5000 });
  assert.equal(await page.evaluate(() => qa.de('cesta-bola-retornou').at(-1).detalhe.motivo), 'fora-arena');

  // Caída abaixo do piso (y = -1): volta imediatamente.
  await page.evaluate(() => {
    qa.limpar();
    qa.bola.el.object3D.position.set(0, -1, 15.5);
  });
  await page.waitForFunction(() => qa.de('cesta-bola-retornou').length >= 1, null, { timeout: 5000 });
  assert.equal(await page.evaluate(() => qa.de('cesta-bola-retornou').at(-1).detalhe.motivo), 'caiu');
  console.log('PASS retorno automático (dentro da área mantida; parada longe da cesta, fora da arena e queda voltam).');

  // 7b. Poste e tabela bloqueiam a locomoção andando (WASD / andar()).
  const blocoAndando = await page.evaluate(() => {
    const rig = document.querySelector('#player-rig').object3D;
    const loco = document.querySelector('#player-rig').components['locomocao-jogador'];
    const poste = document.querySelector('#cesta-basquete').object3D.getWorldPosition(new THREE.Vector3());
    // Posiciona a 1,1 m diante do poste (voltado para +Z) e anda contra o poste.
    qa.cesta.resetarBola('teste');
    qa.bola.el.object3D.position.set(1.5, 0, 15.14); // afasta a bola para isolar o poste
    rig.position.set(poste.x, 0, poste.z - 1.1);
    rig.rotation.set(0, Math.PI, 0);
    loco.parar();
    let minDist = Infinity;
    for (let i = 0; i < 40; i++) {
      loco.andar(0, 1, 0.05);
      minDist = Math.min(minDist, Math.hypot(rig.position.x - poste.x, rig.position.z - poste.z));
    }
    rig.position.set(0, 0, 0);
    rig.rotation.set(0, 0, 0);
    qa.cesta.resetarBola('teste');
    return { minDist, poste: { x: poste.x, z: poste.z } };
  });
  assert(blocoAndando.minDist >= 0.54, `jogador atravessou poste andando: minDist=${blocoAndando.minDist.toFixed(3)}`);
  console.log(`PASS poste/tabela bloqueiam locomoção andando (minDist = ${blocoAndando.minDist.toFixed(2)} m).`);

  assert.deepEqual(erros, []);
  await page.close();

  // 8. IWER (Quest 3): contenção física da cabeça (conterCabeca do D4) impede atravessar o poste.
  const pageVR = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  pageVR.setDefaultTimeout(30000);
  const errosVR = [];
  pageVR.on('pageerror', (e) => errosVR.push(String(e)));
  await pageVR.addInitScript({
    content:
      fs.readFileSync(require.resolve('iwer/build/iwer.min.js'), 'utf8') +
      ";IWER.metaQuest3.controllerConfig.layout.left.gamepad.buttons.splice(7,9,null,null,null,null,null,{id:'menu',type:'binary'}); window.device=new IWER.XRDevice(IWER.metaQuest3); device.installRuntime({forceInstall:true});",
  });
  await pageVR.goto(url);
  await pageVR.waitForFunction(() =>
    document.querySelector('a-scene')?.renderStarted &&
    document.querySelector('#cesta-basquete') &&
    document.querySelector('#player-rig')?.components['locomocao-jogador']);
  await pageVR.locator('.a-enter-vr-button').click();
  await pageVR.waitForFunction(() =>
    document.querySelector('a-scene').is('vr-mode') &&
    document.querySelector('#vr-menu').object3D.visible);
  const blocoRoomscale = await pageVR.evaluate(async () => {
    const scene = document.querySelector('a-scene');
    const session = scene.renderer.xr.getSession();
    const frames = async (n = 3) => { while (n-- > 0) await new Promise((r) => session.requestAnimationFrame(r)); };
    const apertar = async (id, lado) => {
      device.controllers[lado].updateButtonValue(id, 1); await frames(2);
      device.controllers[lado].updateButtonValue(id, 0); await frames(2);
    };
    await apertar('trigger', 'right');
    await apertar('menu', 'left');
    const rig = document.querySelector('#player-rig').object3D;
    const loco = document.querySelector('#player-rig').components['locomocao-jogador'];
    const poste = document.querySelector('#cesta-basquete').object3D.getWorldPosition(new THREE.Vector3());
    document.querySelector('#bola-cesta').object3D.position.set(1.5, 0, 15.14);
    rig.position.set(poste.x, 0, poste.z - 0.9);
    rig.rotation.set(0, 0, 0);
    device.position.set(0, 1.6, 0);
    loco.parar();
    await frames(3);
    // Caminha fisicamente +1,0 m em +Z direto contra o poste.
    let minDist = Infinity;
    for (let i = 1; i <= 10; i++) {
      device.position.set(0, 1.6, i * 0.1);
      await frames(2);
      const cam = scene.renderer.xr.getCamera().getWorldPosition(new THREE.Vector3());
      minDist = Math.min(minDist, Math.hypot(cam.x - poste.x, cam.z - poste.z));
    }
    const camFinal = scene.renderer.xr.getCamera().getWorldPosition(new THREE.Vector3());
    return { minDist, rigZ: rig.position.z, camZ: camFinal.z, posteZ: poste.z };
  });
  assert(blocoRoomscale.minDist >= 0.52,
    `cabeça atravessou o poste em roomscale: ${JSON.stringify(blocoRoomscale)}`);
  assert(blocoRoomscale.rigZ < blocoRoomscale.posteZ - 0.95,
    `rig deveria ser empurrado de volta pelo poste: ${JSON.stringify(blocoRoomscale)}`);
  assert.deepEqual(errosVR, []);
  console.log(`PASS roomscale (IWER): poste empurra rig de volta (minDist = ${blocoRoomscale.minDist.toFixed(2)} m, rigZ = ${blocoRoomscale.rigZ.toFixed(2)} m).`);
  await pageVR.close();

  // 9. Fallback em primitivas quando os GLBs retornam 404 (sem erros de página).
  const page404 = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page404.setDefaultTimeout(30000);
  const erros404 = [];
  page404.on('pageerror', (e) => erros404.push(String(e)));
  await page404.route('**/cesta-basquete.glb', (r) => r.fulfill({ status: 404, body: '' }));
  await page404.route('**/bola-basquete.glb', (r) => r.fulfill({ status: 404, body: '' }));
  await page404.goto(url);
  await page404.waitForFunction(() =>
    document.querySelector('a-scene')?.renderStarted &&
    document.querySelector('#minigame-cesta')?.components['minigame-cesta']);
  await page404.waitForTimeout(400);
  const fallback = await page404.evaluate(() => {
    const c = document.querySelector('#minigame-cesta').components['minigame-cesta'];
    return {
      cestaVisivel: c.cestaFallback.visible,
      usandoCesta: c.usandoModeloCesta,
      usandoBola: c.usandoModeloBola,
      aroY: +c.centroAroMundo(new THREE.Vector3()).y.toFixed(2),
    };
  });
  assert.deepEqual(fallback, { cestaVisivel: true, usandoCesta: false, usandoBola: false, aroY: 2.2 });
  assert.deepEqual(erros404, []);
  console.log('PASS fallback em primitivas com GLBs 404:', JSON.stringify(fallback));
  await page404.close();
}).catch((erro) => {
  console.error(erro);
  process.exit(1);
});
