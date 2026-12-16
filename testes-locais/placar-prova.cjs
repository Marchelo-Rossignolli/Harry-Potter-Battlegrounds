// Ensaio da tela de resultado da prova de combos (placar-prova.js) com a contagem real de
// pontuacao-prova.js: a tela só lê `prova-pontuacao`. A prova é simulada pelos eventos do contrato
// com prova-combos.js: `prova-iniciada`, `prova-rodada-iniciada`, `prova-tentativa`,
// `prova-rodada-concluida`, `prova-concluida` e `prova-cancelada`, além de `feitico-conjuracao` do
// reforco-voz. Confere:
// 1. contagem de tentativas, acertos, precisão e simples × completas, por rodada e no total;
// 2. deduplicação pelo ID do disparo (tentativa repetida, área da Bombarda, chave opaca `nr-<n>`);
// 3. voz tardia: promove o acerto simples do mesmo disparo uma vez só, mesmo depois da conclusão;
// 4. tempos por rodada e total;
// 5. tela de resultado diante do jogador, botão "Jogar de novo" pelo clique do mouse e cinco
//    provas seguidas sem recarregar a página;
// 6. `prova-cancelada` esconde a tela e zera, sem resultado.
// Uso, a partir da raiz do repositório: node testes-locais/placar-prova.cjs
const assert = require('node:assert/strict');
const { comNavegador } = require('./ambiente.cjs');

comNavegador(async (navegador, base) => {
  const page = await navegador.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(30000);
  const erros = [];
  page.on('pageerror', e => erros.push(String(e)));
  await page.goto(base);
  await page.waitForFunction(() => document.querySelector('a-scene')?.renderStarted);

  // Até o index.html incluir o placar, o ensaio carrega o componente na cena já pronta.
  await page.evaluate(async () => {
    const scene = document.querySelector('a-scene');
    if (!AFRAME.components['placar-prova']) {
      await new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'js/components/placar-prova.js';
        s.onload = resolve; s.onerror = reject;
        document.head.appendChild(s);
      });
    }
    if (!scene.components['placar-prova']) scene.setAttribute('placar-prova', '');
    const placar = scene.components['placar-prova'];
    window.qa = { scene, placar, resultados: [], jogarDeNovo: 0 };
    scene.addEventListener('prova-resultado', e => qa.resultados.push(e.detail));
    // Simula o prova-combos: "jogar de novo" reinicia a prova.
    scene.addEventListener('prova-jogar-de-novo', () => { qa.jogarDeNovo++; });
    qa.emit = (nome, detalhe = {}) => scene.emit(nome, detalhe, false);
    qa.tentativa = (rodada, passo, pedido, feitico, disparo, resultado, conjuracao = null) =>
      qa.emit('prova-tentativa', { rodada, passo, pedido, feitico, disparo, resultado, posicao: rodada ? 'longe' : 'perto', conjuracao });
    qa.conjuracao = (disparo, tipo, momento = 'disparo') =>
      qa.emit('feitico-conjuracao', { feitico: 'x', disparo, tipo, fator: tipo === 'completa' ? 1 : 0.5, momento });
  });
  const esperar = ms => page.waitForTimeout(ms);
  const estado = () => page.evaluate(() => qa.placar.estado());

  // 1–4. Uma prova com duas rodadas.
  await page.evaluate(() => {
    qa.emit('prova-iniciada', { rodadas: [['levioso', 'bombarda'], ['accio', 'confringo', 'diffindo']] });
    qa.emit('prova-rodada-iniciada', { rodada: 0, passos: ['levioso', 'bombarda'], posicao: 'perto' });
    // Disparo 11: Levioso simples acerta; a tentativa chega duas vezes (deduplicada).
    qa.conjuracao(11, 'simples');
    qa.tentativa(0, 0, 'levioso', 'levioso', 11, 'acerto');
    qa.tentativa(0, 0, 'levioso', 'levioso', 11, 'acerto');
    // Gesto não reconhecido: chave sintética.
    qa.tentativa(0, 1, 'bombarda', null, 'nr-1', 'nao-reconhecido');
    // Disparo 12: feitiço errado.
    qa.conjuracao(12, 'simples');
    qa.tentativa(0, 1, 'bombarda', 'crucio', 12, 'feitico-errado');
    // Disparo 13: Bombarda completa acerta; a área repete o mesmo disparo.
    qa.conjuracao(13, 'completa');
    qa.tentativa(0, 1, 'bombarda', 'bombarda', 13, 'acerto');
    qa.tentativa(0, 1, 'bombarda', 'bombarda', 13, 'acerto');
  });
  await esperar(300);
  await page.evaluate(() => {
    qa.emit('prova-rodada-concluida', { rodada: 0 });
    qa.emit('prova-rodada-iniciada', { rodada: 1, passos: ['accio', 'confringo', 'diffindo'], posicao: 'longe' });
    // Disparo 21: Accio pelo laço, simples; a voz tardia promove depois.
    qa.conjuracao(21, 'simples');
    qa.tentativa(1, 0, 'accio', 'accio', 21, 'acerto', 'simples');
    // Disparo 22: erro de mira; uma voz tardia não cria acerto.
    qa.conjuracao(22, 'simples');
    qa.tentativa(1, 1, 'confringo', 'confringo', 22, 'erro-mira');
    qa.conjuracao(22, 'completa', 'voz');
    // Disparo 23: Confringo; sem feitico-conjuracao, vale o campo da tentativa.
    qa.tentativa(1, 1, 'confringo', 'confringo', 23, 'acerto', 'completa');
    // Disparo 24: Diffindo simples.
    qa.conjuracao(24, 'simples');
    qa.tentativa(1, 2, 'diffindo', 'diffindo', 24, 'acerto');
  });
  await esperar(200);
  await page.evaluate(() => {
    qa.emit('prova-rodada-concluida', { rodada: 1 });
    qa.emit('prova-concluida', {});
  });

  let e = await estado();
  assert.equal(e.concluida, true);
  assert.equal(e.ativo, false);
  // Tentativas únicas: 11, nr-1, 12, 13 na rodada 1; 21, 22, 23, 24 na rodada 2.
  assert.equal(e.tentativas, 8, 'tentativas deduplicadas pelo disparo');
  assert.equal(e.acertos, 5, 'acertos: 11, 13, 21, 23, 24');
  assert.equal(e.precisao, 0.625);
  assert.deepEqual([e.simples, e.completos], [3, 2], 'simples × completas antes da voz tardia');
  assert.deepEqual(e.rodadas.map(r => [r.posicao, r.tentativas, r.acertos, r.simples, r.completos]),
    [['perto', 4, 2, 1, 1], ['longe', 4, 3, 2, 1]]);
  assert(e.rodadas[0].tempo >= 0.28, `tempo da rodada 1: ${e.rodadas[0].tempo}`);
  assert(e.rodadas[1].tempo >= 0.18, `tempo da rodada 2: ${e.rodadas[1].tempo}`);
  // O tempo total é a soma das rodadas, com o piso de 5 s das regras do placar.
  const soma = e.rodadas[0].tempo + e.rodadas[1].tempo;
  assert(Math.abs(e.tempoTotal - Math.max(5, soma)) < 0.05, `tempo total = soma das rodadas (piso de 5 s): ${e.tempoTotal}`);
  assert(e.pontos > 0 && e.pontos === e.parcelas.velocidade + e.parcelas.precisao + e.parcelas.completos,
    'pontos = soma das parcelas');
  assert.equal(await page.evaluate(() => qa.resultados.length), 1, 'um prova-resultado na conclusão');
  const tempoFechado = e.tempoTotal;
  await esperar(200);
  assert.equal((await estado()).tempoTotal, tempoFechado, 'o tempo total para na conclusão');
  console.log('contagem, deduplicação e tempos: ok', e);

  // 3. Voz tardia do disparo 21: promove uma vez; repetida, não conta de novo.
  await page.evaluate(() => { qa.conjuracao(21, 'completa', 'voz'); qa.conjuracao(21, 'completa', 'voz'); });
  e = await estado();
  assert.deepEqual([e.acertos, e.tentativas, e.simples, e.completos], [5, 8, 2, 3], 'voz tardia promove sem contar de novo');
  assert.equal(await page.evaluate(() => qa.resultados.length), 2, 'prova-resultado reemitido uma vez na promoção');
  console.log('voz tardia sem dupla contagem: ok');

  // 5. Tela de resultado e botão "Jogar de novo" pelo mouse.
  const clicarBotao = async () => {
    const ponto = await page.evaluate(() => {
      const { placar, scene } = qa;
      // Centro do botão "Jogar de novo" (x 200–620, y 660–756 no canvas de 1200 × 800).
      const local = new THREE.Vector3((410 / 1200 - 0.5) * 0.9, (0.5 - 708 / 800) * 0.6, 0);
      const mundo = placar.mesh.localToWorld(local);
      const ndc = mundo.project(scene.camera);
      const r = scene.canvas.getBoundingClientRect();
      return { x: r.left + (ndc.x + 1) / 2 * r.width, y: r.top + (1 - ndc.y) / 2 * r.height };
    });
    await page.mouse.click(ponto.x, ponto.y);
  };
  assert.equal(await page.evaluate(() => qa.placar.visivel()), true, 'tela de resultado aberta');
  const diante = await page.evaluate(() => {
    const cabeca = new THREE.Vector3();
    qa.scene.camera.getWorldPosition(cabeca);
    const centro = new THREE.Vector3();
    qa.placar.mesh.getWorldPosition(centro);
    const frente = new THREE.Vector3();
    qa.scene.camera.getWorldDirection(frente);
    return { distancia: centro.distanceTo(cabeca), alinhamento: centro.sub(cabeca).normalize().dot(frente) };
  });
  assert(diante.distancia > 0.5 && diante.distancia < 1.6 && diante.alinhamento > 0.9, `painel diante do jogador: ${JSON.stringify(diante)}`);
  // Captura para conferência visual, fora da worktree (ou em HPB_SAIDA).
  await page.screenshot({ path: require('node:path').join(process.env.HPB_SAIDA || require('node:os').tmpdir(), 'placar-prova.png') });

  for (let rodada = 1; rodada <= 5; rodada++) {
    await clicarBotao();
    await esperar(50);
    const depois = await page.evaluate(() => ({ jogar: qa.jogarDeNovo, visivel: qa.placar.visivel() }));
    assert.deepEqual(depois, { jogar: rodada, visivel: false }, `clique ${rodada} em "Jogar de novo"`);
    await page.evaluate(n => {
      qa.resultados.length = 0;
      qa.emit('prova-iniciada', { rodadas: [['levioso']] });
      qa.emit('prova-rodada-iniciada', { rodada: 0, passos: ['levioso'], posicao: 'perto' });
      qa.conjuracao(100 + n, 'completa');
      qa.tentativa(0, 0, 'levioso', 'levioso', 100 + n, 'acerto');
      qa.emit('prova-rodada-concluida', { rodada: 0 });
      qa.emit('prova-concluida', {});
    }, rodada);
    e = await estado();
    assert.deepEqual([e.tentativas, e.acertos, e.precisao, e.simples, e.completos, e.rodadas.length], [1, 1, 1, 0, 1, 1],
      `prova ${rodada + 1} começa do zero`);
    assert.equal(await page.evaluate(() => qa.placar.visivel()), true);
  }
  console.log('jogar de novo cinco vezes sem recarregar: ok');

  // 6. Cancelamento no meio: esconde e zera, sem resultado.
  await page.evaluate(() => {
    qa.resultados.length = 0;
    qa.emit('prova-iniciada', { rodadas: [['crucio']] });
    qa.emit('prova-rodada-iniciada', { rodada: 0, passos: ['crucio'], posicao: 'perto' });
    qa.tentativa(0, 0, 'crucio', 'bombarda', 300, 'feitico-errado');
    qa.emit('prova-cancelada', {});
    qa.tentativa(0, 0, 'crucio', 'crucio', 301, 'acerto');
    qa.emit('prova-concluida', {});
  });
  e = await estado();
  assert.deepEqual([e.ativo, e.concluida, e.tentativas, e.acertos], [false, false, 0, 0], 'cancelada zera e ignora o resto');
  assert.equal(await page.evaluate(() => qa.placar.visivel() || qa.resultados.length), 0, 'sem tela e sem resultado');
  console.log('prova cancelada: ok');

  assert.deepEqual(erros, [], 'sem erros de página');
  console.log('Aprovado: placar da prova.');
}).catch(erro => {
  console.error(erro);
  process.exitCode = 1;
});
