// Ensaio de desenho em movimento (D1) e Protego andando no B (D2), no modo de mesa e no perfil
// Meta Quest 3 do IWER. Compara a taxa de acerto e a confiança do reconhecimento dos oito feitiços
// parado e andando, confirma que o rig não para durante o traço e que o rastro acompanha o rig.
// Uso, a partir da raiz da worktree: node testes-locais/desenho-em-movimento.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { comNavegador } = require('./ambiente.cjs');

const FEITICOS = [
  'levioso', 'bombarda', 'crucio', 'expelliarmus',
  'wingardium-leviosa', 'accio', 'confringo', 'diffindo',
];

comNavegador(async (browser, url) => {
  const erros = [];
  const pagina = await browser.newPage({ viewport: { width: 1280, height: 800 } });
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
    document.querySelector('a-scene').components['tracado-varinha'] &&
    document.querySelector('#player-rig').components['locomocao-jogador']);

  await pagina.evaluate(() => {
    const scene = document.querySelector('a-scene');
    window.qa = {
      scene,
      rig: () => document.querySelector('#player-rig').object3D,
      loco: () => document.querySelector('#player-rig').components['locomocao-jogador'],
      tracado: () => scene.components['tracado-varinha'],
      ultimo: null,
      posicionar(x, z, yaw = 0) {
        const rig = this.rig();
        rig.position.set(x, 0, z);
        rig.rotation.set(0, yaw, 0);
        this.loco().parar();
      },
      pontos(feitico) {
        return AFRAME.components['tracado-varinha'].gestos.find((g) => g.feitico === feitico).pontos;
      },
    };
    scene.addEventListener('feitico-reconhecido', (e) => {
      qa.ultimo = { ok: true, feitico: e.detail.feitico, confianca: e.detail.confianca };
    });
    scene.addEventListener('feitico-falhou', (e) => {
      qa.ultimo = { ok: false, motivo: e.detail.motivo };
    });
  });

  // O rastro luminoso pertence ao #player-rig, acompanhando o jogador sem ficar para trás.
  assert.equal(
    await pagina.evaluate(() => qa.tracado().trails.every((m) => m.parent === qa.rig())),
    true,
    'rastro deve estar preso ao #player-rig',
  );

  // ---------------------------------------------------------------- Modo de mesa: parado × andando
  const C = { x: 900, y: 430 };
  const S = 260;
  const px = ([u, v]) => [C.x + (u - 0.5) * S, C.y - (v - 0.5) * S];

  const desenharMesa = async (feitico, teclas = []) => {
    const pts = await pagina.evaluate((f) => qa.pontos(f), feitico);
    await pagina.evaluate(() => {
      qa.tracado().suspender();
      qa.posicionar(0, 3, 0);
      qa.ultimo = null;
    });
    for (const k of teclas) await pagina.keyboard.down(k);
    if (teclas.length) await pagina.waitForTimeout(160);
    const inicio = await pagina.evaluate(() => {
      const p = qa.rig().position;
      return { x: p.x, z: p.z };
    });
    const [x0, y0] = px(pts[0]);
    await pagina.mouse.move(x0, y0);
    await pagina.mouse.down({ button: 'right' });
    let bloqueouDurante = false;
    for (let i = 1; i < pts.length; i++) {
      const [x, y] = px(pts[i]);
      await pagina.mouse.move(x, y, { steps: 8 });
      if (i === 1) {
        bloqueouDurante = await pagina.evaluate(() => qa.loco().bloqueado());
      }
    }
    const fim = await pagina.evaluate(() => {
      const p = qa.rig().position;
      return { x: p.x, z: p.z, drawing: qa.tracado().drawing, rastro: qa.tracado().trails[0].count };
    });
    await pagina.mouse.up({ button: 'right' });
    if (teclas.length) await pagina.waitForTimeout(140);
    const apos = await pagina.evaluate(() => {
      const p = qa.rig().position;
      return { x: p.x, z: p.z, ultimo: qa.ultimo };
    });
    for (const k of teclas) await pagina.keyboard.up(k);
    await pagina.waitForTimeout(60);
    return {
      feitico,
      reconhecido: apos.ultimo?.feitico ?? null,
      confianca: apos.ultimo?.confianca ?? 0,
      deslocouDurante: Math.hypot(fim.x - inicio.x, fim.z - inicio.z),
      deslocouApos: Math.hypot(apos.x - fim.x, apos.z - fim.z),
      bloqueouDurante,
      drawing: fim.drawing,
      rastro: fim.rastro,
    };
  };

  const mesaParado = [];
  const mesaAndando = [];
  const direcoesMesa = [['KeyW'], ['KeyD'], ['KeyA'], ['KeyW', 'KeyD'], ['KeyS'], ['KeyW', 'KeyA'], ['KeyW', 'Shift'], ['KeyD', 'Shift']];
  for (let i = 0; i < FEITICOS.length; i++) {
    const f = FEITICOS[i];
    mesaParado.push(await desenharMesa(f, []));
    mesaAndando.push(await desenharMesa(f, direcoesMesa[i]));
  }
  const acertosMesaParado = mesaParado.filter((r) => r.reconhecido === r.feitico).length;
  const acertosMesaAndando = mesaAndando.filter((r) => r.reconhecido === r.feitico).length;
  console.log(`Mesa parado:  ${acertosMesaParado}/${FEITICOS.length} (confiança média ${(mesaParado.reduce((s, r) => s + r.confianca, 0) / FEITICOS.length).toFixed(3)})`);
  console.log(`Mesa andando: ${acertosMesaAndando}/${FEITICOS.length} (confiança média ${(mesaAndando.reduce((s, r) => s + r.confianca, 0) / FEITICOS.length).toFixed(3)})`);
  assert.equal(acertosMesaParado, FEITICOS.length, JSON.stringify(mesaParado));
  assert.equal(acertosMesaAndando, FEITICOS.length, JSON.stringify(mesaAndando));
  for (const r of mesaAndando) {
    assert.equal(r.bloqueouDurante, false, `${r.feitico}: locomoção não pode bloquear durante o traço`);
    assert.equal(r.drawing, true, `${r.feitico}: traço ativo`);
    assert(r.rastro > 0, `${r.feitico}: rastro visível`);
    assert(r.deslocouDurante > 0.15, `${r.feitico}: rig deveria andar durante o traço (${r.deslocouDurante.toFixed(3)} m)`);
    assert(r.deslocouApos > 0.05, `${r.feitico}: rig deveria continuar andando após soltar (${r.deslocouApos.toFixed(3)} m)`);
  }

  // ---------------------------------------------------------------- IWER (Meta Quest 3): parado × andando
  await pagina.locator('.a-enter-vr-button').click();
  await pagina.waitForFunction(() => document.querySelector('a-scene').is('vr-mode') &&
    document.querySelector('#vr-menu').object3D.visible);
  await pagina.evaluate(async () => {
    const session = qa.scene.renderer.xr.getSession();
    Object.assign(qa, {
      async frames(n = 2) { while (n-- > 0) await new Promise((r) => session.requestAnimationFrame(r)); },
      async botao(id, v, lado = 'right', quadros = 2) {
        device.controllers[lado].updateButtonValue(id, v);
        await this.frames(quadros);
      },
    });
    await qa.botao('trigger', 1, 'right');
    await qa.botao('trigger', 0, 'right');
    await qa.frames(3);
    await qa.botao('menu', 1, 'left');
    await qa.botao('menu', 0, 'left');
    await qa.frames(3);
  });
  assert.equal(await pagina.evaluate(() => document.querySelector('#vr-menu').object3D.visible), false);

  const desenharVR = (feitico, eixo, yawGraus = 0) =>
    pagina.evaluate(async ({ feitico, eixo, yawGraus }) => {
      qa.tracado().suspender();
      qa.posicionar(0, 3, THREE.MathUtils.degToRad(yawGraus));
      qa.ultimo = null;
      const pts = qa.pontos(feitico);
      const esq = device.controllers.left;
      const dir = device.controllers.right;
      dir.quaternion.set(0, 0, 0, 1);
      const pos = ([x, y]) => dir.position.set((x - 0.5) * 0.46, 1.13 + y * 0.46, -0.32);
      pos(pts[0]);
      if (eixo) esq.updateAxes('thumbstick', eixo[0], eixo[1]);
      await qa.frames(6);
      const inicio = qa.rig().position.clone();
      await qa.botao('trigger', 1, 'right', 2);
      let bloqueouDurante = false;
      for (let i = 1; i < pts.length; i++) {
        const [a, b] = [pts[i - 1], pts[i]];
        const n = Math.max(4, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 6));
        for (let k = 1; k <= n; k++) {
          pos([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
          await qa.frames(1);
          if (i === 1 && k === 1) bloqueouDurante = qa.loco().bloqueado();
        }
      }
      const fim = qa.rig().position.clone();
      const rastro = qa.tracado().trails[0].count;
      await qa.botao('trigger', 0, 'right', 2);
      await qa.frames(8);
      const apos = qa.rig().position.clone();
      if (eixo) esq.updateAxes('thumbstick', 0, 0);
      await qa.frames(3);
      return {
        feitico,
        reconhecido: qa.ultimo?.feitico ?? null,
        confianca: qa.ultimo?.confianca ?? 0,
        deslocouDurante: inicio.distanceTo(fim),
        deslocouApos: fim.distanceTo(apos),
        bloqueouDurante,
        rastro,
      };
    }, { feitico, eixo, yawGraus });

  const vrParado = [];
  const vrAndando = [];
  const eixosVR = [
    [0, -1], [1, 0], [-1, 0], [0.7, -0.7],
    [0, 1], [-0.7, -0.7], [0, -1], [1, 0],
  ];
  for (let i = 0; i < FEITICOS.length; i++) {
    const f = FEITICOS[i];
    vrParado.push(await desenharVR(f, null, 0));
    vrAndando.push(await desenharVR(f, eixosVR[i], i >= 6 ? 90 : 0));
  }
  const acertosVrParado = vrParado.filter((r) => r.reconhecido === r.feitico).length;
  const acertosVrAndando = vrAndando.filter((r) => r.reconhecido === r.feitico).length;
  const mediaVrParado = vrParado.reduce((s, r) => s + r.confianca, 0) / FEITICOS.length;
  const mediaVrAndando = vrAndando.reduce((s, r) => s + r.confianca, 0) / FEITICOS.length;
  console.log(`IWER parado:  ${acertosVrParado}/${FEITICOS.length} (confiança média ${mediaVrParado.toFixed(3)})`);
  console.log(`IWER andando: ${acertosVrAndando}/${FEITICOS.length} (confiança média ${mediaVrAndando.toFixed(3)})`);
  assert.equal(acertosVrParado, FEITICOS.length, JSON.stringify(vrParado));
  assert.equal(acertosVrAndando, FEITICOS.length, JSON.stringify(vrAndando));
  assert(Math.abs(mediaVrAndando - mediaVrParado) < 0.03,
    `confiança não pode degradar andando (parado ${mediaVrParado.toFixed(3)}, andando ${mediaVrAndando.toFixed(3)})`);
  for (const r of vrAndando) {
    assert.equal(r.bloqueouDurante, false, `${r.feitico}: locomoção bloqueada no VR`);
    assert(r.rastro > 0, `${r.feitico}: rastro visível no VR`);
    assert(r.deslocouDurante > 0.15, `${r.feitico}: rig deveria andar durante o traço no VR (${r.deslocouDurante.toFixed(3)} m)`);
    assert(r.deslocouApos > 0.05, `${r.feitico}: rig deveria continuar andando após soltar no VR (${r.deslocouApos.toFixed(3)} m)`);
  }

  // Também funciona andando com rig girado 180° e erguendo Protego no B enquanto anda.
  const girado = await desenharVR('expelliarmus', [0, -1], 180);
  assert.equal(girado.reconhecido, 'expelliarmus', JSON.stringify(girado));
  assert(girado.deslocouDurante > 0.15, `andando a 180°: ${girado.deslocouDurante.toFixed(3)} m`);

  const protegoAndando = await pagina.evaluate(async () => {
    qa.posicionar(0, 3, 0);
    const escudo = qa.scene.components['escudo-protego'];
    device.controllers.left.updateAxes('thumbstick', 0, -1);
    await qa.frames(6);
    const z0 = qa.rig().position.z;
    await qa.botao('b-button', 1, 'right', 6);
    const ativo = escudo.estaAtivo();
    const z1 = qa.rig().position.z;
    await qa.botao('b-button', 0, 'right', 3);
    device.controllers.left.updateAxes('thumbstick', 0, 0);
    await qa.frames(3);
    return { ativo, andou: z0 - z1 };
  });
  assert.equal(protegoAndando.ativo, true, 'Protego no B ativa andando');
  assert(protegoAndando.andou > 0.05, `rig continua andando com Protego no B (${protegoAndando.andou.toFixed(3)} m)`);
  console.log(`IWER: traço andando a 180° ok (${girado.deslocouDurante.toFixed(2)} m) e Protego no B andando ok (${protegoAndando.andou.toFixed(2)} m).`);

  assert.deepEqual(erros, []);
}).catch((erro) => {
  console.error(erro);
  process.exit(1);
});
