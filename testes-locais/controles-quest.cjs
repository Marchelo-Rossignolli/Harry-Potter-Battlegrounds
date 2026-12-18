const assert = require('node:assert/strict');
const fs = require('node:fs');
const { comNavegador } = require('./ambiente.cjs');

// Ensaio dos controles da Entrega 04 no modo de mesa e no perfil Meta Quest 3 do IWER:
// corrida (Shift e clique no analógico esquerdo), Aparato (R e A) nas direções pedidas,
// recarga, parada em limite e em obstáculo, menu pelo ☰ e pelo clique no analógico direito,
// A exclusivo do Aparato, X e Y livres, Protego (F e B) sem repetição e painel de diagnóstico.

comNavegador(async (browser, url) => {
  const erros = [];
  const pagina = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  pagina.setDefaultTimeout(30000);
  pagina.on('pageerror', (e) => erros.push(String(e)));
  await pagina.addInitScript({
    content:
      fs.readFileSync(require.resolve('iwer/build/iwer.min.js'), 'utf8') +
      ";IWER.metaQuest3.controllerConfig.layout.left.gamepad.buttons.splice(7,9,null,null,null,null,null,{id:'menu',type:'binary'}); window.device=new IWER.XRDevice(IWER.metaQuest3); device.installRuntime({forceInstall:true});",
  });
  await pagina.goto(url);
  await pagina.waitForFunction(
    () =>
      document.querySelector('a-scene')?.renderStarted &&
      document.querySelector('#field-bounds').getObject3D('mesh') &&
      document.querySelector('a-scene').components['entrada-controles'] &&
      document.querySelector('#vr-menu').components['menu-painel'],
  );

  await pagina.evaluate(() => {
    const scene = document.querySelector('a-scene');
    window.qa = {
      scene,
      log: [],
      rig: () => document.querySelector('#player-rig').object3D,
      loco: () => document.querySelector('#player-rig').components['locomocao-jogador'],
      menuVisivel: () => document.querySelector('#vr-menu').object3D.visible,
      posicionar(x, z) {
        const rig = this.rig();
        rig.position.set(x, 0, z);
        rig.rotation.set(0, 0, 0);
        const loco = this.loco();
        loco.recarga = 0;
        loco.parar();
      },
      eventos(nome) {
        return this.log.filter((e) => e.nome === nome);
      },
      limpar() {
        this.log.length = 0;
      },
    };
    const nomes = ['controle-menu', 'controle-dash', 'protego-inicio', 'protego-fim', 'corrida',
      'corrida-estado', 'dash-inicio', 'dash-fim', 'dash-recusado'];
    for (const nome of nomes) {
      scene.addEventListener(nome, (e) => {
        const p = qa.rig().position;
        qa.log.push({ nome, detalhe: JSON.parse(JSON.stringify(e.detail ?? {})), x: p.x, z: p.z, t: performance.now() });
      });
    }
  });

  // Deslocamento do rig entre dash-inicio e dash-fim do último Aparato.
  const ultimoDash = () =>
    pagina.evaluate(() => {
      const inicio = qa.eventos('dash-inicio').at(-1);
      const fim = qa.eventos('dash-fim').at(-1);
      if (!inicio || !fim) return null;
      return { dx: fim.x - inicio.x, dz: fim.z - inicio.z, ms: fim.t - inicio.t, distancia: fim.detalhe.distancia };
    });
  const esperarFimDash = () =>
    pagina.waitForFunction(() => qa.eventos('dash-fim').length >= qa.eventos('dash-inicio').length);

  // ---------------------------------------------------------------- mesa: corrida
  // Com as teclas seguradas, 20 ticks de 50 ms numa única avaliação: 1 s simulado, sem
  // depender do ritmo de quadros do navegador sem janela.
  const andar = async (comShift) => {
    if (comShift) await pagina.keyboard.down('Shift');
    await pagina.keyboard.down('KeyW');
    const percorrido = await pagina.evaluate(() => {
      qa.posicionar(0, 2);
      const loco = qa.loco();
      for (let i = 0; i < 20; i++) loco.tick(0, 50);
      return 2 - qa.rig().position.z;
    });
    await pagina.keyboard.up('KeyW');
    if (comShift) await pagina.keyboard.up('Shift');
    await pagina.waitForTimeout(400);
    return percorrido;
  };
  const passoNormal = await andar(false);
  const passoCorrida = await andar(true);
  const razao = passoCorrida / passoNormal;
  // Com a rampa de 0,25 s: 1,0 × 0,875 m e 1,5 × 0,875 m.
  assert(Math.abs(passoNormal - 0.875) < 0.03, `andar 1 s: ~0,875 m (${passoNormal.toFixed(3)} m)`);
  assert(Math.abs(razao - 1.5) < 0.03, `corrida/normal deveria ser 1,5 (${razao.toFixed(3)})`);
  const estados = await pagina.evaluate(() => qa.eventos('corrida-estado').map((e) => e.detalhe.ativa));
  assert.deepEqual(estados, [true, false]);
  console.log(`Mesa: corrida com Shift (${passoNormal.toFixed(2)} m → ${passoCorrida.toFixed(2)} m em 1 s, razão ${razao.toFixed(2)}).`);

  // ---------------------------------------------------------------- mesa: Aparato
  await pagina.evaluate(() => { qa.posicionar(0, 0); qa.limpar(); });
  await pagina.keyboard.press('KeyR');
  await esperarFimDash();
  let dash = await ultimoDash();
  assert(Math.abs(dash.dz - 2) < 0.05 && Math.abs(dash.dx) < 0.05, `R sem WASD vai 2 m para trás: ${JSON.stringify(dash)}`);
  assert(dash.ms < 600, `o Aparato deveria durar ~0,15 s (${dash.ms.toFixed(0)} ms)`);

  // Recarga: um segundo R logo em seguida é recusado; depois de 1 s, aceito.
  await pagina.keyboard.press('KeyR');
  await pagina.waitForFunction(() => qa.eventos('dash-recusado').length === 1);
  assert.equal(await pagina.evaluate(() => qa.eventos('dash-recusado')[0].detalhe.motivo), 'recarga');
  await pagina.waitForTimeout(1100);
  await pagina.evaluate(() => qa.posicionar(0, 0));
  await pagina.keyboard.down('KeyD');
  await pagina.keyboard.press('KeyR');
  await pagina.keyboard.up('KeyD');
  await esperarFimDash();
  dash = await ultimoDash();
  assert(Math.abs(dash.dx - 2) < 0.05 && Math.abs(dash.dz) < 0.05, `D + R vai 2 m para a direita: ${JSON.stringify(dash)}`);
  assert.equal(await pagina.evaluate(() => qa.eventos('dash-inicio').length), 2);
  console.log('Mesa: R para trás e para a direita (2 m), recarga recusa o segundo Aparato.');

  // Quadros longos (100 ms e 250 ms) contra a baliza esquerda (x = -1,5, z = -4, raio 0,4):
  // o trajeto é varrido e o Aparato para na borda, sem atravessar.
  for (const quadro of [100, 250]) {
    const resultado = await pagina.evaluate((quadro) => {
      qa.posicionar(-1.5, -3.3);
      const loco = qa.loco();
      loco.iniciarDash({ direcao: { x: 0, z: 1 } });
      for (let i = 0; i < 5 && loco.dash; i++) loco.tick(0, quadro);
      return { z: qa.rig().position.z, emCurso: Boolean(loco.dash) };
    }, quadro);
    assert.equal(resultado.emCurso, false);
    assert(resultado.z > -3.62 && resultado.z < -3.58,
      `quadro de ${quadro} ms: o Aparato deveria parar em z -3,60 (obtido ${resultado.z.toFixed(3)})`);
  }
  console.log('Mesa: quadros de 100 e 250 ms param o Aparato na borda da baliza (z -3,60).');

  // ---------------------------------------------------------------- Quest 3
  await pagina.locator('.a-enter-vr-button').click();
  await pagina.waitForFunction(() => document.querySelector('a-scene').is('vr-mode'));
  await pagina.waitForFunction(() => qa.menuVisivel());
  await pagina.evaluate(() => {
    const session = qa.scene.renderer.xr.getSession();
    Object.assign(qa, {
      async frames(n = 2) {
        while (n-- > 0) await new Promise((r) => session.requestAnimationFrame(r));
      },
      async botao(id, v, lado = 'left', quadros = 3) {
        device.controllers[lado].updateButtonValue(id, v);
        await this.frames(quadros);
      },
      async apertar(id, lado = 'left') {
        await this.botao(id, 1, lado);
        await this.botao(id, 0, lado);
      },
      async esperar(ms) {
        const fim = performance.now() + ms;
        while (performance.now() < fim) await this.frames(1);
      },
    });
  });
  // Escolha da mão pelo gatilho direito; o painel passa às abas.
  await pagina.evaluate(() => qa.apertar('trigger', 'right'));
  assert.equal(await pagina.evaluate(() => document.querySelector('#vr-menu').components['menu-painel'].modo), 'abas');

  // ☰ fecha e abre; o clique no analógico direito também.
  await pagina.evaluate(() => qa.limpar());
  await pagina.evaluate(() => qa.apertar('menu'));
  assert.equal(await pagina.evaluate(() => qa.menuVisivel()), false, '☰ fecha o painel');
  await pagina.evaluate(() => qa.apertar('thumbstick', 'right'));
  assert.equal(await pagina.evaluate(() => qa.menuVisivel()), true, 'clique direito abre o painel');
  await pagina.evaluate(() => qa.apertar('thumbstick', 'right'));
  assert.equal(await pagina.evaluate(() => qa.menuVisivel()), false, 'clique direito fecha o painel');
  assert.equal(await pagina.evaluate(() => qa.eventos('controle-menu').length), 3);
  assert.equal(await pagina.evaluate(() => qa.eventos('controle-dash').length), 0);

  // A segurado por 1,2 s: um único Aparato, no aperto, e nenhum menu.
  await pagina.evaluate(async () => {
    qa.posicionar(0, 0);
    qa.limpar();
    qa.aApertado = performance.now();
    await qa.botao('a-button', 1, 'right');
    await qa.esperar(1200);
    await qa.botao('a-button', 0, 'right');
  });
  const segurado = await pagina.evaluate(() => ({
    dash: qa.eventos('controle-dash').length,
    menu: qa.eventos('controle-menu').length,
    atraso: qa.eventos('dash-inicio')[0].t - qa.aApertado,
    visivel: qa.menuVisivel(),
  }));
  assert.equal(segurado.dash, 1);
  assert.equal(segurado.menu, 0);
  assert.equal(segurado.visivel, false);
  assert(segurado.atraso < 100, `o Aparato começa no aperto do A (${segurado.atraso.toFixed(0)} ms)`);
  dash = await ultimoDash();
  assert(Math.abs(dash.dz - 2) < 0.05, `A sem analógico vai 2 m para trás: ${JSON.stringify(dash)}`);

  // Direções pelo analógico esquerdo: frente, esquerda e diagonal frente-direita.
  for (const [ax, ay, ex, ez, nome] of [
    [0, -1, 0, -2, 'frente'],
    [-1, 0, -2, 0, 'esquerda'],
    [0.7071, -0.7071, 1.414, -1.414, 'diagonal'],
  ]) {
    await pagina.evaluate(async ([ax, ay]) => {
      qa.posicionar(0, 2);
      device.controllers.left.updateAxes('thumbstick', ax, ay);
      await qa.frames(2);
      await qa.apertar('a-button', 'right');
      await qa.frames(6);
      device.controllers.left.updateAxes('thumbstick', 0, 0);
      await qa.esperar(1100);
    }, [ax, ay]);
    dash = await ultimoDash();
    assert(Math.abs(dash.dx - ex) < 0.08 && Math.abs(dash.dz - ez) < 0.08,
      `Aparato para ${nome}: esperado (${ex}, ${ez}), obtido ${JSON.stringify(dash)}`);
  }

  // Limite do campo (maxZ = 6,2) e obstáculo (boneco em z = -4, raio 0,65): o Aparato para ali.
  // Em x = 3 o muro de trás do pátio não tem a passagem da ponte (|x| ≤ 0,95).
  await pagina.evaluate(async () => {
    qa.posicionar(3, 5.5);
    await qa.apertar('a-button', 'right');
    await qa.frames(6);
    await qa.esperar(1100);
  });
  dash = await ultimoDash();
  const zFinal = await pagina.evaluate(() => qa.rig().position.z);
  assert(Math.abs(zFinal - 6.2) < 0.02 && dash.distancia < 0.75, `parede: z ${zFinal.toFixed(2)}, ${JSON.stringify(dash)}`);
  await pagina.evaluate(async () => {
    qa.posicionar(0, -2);
    device.controllers.left.updateAxes('thumbstick', 0, -1);
    await qa.frames(2);
    await qa.apertar('a-button', 'right');
    device.controllers.left.updateAxes('thumbstick', 0, 0);
    await qa.frames(6);
  });
  const zBoneco = await pagina.evaluate(() => qa.rig().position.z);
  assert(zBoneco > -3.4 && zBoneco < -3.3, `o Aparato para no boneco (z ${zBoneco.toFixed(2)})`);
  console.log(`Quest 3: A só faz o Aparato (no aperto, ${segurado.atraso.toFixed(0)} ms); trás, frente, esquerda e diagonal; para no limite e no boneco.`);

  // Recarga no controle: dois A seguidos geram um Aparato e uma recusa.
  await pagina.evaluate(async () => {
    await qa.esperar(1100);
    qa.limpar();
    qa.posicionar(0, 0);
    await qa.apertar('a-button', 'right');
    await qa.frames(6);
    await qa.apertar('a-button', 'right');
  });
  assert.equal(await pagina.evaluate(() => qa.eventos('dash-inicio').length), 1);
  assert.equal(await pagina.evaluate(() => qa.eventos('dash-recusado')[0]?.detalhe.motivo), 'recarga');

  // Nem o A aciona o Protego, nem X ou Y (livres no padrão) acionam qualquer ação.
  assert.deepEqual(await pagina.evaluate(async () => {
    qa.limpar();
    await qa.apertar('x-button');
    await qa.apertar('y-button');
    return qa.log.map((e) => e.nome);
  }), []);

  // Protego no B (controle direito): início e fim, sem repetição enquanto segura.
  await pagina.evaluate(async () => {
    qa.limpar();
    await qa.botao('b-button', 1, 'right');
    await qa.esperar(300);
    await qa.botao('b-button', 0, 'right');
  });
  assert.deepEqual(
    await pagina.evaluate(() => qa.log.map((e) => e.nome).filter((n) => n.startsWith('protego'))),
    ['protego-inicio', 'protego-fim'],
  );

  // Corrida no clique do analógico esquerdo: 1,5 m/s e fim ao soltar o analógico.
  const velocidadeVR = async (correr) =>
    pagina.evaluate(async (correr) => {
      qa.posicionar(0, 3);
      device.controllers.left.updateAxes('thumbstick', 0, -1);
      await qa.frames(2);
      if (correr) await qa.apertar('thumbstick');
      // Regime: 10 ticks de 50 ms para passar a rampa, depois 10 medidos (0,5 s simulado).
      const loco = qa.loco();
      for (let i = 0; i < 10; i++) loco.tick(0, 50);
      const z0 = qa.rig().position.z;
      for (let i = 0; i < 10; i++) loco.tick(0, 50);
      const v = (z0 - qa.rig().position.z) / 0.5;
      device.controllers.left.updateAxes('thumbstick', 0, 0);
      await qa.esperar(500);
      return v;
    }, correr);
  await pagina.evaluate(() => qa.limpar());
  const vNormal = await velocidadeVR(false);
  const vCorrida = await velocidadeVR(true);
  assert(Math.abs(vNormal - 1) < 0.15, `velocidade normal ~1 m/s (${vNormal.toFixed(2)})`);
  assert(Math.abs(vCorrida - 1.5) < 0.2, `velocidade de corrida ~1,5 m/s (${vCorrida.toFixed(2)})`);
  assert.deepEqual(await pagina.evaluate(() => qa.eventos('corrida-estado').map((e) => e.detalhe.ativa)), [true, false]);
  console.log(`Quest 3: recarga, Protego no B e corrida no clique (${vNormal.toFixed(2)} → ${vCorrida.toFixed(2)} m/s).`);

  // Diagnóstico: liga, desenha e registra as bordas de qualquer botão.
  const diagnostico = await pagina.evaluate(async () => {
    const d = qa.scene.components['diagnostico-controles'];
    d.alternar();
    await qa.apertar('b-button', 'right');
    await qa.esperar(200);
    return { ativo: d.data.ativo, visivel: d.mesh.visible, eventos: d.eventos.map((e) => e.texto) };
  });
  assert.equal(diagnostico.ativo, true);
  assert.equal(diagnostico.visivel, true);
  assert(diagnostico.eventos.some((t) => t.startsWith('botão 5 (Y/B) dir.')), diagnostico.eventos.join(' | '));
  console.log('Diagnóstico: painel ligado e bordas registradas.');

  assert.deepEqual(erros, []);
});
