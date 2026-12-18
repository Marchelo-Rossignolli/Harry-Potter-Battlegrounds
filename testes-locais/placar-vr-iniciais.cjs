// Placar após salvar a prova: REST simulada e controles reais do emulador WebXR IWER.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { comNavegador } = require('./ambiente.cjs');

comNavegador(async (browser, base) => {
  for (const total of [10, 50]) {
    const page = await browser.newPage({ viewport: { width: 1024, height: 640 } });
    const erros = [];
    page.on('pageerror', e => erros.push(String(e)));
    const registros = Array.from({ length: total }, (_, i) => ({
      iniciais: String.fromCharCode(65 + i % 26, 65 + Math.floor(i / 26), 65 + i % 26),
      pontos: 100000 - i * 1000, tempo: i === 0 ? 3600 : 60 + i,
      acertos: 100, completos: 100, versao: '1', criado_em: '2026-12-18T12:00:00Z'
    }));
    await page.route('**/js/config-placar.js', r => r.fulfill({
      contentType: 'application/javascript',
      body: 'window.HPB_PLACAR_CONFIG = {url: location.origin, chave: "teste"};'
    }));
    await page.route('**/rest/v1/placar**', r => {
      if (r.request().method() === 'POST') {
        registros.push({ ...r.request().postDataJSON(), criado_em: '2026-12-18T13:00:00Z' });
        registros.sort((a, b) => b.pontos - a.pontos || a.tempo - b.tempo ||
          b.acertos - a.acertos || b.completos - a.completos);
        return r.fulfill({ status: 201 });
      }
      const limite = Number(new URL(r.request().url()).searchParams.get('limit'));
      return r.fulfill({ json: registros.slice(0, limite) });
    });
    await page.addInitScript({content: fs.readFileSync(require.resolve('iwer/build/iwer.min.js'), 'utf8') +
      ';window.device = new IWER.XRDevice(IWER.metaQuest3); device.installRuntime({forceInstall:true});'});
    await page.goto(base + '/?placar=remoto');
    await page.waitForFunction(() => document.querySelector('a-scene')?.renderStarted &&
      document.querySelector('a-scene').components['iniciais-prova']);
    await page.locator('.a-enter-vr-button').click();
    await page.waitForFunction(() => document.querySelector('a-scene').renderer.xr.isPresenting &&
      document.querySelector('#vr-menu').object3D.visible);
    await page.evaluate(() => {
      const scene = document.querySelector('a-scene');
      const ip = scene.components['iniciais-prova'];
      const pp = scene.components['placar-prova'];
      document.querySelector('#vr-menu').components['menu-painel'].fechar();
      window.qa = { scene, ip, pp, textos: [], salvos: [] };
      scene.addEventListener('placar-salvo', e => qa.salvos.push(e.detail));
      const emit = (nome, detalhe = {}) => scene.emit(nome, detalhe, false);
      emit('prova-iniciada', { rodadas: [['levioso']] });
      emit('prova-rodada-iniciada', { rodada: 1, passos: ['levioso'], posicao: 'perto' });
      emit('prova-tentativa', { rodada: 1, passo: 1, pedido: 'levioso', feitico: 'levioso',
        disparo: 'vr-modal', resultado: 'acerto', conjuracao: 'completa' });
      emit('prova-rodada-concluida', { rodada: 1 });
      emit('prova-concluida');
      const ctx = ip.ctx;
      const fillText = ctx.fillText.bind(ctx);
      ctx.fillText = (t, x, y, ...args) => {
        const m = ctx.measureText(t);
        qa.textos.push({ t: String(t), y, esq: x - m.actualBoundingBoxLeft, dir: x + m.actualBoundingBoxRight,
          topo: y - m.actualBoundingBoxAscent, fundo: y + m.actualBoundingBoxDescent });
        fillText(t, x, y, ...args);
      };
      const desenhar = ip.desenhar.bind(ip);
      ip.desenhar = () => { qa.textos.length = 0; desenhar(); };
    });
    await page.waitForFunction(() => qa.ip.estadoIniciais().fase === 'letras' && qa.pp.visivel());
    // Confirma as três letras pelo botão A do controle emulado.
    const botao = v => page.evaluate(async valor => {
      device.controllers.right.updateButtonValue('a-button', valor);
      const session = qa.scene.renderer.xr.getSession();
      for (let i = 0; i < 3; i++) await new Promise(r => session.requestAnimationFrame(r));
    }, v);
    for (let i = 0; i < 3; i++) {
      await botao(1);
      await botao(0);
    }
    await page.waitForFunction(n => qa.ip.estadoIniciais().fase === 'top' &&
      qa.ip.estadoIniciais().total === n + 1, total);
    assert.equal(await page.evaluate(() => qa.salvos[0].origem), 'remoto');
    // Enquadra a tela pela orientação rastreada da cabeça.
    await page.evaluate(() => {
      const rig = document.querySelector('#player-rig').object3D;
      rig.updateMatrixWorld(true);
      const centro = qa.ip.painel.getWorldPosition(new THREE.Vector3());
      const c = new THREE.PerspectiveCamera();
      const pos = qa.scene.camera.getWorldPosition(new THREE.Vector3());
      c.position.copy(pos);
      c.lookAt(centro);
      c.quaternion.premultiply(rig.getWorldQuaternion(new THREE.Quaternion()).invert());
      device.quaternion.set(...c.quaternion.toArray());
    });
    const conferir = async (rotulo) => {
      const dados = await page.evaluate(() => ({ estado: qa.ip.estadoIniciais(), textos: qa.textos,
        textura: qa.ip.canvas.toDataURL().split(',')[1] }));
      const { estado, textos } = dados;
      const linhas = textos.filter(t => /^\d+º$/.test(t.t));
      assert.deepEqual(linhas.map(t => parseInt(t.t, 10)), Array.from({
        length: Math.min(estado.total - estado.rolagem, estado.visiveis)
      }, (_, i) => estado.rolagem + i + 1));
      assert.ok(linhas.every(t => t.topo >= 272 && t.fundo <= 712));
      assert.ok(textos.some(t => t.t === `${estado.rolagem + 1}–${estado.rolagem + linhas.length} de ${estado.total}`));
      assert.ok(textos.every(t => t.esq >= 36 && t.dir <= 988 && t.topo >= 12 && t.fundo <= 888));
      if (process.env.CAPTURAS) {
        fs.mkdirSync(process.env.CAPTURAS, { recursive: true });
        fs.writeFileSync(path.join(process.env.CAPTURAS, `iniciais-vr-${total}-${rotulo}.png`),
          Buffer.from(dados.textura, 'base64'));
        await page.screenshot({ path: path.join(process.env.CAPTURAS, `iniciais-vr-${total}-${rotulo}-cena.png`) });
      }
      return estado;
    };
    const eixo = valor => page.evaluate(v => device.controllers.right.updateAxes('thumbstick', 0, v), valor);
    const inicial = await conferir('inicio');
    const max = Math.max(0, inicial.total - inicial.visiveis);
    if (max) {
      await eixo(1);
      await page.waitForFunction(max => qa.ip.estadoIniciais().rolagem === max, max);
      await eixo(0);
      await conferir('fim');
      await eixo(-1);
      await page.waitForFunction(() => qa.ip.estadoIniciais().rolagem === 0);
      await eixo(0);
      await conferir('retorno');
    }
    assert.deepEqual(erros, []);
    console.log(`Iniciais em VR: ${total} registros remotos + salvamento, ${inicial.visiveis} linhas visíveis, rolagem até ${max}`);
    await page.close();
  }
}).catch(e => { console.error(e); process.exitCode = 1; });
