const assert = require('node:assert/strict');
const fs = require('node:fs');
const { comNavegador } = require('./ambiente.cjs');
const { shapes } = require('./tracados.cjs');

// A baliza direita em (1,5; 1,2; -4) garante um obstáculo sem acertar o boneco.
const GIRO_BALIZA = Math.atan2(1.5, 4 - 0.25);

comNavegador(async (browser, url) => {
  const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on('pageerror', (e) => {
    errors.push(String(e));
    console.error('PAGE', e);
  });
  const hand = 'right';
  await page.addInitScript((v) => {
    window.dominant = v;
  }, hand);
  page.on('requestfailed', (req) =>
    console.error('REQUEST', req.url(), req.failure()),
  );
  console.log('Chrome', browser.version());
  await page.addInitScript({
    content:
      fs.readFileSync(require.resolve('iwer/build/iwer.min.js'), 'utf8') +
      ";IWER.metaQuest3.controllerConfig.layout.left.gamepad.buttons.splice(7,9,null,null,null,null,null,{id:'menu',type:'binary'}); window.device=new IWER.XRDevice(IWER.metaQuest3); device.installRuntime({forceInstall:true});",
  });
  await page.goto(url);
  await page.waitForFunction(
    () =>
      document.querySelector('a-scene')?.renderStarted &&
      document.querySelector('#field-bounds').getObject3D('mesh'),
  );
  await page.locator('.a-enter-vr-button').click();
  await page.waitForFunction(
    () => document.querySelector('#vr-menu').object3D.visible,
  );
  await page.evaluate(giroBaliza => {
    const scene = document.querySelector('a-scene'),
      session = scene.renderer.xr.getSession(),
      ctl = device.controllers[dominant];
    window.qa = {
      scene,
      ctl,
      log: [],
      frames: async function (n = 2) {
        while (n-- > 0)
          await new Promise((r) => session.requestAnimationFrame(r));
      },
      async button(id, v, side = dominant) {
        device.controllers[side].updateButtonValue(id, v);
        await this.frames(2);
      },
      async aim(miss = false) {
        ctl.position.set(0, 1.2, -0.25);
        ctl.quaternion.set(
          0,
          miss ? Math.sin(-giroBaliza / 2) : 0,
          0,
          miss ? Math.cos(giroBaliza / 2) : 1,
        );
        await this.frames(3);
      },
      async draw(points) {
        ctl.quaternion.set(0, 0, 0, 1);
        const pos = ([x, y]) =>
          ctl.position.set((x - 0.5) * 0.46, 1.13 + y * 0.46, -0.32);
        pos(points[0]);
        await this.frames(2);
        await this.button('trigger', 1);
        for (let i = 1; i < points.length; i++) {
          const a = points[i - 1],
            b = points[i],
            steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 6);
          for (let k = 1; k <= steps; k++) {
            pos([
              a[0] + ((b[0] - a[0]) * k) / steps,
              a[1] + ((b[1] - a[1]) * k) / steps,
            ]);
            await this.frames(2);
          }
        }
        await this.button('trigger', 0);
      },
    };
    for (const evt of [
      'feitico-impacto',
      'feitico-reconhecido',
      'feitico-falhou',
      'feitico-cancelado',
      'feitico-disparado',
      'feitico-acerto',
      'feitico-erro',
      'boneco-reagiu',
    ])
      scene.addEventListener(evt, (e) => {
        let d = {};
        for (const k of [
          'feitico',
          'motivo',
          'confianca',
          'origem',
          'direcao',
          'cor',
          'ponto',
        ])
          if (k in (e.detail || {})) d[k] = e.detail[k];
        qa.log.push([evt, d]);
      });
  }, GIRO_BALIZA);
  await page.evaluate(async () => {
    await qa.button('trigger', 1);
    await qa.button('trigger', 0);
    await qa.frames(3);
  });
  assert.equal(await page.locator('#handedness').inputValue(), hand);
  // Após a escolha da mão, o painel passa à Introdução; o ☰ o fecha.
  assert.deepEqual(
    await page.locator('#vr-menu').evaluate((el) => [
      el.object3D.visible,
      el.components['menu-painel'].modo,
      el.components['menu-painel'].abaAtiva,
    ]),
    [true, 'abas', 'introducao'],
  );
  await page.evaluate(async () => {
    await qa.button('menu', 1, 'left');
    await qa.button('menu', 0, 'left');
  });
  assert.equal(
    await page.locator('#vr-menu').evaluate((el) => el.object3D.visible),
    false,
  );
  assert.deepEqual(await page.evaluate(() => qa.log), []);
  console.log('Entrada no Quest 3 sem eventos de magia.');
  const getLog = () => page.evaluate(() => qa.log);
  const draw = async (name) => {
    const start = (await getLog()).length;
    await page.evaluate((points) => qa.draw(points), shapes[name]);
    const entries = (await getLog()).slice(start);
    console.log('desenho', name, JSON.stringify(entries));
    assert.equal(
      entries.filter(([type]) => type === 'feitico-reconhecido').length,
      1,
    );
    assert.equal(
      entries.find(([type]) => type === 'feitico-reconhecido')[1].feitico,
      name,
    );
    assert(!entries.some(([type]) => type === 'feitico-disparado'));
  };
  const fire = async (name, miss = false, button = 'squeeze') => {
    const before = (await getLog()).length;
    await page.evaluate(
      async ({ miss, button }) => {
        await qa.aim(miss);
        await qa.button(button, 1);
        await qa.button(button, 0);
      },
      { miss, button },
    );
    const shots = (await getLog())
      .slice(before)
      .filter(([type]) => type === 'feitico-disparado');
    assert.equal(shots.length, 1);
    const d = shots[0][1];
    assert.equal(d.feitico, name);
    assert(Math.abs(d.origem.y - 1.2) < 0.02, JSON.stringify(d));
    assert(
      Math.abs(d.direcao.x - (miss ? Math.sin(GIRO_BALIZA) : 0)) < 0.02,
      JSON.stringify(d),
    );
    assert(
      Math.abs(d.direcao.z + (miss ? Math.cos(GIRO_BALIZA) : 1)) < 0.02,
      JSON.stringify(d),
    );
    const eye = await page.evaluate(() =>
      qa.scene.renderer.xr
        .getCamera()
        .cameras[0].getWorldDirection(new THREE.Vector3())
        .toArray(),
    );
    if (!miss) assert(Math.abs(eye[0]) > 0.5, JSON.stringify(eye));
    console.log('disparo', button, JSON.stringify(d));
    return d;
  };
  const sampleTarget = async () =>
    page.evaluate(() => {
      const root = document.querySelector('#training-dummy').object3D;
      root.updateWorldMatrix(true, true);
      const data = {};
      root.traverse((o) => {
        let visible = true;
        for (let ancestor = o; ancestor; ancestor = ancestor.parent)
          visible &&= ancestor.visible;
        data[o.uuid] = {
          type: o.type,
          name: o.name,
          visible,
          m: o.matrixWorld.toArray(),
        };
      });
      return data;
    });
  const targetShift = (base, snapshot) =>
    Math.max(
      0,
      ...Object.entries(base).flatMap(([id, old]) => {
        const o = snapshot[id];
        if (!old.visible || !o?.visible) return [];
        return [Math.max(...o.m.map((v, i) => Math.abs(v - old.m[i])))];
      }),
    );
  const waitDelta = (ms) => page.waitForTimeout(ms);
  const face = async (turn) =>
    page.evaluate(async (turn) => {
      device.quaternion.set(0, Math.sin(turn / 2), 0, Math.cos(turn / 2));
      await qa.frames(2);
    }, turn);
  const base = await sampleTarget();
  const observe = () =>
    page.evaluate(() => {
      const xr = qa.scene.renderer.xr.getSession(),
        target = document.querySelector('#training-dummy').object3D;
      const wand = qa.scene.object3D.getObjectByName('dummy-training-wand');
      const aura = qa.scene.object3D.getObjectByName('levioso-aura');
      const boneco = document.querySelector('#training-dummy').components['alvo-boneco'];
      const fx = qa.scene.components['efeitos-feiticos'];
      qa.samples = [];
      const measure = () => {
        if (!qa.samples) return;
        const w = wand?.getWorldPosition(new THREE.Vector3());
        qa.samples.push({
          t: qa.scene.time,
          y: target.position.y,
          angle: target.rotation.x,
          // A grade procedural fica oculta quando a marca vem do GLB.
          mark: boneco.crucioAuraGroup.visible || boneco.efeitosModelo.some(i =>
            i.feitico === 'crucio' && i.peca === 'marca' && i.raiz.parent && i.raiz.visible),
          aura: aura?.visible,
          detached: wand?.parent?.name === 'dummy-world-fx',
          wandY: w?.y,
          beam: fx.activeBeams.length,
          beamPose: fx.activeBeams.map(b => ({
            origem: b.group.getWorldPosition(new THREE.Vector3()).toArray(),
            ponta: fx.getWandTipWorldRay().origin.toArray(),
            fim: b.group.localToWorld(new THREE.Vector3(0, 0, -b.beamLength)).toArray(),
          })),
          proj: fx.activeProjectiles.map((p) => [
            p.traveled,
            ...p.group.position.toArray(),
          ]),
        });
        xr.requestAnimationFrame(measure);
      };
      xr.requestAnimationFrame(measure);
    });
  const stopObserve = () =>
    page.evaluate(() => {
      const out = qa.samples;
      qa.samples = null;
      return out;
    });
  for (const round of [1, 2]) {
    for (const name of Object.keys(shapes)) {
      await face(0);
      await draw(name);
      await face(0.58);
      const start = (await getLog()).length;
      await observe();
      await fire(name, false, round === 1 ? 'squeeze' : 'trigger');
      const obs = [];
      for (const t of [0, 200, 280, 330, 400]) {
        await waitDelta(t);
        obs.push(await sampleTarget());
        if (round === 1 && t === (name === 'levioso' ? 330 : 200)) {
          await face(0);
        }
      }
      const max = Math.max(...obs.map((o) => targetShift(base, o)));
      assert(max > 0.025, name + ' reaction ' + max);
      // Espera até o fim da reação na conjuração simples (sem voz), pelas durações do boneco:
      // Levioso sobe, fica no ar o tempo da tabela e desce; a marca do Crucio dura o dano contínuo.
      const duracao = await page.evaluate((name) => {
        const boneco = document.querySelector('#training-dummy').components['alvo-boneco'];
        const dano = AFRAME.components['alvo-boneco'].dano(name, 'simples');
        if (name === 'levioso')
          return boneco.data.levitateRiseTime + dano.erguer + boneco.data.levitateDropTime;
        if (name === 'crucio') return dano.continuo.duracao;
        return 0;
      }, name);
      await waitDelta(Math.max(1800, duracao * 1000 - 1210 + 600));
      if (name === 'crucio') {
        // O GLB continua na cena durante a dissipação de 0,6 s após o fim do dano.
        await page.waitForFunction(() => qa.samples.some(s => s.beam && s.mark) &&
          !qa.samples.at(-1).mark, null, { timeout: 2500 });
      }
      const end = await sampleTarget(),
        residue = targetShift(base, end);
      assert(residue < 0.004, name + ' did not reset ' + residue);
      const samples = await stopObserve(),
        events = (await getLog()).slice(start);
      const hit = events.filter(([t]) => t === 'feitico-acerto');
      assert.equal(hit.length, 1);
      assert.equal(events.filter(([t]) => t === 'boneco-reagiu').length, 1);
      assert(Math.abs(hit[0][1].ponto.y - 1.2) < 0.01);
      if (name === 'levioso')
        assert(samples.some((s) => s.aura && s.y >= 1.48));
      if (name === 'bombarda')
        assert(samples.some((s) => Math.abs(s.angle) > 0.1));
      if (name === 'crucio') {
        const ativo = samples.findIndex(s => s.beam && s.mark);
        assert(ativo >= 0, 'Marca visível durante o feixe');
        assert(samples.slice(ativo + 1).some(s => !s.beam && s.mark), 'Marca persiste após o feixe');
        assert(!samples.at(-1).beam && !samples.at(-1).mark, 'Feixe e marca saem da cena');
      }
      if (name === 'expelliarmus')
        assert(
          samples.some((s) => s.detached && s.wandY > 1.3) &&
            samples.some((s) => s.detached && s.wandY < 0.1) &&
            !samples.at(-1).detached,
        );
      console.log('PASS', round, name, { max, residue });
    }
  }
  for (const name of Object.keys(shapes)) {
    await face(0);
    await draw(name);
    const missStart = (await getLog()).length;
    await observe();
    const disparo = await fire(name, true);
    await page.evaluate(async () => {
      qa.ctl.position.set(-0.42, 1.5, -0.15);
      qa.ctl.quaternion.set(0, 0, 0, 1);
      await qa.frames(3);
    });
    for (let i = 0; i < 21; i++) {
      await waitDelta(100);
      assert(targetShift(base, await sampleTarget()) < 0.001);
    }
    const missSamples = await stopObserve(),
      flight = missSamples.flatMap((s) => s.proj),
      poses = missSamples.flatMap((s) => s.beamPose);
    const impactos = (await getLog()).slice(missStart).filter(([t]) => t === 'feitico-impacto');
    assert.equal(impactos.length, 1, name + ' alcança a baliza');
    const ponto = impactos[0][1].ponto;
    assert(Math.hypot(ponto.x - 1.5, ponto.y - 1.2, ponto.z + 4) < 0.13, JSON.stringify(ponto));
    if (name === 'levioso' || name === 'bombarda') {
      console.log(
        'voo max',
        Math.max(...flight.map((p) => p[0])).toFixed(2),
        'impacto',
        JSON.stringify(impactos),
      );
      assert(
        flight.length > 1 &&
          missSamples.at(-1).proj.length === 0,
      );
      for (const [r, x, y, z] of flight)
        assert(
          Math.abs(x - (disparo.origem.x + r * disparo.direcao.x)) < 0.003 &&
            Math.abs(z - (disparo.origem.z + r * disparo.direcao.z)) < 0.003 &&
            Math.abs(y - disparo.origem.y) < 0.001,
        );
    } else {
      console.log('impacto feixe', JSON.stringify(impactos));
      assert(poses.length > 1 && !missSamples.at(-1).beam);
      const perto = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 0.004);
      // No feixe contínuo, a origem acompanha a mão e o extremo atingido fica fixo.
      assert(poses.some(p => !perto(p.origem, poses[0].origem)), 'Origem acompanha o movimento da mão');
      assert(perto(poses[0].fim, [ponto.x, ponto.y, ponto.z]), 'O feixe termina no contato com a baliza');
      for (const p of poses) {
        assert(perto(p.origem, p.ponta), 'Origem coincide com a ponta da varinha');
        assert(perto(p.fim, poses[0].fim), 'Extremo do feixe permanece fixo');
      }
    }
    assert(
      (await getLog()).slice(missStart).some(([t]) => t === 'feitico-erro'),
    );
    assert(
      !(await getLog()).slice(missStart).some(([t]) => t === 'boneco-reagiu'),
    );
    console.log('PASS ' + name + ' atinge a baliza, dissipa e não move o boneco.');
  }
  const startInvalid = (await getLog()).length;
  await page.evaluate(() =>
    qa.draw([
      [0, 0],
      [0.4, 0.3],
      [0.8, 0.6],
    ]),
  );
  assert.deepEqual(
    (await getLog()).slice(startInvalid).map(([t]) => t),
    ['feitico-falhou'],
  );
  await draw('expelliarmus');
  const replace = (await getLog()).length;
  await draw('crucio');
  assert.deepEqual(
    (await getLog()).slice(replace).map(([t]) => t),
    ['feitico-cancelado', 'feitico-reconhecido'],
  );
  const menuStart = (await getLog()).length;
  await page.evaluate(async () => {
    await qa.button('menu', 1, 'left');
    await qa.button('menu', 0, 'left');
  });
  assert(await page.locator('#vr-menu').evaluate((el) => el.object3D.visible));
  await page.evaluate(async () => {
    await qa.button('trigger', 1);
    await qa.button('trigger', 0);
    await qa.button('squeeze', 1);
    await qa.button('squeeze', 0);
  });
  assert.deepEqual(
    (await getLog()).slice(menuStart).map(([t]) => t),
    ['feitico-cancelado'],
  );
  // Com o painel aberto, gatilho e grip não conjuram; o ☰ fecha o painel.
  await page.evaluate(async () => {
    await qa.button('menu', 1, 'left');
    await qa.button('menu', 0, 'left');
  });
  assert.equal(
    await page.locator('#vr-menu').evaluate((el) => el.object3D.visible),
    false,
  );
  await draw('levioso');
  const disconnect = (await getLog()).length;
  await page.evaluate(async (pts) => {
    qa.ctl.connected = false;
    await qa.frames(4);
    qa.ctl.setButtonValueImmediate('trigger', 1);
    qa.ctl.connected = true;
    await qa.frames(3);
    await qa.draw(pts);
    await qa.button('squeeze', 1);
    await qa.button('squeeze', 0);
  }, shapes.expelliarmus);
  assert.deepEqual(
    (await getLog()).slice(disconnect).map(([t]) => t),
    ['feitico-cancelado'],
  );
  await draw('bombarda');
  const exitStart = (await getLog()).length;
  await page.evaluate(() => document.querySelector('a-scene').exitVR());
  assert.deepEqual(
    (await getLog()).slice(exitStart).map(([t]) => t),
    ['feitico-cancelado'],
  );
  console.log(
    'PASS traço inválido, substituição, menu, perda de rastreamento e saída de VR',
  );
  assert.deepEqual(errors, []);
  console.log('PASS sem erros de página em ' + page.url());
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
