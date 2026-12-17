// Ensaio do silêncio com o jogador parado: depois do tutorial, com o áudio liberado, o jogador fica
// 60 s sem fazer nada, na mesa e no Quest emulado (IWER). Nenhum som curto pode tocar nesse tempo,
// nem acerto, retorno, voz ou canto agudo. Os laços contínuos de ambiente (vento, lanternas e
// estandartes) já estavam tocando antes e seguem.
// Uso, a partir da raiz da worktree: node testes-locais/som-ocioso.cjs (SEG=<s> encurta a espera).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { comNavegador } = require('./ambiente.cjs');

const SEGUNDOS = Number(process.env.SEG || 60);

async function ocioso(browser, url, quest) {
  const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
  const erros = [];
  page.on('pageerror', e => erros.push(String(e)));
  if (quest) {
    await page.addInitScript({
      content: fs.readFileSync(require.resolve('iwer/build/iwer.min.js'), 'utf8') +
        ';window.device=new IWER.XRDevice(IWER.metaQuest3); device.installRuntime({forceInstall:true});'
    });
  }
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('a-scene')?.renderStarted);
  if (quest) await page.locator('.a-enter-vr-button').click();
  await page.mouse.click(320, 240);
  await page.waitForFunction(() => document.querySelector('a-scene').systems.som.pronto);
  await page.evaluate(() => {
    const scene = document.querySelector('a-scene');
    scene.components['tutorial-pratico'].pular();
    const som = scene.systems.som;
    window.sons = [];
    const tocar = som.tocar.bind(som);
    som.tocar = (nome, ...r) => {
      window.sons.push({ nome, t: Math.round(performance.now()) });
      return tocar(nome, ...r);
    };
  });
  // O fim do tutorial pode soar; a contagem começa depois dele.
  await page.waitForTimeout(3000);
  await page.evaluate(() => { window.sons = []; });
  await page.waitForTimeout(SEGUNDOS * 1000);
  const r = await page.evaluate(() => ({
    sons: window.sons,
    ativo: document.querySelector('a-scene').components['tutorial-pratico'].ativo,
    loops: document.querySelector('a-scene').components['som-ambiente'].loops.length
  }));
  await page.close();
  const modo = quest ? 'Quest (IWER)' : 'mesa';
  assert.equal(r.ativo, false, `${modo}: tutorial ainda ativo`);
  assert(r.loops > 0, `${modo}: ambiente contínuo não tocou`);
  assert.deepEqual(r.sons.map(s => s.nome), [], `${modo}: som disparado com o jogador parado`);
  assert.deepEqual(erros, []);
  console.log(`PASS ${modo}: ${SEGUNDOS} s parado sem sons disparados (${r.loops} laços de ambiente seguem)`);
}

comNavegador(async (browser, url) => {
  await ocioso(browser, url, false);
  await ocioso(browser, url, true);
});
