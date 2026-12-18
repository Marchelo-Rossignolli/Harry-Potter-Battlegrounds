// Ensaio da prova de combos contra o espantalho inimigo, pelo fluxo real dos feitiços: cada
// disparo é um `feitico-disparado` com origem e direção, voa pelo efeitos-feiticos e acerta (ou não)
// o espantalho; Accio e Wingardium passam pelo laço (puxada automática no computador e arremesso
// do objeto com velocidade calculada). Cobre: início pela marca, rodadas de 2, 3 e 4 feitiços sem
// repetição, gesto não reconhecido, feitiço errado, erro de mira, acerto simples e completo, as
// posições perto (4 m) e longe (7,5 m), cancelamento ao sair da área, limites da locomoção na ponte
// e na área, cinco provas seguidas pelo "jogar de novo" do placar, dois disparos certos no mesmo passo
// antes do impacto (ambos contam como tentativa; o segundo não conclui o passo seguinte) e cancelamento
// logo após a troca de rodada seguido de reinício (a prova nova começa na rodada 1).
// Uso, a partir da raiz do repositório: node testes-locais/prova-combos.cjs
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
    document.querySelector('#espantalho')?.getObject3D('mesh') &&
    document.querySelector('#field-bounds')?.getObject3D('mesh'), null, { timeout: 90000 });

  await page.evaluate(() => {
    const scene = document.querySelector('a-scene');
    const prova = scene.components['prova-combos'];
    const espantalho = document.querySelector('#espantalho');
    const rig = document.querySelector('#player-rig');
    const LACO = new Set(['wingardium-leviosa', 'accio']);
    window.qa = { scene, prova, espantalho, rig, tentativas: [], eventos: [], proximo: 1 };
    scene.addEventListener('prova-tentativa', e => qa.tentativas.push(e.detail));
    qa.fases = [];
    scene.addEventListener('prova-estado', e => {
      if (qa.fases[qa.fases.length - 1] !== e.detail.fase) qa.fases.push(e.detail.fase);
    });
    qa.travas = () => rig.components['locomocao-jogador'].travas ? [...rig.components['locomocao-jogador'].travas.keys()] : [];
    for (const nome of ['prova-iniciada', 'prova-rodada-iniciada', 'prova-rodada-concluida', 'prova-concluida',
      'prova-cancelada', 'prova-contagem']) scene.addEventListener(nome, e => qa.eventos.push({ nome, ...e.detail }));
    // A contagem da prova fica em pontuacao-prova (a tela de resultado só mostra `prova-pontuacao`).
    qa.placar = () => scene.components['pontuacao-prova']?.estado() || null;
    qa.limpar = () => { qa.tentativas.length = 0; qa.eventos.length = 0; };
    qa.posicionar = (x, z) => { rig.object3D.position.set(x, 0, z); rig.object3D.rotation.set(0, Math.PI, 0); };
    qa.cabeca = () => document.querySelector('#head').object3D.getWorldPosition(new THREE.Vector3());
    qa.peitoEspantalho = () => espantalho.object3D.getWorldPosition(new THREE.Vector3()).setY(1.2);
    qa.distanciaMarca = () => {
      const m = prova.data.marca;
      const p = espantalho.object3D.position;
      return Math.hypot(p.x - m.x, p.z - m.z);
    };
    // Disparo pelo contrato do traçado: voz antes do disparo faz a conjuração completa.
    qa.disparar = (feitico, alvo, completa = false) => {
      const origem = qa.cabeca().add(new THREE.Vector3(0.15, -0.35, 0.3));
      const direcao = alvo.clone().sub(origem).normalize();
      if (completa) scene.emit('feitico-voz', { feitico, confirmado: true, depoisDoDisparo: false }, false);
      const disparo = qa.proximo++;
      scene.emit('feitico-disparado', { feitico, disparo, origem: { ...origem }, direcao: { ...direcao },
        laco: LACO.has(feitico) }, false);
      return disparo;
    };
    qa.objetoLivre = () => [...document.querySelectorAll('#objetos-prova .objeto-lancavel')]
      .map(el => el.components['objeto-lancavel']).find(o => o && !o.quebrado && o.estado === 'livre' && !o.pesado);
    // Wingardium: laça um objeto da marca e, já levitando, o arremessa no peito do espantalho.
    qa.wingardium = async (completa = false) => {
      // O sorteio pode pedir Wingardium com os quatro objetos quebrados: eles voltam em 10 s.
      const limite = performance.now() + 14000;
      while (!qa.objetoLivre() && performance.now() < limite) await new Promise(r => setTimeout(r, 100));
      const objeto = qa.objetoLivre();
      const disparo = qa.disparar('wingardium-leviosa', objeto.centro(new THREE.Vector3()), completa);
      await new Promise(r => setTimeout(r, 700));
      const de = objeto.centro(new THREE.Vector3());
      const para = qa.peitoEspantalho();
      const t = 0.55;
      const v = para.sub(de).divideScalar(t);
      v.y += 0.5 * 9.81 * t;
      const ganho = completa ? 1.8 : 1.5;
      v.divideScalar(ganho);
      scene.emit('feitico-solto', { feitico: 'wingardium-leviosa', velocidade: { x: v.x, y: v.y, z: v.z } }, false);
      return disparo;
    };
    // Espera o espantalho voltar ao posto depois de um Levioso ou Accio (a mira dos ensaios é fixa no peito).
    qa.noPosto = async () => {
      const alvo = espantalho.components['alvo-boneco'];
      const limite = performance.now() + 10000;
      while (alvo && espantalho.object3D.position.distanceTo(alvo.basePos) > 0.05 && performance.now() < limite) {
        await new Promise(r => setTimeout(r, 50));
      }
    };
    qa.acertar = async (feitico, completa = false) => {
      await qa.noPosto();
      if (feitico === 'wingardium-leviosa') return qa.wingardium(completa);
      return qa.disparar(feitico, qa.peitoEspantalho(), completa);
    };
  });

  const esperarTentativas = n => page.waitForFunction(k => qa.tentativas.length >= k, n, { timeout: 15000 });
  const ultima = () => page.evaluate(() => qa.tentativas.at(-1));
  const estado = () => page.evaluate(() => ({ estado: qa.prova.estado, rodada: qa.prova.rodada, passo: qa.prova.passo,
    pedido: qa.prova.pedido(), posicao: qa.prova.posicao }));
  // Intervalo em que o espantalho mostra a reação antes de trocar de lugar.
  const foraDaPausa = () => page.waitForFunction(() => !qa.prova.pausa);
  const proximoA = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: esperado ${b}, obtido ${a}`);

  // 0. Objetos do Wingardium da prova: quatro, junto à marca, dentro da área e com o contrato completo.
  const objetosProva = await page.evaluate(() => Array.from(document.querySelectorAll('#objetos-prova .objeto-lancavel'), el => {
    const c = el.components['objeto-lancavel'];
    const p = el.object3D.position;
    return { tipo: c?.tipo, estado: c?.estado, malha: Boolean(el.getObject3D('mesh')), x: p.x, z: p.z,
      classes: el.classList.contains('alvo-feitico') && el.classList.contains('obstaculo-feitico') };
  }));
  assert.equal(objetosProva.length, 4);
  for (const o of objetosProva) {
    assert.ok(o.malha && o.classes && o.estado === 'livre', JSON.stringify(o));
    assert.ok(Math.abs(o.x) <= 3 && o.z >= 10.7 && o.z <= 13.5, `objeto fora da área da marca: ${JSON.stringify(o)}`);
  }

  // 0b. Modelo da área carregado e travessia a pé do pátio até a área, pela ponte.
  await page.waitForFunction(() => document.querySelector('#area-prova')?.getObject3D('mesh'));
  // Portão: fechado no tutorial, barra o andar e o Aparato; abre ao pular ou concluir.
  await page.evaluate(() => {
    qa.portao = document.querySelector('[portao-prova]').components['portao-prova'];
    qa.loco = qa.rig.components['locomocao-jogador'];
    qa.tutorial = qa.scene.components['tutorial-pratico'];
    qa.posicionar(0, 5.5);
    qa.tutorial.iniciar();
  });
  const portaoEm = (fechado) => page.waitForFunction((f) => qa.portao.fechado === f &&
    qa.portao.abertura === (f ? 0 : 1), fechado);
  await portaoEm(true);
  if (process.env.CAPTURAS) await page.screenshot({ path: `${process.env.CAPTURAS}/portao-fechado.png` });
  await page.keyboard.down('w');
  await page.waitForTimeout(2500);
  await page.keyboard.up('w');
  proximoA(await page.evaluate(() => qa.cabeca().z), 6.2, 0.02, 'portão fechado no andar');
  await page.evaluate(() => { qa.posicionar(0, 5.5); qa.loco.recarga = 0; qa.loco.iniciarDash({ direcao: { x: 0, z: 1 } }); });
  await page.waitForFunction(() => !qa.loco.dash);
  proximoA(await page.evaluate(() => qa.cabeca().z), 6.2, 0.02, 'portão fechado no Aparato');
  // Concluído abre; refeito fecha; pulado abre.
  await page.evaluate(() => { qa.tutorial.indice = 99; qa.tutorial.avancar(); });
  await portaoEm(false);
  await page.evaluate(() => qa.tutorial.refazer());
  await portaoEm(true);
  await page.evaluate(() => qa.tutorial.pular());
  await portaoEm(false);
  // Refazer o tutorial do outro lado não prende o jogador; o portão fecha quando ele volta ao pátio.
  await page.evaluate(() => { qa.posicionar(0, 9.5); qa.tutorial.refazer(); });
  await page.waitForTimeout(600);
  assert.equal(await page.evaluate(() => qa.portao.fechado), false, 'fechou com o jogador do outro lado');
  await page.evaluate(() => qa.posicionar(0, 5.5));
  await portaoEm(true);
  await page.evaluate(() => qa.tutorial.pular());
  await portaoEm(false);
  if (process.env.CAPTURAS) await page.screenshot({ path: `${process.env.CAPTURAS}/portao-aberto.png` });
  await page.waitForTimeout(800);
  await page.keyboard.down('w');
  await page.waitForFunction(() => qa.cabeca().z > 10.8, null, { timeout: 60000 });
  await page.keyboard.up('w');

  // 1. Espera e início pela marca; rodadas de 2, 3 e 4 sem repetição, entre os 8 feitiços.
  assert.equal((await estado()).estado, 'espera');
  await page.evaluate(() => { qa.limpar(); qa.fases.length = 0; qa.posicionar(0, qa.prova.data.marca.z); });
  await page.waitForFunction(() => qa.prova.estado === 'contagem');
  // Contagem: o jogador fica travado (sem andar), o giro continua; 3, 2, 1 e 0 antes da fase 'prova'.
  assert.deepEqual(await page.evaluate(() => qa.travas()), ['prova'], 'trava na contagem');
  await page.waitForFunction(() => qa.prova.estado === 'prova');
  const inicio = await page.evaluate(() => ({
    contagem: qa.eventos.filter(e => e.nome === 'prova-contagem').map(e => e.segundos),
    ordem: qa.eventos.map(e => e.nome), fases: qa.fases.slice(), hud: qa.prova.estadoHud(), travas: qa.travas()
  }));
  assert.deepEqual(inicio.contagem, [3, 2, 1, 0]);
  assert.ok(inicio.ordem.indexOf('prova-contagem') < inicio.ordem.indexOf('prova-iniciada'));
  assert.deepEqual(inicio.fases.slice(0, 2), ['contagem', 'prova']);
  assert.equal(inicio.hud.fase, 'prova');
  assert.deepEqual(inicio.travas, ['prova']);
  assert.equal(await page.evaluate(() => Boolean(qa.prova.placa)), false, 'placa antiga ainda existe');
  const sorteio = await page.evaluate(() => ({
    rodadas: qa.prova.rodadas, feiticos: AFRAME.components['prova-combos'].FEITICOS,
    distancia: qa.distanciaMarca(), posicao: qa.prova.posicao
  }));
  assert.deepEqual(sorteio.rodadas.map(r => r.length), [2, 3, 4]);
  for (const r of sorteio.rodadas) {
    assert.equal(new Set(r).size, r.length, 'feitiço repetido na rodada');
    for (const f of r) assert.ok(sorteio.feiticos.includes(f), `feitiço fora da lista: ${f}`);
  }
  assert.equal(sorteio.feiticos.length, 8);
  assert.ok(!sorteio.feiticos.includes('glacius') && !sorteio.feiticos.includes('depulso'));
  assert.equal(sorteio.posicao, 'perto');
  proximoA(sorteio.distancia, 4, 0.05, 'posição perto');

  // 2. Cancelamento ao voltar para a ponte; a marca reinicia.
  await page.evaluate(() => { qa.limpar(); qa.posicionar(0, 9.5); });
  await page.waitForFunction(() => qa.prova.estado === 'espera');
  assert.ok(await page.evaluate(() => qa.eventos.some(e => e.nome === 'prova-cancelada')));
  assert.deepEqual(await page.evaluate(() => qa.travas()), [], 'trava após cancelar');

  // 3. Prova com rodadas fixas, cobrindo cada tipo de tentativa.
  await page.evaluate(() => {
    qa.posicionar(0, qa.prova.data.marca.z);
    qa.limpar();
    qa.prova.iniciar([['bombarda', 'accio'], ['confringo', 'wingardium-leviosa', 'diffindo'],
      ['levioso', 'expelliarmus', 'crucio', 'accio']]);
  });

  // 3a. Gesto não reconhecido.
  await page.evaluate(() => qa.scene.emit('feitico-falhou', { motivo: 'Traçado não reconhecido.' }, false));
  await esperarTentativas(1);
  let t = await ultima();
  assert.equal(t.resultado, 'nao-reconhecido');
  assert.equal(t.feitico, null);
  assert.match(String(t.disparo), /^nr-/);

  // 3b. Feitiço errado (Crucio quando o pedido é Bombarda), mesmo acertando o espantalho.
  await page.evaluate(() => qa.disparar('crucio', qa.peitoEspantalho()));
  await esperarTentativas(2);
  t = await ultima();
  assert.deepEqual([t.resultado, t.pedido, t.feitico], ['feitico-errado', 'bombarda', 'crucio']);

  // 3c. Erro de mira: Bombarda para o céu.
  await page.waitForTimeout(400);
  await page.evaluate(() => qa.disparar('bombarda', qa.cabeca().add(new THREE.Vector3(3, 6, 4))));
  await esperarTentativas(3);
  t = await ultima();
  assert.deepEqual([t.resultado, t.feitico], ['erro-mira', 'bombarda']);
  assert.deepEqual(await estado(), { estado: 'prova', rodada: 1, passo: 1, pedido: 'bombarda', posicao: 'perto' });

  // 3d. Acerto simples da Bombarda e Accio completo pela puxada (perto).
  await page.evaluate(() => qa.acertar('bombarda'));
  await esperarTentativas(4);
  t = await ultima();
  assert.deepEqual([t.resultado, t.posicao], ['acerto', 'perto']);
  assert.equal((await estado()).pedido, 'accio');
  await page.evaluate(() => qa.acertar('accio', true));
  await esperarTentativas(5);
  t = await ultima();
  assert.deepEqual([t.resultado, t.feitico, t.conjuracao], ['acerto', 'accio', 'completa']);

  // 3e. Rodada 2, longe (7,5 m): Confringo completo, Wingardium (objeto arremessado) e Diffindo.
  await page.waitForFunction(() => qa.prova.rodada === 2);
  const longe = await page.evaluate(() => ({ posicao: qa.prova.posicao, distancia: qa.distanciaMarca() }));
  assert.equal(longe.posicao, 'longe');
  proximoA(longe.distancia, 7.5, 0.05, 'posição longe');
  await page.evaluate(() => qa.acertar('confringo', true));
  await esperarTentativas(6);
  t = await ultima();
  assert.deepEqual([t.resultado, t.posicao, t.conjuracao], ['acerto', 'longe', 'completa']);
  await page.evaluate(() => qa.acertar('wingardium-leviosa'));
  await esperarTentativas(7);
  t = await ultima();
  assert.deepEqual([t.resultado, t.feitico], ['acerto', 'wingardium-leviosa']);
  await page.evaluate(() => qa.acertar('diffindo'));
  await esperarTentativas(8);
  assert.equal((await ultima()).resultado, 'acerto');

  // 3f. Rodada 3, de volta perto: quatro acertos e conclusão.
  await page.waitForFunction(() => qa.prova.rodada === 3);
  assert.equal((await estado()).posicao, 'perto');
  for (const [i, f] of ['levioso', 'expelliarmus', 'crucio', 'accio'].entries()) {
    await page.waitForTimeout(300);
    await page.evaluate(feitico => qa.acertar(feitico), f);
    await esperarTentativas(9 + i);
    assert.equal((await ultima()).resultado, 'acerto', f);
  }
  await page.waitForFunction(() => qa.prova.estado === 'resultado');
  const fim = await page.evaluate(() => ({
    eventos: qa.eventos.map(e => e.nome), placar: qa.placar(),
    acertos: qa.tentativas.filter(x => x.resultado === 'acerto').length
  }));
  assert.equal(fim.acertos, 9);
  assert.deepEqual(fim.eventos.filter(n => n === 'prova-rodada-concluida').length, 3);
  assert.ok(fim.eventos.includes('prova-concluida'));
  if (fim.placar) {
    assert.equal(fim.placar.tentativas, 12);
    assert.equal(fim.placar.acertos, 9);
    proximoA(fim.placar.precisao, 9 / 12, 0.001, 'precisão');
    assert.equal(fim.placar.completos, 2);
    assert.equal(fim.placar.simples, 7);
  }

  // 4. Cinco provas seguidas pelo "jogar de novo", com rodadas sorteadas e todos os feitiços.
  for (let n = 1; n <= 5; n++) {
    await page.evaluate(() => { qa.limpar(); qa.scene.emit('prova-jogar-de-novo', {}, false); });
    assert.equal((await estado()).estado, 'contagem', `prova ${n} não reiniciou`);
    await page.waitForFunction(() => qa.prova.estado === 'prova');
    let feitos = 0;
    while (true) {
      await foraDaPausa();
      const agora = await estado();
      if (agora.estado !== 'prova') break;
      await page.waitForTimeout(250);
      feitos += 1;
      await page.evaluate(feitico => qa.acertar(feitico), agora.pedido);
      await esperarTentativas(feitos);
      const r = await ultima();
      assert.equal(r.resultado, 'acerto', `prova ${n}: ${agora.pedido} ${agora.posicao} → ${r.resultado}`);
    }
    assert.equal((await estado()).estado, 'resultado');
    assert.equal(feitos, 9, `prova ${n}: ${feitos} tentativas`);
    const placar = await page.evaluate(() => qa.placar());
    if (placar) assert.deepEqual([placar.tentativas, placar.acertos], [9, 9], `placar da prova ${n}`);
  }

  // 6. Duas Bombardas no mesmo passo antes de qualquer impacto: as duas são tentativas do passo 1;
  //    a primeira conclui o passo e a segunda é 'excedente', sem concluir o passo 2.
  await page.evaluate(() => {
    qa.limpar();
    qa.prova.iniciar([['bombarda', 'confringo'], ['levioso', 'crucio', 'diffindo'],
      ['expelliarmus', 'bombarda', 'confringo', 'levioso']]);
    qa.disparar('bombarda', qa.peitoEspantalho());
    qa.disparar('bombarda', qa.peitoEspantalho());
  });
  await esperarTentativas(2);
  await page.waitForTimeout(300);
  const dupla = await page.evaluate(() => ({ t: qa.tentativas.map(x => [x.passo, x.pedido, x.resultado]),
    passo: qa.prova.passo, pedido: qa.prova.pedido(), placar: qa.placar() }));
  assert.deepEqual(dupla.t, [[1, 'bombarda', 'acerto'], [1, 'bombarda', 'excedente']]);
  assert.deepEqual([dupla.passo, dupla.pedido], [2, 'confringo']);
  if (dupla.placar) assert.deepEqual([dupla.placar.tentativas, dupla.placar.acertos], [2, 1]);

  // 6b. Disparo do passo 2 ainda em voo quando a rodada termina: conta como tentativa da rodada 1
  //     e não conclui o passo 1 da rodada 2.
  await page.evaluate(() => { qa.limpar(); qa.disparar('confringo', qa.peitoEspantalho()); qa.disparar('confringo', qa.peitoEspantalho()); });
  await esperarTentativas(2);
  await foraDaPausa();
  const virada = await page.evaluate(() => ({ t: qa.tentativas.map(x => [x.rodada, x.passo, x.resultado]),
    rodada: qa.prova.rodada, passo: qa.prova.passo }));
  assert.deepEqual(virada.t, [[1, 2, 'acerto'], [1, 2, 'excedente']]);
  assert.deepEqual([virada.rodada, virada.passo], [2, 1]);

  // 6c. Cancelar logo após a troca de rodada, com um disparo em voo, e iniciar de novo: a prova nova
  //     começa na rodada 1, passo 1, perto, e o disparo antigo não conta.
  //     Vale também para o cancelamento no meio da pausa.
  await page.evaluate(() => { qa.disparar('levioso', qa.peitoEspantalho()); qa.prova.pausa = { ate: qa.prova.agora + 1 };
    qa.prova.cancelar(); qa.limpar();
    qa.prova.iniciar([['crucio', 'accio'], ['levioso', 'bombarda', 'diffindo'], ['confringo', 'expelliarmus', 'crucio', 'accio']]); });
  await page.waitForTimeout(1200);
  const novo = await page.evaluate(() => ({ rodada: qa.prova.rodada, passo: qa.prova.passo, pedido: qa.prova.pedido(),
    posicao: qa.prova.posicao, distancia: qa.distanciaMarca(), tentativas: qa.tentativas.length,
    pendentes: qa.prova.pendentes.size, placar: qa.placar() }));
  assert.deepEqual([novo.rodada, novo.passo, novo.pedido, novo.posicao], [1, 1, 'crucio', 'perto']);
  proximoA(novo.distancia, 4, 0.05, 'reinício perto');
  assert.equal(novo.tentativas, 0, 'disparo da prova cancelada contou');
  assert.equal(novo.pendentes, 0);
  if (novo.placar) assert.deepEqual([novo.placar.tentativas, novo.placar.acertos], [0, 0]);
  await page.evaluate(() => qa.prova.cancelar());

  // 6e. Pausa depois do acerto que fecha a rodada: o espantalho reage no lugar por ~1,5 s, com a explosão
  //     e a placa confirmando; disparos (certo, errado e fora do alvo) e gesto falho não contam; o tempo
  //     não corre no placar. Vale para a troca de rodada e para o fim da prova.
  const pausas = await page.evaluate(async () => {
    const quadro = () => new Promise(r => requestAnimationFrame(r));
    const boneco = qa.espantalho.components['alvo-boneco'];
    const saida = [];
    qa.limpar();
    qa.prova.iniciar([['bombarda'], ['confringo']]);
    for (const feitico of ['bombarda', 'confringo']) {
      const rodada = qa.prova.rodada;
      const z = boneco.basePos.z;
      await qa.acertar(feitico);
      while (!qa.prova.pausa) await quadro();
      const inicio = performance.now();
      // Explosão procedural ou peça `impacto` do modelo de efeito (GLB), no grupo fixo no mundo.
      const explosoes = () => [...boneco.activeBursts.map(x => x.group),
        ...boneco.efeitosModelo.filter(i => i.peca === 'impacto').map(i => i.raiz)];
      const r = { explosao: explosoes().length > 0, texto: qa.prova.retorno?.texto, ok: qa.prova.retorno?.ok,
        tentativas: qa.tentativas.length, reagiu: false, parado: true, vista: false };
      qa.disparar(feitico, qa.peitoEspantalho());
      qa.disparar('crucio', qa.peitoEspantalho());
      qa.disparar('bombarda', qa.cabeca().add(new THREE.Vector3(3, 6, 4)));
      qa.scene.emit('feitico-falhou', { motivo: 'Traçado não reconhecido.' }, false);
      const tempo = qa.placar()?.tempoTotal;
      let ultimoTempo = tempo;
      while (qa.prova.pausa && qa.prova.rodada === rodada) {
        ultimoTempo = qa.placar()?.tempoTotal;
        r.reagiu ||= Math.abs(qa.espantalho.object3D.rotation.x) > 0.02;
        r.vista ||= explosoes().some(g => g.parent === boneco.worldFxGroup);
        r.parado &&= boneco.basePos.z === z;
        await quadro();
      }
      r.dur = (performance.now() - inicio) / 1000;
      r.relogioParado = tempo === ultimoTempo;
      await new Promise(s => setTimeout(s, 900));   // disparos da pausa ainda em voo
      r.novas = qa.tentativas.length - r.tentativas;
      r.pendentes = qa.prova.pendentes.size;
      r.estado = qa.prova.estado; r.z = boneco.basePos.z;
      saida.push(r);
    }
    const placar = qa.placar();
    return { saida, placar, soma: placar ? placar.rodadas.reduce((s, x) => s + x.tempo, 0) : 0 };
  });
  for (const r of pausas.saida) {
    assert.ok(r.explosao && r.vista && r.reagiu && r.parado && r.ok, JSON.stringify(r));
    assert.ok(r.dur > 1.3 && r.dur < 2.2, `pausa de ${r.dur} s`);
    assert.deepEqual([r.novas, r.pendentes, r.relogioParado], [0, 0, true], JSON.stringify(r));
  }
  assert.deepEqual(pausas.saida.map(r => [r.texto, r.estado, r.z]),
    [['Acertou! Rodada concluída', 'prova', 19], ['Acertou! Prova concluída', 'resultado', 15.5]]);
  if (pausas.placar) {
    assert.deepEqual([pausas.placar.tentativas, pausas.placar.acertos], [2, 2]);
    // Na conclusão, o tempo total respeita o mínimo do placar global (5 s).
    proximoA(pausas.placar.tempoTotal, Math.max(5, pausas.soma), 0.05, 'tempo total sem as pausas');
  }

  // 6d. Tutorial em andamento: iniciar a prova chama pular() do tutorial-pratico. Sem o componente na
  //     cena (branch sem o tutorial), um substituto mínimo do mesmo contrato é usado.
  const tutorial = await page.evaluate(() => {
    const scene = qa.scene;
    let el = scene.components['tutorial-pratico'] ? scene : scene.querySelector('[tutorial-pratico]');
    if (!el) {
      if (!AFRAME.components['tutorial-pratico']) {
        AFRAME.registerComponent('tutorial-pratico', {
          pular() { this.el.sceneEl.emit('tutorial-fim', { pulado: true }, false); }
        });
      }
      el = document.createElement('a-entity');
      el.setAttribute('tutorial-pratico', '');
      scene.appendChild(el);
    }
    return new Promise(resolve => {
      const pronto = () => {
        let fim = 0;
        scene.addEventListener('tutorial-fim', () => { fim += 1; });
        // O componente real precisa estar ativo: pular() não faz nada com o tutorial encerrado.
        if (el.components['tutorial-pratico'].iniciar) el.components['tutorial-pratico'].iniciar();
        else scene.emit('tutorial-inicio', {}, false);
        qa.prova.iniciar();
        setTimeout(() => { const ativo = qa.prova.tutorialAtivo; qa.prova.cancelar(); resolve({ fim, ativo }); }, 200);
      };
      if (el.hasLoaded) pronto(); else el.addEventListener('loaded', pronto, { once: true });
    });
  });
  assert.ok(tutorial.fim >= 1, 'o tutorial não foi pulado');
  assert.equal(tutorial.ativo, false);

  // 7. Limites da locomoção: a ponte passa sob o arco e leva à área; fora dela, o muro segura.
  const limites = await page.evaluate(() => {
    const loco = qa.rig.components['locomocao-jogador'];
    const r = (x, z) => loco.prenderAoPiso(x, z).map(v => +v.toFixed(2));
    return { ponte: r(0, 9), bordaPonte: r(2, 9), area: r(5.5, 19.5), fundo: r(0, 27), patio: r(3, 7) };
  });
  // Planta da área: corredor da ponte em X ±0,75 (Z 6,20 a 10,70); área em X ±3,00 (Z 10,70 a 21,20).
  assert.deepEqual(limites.ponte, [0, 9]);
  assert.deepEqual(limites.bordaPonte, [0.75, 9]);
  assert.deepEqual(limites.area, [3, 19.5]);
  assert.deepEqual(limites.fundo, [0, 21.2]);
  assert.deepEqual(limites.patio, [3, 6.2]);
  const espantalho = await page.evaluate(() => {
    const p = qa.prova;
    p.posicionarEspantalho('perto');
    const perto = { ...qa.espantalho.object3D.position, giro: qa.espantalho.object3D.rotation.y };
    p.posicionarEspantalho('longe');
    const longe = { ...qa.espantalho.object3D.position };
    p.posicionarEspantalho('perto');
    return { marca: p.data.marca, perto, longe };
  });
  assert.deepEqual(espantalho.marca, { x: 0, y: 0, z: 11.5 });
  assert.deepEqual([espantalho.perto.x, espantalho.perto.z, espantalho.longe.x, espantalho.longe.z], [0, 15.5, 0, 19]);
  proximoA(Math.abs(espantalho.perto.giro), Math.PI, 1e-6, 'espantalho girado 180°');

  // 8. Voz tardia: a 2ª `prova-pontuacao` da mesma prova (promoção depois de salvar ou pular as iniciais)
  //    atualiza os números, mas não trava o jogador de novo. Uma prova nova volta a travar.
  const tardia = await page.evaluate(() => {
    const emitir = (nome, d = {}) => qa.scene.emit(nome, d, false);
    const pontuacao = { pontos: 1000, tempoTotal: 20, tentativas: 3, acertos: 3, completos: 1 };
    const r = {};
    for (const fim of ['placar-iniciais-cancelado', 'placar-salvo']) {
      emitir('prova-iniciada', { rodadas: [] });
      emitir('prova-pontuacao', pontuacao);
      const primeira = qa.travas().includes('iniciais');
      emitir(fim, fim === 'placar-salvo' ? { registro: {}, posicao: 1, top: [], origem: 'local' } : {});
      const liberada = !qa.travas().includes('iniciais');
      emitir('prova-pontuacao', { ...pontuacao, pontos: 2000, completos: 2 });
      r[fim] = { primeira, liberada, depoisDaVoz: qa.travas().includes('iniciais') };
    }
    emitir('prova-cancelada');
    r.final = qa.travas();
    return r;
  });
  for (const fim of ['placar-iniciais-cancelado', 'placar-salvo']) {
    assert.deepEqual(tardia[fim], { primeira: true, liberada: true, depoisDaVoz: false }, `voz tardia após ${fim}`);
  }
  assert.deepEqual(tardia.final, []);

  assert.deepEqual(erros, []);
  console.log('prova-combos: ok (marca, sorteio 2/3/4, cancelamento, não reconhecido, feitiço errado, erro de mira, ' +
    'simples e completo, perto 4 m e longe 7,5 m, Accio pela puxada, Wingardium por arremesso, 5 provas seguidas, limites, voz tardia sem nova trava)');
}).catch(erro => {
  console.error(erro);
  process.exit(1);
});
