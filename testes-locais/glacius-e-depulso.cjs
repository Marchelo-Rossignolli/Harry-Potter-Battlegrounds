// Ensaio das reações provisórias de Glacius e Depulso no caixote e no boneco.
// 1. Promoção tardia do Glacius: a voz confirmada depois do acerto simples, com o ID do mesmo
//    disparo, leva o gelo a 5 s contados do impacto; um ID diferente não promove.
// 2. Combo Glacius → Depulso: o Depulso quebra o gelo na hora (evento de descongelamento) e
//    empurra o alvo imediatamente; no boneco, encerra o gelo e aplica o empurrão.
// 3. Disparo real pela cena: Glacius e Depulso partem da varinha e reagem no boneco.
// Uso, a partir da raiz do repositório: node testes-locais/glacius-e-depulso.cjs
const assert = require('node:assert/strict');
const { comNavegador } = require('./ambiente.cjs');

comNavegador(async (navegador, base) => {
  const page = await navegador.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(30000);
  const erros = [];
  page.on('pageerror', e => erros.push(String(e)));
  await page.goto(base);
  await page.waitForFunction(() => document.querySelector('a-scene')?.renderStarted &&
    document.querySelector('#training-dummy').getObject3D('mesh') &&
    [...document.querySelectorAll('[objeto-lancavel]')].every(el => el.components['objeto-lancavel']));
  const esperar = ms => page.waitForTimeout(ms);

  await page.evaluate(() => {
    const scene = document.querySelector('a-scene');
    const boneco = document.querySelector('#training-dummy');
    const caixote = [...document.querySelectorAll('[objeto-lancavel]')]
      .find(el => el.components['objeto-lancavel'].tipo === 'caixote');
    window.qa = { scene, boneco, caixote, eventos: [] };
    for (const nome of ['objeto-congelado', 'objeto-descongelado', 'boneco-congelado', 'boneco-descongelado', 'boneco-reagiu']) {
      scene.addEventListener(nome, e => qa.eventos.push({ nome, feitico: e.detail?.feitico ?? null, t: performance.now() }));
    }
    qa.acertar = (el, feitico, conjuracao, disparo) => el.emit('feitico-acerto', {
      feitico, conjuracao, disparo, ponto: { x: 0, y: 1, z: -4 }, direcao: { x: 0, y: 0, z: -1 }
    }, true);
    qa.promover = (feitico, disparo) =>
      scene.emit('feitico-conjuracao', { feitico, tipo: 'completa', fator: 1, momento: 'voz', disparo }, false);
    qa.obj = () => qa.caixote.components['objeto-lancavel'];
    qa.alvo = () => qa.boneco.components['alvo-boneco'];
    qa.limpar = () => {
      qa.obj().descongelar();
      qa.alvo().resetDummyImmediate();
      qa.eventos.length = 0;
    };
  });

  // 1a. Caixote: ID diferente não promove; o gelo segue com 3 s.
  const semPromocao = await page.evaluate(async () => {
    qa.limpar();
    const inicio = performance.now();
    qa.acertar(qa.caixote, 'glacius', 'simples', 9101);
    await new Promise(r => setTimeout(r, 800));
    qa.promover('glacius', 9999);
    return qa.obj().congeladoAte - inicio;
  });
  assert(Math.abs(semPromocao - 3000) < 60, `caixote com outro ID: gelo de ${semPromocao} ms, esperado 3000`);

  // 1b. Caixote: o mesmo ID promove e o gelo vai a 5 s contados do impacto.
  const promovido = await page.evaluate(async () => {
    qa.limpar();
    const inicio = performance.now();
    qa.acertar(qa.caixote, 'glacius', 'simples', 9102);
    await new Promise(r => setTimeout(r, 1000));
    qa.promover('glacius', 9102);
    return qa.obj().congeladoAte - inicio;
  });
  assert(Math.abs(promovido - 5000) < 60, `caixote promovido: gelo de ${promovido} ms, esperado 5000 desde o impacto`);
  await esperar(3300);
  assert(await page.evaluate(() => qa.obj().congeladoAte > 0), 'caixote promovido ainda congelado depois de 3 s');
  console.log('promoção do Glacius no caixote: ok');

  // 1c. Boneco: o mesmo ID promove; restam 5 s menos o tempo desde o impacto.
  const boneco = await page.evaluate(async () => {
    qa.limpar();
    qa.acertar(qa.boneco, 'glacius', 'simples', 9201);
    await new Promise(r => setTimeout(r, 1000));
    const antes = qa.alvo().congeladoState.restante;
    qa.promover('glacius', 9299);
    const outroId = qa.alvo().congeladoState.restante;
    qa.promover('glacius', 9201);
    return { antes, outroId, depois: qa.alvo().congeladoState.restante };
  });
  assert(Math.abs(boneco.antes - 2) < 0.15, `boneco antes da voz: ${boneco.antes} s, esperado ~2`);
  assert(Math.abs(boneco.outroId - boneco.antes) < 0.05, 'boneco: outro ID não promove');
  assert(Math.abs(boneco.depois - 4) < 0.15, `boneco promovido: ${boneco.depois} s, esperado ~4 (5 s desde o impacto)`);
  console.log('promoção do Glacius no boneco: ok');

  // 2a. Caixote congelado + Depulso: o gelo quebra na hora e o caixote sai imediatamente.
  const combo = await page.evaluate(async () => {
    qa.limpar();
    qa.acertar(qa.caixote, 'glacius', 'simples', 9301);
    await new Promise(r => setTimeout(r, 300));
    const z0 = qa.caixote.object3D.position.z;
    qa.eventos.length = 0;
    qa.acertar(qa.caixote, 'depulso', 'simples', 9302);
    const congeladoAte = qa.obj().congeladoAte;
    const vz = qa.obj().velocidade.z;
    const descongelou = qa.eventos.some(e => e.nome === 'objeto-descongelado');
    await new Promise(r => setTimeout(r, 300));
    return { congeladoAte, vz, descongelou, dz: qa.caixote.object3D.position.z - z0 };
  });
  assert.equal(combo.congeladoAte, 0, 'Depulso encerra o gelo do caixote');
  assert(combo.descongelou, 'Depulso emite objeto-descongelado');
  assert(combo.vz < -4, `impulso do Depulso: ${combo.vz} m/s`);
  assert(combo.dz < -0.5, `caixote deslocado ${combo.dz} m em 0,3 s`);
  console.log('Glacius → Depulso no caixote: ok', combo);

  // 2b. Boneco congelado + Depulso: o gelo termina e o empurrão começa.
  const comboBoneco = await page.evaluate(async () => {
    qa.limpar();
    qa.acertar(qa.boneco, 'glacius', 'completa', 9401);
    await new Promise(r => setTimeout(r, 300));
    qa.eventos.length = 0;
    qa.acertar(qa.boneco, 'depulso', 'simples', 9402);
    return {
      congelado: Boolean(qa.alvo().congeladoState),
      gelo: qa.alvo().geloGroup.visible,
      descongelou: qa.eventos.some(e => e.nome === 'boneco-descongelado'),
      empurrao: Boolean(qa.alvo().empurraoState)
    };
  });
  assert.deepEqual(comboBoneco, { congelado: false, gelo: false, descongelou: true, empurrao: true });
  console.log('Glacius → Depulso no boneco: ok');

  // 3. Disparo real pela cena, mirando o boneco.
  for (const [feitico, evento] of [['glacius', 'boneco-congelado'], ['depulso', 'boneco-reagiu']]) {
    await page.evaluate(feitico => {
      qa.limpar();
      qa.scene.emit('feitico-disparado', {
        feitico, disparo: 9500 + feitico.length, origem: { x: 0, y: 1.3, z: -1 }, direcao: { x: 0, y: -0.07, z: -1 }
      }, false);
    }, feitico);
    await esperar(1300);
    const ok = await page.evaluate(([evento, feitico]) =>
      qa.eventos.some(e => e.nome === evento && (evento !== 'boneco-reagiu' || e.feitico === feitico)), [evento, feitico]);
    assert(ok, `${feitico} disparado atinge o boneco (${evento})`);
  }
  console.log('disparo de Glacius e Depulso até o boneco: ok');

  assert.deepEqual(erros, [], 'sem erros de página');
  console.log('Aprovado: Glacius e Depulso.');
}).catch(erro => {
  console.error(erro);
  process.exitCode = 1;
});
