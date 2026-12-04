const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { comNavegador } = require('./ambiente.cjs');

// Ensaio do painel flutuante no modo de mesa e no perfil Meta Quest 3 do IWER:
// abas, clique, escolha da mão no primeiro uso, Y para abrir e fechar, arraste
// pelo grip e bloqueio do traçado com o painel aberto.
// Com CAPTURAS=<pasta>, grava a textura de cada aba em PNG para conferência visual.
const capturas = process.env.CAPTURAS;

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
      document.querySelector('#vr-menu').components['menu-painel'],
  );

  // ---------------------------------------------------------------- mesa
  const visivel = () =>
    pagina.evaluate(() => document.querySelector('#vr-menu').object3D.visible);
  assert.equal(await visivel(), false);
  await pagina.keyboard.press('m');
  assert.equal(await visivel(), true);

  const abas = await pagina.evaluate(() =>
    document.querySelector('#vr-menu').components['menu-painel'].abas().map((a) => a.id),
  );
  assert.deepEqual(abas, ['introducao', 'controles', 'como-funciona', 'feiticos', 'microfone', 'casa']);

  // Clique do mouse no centro de uma aba, projetado da textura para a tela.
  const clicarRegiao = async (id) => {
    const ponto = await pagina.evaluate((alvo) => {
      const el = document.querySelector('#vr-menu');
      const painel = el.components['menu-painel'];
      painel.desenhar();
      const r = painel.regioes.find((x) => x.id === alvo);
      const { TEX } = AFRAME.components['menu-painel'];
      const geo = painel.mesh.geometry.parameters;
      const local = new THREE.Vector3(
        ((r.x + r.w / 2) / TEX.w - 0.5) * geo.width,
        (0.5 - (r.y + r.h / 2) / TEX.h) * geo.height,
        0,
      );
      const mundo = painel.mesh.localToWorld(local);
      mundo.project(el.sceneEl.camera);
      const rect = el.sceneEl.canvas.getBoundingClientRect();
      return {
        x: rect.left + ((mundo.x + 1) / 2) * rect.width,
        y: rect.top + ((1 - mundo.y) / 2) * rect.height,
      };
    }, id);
    await pagina.mouse.click(ponto.x, ponto.y);
  };
  const abaAtiva = () =>
    pagina.evaluate(() => document.querySelector('#vr-menu').components['menu-painel'].abaAtiva);

  for (const id of abas) {
    await clicarRegiao(`aba-${id}`);
    assert.equal(await abaAtiva(), id, `clique na aba ${id}`);
    if (capturas) {
      await pagina.waitForTimeout(150);
      const png = await pagina.evaluate(() => {
        const painel = document.querySelector('#vr-menu').components['menu-painel'];
        painel.desenhar();
        return painel.canvas.toDataURL('image/png');
      });
      fs.mkdirSync(capturas, { recursive: true });
      fs.writeFileSync(path.join(capturas, `aba-${id}.png`), Buffer.from(png.split(',')[1], 'base64'));
    }
  }
  if (capturas) await pagina.screenshot({ path: path.join(capturas, 'mesa.png') });

  // Troca de feitiço na aba de feitiços.
  await clicarRegiao('aba-feiticos');
  const tiles = await pagina.evaluate(() => {
    const painel = document.querySelector('#vr-menu').components['menu-painel'];
    painel.desenhar();
    return painel.regioes.filter((r) => /^b\d+$/.test(r.id)).map((r) => r.id);
  });
  assert.equal(tiles.length, 8);
  await clicarRegiao(tiles[5]);
  assert.equal(
    await pagina.evaluate(() => document.querySelector('#vr-menu').components['menu-painel'].feiticoSelecionado),
    5,
  );

  await clicarRegiao('fechar');
  assert.equal(await visivel(), false);
  console.log('Mesa: M abre, seis abas por clique, oito feitiços e fechar.');

  // ---------------------------------------------------------------- Quest 3
  await pagina.locator('.a-enter-vr-button').click();
  await pagina.waitForFunction(() => document.querySelector('a-scene').is('vr-mode'));
  await pagina.waitForFunction(() => document.querySelector('#vr-menu').object3D.visible);
  await pagina.evaluate(() => {
    const scene = document.querySelector('a-scene');
    const session = scene.renderer.xr.getSession();
    window.qa = {
      scene,
      log: [],
      async frames(n = 2) {
        while (n-- > 0) await new Promise((r) => session.requestAnimationFrame(r));
      },
      async botao(id, v, lado = 'right') {
        device.controllers[lado].updateButtonValue(id, v);
        await this.frames(3);
      },
      painel: () => document.querySelector('#vr-menu').components['menu-painel'],
      // Aponta o controle para um ponto da textura (px) do painel.
      async apontar(lado, px, py) {
        const painel = this.painel();
        const { TEX } = AFRAME.components['menu-painel'];
        const geo = painel.mesh.geometry.parameters;
        const alvo = painel.mesh.localToWorld(
          new THREE.Vector3((px / TEX.w - 0.5) * geo.width, (0.5 - py / TEX.h) * geo.height, 0),
        );
        const rig = document.querySelector('#player-rig').object3D;
        rig.updateMatrixWorld();
        const alvoRig = rig.worldToLocal(alvo.clone());
        const ctl = device.controllers[lado];
        ctl.position.set(lado === 'left' ? -0.2 : 0.2, 1.3, -0.2);
        const dir = alvoRig.clone().sub(new THREE.Vector3(ctl.position.x, ctl.position.y, ctl.position.z)).normalize();
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir);
        ctl.quaternion.set(q.x, q.y, q.z, q.w);
        await this.frames(3);
      },
    };
    for (const evt of ['feitico-reconhecido', 'feitico-disparado', 'feitico-cancelado', 'tracado-iniciado']) {
      scene.addEventListener(evt, () => qa.log.push(evt));
    }
  });
  assert.equal(await pagina.evaluate(() => qa.painel().modo), 'mao');

  // Primeiro uso: o gatilho do controle esquerdo escolhe a mão e o painel passa à Introdução.
  await pagina.evaluate(async () => {
    await qa.botao('trigger', 1, 'left');
    await qa.botao('trigger', 0, 'left');
  });
  assert.equal(await pagina.locator('#handedness').inputValue(), 'left');
  assert.deepEqual(
    await pagina.evaluate(() => [qa.painel().modo, qa.painel().abaAtiva, qa.painel().visivel()]),
    ['abas', 'introducao', true],
  );

  // Gatilho sobre uma aba troca a aba e não gera feitiço.
  const regiao = (id) =>
    pagina.evaluate((alvo) => {
      const painel = qa.painel();
      painel.desenhar();
      const r = painel.regioes.find((x) => x.id === alvo);
      return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
    }, id);
  for (const lado of ['right', 'left']) {
    const r = await regiao(lado === 'right' ? 'aba-controles' : 'aba-feiticos');
    await pagina.evaluate(async ({ lado, r }) => {
      await qa.apontar(lado, r.x, r.y);
      await qa.botao('trigger', 1, lado);
      await qa.botao('trigger', 0, lado);
    }, { lado, r });
  }
  assert.equal(await pagina.evaluate(() => qa.painel().abaAtiva), 'feiticos');
  if (capturas) await pagina.screenshot({ path: path.join(capturas, 'quest.png') });

  // Grip sobre o painel arrasta a janela; ao soltar, ela fica.
  const antes = await pagina.evaluate(() => qa.painel().el.object3D.position.toArray());
  await pagina.evaluate(async () => {
    await qa.apontar('right', 768, 60);
    await qa.botao('squeeze', 1, 'right');
    const ctl = device.controllers.right;
    ctl.position.set(0.6, 1.5, -0.2);
    await qa.frames(4);
    await qa.botao('squeeze', 0, 'right');
    ctl.position.set(0.2, 1.3, -0.2);
    await qa.frames(4);
  });
  const depois = await pagina.evaluate(() => qa.painel().el.object3D.position.toArray());
  const deslocamento = Math.hypot(...depois.map((v, i) => v - antes[i]));
  assert(deslocamento > 0.2, `o painel deveria ter sido arrastado (${deslocamento.toFixed(3)} m)`);
  if (capturas) await pagina.screenshot({ path: path.join(capturas, 'quest-arrastado.png') });

  // Pegar fora do centro sem mover não faz a janela saltar, e o ponto pego segue o raio.
  const arraste = await pagina.evaluate(async () => {
    const painel = qa.painel();
    const ctl = device.controllers.right;
    const resultados = [];
    for (const [px, py] of [[1390, 140], [100, 850]]) {
      await qa.apontar('right', px, py);
      const antes = painel.el.object3D.position.clone();
      await qa.botao('squeeze', 1, 'right');
      const salto = painel.el.object3D.position.distanceTo(antes);
      const { local, distancia } = painel.arrasto;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.15, 0.4, 0));
      ctl.position.set(-0.25, 1.5, -0.1);
      ctl.quaternion.set(q.x, q.y, q.z, q.w);
      await qa.frames(4);
      const esperado = new THREE.Vector3(-0.25, 1.5, -0.1).add(
        new THREE.Vector3(0, 0, -1).applyQuaternion(q).multiplyScalar(distancia),
      );
      const erro = painel.mesh.localToWorld(local.clone()).distanceTo(esperado);
      await qa.botao('squeeze', 0, 'right');
      resultados.push({ salto, erro });
    }
    return resultados;
  });
  for (const { salto, erro } of arraste) {
    assert(salto < 0.001, `salto ao pegar: ${(salto * 100).toFixed(2)} cm`);
    assert(erro < 0.001, `ponto pego fora do raio: ${(erro * 100).toFixed(2)} cm`);
  }

  // Y fecha e abre; com o painel aberto, gatilho e grip não conjuram.
  await pagina.evaluate(async () => {
    await qa.botao('y-button', 1, 'left');
    await qa.botao('y-button', 0, 'left');
  });
  assert.equal(await visivel(), false);
  await pagina.evaluate(async () => {
    await qa.botao('y-button', 1, 'left');
    await qa.botao('y-button', 0, 'left');
  });
  assert.equal(await visivel(), true);
  assert.equal(await pagina.evaluate(() => qa.painel().modo), 'abas');
  assert.deepEqual(await pagina.evaluate(() => qa.log), []);
  console.log('Quest 3: escolha da mão, abas pelo gatilho, arraste pelo grip e Y para abrir e fechar.');

  assert.deepEqual(erros, []);
});
