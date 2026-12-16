// Reações dos dois espantalhos inimigos, o do treino do Protego (#lancador-treino) e o da prova
// (#espantalho): para cada feitiço, disparo real até o modelo, reação visível e volta à pose da base,
// sem mexer no boneco de treino nem no outro espantalho. Cobre ainda: Accio pelo laço, caixote
// arremessado, colisão do jogador, ciclo de disparo durante Levioso e Accio, Estupefaça durante uma
// reação e restauração da pose na troca de rodada e no cancelamento da prova.
// Uso, a partir da raiz do repositório: node testes-locais/reacoes-espantalhos.cjs
// Com CAPTURAS=<pasta>, grava uma imagem por feitiço e espantalho.
const assert = require('node:assert/strict');
const ambiente = require('./ambiente.cjs');

ambiente.comNavegador(async (navegador, base) => {
  const page = await navegador.newPage({ viewport: { width: 640, height: 480 } });
  if (ambiente.pularTutorial) await page.addInitScript(ambiente.pularTutorial);
  page.setDefaultTimeout(30000);
  const erros = [];
  page.on('pageerror', e => erros.push(String(e.stack || e)));
  await page.goto(base);
  await page.waitForFunction(() => document.querySelector('a-scene')?.renderStarted &&
    ['#training-dummy', '#espantalho', '#lancador-treino', '#field-bounds', '#area-prova']
      .every(s => document.querySelector(s)?.getObject3D('mesh')), null, { timeout: 90000 });
  if (process.env.CAPTURAS) await page.addStyleTag({ content: 'body > :not(a-scene) { display: none !important; }' });

  await page.evaluate(() => {
    const scene = document.querySelector('a-scene');
    window.qa = { scene, n: 0, eventos: [] };
    for (const nome of ['feitico-acerto', 'boneco-reagiu', 'boneco-dano', 'boneco-derrubado', 'objeto-impacto',
      'projetil-lancado', 'jogador-atingido'])
      scene.addEventListener(nome, e => qa.eventos.push({ nome, id: e.target.id, feitico: e.detail?.feitico,
        atacante: e.detail?.atacante?.id }));
    qa.de = (nome, id) => qa.eventos.filter(e => e.nome === nome && (!id || e.id === id));
    qa.el = id => document.getElementById(id);
    qa.boneco = id => qa.el(id).components['alvo-boneco'];
    qa.pose = id => { const o = qa.el(id).object3D; return [...o.position.toArray(), o.rotation.x, o.rotation.y, o.rotation.z, ...o.scale.toArray()]; };
    // Desvio máximo da pose da base no período.
    qa.desvio = async (id, ms) => {
      const c = qa.boneco(id), o = c.el.object3D;
      let desvio = 0;
      for (const fim = performance.now() + ms; performance.now() < fim;) {
        await new Promise(r => requestAnimationFrame(r));
        desvio = Math.max(desvio, o.position.distanceTo(c.basePos), Math.abs(o.rotation.x - c.baseRot.x),
          Math.abs(o.rotation.z - c.baseRot.z), Math.abs(o.scale.x - 1));
      }
      return desvio;
    };
    qa.naBase = id => { const c = qa.boneco(id), o = c.el.object3D;
      return o.position.distanceTo(c.basePos) < 1e-6 && Math.abs(o.rotation.x - c.baseRot.x) < 1e-6 &&
        Math.abs(o.rotation.y - c.baseRot.y) < 1e-6 && Math.abs(o.rotation.z - c.baseRot.z) < 1e-6 && o.scale.x === 1; };
    // Câmera a 3,2 m da frente do espantalho.
    qa.diante = id => {
      const b = qa.boneco(id), yaw = b.baseRot.y;
      const rig = qa.el('player-rig').object3D;
      rig.position.set(b.basePos.x + Math.sin(yaw) * 3.2, 0, b.basePos.z + Math.cos(yaw) * 3.2);
      rig.rotation.set(0, yaw, 0);
    };
    qa.disparar = (id, feitico, laco = false) => {
      const o = qa.el(id).object3D;
      const origem = qa.el('head').object3D.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, -0.2, 0));
      const alvo = o.getWorldPosition(new THREE.Vector3()).setY(1.2);
      const direcao = alvo.sub(origem).normalize();
      scene.emit('feitico-disparado', { feitico, disparo: `qa-${++qa.n}`, origem: { ...origem }, direcao: { ...direcao }, laco }, false);
    };
  });
  const pausa = ms => page.waitForTimeout(ms);
  const capturar = async nome => {
    if (process.env.CAPTURAS) await page.screenshot({ path: `${process.env.CAPTURAS}/${nome}.png` });
  };

  const ESPANTALHOS = ['lancador-treino', 'espantalho'];
  // Sinal visual próprio do feitiço, no instante da reação: o desenho procedural ou a peça do modelo de
  // efeito (GLB) em cena no boneco. As funções vão como texto para a página: cada uma é completa.
  const marcas = {
    levioso: c => c.leviosoAuraGroup.visible,
    crucio: c => c.crucioAuraGroup.visible || c.efeitosModelo.some(i => i.feitico === 'crucio' && i.peca === 'marca' && i.raiz.parent),
    bombarda: c => c.activeBursts.length > 0,
    confringo: c => (c.activeBursts.length > 0 || c.efeitosModelo.some(i => i.feitico === 'confringo' && i.peca === 'impacto' && i.raiz.parent)) &&
      c.el.components.queimando?.ativo === true,
    diffindo: c => c.rasgos.length > 0 || c.efeitosModelo.some(i => i.feitico === 'diffindo' && i.peca === 'marca' && i.raiz.parent),
    glacius: c => c.geloGroup.visible,
    expelliarmus: c => c.expelliarmusState !== null && c.propWandGroup.visible && c.varinhaModelo.length === 2 &&
      c.varinhaModelo.every(m => !m.visible),
    depulso: c => c.empurraoState !== null
  };

  for (const id of ESPANTALHOS) {
    const outro = ESPANTALHOS.find(x => x !== id);
    await page.evaluate(id => qa.diante(id), id);
    await pausa(300);
    await capturar(`${id}-0-base`);
    for (const [feitico, marca] of Object.entries(marcas)) {
      const antes = await page.evaluate(o => { qa.eventos.length = 0; return [qa.pose('training-dummy'), qa.pose(o)]; }, outro);
      await page.evaluate(([id, f]) => qa.disparar(id, f), [id, feitico]);
      await page.waitForFunction(([id, f]) => qa.de('boneco-reagiu', id).some(e => e.feitico === f), [id, feitico]);
      const r = await page.evaluate(async ([id, f, fonte]) => {
        const sinal = (0, eval)(fonte)(qa.boneco(id));
        return { sinal, desvio: await qa.desvio(id, f === 'glacius' ? 100 : 320) };
      }, [id, feitico, `(${marca})`]);
      await capturar(`${id}-${feitico}`);
      assert.ok(r.sinal, `${feitico} em ${id}: sem o sinal visual`);
      if (feitico !== 'glacius') assert.ok(r.desvio > 0.01, `${feitico} em ${id}: pose parada (${r.desvio})`);
      const depois = await page.evaluate(o => [qa.pose('training-dummy'), qa.pose(o)], outro);
      assert.deepEqual(depois, antes, `${feitico} em ${id} mexeu em outro boneco`);
      assert.equal(await page.evaluate(x => qa.de('boneco-reagiu').filter(e => e.id !== x).length, id), 0);
      // Fim da reação: pose exata da base e varinha na mão.
      await page.evaluate(id => { const c = qa.boneco(id);
        if (c.crucioState) c.crucioState.residualDuration = Math.min(c.crucioState.residualDuration, 0.2); }, id);
      await page.waitForFunction(id => qa.naBase(id) && !qa.boneco(id).expelliarmusState && !qa.boneco(id).congeladoState &&
        !qa.boneco(id).leviosoState && !qa.boneco(id).crucioState, id, { timeout: 12000 });
      assert.ok(await page.evaluate(id => { const c = qa.boneco(id);
        return !c.propWandGroup.visible && c.varinhaModelo.every(m => m.visible); }, id), `varinha de ${id} na mão`);
    }
    assert.equal(await page.evaluate(id => qa.boneco(id).barra, id), undefined, 'sem barra de vida');

    // Accio pelo laço: vem até o jogador e volta à base.
    await page.evaluate(id => { qa.eventos.length = 0; qa.disparar(id, 'accio', true); }, id);
    await page.waitForFunction(id => qa.boneco(id).accioState?.fase === 'flutuando', id);
    await pausa(150);
    await capturar(`${id}-accio`);
    const distancia = await page.evaluate(id => { const a = qa.el('head').object3D.getWorldPosition(new THREE.Vector3());
      const p = qa.el(id).object3D.position; return Math.hypot(a.x - p.x, a.z - p.z); }, id);
    assert.ok(distancia > 1.4 && distancia < 2.1, `Accio em ${id} a ${distancia} m`);
    await page.waitForFunction(id => !qa.boneco(id).accioState && qa.naBase(id), id, { timeout: 12000 });

    // Caixote arremessado: quebra e o espantalho reage.
    const impacto = await page.evaluate(async id => {
      qa.eventos.length = 0;
      const caixa = [...document.querySelectorAll('.objeto-lancavel')].map(e => e.components['objeto-lancavel'])
        .find(o => o.tipo === 'caixote' && !o.quebrado);
      const b = qa.boneco(id), yaw = b.baseRot.y, p = caixa.el.object3D.position;
      p.set(b.basePos.x + Math.sin(yaw) * 2, 0.9, b.basePos.z + Math.cos(yaw) * 2);
      caixa.arremessar({ x: -Math.sin(yaw) * 6, y: 1, z: -Math.cos(yaw) * 6 }, { conjuracao: 'simples' });
      const desvio = await qa.desvio(id, 900);
      return { quebrou: caixa.quebrado, n: qa.de('objeto-impacto', id).length, desvio };
    }, id);
    assert.ok(impacto.quebrou && impacto.n === 1 && impacto.desvio > 0.01, `caixote em ${id}: ${JSON.stringify(impacto)}`);
    await page.waitForFunction(id => qa.naBase(id), id);

    // O jogador não atravessa: andar em frente para na borda de 0,65 m.
    await page.keyboard.down('w');
    await pausa(3600);
    await page.keyboard.up('w');
    const perto = await page.evaluate(id => { const a = qa.el('head').object3D.getWorldPosition(new THREE.Vector3());
      const p = qa.boneco(id).basePos; return Math.hypot(a.x - p.x, a.z - p.z); }, id);
    assert.ok(perto >= 0.649 && perto < 1.2, `jogador a ${perto} m de ${id}`);
    console.log(`reações ok: ${id}`);
  }

  // Dano sem vida: muitos golpes não derrubam o espantalho.
  const golpes = await page.evaluate(() => { qa.eventos.length = 0;
    for (let i = 0; i < 12; i++) qa.el('espantalho').emit('feitico-acerto', { feitico: 'diffindo', conjuracao: 'completa' }, true);
    return { caiu: qa.de('boneco-derrubado').length, dano: qa.de('boneco-dano').length, vida: qa.boneco('espantalho').vida }; });
  assert.deepEqual(golpes, { caiu: 0, dano: 12, vida: 250 });

  // Treino do Protego: o ciclo de aviso e disparo continua durante Levioso e Accio, e o tiro acerta.
  await page.evaluate(() => { const rig = qa.el('player-rig').object3D; rig.position.set(4, 0, 0.5); rig.rotation.set(0, -0.2, 0); });
  for (const reacao of ['levioso', 'accio']) {
    await page.evaluate(r => {
      qa.eventos.length = 0;
      const el = qa.el('lancador-treino');
      if (r === 'levioso') el.emit('feitico-acerto', { feitico: 'levioso', conjuracao: 'completa' }, true);
      else el.emit('accio-puxada', { conjuracao: 'simples', destino: { x: 4.3, y: 1.25, z: -1.3 } }, true);
    }, reacao);
    await page.waitForFunction(() => { const c = qa.el('lancador-treino').components['lancador-treino'];
      return c.energia.visible && c.energia.scale.x > 0.6; });
    assert.equal(await page.evaluate(() => qa.naBase('lancador-treino')), false, `${reacao} em andamento no aviso`);
    await capturar(`lancador-treino-aviso-${reacao}`);
    await page.waitForFunction(() => qa.eventos.some(e => e.nome === 'jogador-atingido' && e.atacante === 'lancador-treino'), null, { timeout: 8000 });
    await page.waitForFunction(() => qa.naBase('lancador-treino'), null, { timeout: 10000 });
  }
  // Estupefaça durante o Levioso: atordoa, não dispara, e depois recupera cor e pose.
  const atordoado = await page.evaluate(async () => {
    const el = qa.el('lancador-treino'), c = el.components['lancador-treino'];
    el.emit('feitico-acerto', { feitico: 'levioso' }, true);
    el.emit('atordoado', { duracao: 3 }, false);
    await new Promise(r => setTimeout(r, 700));
    qa.eventos.length = 0;
    const r = { parado: c.atordoado(), cinza: c.materiais.some(m => !m.material.color.equals(m.cor)), alto: el.object3D.position.y };
    await new Promise(r => setTimeout(r, 1200));
    return { ...r, disparos: qa.de('projetil-lancado').length };
  });
  assert.ok(atordoado.parado && atordoado.cinza && atordoado.alto > 0.8 && atordoado.disparos === 0, JSON.stringify(atordoado));
  await capturar('lancador-treino-atordoado');
  await page.waitForFunction(() => { const c = qa.el('lancador-treino').components['lancador-treino'];
    return !c.atordoado() && qa.naBase('lancador-treino') && c.modelo.rotation.x === 0 && c.materiais.every(m => m.material.color.equals(m.cor)); },
  null, { timeout: 8000 });

  // Prova: a reação em andamento termina na troca de rodada e no cancelamento, com a pose restaurada.
  const prova = await page.evaluate(async () => {
    const rig = qa.el('player-rig').object3D;
    rig.position.set(0, 0, 11.5); rig.rotation.set(0, Math.PI, 0);
    const p = qa.scene.components['prova-combos'], c = qa.boneco('espantalho'), el = qa.el('espantalho');
    const quadros = async n => { while (n--) await new Promise(r => requestAnimationFrame(r)); };
    const limpo = () => !c.leviosoState && !c.crucioState && !c.accioState && !c.congeladoState && !c.recuoState &&
      !c.empurraoState && !c.expelliarmusState && !c.rasgos.length && !c.geloGroup.visible && !c.crucioAuraGroup.visible &&
      !c.crucioModelo && !c.efeitosModelo.some(i => i.raiz.parent === c.attachedFxGroup) &&
      !c.leviosoAuraGroup.visible && !c.el.components.queimando?.ativo && c.varinhaModelo.every(m => m.visible);
    p.iniciar([['crucio', 'confringo'], ['levioso', 'bombarda', 'diffindo'], ['confringo', 'expelliarmus', 'crucio', 'accio']]);
    await quadros(2);
    for (const f of ['levioso', 'glacius', 'diffindo', 'expelliarmus', 'crucio']) el.emit('feitico-acerto', { feitico: f }, true);
    await quadros(8);
    const reagindo = !limpo();
    const r = { reagindo };
    qa.disparar('espantalho', 'crucio');
    for (let i = 0; i < 300 && p.passo < 2; i++) await quadros(1);
    c.descongelar(); c.resetDummyImmediate();
    qa.disparar('espantalho', 'confringo');
    for (let i = 0; i < 1500 && p.rodada < 2; i++) await quadros(1);
    r.rodada = p.rodada;
    await quadros(1);
    r.trocou = limpo();
    r.longe = c.basePos.z;
    await new Promise(s => setTimeout(s, 1500));
    r.noLugar = qa.naBase('espantalho') && Math.abs(el.object3D.position.z - 19) < 1e-6;
    r.sobras = qa.scene.object3D.children.some(o => c.activeBursts.includes(o));
    el.emit('feitico-acerto', { feitico: 'levioso' }, true);
    el.emit('feitico-acerto', { feitico: 'crucio' }, true);
    await quadros(10);
    p.cancelar();
    await quadros(2);
    r.cancelado = limpo();
    await new Promise(s => setTimeout(s, 800));
    r.inicio = qa.naBase('espantalho') && el.object3D.position.z === 15.5;
    return r;
  });
  assert.deepEqual(prova, { reagindo: true, rodada: 2, trocou: true, longe: 19, noLugar: true, sobras: false, cancelado: true, inicio: true });

  // Espantalho erguido pelo Levioso continua atingível onde está: mirando nele, o passo da prova conclui.
  const erguido = await page.evaluate(async () => {
    const p = qa.scene.components['prova-combos'], el = qa.el('espantalho');
    p.iniciar([['levioso', 'bombarda'], ['levioso', 'bombarda', 'diffindo'], ['confringo', 'expelliarmus', 'crucio', 'accio']]);
    qa.disparar('espantalho', 'levioso');
    while (p.passo < 2) await new Promise(r => requestAnimationFrame(r));
    await new Promise(r => setTimeout(r, 800));
    const alto = el.object3D.position.y;
    const origem = qa.el('head').object3D.getWorldPosition(new THREE.Vector3());
    const direcao = el.object3D.localToWorld(new THREE.Vector3(0, 1.2, 0)).sub(origem).normalize();
    qa.scene.emit('feitico-disparado', { feitico: 'bombarda', disparo: 'qa-erguido', origem: { ...origem }, direcao: { ...direcao } }, false);
    for (let i = 0; i < 1500 && p.rodada < 2; i++) await new Promise(r => requestAnimationFrame(r));
    const r = { alto, rodada: p.rodada, y: el.object3D.position.y };
    p.cancelar();
    return r;
  });
  assert.ok(erguido.alto > 1 && erguido.rodada === 2 && erguido.y < 0.01, JSON.stringify(erguido));

  assert.deepEqual(erros, []);
  console.log('reacoes-espantalhos: ok (9 feitiços e caixote nos dois, colisão, ciclo do Protego, Estupefaça, rodada e cancelamento)');
}).catch(erro => {
  console.error(erro);
  process.exit(1);
});
