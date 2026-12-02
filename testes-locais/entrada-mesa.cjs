const assert = require('node:assert/strict');
const { comNavegador } = require('./ambiente.cjs');
const { shapes } = require('./tracados.cjs');

async function prepararMesa(browser, url) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('requestfailed', (request) =>
    console.error('Falha de rede', request.url(), request.failure()),
  );
  await page.goto(url);
  await page.waitForFunction(
    () =>
      document.querySelector('a-scene')?.renderStarted &&
      document.querySelector('#field-bounds').getObject3D('mesh'),
  );
  await page.waitForFunction(() =>
    Array.from(document.querySelectorAll('.tracados img')).every(
      (i) => i.complete && i.naturalWidth > 0,
    ),
  );
  await page.evaluate(() => {
    const scene = document.querySelector('a-scene');
    window.qa = { scene, log: [] };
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
        const d = {};
        for (const k of ['feitico', 'motivo', 'origem', 'direcao', 'ponto'])
          if (k in (e.detail || {})) d[k] = e.detail[k];
        qa.log.push([evt, d]);
      });
  });
  const getLog = () => page.evaluate(() => qa.log);
  const camYaw = () =>
    page.evaluate(() => document.querySelector('#head').object3D.rotation.y);
  const C = { x: 900, y: 430 },
    S = 260,
    px = ([u, v]) => [C.x + (u - 0.5) * S, C.y - (v - 0.5) * S];
  const stroke = async (points, mode) => {
    const button = mode === 'shift' ? 'left' : 'right';
    const [x0, y0] = px(points[0]);
    await page.mouse.move(x0, y0);
    if (mode === 'shift') await page.keyboard.down('Shift');
    await page.mouse.down({ button });
    for (let i = 1; i < points.length; i++) {
      const [x, y] = px(points[i]);
      await page.mouse.move(x, y, { steps: 12 });
    }
    await page.mouse.up({ button });
    if (mode === 'shift') await page.keyboard.up('Shift');
  };
  const draw = async (name, mode = 'right') => {
    const start = (await getLog()).length,
      yaw = await camYaw();
    await stroke(shapes[name], mode);
    const entries = (await getLog()).slice(start);
    console.log(
      'desenho',
      mode,
      name,
      JSON.stringify(entries.map((e) => e[0])),
    );
    assert.deepEqual(
      entries
        .filter(([t]) => t === 'feitico-reconhecido')
        .map((e) => e[1].feitico),
      [name],
    );
    assert(!entries.some(([t]) => t === 'feitico-disparado'));
    assert(
      Math.abs((await camYaw()) - yaw) < 1e-6,
      'camera girou durante o traco',
    );
    assert.equal(await page.locator('#fire-spell').isDisabled(), false);
  };

  return { page, errors, getLog, camYaw, px, stroke, draw };
}

module.exports = { comNavegador, prepararMesa };
