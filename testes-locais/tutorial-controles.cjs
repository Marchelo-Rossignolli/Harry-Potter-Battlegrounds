// Ensaio do desenho do controle no tutorial: no Quest emulado (IWER), cada passo entrega ao grimório
// os botões da vez (`licao.controle`), resolvidos pela mão da varinha e pelo mapa de botões. Confere
// os treze passos com a varinha na mão direita e na esquerda, a troca de um botão em Configurar
// botões (a lição aberta se atualiza) e a lição sem desenho no modo de mesa.
// Uso, a partir da raiz da worktree: node testes-locais/tutorial-controles.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { comNavegador } = require('./ambiente.cjs');

// Esperado por passo: [lado, botão] de cada destaque; 'V' = mão da varinha, 'L' = mão do livro.
const ESPERADO = {
  andar: [['left', 'analogico']],
  girar: [['right', 'analogico']],
  correr: [['left', 'analogico'], ['left', 'analogico-clique']],
  aparato: [['right', 'a']],
  grimorio: [['L', 'gatilho']],
  varinha: [['left', 'analogico']],
  levioso: [['V', 'gatilho'], ['V', 'grip']],
  expelliarmus: [['V', 'gatilho'], ['V', 'grip']],
  accio: [['V', 'gatilho']],
  'wingardium-leviosa': [['V', 'gatilho']],
  protego: [['right', 'b']],
  estacao: [['left', 'analogico']],
  estupefaca: [['right', 'b']]
};

comNavegador(async (browser, url) => {
  const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
  const erros = [];
  page.on('pageerror', e => erros.push(String(e)));
  await page.addInitScript(() => localStorage.removeItem('hpb.controles'));
  await page.addInitScript({
    content: fs.readFileSync(require.resolve('iwer/build/iwer.min.js'), 'utf8') +
      ';window.device=new IWER.XRDevice(IWER.metaQuest3); device.installRuntime({forceInstall:true});'
  });
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('a-scene')?.renderStarted);
  await page.locator('.a-enter-vr-button').click();
  await page.waitForFunction(() => document.querySelector('a-scene').renderer.xr.isPresenting);
  await page.evaluate(() => {
    const scene = document.querySelector('a-scene');
    const session = scene.renderer.xr.getSession();
    window.qa = {
      tut: () => scene.components['tutorial-pratico'],
      livro: () => document.querySelector('#grimorio').components.grimorio,
      quadros: async (n = 3) => { while (n-- > 0) await new Promise(r => session.requestAnimationFrame(r)); },
      mao(lado) {
        const sel = document.getElementById('handedness');
        sel.value = lado;
        sel.dispatchEvent(new Event('change'));
      },
      // Passo i: lição entregue ao grimório e a API do tutorial.
      async passo(i) {
        const t = this.tut();
        t.indice = i;
        t.concluindo = 0;
        t.sujo = true;
        await this.quadros();
        const id = t.etapaAtual().id;
        const simples = l => (l || []).map(c => [c.lado, c.botao, c.rotulo, c.modo]);
        return { id, licao: simples(this.livro().licao?.controle), api: simples(t.controleDestacado()) };
      }
    };
    if (!qa.tut().ativo) qa.tut().iniciar();
  });

  const conferir = async (lado, ajuste = {}) => {
    await page.evaluate(l => qa.mao(l), lado);
    const livro = lado === 'left' ? 'right' : 'left';
    const total = 13;
    for (let i = 0; i < total; i++) {
      const r = await page.evaluate(n => qa.passo(n), i);
      const esperado = (ajuste[r.id] || ESPERADO[r.id]).map(([l, b]) => [l === 'V' ? lado : l === 'L' ? livro : l, b]);
      assert.deepEqual(r.licao.map(c => c.slice(0, 2)), esperado, `${lado}: passo ${r.id}`);
      assert.deepEqual(r.licao, r.api, `${lado}: lição e API iguais em ${r.id}`);
      for (const [, botao, rotulo, modo] of r.licao) {
        assert(rotulo, `${r.id}: rótulo`);
        assert.equal(modo, botao === 'gatilho' || botao === 'grip' ? 'perfil' : 'topo');
      }
    }
  };

  // Lado dos botões no desenho, como no controle real (esquema do pitch): visto de cima, o analógico
  // fica do lado de fora e os botões do lado de dentro. No direito, A e B à esquerda do analógico; no
  // esquerdo, X e Y à direita e o ☰ embaixo, do lado do analógico. Mede o centro do destaque laranja
  // no canvas desenhado, não só a tabela de posições.
  const lados = await page.evaluate(() => {
    const D = window.HPBControleDesenho;
    const centro = (lado, botao) => {
      const c = document.createElement('canvas');
      c.width = 600; c.height = 600;
      const ctx = c.getContext('2d');
      D.desenhar(ctx, { x: 0, y: 0, w: 600, h: 600 }, [{ lado, botao, rotulo: botao, modo: 'topo' }], 1);
      const { data } = ctx.getImageData(0, 0, 600, 600);
      let soma = 0, n = 0;
      for (let i = 0; i < data.length; i += 4) {
        // Laranja do destaque (#e66400): vermelho alto, verde médio, azul baixo.
        if (data[i] > 200 && data[i + 1] > 70 && data[i + 1] < 130 && data[i + 2] < 40) { soma += (i / 4) % 600; n++; }
      }
      return n > 50 ? soma / n : null;
    };
    const r = {};
    for (const [lado, botoes] of [['right', ['analogico', 'a', 'b']], ['left', ['analogico', 'x', 'y', 'menu']]]) {
      r[lado] = Object.fromEntries(botoes.map(b => [b, centro(lado, b)]));
    }
    r.posicoes = { right: D.posicoes('right'), left: D.posicoes('left') };
    return r;
  });
  for (const [lado, botoes] of Object.entries({ right: ['a', 'b'], left: ['x', 'y'] })) {
    for (const b of botoes) assert(lados[lado][b] !== null && lados[lado].analogico !== null, `${lado}: destaque de ${b} não desenhado`);
  }
  assert(lados.right.a < lados.right.analogico && lados.right.b < lados.right.analogico,
    `controle direito: A e B devem ficar à esquerda do analógico ${JSON.stringify(lados.right)}`);
  assert(lados.left.x > lados.left.analogico && lados.left.y > lados.left.analogico,
    `controle esquerdo: X e Y devem ficar à direita do analógico ${JSON.stringify(lados.left)}`);
  assert(lados.left.menu < lados.left.x, `controle esquerdo: ☰ do lado do analógico ${JSON.stringify(lados.left)}`);
  assert(lados.posicoes.right.a < lados.posicoes.right.analogico && lados.posicoes.left.x > lados.posicoes.left.analogico);
  console.log('PASS lado dos botões: A/B à esquerda do analógico no direito, X/Y à direita no esquerdo');

  await conferir('right');
  console.log('PASS varinha na mão direita: treze passos com os botões da vez');
  await conferir('left');
  console.log('PASS varinha na mão esquerda: gatilho e Grip do lado da varinha, página no gatilho direito');

  // Botão remapeado com a lição aberta: Aparato no X do controle esquerdo.
  const remap = await page.evaluate(async () => {
    const r = await qa.passo(3);
    AFRAME.components['entrada-controles'].mapa.atribuir('aparato', 'left:4');
    await qa.quadros();
    const depois = qa.livro().licao.controle.map(c => [c.lado, c.botao, c.rotulo]);
    AFRAME.components['entrada-controles'].mapa.restaurar();
    await qa.quadros();
    return { antes: r.licao.map(c => c.slice(0, 2)), depois, restaurado: qa.livro().licao.controle.map(c => c.botao) };
  });
  assert.deepEqual(remap.antes, [['right', 'a']]);
  assert.deepEqual(remap.depois, [['left', 'x', 'X']], 'lição aberta não acompanhou o botão trocado');
  assert.deepEqual(remap.restaurado, ['a']);
  await page.evaluate(() => qa.mao('right'));
  await conferir('right');
  console.log('PASS botão remapeado: a lição aberta troca para o X esquerdo e volta ao A ao restaurar');

  // Fora do VR, a lição não leva o desenho.
  await page.evaluate(() => document.querySelector('a-scene').exitVR());
  await page.waitForFunction(() => !document.querySelector('a-scene').renderer.xr.isPresenting);
  const mesa = await page.evaluate(async () => {
    const t = qa.tut();
    t.indice = 6;
    t.sujo = true;
    await new Promise(r => setTimeout(r, 300));
    return { licao: qa.livro().licao?.controle, api: t.controleDestacado().length };
  });
  assert.deepEqual(mesa.licao, []);
  assert.equal(mesa.api, 2);
  assert.deepEqual(erros, []);
  console.log('PASS mesa: lição sem desenho do controle');
  await page.close();

  // Fora do tutorial (pulado, como em quem já o fez), no VR: as páginas de feitiço também mostram o
  // controle, e a troca de mão pelo painel (sem `change`) muda o lado e o desenho.
  const vr = await browser.newPage({ viewport: { width: 640, height: 480 } });
  vr.on('pageerror', e => erros.push(String(e)));
  await vr.addInitScript({
    content: fs.readFileSync(require.resolve('iwer/build/iwer.min.js'), 'utf8') +
      ';window.device=new IWER.XRDevice(IWER.metaQuest3); device.installRuntime({forceInstall:true});'
  });
  await vr.goto(url);
  await vr.waitForFunction(() => document.querySelector('a-scene')?.renderStarted &&
    document.querySelector('#grimorio').components.grimorio && !document.querySelector('a-scene').components['tutorial-pratico'].ativo);
  await vr.locator('.a-enter-vr-button').click();
  await vr.waitForFunction(() => document.querySelector('a-scene').renderer.xr.isPresenting);
  const paginas = await vr.evaluate(async () => {
    const scene = document.querySelector('a-scene');
    const sessao = scene.renderer.xr.getSession();
    const quadros = async (n = 4) => { while (n-- > 0) await new Promise(r => sessao.requestAnimationFrame(r)); };
    const g = document.querySelector('#grimorio').components.grimorio;
    const PAGINAS = AFRAME.components.grimorio.PAGINAS;
    const abrir = async feitico => {
      g.indice = PAGINAS.findIndex(p => p.feitico === feitico);
      g.aplicarPagina();
      await quadros();
      const imagem = await g.fonte(g.indice);
      return { controle: g.controlePagina().map(c => [c.lado, c.botao]), imagem: imagem.toDataURL?.() ?? '' };
    };
    const r = {};
    const levioso = await abrir('levioso');
    r.levioso = levioso.controle;
    r.accio = (await abrir('accio')).controle;
    // Troca de mão pelo painel no VR: só `mao-trocada`, sem `change` no seletor.
    scene.querySelector('#vr-menu').components['menu-painel'].definirMao('left');
    await quadros(6);
    const esquerda = await abrir('levioso');
    r.leviosoEsquerda = esquerda.controle;
    r.desenhoMudou = esquerda.imagem !== levioso.imagem && esquerda.imagem.length > 1000;
    r.tutorial = scene.components['tutorial-pratico'].ativo;
    return r;
  });
  await vr.close();
  assert.equal(paginas.tutorial, false);
  assert.deepEqual(paginas.levioso, [['right', 'gatilho'], ['right', 'grip']], 'página do Levioso sem controle');
  assert.deepEqual(paginas.accio, [['right', 'gatilho']], 'Accio: só o gatilho (laço)');
  assert.deepEqual(paginas.leviosoEsquerda, [['left', 'gatilho'], ['left', 'grip']], 'troca de mão pelo painel');
  assert.equal(paginas.desenhoMudou, true, 'a página não foi redesenhada com a mão nova');
  assert.deepEqual(erros, []);
  console.log('PASS páginas de feitiço fora do tutorial: controle da mão da varinha e troca de mão pelo painel no VR');
});
