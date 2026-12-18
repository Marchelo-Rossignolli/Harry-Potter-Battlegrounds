// Ensaio da queimadura do Confringo ao fim da prova de combos: um Confringo completo no espantalho da
// prova não pode deixar fogo aceso depois do fim, do cancelamento, do "jogar de novo" nem da troca de
// rodada; fora da prova, a queimadura de qualquer alvo se apaga sozinha no tempo do GDD.
// "Fogo aceso" é qualquer malha ou sprite visível sob um grupo `queimando` (procedural ou modelo do Confringo,
// inclusive o da A1), o componente `queimando` ativo ou um laço de som de fogo do som-alvos.
// Uso, a partir da raiz da worktree: node testes-locais/prova-queimadura.cjs
const assert = require('node:assert/strict');
const { comNavegador } = require('./ambiente.cjs');

comNavegador(async (navegador, base) => {
  const page = await navegador.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(30000);
  const erros = [];
  page.on('pageerror', e => erros.push(String(e)));
  await page.goto(base);
  await page.waitForFunction(() => document.querySelector('a-scene')?.renderStarted &&
    document.querySelector('a-scene').components['prova-combos'] &&
    document.querySelector('#espantalho')?.getObject3D('mesh'), null, { timeout: 90000 });

  await page.evaluate(() => {
    const scene = document.querySelector('a-scene');
    const prova = scene.components['prova-combos'];
    const espantalho = document.querySelector('#espantalho');
    const rig = document.querySelector('#player-rig');
    scene.components['tutorial-pratico']?.pular?.();
    window.qa = { scene, prova, espantalho, rig, proximo: 1 };
    qa.posicionar = (x, z) => { rig.object3D.position.set(x, 0, z); rig.object3D.rotation.set(0, Math.PI, 0); };
    qa.cabeca = () => document.querySelector('#head').object3D.getWorldPosition(new THREE.Vector3());
    qa.peito = el => el.object3D.getWorldPosition(new THREE.Vector3()).setY(1.2);
    qa.disparar = (feitico, alvoEl, completa = true) => {
      const origem = qa.cabeca().add(new THREE.Vector3(0.15, -0.35, 0.3));
      const direcao = qa.peito(alvoEl).sub(origem).normalize();
      if (completa) scene.emit('feitico-voz', { feitico, confirmado: true, depoisDoDisparo: false }, false);
      scene.emit('feitico-disparado', { feitico, disparo: `q-${qa.proximo++}`, origem: { ...origem },
        direcao: { ...direcao }, laco: false }, false);
    };
    // Fogo visível em qualquer lugar da cena, mais o estado de cada componente `queimando`.
    qa.fogo = () => {
      let malhas = 0;
      scene.object3D.traverse(o => {
        if (o.name !== 'queimando') return;
        let visivel = true;
        for (let p = o; p; p = p.parent) if (!p.visible) visivel = false;
        if (!visivel) return;
        o.traverse(m => { if ((m.isMesh || m.isSprite) && m.visible) malhas += 1; });
      });
      const ativos = [...document.querySelectorAll('[queimando]')]
        .filter(el => el.components.queimando?.ativo || el.components.queimando?.apagando).map(el => el.id || el.className);
      const sons = (scene.components['som-alvos']?.fogos?.size || 0) + qa.abertos.size;
      return { malhas, ativos, sons };
    };
    qa.queimando = el => Boolean(el.components.queimando?.ativo);
    // Fogo aberto: `queimando-inicio` sem o `queimando-fim` correspondente. É o que mantém o laço de som
    // do som-alvos (no navegador sem áudio, o laço nem é criado, então a contagem vem dos eventos).
    qa.abertos = new Set();
    scene.addEventListener('queimando-inicio', e => qa.abertos.add(e.target), true);
    scene.addEventListener('queimando-fim', e => qa.abertos.delete(e.target), true);
    qa.modelo = () => qa.espantalho.components.queimando?.chamas?.some(c => c.modelo) || false;
  });

  const limpo = { malhas: 0, ativos: [], sons: 0 };
  // Espera até `ms` o fogo apagar; devolve o último estado.
  const esperarApagar = async (ms, rotulo) => {
    try {
      await page.waitForFunction(() => {
        const f = qa.fogo();
        return !f.malhas && !f.ativos.length && !f.sons;
      }, null, { timeout: ms });
    } catch (e) { /* a asserção abaixo mostra o estado */ }
    assert.deepEqual(await page.evaluate(() => qa.fogo()), limpo, rotulo);
  };
  const acenderNoEspantalho = async () => {
    await page.evaluate(() => qa.disparar('confringo', qa.espantalho));
    await page.waitForFunction(() => qa.queimando(qa.espantalho), null, { timeout: 5000 });
    usouModelo ||= await page.evaluate(() => qa.modelo());
  };
  let usouModelo = false;
  const naArea = () => page.evaluate(() => qa.posicionar(0, qa.prova.data.marca.z + 0.1));

  // 1. Fim da prova: o último acerto é um Confringo completo.
  await naArea();
  await page.evaluate(() => qa.prova.iniciar([['confringo']]));
  await acenderNoEspantalho();
  await page.waitForFunction(() => qa.prova.estado === 'resultado', null, { timeout: 8000 });
  await esperarApagar(3000, 'fim da prova');

  // 2. Troca de rodada: o espantalho muda de lugar e o fogo não vai junto nem fica no lugar antigo.
  await page.evaluate(() => qa.prova.iniciar([['confringo'], ['bombarda']]));
  await acenderNoEspantalho();
  await page.waitForFunction(() => qa.prova.rodada === 2 && !qa.prova.pausa, null, { timeout: 8000 });
  await esperarApagar(3000, 'troca de rodada');

  // 3. Cancelamento no meio da queimadura (Confringo completo em passo que não fecha a rodada).
  await page.evaluate(() => qa.prova.cancelar());
  await page.evaluate(() => qa.prova.iniciar([['confringo', 'bombarda']]));
  await acenderNoEspantalho();
  await page.evaluate(() => qa.prova.cancelar());
  await esperarApagar(3000, 'cancelamento');

  // 4. "Jogar de novo" durante a queimadura do resultado.
  await page.evaluate(() => qa.prova.iniciar([['confringo', 'bombarda']]));
  await acenderNoEspantalho();
  await page.evaluate(() => { qa.prova.estado = 'resultado'; qa.scene.emit('prova-jogar-de-novo', {}, false); });
  await esperarApagar(3000, 'jogar de novo');
  await page.evaluate(() => qa.prova.cancelar());

  // 5. Fora da prova: alvos do pátio apagam sozinhos (completa: 9 s), sem fogo nem som sobrando.
  const alvos = await page.evaluate(() => [...document.querySelectorAll('[alvo-boneco]')]
    .filter(el => el !== qa.espantalho && el.object3D.visible).map(el => el.id).filter(Boolean));
  assert.ok(alvos.length >= 1, 'nenhum alvo fora da prova');
  await page.evaluate(() => qa.posicionar(0, 0));
  for (const id of alvos) {
    await page.evaluate(id => qa.disparar('confringo', document.getElementById(id)), id);
    const acendeu = await page.waitForFunction(id => qa.queimando(document.getElementById(id)), id,
      { timeout: 5000 }).then(() => true, () => false);
    if (!acendeu) continue; // alvo fora da linha de tiro do ponto de ensaio
    await esperarApagar(9000 + 3000, `alvo ${id} fora da prova`);
  }

  assert.deepEqual(erros, []);
  console.log(`chamas pelo modelo do Confringo: ${usouModelo ? 'sim' : 'não (procedurais)'}`);
  console.log('prova-queimadura: ok (fim, troca de rodada, cancelamento, jogar de novo e alvos fora da prova)');
}).catch(erro => {
  console.error(erro);
  process.exit(1);
});
