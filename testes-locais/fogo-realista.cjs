const assert = require('node:assert/strict');
const fs = require('node:fs');
const { comNavegador } = require('./ambiente.cjs');

comNavegador(async (browser, base) => {
  for (const falha of [false, true]) {
    const page = await browser.newPage();
    let requisicoes = 0;
    await page.route('**/textures/efeitos/confringo-*.webp', route => {
      requisicoes++;
      if (falha && route.request().url().includes('fumaca')) return route.fulfill({ status: 404 });
      return route.continue();
    });
    await page.goto(base);
    await page.waitForFunction(() => document.querySelector('a-scene')?.renderStarted);
    await page.evaluate(() => {
      const alvo = document.createElement('a-box');
      alvo.id = 'alvo-ensaio';
      document.querySelector('a-scene').appendChild(alvo);
      alvo.setAttribute('queimando', '');
    });
    await page.waitForFunction(() => document.querySelector('#alvo-ensaio')?.getObject3D('mesh'));
    await page.evaluate(() => {
      const el = document.querySelector('#alvo-ensaio');
      window.original = el.getObject3D('mesh').material;
      el.components.queimando.acender('simples', 1);
    });
    if (!falha) await page.waitForFunction(() => document.querySelector('#alvo-ensaio').components.queimando.chamas[0]?.camadas);
    const estado = await page.evaluate(() => {
      const el = document.querySelector('#alvo-ensaio');
      const q = el.components.queimando;
      const mesh = el.getObject3D('mesh');
      const camadas = q.chamas[0].camadas || [];
      const mapa = camadas[0]?.material.map;
      const inicio = mapa?.offset.clone();
      q.tick(0, 100);
      const animou = mapa && !mapa.offset.equals(inicio);
      const escureceu = mesh.material.color.r < original.color.r;
      q.onConjuracao({ detail: { momento: 'voz', tipo: 'completa', feitico: 'confringo', disparo: 1 } });
      const dano = [];
      el.addEventListener('feitico-dano', e => dano.push(e.detail.dano));
      for (let i = 0; i < 95 && q.ativo; i++) q.tick(0, 100);
      const carvao = mesh.material.color.r;
      for (let i = 0; i < 10; i++) q.tick(0, 100);
      const clareou = mesh.material.color.r > carvao && mesh.material.color.r < original.color.r;
      for (let i = 0; i < 6; i++) q.tick(0, 100);
      return { sprites: camadas.filter(s => s.isSprite).length, animou, escureceu, clareou, dano,
        restaurou: mesh.material === original && q.grupo.children.length === 0 };
    });
    assert.equal(requisicoes, 3);
    assert.equal(estado.sprites, falha ? 0 : 4);
    if (!falha) assert.ok(estado.animou);
    assert.ok(estado.escureceu && estado.clareou && estado.restaurou);
    assert.deepEqual(estado.dano, [3, 3, 3]);
    await page.waitForFunction(() => document.querySelector('#lancador-treino')
      ?.components['lancador-treino']?.materiais.length);
    const aviso = await page.evaluate(() => {
      const el = document.querySelector('#lancador-treino');
      const lancador = el.components['lancador-treino'];
      lancador.atualizarVisual(0, false);
      el.setAttribute('queimando', '');
      const q = el.components.queimando;
      q.acender('completa');
      lancador.atualizarVisual(1, false);
      q.tick(0, 100);
      const exibidos = new Set();
      lancador.modelo.traverse(no => {
        if (no.isMesh) [no.material].flat().forEach(m => exibidos.add(m));
      });
      const emissores = lancador.materiais.filter(m => m.emissao);
      const correto = emissores.length > 0 && emissores.every(({ material, emissao }) => {
        const copia = q.cores.get(material);
        return exibidos.has(copia) && !material.emissive.equals(emissao) &&
          copia.emissive.equals(material.emissive) && copia.emissiveIntensity === material.emissiveIntensity;
      });
      q.apagar();
      return correto;
    });
    assert.ok(aviso, 'Os materiais exibidos acompanham o aviso de carga');
    if (!falha && process.env.CAPTURAS) {
      const pasta = process.env.CAPTURAS;
      fs.mkdirSync(pasta, { recursive: true });
      for (const [nome, seletor] of [['boneco', '#training-dummy'], ['caixote', '.objeto-lancavel']]) {
        await page.waitForFunction(s => document.querySelector(s)?.getObject3D('mesh'), seletor);
        const imagens = await page.evaluate(s => {
          const el = document.querySelector(s);
          const scene = el.sceneEl;
          scene.pause();
          el.setAttribute('queimando', '');
          const q = el.components.queimando;
          const alvo = el.getObject3D('mesh');
          const caixa = new THREE.Box3().setFromObject(alvo);
          const centro = caixa.getCenter(new THREE.Vector3());
          const tamanho = caixa.getSize(new THREE.Vector3());
          const renderer = scene.renderer;
          const canvas = renderer.domElement;
          const camera = new THREE.PerspectiveCamera(37, canvas.width / canvas.height, 0.01, 60);
          const objeto = el.classList.contains('objeto-lancavel');
          if (objeto) centro.y += tamanho.y * 0.42;
          const distancia = Math.max(tamanho.y, tamanho.x, tamanho.z) * (objeto ? 3.8 : 2.5);
          const orientar = x => {
            camera.position.copy(centro).add(new THREE.Vector3(x, 0.17, 1).normalize().multiplyScalar(distancia));
            camera.lookAt(centro);
          };
          const capturar = () => {
            renderer.render(scene.object3D, camera);
            return canvas.toDataURL('image/png').split(',')[1];
          };
          orientar(0.28);
          const antes = capturar();
          q.acender('completa');
          for (let i = 0; i < 55; i++) q.tick(0, 100);
          const aceso = capturar();
          orientar(-0.65);
          const lateral = capturar();
          orientar(0.28);
          q.apagar();
          const apagado = capturar();
          scene.play();
          return { antes, aceso, lateral, apagado };
        }, seletor);
        for (const [fase, png] of Object.entries(imagens)) {
          fs.writeFileSync(require('node:path').join(pasta, nome + '-' + fase + '.png'), Buffer.from(png, 'base64'));
        }
      }
    }
    await page.close();
  }
  console.log('Flipbook, falha parcial, materiais e dano verificados.');
}).catch(error => { console.error(error); process.exitCode = 1; });
