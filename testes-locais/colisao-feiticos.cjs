const assert = require('node:assert/strict');
const { shapes } = require('./tracados.cjs');
const { comNavegador, prepararMesa } = require('./entrada-mesa.cjs');

comNavegador(async (browser, url) => {
  const { page, errors, getLog, px, draw } = await prepararMesa(browser, url);
  const since = async (s) => (await getLog()).slice(s);
  const aimAtPoint = async (target) => {
    for (let k = 0; k < 4; k++)
      await page.evaluate((t) => {
        const h = document.querySelector('#wand-hand').object3D,
          tip = document.querySelector('#wand-tip').object3D;
        h.updateWorldMatrix(true, true);
        const o = tip.getWorldPosition(new THREE.Vector3());
        const d = new THREE.Vector3(t[0], t[1], t[2]).sub(o);
        h.rotation.order = 'YXZ';
        h.rotation.set(
          Math.atan2(d.y, Math.hypot(d.x, d.z)),
          Math.atan2(-d.x, -d.z),
          0,
        );
        h.updateMatrixWorld(true);
      }, target);
    return page.evaluate((t) => {
      const tip = document.querySelector('#wand-tip').object3D;
      tip.updateWorldMatrix(true, false);
      const o = tip.getWorldPosition(new THREE.Vector3()),
        dir = new THREE.Vector3(0, 0, -1).transformDirection(tip.matrixWorld);
      const ray = new THREE.Ray(o, dir),
        meshes = [];
      document.querySelector('#training-dummy').object3D.traverse((n) => {
        if (n.isMesh && n.name !== 'spell-ignore-raycast') meshes.push(n);
      });
      const rc = new THREE.Raycaster(o, dir);
      return {
        erro: ray.distanceToPoint(new THREE.Vector3(...t)),
        hits: rc.intersectObjects(meshes, false).length,
      };
    }, target);
  };
  const resetAim = async () => {
    await page.locator('#reset-wand').click();
    await page.evaluate(() => document.activeElement.blur());
  };

  // 1. Expelliarmus contornando a malha carregada nao atinge o boneco.
  await page.waitForFunction(() =>
    document.querySelector('#training-dummy').getObject3D('mesh'),
  );
  await draw('expelliarmus');
  const mira = await aimAtPoint([0.49, 1.72, -4]);
  console.log('mira lateral', mira);
  assert(mira.erro < 0.02 && mira.hits === 0, JSON.stringify(mira));
  let s = (await getLog()).length;
  await page.keyboard.press('Space');
  await page.waitForTimeout(1200);
  let ev = await since(s);
  assert(
    !ev.some(([t]) => t === 'boneco-reagiu' || t === 'feitico-acerto'),
    '1 ' + JSON.stringify(ev),
  );
  assert(ev.some(([t]) => t === 'feitico-erro'));
  console.log('PASS 1 disparo rente a malha erra');
  await resetAim();
  await page.waitForTimeout(300);

  // 2. Bombarda no boneco suspenso explode no ponto de contato.
  await draw('levioso');
  s = (await getLog()).length;
  await page.keyboard.press('Space');
  await page.waitForFunction(
    (s) => qa.log.slice(s).some(([t]) => t === 'boneco-reagiu'),
    s,
  );
  await draw('bombarda');
  const lift = await page.evaluate(
    () => document.querySelector('#training-dummy').object3D.position.y,
  );
  console.log('altura do boneco', lift.toFixed(2));
  assert(lift > 1, 'boneco nao subiu');
  const m2 = await aimAtPoint([0, lift + 1.15, -4]);
  assert(m2.hits > 0, JSON.stringify(m2));
  s = (await getLog()).length;
  await page.keyboard.press('Space');
  await page.waitForFunction(
    (s) =>
      qa.log
        .slice(s)
        .some(([t, d]) => t === 'boneco-reagiu' && d.feitico === 'bombarda'),
    s,
  );
  const r2 = await page.evaluate((s) => {
    const p = qa.log.slice(s).find(([t]) => t === 'boneco-reagiu')[1].ponto;
    const g =
      document.querySelector('#training-dummy').components['alvo-boneco']
        .worldFxGroup;
    const last = g.children[g.children.length - 1];
    const w = last.getWorldPosition(new THREE.Vector3());
    return { ponto: p, explosao: w.toArray() };
  }, s);
  console.log('bombarda suspensa', JSON.stringify(r2));
  assert(
    Math.abs(r2.explosao[1] - r2.ponto.y) < 0.15,
    'explosao fora do contato',
  );
  console.log('PASS 2 explosao no ponto de contato durante Levioso');
  await page.waitForTimeout(3000);
  await resetAim();

  // 3. Espaco depois de clicar em Mirar no boneco dispara, sem reacionar o botao.
  await page.locator('#reset-wand').click();
  await draw('expelliarmus');
  const foco = await page.evaluate(() => document.activeElement.tagName);
  s = (await getLog()).length;
  await page.keyboard.press('Space');
  await page.waitForTimeout(200);
  ev = await since(s);
  console.log('foco', foco, JSON.stringify(ev.map((e) => e[0])));
  assert.notEqual(foco, 'BUTTON');
  assert(
    ev.some(([t]) => t === 'feitico-disparado'),
    '3 sem disparo',
  );
  console.log('PASS 3 foco sai do botao ao desenhar');
  await page.waitForTimeout(1500);

  // 4. Arrasto curto com Shift nao dispara a magia armada.
  await draw('expelliarmus');
  s = (await getLog()).length;
  await page.mouse.move(900, 430);
  await page.keyboard.down('Shift');
  await page.mouse.down({ button: 'left' });
  await page.mouse.move(912, 430, { steps: 3 });
  await page.mouse.up({ button: 'left' });
  await page.keyboard.up('Shift');
  await page.waitForTimeout(200);
  ev = await since(s);
  console.log('arrasto curto', JSON.stringify(ev.map((e) => e[0])));
  assert(!ev.some(([t]) => t === 'feitico-disparado'), '4 disparou');
  console.log('PASS 4 arrasto curto nao dispara');

  // 5. Perder o foco durante o traco descarta o desenho.
  s = (await getLog()).length;
  const pts = shapes.expelliarmus;
  let [x, y] = px(pts[0]);
  await page.mouse.move(x, y);
  await page.mouse.down({ button: 'right' });
  for (let i = 1; i < pts.length; i++) {
    [x, y] = px(pts[i]);
    await page.mouse.move(x, y, { steps: 12 });
  }
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.mouse.up({ button: 'right' });
  await page.waitForTimeout(200);
  ev = await since(s);
  console.log('blur', JSON.stringify(ev.map((e) => e[0])));
  assert(ev.filter(([t]) => t === 'feitico-cancelado').length <= 1);
  assert(
    !ev.some(([t]) => t === 'feitico-reconhecido' || t === 'feitico-disparado'),
    '5 confirmou',
  );
  assert.equal(
    await page.evaluate(
      () =>
        document.querySelector('a-scene').components['tracado-varinha'].points
          .length,
    ),
    0,
  );
  assert.equal(await page.locator('#fire-spell').isDisabled(), true);
  console.log('PASS 5 blur cancela o traco');
  assert.deepEqual(errors, []);
  console.log('PASS sem erros de pagina');
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
