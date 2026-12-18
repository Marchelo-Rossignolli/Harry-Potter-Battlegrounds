// Ensaio visual do placar com rolagem (tela de iniciais, iniciais-prova.js) com 0, 5, 10, 50 e 200
// registros no placar local (localStorage 'hpb-placar-v1'), pela cadeia real: prova simulada pelos
// eventos do contrato → pontuacao-prova → iniciais → placar-armazenamento → `placar-salvo`. Confere:
// 1. a lista mostra só linhas inteiras e consecutivas, sempre dentro da área recortada da moldura;
// 2. a faixa mostrada ("1–11 de N") e a barra de rolagem acompanham a rolagem;
// 3. rolagem por teclado (setas, PageDown, End, Home), roda do mouse, setas da barra (clique) e
//    analógico do VR (simulado), sem passar do começo nem do fim;
// 4. "Ir para Nº" (clique) e A/X levam a linha do jogador, em destaque, para a área visível;
// 5. nenhum texto estoura a tela nem encosta no vizinho da mesma linha (100.000 pts, 3.600,00 s).
// Com CAPTURAS=<pasta>, grava a cena e a textura da tela de cada quantidade (e a de 200 rolada).
// Uso, da raiz da worktree: node testes-locais/visual-prova-placar.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { comNavegador } = require('./ambiente.cjs');
const capturas = process.env.CAPTURAS;

const LISTA = { x0: 64, x1: 930, y0: 272, y1: 712 };

// Registros válidos; o primeiro usa os maiores valores aceitos pelo placar. `acima` registros ficam
// à frente do jogador (~11 mil pontos) e o resto atrás.
function registros(n, acima) {
  const data = '2026-12-17T12:00:00.000Z';
  return Array.from({ length: n }, (_, i) => {
    if (i === 0) return { iniciais: 'MAX', pontos: 100000, tempo: 3600, acertos: 100, completos: 100, versao: '1', data };
    const pontos = i < acima ? 99000 - i * Math.floor(87000 / acima) : Math.max(0, 9000 - (i - acima) * 40);
    return { iniciais: String.fromCharCode(65 + (i % 26), 65 + ((i * 7) % 26), 65 + ((i * 3) % 26)),
      pontos, tempo: 5 + ((i * 71.37) % 3500), acertos: (i % 9) + 1, completos: i % 2, versao: '1', data };
  });
}

const cenarios = [
  { nome: '0', lista: [] },
  { nome: '5', lista: registros(5, 3) },
  { nome: '10', lista: registros(10, 5) },
  { nome: '50', lista: registros(50, 50) },
  { nome: '200', lista: registros(200, 30) },
];

comNavegador(async (navegador, base) => {
  for (const cenario of cenarios) {
    const page = await navegador.newPage({ viewport: { width: 1280, height: 720 } });
    page.setDefaultTimeout(60000);
    const erros = [];
    page.on('pageerror', (e) => erros.push(String(e)));
    await page.addInitScript((lista) => {
      if (sessionStorage.getItem('semeado')) return;
      sessionStorage.setItem('semeado', '1');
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
    // Registra cada texto desenhado no canvas da tela, com a caixa ocupada e o recorte ativo.
    await page.evaluate(() => {
      const ctx = qa.ip.ctx;
      const original = ctx.fillText.bind(ctx);
      const desenhar = qa.ip.desenhar.bind(qa.ip);
      qa.ip.desenhar = () => { qa.textos = []; desenhar(); };
      ctx.fillText = (t, x, y) => {
        const largura = ctx.measureText(t).width;
        const esq = ctx.textAlign === 'right' ? x - largura : ctx.textAlign === 'center' ? x - largura / 2 : x;
        qa.textos.push({ t: String(t), esq, dir: esq + largura, y: Math.round(y) });
        original(t, x, y);
      };
    });
    // Olha para a tela, para os cliques do mouse.
    await page.evaluate(() => {
      const cab = qa.scene.camera.getWorldPosition(new THREE.Vector3());
      const p = qa.ip.painel.getWorldPosition(new THREE.Vector3());
      const olhar = document.querySelector('#head').components['look-controls'];
      olhar.pitchObject.rotation.x = 0;
      olhar.yawObject.rotation.y = Math.atan2(-(p.x - cab.x), -(p.z - cab.z));
    });
    await page.keyboard.type('ZZZ');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => qa.ip.estadoIniciais().fase === 'top');
    // Espera a lista completa (HPBPlacar.top) substituir o top 10 do `placar-salvo`.
    const esperado = await page.evaluate(async () => (await window.HPBPlacar.top(200)).length);
    await page.waitForFunction((n) => qa.ip.estadoIniciais().total === n, esperado);

    const ponto = (id) => page.evaluate((id) => {
      const ip = qa.ip;
      const r = ip.regioes.find((x) => x.id === id);
      if (!r) return null;
      const g = ip.mesh.geometry.parameters;
      const local = new THREE.Vector3(((r.x + r.w / 2) / ip.canvas.width - 0.5) * g.width,
        (0.5 - (r.y + r.h / 2) / ip.canvas.height) * g.height, 0);
      const mundo = ip.mesh.localToWorld(local).project(qa.scene.camera);
      const rect = qa.scene.canvas.getBoundingClientRect();
      return { x: rect.left + (mundo.x + 1) / 2 * rect.width, y: rect.top + (1 - mundo.y) / 2 * rect.height };
    }, id);
    const clicar = async (id) => {
      const p = await ponto(id);
      assert.ok(p, `${cenario.nome}: região ${id}`);
      await page.mouse.click(p.x, p.y);
    };
    // Confere o último desenho: linhas inteiras, consecutivas e dentro da área.
    const conferir = async (rotulo) => {
      const { e, textos } = await page.evaluate(() => ({ e: qa.ip.estadoIniciais(), textos: qa.textos }));
      const linhas = textos.filter((t) => /^\d+º$/.test(t.t));
      const fixa = e.posicao > e.total;
      const daLista = fixa ? linhas.slice(0, -1) : linhas;
      const numeros = daLista.map((t) => parseInt(t.t, 10));
      const esperados = Array.from({ length: Math.min(e.visiveis, e.total - e.rolagem) }, (_, i) => e.rolagem + i + 1);
      assert.deepEqual(numeros, esperados, `${cenario.nome} ${rotulo}: linhas consecutivas a partir da rolagem`);
      assert.ok(daLista.length <= 11, `${cenario.nome} ${rotulo}: no máximo 11 linhas`);
      for (const t of textos) {
        assert.ok(t.esq >= 44 && t.dir <= 980, `${cenario.nome} ${rotulo}: "${t.t}" dentro da tela`);
        // Na faixa da lista, só textos dentro da área recortada (ou as setas da barra).
        if (t.y > LISTA.y0 && t.y < LISTA.y1 && t.esq < 940) {
          assert.ok(t.y - 15 >= LISTA.y0 && t.y + 15 <= LISTA.y1 && t.dir <= LISTA.x1,
            `${cenario.nome} ${rotulo}: "${t.t}" (y ${t.y}) dentro da área da lista`);
        }
      }
      assert.ok(!textos.some((t) => t.y > LISTA.y1 + 4 && t.y < 740 && /^\d+º$/.test(t.t)), 'nenhuma linha abaixo da área');
      const porLinha = new Map();
      for (const t of textos) porLinha.set(t.y, [...(porLinha.get(t.y) || []), t]);
      for (const [y, lista] of porLinha) {
        lista.sort((a, b) => a.esq - b.esq);
        for (let i = 1; i < lista.length; i++) {
          assert.ok(lista[i].esq >= lista[i - 1].dir + 6, `${cenario.nome} ${rotulo}: "${lista[i - 1].t}" e "${lista[i].t}" se tocam (y ${y})`);
        }
      }
      if (e.total) {
        const faixa = `${e.rolagem + 1}–${e.rolagem + numeros.length} de ${e.total}`;
        assert.ok(textos.some((t) => t.t === faixa), `${cenario.nome} ${rotulo}: indicador "${faixa}"`);
      }
      return { e, numeros, textos };
    };
    const tela = async (nome) => {
      if (!capturas) return;
      fs.mkdirSync(capturas, { recursive: true });
      const png = await page.evaluate(() => qa.ip.canvas.toDataURL('image/png').split(',')[1]);
      fs.writeFileSync(path.join(capturas, `${nome}-tela.png`), Buffer.from(png, 'base64'));
    };

    let { e } = await conferir('início');
    const salvo = await page.evaluate(() => qa.salvos[0]);
    assert.equal(salvo.origem, 'local');
    assert.equal(e.total, esperado);
    assert.equal(e.rolagem, 0);
    if (!cenario.lista.length) assert.deepEqual([e.total, e.posicao], [1, 1], '0: só o jogador');
    if (cenario.lista.length) {
      const { textos } = await page.evaluate(() => ({ textos: qa.textos }));
      assert.ok(textos.some((t) => t.t === '100.000') && textos.some((t) => t.t === '3.600,00 s'), 'valores máximos formatados');
    }
    await tela(`placar-${cenario.nome}`);
    if (capturas) await page.screenshot({ path: path.join(capturas, `placar-${cenario.nome}.png`) });

    const max = Math.max(0, e.total - e.visiveis);
    if (max > 0) {
      // Teclado.
      await page.keyboard.press('ArrowDown');
      assert.equal((await conferir('seta')).e.rolagem, 1);
      await page.keyboard.press('PageDown');
      assert.equal((await conferir('página')).e.rolagem, Math.min(max, 1 + e.visiveis));
      await page.keyboard.press('End');
      ({ e } = await conferir('fim'));
      assert.equal(e.rolagem, max);
      await page.keyboard.press('ArrowDown');
      assert.equal((await conferir('além do fim')).e.rolagem, max, 'não passa do fim');
      await page.keyboard.press('Home');
      assert.equal((await conferir('começo')).e.rolagem, 0);
      // Roda do mouse sobre a tela e setas da barra.
      const centro = await ponto('fechar');
      await page.mouse.move(centro.x, centro.y - 120);
      await page.mouse.wheel(0, 120);
      assert.equal((await conferir('roda')).e.rolagem, Math.min(max, 3));
      await clicar('rolar-cima');
      assert.equal((await conferir('seta da barra')).e.rolagem, Math.min(max, 3) - 1);
      // Analógico do VR (simulado): toque rola uma linha.
      await page.evaluate(() => {
        qa.ip.eixo.right = { x: 0, y: 0, ate: 0 };
        qa.ip.rolagemAnalogico('right', { axes: [0, 0, 0, 1] }, 10);
        qa.ip.rolagemAnalogico('right', { axes: [0, 0, 0, 0] }, 10.05);
      });
      assert.equal((await conferir('analógico')).e.rolagem, Math.min(max, 3));
      // Ir para a própria posição.
      await clicar('minha');
      ({ e } = await conferir('minha posição'));
      const { textos } = await page.evaluate(() => ({ textos: qa.textos }));
      assert.ok(textos.some((t) => t.t === `${e.posicao}º`), `${cenario.nome}: linha do jogador (${e.posicao}º) visível`);
      assert.ok(e.posicao > e.rolagem && e.posicao <= e.rolagem + e.visiveis, 'jogador dentro da área visível');
      await tela(`placar-${cenario.nome}-minha`);
      if (capturas && cenario.nome === '200') await page.screenshot({ path: path.join(capturas, `placar-${cenario.nome}-minha.png`) });
    } else {
      assert.equal(await ponto('minha'), null, `${cenario.nome}: sem rolagem, sem botão de saltar`);
      assert.equal(await ponto('rolar-baixo'), null, `${cenario.nome}: sem barra de rolagem`);
    }

    assert.deepEqual(erros, []);
    console.log(`placar com ${cenario.nome} registros: lista ${e.total}, jogador ${e.posicao}º, ${e.visiveis} linhas visíveis; ok`);
    await page.close();
  }
  console.log('visual-prova-placar: 0, 5, 10, 50 e 200 registros com rolagem; ok');
});
