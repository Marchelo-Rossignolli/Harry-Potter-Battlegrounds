const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { comNavegador } = require('./ambiente.cjs');

// Ensaio do tutorial no grimório, no modo de mesa e no perfil Meta Quest 3 do IWER: os treze passos
// na ordem, só com a ação real; varinha ausente até a coleta no pedestal; um feitiço liberado por
// vez; páginas bloqueadas; pular libera tudo e refazer recomeça; desenho em VR com as duas mãos.
// Com CAPTURAS=<pasta>, grava imagens do grimório.

const ORDEM = ['andar', 'girar', 'correr', 'aparato', 'grimorio', 'varinha', 'levioso', 'expelliarmus', 'accio',
  'wingardium-leviosa', 'protego', 'estacao', 'estupefaca'];

async function abrir(browser, url, erros) {
  const pagina = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  pagina.setDefaultTimeout(30000);
  pagina.on('pageerror', (e) => erros.push(String(e)));
  await pagina.addInitScript({
    content:
      fs.readFileSync(require.resolve('iwer/build/iwer.min.js'), 'utf8') +
      ";IWER.metaQuest3.controllerConfig.layout.left.gamepad.buttons.splice(7,9,null,null,null,null,null,{id:'menu',type:'binary'}); window.device=new IWER.XRDevice(IWER.metaQuest3); device.installRuntime({forceInstall:true});",
  });
  await pagina.goto(url);
  await pagina.waitForFunction(() =>
    document.querySelector('a-scene')?.renderStarted &&
    ['#field-bounds', '#training-dummy', '#grimorio-livro'].every((s) => document.querySelector(s).getObject3D('mesh')) &&
    document.querySelector('#grimorio').components.grimorio.paginasModelo &&
    document.querySelector('a-scene').components['tutorial-pratico']?.ativo);
  await pagina.evaluate(() => {
    const scene = document.querySelector('a-scene');
    const q = window.qa = {
      scene, log: [], feiticos: [],
      tut: () => scene.components['tutorial-pratico'],
      tracado: () => scene.components['tracado-varinha'],
      livro: () => document.querySelector('#grimorio').components.grimorio,
      pedestal: () => document.querySelector('#pedestal-varinha').components['varinha-pedestal'],
      rig: () => document.querySelector('#player-rig').object3D,
      loco: () => document.querySelector('#player-rig').components['locomocao-jogador'],
      painel: () => document.querySelector('#vr-menu').components['menu-painel'],
      etapa: () => q.tut().etapaAtual()?.id ?? null,
      lancador: () => document.querySelector('#lancador-treino'),
      tiros: 0,
      sinal: () => q.tut().sinal.visible,
      portao: () => document.querySelector('#portao-prova').components['portao-prova'].fechado,
      // Responde ao próximo tiro do espantalho e devolve o retorno do grimório. `erguer` e `baixar`
      // recebem a escolha entre teclado simulado e controle.
      async tentar(modo, erguer = () => scene.emit('protego-inicio'), baixar = () => scene.emit('protego-fim')) {
        const escudo = scene.components['escudo-protego'];
        const quadro = () => new Promise((r) => (scene.renderer.xr.getSession?.() ?? window).requestAnimationFrame(r));
        const limite = performance.now() + 15000;
        const ate = async (f) => {
          while (!f()) {
            if (performance.now() > limite) throw new Error('tentativa sem resposta: ' + modo);
            await quadro();
          }
        };
        const fim = new Promise((r) => {
          for (const nome of ['protego-bloqueio', 'jogador-atingido']) scene.addEventListener(nome, r, { once: true });
        });
        let resolvido = false;
        fim.then(() => { resolvido = true; });
        if (modo === 'soltou') scene.addEventListener('protego-bloqueio', () => baixar(), { once: true });
        const antes = q.tiros;
        await ate(() => q.tiros > antes);
        const bola = escudo.projeteis.at(-1);
        const falta = () => (bola.malha.position.distanceTo(escudo.centro) - 0.9) / bola.velocidade;
        if (modo === 'cedo') {
          erguer();
          await quadro();
          baixar();
        } else if (modo !== 'nada') {
          await ate(() => falta() < (modo === 'comum' ? 0.4 : 0.12));
          erguer();
        }
        await ate(() => resolvido);
        await quadro();
        if (modo === 'certo') await ate(() => q.tut().concluindo || !q.tut().ativo);
        const texto = q.estado();
        baixar();
        return texto;
      },
      estado: () => q.tut().estado?.texto ?? null,
      naMao: () => document.querySelector('#wand').object3D.visible,
      posicionar(x, z) { q.rig().position.set(x, 0, z); q.loco().parar(); q.loco().recarga = 0; },
      pontos: (f) => AFRAME.components['tracado-varinha'].gestos.find((g) => g.feitico === f).pontos,
      // Traço do modo de mesa, pela mesma entrada usada pelo mouse.
      desenhar(f) {
        const pts = q.pontos(f);
        const t = q.tracado();
        const p = new THREE.Vector3();
        let agora = performance.now();
        const por = ([x, y]) => p.set((x - 0.5) * 0.5, 1.2 + y * 0.5, -1);
        for (let i = 1; i < pts.length; i++) {
          for (let k = 0; k <= 12; k++) {
            const s = k / 12;
            por([0, 1].map((e) => pts[i - 1][e] + (pts[i][e] - pts[i - 1][e]) * s));
            t.tracarMesa(p, true, agora += 16);
          }
        }
        t.tracarMesa(p, false, agora + 300);
        return t.armed?.feitico ?? null;
      },
      mirar(alvo, altura) {
        const mao = document.querySelector('#wand-hand').object3D;
        q.rig().updateMatrixWorld(true);
        const destino = document.querySelector(alvo).object3D.getWorldPosition(new THREE.Vector3());
        destino.y += altura;
        const local = mao.parent.worldToLocal(destino).sub(mao.position);
        mao.rotation.set(Math.atan2(local.y, Math.hypot(local.x, local.z)), Math.atan2(-local.x, -local.z), 0);
      },
    };
    for (const nome of ['tutorial-inicio', 'tutorial-etapa', 'tutorial-fim']) {
      scene.addEventListener(nome, (e) => q.log.push({ nome, ...e.detail }));
    }
    scene.addEventListener('projetil-lancado', () => { q.tiros++; });
    scene.addEventListener('feitico-disparado', (e) => q.feiticos.push(e.detail.feitico));
  });
  return pagina;
}

comNavegador(async (browser, url) => {
  const erros = [];
  const pagina = await abrir(browser, url, erros);
  const ev = (fn, arg) => pagina.evaluate(fn, arg);
  const esperarEtapa = async (id) => {
    try {
      await pagina.waitForFunction((i) => qa.etapa() === i, id);
    } catch (e) {
      throw new Error(`parado em ${await ev(() => `${qa.etapa()} · ${qa.estado()}`)}; esperado ${id}`);
    }
  };
  const foto = async (nome) => {
    if (process.env.CAPTURAS) await pagina.screenshot({ path: path.join(process.env.CAPTURAS, nome + '.png') });
  };

  // ---------------------------------------------------------------- mesa, sem varinha
  assert.equal(await ev(() => qa.etapa()), 'andar');
  await pagina.waitForTimeout(500);
  await foto('mesa-andar');
  assert.deepEqual(await ev(() => [qa.naMao(), qa.pedestal().guardada, qa.livro().indice,
    qa.livro().el.object3D.visible, qa.desenhar('levioso'), qa.tracado().drawing]),
  [false, true, -1, true, null, false], 'sem varinha: nada na mão nem traço');

  await pagina.keyboard.down('KeyW');
  await esperarEtapa('girar');
  await pagina.keyboard.up('KeyW');
  await ev(() => { document.querySelector('#head').components['look-controls'].yawObject.rotation.y += 0.6; });
  await pagina.waitForTimeout(300);
  await foto('mesa-girado');
  await esperarEtapa('correr');
  await ev(() => { document.querySelector('#head').components['look-controls'].yawObject.rotation.y = 0; qa.posicionar(0, 2); });

  await pagina.keyboard.down('KeyW');
  await pagina.waitForTimeout(800);
  assert.equal(await ev(() => qa.etapa()), 'correr', 'andar sem correr não conclui');
  await pagina.keyboard.down('Shift');
  await esperarEtapa('aparato');
  await pagina.keyboard.up('Shift');
  await pagina.keyboard.up('KeyW');

  await ev(() => { qa.posicionar(0, 1); qa.loco().recarga = 5; });
  await pagina.keyboard.press('KeyR');
  await pagina.waitForTimeout(300);
  assert.equal(await ev(() => qa.etapa()), 'aparato', 'Aparato recusado não conclui');
  await ev(() => { qa.loco().recarga = 0; });
  await pagina.keyboard.press('KeyR');
  await esperarEtapa('grimorio');

  // Virar a página (nos dois sentidos) mostra já a lição seguinte, sem passar por feitiço bloqueado.
  await pagina.keyboard.press('KeyE');
  assert.deepEqual(await ev(() => [qa.etapa(), qa.livro().indice, qa.livro().licao.titulo]),
    ['varinha', -1, 'Pegue a varinha']);
  for (const tecla of ['KeyE', 'KeyQ', 'KeyQ']) {
    await pagina.keyboard.press(tecla);
    assert.equal(await ev(() => qa.livro().indice), -1, 'sem feitiço aprendido, o livro fica na lição');
  }

  // ---------------------------------------------------------------- pedestal
  await ev(() => qa.posicionar(0, 0));
  await pagina.waitForTimeout(400);
  await foto('mesa-pedestal');
  assert.equal(await ev(() => qa.naMao()), false, 'longe do pedestal, nada acontece');
  await ev(() => qa.posicionar(1.2, -1.1));
  await pagina.waitForFunction(() => qa.naMao());
  assert.equal(await ev(() => qa.pedestal().grupo.visible), false);
  await esperarEtapa('levioso');
  await ev(() => qa.posicionar(0, 0));

  // ---------------------------------------------------------------- feitiços
  assert.deepEqual(await ev(() => [qa.desenhar('bombarda'), qa.estado()]),
    [null, 'Bombarda ainda não! Desenhe Levioso'], 'feitiço fora da vez é recusado');
  // Folhear sai da lição, que volta sozinha.
  await pagina.keyboard.press('KeyE');
  assert.deepEqual(await ev(() => [qa.livro().indice, qa.livro().bloqueada(0), qa.livro().bloqueada(1)]), [0, false, true]);
  await pagina.waitForFunction(() => qa.livro().indice === -1, null, { timeout: 15000 });

  for (const [feitico, proxima] of [['levioso', 'expelliarmus'], ['expelliarmus', 'accio']]) {
    // Acerto de outro feitiço ou fora do boneco não conta.
    await ev((f) => {
      document.querySelector('#training-dummy').emit('feitico-acerto', { feitico: 'bombarda' }, true);
      document.querySelector('.objeto-lancavel').emit('feitico-acerto', { feitico: f }, true);
    }, feitico);
    assert.equal(await ev(() => qa.tut().concluindo), 0);
    await ev(() => qa.mirar('#training-dummy', 1.15));
    assert.equal(await ev((f) => qa.desenhar(f), feitico), feitico);
    assert.match(await ev(() => qa.estado()), /./);
    await pagina.waitForTimeout(300);
    await foto('mesa-' + feitico);
    await pagina.keyboard.press('Space');
    await esperarEtapa(proxima);
    await pagina.waitForTimeout(2500);
  }

  // Accio no balde, com Espaço segurado (puxada automática do modo de mesa).
  await ev(() => qa.mirar('#objetos-lancaveis > :nth-child(6)', 0.2));
  assert.equal(await ev(() => qa.desenhar('accio')), 'accio');
  await pagina.keyboard.down('Space');
  await esperarEtapa('wingardium-leviosa');
  await pagina.keyboard.up('Space');
  await pagina.waitForTimeout(1500);

  // Wingardium no caixote: erguer e soltar.
  await ev(() => qa.mirar('#objetos-lancaveis > :nth-child(1)', 0.3));
  assert.equal(await ev(() => qa.desenhar('wingardium-leviosa')), 'wingardium-leviosa');
  await pagina.keyboard.down('Space');
  await pagina.waitForFunction(() => /Erguido/.test(qa.estado()));
  await pagina.waitForTimeout(500);
  await foto('mesa-wingardium');
  await pagina.keyboard.up('Space');
  await esperarEtapa('protego');

  assert.equal(await ev(() => qa.desenhar('crucio')), null, 'antes do fim, os demais seguem bloqueados');
  await pagina.keyboard.down('KeyF');
  await esperarEtapa('estacao');
  await pagina.keyboard.up('KeyF');

  // ---------------------------------------------------------------- estação e Estupefaça
  await pagina.waitForTimeout(1500);
  await ev(() => { document.querySelector('#head').components['look-controls'].yawObject.rotation.y = -1.45; });
  await pagina.waitForTimeout(400);
  await foto('mesa-estacao');
  assert.deepEqual(await ev(() => [qa.sinal(), qa.tiros, qa.portao()]), [true, 0, true], 'sinal no piso e nenhum tiro');
  await ev(() => {
    document.querySelector('#head').components['look-controls'].yawObject.rotation.y = -0.2;
    qa.posicionar(4, 0.5);
  });
  await esperarEtapa('estupefaca');
  assert.equal(await ev(() => qa.tiros), 0);
  await pagina.waitForTimeout(200);
  assert.equal(await ev(() => qa.sinal()), false, 'dentro da estação, o sinal some');
  for (const [modo, texto] of [['nada', /^Tarde/], ['cedo', /^Cedo/], ['comum', /^Bloqueio comum/], ['soltou', /não solte/]]) {
    assert.match(await ev((m) => qa.tentar(m), modo), texto, modo);
    if (modo === 'nada') await foto('mesa-estupefaca');
  }
  assert.deepEqual(await ev(() => [qa.tut().tentativas, qa.etapa(), qa.portao()]), [4, 'estupefaca', true]);

  // Fora da estação, o livro manda voltar e nada conta.
  await ev(() => qa.posicionar(2, 0.5));
  await pagina.waitForFunction(() => qa.estado() === 'Volte ao círculo de luz' && qa.sinal());
  await pagina.waitForTimeout(1200);
  const fora = await ev(() => qa.tiros);
  await pagina.waitForTimeout(3000);
  assert.deepEqual(await ev(() => [qa.tiros, qa.tut().tentativas, qa.estado()]), [fora, 4, 'Volte ao círculo de luz']);
  await ev(() => qa.posicionar(4, 0.5));
  await pagina.waitForFunction(() => qa.estado() === 'Olhe para o espantalho' && !qa.sinal());
  assert.match(await ev(() => qa.tentar('certo')), /^✓ Estupefaça/);
  await pagina.waitForFunction(() => qa.log.some((e) => e.nome === 'tutorial-fim'));
  await ev(() => qa.posicionar(0, 0));
  await pagina.waitForTimeout(400);
  await foto('mesa-fim');
  assert.deepEqual(await ev(() => qa.log.filter((e) => e.concluida).map((e) => e.id)), ORDEM);
  assert.equal(await ev(() => qa.log.find((e) => e.nome === 'tutorial-fim').pulado), false);
  await pagina.waitForFunction(() => !qa.livro().licao, null, { timeout: 15000 });
  for (const f of ['bombarda', 'crucio', 'confringo', 'diffindo']) {
    assert.equal(await ev((x) => { qa.tracado().suspender(); return qa.desenhar(x); }, f), f);
  }
  assert.deepEqual(await ev(() => [qa.tut().ativo, qa.tracado().permitidos, qa.livro().aprendidos, qa.livro().indice]),
    [false, null, null, 0]);
  console.log('PASS mesa: treze passos, varinha no pedestal, um feitiço por vez, Estupefaça e liberação final');

  // ---------------------------------------------------------------- pular e refazer pelo painel
  const clicar = (id) => ev((id) => {
    const painel = qa.painel();
    painel.abrir('abas');
    painel.selecionarAba('tutorial');
    painel.desenhar();
    painel.regioes.find((r) => r.id === id).onClick();
  }, id);
  await clicar('tutorial-refazer');
  assert.deepEqual(await ev(() => [qa.tut().ativo, qa.etapa(), qa.naMao(), qa.pedestal().guardada, qa.livro().bloqueada(0)]),
    [true, 'andar', false, true, true]);
  await clicar('tutorial-pular');
  assert.deepEqual(await ev(() => [qa.tut().ativo, qa.naMao(), qa.pedestal().guardada, qa.livro().licao,
    qa.livro().bloqueada(7), qa.desenhar('confringo'), qa.log.at(-1)]),
  [false, true, false, null, false, 'confringo', { nome: 'tutorial-fim', pulado: true }]);

  // Pular na ida à estação remove o sinal; refazer recomeça sem ele.
  const irPara = (id) => ev((id) => qa.tut().entrarEtapa(AFRAME.components['tutorial-pratico'].ETAPAS.findIndex((e) => e.id === id)), id);
  await ev(() => qa.painel().fechar());
  for (const acao of ['pular', 'refazer']) {
    await ev(() => { qa.tut().refazer(); qa.posicionar(0, 0); });
    await irPara('estacao');
    await pagina.waitForFunction(() => qa.sinal());
    await ev((a) => qa.tut()[a](), acao);
    await pagina.waitForFunction(() => !qa.sinal());
    assert.equal(await ev(() => qa.etapa()), acao === 'pular' ? null : 'andar');
  }

  // Desistência: antes de cinco tentativas, virar a página não conclui; depois, termina o tutorial.
  await ev(() => { qa.log.length = 0; qa.posicionar(4, 0.5); });
  await irPara('estupefaca');
  for (let i = 0; i < 5; i++) {
    await pagina.keyboard.press('KeyE');
    assert.equal(await ev(() => qa.etapa()), 'estupefaca', `a página não conclui com ${i} tentativas`);
    assert.match(await ev(() => qa.tentar('nada')), /^Tarde/);
  }
  await pagina.waitForFunction(() => /^Passo opcional: .*vire a página/.test(qa.livro().licao.dica));
  await ev(() => qa.livro().irParaLicao());
  await pagina.waitForTimeout(200);
  await foto('mesa-desistencia');
  await pagina.keyboard.press('KeyE');
  assert.deepEqual(await ev(() => [qa.tut().ativo, qa.sinal(), qa.log.at(-1)]),
    [false, false, { nome: 'tutorial-fim', pulado: false }]);
  await pagina.waitForFunction(() => !qa.portao());
  console.log('PASS Estupefaça: pular e refazer limpos, desistência após cinco tentativas');
  console.log('PASS painel: refazer recomeça e pular libera tudo');
  await pagina.close();

  // ---------------------------------------------------------------- Quest 3, nas duas mãos
  for (const mao of ['right', 'left']) {
    const vr = await abrir(browser, url, erros);
    await vr.locator('.a-enter-vr-button').click();
    await vr.waitForFunction(() => qa.scene.is('vr-mode') && qa.painel().visivel());
    const passos = await vr.evaluate(async (mao) => {
      const sessao = qa.scene.renderer.xr.getSession();
      // Painel inicial: segue o olhar que se afasta e o evento de recentralização.
      const quadros = async (n) => { while (n-- > 0) await new Promise((r) => sessao.requestAnimationFrame(r)); };
      const olhar = async (graus) => {
        const a = THREE.MathUtils.degToRad(graus);
        device.quaternion.set(0, Math.sin(a / 2), 0, Math.cos(a / 2));
        await quadros(5);
        // Painel e cabeça no referencial do jogador; 0° é para a frente, positivo à esquerda.
        const { x, z } = qa.painel().el.object3D.position;
        const d = Math.atan2(-(x - device.position.x), -(z - device.position.z)) - a;
        return Math.abs(Math.round(THREE.MathUtils.radToDeg(Math.atan2(Math.sin(d), Math.cos(d)))));
      };
      const painelSegue = [await olhar(0), await olhar(20), await olhar(100), await olhar(-120)];
      await olhar(0);
      qa.painel().el.object3D.position.x += 0.4;
      qa.scene.renderer.xr.getReferenceSpace().dispatchEvent(new Event('reset'));
      painelSegue.push(await olhar(0));
      const livroMao = mao === 'right' ? 'left' : 'right';
      const frames = async (n = 2) => { while (n-- > 0) await new Promise((r) => sessao.requestAnimationFrame(r)); };
      const botao = async (id, v, lado = mao) => { device.controllers[lado].updateButtonValue(id, v); await frames(3); };
      const apertar = async (id, lado) => { await botao(id, 1, lado); await botao(id, 0, lado); };
      const ate = async (id, max = 900) => {
        for (let i = 0; i < max && qa.etapa() !== id; i++) await frames(1);
        return qa.etapa();
      };
      const esq = device.controllers.left;
      const dir = device.controllers.right;
      const ctl = device.controllers[mao];
      const r = { painelSegue };
      await apertar('trigger', mao);
      // Sem apertar ☰: com a mão escolhida, o painel fecha e a lição aparece.
      r.painelFechado = !qa.painel().visivel();
      device.controllers[livroMao].position.set(livroMao === 'left' ? -0.2 : 0.2, 1.25, -0.4);
      ctl.position.set(0, 1.2, -0.25);
      await frames(4);
      r.livroVisivel = qa.livro().el.object3D.visible;
      r.semVarinha = !qa.naMao();
      r.dica = qa.livro().licao.dica;
      esq.updateAxes('thumbstick', 0, -1);
      r.girar = await ate('girar');
      esq.updateAxes('thumbstick', 0, 0);
      dir.updateAxes('thumbstick', 1, 0);
      await frames(3);
      dir.updateAxes('thumbstick', 0, 0);
      r.correr = await ate('correr');
      qa.rig().rotation.y = 0;
      qa.posicionar(0, 3);
      esq.updateAxes('thumbstick', 0, -1);
      await frames(3);
      await apertar('thumbstick', 'left');
      r.aparato = await ate('aparato');
      esq.updateAxes('thumbstick', 0, 0);
      await frames(10);
      qa.posicionar(0, 0);
      r.dicaAparato = qa.livro().licao.dica;
      await apertar('a-button', 'right');
      r.grimorio = await ate('grimorio');
      await apertar('trigger', livroMao);
      r.varinha = await ate('varinha');
      qa.posicionar(1.2, -1.1);
      r.levioso = await ate('levioso');
      r.naMao = qa.naMao();
      qa.posicionar(0, 0);
      const desenhar = async (f) => {
        const pts = qa.pontos(f);
        ctl.quaternion.set(0, 0, 0, 1);
        const por = ([x, y]) => ctl.position.set((x - 0.5) * 0.46, 1.13 + y * 0.46, -0.32);
        por(pts[0]);
        await frames(3);
        await botao('trigger', 1);
        for (let i = 1; i < pts.length; i++) {
          for (let k = 1; k <= 4; k++) {
            por([0, 1].map((e) => pts[i - 1][e] + (pts[i][e] - pts[i - 1][e]) * k / 4));
            await frames(1);
          }
        }
        await botao('trigger', 0);
        return qa.tracado().armed?.feitico ?? null;
      };
      r.recusado = await desenhar('expelliarmus');
      r.preparado = await desenhar('levioso');
      ctl.position.set(0, 1.2, -0.25);
      await frames(3);
      await apertar('squeeze', mao);
      r.expelliarmus = await ate('expelliarmus');
      // Estupefaça com o botão do Protego, no controle.
      qa.tut().entrarEtapa(AFRAME.components['tutorial-pratico'].ETAPAS.findIndex((e) => e.id === 'estacao'));
      await frames(3);
      r.sinal = qa.sinal();
      qa.posicionar(4, 0.5);
      r.estupefaca = await ate('estupefaca');
      const protego = (v) => device.controllers.right.updateButtonValue('b-button', v);
      r.dicaProtego = qa.livro().licao.dica;
      r.contraAtaque = await qa.tentar('certo', () => protego(1), () => protego(0));
      return r;
    }, mao);
    assert.deepEqual(passos, {
      painelSegue: [0, 20, 0, 0, 0], painelFechado: true, livroVisivel: true, semVarinha: true, dica: 'Empurre o analógico esquerdo',
      dicaAparato: 'Aperte o botão A: salto rápido',
      dicaProtego: 'Deixe o tiro chegar perto. Aí segure o botão B e não solte',
      girar: 'girar', correr: 'correr', aparato: 'aparato', grimorio: 'grimorio', varinha: 'varinha',
      levioso: 'levioso', naMao: true, recusado: null, preparado: 'levioso', expelliarmus: 'expelliarmus',
      sinal: true, estupefaca: 'estupefaca', contraAtaque: '✓ Estupefaça! Alvo atordoado',
    });
    console.log(`PASS Quest 3 (IWER), varinha na mão ${mao}: do primeiro passo ao acerto do Levioso e Estupefaça`);
    await vr.close();
  }
  assert.deepEqual(erros, []);
}, { tutorial: true });
