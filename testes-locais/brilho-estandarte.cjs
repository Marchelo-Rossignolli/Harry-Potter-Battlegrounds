// Verifica a ordem de desenho e o teste de profundidade entre os estandartes das casas e o
// brilho da ponta da varinha, o anel de voz e as chamas do Confringo (inclusive a coroa).
// Com a varinha ou o efeito à frente do estandarte, o brilho aparece sobre o tecido; atrás do
// tecido, fica oculto; fora do recorte da flâmula (abaixo da ponta), continua visível.
// Uso, a partir da raiz da worktree: node testes-locais/brilho-estandarte.cjs
// Com CAPTURAS=<pasta>, salva PNGs dos casos para conferência visual.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { comNavegador } = require('./ambiente.cjs');

const capturas = process.env.CAPTURAS;

comNavegador(async (navegador, base) => {
  const page = await navegador.newPage({ viewport: { width: 960, height: 600 } });
  const erros = [];
  page.on('pageerror', e => erros.push(String(e)));

  await page.goto(base);
  await page.waitForFunction(() => document.querySelector('a-scene')?.renderStarted &&
    document.querySelector('#field-bounds')?.getObject3D('mesh') &&
    document.querySelector('a-scene').components['estandarte-casa']?.grupos?.size === 4 &&
    document.querySelector('a-scene').components['efeitos-feiticos']?.tipChargeGroup, null, { timeout: 30000 });

  const resultado = await page.evaluate(async () => {
    const scene = document.querySelector('a-scene');
    const estandarte = scene.components['estandarte-casa'];
    const fx = scene.components['efeitos-feiticos'];
    const reforco = scene.components['reforco-voz'];
    const L = 480;
    const rt = new THREE.WebGLRenderTarget(L, L);
    const cam = new THREE.PerspectiveCamera(45, 1, 0.05, 60);

    // Escolhe Grifinória para garantir alto contraste e testa com a flâmula carregada.
    estandarte.escolher('grifinoria');
    await new Promise(r => setTimeout(r, 250));

    // 1. Contrato de materiais dos estandartes e do brilho da ponta da varinha.
    const materiaisEstandarte = [];
    for (const [, grupo] of estandarte.grupos) {
      grupo.traverse(o => {
        if (o.isMesh && o.material) {
          materiaisEstandarte.push({
            transparent: o.material.transparent,
            alphaTest: o.material.alphaTest,
            depthWrite: o.material.depthWrite,
            depthTest: o.material.depthTest
          });
        }
      });
    }
    const materiaisPonta = [];
    fx.tipChargeGroup.traverse(o => {
      if (o.isMesh && o.material) {
        materiaisPonta.push({
          transparent: o.material.transparent,
          depthWrite: o.material.depthWrite,
          depthTest: o.material.depthTest,
          renderOrder: o.renderOrder
        });
      }
    });

    const ler = () => {
      const r = scene.renderer;
      const xr = r.xr.enabled;
      const prev = r.getRenderTarget();
      r.xr.enabled = false;
      r.setRenderTarget(rt);
      r.clear();
      r.render(scene.object3D, cam);
      const buf = new Uint8Array(L * L * 4);
      r.readRenderTargetPixels(rt, 0, 0, L, L, buf);
      r.setRenderTarget(prev);
      r.xr.enabled = xr;
      return buf;
    };

    const png = buf => {
      const c = document.createElement('canvas');
      c.width = c.height = L;
      const img = new ImageData(L, L);
      const srgb = v => 255 * Math.pow(v / 255, 1 / 2.2);
      for (let y = 0; y < L; y++) for (let x = 0; x < L; x++) {
        const a = ((L - 1 - y) * L + x) * 4;
        const b = (y * L + x) * 4;
        for (let k = 0; k < 3; k++) img.data[b + k] = srgb(buf[a + k]);
        img.data[b + 3] = 255;
      }
      c.getContext('2d').putImageData(img, 0, 0);
      return c.toDataURL('image/png');
    };

    const diffPixels = (a, b) => {
      let n = 0;
      for (let i = 0; i < a.length; i += 4) {
        if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) n++;
      }
      return n;
    };

    // Centro da primeira flâmula de Grifinória.
    const flamula = estandarte.grupos.get('grifinoria').children[1];
    flamula.updateWorldMatrix(true, false);
    const centroFlamula = flamula.getWorldPosition(new THREE.Vector3());

    // Posiciona a câmera 2,0 m à frente da flâmula olhando diretamente para o centro dela.
    cam.position.set(centroFlamula.x, centroFlamula.y, centroFlamula.z + 2.0);
    cam.lookAt(centroFlamula);
    cam.updateMatrixWorld();

    // 2. Brilho da ponta da varinha: ativa o feitiço completo (núcleo, halo, anel e partículas).
    scene.emit('feitico-reconhecido', { feitico: 'levioso' }, false);
    fx.setTipConjuracao('completa');
    const paiOriginal = fx.tipChargeGroup.parent;
    scene.object3D.add(fx.tipChargeGroup);

    // 2a. Varinha À FRENTE do estandarte (a 0,8 m da câmera, 1,2 m à frente do tecido).
    fx.tipChargeGroup.position.set(centroFlamula.x, centroFlamula.y, centroFlamula.z + 1.2);
    fx.tipChargeGroup.visible = true;
    const comFrente = ler();
    fx.tipChargeGroup.visible = false;
    const semFrente = ler();
    const pxPontaFrente = diffPixels(comFrente, semFrente);

    // 2b. Varinha ATRÁS do estandarte (0,4 m atrás do tecido).
    fx.tipChargeGroup.position.set(centroFlamula.x, centroFlamula.y, centroFlamula.z - 0.4);
    fx.tipChargeGroup.visible = true;
    const comAtras = ler();
    fx.tipChargeGroup.visible = false;
    const semAtras = ler();
    const pxPontaAtras = diffPixels(comAtras, semAtras);

    // 2c. Varinha ATRÁS do plano do estandarte, mas na área recortada (fora do tecido, canto inferior).
    fx.tipChargeGroup.position.set(centroFlamula.x - 0.5, centroFlamula.y - 1.05, centroFlamula.z - 0.25);
    cam.lookAt(centroFlamula.x - 0.5, centroFlamula.y - 1.05, centroFlamula.z);
    cam.updateMatrixWorld();
    fx.tipChargeGroup.visible = true;
    const comRecorte = ler();
    fx.tipChargeGroup.visible = false;
    const semRecorte = ler();
    const pxPontaRecorte = diffPixels(comRecorte, semRecorte);

    // Restaura a hierarquia da ponta e a câmera para o centro da flâmula.
    paiOriginal?.add(fx.tipChargeGroup);
    fx.tipChargeGroup.position.set(0, 0, 0);
    fx.clearTipCharge();
    cam.lookAt(centroFlamula);
    cam.updateMatrixWorld();

    // 3. Anel do reforço de voz (AdditiveBlending, depthWrite: false) à frente e atrás do estandarte.
    const anelMat = new THREE.MeshBasicMaterial({
      color: '#fff1ac', transparent: true, opacity: 0.9, depthWrite: false,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false
    });
    const anel = new THREE.Mesh(reforco.geometria, anelMat);
    anel.scale.setScalar(0.12);
    scene.object3D.add(anel);

    anel.position.set(centroFlamula.x, centroFlamula.y, centroFlamula.z + 1.0);
    anel.visible = true;
    const anelFrenteCom = ler();
    anel.visible = false;
    const anelFrenteSem = ler();
    const pxAnelFrente = diffPixels(anelFrenteCom, anelFrenteSem);

    anel.position.set(centroFlamula.x, centroFlamula.y, centroFlamula.z - 0.4);
    anel.visible = true;
    const anelAtrasCom = ler();
    anel.visible = false;
    const anelAtrasSem = ler();
    const pxAnelAtras = diffPixels(anelAtrasCom, anelAtrasSem);

    scene.object3D.remove(anel);
    anelMat.dispose();

    // 4. Sprite com renderOrder = -1 (como a coroa carmim do Confringo em queimando.js)
    // à frente e atrás do estandarte.
    const cSprite = document.createElement('canvas');
    cSprite.width = cSprite.height = 64;
    const ctx = cSprite.getContext('2d');
    ctx.fillStyle = '#d90467';
    ctx.beginPath();
    ctx.arc(32, 32, 26, 0, Math.PI * 2);
    ctx.fill();
    const texSprite = new THREE.CanvasTexture(cSprite);
    const spriteMat = new THREE.SpriteMaterial({ map: texSprite, transparent: true, depthWrite: false });
    const sprite = new THREE.Sprite(spriteMat);
    sprite.renderOrder = -1;
    sprite.scale.setScalar(0.28);
    scene.object3D.add(sprite);

    sprite.position.set(centroFlamula.x, centroFlamula.y, centroFlamula.z + 1.0);
    sprite.visible = true;
    const coroaFrenteCom = ler();
    sprite.visible = false;
    const coroaFrenteSem = ler();
    const pxCoroaFrente = diffPixels(coroaFrenteCom, coroaFrenteSem);

    sprite.position.set(centroFlamula.x, centroFlamula.y, centroFlamula.z - 0.4);
    sprite.visible = true;
    const coroaAtrasCom = ler();
    sprite.visible = false;
    const coroaAtrasSem = ler();
    const pxCoroaAtras = diffPixels(coroaAtrasCom, coroaAtrasSem);

    scene.object3D.remove(sprite);
    texSprite.dispose();
    spriteMat.dispose();
    rt.dispose();

    estandarte.escolher(null);
    return {
      materiaisEstandarte,
      materiaisPonta,
      pxPontaFrente,
      pxPontaAtras,
      pxPontaRecorte,
      pxAnelFrente,
      pxAnelAtras,
      pxCoroaFrente,
      pxCoroaAtras,
      imgs: {
        frente: png(comFrente),
        atras: png(comAtras),
        recorte: png(comRecorte),
        coroaFrente: png(coroaFrenteCom)
      }
    };
  });

  if (capturas) {
    fs.mkdirSync(capturas, { recursive: true });
    for (const [k, data] of Object.entries(resultado.imgs)) {
      fs.writeFileSync(path.join(capturas, `brilho-${k}.png`), Buffer.from(data.split(',')[1], 'base64'));
    }
  }

  assert.ok(resultado.materiaisEstandarte.length >= 4, 'estandartes encontrados');
  for (const m of resultado.materiaisEstandarte) {
    assert.equal(m.transparent, false, 'estandarte no passe opaco (sem transparent: true)');
    assert.ok(m.alphaTest > 0, 'estandarte usa alphaTest para recorte');
    assert.equal(m.depthWrite, true, 'estandarte grava profundidade');
    assert.equal(m.depthTest, true, 'estandarte testa profundidade');
  }
  assert.ok(resultado.materiaisPonta.length >= 4, 'malhas do brilho da ponta encontradas');
  for (const m of resultado.materiaisPonta) {
    assert.equal(m.depthWrite, false, 'brilho da ponta não grava profundidade');
    assert.equal(m.depthTest, true, 'brilho da ponta respeita oclusão');
  }

  assert.ok(resultado.pxPontaFrente > 200, `brilho à frente do estandarte visível (${resultado.pxPontaFrente} px)`);
  assert.equal(resultado.pxPontaAtras, 0, `brilho atrás do tecido oculto (${resultado.pxPontaAtras} px)`);
  assert.ok(resultado.pxPontaRecorte > 100, `brilho visível pela área recortada fora do tecido (${resultado.pxPontaRecorte} px)`);
  assert.ok(resultado.pxAnelFrente > 150, `anel de voz à frente visível (${resultado.pxAnelFrente} px)`);
  assert.equal(resultado.pxAnelAtras, 0, `anel de voz atrás oculto (${resultado.pxAnelAtras} px)`);
  assert.ok(resultado.pxCoroaFrente > 200, `coroa (renderOrder -1) à frente visível (${resultado.pxCoroaFrente} px)`);
  assert.equal(resultado.pxCoroaAtras, 0, `coroa (renderOrder -1) atrás oculta (${resultado.pxCoroaAtras} px)`);
  assert.deepEqual(erros, [], 'sem erros de página');

  console.log('brilho-estandarte: ok', {
    pxPontaFrente: resultado.pxPontaFrente,
    pxPontaAtras: resultado.pxPontaAtras,
    pxPontaRecorte: resultado.pxPontaRecorte,
    pxAnelFrente: resultado.pxAnelFrente,
    pxAnelAtras: resultado.pxAnelAtras,
    pxCoroaFrente: resultado.pxCoroaFrente,
    pxCoroaAtras: resultado.pxCoroaAtras
  });
  await page.close();
}).catch(erro => {
  console.error(erro);
  process.exit(1);
});
