// Ensaio da tela de iniciais estilo fliperama e do top 10 (iniciais-prova.js) integrada à
// pontuação (pontuacao-prova.js), à tela de resultado (placar-prova.js) e ao placar local
// (placar-armazenamento.js; em 127.0.0.1 o remoto fica desligado). Confere:
// 1. a conclusão da prova abre o resultado no centro e as iniciais ao lado, sem sobreposição;
// 2. teclado: letras, setas e Backspace; as teclas não chegam aos outros ouvintes;
// 3. clique do mouse em ▼ e em "Confirmar" emite `placar-iniciais` com 3 letras A–Z;
// 4. o `placar-salvo` real mostra a posição no top 10 do aparelho, com o registro salvo;
// 5. falha ao salvar (`placar-erro` sem `placar-salvo`): aviso e top atual, sem destaque; "Pular"
//    emite o cancelamento;
// 6. "Jogar de novo" fecha as telas.
// Com CAPTURAS=<pasta>, grava as telas de resultado + letras e de resultado + top.
// Uso, da raiz da worktree: node testes-locais/visual-prova-iniciais.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { comNavegador } = require('./ambiente.cjs');
const capturas = process.env.CAPTURAS;

comNavegador(async (navegador, base) => {
  const page = await navegador.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(60000);
  const erros = [];
  page.on('pageerror', (e) => erros.push(String(e)));
  await page.addInitScript(() => {
    if (sessionStorage.getItem('semeado')) return;
    sessionStorage.setItem('semeado', '1');
    localStorage.removeItem('hpb.iniciais');
    const data = '2026-12-16T12:00:00.000Z';
    localStorage.setItem('hpb-placar-v1', JSON.stringify([
      { iniciais: 'ZED', pontos: 99000, tempo: 30, acertos: 9, completos: 9, versao: '1', data },
      { iniciais: 'QQQ', pontos: 10, tempo: 3000, acertos: 1, completos: 0, versao: '1', data },
    ]));
  });
  await page.goto(base);
  await page.waitForFunction(() => document.querySelector('a-scene')?.renderStarted &&
    document.querySelector('a-scene').components['iniciais-prova'] && window.HPBPlacar);
  await page.evaluate(() => {
    const scene = document.querySelector('a-scene');
    document.querySelectorAll('body > aside, .a-enter-vr, .a-enter-ar').forEach((d) => (d.style.display = 'none'));
    window.qa = { scene, ip: scene.components['iniciais-prova'], pp: scene.components['placar-prova'],
      enviados: [], salvos: [], erros: [], cancelados: 0, teclasFora: 0, emit: (n, d = {}) => scene.emit(n, d, false) };
    scene.addEventListener('placar-iniciais', (e) => qa.enviados.push(e.detail));
    scene.addEventListener('placar-salvo', (e) => qa.salvos.push(e.detail));
    scene.addEventListener('placar-erro', (e) => qa.erros.push(e.detail));
    scene.addEventListener('placar-iniciais-cancelado', () => qa.cancelados++);
    window.addEventListener('keydown', () => qa.teclasFora++);
    // Prova curta pelos eventos do contrato; a pontuação real calcula e emite `prova-pontuacao`.
    qa.prova = (n) => {
      qa.emit('prova-iniciada', { rodadas: [['levioso', 'bombarda']] });
      qa.emit('prova-rodada-iniciada', { rodada: 1, passos: ['levioso', 'bombarda'], posicao: 'perto' });
      qa.emit('feitico-conjuracao', { feitico: 'levioso', disparo: `${n}a`, tipo: 'completa', momento: 'disparo' });
      qa.emit('prova-tentativa', { rodada: 1, passo: 1, pedido: 'levioso', feitico: 'levioso', disparo: `${n}a`, resultado: 'acerto', conjuracao: 'completa' });
      qa.emit('prova-tentativa', { rodada: 1, passo: 2, pedido: 'bombarda', feitico: 'crucio', disparo: `${n}b`, resultado: 'feitico-errado' });
      qa.emit('prova-tentativa', { rodada: 1, passo: 2, pedido: 'bombarda', feitico: 'bombarda', disparo: `${n}c`, resultado: 'acerto' });
      qa.emit('prova-rodada-concluida', { rodada: 1 });
      qa.emit('prova-concluida', {});
    };
  });
  const estado = () => page.evaluate(() => qa.ip.estadoIniciais());
  const capturar = async (nome) => {
    if (!capturas) return;
    await page.waitForTimeout(300);
    fs.mkdirSync(capturas, { recursive: true });
    await page.screenshot({ path: path.join(capturas, `${nome}.png`) });
  };
  // Clica no centro de uma região da tela de iniciais (coordenadas da textura).
  const clicar = async (id) => {
    const ponto = await page.evaluate((id) => {
      const ip = qa.ip;
      const r = ip.regioes.find((x) => x.id === id);
      const g = ip.mesh.geometry.parameters;
      const local = new THREE.Vector3(((r.x + r.w / 2) / ip.canvas.width - 0.5) * g.width,
        (0.5 - (r.y + r.h / 2) / ip.canvas.height) * g.height, 0);
      const mundo = ip.mesh.localToWorld(local).project(qa.scene.camera);
      const rect = qa.scene.canvas.getBoundingClientRect();
      return { x: rect.left + (mundo.x + 1) / 2 * rect.width, y: rect.top + (1 - mundo.y) / 2 * rect.height };
    }, id);
    await page.mouse.click(ponto.x, ponto.y);
  };
  // Olha para o meio das duas telas.
  const enquadrar = () => page.evaluate(() => {
    const cab = qa.scene.camera.getWorldPosition(new THREE.Vector3());
    const a = qa.pp.mesh.getWorldPosition(new THREE.Vector3());
    const b = qa.ip.painel.getWorldPosition(new THREE.Vector3());
    const m = a.add(b).multiplyScalar(0.5);
    const olhar = document.querySelector('#head').components['look-controls'];
    olhar.pitchObject.rotation.x = 0;
    olhar.yawObject.rotation.y = Math.atan2(-(m.x - cab.x), -(m.z - cab.z));
  });

  // 1. Conclusão: resultado e iniciais lado a lado.
  await page.evaluate(() => qa.prova(1));
  let e = await estado();
  assert.deepEqual([e.fase, e.visivel, e.iniciais, e.cursor], ['letras', true, 'AAA', 0]);
  assert.equal(await page.evaluate(() => qa.pp.visivel()), true, 'tela de resultado aberta');
  const vao = await page.evaluate(() => {
    const cab = qa.scene.camera.getWorldPosition(new THREE.Vector3());
    const a = qa.pp.mesh.getWorldPosition(new THREE.Vector3());
    const b = qa.ip.painel.getWorldPosition(new THREE.Vector3());
    const larg = (m) => m.geometry.parameters.width * m.getWorldScale(new THREE.Vector3()).x;
    // Distância horizontal entre os centros, perpendicular à direção da tela de resultado.
    const frente = a.clone().sub(cab).setY(0).normalize();
    const direita = new THREE.Vector3(-frente.z, 0, frente.x);
    const d = b.clone().sub(a).dot(direita);
    return { d, minimo: larg(qa.pp.mesh) / 2 + larg(qa.ip.mesh) / 2 };
  });
  assert.ok(vao.d > vao.minimo, `iniciais à direita, sem sobrepor: ${JSON.stringify(vao)}`);
  await enquadrar();

  // 2. Teclado.
  const fora = await page.evaluate(() => qa.teclasFora);
  await page.keyboard.type('mr');
  assert.deepEqual([(await estado()).iniciais, (await estado()).cursor], ['MRA', 2]);
  await page.keyboard.press('ArrowUp');
  assert.equal((await estado()).iniciais, 'MRZ');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Backspace');
  assert.deepEqual([(await estado()).iniciais, (await estado()).cursor], ['MRA', 1]);
  assert.equal(await page.evaluate(() => qa.teclasFora), fora, 'teclas não vazam para andar e atalhos');

  // 3. Mouse: ▼ duas vezes na terceira letra (A → C) e Confirmar.
  await clicar('baixo-2');
  await clicar('baixo-2');
  assert.deepEqual([(await estado()).iniciais, (await estado()).cursor], ['MRC', 2]);
  await capturar('iniciais-1-resultado-e-letras');
  await clicar('confirmar');
  assert.deepEqual(await page.evaluate(() => qa.enviados), [{ iniciais: 'MRC' }]);

  // 4. placar-salvo real: 2º lugar entre ZED (99000) e QQQ (10).
  await page.waitForFunction(() => qa.ip.estadoIniciais().fase === 'top');
  const salvo = await page.evaluate(() => qa.salvos[0]);
  assert.equal(salvo.origem, 'local');
  assert.equal(salvo.registro.iniciais, 'MRC');
  assert.deepEqual(salvo.top.map((r) => r.iniciais), ['ZED', 'MRC', 'QQQ']);
  e = await estado();
  assert.equal(e.posicao, 2);
  const guardado = await page.evaluate(() => JSON.parse(localStorage.getItem('hpb-placar-v1')).map((r) => r.iniciais));
  assert.deepEqual(guardado, ['ZED', 'MRC', 'QQQ']);
  await capturar('iniciais-2-resultado-e-top');
  await clicar('fechar');
  assert.equal((await estado()).visivel, false);

  // 5. Falha ao salvar: aviso e top deste aparelho; depois, Pular.
  await page.evaluate(() => {
    qa.salvarOriginal = window.HPBPlacar.salvar;
    window.HPBPlacar.salvar = async () => { throw new Error('sem rede'); };
    qa.pp.acionar('fechar');
    qa.prova(2);
  });
  e = await estado();
  assert.equal(e.iniciais, 'MRC', 'sugere as últimas iniciais');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => qa.erros.length === 1);
  assert.ok((await estado()).aviso.includes('Não foi possível salvar'));
  await page.waitForFunction(() => qa.ip.estadoIniciais().fase === 'top', null, { timeout: 5000 });
  assert.equal(await page.evaluate(() => qa.ip.resultado.top.length), 3, 'top deste aparelho, sem o registro que falhou');
  assert.equal((await estado()).posicao, null, 'sem linha em destaque');
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    window.HPBPlacar.salvar = qa.salvarOriginal;
    qa.pp.acionar('fechar');
    qa.prova(3);
  });
  await page.keyboard.press('Escape');
  assert.equal((await estado()).visivel, false);
  assert.equal(await page.evaluate(() => qa.cancelados), 1);
  // Regressão: uma 2ª prova-pontuacao (voz tardia) após Pular não pode reabrir a tela.
  await page.evaluate(() => {
    qa.scene.emit('prova-pontuacao', {
      pontos: 12667, tempoTotal: 5, tentativas: 3, acertos: 2, precisao: 2 / 3,
      simples: 0, completos: 2, rodadas: [], parcelas: { velocidade: 4000, precisao: 6667, completos: 2000 }
    }, false);
  });
  assert.equal((await estado()).visivel, false, 'voz tardia após Pular não reabre a tela de iniciais');

  // 6. Jogar de novo fecha as telas (e a prova real começa a contagem).
  await page.evaluate(() => { qa.prova(4); });
  assert.equal((await estado()).visivel, true);
  await page.evaluate(() => qa.pp.acionar('jogar-de-novo'));
  assert.equal((await estado()).visivel, false);
  assert.equal(await page.evaluate(() => qa.pp.visivel()), false);
  await page.evaluate(() => qa.scene.components['prova-combos'].cancelar());

  assert.deepEqual(erros, []);
  console.log('visual-prova-iniciais: resultado e iniciais lado a lado, letras, placar local real, erro e pular; ok');
});
