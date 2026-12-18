// Ensaio do placar na placa fixa da prova, com API REST simulada e Quest 3 emulado.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { comNavegador } = require('./ambiente.cjs');

comNavegador(async (browser, base) => {
  for (const total of [10, 50]) {
    const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
    page.setDefaultTimeout(30000);
    const erros = [];
    page.on('pageerror', e => erros.push(String(e)));
    const registros = Array.from({length: total}, (_, i) => ({
      iniciais: String.fromCharCode(65 + i % 26, 65 + Math.floor(i / 26), 65 + i % 26),
      pontos: 100000 - i * 1000, tempo: i === 0 ? 3600 : 60 + i,
      acertos: 100, completos: 100, versao: '1', criado_em: '2026-12-18T12:00:00Z'
    }));
    const limites = [];
    await page.route('**/js/config-placar.js', r => r.fulfill({
      contentType: 'application/javascript',
      body: 'window.HPB_PLACAR_CONFIG = {url: location.origin, chave: "teste"};'
    }));
    await page.route('**/rest/v1/placar**', async r => {
      const req = r.request();
      if (req.method() === 'POST') {
        const registro = req.postDataJSON();
        registros.push({...registro, criado_em: '2026-12-18T13:00:00Z'});
        return r.fulfill({ status: 201 });
      }
      const limite = Number(new URL(req.url()).searchParams.get('limit'));
      limites.push(limite);
      return r.fulfill({ json: registros.slice(0, limite) });
    });
    await page.addInitScript({content: fs.readFileSync(require.resolve('iwer/build/iwer.min.js'), 'utf8') +
      ';window.device=new IWER.XRDevice(IWER.metaQuest3); device.installRuntime({forceInstall:true});'});
    await page.goto(base + '/?placar=remoto');
    await page.waitForFunction(() => document.querySelector('a-scene')?.renderStarted &&
      document.querySelector('a-scene').components['visual-prova']);
    await page.evaluate(() => {
      const scene = document.querySelector('a-scene');
      const vp = scene.components['visual-prova'];
      const rig = document.querySelector('#player-rig').object3D;
      window.qa = {scene, vp, rig, textos: []};
      const ctx = vp.quadro.ctx;
      const original = ctx.fillText.bind(ctx);
      ctx.fillText = function(t, x, y, ...args) {
        const m = this.measureText(t);
        qa.textos.push({t: String(t), y, esq: x - m.actualBoundingBoxLeft, dir: x + m.actualBoundingBoxRight,
          topo: y - m.actualBoundingBoxAscent, fundo: y + m.actualBoundingBoxDescent, cor: this.fillStyle});
        original(t, x, y, ...args);
      };
      const draw = vp.desenharQuadro.bind(vp);
      vp.desenharQuadro = () => { qa.textos.length = 0; draw(); };
      vp.desenharQuadro();
      qa.olhar = (paraPlaca) => {
        const m = scene.components['prova-combos'].data.marca;
        rig.position.set(m.x - .35, 0, m.z + 1);
        rig.rotation.set(0, 0, 0);
        document.querySelector('#player-rig').components['locomocao-jogador'].parar();
        device.position.set(0, 1.6, 0);
        const cabeca = rig.position.clone().add(new THREE.Vector3(0, 1.6, 0));
        const destino = vp.quadro.mesh.position.clone();
        if (!paraPlaca) destino.sub(cabeca).negate().add(cabeca);
        const camera = new THREE.PerspectiveCamera();
        camera.position.copy(cabeca);
        camera.lookAt(destino);
        device.quaternion.set(...camera.quaternion.toArray());
      };
    });
    const estado = () => page.evaluate(() => qa.vp.estadoVisual());
    const conferir = async (inicio, quantidade, nome) => {
      const { e, textos, png } = await page.evaluate(() => ({
        e: qa.vp.estadoVisual(), textos: qa.textos, png: qa.vp.quadro.canvas.toDataURL().split(',')[1]
      }));
      assert.equal(e.top, quantidade);
      assert.equal(e.inicioPlacar, inicio);
      const linhas = textos.filter(t => /^\d+\u00ba$/.test(t.t));
      assert.deepEqual(linhas.map(t => parseInt(t.t, 10)), Array.from({length: 5}, (_, i) => inicio + i + 1));
      for (const t of textos) {
        assert.ok(t.esq >= 36 && t.dir <= 988 && t.topo >= 12 && t.fundo <= 608,
          'Texto fora da moldura: ' + JSON.stringify(t));
      }
      for (const linha of linhas) {
        const colunas = textos.filter(t => t.y === linha.y).sort((a, b) => a.esq - b.esq);
        assert.equal(colunas.length, 6);
        assert.ok(colunas.every(t => t.topo >= 319 && t.fundo <= 535));
        for (let i = 1; i < colunas.length; i++) assert.ok(colunas[i].esq - colunas[i - 1].dir >= 5);
      }
      assert.ok(textos.some(t => t.t === `${inicio + 1}\u2013${inicio + 5} de ${quantidade}`));
      const acima = textos.find(t => t.t === '\u25b2');
      const abaixo = textos.find(t => t.t === '\u25bc');
      assert.equal(acima?.cor === '#f2c14e', inicio > 0);
      assert.equal(abaixo?.cor === '#f2c14e', inicio + 5 < quantidade);
      if (process.env.CAPTURAS) {
        fs.mkdirSync(process.env.CAPTURAS, {recursive: true});
        fs.writeFileSync(path.join(process.env.CAPTURAS, `placa-vr-${total}-${nome}.png`), Buffer.from(png, 'base64'));
      }
    };
    await page.waitForFunction(n => qa.vp.estadoVisual().top === n, total);
    assert.ok(limites.includes(200), 'O carregamento inicial consulta a lista completa');
    await conferir(0, total, 'inicio');
    // Salvar pelo adaptador real, com resposta REST simulada e o mesmo contrato de pontuacao-prova.
    await page.evaluate(async () => {
      const salvo = await HPBPlacar.salvar({iniciais: 'ZZZ', pontos: 1, tempo: 65, acertos: 1, completos: 0});
      if (salvo.origem !== 'remoto' || salvo.top.length !== 10) throw new Error('Salvamento remoto');
      qa.scene.emit('placar-salvo', salvo, false);
    });
    await conferir(0, total + 1, 'salvo');
    await page.locator('.a-enter-vr-button').click();
    await page.waitForFunction(() => qa.scene.renderer.xr.isPresenting &&
      document.querySelector('#vr-menu').object3D.visible);
    await page.evaluate(() => {
      document.querySelector('#vr-menu').components['menu-painel'].fechar();
      qa.olhar(true);
    });
    const esperarQuadros = n => page.evaluate(async n => {
      const session = qa.scene.renderer.xr.getSession();
      while (n-- > 0) await new Promise(r => session.requestAnimationFrame(r));
    }, n);
    const eixo = v => page.evaluate(v => device.controllers.right.updateAxes('thumbstick', 0, v), v);
    await esperarQuadros(4);
    const posAntes = await page.evaluate(() => qa.rig.position.toArray());
    await eixo(1);
    await page.waitForFunction(() => qa.vp.inicioPlacar > 0);
    await eixo(0);
    await esperarQuadros(3);
    const meio = (await estado()).inicioPlacar;
    await conferir(meio, total + 1, 'rolado');
    if (process.env.CAPTURAS) {
      assert.ok(await page.evaluate(() => qa.scene.renderer.xr.isPresenting));
      await page.screenshot({path: path.join(process.env.CAPTURAS, 'placa-vr-' + total + '-cena.png')});
    }
    assert.deepEqual(await page.evaluate(() => qa.rig.position.toArray()), posAntes, 'Rolagem sem locomocao');
    // Enquanto olha para fora da placa, o mesmo analógico não altera o placar.
    await page.evaluate(() => qa.olhar(false));
    await esperarQuadros(3);
    await eixo(1);
    await esperarQuadros(8);
    await eixo(0);
    assert.equal((await estado()).inicioPlacar, meio);
    await page.evaluate(() => qa.olhar(true));
    await esperarQuadros(3);
    // Segurar o analógico alcança o fim e o começo, sem ultrapassar os limites.
    await eixo(1);
    await page.waitForFunction(n => qa.vp.inicioPlacar === n - 5, total + 1);
    await esperarQuadros(6);
    await eixo(0);
    await esperarQuadros(3);
    await conferir(total + 1 - 5, total + 1, 'fim');
    await eixo(-1);
    await page.waitForFunction(() => qa.vp.inicioPlacar === 0);
    await esperarQuadros(6);
    await eixo(0);
    await conferir(0, total + 1, 'retorno');
    assert.deepEqual(erros, []);
    console.log(`Placa VR: ${total} registros remotos e novo salvamento; moldura, indicadores e rolagem OK`);
    await page.close();
  }
}).catch(e => { console.error(e); process.exit(1); });
