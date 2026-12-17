// Ensaio visual do top do placar (tela de iniciais, iniciais-prova.js) com 0, 1, 10 e 50 registros
// no placar local (localStorage 'hpb-placar-v1'), pela cadeia real: prova simulada pelos eventos
// do contrato → pontuacao-prova → iniciais → placar-armazenamento → `placar-salvo`. Confere:
// 1. o top tem no máximo 10 linhas, na ordem do placar;
// 2. a linha do jogador fica em destaque; fora do top 10, aparece uma 11ª linha com a posição real;
// 3. nenhum texto estoura a coluna nem a tela, mesmo com 100.000 pontos e 3.600,00 s;
// 4. sem registros, a tela mostra só o jogador.
// Com CAPTURAS=<pasta>, grava a cena e a textura da tela de top de cada quantidade.
// Uso, da raiz da worktree: node testes-locais/visual-prova-placar.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { comNavegador } = require('./ambiente.cjs');
const capturas = process.env.CAPTURAS;

// Registros válidos; o primeiro usa os maiores valores aceitos pelo placar.
function registros(n, piso) {
  const data = '2026-12-17T12:00:00.000Z';
  return Array.from({ length: n }, (_, i) => i === 0
    ? { iniciais: 'MAX', pontos: 100000, tempo: 3600, acertos: 100, completos: 100, versao: '1', data }
    : { iniciais: String.fromCharCode(65 + (i % 26), 65 + ((i * 7) % 26), 65 + ((i * 3) % 26)),
      pontos: Math.max(0, piso - i * 1500), tempo: 5 + i * 71.37, acertos: (i % 9) + 1, completos: i % 2, versao: '1', data });
}

const cenarios = [
  { nome: '0', lista: [] },
  { nome: '1', lista: registros(1) },
  // Metade acima e metade abaixo do jogador (~11 mil pontos).
  { nome: '10', lista: registros(10, 18000) },
  // Todos acima: o jogador fica fora do top 10.
  { nome: '50', lista: registros(50, 99000) },
];

comNavegador(async (navegador, base) => {
  for (const cenario of cenarios) {
    const page = await navegador.newPage({ viewport: { width: 1280, height: 720 } });
    page.setDefaultTimeout(60000);
    const erros = [];
    page.on('pageerror', (e) => erros.push(String(e)));
    await page.addInitScript((lista) => {
      localStorage.setItem('hpb-placar-v1', JSON.stringify(lista));
      localStorage.removeItem('hpb.iniciais');
    }, cenario.lista);
    await page.goto(base);
    await page.waitForFunction(() => document.querySelector('a-scene')?.renderStarted &&
      document.querySelector('a-scene').components['iniciais-prova'] && window.HPBPlacar);
    await page.evaluate(() => {
      const scene = document.querySelector('a-scene');
      document.querySelectorAll('body > aside, .a-enter-vr, .a-enter-ar').forEach((d) => (d.style.display = 'none'));
      window.qa = { scene, ip: scene.components['iniciais-prova'], salvos: [], emit: (n, d = {}) => scene.emit(n, d, false) };
      scene.addEventListener('placar-salvo', (e) => qa.salvos.push(e.detail));
      qa.emit('prova-iniciada', { rodadas: [['levioso', 'bombarda']] });
      qa.emit('prova-rodada-iniciada', { rodada: 1, passos: ['levioso', 'bombarda'], posicao: 'perto' });
      qa.emit('prova-tentativa', { rodada: 1, passo: 1, pedido: 'levioso', feitico: 'levioso', disparo: 'a', resultado: 'acerto', conjuracao: 'completa' });
      qa.emit('prova-tentativa', { rodada: 1, passo: 2, pedido: 'bombarda', feitico: 'crucio', disparo: 'b', resultado: 'feitico-errado' });
      qa.emit('prova-tentativa', { rodada: 1, passo: 2, pedido: 'bombarda', feitico: 'bombarda', disparo: 'c', resultado: 'acerto' });
      qa.emit('prova-rodada-concluida', { rodada: 1 });
      qa.emit('prova-concluida', {});
    });
    await page.waitForFunction(() => qa.ip.estadoIniciais().fase === 'letras');
    // Registra cada texto desenhado no canvas da tela, com a largura e o alinhamento.
    await page.evaluate(() => {
      const ctx = qa.ip.ctx;
      const original = ctx.fillText.bind(ctx);
      qa.textos = [];
      ctx.fillText = (t, x, y) => {
        const largura = ctx.measureText(t).width;
        const esq = ctx.textAlign === 'right' ? x - largura : ctx.textAlign === 'center' ? x - largura / 2 : x;
        qa.textos.push({ t: String(t), esq, dir: esq + largura, y: Math.round(y) });
        original(t, x, y);
      };
    });
    await page.keyboard.type('ZZZ');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => qa.ip.estadoIniciais().fase === 'top');

    const r = await page.evaluate(() => ({ salvo: qa.salvos[0], textos: qa.textos.filter((t) => t.y >= 240) }));
    const { salvo } = r;
    const total = cenario.lista.length + 1;
    assert.equal(salvo.origem, 'local');
    assert.equal(salvo.top.length, Math.min(10, total), `${cenario.nome}: top com até 10 linhas`);
    // Último desenho da tela de top: as linhas da tabela.
    const ultimo = r.textos.slice(r.textos.findLastIndex((t) => t.t === '#'));
    const posicoes = ultimo.filter((t) => /^\d+º$/.test(t.t)).map((t) => t.t);
    const esperado = salvo.top.map((_, i) => `${i + 1}º`);
    if (salvo.posicao > 10) esperado.push(`${salvo.posicao}º`);
    assert.deepEqual(posicoes, esperado, `${cenario.nome}: linhas da tabela`);
    if (cenario.nome === '50') {
      assert.equal(salvo.posicao, 51, '50: jogador em 51º');
      assert.ok(ultimo.some((t) => t.t === '51º'), '50: 11ª linha com a posição real');
    }
    if (cenario.nome === '0') assert.equal(salvo.posicao, 1);
    if (cenario.lista.length) {
      assert.ok(ultimo.some((t) => t.t === '100.000'), 'pontos máximos formatados');
      assert.ok(ultimo.some((t) => t.t === '3.600,00 s'), 'tempo máximo formatado');
    }
    // Nada estoura a tela nem invade o vizinho da mesma linha.
    for (const t of ultimo) assert.ok(t.esq >= 44 && t.dir <= 980, `${cenario.nome}: "${t.t}" dentro da tela (${t.esq.toFixed(0)}–${t.dir.toFixed(0)})`);
    const porLinha = new Map();
    for (const t of ultimo) porLinha.set(t.y, [...(porLinha.get(t.y) || []), t]);
    for (const [y, lista] of porLinha) {
      lista.sort((a, b) => a.esq - b.esq);
      for (let i = 1; i < lista.length; i++) {
        assert.ok(lista[i].esq >= lista[i - 1].dir + 8,
          `${cenario.nome}: "${lista[i - 1].t}" e "${lista[i].t}" se tocam na linha ${y}`);
      }
    }
    assert.equal(await page.evaluate(() => qa.ip.estadoIniciais().posicao), salvo.posicao);

    if (capturas) {
      await page.evaluate(() => {
        const cab = qa.scene.camera.getWorldPosition(new THREE.Vector3());
        const p = qa.ip.painel.getWorldPosition(new THREE.Vector3());
        const olhar = document.querySelector('#head').components['look-controls'];
        olhar.pitchObject.rotation.x = 0;
        olhar.yawObject.rotation.y = Math.atan2(-(p.x - cab.x), -(p.z - cab.z));
      });
      await page.waitForTimeout(300);
      fs.mkdirSync(capturas, { recursive: true });
      await page.screenshot({ path: path.join(capturas, `placar-${cenario.nome}.png`) });
      // A textura da tela em tamanho real, para conferir a tabela.
      const png = await page.evaluate(() => qa.ip.canvas.toDataURL('image/png').split(',')[1]);
      fs.writeFileSync(path.join(capturas, `placar-${cenario.nome}-tela.png`), Buffer.from(png, 'base64'));
    }
    assert.deepEqual(erros, []);
    console.log(`placar com ${cenario.nome} registros: posição ${salvo.posicao}, ${posicoes.length} linhas; ok`);
    await page.close();
  }
  console.log('visual-prova-placar: 0, 1, 10 e 50 registros; ok');
});
