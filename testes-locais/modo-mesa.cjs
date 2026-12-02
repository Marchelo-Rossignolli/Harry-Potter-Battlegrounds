const assert = require('node:assert/strict');
const { shapes } = require('./tracados.cjs');
const { comNavegador, prepararMesa } = require('./entrada-mesa.cjs');

comNavegador(async (browser, url) => {
  const { page, errors, getLog, camYaw, stroke, draw } = await prepararMesa(
    browser,
    url,
  );
  const turnHead = async (dx) => {
    await page.mouse.move(900, 600);
    await page.mouse.down();
    await page.mouse.move(900 + dx, 600, { steps: 10 });
    await page.mouse.up();
  };
  const sampleDummy = () =>
    page.evaluate(() => {
      const root = document.querySelector('#training-dummy').object3D;
      root.updateWorldMatrix(true, true);
      const d = {};
      root.traverse((o) => {
        let v = true;
        for (let p = o; p; p = p.parent) v &&= p.visible;
        d[o.uuid] = { v, m: o.matrixWorld.toArray() };
      });
      return d;
    });
  const shift = (base, snap) =>
    Math.max(
      0,
      ...Object.entries(base).flatMap(([id, old]) => {
        const o = snap[id];
        if (!old.v || !o?.v) return [];
        return [Math.max(...o.m.map((x, i) => Math.abs(x - old.m[i])))];
      }),
    );
  const base = await sampleDummy();
  const fireWith = async (how) => {
    if (how === 'space') await page.keyboard.press('Space');
    else if (how === 'button') {
      await page.locator('#fire-spell').click();
      await page.evaluate(() => document.activeElement.blur());
    } else {
      await page.mouse.move(900, 430);
      await page.mouse.down({ button: 'right' });
      await page.mouse.up({ button: 'right' });
    }
  };
  // Clique esquerdo sem Shift continua girando a camera.
  const y0 = await camYaw();
  await turnHead(-160);
  const turned = await camYaw();
  assert(
    Math.abs(turned - y0) > 0.3,
    'look-controls nao girou: ' + (turned - y0),
  );
  console.log('PASS look-controls gira a camera', turned - y0);
  const modes = {
    levioso: 'right',
    bombarda: 'shift',
    crucio: 'right',
    expelliarmus: 'shift',
  };
  const triggers = {
    levioso: 'space',
    bombarda: 'space',
    crucio: 'button',
    expelliarmus: 'rightclick',
  };
  for (const name of Object.keys(shapes)) {
    await draw(name, modes[name]);
    const start = (await getLog()).length;
    await fireWith(triggers[name]);
    let max = 0;
    for (let i = 0; i < 8; i++) {
      await page.waitForTimeout(80);
      max = Math.max(max, shift(base, await sampleDummy()));
    }
    await page.waitForTimeout(name === 'crucio' ? 3400 : 1900);
    let residue = shift(base, await sampleDummy());
    for (let t = 0; t < 40 && residue >= 0.004; t++) {
      await page.waitForTimeout(200);
      residue = shift(base, await sampleDummy());
    }
    const ev = (await getLog()).slice(start),
      shot = ev.filter(([t]) => t === 'feitico-disparado');
    assert.equal(shot.length, 1);
    const d = shot[0][1];
    const tip = await page.evaluate(() =>
      document
        .querySelector('#wand-tip')
        .object3D.getWorldPosition(new THREE.Vector3())
        .toArray(),
    );
    assert(
      Math.hypot(
        d.origem.x - tip[0],
        d.origem.y - tip[1],
        d.origem.z - tip[2],
      ) < 1e-3,
      'origem fora da ponta ' + JSON.stringify(d),
    );
    assert(d.direcao.z < -0.95, JSON.stringify(d));
    assert.equal(
      ev.filter(([t]) => t === 'feitico-acerto').length,
      1,
      name + ' sem acerto ' + JSON.stringify(ev),
    );
    assert.equal(ev.filter(([t]) => t === 'boneco-reagiu').length, 1);
    assert(max > 0.025, name + ' reacao ' + max);
    assert(residue < 0.004, name + ' sem retorno ' + residue);
    assert.equal(await page.locator('#fire-spell').isDisabled(), true);
    console.log(
      'PASS acerto',
      name,
      triggers[name],
      'camera virada',
      (await camYaw()).toFixed(2),
      { max },
    );
  }

  // Erro lateral: setas giram o punho; o boneco nao se move.
  for (const name of ['levioso', 'expelliarmus']) {
    await draw(name);
    await page.keyboard.down('ArrowLeft');
    await page.waitForTimeout(1100);
    await page.keyboard.up('ArrowLeft');
    const start = (await getLog()).length;
    await page.keyboard.press('Space');
    for (let i = 0; i < 20; i++) {
      await page.waitForTimeout(100);
      assert(shift(base, await sampleDummy()) < 0.001, 'boneco moveu');
    }
    const ev = (await getLog()).slice(start);
    assert(
      ev.some(([t]) => t === 'feitico-erro'),
      JSON.stringify(ev),
    );
    assert(!ev.some(([t]) => t === 'boneco-reagiu' || t === 'feitico-acerto'));
    const d = ev.find(([t]) => t === 'feitico-disparado')[1];
    assert(d.direcao.x < -0.5, JSON.stringify(d));
    await page.locator('#reset-wand').click();
    await page.evaluate(() => document.activeElement.blur());
    console.log('PASS erro lateral', name, JSON.stringify(d.direcao));
  }
  // Invalido, Espaco sem magia, substituicao.
  let s = (await getLog()).length;
  await stroke(
    [
      [0, 0],
      [0.4, 0.3],
      [0.8, 0.6],
    ],
    'right',
  );
  assert.deepEqual(
    (await getLog()).slice(s).map((e) => e[0]),
    ['feitico-falhou'],
  );
  s = (await getLog()).length;
  await page.keyboard.press('Space');
  await page.waitForTimeout(100);
  assert.deepEqual((await getLog()).slice(s), []);
  await draw('expelliarmus');
  s = (await getLog()).length;
  await draw('crucio');
  assert.deepEqual(
    (await getLog()).slice(s).map((e) => e[0]),
    ['feitico-cancelado', 'feitico-reconhecido'],
  );
  console.log('PASS invalido, Espaco sem magia e substituicao');
  // Colisao com o cenario: baliza, muro e piso interrompem o feitico; Bombarda explode ao contato.
  const aimAt = (yaw, pitch) =>
    page.evaluate(
      ([y, p]) => {
        const h = document.querySelector('#wand-hand').object3D;
        h.rotation.set(p, y, 0);
        h.updateMatrixWorld(true);
      },
      [yaw, pitch],
    );
  const alvos = {
    baliza: {
      spell: 'bombarda',
      yaw: Math.atan2(1.75, 3.6),
      pitch: Math.atan2(0.05, 4.0),
      check: (p) =>
        Math.abs(p.x + 1.5) < 0.3 && Math.abs(p.z + 4) < 0.3 && p.y > 0.9,
    },
    muro: {
      spell: 'expelliarmus',
      yaw: Math.PI / 2,
      pitch: 0,
      check: (p) => p.x < -4,
    },
    piso: {
      spell: 'levioso',
      yaw: 0,
      pitch: -1.0,
      check: (p) => Math.abs(p.y) < 0.1 && p.z > -2,
    },
  };
  for (const [nome, a] of Object.entries(alvos)) {
    await draw(a.spell);
    await aimAt(a.yaw, a.pitch);
    const start = (await getLog()).length;
    await page.keyboard.press('Space');
    for (let i = 0; i < 15; i++) {
      await page.waitForTimeout(100);
      assert(shift(base, await sampleDummy()) < 0.001, 'boneco moveu');
    }
    const ev = (await getLog()).slice(start),
      imp = ev.filter(([t]) => t === 'feitico-impacto');
    assert.equal(imp.length, 1, nome + ' sem impacto ' + JSON.stringify(ev));
    assert(
      a.check(imp[0][1].ponto),
      nome + ' ponto ' + JSON.stringify(imp[0][1].ponto),
    );
    assert(
      ev.some(([t]) => t === 'feitico-erro') &&
        !ev.some(([t]) => t === 'boneco-reagiu' || t === 'feitico-acerto'),
    );
    console.log('PASS colisao', nome, a.spell, JSON.stringify(imp[0][1].ponto));
    await page.locator('#reset-wand').click();
    await page.evaluate(() => document.activeElement.blur());
  }
  assert.deepEqual(errors, []);
  console.log('PASS sem erros de pagina');
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
