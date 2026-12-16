const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { comNavegador } = require('./ambiente.cjs');

// Ensaio da troca de botões na aba Controles, no perfil Meta Quest 3 do IWER, com a varinha em cada
// mão. Com CAPTURAS=<pasta>, grava as telas da aba.

const CHAVE = 'hpb.controles';
const PADRAO = { aparato: 'right:4', protego: 'right:5', menu: 'left:12', correr: 'left:3' };

async function abrir(contexto, url, erros, inicio) {
  const pagina = await contexto.newPage({ viewport: { width: 1280, height: 720 } });
  pagina.setDefaultTimeout(30000);
  pagina.on('pageerror', (e) => erros.push(String(e)));
  await pagina.addInitScript({
    content:
      fs.readFileSync(require.resolve('iwer/build/iwer.min.js'), 'utf8') +
      ";IWER.metaQuest3.controllerConfig.layout.left.gamepad.buttons.splice(7,9,null,null,null,null,null,{id:'menu',type:'binary'}); window.device=new IWER.XRDevice(IWER.metaQuest3); device.installRuntime({forceInstall:true});",
  });
  if (inicio) await pagina.addInitScript(inicio);
  await pagina.goto(url);
  await pronta(pagina);
  return pagina;
}

const pronta = (pagina) => pagina.waitForFunction(() =>
  document.querySelector('a-scene')?.renderStarted &&
  document.querySelector('#field-bounds').getObject3D('mesh') &&
  document.querySelector('#vr-menu').components['menu-painel']);
const mapa = (pagina) => pagina.evaluate(() => AFRAME.components['entrada-controles'].mapa.atual);

async function entrarVR(pagina, mao) {
  await pagina.locator('.a-enter-vr-button').click();
  await pagina.waitForFunction(() => document.querySelector('a-scene').is('vr-mode') &&
    document.querySelector('#vr-menu').object3D.visible);
  await pagina.evaluate(async (mao) => {
    const scene = document.querySelector('a-scene');
    const session = scene.renderer.xr.getSession();
    const qa = window.qa = {
      log: [], avisos: [],
      painel: () => document.querySelector('#vr-menu').components['menu-painel'],
      entrada: () => scene.components['entrada-controles'],
      async frames(n = 3) { while (n-- > 0) await new Promise((r) => session.requestAnimationFrame(r)); },
      async botao(id, v, lado) { device.controllers[lado].updateButtonValue(id, v); await this.frames(); },
      async apertar(id, lado) { await this.botao(id, 1, lado); await this.botao(id, 0, lado); },
      // Nomes dos eventos de ação emitidos pelo aperto.
      async acoes(id, lado) { this.log.length = 0; await this.apertar(id, lado); return [...this.log].sort(); },
      regiao(id) { this.painel().desenhar(); return this.painel().regioes.find((r) => r.id === id); },
      // Aponta o controle para o botão do painel e aperta o gatilho.
      async clicar(id, lado) {
        const r = this.regiao(id);
        const p = this.painel();
        const { TEX } = AFRAME.components['menu-painel'];
        const { width, height } = p.mesh.geometry.parameters;
        const alvo = p.mesh.localToWorld(new THREE.Vector3(
          ((r.x + r.w / 2) / TEX.w - 0.5) * width, (0.5 - (r.y + r.h / 2) / TEX.h) * height, 0));
        const rig = document.querySelector('#player-rig').object3D;
        rig.updateMatrixWorld();
        rig.worldToLocal(alvo);
        const ctl = device.controllers[lado];
        ctl.position.set(lado === 'left' ? -0.2 : 0.2, 1.3, -0.2);
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1),
          alvo.sub(new THREE.Vector3(ctl.position.x, ctl.position.y, ctl.position.z)).normalize());
        ctl.quaternion.set(q.x, q.y, q.z, q.w);
        await this.frames();
        await this.apertar('trigger', lado);
      },
      aviso() { return this.painel().avisoControles; },
      visivel() { return this.painel().visivel(); },
    };
    for (const nome of ['controle-menu', 'controle-dash', 'protego-inicio', 'protego-ativado', 'corrida']) {
      scene.addEventListener(nome, () => qa.log.push(nome));
    }
    for (const nome of ['feitico-disparado', 'tracado-iniciado', 'grimorio-pagina', 'dash-inicio']) {
      scene.addEventListener(nome, () => qa.log.push(nome));
    }
    await qa.apertar('trigger', mao);
  }, mao);
}

async function abrirConfiguracao(pagina, mao) {
  await pagina.evaluate(async (mao) => {
    if (!qa.visivel()) {
      await qa.apertar('thumbstick', 'right');
    }
    await qa.clicar('aba-controles', mao);
    await qa.clicar('configurar-controles', mao);
  }, mao);
}

const trocar = (pagina, mao, acao, id, lado) => pagina.evaluate(async ({ mao, acao, id, lado }) => {
  await qa.clicar('botao-' + acao, mao);
  const esperando = qa.entrada().captura?.acao ?? null;
  const log = await qa.acoes(id, lado);
  return { esperando, log, aviso: qa.aviso(), visivel: qa.visivel() };
}, { mao, acao, id, lado });

comNavegador(async (browser, url) => {
  const erros = [];
  const foto = async (pagina, nome) => {
    if (!process.env.CAPTURAS) return;
    fs.mkdirSync(process.env.CAPTURAS, { recursive: true });
    const png = await pagina.evaluate(() => { qa.painel().desenhar(); return qa.painel().canvas.toDataURL('image/png'); });
    fs.writeFileSync(path.join(process.env.CAPTURAS, nome + '.png'), Buffer.from(png.split(',')[1], 'base64'));
  };

  for (const mao of ['right', 'left']) {
    const p = await abrir(browser, url, erros);
    assert.deepEqual(await mapa(p), PADRAO);
    await entrarVR(p, mao);
    await p.evaluate((mao) => qa.clicar('aba-controles', mao), mao);
    await foto(p, 'controles');
    await abrirConfiguracao(p, mao);
    await foto(p, 'configurar');

    // Botão livre: Aparato no Y, sem disparar nada.
    assert.deepEqual(await trocar(p, mao, 'aparato', 'y-button', 'left'),
      { esperando: 'aparato', log: [], aviso: 'Aparato agora em Y (esquerdo).', visivel: true });
    // Conflito: Aparato no B; o Protego fica com o Y.
    let r = await trocar(p, mao, 'aparato', 'b-button', 'right');
    assert.deepEqual([r.log, r.aviso], [[], 'Botões trocados: Aparato em B (direito) e Protego em Y (esquerdo).']);
    await foto(p, 'troca');
    // O ☰ é capturado sem fechar o painel; o menu herda o clique do analógico.
    r = await trocar(p, mao, 'correr', 'menu', 'left');
    assert.deepEqual([r.log, r.visivel], [[], true]);
    assert.deepEqual(await mapa(p), { aparato: 'right:5', protego: 'left:5', menu: 'left:3', correr: 'left:12' });

    // R3 é fixo: recusa e continua esperando; gatilho fora de botões e Grip não são capturados.
    r = await trocar(p, mao, 'menu', 'thumbstick', 'right');
    assert.deepEqual([r.log, r.aviso, r.visivel],
      [[], 'O clique no analógico direito é fixo. Aperte outro botão.', true]);
    assert.deepEqual(await p.evaluate(async (mao) => {
      qa.log.length = 0;
      for (const lado of ['left', 'right']) {
        device.controllers[lado].quaternion.set(0, 1, 0, 0);
        for (const id of ['trigger', 'squeeze']) await qa.apertar(id, lado);
      }
      const meio = qa.entrada().captura?.acao;
      await qa.clicar('botao-menu', mao);
      return [meio, qa.log, qa.entrada().captura];
    }, mao), ['menu', [], null], 'Gatilho e Grip livres na captura; o segundo clique cancela');
    assert.equal((await mapa(p)).menu, 'left:3');

    // Capacitivo (valor e toque sem `pressed`) não é capturado.
    assert.deepEqual(await p.evaluate(() => {
      const e = qa.entrada();
      e.capturar('menu');
      const lidos = [];
      const original = e.lerCaptura;
      const xr = e.el.sceneEl.renderer.xr;
      const sessao = xr.getSession;
      const toque = { pressed: false, touched: true, value: 1 };
      xr.getSession = () => ({ inputSources: [{ handedness: 'left',
        gamepad: { axes: [0, 0, 0, 0], buttons: Array.from({ length: 13 }, () => toque) } }] });
      e.lerCaptura = function (...a) { lidos.push(1); return original.apply(this, a); };
      e.tick(0, 16);
      delete e.lerCaptura;
      xr.getSession = sessao;
      const r = [lidos.length, e.captura?.acao];
      e.cancelarCaptura();
      return r;
    }), [1, 'menu']);

    // Trocar de aba, fechar o painel ou 10 s sem botão cancelam a captura.
    assert.deepEqual(await p.evaluate(async () => {
      const e = qa.entrada();
      const r = [];
      e.capturar('menu'); qa.painel().selecionarAba('casa'); r.push(e.captura);
      qa.painel().selecionarAba('controles');
      e.capturar('menu'); qa.painel().fechar(); r.push(e.captura);
      await qa.apertar('thumbstick', 'right'); qa.painel().abrirConfiguracao();
      e.capturar('menu');
      for (let i = 0; i < 101 && e.captura; i++) e.lerCaptura({ left: [], right: [] }, 100);
      r.push(e.captura);
      return r;
    }), [null, null, null]);

    // Com o painel fechado, cada botão faz só a ação configurada.
    await p.evaluate(() => qa.painel().fechar());
    const uso = await p.evaluate(async () => {
      qa.log.length = 0;
      const r = { b: await qa.acoes('b-button', 'right'), a: await qa.acoes('a-button', 'right') };
      r.y = await qa.acoes('y-button', 'left');
      r.correr = await qa.acoes('menu', 'left');
      r.menu = [await qa.acoes('thumbstick', 'left'), qa.visivel()];
      r.fixo = [await qa.acoes('thumbstick', 'right'), qa.visivel()];
      return r;
    });
    assert.deepEqual(uso, { b: ['controle-dash', 'dash-inicio'], a: [], y: ['protego-ativado', 'protego-inicio'], correr: ['corrida'],
      menu: [['controle-menu'], true], fixo: [['controle-menu'], false] });

    // O tutorial mostra o botão configurado.
    assert.deepEqual(await p.evaluate(async () => {
      const t = document.querySelector('a-scene').components['tutorial-pratico'];
      const livro = document.querySelector('#grimorio').components.grimorio;
      const dicas = [];
      t.refazer();
      for (const id of ['correr', 'aparato', 'protego']) {
        t.entrarEtapa(AFRAME.components['tutorial-pratico'].ETAPAS.findIndex((e) => e.id === id));
        dicas.push(livro.licao.dica);
      }
      AFRAME.components['entrada-controles'].mapa.atribuir('protego', 'left:4');
      await qa.frames();
      dicas.push(livro.licao.dica);
      t.pular();
      return dicas;
    }), ['Ande e aperte o botão ☰', 'Aperte o botão B: salto rápido', 'Segure o botão Y: escudo', 'Segure o botão X: escudo']);

    // Persistência e restauração.
    await p.reload();
    await pronta(p);
    assert.deepEqual(await mapa(p), { aparato: 'right:5', protego: 'left:4', menu: 'left:3', correr: 'left:12' });
    await entrarVR(p, mao);
    await abrirConfiguracao(p, mao);
    await p.evaluate((mao) => qa.clicar('restaurar-controles', mao), mao);
    assert.deepEqual(await mapa(p), PADRAO);
    assert.equal(await p.evaluate(() => qa.aviso()), 'Botões padrão restaurados.');
    await p.evaluate(() => qa.painel().fechar());
    assert.deepEqual(await p.evaluate(async () => [await qa.acoes('a-button', 'right'), await qa.acoes('b-button', 'right')]),
      [['controle-dash', 'dash-inicio'], ['protego-ativado', 'protego-inicio']]);
    await p.close();
    console.log(`PASS Quest 3 (IWER), varinha na mão ${mao}: captura, conflito, fixos, cancelamento, tutorial e persistência`);
  }

  // Conteúdo inválido no armazenamento volta ao padrão: texto corrompido, ação faltando, botão
  // repetido, botão fixo e tipo errado.
  for (const ruim of ['{', 'null', '[]', '"x"', '{"aparato":"right:4"}',
    JSON.stringify({ ...PADRAO, protego: 'right:4' }), JSON.stringify({ ...PADRAO, menu: 'right:3' }),
    JSON.stringify({ ...PADRAO, menu: 12 })]) {
    const p = await browser.newPage();
    await p.addInitScript(([k, v]) => localStorage.setItem(k, v), [CHAVE, ruim]);
    await p.goto(url);
    await p.waitForFunction(() => window.AFRAME?.components['entrada-controles']);
    assert.deepEqual(await mapa(p), PADRAO, ruim);
    await p.close();
  }
  // Armazenamento bloqueado: a troca vale para a sessão e o painel avisa.
  const p = await abrir(browser, url, erros, () => {
    // Só a chave dos controles: o A-Frame também lê o armazenamento.
    for (const nome of ['getItem', 'setItem']) {
      const original = Storage.prototype[nome];
      Storage.prototype[nome] = function (chave, ...resto) {
        if (chave === 'hpb.controles') throw new DOMException('negado', 'SecurityError');
        return original.call(this, chave, ...resto);
      };
    }
  });
  await entrarVR(p, 'right');
  await abrirConfiguracao(p, 'right');
  const r = await trocar(p, 'right', 'protego', 'x-button', 'left');
  assert.match(r.aviso, /^Protego agora em X \(esquerdo\)\. Sem armazenamento/);
  await foto(p, 'sem-armazenamento');
  assert.equal((await mapa(p)).protego, 'left:4');
  console.log('PASS armazenamento: corrompido volta ao padrão; bloqueado vale para a sessão');
  assert.deepEqual(erros, []);
});
