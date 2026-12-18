// Ensaio da colisão física da cabeça (roomscale) contra paredes, limites e obstáculos (D4), no
// perfil Meta Quest 3 do IWER. Move a pose da cabeça (`device.position`) contra cada parede do
// pátio, com rig girado, contra a mureta da ponte, contra o boneco, baliza e objeto lançável, e
// com o menu aberto (locomoção bloqueada), confirmando que o rig é empurrado de volta e a cabeça
// nunca atravessa os limites.
// Uso, a partir da raiz da worktree: node testes-locais/colisao-paredes.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { comNavegador } = require('./ambiente.cjs');

comNavegador(async (browser, url) => {
  const erros = [];
  const pagina = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  pagina.setDefaultTimeout(30000);
  pagina.on('pageerror', (e) => erros.push(String(e)));
  await pagina.addInitScript({
    content:
      fs.readFileSync(require.resolve('iwer/build/iwer.min.js'), 'utf8') +
      ";IWER.metaQuest3.controllerConfig.layout.left.gamepad.buttons.splice(7,9,null,null,null,null,null,{id:'menu',type:'binary'}); window.device=new IWER.XRDevice(IWER.metaQuest3); device.installRuntime({forceInstall:true});",
  });
  await pagina.goto(url);
  await pagina.waitForFunction(() =>
    document.querySelector('a-scene')?.renderStarted &&
    document.querySelector('#field-bounds').getObject3D('mesh') &&
    document.querySelector('#player-rig').components['locomocao-jogador']);

  await pagina.locator('.a-enter-vr-button').click();
  await pagina.waitForFunction(() =>
    document.querySelector('a-scene').is('vr-mode') &&
    document.querySelector('#vr-menu').object3D.visible);

  await pagina.evaluate(async () => {
    const scene = document.querySelector('a-scene');
    const session = scene.renderer.xr.getSession();
    window.qa = {
      scene,
      rig: () => document.querySelector('#player-rig').object3D,
      loco: () => document.querySelector('#player-rig').components['locomocao-jogador'],
      async frames(n = 3) { while (n-- > 0) await new Promise((r) => session.requestAnimationFrame(r)); },
      async apertar(id, lado = 'right') {
        device.controllers[lado].updateButtonValue(id, 1);
        await this.frames(2);
        device.controllers[lado].updateButtonValue(id, 0);
        await this.frames(2);
      },
      async posicionar(rx, rz, yawGraus = 0, hx = 0, hz = 0) {
        const rig = this.rig();
        rig.position.set(rx, 0, rz);
        rig.rotation.set(0, THREE.MathUtils.degToRad(yawGraus), 0);
        device.position.set(hx, 1.6, hz);
        this.loco().parar();
        await this.frames(3);
      },
      async passoFisico(hx, hz, passos = 8) {
        const x0 = device.position.x;
        const z0 = device.position.z;
        for (let i = 1; i <= passos; i++) {
          const s = i / passos;
          device.position.set(x0 + (hx - x0) * s, 1.6, z0 + (hz - z0) * s);
          await this.frames(1);
        }
        await this.frames(2);
      },
      ler() {
        const rig = this.rig();
        const camXR = scene.renderer.xr.getCamera().getWorldPosition(new THREE.Vector3());
        const cabeca = this.loco().posicaoCabeca(new THREE.Vector3());
        return {
          rig: { x: rig.position.x, z: rig.position.z },
          cam: { x: camXR.x, z: camXR.z },
          cabeca: { x: cabeca.x, z: cabeca.z },
        };
      },
    };
    // Escolhe a mão direita e fecha o painel.
    await qa.apertar('trigger', 'right');
    await qa.apertar('menu', 'left');
  });
  assert.equal(await pagina.evaluate(() => document.querySelector('#vr-menu').object3D.visible), false);

  // 1. Quatro paredes do pátio: +X (7,5), -X (-7,5), -Z (-11,1) e +Z (6,2 fora da ponte).
  const paredes = [
    { nome: '+X', rig: [7.0, 0], passo: [1.5, 0], eixo: 'x', limite: 7.5, dir: 1 },
    { nome: '-X', rig: [-7.0, 0], passo: [-1.5, 0], eixo: 'x', limite: -7.5, dir: -1 },
    { nome: '-Z', rig: [0, -10.6], passo: [0, -1.5], eixo: 'z', limite: -11.1, dir: -1 },
    { nome: '+Z', rig: [3.0, 5.7], passo: [0, 1.5], eixo: 'z', limite: 6.2, dir: 1 },
  ];
  for (const p of paredes) {
    const r = await pagina.evaluate(async (p) => {
      await qa.posicionar(p.rig[0], p.rig[1], 0, 0, 0);
      await qa.passoFisico(p.passo[0], p.passo[1]);
      const contra = qa.ler();
      // Recua fisicamente 0,6 m a partir do ponto empurrado: a cabeça afasta-se livremente da parede.
      await qa.passoFisico(p.passo[0] - p.dir * (p.eixo === 'x' ? 0.6 : 0),
        p.passo[1] - p.dir * (p.eixo === 'z' ? 0.6 : 0));
      const recuo = qa.ler();
      return { contra, recuo };
    }, p);
    const esperadoRig = p.limite - p.passo[p.eixo === 'x' ? 0 : 1];
    assert(Math.abs(r.contra.cam[p.eixo] - p.limite) < 0.02,
      `parede ${p.nome}: câmera XR não pode atravessar ${p.limite} (obtido ${r.contra.cam[p.eixo].toFixed(3)})`);
    assert(Math.abs(r.contra.cabeca[p.eixo] - p.limite) < 0.02,
      `parede ${p.nome}: cabeça não pode atravessar ${p.limite} (obtido ${r.contra.cabeca[p.eixo].toFixed(3)})`);
    assert(Math.abs(r.contra.rig[p.eixo] - esperadoRig) < 0.02,
      `parede ${p.nome}: rig deveria ser empurrado para ${esperadoRig.toFixed(2)} (obtido ${r.contra.rig[p.eixo].toFixed(3)})`);
    assert(Math.abs(r.recuo.cam[p.eixo] - (p.limite - p.dir * 0.6)) < 0.03,
      `parede ${p.nome}: recuo físico livre (obtido ${r.recuo.cam[p.eixo].toFixed(3)})`);
    console.log(`PASS parede ${p.nome}: cabeça contida em ${r.contra.cam[p.eixo].toFixed(2)} m (rig ${r.contra.rig[p.eixo].toFixed(2)} m)`);
  }

  // 2. Rig girado 90° e 180° andando fisicamente contra a parede.
  for (const [yaw, rx, rz, hx, hz, eixo, limite] of [
    [90, 0, -10.5, 1.5, 0, 'z', -11.1],    // com rig em +90°, +X local aponta para -Z mundo
    [180, -7.0, 0, 1.5, 0, 'x', -7.5],     // com rig em 180°, +X local aponta para -X mundo
  ]) {
    const r = await pagina.evaluate(async ({ yaw, rx, rz, hx, hz }) => {
      await qa.posicionar(rx, rz, yaw, 0, 0);
      await qa.passoFisico(hx, hz);
      return qa.ler();
    }, { yaw, rx, rz, hx, hz });
    assert(Math.abs(r.cam[eixo] - limite) < 0.02,
      `rig ${yaw}°: câmera XR atravessou ${limite} (obtido ${r.cam[eixo].toFixed(3)})`);
    console.log(`PASS rig girado ${yaw}°: cabeça contida em ${eixo} = ${r.cam[eixo].toFixed(2)} m`);
  }

  // 3. Obstáculos: boneco (0, -4, r = 0,65), baliza esquerda (-1,5, -4, r = 0,40) e caixote lançável.
  const obstaculos = await pagina.evaluate(async () => {
    // Boneco de treino
    await qa.posicionar(0, -3.0, 0, 0, 0);
    await qa.passoFisico(0, -1.0);
    const boneco = qa.ler();

    // Baliza esquerda
    await qa.posicionar(-1.5, -3.3, 0, 0, 0);
    await qa.passoFisico(0, -0.7);
    const baliza = qa.ler();

    // Primeiro caixote lançável livre
    const caixaEl = document.querySelector('#objetos-lancaveis > :nth-child(1)');
    const caixaComp = caixaEl.components['objeto-lancavel'];
    const pCaixa = caixaEl.object3D.getWorldPosition(new THREE.Vector3());
    await qa.posicionar(pCaixa.x, pCaixa.z + caixaComp.raio + 0.5, 0, 0, 0);
    await qa.passoFisico(0, -0.7);
    const caixa = { ...qa.ler(), alvo: { x: pCaixa.x, z: pCaixa.z }, raio: caixaComp.raio };

    return { boneco, baliza, caixa };
  });
  const distBoneco = Math.hypot(obstaculos.boneco.cam.x, obstaculos.boneco.cam.z + 4);
  const distBaliza = Math.hypot(obstaculos.baliza.cam.x + 1.5, obstaculos.baliza.cam.z + 4);
  const distCaixa = Math.hypot(obstaculos.caixa.cam.x - obstaculos.caixa.alvo.x,
    obstaculos.caixa.cam.z - obstaculos.caixa.alvo.z);
  assert(distBoneco >= 0.64, `boneco atravessado: distância ${distBoneco.toFixed(3)} m`);
  assert(distBaliza >= 0.39, `baliza atravessada: distância ${distBaliza.toFixed(3)} m`);
  assert(distCaixa >= obstaculos.caixa.raio - 0.02,
    `caixote atravessado: distância ${distCaixa.toFixed(3)} m < raio ${obstaculos.caixa.raio}`);
  console.log(`PASS obstáculos: boneco ${distBoneco.toFixed(2)} m, baliza ${distBaliza.toFixed(2)} m, caixote ${distCaixa.toFixed(2)} m.`);

  // 4. Mureta da ponte (|X| <= 0,75 em Z = 8,5) e menu aberto (bloqueado() === true) ainda contêm a cabeça.
  const extras = await pagina.evaluate(async () => {
    await qa.posicionar(0, 8.5, 0, 0, 0);
    await qa.passoFisico(1.4, 0);
    const ponte = qa.ler();

    await qa.posicionar(7.0, 0, 0, 0, 0);
    await qa.apertar('menu', 'left');
    const bloqueado = qa.loco().bloqueado();
    await qa.passoFisico(1.3, 0);
    const comMenu = qa.ler();
    await qa.apertar('menu', 'left');
    return { ponte, bloqueado, comMenu };
  });
  assert(Math.abs(extras.ponte.cam.x - 0.75) < 0.02,
    `ponte: cabeça atravessou lateral 0,75 (obtido ${extras.ponte.cam.x.toFixed(3)})`);
  assert.equal(extras.bloqueado, true, 'menu aberto bloqueia locomoção artificial');
  assert(Math.abs(extras.comMenu.cam.x - 7.5) < 0.02,
    `menu aberto: cabeça atravessou parede 7,5 (obtido ${extras.comMenu.cam.x.toFixed(3)})`);
  console.log(`PASS ponte (x = ${extras.ponte.cam.x.toFixed(2)} m) e menu aberto (x = ${extras.comMenu.cam.x.toFixed(2)} m).`);

  assert.deepEqual(erros, []);
}).catch((erro) => {
  console.error(erro);
  process.exit(1);
});
