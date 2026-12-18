// Ensaio do silêncio com o jogador parado: depois do tutorial, com o áudio liberado, o jogador fica
// 60 s sem fazer nada, na mesa e no Quest emulado (IWER). Nenhum som curto pode tocar nesse tempo,
// nem acerto, retorno, voz ou canto agudo. Os laços contínuos de ambiente (vento, lanternas e
// estandartes) já estavam tocando antes e seguem.
// Uso, a partir da raiz da worktree: node testes-locais/som-ocioso.cjs (SEG=<s> encurta a espera).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { comNavegador } = require('./ambiente.cjs');
const { instalarReconhecimentoDeVoz } = require('./reconhecimento-de-voz.cjs');

const SEGUNDOS = Number(process.env.SEG || 60);

async function ocioso(browser, url, quest) {
  const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
  const erros = [];
  page.on('pageerror', e => erros.push(String(e)));
  if (quest) {
    await page.addInitScript(instalarReconhecimentoDeVoz);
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
  await page.evaluate(({quest, segundos}) => {
    const scene = document.querySelector('a-scene');
    scene.components['tutorial-pratico'].pular();
    const som = scene.systems.som;
    window.sons = [];
    const tocar = som.tocar.bind(som);
    som.tocar = (nome, ...r) => {
      window.sons.push({ nome, t: Math.round(performance.now()) });
      return tocar(nome, ...r);
    };
    if (quest) {
      // Mantém a escuta aquecida durante todo o ensaio, inclusive além do repouso padrão.
      scene.setAttribute('comando-voz', 'repouso', (segundos + 15) * 1000);
      scene.components['comando-voz'].aquecer();
    }
  }, {quest, segundos: SEGUNDOS});
  // O fim do tutorial pode soar; a contagem começa depois dele.
  await page.waitForTimeout(3000);
  await page.evaluate(quest => {
    window.sons = [];
    if (quest) {
      window.escutasInicio = ensaioVoz.sessoes.length;
      window.ciclosEscuta = [];
      window.timerEscuta = setInterval(() => {
        const antes = ensaioVoz.sessoes.length;
        ensaioVoz.sessoes.at(-1)?.encerrar();
        const abertas = ensaioVoz.sessoes.filter(s => s.reconhecimento.sessao === s).length;
        ciclosEscuta.push({ antes, depois: ensaioVoz.sessoes.length, abertas });
      }, 5000);
    }
  }, quest);
  await page.waitForTimeout(SEGUNDOS * 1000);
  const r = await page.evaluate(() => ({
    sons: window.sons,
    ciclos: window.ciclosEscuta || [],
    escutas: window.ensaioVoz?.sessoes.length,
    escutasInicio: window.escutasInicio,
    aquecida: document.querySelector('a-scene').components['comando-voz'].aquecida,
    ativo: document.querySelector('a-scene').components['tutorial-pratico'].ativo,
    loops: document.querySelector('a-scene').components['som-ambiente'].loops.length
  }));
  if (quest) {
    assert(r.aquecida && r.escutas > r.escutasInicio, 'Escuta aquecida real durante o repouso');
    assert(r.ciclos.length >= Math.max(1, Math.floor(SEGUNDOS / 5) - 1), 'Ciclos de escuta durante a janela');
    assert(r.ciclos.every(ciclo => ciclo.depois === ciclo.antes + 1 && ciclo.abertas === 1),
      'Cada fim de escuta abre exatamente uma nova sessão');

    const visual = await page.evaluate(() => {
      clearInterval(window.timerEscuta);
      const scene = document.querySelector('a-scene');
      const voz = scene.components['comando-voz'];
      const icone = scene.components['reforco-voz'].data.icone;
      const estado = () => ({
        estado: voz.estado,
        visivel: icone.object3D.visible,
        imagem: String(icone.getDOMAttribute('material')?.src || icone.getAttribute('material').src)
      });
      window.sons = [];
      scene.emit('tracado-iniciado', {}, false);
      const ouvindo = estado();
      scene.emit('feitico-reconhecido', { feitico: 'bombarda' }, false);
      ensaioVoz.sessoes.at(-1).resultado('Bombarda');
      const confirmado = estado();
      scene.emit('feitico-cancelado', {}, false);
      const inativo = estado();
      ensaioVoz.sessoes.at(-1).falhar('not-allowed');
      const indisponivel = estado();
      // Um estado visual isolado não constitui confirmação de feitiço.
      scene.emit('voz-estado', { estado: 'confirmado' }, false);
      scene.emit('feitico-voz', { feitico: 'bombarda', confirmado: false }, false);
      return { ouvindo, confirmado, inativo, indisponivel,
        sons: window.sons.filter(s => s.nome.startsWith('voz-')).map(s => s.nome) };
    });
    for (const tipo of ['ouvindo', 'confirmado', 'indisponivel']) {
      assert.equal(visual[tipo].estado, tipo);
      assert.equal(visual[tipo].visivel, true);
      assert(visual[tipo].imagem.includes('voz-' + tipo + '.png'), JSON.stringify(visual[tipo]));
    }
    assert.equal(visual.inativo.estado, 'inativo');
    assert.equal(visual.inativo.visivel, false);
    assert.deepEqual(visual.sons, ['voz-confirmado']);
    console.log('PASS VR:', r.ciclos.length, 'reaberturas reais da escuta simulada e indicadores de voz corretos');
  }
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
