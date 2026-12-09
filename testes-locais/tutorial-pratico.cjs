const assert = require('node:assert/strict');
const fs = require('node:fs');
const { comNavegador } = require('./ambiente.cjs');

// Ensaio do tutorial prático no modo de mesa e no perfil Meta Quest 3 do IWER: início automático,
// as dez etapas na ordem, avanço só com a ação real (Aparato recusado e acerto fora do boneco não
// contam), saída pelo gesto quando a voz falha, fim em treino livre, pular e refazer pela aba do
// painel e faixa de instrução fora do cone de mira de ±12°.

comNavegador(async (browser, url) => {
  const erros = [];
  const pagina = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  pagina.setDefaultTimeout(30000);
  pagina.on('pageerror', (e) => erros.push(String(e)));
  await pagina.addInitScript({
    content:
      fs.readFileSync(require.resolve('iwer/build/iwer.min.js'), 'utf8') +
      ";IWER.metaQuest3.controllerConfig.layout.left.gamepad.buttons[7]={id:'menu',type:'binary'}; window.device=new IWER.XRDevice(IWER.metaQuest3); device.installRuntime({forceInstall:true});",
  });
  await pagina.goto(url);
  await pagina.waitForFunction(
    () =>
      document.querySelector('a-scene')?.renderStarted &&
      document.querySelector('#field-bounds').getObject3D('mesh') &&
      document.querySelector('a-scene').components['tutorial-pratico']?.ativo,
  );

  await pagina.evaluate(() => {
    const scene = document.querySelector('a-scene');
    window.qa = {
      scene,
      log: [],
      tut: () => scene.components['tutorial-pratico'],
      rig: () => document.querySelector('#player-rig').object3D,
      loco: () => document.querySelector('#player-rig').components['locomocao-jogador'],
      painel: () => document.querySelector('#vr-menu').components['menu-painel'],
      etapa: () => scene.components['tutorial-pratico'].etapaAtual()?.id ?? null,
      estado: () => scene.components['tutorial-pratico'].estado?.texto ?? null,
      posicionar(x, z) {
        const rig = this.rig();
        rig.position.set(x, 0, z);
        this.loco().parar();
        this.loco().recarga = 0;
      },
      // Ângulo (graus) entre o eixo do olhar e a borda inferior da faixa.
      anguloFaixa() {
        const t = this.tut();
        const cam = scene.camera;
        cam.updateMatrixWorld();
        const olho = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld);
        const frente = new THREE.Vector3(0, 0, -1).transformDirection(cam.matrixWorld);
        const h = t.mesh.geometry.parameters.height;
        const borda = t.mesh.localToWorld(new THREE.Vector3(0, -h / 2, 0)).sub(olho).normalize();
        return THREE.MathUtils.radToDeg(frente.angleTo(borda));
      },
    };
    for (const nome of ['tutorial-inicio', 'tutorial-etapa', 'tutorial-fim']) {
      scene.addEventListener(nome, (e) => qa.log.push({ nome, ...e.detail }));
    }
  });
  const etapa = () => pagina.evaluate(() => qa.etapa());
  const esperarEtapa = (id) => pagina.waitForFunction((id) => qa.etapa() === id, id);

  // ---------------------------------------------------------------- mesa
  assert.equal(await etapa(), 'andar');
  assert.equal(await pagina.evaluate(() => qa.tut().mesh.visible), true);
  const angulo = await pagina.evaluate(() => qa.anguloFaixa());
  assert(angulo > 12.5, `a faixa invade o cone de mira (${angulo.toFixed(1)}°)`);

  // 1. Andar.
  await pagina.keyboard.down('KeyW');
  await esperarEtapa('girar');
  await pagina.keyboard.up('KeyW');
  // O pulso verde dura 0,6 s e o avanço ocorre em 1,2 s.
  const concluidas = await pagina.evaluate(() => qa.log.filter((e) => e.concluida).map((e) => e.id));
  assert.deepEqual(concluidas, ['andar']);

  // 2. Girar (no computador, a câmera).
  await pagina.evaluate(() => {
    document.querySelector('#head').components['look-controls'].yawObject.rotation.y += 0.6;
  });
  await esperarEtapa('correr');
  await pagina.evaluate(() => {
    document.querySelector('#head').components['look-controls'].yawObject.rotation.y = 0;
  });

  // 3. Correr: andar sem Shift não conclui; com Shift, sim.
  await pagina.evaluate(() => qa.posicionar(0, 2));
  await pagina.keyboard.down('KeyW');
  await pagina.waitForTimeout(800);
  assert.equal(await etapa(), 'correr', 'andar sem correr não conclui a etapa');
  await pagina.keyboard.down('Shift');
  await esperarEtapa('aparato');
  await pagina.keyboard.up('Shift');
  await pagina.keyboard.up('KeyW');

  // 4. Aparato: o recusado pela recarga não conta.
  await pagina.evaluate(() => { qa.posicionar(0, 1); qa.loco().recarga = 5; });
  await pagina.keyboard.press('KeyR');
  await pagina.waitForTimeout(300);
  assert.equal(await etapa(), 'aparato', 'Aparato recusado não conclui');
  assert.match(await pagina.evaluate(() => qa.estado()), /recarga/);
  await pagina.evaluate(() => { qa.loco().recarga = 0; });
  await pagina.keyboard.press('KeyR');
  await esperarEtapa('menu');

  // 5. Painel: abrir não basta; fechar conclui.
  await pagina.keyboard.press('KeyM');
  await pagina.waitForTimeout(200);
  assert.equal(await etapa(), 'menu');
  await pagina.keyboard.press('KeyM');
  await esperarEtapa('grimorio');

  // 6. Grimório.
  await pagina.keyboard.press('KeyE');
  await esperarEtapa('feitico');

  // 7. Feitiço no boneco: estados da varinha e acerto em objeto não contam.
  await pagina.evaluate(() => {
    qa.scene.emit('tracado-iniciado', {});
  });
  assert.equal(await pagina.evaluate(() => qa.estado()), 'Desenhando…');
  await pagina.evaluate(() => qa.scene.emit('feitico-reconhecido', { feitico: 'bombarda' }));
  assert.match(await pagina.evaluate(() => qa.estado()), /^Bombarda pronto — mire e aperte Espaço/);
  await pagina.evaluate(() => qa.scene.emit('feitico-falhou', {}));
  assert.match(await pagina.evaluate(() => qa.estado()), /não reconhecido/);
  await pagina.evaluate(() => {
    document.querySelector('.objeto-lancavel').emit('feitico-acerto', { feitico: 'bombarda' }, true);
  });
  await pagina.waitForTimeout(200);
  assert.equal(await etapa(), 'feitico', 'acerto em objeto não conclui');
  await pagina.evaluate(() => {
    document.querySelector('#training-dummy').emit('feitico-acerto', { feitico: 'bombarda' }, true);
  });
  await esperarEtapa('voz');

  // 8. Voz: a simples dá retorno; a completa conclui.
  await pagina.evaluate(() => {
    qa.tut().semVoz = false;
    qa.tut().simples = 0;
    qa.tut().estado = null;
    qa.scene.emit('feitico-conjuracao', { feitico: 'bombarda', tipo: 'simples', momento: 'disparo' });
  });
  assert.equal(await etapa(), 'voz');
  assert.match(await pagina.evaluate(() => qa.estado()), /Fale o nome/);
  await pagina.evaluate(() => qa.scene.emit('feitico-conjuracao', { feitico: 'bombarda', tipo: 'completa' }));
  await esperarEtapa('protego');

  // 9. Protego pela tecla F (escudo real).
  await pagina.keyboard.down('KeyF');
  await esperarEtapa('laco');
  await pagina.keyboard.up('KeyF');
  // F é o Protego no computador: o atalho padrão do A-Frame (F entra no VR) fica desligado.
  assert.equal(await pagina.evaluate(() => qa.scene.is('vr-mode')), false, 'F não pode entrar no VR');

  // 10. Laço: no boneco não conta; arremesso de objeto conclui e leva ao treino livre.
  await pagina.evaluate(() => {
    qa.scene.emit('laco-preso', { feitico: 'wingardium-leviosa', alvo: 'boneco' });
    qa.scene.emit('laco-puxada', { alvo: 'boneco' });
  });
  await pagina.waitForTimeout(200);
  assert.equal(await etapa(), 'laco');
  await pagina.evaluate(() => qa.scene.emit('laco-preso', { feitico: 'wingardium-leviosa', alvo: 'caixote' }));
  assert.match(await pagina.evaluate(() => qa.estado()), /arremessar/);
  await pagina.evaluate(() => qa.scene.emit('laco-arremesso', { objeto: 'caixote', velocidade: 4 }));
  await pagina.waitForFunction(() => qa.log.some((e) => e.nome === 'tutorial-fim'));
  const fim = await pagina.evaluate(() => ({
    ativo: qa.tut().ativo,
    visivel: qa.tut().mesh.visible,
    fim: qa.log.find((e) => e.nome === 'tutorial-fim'),
    ordem: qa.log.filter((e) => e.nome === 'tutorial-etapa' && e.concluida).map((e) => e.id),
    rig: qa.rig().position.toArray(),
  }));
  assert.equal(fim.ativo, false);
  assert.equal(fim.visivel, true, 'a mensagem final fica alguns segundos');
  assert.equal(fim.fim.pulado, false);
  assert.deepEqual(fim.ordem,
    ['andar', 'girar', 'correr', 'aparato', 'menu', 'grimorio', 'feitico', 'voz', 'protego', 'laco']);
  await pagina.waitForFunction(() => !qa.tut().mesh.visible, null, { timeout: 8000 });
  // Treino livre: o rig não foi levado a lugar nenhum.
  assert.deepEqual(await pagina.evaluate(() => qa.rig().position.toArray()), fim.rig);
  console.log(`Mesa: dez etapas na ordem, com recusas que não contam, fim em treino livre (faixa a ${angulo.toFixed(1)}° do eixo).`);

  // Saída sem voz: indisponível → o gesto simples conclui; e pelo tempo de 20 s.
  for (const modo of ['indisponivel', 'tempo']) {
    await pagina.evaluate((modo) => {
      const t = qa.tut();
      t.iniciar();
      t.entrarEtapa(7);
      if (modo === 'indisponivel') qa.scene.emit('voz-estado', { estado: 'indisponivel' });
      else t.tempoEtapa = 21;
    }, modo);
    await pagina.waitForFunction(() => qa.tut().semVoz);
    assert.match(await pagina.evaluate(() => qa.estado()), /gesto basta/);
    await pagina.evaluate(() => qa.scene.emit('feitico-conjuracao', { feitico: 'accio', tipo: 'simples' }));
    await esperarEtapa('protego');
  }
  console.log('Mesa: sem voz (indisponível ou após 20 s), o gesto simples conclui a etapa.');

  // Aba do painel: pular e refazer.
  const clicar = (id) =>
    pagina.evaluate((id) => {
      const painel = qa.painel();
      painel.abrir('abas');
      painel.selecionarAba('tutorial');
      painel.desenhar();
      const regiao = painel.regioes.find((r) => r.id === id);
      if (!regiao) throw new Error(`botão ${id} ausente`);
      regiao.onClick();
    }, id);
  assert(await pagina.evaluate(() => qa.painel().abas().some((a) => a.id === 'tutorial')));
  await clicar('tutorial-pular');
  assert.deepEqual(await pagina.evaluate(() => [qa.tut().ativo, qa.tut().mesh.visible, qa.log.at(-1)]),
    [false, false, { nome: 'tutorial-fim', pulado: true }]);
  await clicar('tutorial-refazer');
  assert.deepEqual(await pagina.evaluate(() => [qa.tut().ativo, qa.etapa(), qa.painel().visivel()]),
    [true, 'andar', false]);
  console.log('Painel: aba Tutorial pula e refaz.');

  // ---------------------------------------------------------------- Quest 3
  await pagina.locator('.a-enter-vr-button').click();
  await pagina.waitForFunction(() => document.querySelector('a-scene').is('vr-mode'));
  await pagina.evaluate(() => {
    const session = qa.scene.renderer.xr.getSession();
    Object.assign(qa, {
      async frames(n = 2) {
        while (n-- > 0) await new Promise((r) => session.requestAnimationFrame(r));
      },
      async apertar(id, lado = 'left') {
        device.controllers[lado].updateButtonValue(id, 1);
        await this.frames(3);
        device.controllers[lado].updateButtonValue(id, 0);
        await this.frames(3);
      },
      async ate(id, max = 400) {
        for (let i = 0; i < max && qa.etapa() !== id; i++) await this.frames(1);
        return qa.etapa();
      },
    });
    qa.posicionar(0, 2);
  });
  // Escolha da mão; com o painel aberto, a faixa pede para fechá-lo.
  await pagina.evaluate(() => qa.apertar('trigger', 'right'));
  await pagina.evaluate(() => qa.frames(3));
  assert(await pagina.evaluate(() => qa.painel().visivel()));
  const anguloVR = await pagina.evaluate(() => qa.anguloFaixa());
  assert(anguloVR > 12.5, `VR: a faixa invade o cone de mira (${anguloVR.toFixed(1)}°)`);
  await pagina.evaluate(() => qa.apertar('menu'));
  assert.equal(await pagina.evaluate(() => qa.painel().visivel()), false);

  const passos = await pagina.evaluate(async () => {
    const r = {};
    const esq = device.controllers.left;
    const dir = device.controllers.right;
    qa.posicionar(0, 2);
    esq.updateAxes('thumbstick', 0, -1);
    r.andar = await qa.ate('girar');
    esq.updateAxes('thumbstick', 0, 0);
    dir.updateAxes('thumbstick', 1, 0);
    await qa.frames(3);
    dir.updateAxes('thumbstick', 0, 0);
    r.girar = await qa.ate('correr');
    qa.rig().rotation.y = 0;
    qa.posicionar(0, 3);
    esq.updateAxes('thumbstick', 0, -1);
    await qa.frames(3);
    await qa.apertar('thumbstick');
    r.correr = await qa.ate('aparato');
    esq.updateAxes('thumbstick', 0, 0);
    await qa.frames(10);
    qa.posicionar(0, 0);
    await qa.apertar('y-button');
    r.aparato = await qa.ate('menu');
    await qa.apertar('menu');
    r.menuAberto = qa.painel().visivel();
    await qa.apertar('thumbstick', 'right');
    r.menu = await qa.ate('grimorio');
    return r;
  });
  assert.deepEqual(passos,
    { andar: 'girar', girar: 'correr', correr: 'aparato', aparato: 'menu', menuAberto: true, menu: 'grimorio' });
  assert.match(await pagina.evaluate(() => qa.tut().etapaAtual().vr), /gatilho avança/);
  console.log(`Quest 3: andar, girar, correr (L3), Aparato (Y) e painel (☰ e R3) pelos controles; faixa a ${anguloVR.toFixed(1)}°.`);

  assert.deepEqual(erros, []);
});
