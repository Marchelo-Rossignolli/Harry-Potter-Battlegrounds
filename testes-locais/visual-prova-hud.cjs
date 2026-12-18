// Ensaio do HUD da prova (visual-prova.js) integrado à prova real (prova-combos.js), à pontuação
// (pontuacao-prova.js) e ao placar local (placar-armazenamento.js). Confere:
// 1. na espera, só a placa da marca aparece, com o top lido do placar local (localStorage);
// 2. `comecar()` faz a contagem 3, 2, 1, "Já!" no HUD, diante do jogador e acima dos olhos;
// 3. na prova, o HUD mostra a rodada, o passo e o feitiço pedido pela prova;
// 4. o retorno de acerto/erro aparece na hora e some sozinho;
// 5. o cronômetro segue `estadoHud()` da prova;
// 6. o HUD acompanha o giro da cabeça; cancelar volta à placa.
// Com CAPTURAS=<pasta>, grava a placa, a contagem e o HUD com acerto e com erro.
// Uso, da raiz da worktree: node testes-locais/visual-prova-hud.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { comNavegador } = require('./ambiente.cjs');
const capturas = process.env.CAPTURAS;

comNavegador(async (navegador, base) => {
  const page = await navegador.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(60000);
  const erros = [];
  page.on('pageerror', (e) => erros.push(String(e)));
  // Placar local com dois registros, no formato de placar-armazenamento.js.
  await page.addInitScript(() => {
    const data = '2026-12-16T12:00:00.000Z';
    localStorage.setItem('hpb-placar-v1', JSON.stringify([
      { iniciais: 'MRR', pontos: 9120, tempo: 74.2, acertos: 9, completos: 6, versao: '1', data },
      { iniciais: 'HPB', pontos: 7400, tempo: 88.9, acertos: 9, completos: 3, versao: '1', data },
    ]));
  });
  await page.goto(base);
  await page.waitForFunction(() => document.querySelector('a-scene')?.renderStarted &&
    document.querySelector('a-scene').components['visual-prova'] && document.querySelector('a-scene').components['prova-combos']);
  await page.evaluate(() => {
    const scene = document.querySelector('a-scene');
    document.querySelectorAll('body > aside, .a-enter-vr, .a-enter-ar').forEach((d) => (d.style.display = 'none'));
    window.qa = { scene, vp: scene.components['visual-prova'], pc: scene.components['prova-combos'],
      emit: (n, d = {}) => scene.emit(n, d, false), contagens: [] };
    scene.addEventListener('prova-contagem', (e) => qa.contagens.push(e.detail.segundos));
    const m = qa.pc.data.marca;
    document.querySelector('#player-rig').object3D.position.set(m.x, 0, m.z);
  });
  const estado = () => page.evaluate(() => qa.vp.estadoVisual());
  const esperar = (ms) => page.waitForTimeout(ms);
  const capturar = async (nome) => {
    if (!capturas) return;
    await esperar(300);
    fs.mkdirSync(capturas, { recursive: true });
    await page.screenshot({ path: path.join(capturas, `${nome}.png`) });
  };
  const olharPara = (x, z, pitch = 0) => page.evaluate(([x, z, pitch]) => {
    const rig = document.querySelector('#player-rig').object3D;
    const olhar = document.querySelector('#head').components['look-controls'];
    olhar.pitchObject.rotation.x = pitch;
    olhar.yawObject.rotation.y = Math.atan2(-(x - rig.position.x), -(z - rig.position.z));
  }, [x, z, pitch]);

  // 1. Espera: placa com o top do placar local.
  await page.waitForFunction(() => qa.vp.estadoVisual().top === 2);
  let e = await estado();
  assert.deepEqual([e.fase, e.hudVisivel, e.quadroVisivel], ['espera', false, true]);
  const placa = await page.evaluate(() => qa.vp.quadro.mesh.position.toArray());
  await olharPara(placa[0], placa[2], 0.25);
  await capturar('hud-0-placa');

  // 2. Contagem real.
  const esp = await page.evaluate(() => qa.scene.querySelector('#espantalho-prova, [alvo-boneco]')?.object3D.getWorldPosition(new THREE.Vector3()).toArray());
  await olharPara(esp ? esp[0] : 0, esp ? esp[2] : 20, 0.3);
  await page.evaluate(() => qa.pc.comecar([['levioso', 'diffindo'], ['bombarda', 'wingardium-leviosa', 'accio']]));
  await page.waitForFunction(() => qa.vp.estadoVisual().contagem === 2);
  e = await estado();
  assert.deepEqual([e.fase, e.hudVisivel, e.quadroVisivel], ['contagem', true, false]);
  const pos = await page.evaluate(() => {
    const cab = qa.scene.camera.getWorldPosition(new THREE.Vector3());
    const hud = qa.vp.grupoHud.getWorldPosition(new THREE.Vector3());
    return { dy: hud.y - cab.y, dist: Math.hypot(hud.x - cab.x, hud.z - cab.z) };
  });
  assert.ok(pos.dy > 0.3 && pos.dy < 0.6, `HUD acima dos olhos: ${pos.dy}`);
  assert.ok(Math.abs(pos.dist - 1.7) < 0.1, `HUD a 1,7 m: ${pos.dist}`);
  await capturar('hud-1-contagem');

  // 3. Prova: feitiço pedido pela prova.
  await page.waitForFunction(() => qa.vp.estadoVisual().fase === 'prova', null, { timeout: 8000 });
  assert.deepEqual(await page.evaluate(() => qa.contagens), [3, 2, 1, 0]);
  e = await estado();
  assert.deepEqual([e.rodada, e.passo, e.pedido], [1, 1, 'levioso']);
  assert.equal(e.pedido, await page.evaluate(() => qa.pc.pedido()));

  // 5. Cronômetro pela prova.
  await esperar(800);
  const c = await page.evaluate(() => ({ vp: qa.vp.cronometro(), pc: qa.pc.estadoHud().tempoDecorrido }));
  assert.ok(c.vp > 0.5 && Math.abs(c.vp - c.pc) < 0.05, `cronômetro segue estadoHud: ${JSON.stringify(c)}`);

  // 4. Retorno imediato.
  await page.evaluate(() => qa.emit('prova-tentativa', { rodada: 1, passo: 1, pedido: 'levioso', feitico: 'crucio', disparo: 'x1', resultado: 'feitico-errado' }));
  e = await estado();
  assert.deepEqual([e.retorno.ok, e.retorno.resultado], [false, 'feitico-errado']);
  await capturar('hud-2-erro');
  await page.evaluate(() => qa.emit('prova-tentativa', { rodada: 1, passo: 1, pedido: 'levioso', feitico: 'levioso', disparo: 'x2', resultado: 'acerto' }));
  e = await estado();
  assert.equal(e.retorno.ok, true);
  await capturar('hud-3-acerto');
  await esperar(1600);
  assert.equal((await estado()).retorno, null, 'o retorno some sozinho');

  // 6. Segue a cabeça; cancelar volta à placa.
  const lado = async () => page.evaluate(() => {
    const cab = qa.scene.camera.getWorldPosition(new THREE.Vector3());
    const hud = qa.vp.grupoHud.getWorldPosition(new THREE.Vector3());
    return Math.atan2(hud.x - cab.x, hud.z - cab.z);
  });
  const antes = await lado();
  await page.evaluate(() => { document.querySelector('#head').components['look-controls'].yawObject.rotation.y += 1.2; });
  await esperar(1500);
  const depois = await lado();
  const giro = Math.abs(Math.atan2(Math.sin(depois - antes), Math.cos(depois - antes)));
  assert.ok(giro > 1, `HUD acompanhou o giro: ${giro}`);
  await page.evaluate(() => qa.pc.cancelar());
  e = await estado();
  assert.deepEqual([e.fase, e.hudVisivel, e.quadroVisivel], ['espera', false, true]);

  assert.deepEqual(erros, []);
  console.log('visual-prova-hud: placa com top local, contagem, feitiço da vez, retorno, cronômetro e acompanhamento; ok');
});
