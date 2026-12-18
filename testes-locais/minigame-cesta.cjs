// Ensaio do minigame da cesta (M1 / D7 / D10): posição no canto superior esquerdo do pátio principal
// sem interferir no tutorial, na estação do Protego, no portão/ponte nem na prova; física real com
// subpassos contra tabela (caixa fina derivada do GLB), aro (toro, nunca disco) e poste (cilindro),
// sem atravessamento em alta velocidade; tabela + aro pontuando; bola parada sobre o aro sem repetir
// ponto; quique, atrito, rolamento, arremesso proporcional ao gesto e Accio contornando obstáculos;
// bola livre, indestrutível e sem dano; poste como obstáculo andando e no roomscale (IWER); fallback 404.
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

  // 1. Posição confirmada em (-6, 0, -9,5): canto superior esquerdo do pátio principal (visto da
  //    origem olhando para -Z), sem bloquear o tutorial, o Protego, o portão/ponte nem a prova.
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
    const linhaBoneco = cruzar(new THREE.Vector3(0, 1.2, 0), new THREE.Vector3(0, 1.2, -4.0));
    const linhaPedestal = cruzar(new THREE.Vector3(0, 1.2, 0), new THREE.Vector3(1.2, 1.2, -1.8));
    const linhaProtego = cruzar(new THREE.Vector3(5.2, 1.175, -4.5), new THREE.Vector3(4.0, 1.15, 0.5));
    const linhaPortao = cruzar(new THREE.Vector3(0, 1.2, 0), new THREE.Vector3(0, 1.2, 6.7));
    const linhaPerto = cruzar(new THREE.Vector3(0, 1.2, 11.5), new THREE.Vector3(0, 1.2, 15.5));
    const linhaLonge = cruzar(new THREE.Vector3(0, 1.2, 11.5), new THREE.Vector3(0, 1.2, 19.0));

    return {
      area: { x: area.x, y: area.y, z: area.z },
      aro: { x: +aro.x.toFixed(3), y: +aro.y.toFixed(3), z: +aro.z.toFixed(3) },
      bolaInicio: bola.el.object3D.position.toArray().map((n) => +n.toFixed(2)),
      glbCesta: cesta.usandoModeloCesta,
      glbBola: cesta.usandoModeloBola,
      noCentroAro: cesta.centroAroNode?.name ?? null,
      noRede: cesta.redeNode?.name ?? null,
      objetosProva: document.querySelectorAll('#objetos-prova .objeto-lancavel').length,
      linhaBoneco, linhaPedestal, linhaProtego, linhaPortao, linhaPerto, linhaLonge,
    };
  });
  assert.deepEqual(geometria.area, { x: -6, y: 0, z: -9.5 });
  assert.deepEqual(geometria.bolaInicio, [-6, 0, -9.14]);
  assert.equal(geometria.glbCesta, true, 'cesta-basquete.glb carregado');
  assert.equal(geometria.glbBola, true, 'bola-basquete.glb carregada');
  assert.equal(geometria.noCentroAro, 'centro-aro', 'nó centro-aro encontrado no GLB');
  assert(Math.abs(geometria.aro.y - 2.2) < 0.05, `altura do aro ~2,20 m: ${JSON.stringify(geometria.aro)}`);
  assert(Math.abs(geometria.aro.z - (-9.242)) < 0.05, `aro voltado para +Z em z~-9,24: ${JSON.stringify(geometria.aro)}`);
  assert(geometria.area.x < -3 && geometria.area.x >= -7.5 && geometria.area.z < -6 && geometria.area.z >= -11.1);
  assert.equal(geometria.objetosProva, 4, 'bola não entra em #objetos-prova');
  assert.equal(geometria.linhaBoneco, 0, 'fora do corredor central até o boneco de treino');
  assert.equal(geometria.linhaPedestal, 0, 'fora do acesso ao pedestal do grimório');
  assert.equal(geometria.linhaProtego, 0, 'fora da linha de tiro do Protego');
  assert.equal(geometria.linhaPortao, 0, 'fora do corredor do portão e da ponte');
  assert.equal(geometria.linhaPerto, 0, 'fora da linha de tiro perto da prova');
  assert.equal(geometria.linhaLonge, 0, 'fora da linha de tiro longe da prova');
  console.log('PASS posição:', JSON.stringify(geometria));

  // 2. Levitar com Wingardium Leviosa e soltar sobre o aro conta 1 cesta (com retorno visual e sonoro).
  await page.evaluate(() => {
    qa.limpar();
    const { scene, bola } = qa;
    const rig = document.querySelector('#player-rig').object3D;
    rig.position.set(-6, 0, -7.2);
    rig.rotation.set(0, 0, 0);
    rig.updateWorldMatrix(true, true);
    const origem = new THREE.Vector3(-6, 1.25, -7.6);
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
        bola.el.object3D.position.set(-6, 0, -9.14);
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

  // 3c. Física real (D10): tabela (caixa fina), aro (toro, nunca disco) e poste (cilindro) em alta
  //     velocidade nunca deixam a bola atravessar; tabela + aro conta cesta; bola parada no aro não
  //     repete pontuação; quique/rolamento no chão e Accio contornando a estrutura.
  const fisica = await page.evaluate(async () => {
    const { cesta, bola } = qa;
    const p = bola.el.object3D.position;
    const v = bola.velocidade;
    const cestaObj = cesta.cestaEl.object3D;
    cestaObj.updateWorldMatrix(true, true);
    const inv = cestaObj.matrixWorld.clone().invert();
    const paraLocal = () => new THREE.Vector3(p.x, p.y + 0.12, p.z).applyMatrix4(inv);
    const { tabela, aro, poste } = cesta.colisores;
    const aroMundo = cesta.centroAroMundo(new THREE.Vector3());

    // (i) Arremesso rápido (14 m/s) direto contra a face frontal da tabela: rebate, nunca atravessa.
    cesta.resetarBola('teste');
    const cTabelaY = (tabela.min.y + tabela.max.y) / 2;
    const tabelaFrenteZ = tabela.max.z;
    const inicioTab = new THREE.Vector3(0, cTabelaY, tabelaFrenteZ + 0.9).applyMatrix4(cestaObj.matrixWorld);
    p.set(inicioTab.x, inicioTab.y - 0.12, inicioTab.z);
    bola.arremessar({ x: 0, y: 0.4, z: -14 }, { conjuracao: 'completa' });
    let minZTabela = Infinity;
    let rebatidaTabela = false;
    for (let i = 0; i < 24; i++) {
      await new Promise((r) => requestAnimationFrame(r));
      const loc = paraLocal();
      minZTabela = Math.min(minZTabela, loc.z);
      if (v.z > 1.0) rebatidaTabela = true;
    }

    // (ii) Arremesso rápido (12 m/s) direto contra a borda frontal do aro (toro): rebate, nunca atravessa.
    cesta.resetarBola('teste');
    const inicioAro = new THREE.Vector3(aro.x, aro.y, aro.z + aro.raioToro + 0.75).applyMatrix4(cestaObj.matrixWorld);
    p.set(inicioAro.x, inicioAro.y - 0.12, inicioAro.z);
    bola.arremessar({ x: 0, y: 0.3, z: -12 }, { conjuracao: 'completa' });
    let minZAro = Infinity;
    let rebatidaAro = false;
    for (let i = 0; i < 24; i++) {
      await new Promise((r) => requestAnimationFrame(r));
      const loc = paraLocal();
      minZAro = Math.min(minZAro, loc.z);
      if (v.z > 0.5) rebatidaAro = true;
    }

    // (iii) Arremesso rápido (12 m/s) contra o poste vertical: rebate, nunca atravessa o cilindro.
    cesta.resetarBola('teste');
    const inicioPoste = new THREE.Vector3(0, 1.2, 0.9).applyMatrix4(cestaObj.matrixWorld);
    p.set(inicioPoste.x, inicioPoste.y - 0.12, inicioPoste.z);
    bola.arremessar({ x: 0, y: 0.2, z: -12 }, { conjuracao: 'completa' });
    let minDistPoste = Infinity;
    let rebatidaPoste = false;
    for (let i = 0; i < 24; i++) {
      await new Promise((r) => requestAnimationFrame(r));
      const loc = paraLocal();
      minDistPoste = Math.min(minDistPoste, Math.hypot(loc.x - poste.x, loc.z - poste.z));
      if (v.z > 0.5) rebatidaPoste = true;
    }

    // (iv) Tabela + aro -> conta cesta (+1): arremesso na face frontal da tabela que rebate para o aro.
    cesta.resetarBola('teste');
    const cestasAntesTabela = cesta.cestas;
    const inicioBanco = new THREE.Vector3(0, aro.y + 0.28, tabelaFrenteZ + 0.65).applyMatrix4(cestaObj.matrixWorld);
    p.set(inicioBanco.x, inicioBanco.y - 0.12, inicioBanco.z);
    bola.arremessar({ x: 0, y: 1.65, z: -2.2 }, { conjuracao: 'simples' });
    let tocouTabelaBanco = false;
    for (let i = 0; i < 90; i++) {
      await new Promise((r) => requestAnimationFrame(r));
      if (v.z > 0.2) tocouTabelaBanco = true;
      if (cesta.cestas > cestasAntesTabela) break;
    }
    const cestasAposTabela = cesta.cestas;

    // (v) Bola parada / equilibrada sobre o aro: nunca repete ponto mesmo passando do cooldown (1,1 s).
    await new Promise((r) => setTimeout(r, 900));
    const cestasAntesParada = cesta.cestas;
    cesta.resetarBola('teste');
    p.set(aroMundo.x, aroMundo.y + 0.018, aroMundo.z + aro.raioToro);
    bola.estado = 'livre';
    bola.velocidade.set(0, 0, 0);
    bola.parado = false;
    cesta.anteriorBola = bola.centro(new THREE.Vector3());
    // Mantém micro-oscilações na altura do aro por > 1 s para validar proteção contra repetição.
    const inicioEspera = performance.now();
    while (performance.now() - inicioEspera < 1100) {
      p.set(aroMundo.x, aroMundo.y - 0.12 + Math.sin(performance.now() / 40) * 0.015, aroMundo.z + aro.raioToro);
      bola.velocidade.set(0, 0, 0);
      await new Promise((r) => requestAnimationFrame(r));
    }
    const cestasAposParada = cesta.cestas;

    // (vi) Quique no chão, rolamento e rotação visual em torno do centro.
    cesta.resetarBola('teste');
    p.set(-4.5, 1.4, -7.0);
    bola.arremessar({ x: 2.2, y: 0.4, z: 0 }, { conjuracao: 'simples' });
    let quicouNoPiso = false;
    let xInicialRolar = p.x;
    for (let i = 0; i < 75; i++) {
      await new Promise((r) => requestAnimationFrame(r));
      if (p.y < 0.08 && v.y > 0.5) quicouNoPiso = true;
    }
    const rotacaoBola = (bola.pivoteVisual || bola.el.getObject3D('mesh')).quaternion;
    const girouVisual = Math.abs(rotacaoBola.w) < 0.995;
    const rolouX = p.x - xInicialRolar;

    // (vii) Wingardium levitando contra a tabela: não atravessa a placa.
    cesta.resetarBola('teste');
    const frenteLev = new THREE.Vector3(0, cTabelaY, tabelaFrenteZ + 0.5).applyMatrix4(cestaObj.matrixWorld);
    const atrasLev = new THREE.Vector3(0, cTabelaY, tabela.min.z - 0.5).applyMatrix4(cestaObj.matrixWorld);
    p.set(frenteLev.x, frenteLev.y - 0.12, frenteLev.z);
    bola.levitar({ conjuracao: 'simples' });
    bola.definirAlvo(atrasLev);
    let minZLev = Infinity;
    for (let i = 0; i < 24; i++) {
      await new Promise((r) => requestAnimationFrame(r));
      minZLev = Math.min(minZLev, paraLocal().z);
    }
    bola.soltar();

    // (viii) Accio com a bola atrás da tabela: chega ao jogador sem atravessar o interior da tabela.
    cesta.resetarBola('teste');
    qa.limpar();
    const rig = document.querySelector('#player-rig').object3D;
    rig.position.set(-6, 0, -7.2);
    rig.rotation.set(0, 0, 0);
    rig.updateWorldMatrix(true, true);
    const atrasAccio = new THREE.Vector3(0.05, cTabelaY, tabela.min.z - 0.25).applyMatrix4(cestaObj.matrixWorld);
    p.set(atrasAccio.x, atrasAccio.y - 0.12, atrasAccio.z);
    const destinoMao = new THREE.Vector3(-6, 1.25, -8.0);
    bola.puxar(destinoMao, { conjuracao: 'simples' });
    let minDistTabelaAccio = Infinity;
    let chegouAccio = false;
    for (let i = 0; i < 120; i++) {
      await new Promise((r) => requestAnimationFrame(r));
      const loc = paraLocal();
      minDistTabelaAccio = Math.min(minDistTabelaAccio, tabela.distanceToPoint(loc));
      if (qa.de('objeto-chegou').length >= 1) { chegouAccio = true; break; }
    }
    const invadiuTabelaNoAccio = minDistTabelaAccio < 0.105;
    rig.position.set(0, 0, 0);
    cesta.resetarBola('teste');

    return {
      tabelaFrenteZ: +tabelaFrenteZ.toFixed(3),
      minZTabela: +minZTabela.toFixed(3), rebatidaTabela,
      aroFrenteZ: +(aro.z + aro.raioToro).toFixed(3),
      minZAro: +minZAro.toFixed(3), rebatidaAro,
      posteRaio: +poste.raio.toFixed(3),
      minDistPoste: +minDistPoste.toFixed(3), rebatidaPoste,
      tocouTabelaBanco, cestasAntesTabela, cestasAposTabela,
      cestasAntesParada, cestasAposParada,
      quicouNoPiso, girouVisual, rolouX: +rolouX.toFixed(2),
      minZLev: +minZLev.toFixed(3),
      chegouAccio, minDistTabelaAccio: +minDistTabelaAccio.toFixed(3), invadiuTabelaNoAccio,
    };
  });
  assert(fisica.minZTabela >= fisica.tabelaFrenteZ + 0.105 && fisica.rebatidaTabela,
    `bola atravessou tabela em alta velocidade: ${JSON.stringify(fisica)}`);
  assert(fisica.minZAro >= fisica.aroFrenteZ + 0.115 && fisica.rebatidaAro,
    `bola atravessou aro em alta velocidade: ${JSON.stringify(fisica)}`);
  assert(fisica.minDistPoste >= fisica.posteRaio + 0.105 && fisica.rebatidaPoste,
    `bola atravessou poste em alta velocidade: ${JSON.stringify(fisica)}`);
  assert(fisica.tocouTabelaBanco && fisica.cestasAposTabela === fisica.cestasAntesTabela + 1,
    `tabela + aro deveria contar 1 cesta: ${JSON.stringify(fisica)}`);
  assert.equal(fisica.cestasAposParada, fisica.cestasAntesParada,
    `bola parada sobre o aro não pode repetir ponto: ${JSON.stringify(fisica)}`);
  assert(fisica.quicouNoPiso && fisica.girouVisual && fisica.rolouX > 1.0,
    `quique/rolamento/giro no piso falhou: ${JSON.stringify(fisica)}`);
  assert(fisica.minZLev >= fisica.tabelaFrenteZ + 0.105,
    `bola levitando atravessou a tabela: ${JSON.stringify(fisica)}`);
  assert(fisica.chegouAccio && !fisica.invadiuTabelaNoAccio,
    `Accio deveria trazer a bola sem atravessar a tabela: ${JSON.stringify(fisica)}`);
  console.log('PASS física real da cesta (D10):', JSON.stringify(fisica));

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
    rig.position.set(-6, 0, -6.2);
    rig.rotation.set(0, 0, 0);
    rig.updateWorldMatrix(true, true);
    const origem = new THREE.Vector3(-6, 1.25, -6.5);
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

    // Arremesso contra o boneco de treino (0, 0, -4): não emite objeto-impacto nem quebra.
    bola.el.object3D.position.set(-1.1, 0.9, -4.0);
    bola.arremessar({ x: 8, y: 0.2, z: 0 }, { conjuracao: 'completa' });
    for (let i = 0; i < 30; i++) await new Promise((r) => requestAnimationFrame(r));
    const aposEspantalho = { impactos: qa.de('objeto-impacto').length, quebrado: bola.quebrado };

    // Arremesso contra a muralha oeste do pátio (-8,0): permanece dentro da arena.
    bola.el.object3D.position.set(-7.1, 0.6, -9.5);
    bola.arremessar({ x: -12, y: 0.5, z: 0 }, { conjuracao: 'simples' });
    let minX = Infinity;
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => requestAnimationFrame(r));
      minX = Math.min(minX, bola.el.object3D.position.x);
    }

    // Colisão com o jogador: lançada contra #head não atravessa o cilindro do jogador.
    const rig = document.querySelector('#player-rig').object3D;
    rig.position.set(-6, 0, -7.5);
    rig.updateWorldMatrix(true, true);
    bola.el.object3D.position.set(-6, 0.8, -8.5);
    bola.arremessar({ x: 0, y: 0, z: 6 }, { conjuracao: 'simples' });
    let minDistJogador = Infinity;
    for (let i = 0; i < 25; i++) {
      await new Promise((r) => requestAnimationFrame(r));
      const p = bola.el.object3D.position;
      minDistJogador = Math.min(minDistJogador, Math.hypot(p.x - (-6), p.z - (-7.5)));
    }
    rig.position.set(0, 0, 0);
    return { aposDano, aposEspantalho, minX, minDistJogador };
  });
  assert.deepEqual(protecoes.aposDano, { quebrado: false, danos: 0, quebras: 0 });
  assert.deepEqual(protecoes.aposEspantalho, { impactos: 0, quebrado: false });
  assert(protecoes.minX >= -8.0 + 0.11, `bola atravessou parede: minX=${protecoes.minX.toFixed(3)}`);
  assert(protecoes.minDistJogador >= 0.42, `bola atravessou jogador: minDist=${protecoes.minDistJogador.toFixed(3)}`);
  console.log('PASS indestrutível, sem dano, parede e jogador:', JSON.stringify(protecoes));

  // 7. Bola livre (como caixotes e baldes): parada longe da cesta no pátio ou na área da prova NÃO
  //    reseta; só volta ao ponto inicial [-6, 0, -9.14] se sair dos limites da arena ou cair abaixo do piso.
  await page.evaluate(() => {
    qa.limpar();
    qa.cesta.el.setAttribute('minigame-cesta', 'tempoForaArena: 0.3');
    qa.bola.estado = 'livre';
    qa.bola.el.object3D.position.set(2.0, 0, 2.0);
    qa.bola.velocidade.set(0, 0, 0);
    qa.bola.parado = true;
  });
  await page.waitForTimeout(1200);
  const ficouNoPatio = await page.evaluate(() => ({
    retornos: qa.de('cesta-bola-retornou').length,
    pos: qa.bola.el.object3D.position.toArray().map((n) => +n.toFixed(2)),
  }));
  assert.equal(ficouNoPatio.retornos, 0, 'bola parada longe da cesta no pátio não deve voltar');
  assert.deepEqual(ficouNoPatio.pos, [2, 0, 2]);

  // Também permanece livre quando levada para a área da prova.
  await page.evaluate(() => {
    qa.limpar();
    qa.bola.estado = 'livre';
    qa.bola.el.object3D.position.set(1.0, 0, 14.0);
    qa.bola.velocidade.set(0, 0, 0);
    qa.bola.parado = true;
  });
  await page.waitForTimeout(800);
  const ficouNaProva = await page.evaluate(() => ({
    retornos: qa.de('cesta-bola-retornou').length,
    pos: qa.bola.el.object3D.position.toArray().map((n) => +n.toFixed(2)),
  }));
  assert.equal(ficouNaProva.retornos, 0, 'bola parada na área da prova não deve voltar');
  assert.deepEqual(ficouNaProva.pos, [1, 0, 14]);

  // Fora dos limites da arena (além da muralha oeste, x = -10,5): volta por fora-arena.
  await page.evaluate(() => {
    qa.limpar();
    qa.bola.estado = 'livre';
    qa.bola.el.object3D.position.set(-10.5, 0, -9.5);
    qa.bola.velocidade.set(0, 0, 0);
    qa.bola.parado = true;
  });
  await page.waitForFunction(() => qa.de('cesta-bola-retornou').length >= 1, null, { timeout: 5000 });
  const voltouFora = await page.evaluate(() => ({
    motivo: qa.de('cesta-bola-retornou').at(-1).detalhe.motivo,
    pos: qa.bola.el.object3D.position.toArray().map((n) => +n.toFixed(2)),
  }));
  assert.equal(voltouFora.motivo, 'fora-arena');
  assert.deepEqual(voltouFora.pos, [-6, 0, -9.14]);

  // Caída abaixo do piso (y = -1): volta imediatamente.
  await page.evaluate(() => {
    qa.limpar();
    qa.bola.el.object3D.position.set(-6, -1, -9.5);
  });
  await page.waitForFunction(() => qa.de('cesta-bola-retornou').length >= 1, null, { timeout: 5000 });
  const voltouQueda = await page.evaluate(() => ({
    motivo: qa.de('cesta-bola-retornou').at(-1).detalhe.motivo,
    pos: qa.bola.el.object3D.position.toArray().map((n) => +n.toFixed(2)),
  }));
  assert.equal(voltouQueda.motivo, 'caiu');
  assert.deepEqual(voltouQueda.pos, [-6, 0, -9.14]);
  console.log('PASS bola livre (fica parada no pátio e na prova; só volta ao sair da arena ou cair).');

  // 7b. Poste e tabela bloqueiam a locomoção andando (WASD / andar()).
  const blocoAndando = await page.evaluate(() => {
    const rig = document.querySelector('#player-rig').object3D;
    const loco = document.querySelector('#player-rig').components['locomocao-jogador'];
    const poste = document.querySelector('#cesta-basquete').object3D.getWorldPosition(new THREE.Vector3());
    // Posiciona a 1,1 m diante do poste (em +Z, voltado para -Z) e anda contra o poste.
    qa.cesta.resetarBola('teste');
    qa.bola.el.object3D.position.set(-2.0, 0, -9.14); // afasta a bola para isolar o poste
    rig.position.set(poste.x, 0, poste.z + 1.1);
    rig.rotation.set(0, 0, 0);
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
    document.querySelector('#bola-cesta').object3D.position.set(-2.0, 0, -9.14);
    rig.position.set(poste.x, 0, poste.z + 0.9);
    rig.rotation.set(0, 0, 0);
    device.position.set(0, 1.6, 0);
    loco.parar();
    await frames(3);
    // Caminha fisicamente -1,0 m em -Z direto contra o poste.
    let minDist = Infinity;
    for (let i = 1; i <= 10; i++) {
      device.position.set(0, 1.6, -i * 0.1);
      await frames(2);
      const cam = scene.renderer.xr.getCamera().getWorldPosition(new THREE.Vector3());
      minDist = Math.min(minDist, Math.hypot(cam.x - poste.x, cam.z - poste.z));
    }
    const camFinal = scene.renderer.xr.getCamera().getWorldPosition(new THREE.Vector3());

    // Em VR (IWER), arremesso do Wingardium tem força proporcional ao gesto (suave vs forte).
    const bola = document.querySelector('#bola-cesta').components['objeto-lancavel'];
    const cesta = document.querySelector('#minigame-cesta').components['minigame-cesta'];
    const arremessarVR = async (vel) => {
      cesta.resetarBola('teste');
      rig.position.set(-6, 0, -7.2);
      rig.rotation.set(0, 0, 0);
      device.position.set(0, 1.6, 0);
      await frames(2);
      const origem = new THREE.Vector3(-6, 1.25, -7.6);
      const dir = bola.centro(new THREE.Vector3()).sub(origem).normalize();
      scene.emit('feitico-disparado', {
        feitico: 'wingardium-leviosa', laco: true, disparo: 201,
        origem: { x: origem.x, y: origem.y, z: origem.z },
        direcao: { x: dir.x, y: dir.y, z: dir.z },
      }, false);
      await frames(3);
      bola.velocidade.set(0, 0, 0);
      let rapidez = 0;
      const ouvir = (e) => { rapidez = e.detail.velocidade; };
      scene.addEventListener('laco-arremesso', ouvir, { once: true });
      scene.emit('feitico-solto', { feitico: 'wingardium-leviosa', velocidade: vel }, false);
      await frames(2);
      return rapidez;
    };
    const vSuave = await arremessarVR({ x: 0, y: 0.6, z: -0.8 });
    const vForte = await arremessarVR({ x: 0, y: 2.4, z: -3.2 });
    return {
      minDist, rigZ: rig.position.z, camZ: camFinal.z, posteZ: poste.z,
      vSuave: +vSuave.toFixed(2), vForte: +vForte.toFixed(2),
    };
  });
  assert(blocoRoomscale.minDist >= 0.52,
    `cabeça atravessou o poste em roomscale: ${JSON.stringify(blocoRoomscale)}`);
  assert(blocoRoomscale.rigZ > blocoRoomscale.posteZ + 0.95,
    `rig deveria ser empurrado de volta pelo poste: ${JSON.stringify(blocoRoomscale)}`);
  assert(blocoRoomscale.vSuave > 0.8 && blocoRoomscale.vForte > blocoRoomscale.vSuave * 3,
    `arremesso VR deveria ser proporcional ao gesto: ${JSON.stringify(blocoRoomscale)}`);
  assert.deepEqual(errosVR, []);
  console.log(`PASS roomscale + arremesso proporcional (IWER): minDist = ${blocoRoomscale.minDist.toFixed(2)} m, vSuave = ${blocoRoomscale.vSuave}, vForte = ${blocoRoomscale.vForte}.`);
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
