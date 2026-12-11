// O reconhecimento do traço no VR acompanha o giro do jogador pelo analógico (rig em 0, 90, 180 e 270 graus).
// Uso, a partir da raiz do repositório: node testes-locais/tracado-apos-girar.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { comNavegador } = require('./ambiente.cjs');

const GESTOS = {
  bombarda: [[0.91, 1], [0.55, 0.55], [0.98, 0.34], [0.05, 0.05], [0.38, 0.44]],
  expelliarmus: [[0, 1], [0.93, 1], [0.95, 0]],
  levioso: [[0, 0], [0.9, 0], [0.9, 0.32], [0.48, 0.31], [0.26, 0.34], [0.12, 0.43], [0.09, 0.58], [0.12, 0.73],
    [0.24, 0.89], [0.44, 1]],
};

comNavegador(async (navegador, base) => {
  const page = await navegador.newPage();
  await page.addInitScript({ content: fs.readFileSync(require.resolve('iwer/build/iwer.min.js'), 'utf8') +
    ";IWER.metaQuest3.controllerConfig.layout.left.gamepad.buttons.splice(7,9,null,null,null,null,null,{id:'menu',type:'binary'}); window.device=new IWER.XRDevice(IWER.metaQuest3); device.installRuntime({forceInstall:true});" });
  await page.goto(base);
  await page.waitForFunction(() => document.querySelector('a-scene')?.renderStarted &&
    document.querySelector('#field-bounds').getObject3D('mesh'));
  await page.locator('.a-enter-vr-button').click();
  await page.waitForFunction(() => document.querySelector('#vr-menu').object3D.visible);
  await page.evaluate(() => {
    const session = document.querySelector('a-scene').renderer.xr.getSession();
    window.frames = async (n = 2) => { while (n-- > 0) await new Promise(r => session.requestAnimationFrame(r)); };
    window.apertar = async (id, v, lado = 'right') => { device.controllers[lado].updateButtonValue(id, v); await frames(2); };
  });
  await page.evaluate(async () => {
    await apertar('trigger', 1); await apertar('trigger', 0); await frames(3);
    await apertar('menu', 1, 'left'); await apertar('menu', 0, 'left'); await frames(3);
  });
  assert.equal(await page.evaluate(() => document.querySelector('#vr-menu').object3D.visible), false, 'o ☰ (B12) fecha o painel');
  for (const graus of [0, 90, 180, 270]) {
    for (const [feitico, pontos] of Object.entries(GESTOS)) {
      const lido = await page.evaluate(async ({ graus, pontos }) => {
        const scene = document.querySelector('a-scene');
        document.querySelector('#player-rig').object3D.rotation.set(0, graus * Math.PI / 180, 0);
        const ctl = device.controllers.right;
        ctl.quaternion.set(0, 0, 0, 1);
        const pos = ([x, y]) => ctl.position.set((x - 0.5) * 0.46, 1.13 + y * 0.46, -0.32);
        let lido = null;
        const ok = e => { lido = e.detail.feitico; };
        const falha = e => { lido = e.detail.motivo; };
        scene.addEventListener('feitico-reconhecido', ok); scene.addEventListener('feitico-falhou', falha);
        pos(pontos[0]); await frames(3); await apertar('trigger', 1);
        for (let i = 1; i < pontos.length; i++) {
          const [a, b] = [pontos[i - 1], pontos[i]];
          const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 6);
          for (let k = 1; k <= n; k++) { pos([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); await frames(2); }
        }
        await apertar('trigger', 0); await frames(2);
        scene.removeEventListener('feitico-reconhecido', ok); scene.removeEventListener('feitico-falhou', falha);
        await apertar('squeeze', 1); await apertar('squeeze', 0);
        return lido;
      }, { graus, pontos });
      console.log(graus, feitico, '->', lido);
      assert.equal(lido, feitico, `giro de ${graus} graus`);
    }
  }
  console.log('tracado-apos-girar: ok');
}).catch(erro => { console.error(erro); process.exit(1); });
