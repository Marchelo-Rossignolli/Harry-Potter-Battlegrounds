// Ensaio do Protego: barreira, bloqueio comum, bloqueio perfeito com Estupefaça, impacto sem
// Protego, repetição que não vale como perfeito e o atacante de treino na estação.
// Uso, a partir da raiz do repositório: node testes-locais/protego.cjs
const assert = require('node:assert/strict');
const { comNavegador } = require('./ambiente.cjs');

comNavegador(async (navegador, base) => {
  const page = await navegador.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(30000);
  const erros = [];
  page.on('pageerror', e => erros.push(String(e)));
  await page.goto(base);
  await page.waitForFunction(() => document.querySelector('a-scene')?.renderStarted &&
    document.querySelector('a-scene').components['escudo-protego'] &&
    document.querySelector('#lancador-treino')?.components['lancador-treino']);

  await page.evaluate(() => {
    const scene = document.querySelector('a-scene');
    window.qa = { scene, escudo: scene.components['escudo-protego'], eventos: [] };
    for (const nome of ['protego-ativado', 'protego-desativado', 'protego-bloqueio', 'jogador-atingido',
      'estupefaca-disparado', 'estupefaca-acerto', 'projetil-lancado']) {
      scene.addEventListener(nome, e => qa.eventos.push({ nome, perfeito: e.detail?.perfeito ?? null,
        atacante: e.detail?.atacante?.id || e.detail?.alvo?.id || null }));
    }
    // Projétil que nasce `distancia` m à frente do centro do jogador e vem na direção dele.
    qa.lancar = (distancia, atacante = null) => {
      const centro = qa.escudo.centroJogador(new THREE.Vector3());
      const origem = centro.clone().add(new THREE.Vector3(0, 0, -distancia));
      return qa.escudo.lancar({ origem, velocidade: 6, dano: 10, atacante });
    };
    qa.limpar = () => { qa.eventos.length = 0; };
  });

  const esperarResultado = () => page.waitForFunction(() => qa.ultimo && qa.ultimo.resultado !== null)
    .then(() => page.evaluate(() => qa.ultimo.resultado));
  const pausa = ms => page.waitForTimeout(ms);

  // 1. Sem Protego, o projétil atinge o jogador.
  await page.evaluate(() => { qa.limpar(); qa.ultimo = qa.lancar(2.5); });
  assert.equal(await esperarResultado(), 'atingido');
  assert.ok(await page.evaluate(() => qa.eventos.some(e => e.nome === 'jogador-atingido')));

  // 2. Teclado F mantém a barreira visível; início repetido não emite de novo.
  await page.keyboard.down('KeyF');
  await page.evaluate(() => qa.scene.emit('protego-inicio', { origem: 'controle' }));
  assert.ok(await page.evaluate(() => qa.escudo.estaAtivo() && qa.escudo.barreira.visible));
  assert.equal(await page.evaluate(() => qa.eventos.filter(e => e.nome === 'protego-ativado').length), 1);

  // 3. Bloqueio comum: Protego ligado há mais que a janela perfeita.
  await pausa(700);
  await page.evaluate(() => { qa.limpar(); qa.ultimo = qa.lancar(3); });
  assert.equal(await esperarResultado(), 'bloqueado');
  assert.ok(await page.evaluate(() => !qa.eventos.some(e => e.nome === 'estupefaca-disparado')));
  await page.keyboard.up('KeyF');
  assert.ok(await page.evaluate(() => !qa.escudo.estaAtivo() && !qa.escudo.barreira.visible));

  // 4. Bloqueio perfeito: projétil a caminho, Protego começa pouco antes do impacto,
  //    Estupefaça vai até o atacante de treino e ele fica atordoado.
  await pausa(800);
  await page.evaluate(() => {
    qa.limpar();
    qa.atordoou = null;
    const alvo = document.querySelector('#lancador-treino');
    alvo.addEventListener('atordoado', e => { qa.atordoou = e.detail; }, { once: true });
    qa.ultimo = qa.lancar(1.15, alvo);   // 0,25 m até a barreira, a 6 m/s: cerca de 40 ms
    qa.scene.emit('protego-inicio', { origem: 'controle' });
  });
  assert.equal(await esperarResultado(), 'perfeito');
  await page.waitForFunction(() => qa.atordoou !== null);
  const perfeito = await page.evaluate(() => ({
    eventos: qa.eventos.map(e => e.nome),
    duracao: qa.atordoou.duracao,
    atordoado: document.querySelector('#lancador-treino').components['lancador-treino'].atordoado()
  }));
  assert.deepEqual(perfeito.eventos.filter(n => n !== 'projetil-lancado' && n !== 'protego-ativado'),
    ['protego-bloqueio', 'estupefaca-disparado', 'estupefaca-acerto']);
  assert.equal(perfeito.duracao, 3);
  assert.ok(perfeito.atordoado);
  await page.evaluate(() => qa.scene.emit('protego-fim'));

  // 5. Soltar e apertar de novo logo em seguida não vale como perfeito.
  await page.evaluate(() => { qa.scene.emit('protego-inicio'); qa.scene.emit('protego-fim'); });
  await page.evaluate(() => {
    qa.limpar();
    qa.ultimo = qa.lancar(1.15);
    qa.scene.emit('protego-inicio');
  });
  assert.equal(await esperarResultado(), 'bloqueado');
  await page.evaluate(() => qa.scene.emit('protego-fim'));

  // 6. Atacante de treino: fora da estação não dispara; dentro dela, dispara contra o jogador.
  await pausa(3200);   // fim do atordoamento do passo 4
  await page.evaluate(() => {
    qa.limpar();
    const rig = document.querySelector('#player-rig');
    qa.posicaoOriginal = rig.object3D.position.clone();
  });
  await pausa(1500);
  assert.equal(await page.evaluate(() => qa.eventos.filter(e => e.nome === 'projetil-lancado').length), 0);
  await page.evaluate(() => {
    const rig = document.querySelector('#player-rig');
    rig.object3D.position.set(4, 0, 0.5);
  });
  await page.waitForFunction(() => qa.eventos.some(e => e.nome === 'projetil-lancado' && e.atacante === 'lancador-treino'),
    null, { timeout: 8000 });
  await page.waitForFunction(() => qa.eventos.some(e => e.nome === 'jogador-atingido' && e.atacante === 'lancador-treino'),
    null, { timeout: 8000 });
  await page.evaluate(() => document.querySelector('#player-rig').object3D.position.copy(qa.posicaoOriginal));

  assert.deepEqual(erros, []);
  console.log('protego: ok (atingido, bloqueado, perfeito + Estupefaça, repetição, estação de treino)');
}).catch(erro => {
  console.error(erro);
  process.exit(1);
});
