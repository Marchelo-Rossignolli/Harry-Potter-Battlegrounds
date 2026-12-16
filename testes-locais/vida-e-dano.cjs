// Ensaio da vida do boneco, do dano por conjuração e dos efeitos de Confringo e Diffindo.
// Os feitiços são forçados por `feitico-disparado` na cena, mirando o boneco, cada um com o seu
// ID (`disparo`). A conjuração passa pelo `reforco-voz` da cena: `feitico-voz` confirmado antes do
// disparo faz a completa, e depois dele promove o disparo. Sem o `reforco-voz` na cena, um
// simulador mínimo do mesmo contrato marca cada disparo e emite a promoção tardia.
// Uso, a partir da raiz do repositório: node testes-locais/vida-e-dano.cjs
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');

const raiz = path.resolve(__dirname, '..', 'src');
const saida = process.env.HPB_SAIDA || __dirname;
const tipos = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.glb': 'model/gltf-binary', '.png': 'image/png' };

function servir(req, res) {
  const rota = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
  const arquivo = path.resolve(raiz, '.' + (rota === '/' ? '/index.html' : rota));
  if (!arquivo.startsWith(raiz + path.sep) || !fs.existsSync(arquivo)) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': tipos[path.extname(arquivo)] || 'application/octet-stream' });
  fs.createReadStream(arquivo).pipe(res);
}

(async () => {
  const servidor = http.createServer(servir);
  await new Promise(r => servidor.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${servidor.address().port}`;
  const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
  const erros = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.addInitScript(require('./ambiente.cjs').pularTutorial);
    page.setDefaultTimeout(30000);
    page.on('pageerror', e => { erros.push(String(e)); console.error('PAGE', e); });
    await page.goto(base);
    await page.waitForFunction(() => document.querySelector('a-scene')?.renderStarted &&
      document.querySelector('#training-dummy').getObject3D('mesh') && document.querySelector('#field-bounds').getObject3D('mesh'));

    // Conjuração pelo fluxo real do `reforco-voz` quando ele está na cena: a completa recebe a voz
    // confirmada antes do disparo e a promoção tardia é um `feitico-voz` depois dele. Cada disparo
    // leva um ID, como o traçado envia. Sem o componente, um simulador do mesmo contrato.
    const comReforco = await page.evaluate(() => {
      const scene = document.querySelector('a-scene');
      const boneco = document.querySelector('#training-dummy');
      const fx = scene.components['efeitos-feiticos'];
      const reforco = Boolean(scene.components['reforco-voz']);
      window.qa = { scene, boneco, fx, reforco, modo: 'simples', proximoDisparo: 1, danos: [], eventos: [], cortes: [], area: [] };
      for (const nome of ['boneco-dano', 'boneco-derrubado', 'boneco-recomposto', 'boneco-reagiu', 'feitico-acerto'])
        scene.addEventListener(nome, e => qa.eventos.push([nome, e.detail?.feitico || e.detail?.objeto || null, e.detail?.dano ?? null]));
      boneco.addEventListener('boneco-dano', e => qa.danos.push(e.detail));
      scene.addEventListener('feitico-corte', e => qa.cortes.push(e.detail));
      qa.disparar = (feitico, extra = {}) => {
        if (reforco && qa.modo === 'completa') {
          scene.emit('feitico-voz', { feitico, confirmado: true, depoisDoDisparo: false }, false);
        }
        scene.emit('feitico-disparado', {
          feitico, disparo: qa.proximoDisparo++, origem: { x: 0, y: 1.3, z: -1 }, direcao: { x: 0, y: -0.07, z: -1 }, ...extra
        }, false);
      };
      qa.promover = feitico => reforco
        ? scene.emit('feitico-voz', { feitico, confirmado: true, depoisDoDisparo: true }, false)
        : scene.emit('feitico-conjuracao', { feitico, tipo: 'completa', fator: 1, momento: 'voz' }, false);
      qa.vida = () => boneco.components['alvo-boneco'].vida;
      qa.reset = () => {
        boneco.components['alvo-boneco'].resetDummyImmediate();
        boneco.components.queimando?.apagar();
        fx.esconderPrevia();
        qa.danos.length = 0; qa.cortes.length = 0; qa.area.length = 0; qa.eventos.length = 0;
      };
      qa.soma = () => qa.danos.reduce((s, d) => s + d.dano, 0);
      if (reforco) return true;
      scene.addEventListener('feitico-disparado', e => {
        const feitico = e.detail.feitico;
        const tipo = qa.modo;
        setTimeout(() => {
          const item = [...fx.activeProjectiles, ...fx.activeBeams].filter(i => i.spellKey === feitico).at(-1);
          if (item && !item.conjuracao) { item.conjuracao = tipo; item.fator = tipo === 'completa' ? 1 : 0.5; }
        }, 0);
      });
      scene.addEventListener('feitico-acerto', e => {
        if (!e.detail.conjuracao) e.detail.conjuracao = qa.modo;
      }, true);
      return false;
    });
    console.log(comReforco ? 'conjuração pelo reforco-voz da cena' : 'conjuração pelo simulador do ensaio');
    const esperar = ms => page.waitForTimeout(ms);
    const disparar = (feitico, modo, extra) => page.evaluate(([f, m, x]) => { qa.modo = m; qa.disparar(f, x); }, [feitico, modo, extra || {}]);
    const soma = () => page.evaluate(() => +qa.soma().toFixed(3));
    const reset = () => page.evaluate(() => qa.reset());
    const proximo = (a, b, msg) => assert(Math.abs(a - b) < 0.01, `${msg}: esperado ${b}, obtido ${a}`);

    // 1. Barra de vida inicial.
    const barra = await page.evaluate(() => {
      const b = qa.boneco.components['alvo-boneco'].barra;
      return { visivel: b.grupo.visible, y: +b.grupo.position.y.toFixed(2), escala: b.preenchimento.scale.x, valor: b.valorMostrado };
    });
    console.log('barra inicial', barra);
    assert(barra.visivel); assert.equal(barra.valor, 250); assert.equal(barra.escala, 1); proximo(barra.y, 2.02, 'altura da barra');

    // 2. Tabela compartilhada.
    const tabela = await page.evaluate(() => {
      const dano = AFRAME.components['alvo-boneco'].dano;
      return {
        confringo: dano('confringo', 'completa'), crucio: dano('crucio'), bombarda: dano('bombarda', 'completa'),
        levioso: dano('levioso', 'completa'), accio: dano('accio', 'completa')
      };
    });
    assert.deepEqual(tabela.confringo, { imediato: 25, continuo: { total: 9, duracao: 9, intervalo: 3 }, area: null, erguer: 0 });
    assert.equal(tabela.crucio.continuo.total, 40); assert.equal(tabela.bombarda.area.raio, 1.5);
    assert.equal(tabela.levioso.erguer, 4); assert.equal(tabela.accio.imediato, 0);

    // 3. Dano imediato por conjuração.
    const imediatos = { expelliarmus: [10, 20], bombarda: [18, 35], diffindo: [23, 45] };
    for (const [feitico, [simples, completa]] of Object.entries(imediatos)) {
      for (const [modo, valor] of [['simples', simples], ['completa', completa]]) {
        await reset();
        await disparar(feitico, modo);
        await esperar(1300);
        proximo(await soma(), valor, `${feitico} ${modo}`);
      }
    }
    console.log('dano imediato: ok');

    // 4. Bombarda completa atinge outro alvo no raio; a simples não.
    await page.evaluate(() => {
      const caixa = document.createElement('a-box');
      caixa.setAttribute('id', 'caixa-teste');
      caixa.setAttribute('class', 'alvo-feitico');
      caixa.setAttribute('position', '0.9 0.9 -3.7');
      caixa.setAttribute('width', '0.4'); caixa.setAttribute('height', '0.4'); caixa.setAttribute('depth', '0.4');
      caixa.addEventListener('feitico-acerto', e => qa.area.push(e.detail));
      qa.scene.appendChild(caixa);
    });
    await esperar(200);
    await reset();
    await disparar('bombarda', 'simples');
    await esperar(1300);
    assert.equal(await page.evaluate(() => qa.area.length), 0, 'bombarda simples não tem área');
    await page.evaluate(() => qa.promover('bombarda'));
    await esperar(300);
    const promovida = await page.evaluate(() => qa.area.map(a => [a.area, a.conjuracao, a.promocao, +a.distancia.toFixed(2)]));
    console.log('área na promoção da bombarda', promovida);
    assert.equal(promovida.length, 1); assert.deepEqual(promovida[0].slice(0, 3), [true, 'completa', true]);
    proximo(await soma(), 35, 'bombarda promovida no boneco');
    await reset();
    await disparar('bombarda', 'completa');
    await esperar(250);
    await page.screenshot({ path: path.join(saida, 'vida-bombarda-completa.png') });
    await esperar(1100);
    const area = await page.evaluate(() => qa.area.map(a => [a.area, a.conjuracao, +a.distancia.toFixed(2)]));
    console.log('área da bombarda completa', area);
    assert.equal(area.length, 1); assert(area[0][0] && area[0][2] <= 1.5);
    await page.evaluate(() => document.querySelector('#caixa-teste').remove());

    // 5. Confringo: impacto e queimadura (simples: 3 em 3 s; completa: 3 a cada 3 s por 9 s).
    await reset();
    await disparar('confringo', 'simples');
    await esperar(1200);
    proximo(await soma(), 13, 'confringo simples, impacto');
    const chamas = await page.evaluate(() => ({ ativo: qa.boneco.components.queimando?.ativo, n: qa.boneco.components.queimando?.chamas.length }));
    assert(chamas.ativo && chamas.n > 0, 'boneco queimando');
    await esperar(3200);
    proximo(await soma(), 16, 'confringo simples com queimadura');
    await reset();
    await disparar('confringo', 'completa');
    await esperar(1500);
    await page.screenshot({ path: path.join(saida, 'vida-confringo-completo.png') });
    await esperar(8800);
    proximo(await soma(), 34, 'confringo completo com queimadura');
    const pulsos = await page.evaluate(() => qa.danos.filter(d => d.origem === 'queimadura').map(d => d.dano));
    assert.deepEqual(pulsos.map(p => +p.toFixed(3)), [3, 3, 3]);
    console.log('confringo: ok');

    // 6. Diffindo: ângulo do corte (graus), rasgo e `feitico-corte`; promoção tardia aplica a diferença.
    await reset();
    await disparar('diffindo', 'completa', { corte: { angulo: 57 } });
    await esperar(500);
    let corte = await page.evaluate(() => ({ cortes: qa.cortes.map(c => [c.angulo, c.conjuracao, Boolean(c.alvo)]), rasgos: (b => b.rasgos.length + b.efeitosModelo.filter(i => i.feitico === 'diffindo' && i.peca === 'marca').length)(qa.boneco.components['alvo-boneco']) }));
    console.log('diffindo completo', corte);
    corte.cortes = corte.cortes.map(c => [+c[0].toFixed(3), c[1], c[2]]);
    assert.deepEqual(corte.cortes, [[57, 'completa', true]]); assert.equal(corte.rasgos, 1);
    await page.screenshot({ path: path.join(saida, 'vida-diffindo-completo.png') });
    await reset();
    await disparar('diffindo', 'simples');
    await esperar(600);
    corte = await page.evaluate(() => qa.cortes.map(c => +c.angulo.toFixed(4)));
    proximo(corte[0], 35, 'ângulo padrão do corte');
    proximo(await soma(), 23, 'diffindo simples');
    await page.evaluate(() => qa.promover('diffindo'));
    await esperar(200);
    proximo(await soma(), 45, 'diffindo promovido');
    await page.evaluate(() => qa.promover('diffindo'));
    await esperar(200);
    proximo(await soma(), 45, 'promoção vale uma vez');

    // 6b. A promoção identifica o disparo: A acerta como simples, B (mesmo feitiço) erra e a voz
    // tardia de B não promove o acerto de A. O mesmo vale para a área da Bombarda.
    const errar = { direcao: { x: 0, y: 0.5, z: 1 } };
    await reset();
    await disparar('expelliarmus', 'simples');
    await esperar(600);
    proximo(await soma(), 10, 'expelliarmus A');
    await disparar('expelliarmus', 'simples', errar);
    await esperar(300);
    await page.evaluate(() => qa.promover('expelliarmus'));
    await esperar(300);
    proximo(await soma(), 10, 'voz de B não promove A');
    const disparos = await page.evaluate(() => qa.eventos.filter(e => e[0] === 'feitico-acerto').length);
    assert.equal(disparos, 1, 'só A acertou');
    await reset();
    await page.evaluate(() => {
      const caixa = document.createElement('a-box');
      caixa.setAttribute('id', 'caixa-id');
      caixa.setAttribute('class', 'alvo-feitico');
      caixa.setAttribute('position', '0.9 0.9 -3.7');
      caixa.setAttribute('width', '0.4'); caixa.setAttribute('height', '0.4'); caixa.setAttribute('depth', '0.4');
      caixa.addEventListener('feitico-acerto', e => qa.area.push(e.detail));
      qa.scene.appendChild(caixa);
    });
    await esperar(200);
    await disparar('bombarda', 'simples');
    await esperar(1300);
    await disparar('bombarda', 'simples', errar);
    await esperar(300);
    await page.evaluate(() => qa.promover('bombarda'));
    await esperar(300);
    assert.equal(await page.evaluate(() => qa.area.length), 0, 'voz de B não promove a explosão de A');
    proximo(await soma(), 18, 'bombarda A sem promoção');
    // Com o ID explícito do disparo A, a promoção vale para A (contrato futuro do reforço de voz).
    await reset();
    const idA = await page.evaluate(() => { qa.modo = 'simples'; qa.disparar('bombarda', { disparo: 9001 }); return 9001; });
    await esperar(1300);
    await page.evaluate(id => qa.scene.emit('feitico-conjuracao', { feitico: 'bombarda', tipo: 'completa', fator: 1, momento: 'voz', disparo: id }, false), idA);
    await esperar(300);
    proximo(await soma(), 35, 'promoção pelo ID explícito');
    assert.equal(await page.evaluate(() => qa.area.filter(a => a.disparo === 9001).length), 1, 'área com o ID do disparo');
    await page.evaluate(() => document.querySelector('#caixa-id').remove());
    console.log('promoção por disparo: ok');

    // 7. Crucio: dano contínuo e promoção com o feixe ativo (40 em 10 s → 88 em 20 s).
    await reset();
    await disparar('crucio', 'simples');
    await esperar(1000);
    const parcial = await soma();
    // Com o navegador carregado, o primeiro segundo pode ter só um pulso a menos.
    assert(parcial >= 1 && parcial < 8, `crucio após 1 s: ${parcial}`);
    await page.evaluate(() => qa.promover('crucio'));
    await esperar(19800);
    proximo(await soma(), 88, 'crucio promovido');
    console.log('crucio: ok');

    // 8. Levioso: 2 s no ar na simples, 4 s na completa.
    const altura = () => page.evaluate(() => +(qa.boneco.object3D.position.y).toFixed(2));
    await reset();
    await disparar('levioso', 'simples');
    await esperar(2300);
    assert((await altura()) > 1, 'levioso simples ainda no ar');
    await esperar(1600);
    assert((await altura()) < 0.2, 'levioso simples já desceu');
    await reset();
    await disparar('levioso', 'completa');
    await esperar(3900);
    assert((await altura()) > 1, 'levioso completo ainda no ar aos 3,9 s');
    proximo(await soma(), 0, 'levioso não causa dano');

    // 9. Objeto arremessado: aplica o dano recebido.
    await reset();
    await page.evaluate(() => qa.boneco.emit('objeto-impacto', { objeto: 'caixote', dano: 52, conjuracao: 'simples', ponto: { x: 0, y: 1.1, z: -3.8 }, direcao: { x: 0, y: 0, z: -1 }, velocidade: 6 }, true));
    await esperar(100);
    proximo(await soma(), 52, 'objeto arremessado');

    // 10. Vida zerada: cai, ignora golpes e volta cheia em 3 s.
    await reset();
    await page.evaluate(() => {
      for (let i = 0; i < 5; i++) qa.boneco.emit('objeto-impacto', { objeto: 'barril', dano: 84, conjuracao: 'completa' }, true);
    });
    await esperar(400);
    let queda = await page.evaluate(() => ({ vida: qa.vida(), caido: Boolean(qa.boneco.components['alvo-boneco'].quedaState), derrubado: qa.eventos.some(e => e[0] === 'boneco-derrubado') }));
    assert.deepEqual(queda, { vida: 0, caido: true, derrubado: true });
    await page.screenshot({ path: path.join(saida, 'vida-boneco-caido.png') });
    await disparar('expelliarmus', 'completa');
    await esperar(400);
    assert.equal(await page.evaluate(() => qa.vida()), 0, 'golpe durante a queda não conta');
    await esperar(2500);
    queda = await page.evaluate(() => ({ vida: qa.vida(), recomposto: qa.eventos.some(e => e[0] === 'boneco-recomposto'), barra: qa.boneco.components['alvo-boneco'].barra.grupo.visible, rotX: +qa.boneco.object3D.rotation.x.toFixed(2) }));
    console.log('recomposição', queda);
    assert.deepEqual(queda, { vida: 250, recomposto: true, barra: true, rotX: 0 });

    // 11. Obstáculo interrompe o feitiço; Accio e Wingardium não acertam o boneco.
    await reset();
    await page.evaluate(() => {
      qa.modo = 'completa';
      const orbe = new THREE.Vector3();
      document.querySelector('#marker-left').object3D.getWorldPosition(orbe);
      const origem = new THREE.Vector3(-1.5, 1.2, -1);
      const direcao = orbe.sub(origem).normalize();
      qa.scene.emit('feitico-disparado', { feitico: 'confringo', origem, direcao }, false);
      qa.disparar('accio');
      qa.disparar('wingardium-leviosa');
    });
    await esperar(1200);
    assert.equal(await soma(), 0, 'nada acertou o boneco');
    assert.equal(await page.evaluate(() => qa.eventos.filter(e => e[0] === 'feitico-acerto').length), 0);

    // 12. Barra parcial: cor e contador.
    await reset();
    await disparar('bombarda', 'completa');
    await disparar('diffindo', 'completa');
    await esperar(1500);
    const parcialBarra = await page.evaluate(() => {
      const b = qa.boneco.components['alvo-boneco'].barra;
      return { valor: b.valorMostrado, escala: +b.preenchimento.scale.x.toFixed(3), cor: '#' + b.preenchimento.material.color.getHexString() };
    });
    console.log('barra após 80 de dano', parcialBarra);
    assert.deepEqual(parcialBarra, { valor: 170, escala: 0.68, cor: '#34c97b' });
    await page.screenshot({ path: path.join(saida, 'vida-barra-parcial.png') });

    // 13. Prévia do corte: aparece com `feitico-orientado` e o disparo sem `corte` usa a orientação dela.
    await reset();
    await page.evaluate(() => {
      qa.scene.emit('feitico-reconhecido', { feitico: 'diffindo' }, false);
      qa.scene.emit('feitico-orientado', { feitico: 'diffindo', corte: { angulo: -40, inicio: { x: 0, y: 0, z: 0 }, fim: { x: 1, y: -1, z: 0 } } }, false);
    });
    await esperar(300);
    const previa = await page.evaluate(() => ({
      visivel: qa.fx.previaCorte.grupo.visible,
      graus: +THREE.MathUtils.radToDeg(qa.fx.previaCorte.lamina.rotation.z).toFixed(2)
    }));
    console.log('prévia do corte', previa);
    assert.deepEqual(previa, { visivel: true, graus: -40 });
    await page.screenshot({ path: path.join(saida, 'vida-previa-corte.png') });
    await disparar('diffindo', 'simples');
    await esperar(600);
    const depois = await page.evaluate(() => ({ visivel: qa.fx.previaCorte.grupo.visible, cortes: qa.cortes.map(c => +c.angulo.toFixed(2)) }));
    assert.deepEqual(depois, { visivel: false, cortes: [-40] });
    console.log('prévia do corte: ok');

    // 14. Accio no boneco: vem até o destino, flutua por 6 s nas duas conjurações e volta à base.
    const posicao = () => page.evaluate(() => {
      const p = qa.boneco.object3D.position;
      return { x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), fase: qa.boneco.components['alvo-boneco'].accioState?.fase || null };
    });
    const destino = { x: 0, y: 1.25, z: -0.8 };
    await reset();
    const basePos = await posicao();
    await page.evaluate(d => qa.boneco.emit('accio-puxada', { conjuracao: 'simples', destino: d }, true), destino);
    await esperar(1000);
    let pos = await posicao();
    console.log('accio simples após 1 s', pos);
    assert.equal(pos.fase, 'flutuando'); proximo(pos.z, -0.8, 'accio chega ao destino');
    assert(pos.y > 0.05 && pos.y < 0.25, `altura do accio: ${pos.y}`);
    await page.screenshot({ path: path.join(saida, 'vida-accio-boneco.png') });
    await esperar(4800);
    assert.equal((await posicao()).fase, 'flutuando', 'accio simples ainda flutua aos 5,8 s');
    await esperar(2600);
    pos = await posicao();
    assert.deepEqual(pos, { ...basePos, fase: null }, 'accio simples voltou à base');
    await page.evaluate(d => qa.boneco.emit('accio-puxada', { conjuracao: 'completa', destino: d }, true), destino);
    await esperar(5800);
    assert.equal((await posicao()).fase, 'flutuando', 'accio completo ainda flutua aos 5,8 s');
    proximo(await soma(), 0, 'accio não causa dano');
    // Derrubado durante o Accio: cai onde está e volta à base depois de se levantar.
    await page.evaluate(() => qa.boneco.emit('objeto-impacto', { objeto: 'barril', dano: 300, conjuracao: 'completa' }, true));
    await esperar(400);
    pos = await posicao();
    assert.equal(pos.fase, 'caido'); proximo(pos.z, -0.8, 'cai onde está');
    await esperar(5500);
    assert.deepEqual(await posicao(), { ...basePos, fase: null }, 'volta à base depois da queda');
    console.log('accio no boneco: ok');

    // 15. Objeto queimando que quebra: as chamas apagam na hora e não há novos pulsos.
    await reset();
    const quebra = await page.evaluate(async () => {
      const caixa = document.createElement('a-box');
      caixa.setAttribute('class', 'alvo-feitico');
      caixa.setAttribute('position', '1.5 0.3 -3');
      caixa.setAttribute('width', '0.4'); caixa.setAttribute('height', '0.4'); caixa.setAttribute('depth', '0.4');
      qa.scene.appendChild(caixa);
      await new Promise(r => setTimeout(r, 100));
      const pulsos = [];
      const fim = [];
      caixa.addEventListener('feitico-dano', e => pulsos.push(e.detail.dano));
      caixa.addEventListener('queimando-fim', e => fim.push(e.detail.motivo || null));
      caixa.setAttribute('queimando', '');
      caixa.components.queimando.acender('completa');
      await new Promise(r => setTimeout(r, 3300));
      caixa.emit('objeto-quebrado', { objeto: caixa }, true);
      const logo = { ativo: caixa.components.queimando.ativo, chamas: caixa.components.queimando.chamas.length };
      await new Promise(r => setTimeout(r, 3300));
      caixa.remove();
      return { pulsos, fim, logo };
    });
    console.log('queimadura no objeto que quebra', quebra);
    assert.deepEqual(quebra, { pulsos: [3], fim: ['quebrado'], logo: { ativo: false, chamas: 0 } });

    assert.deepEqual(erros, []);
    console.log('OK: todos os ensaios de vida e dano passaram.');
  } finally {
    await browser.close();
    servidor.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
