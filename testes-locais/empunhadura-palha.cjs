// Verifica o encaixe do cabo no modelo de treino e a reposição após o Expelliarmus.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { comNavegador } = require('./ambiente.cjs');

comNavegador(async (browser, base) => {
  const page = await browser.newPage();
  await page.goto(base);
  await page.waitForFunction(() => document.querySelector('#training-dummy')?.getObject3D('mesh') &&
    document.querySelector('#training-dummy').components['alvo-boneco']?.propWandGroup);
  const resultado = await page.evaluate(async capturar => {
    const el = document.querySelector('#training-dummy');
    const c = el.components['alvo-boneco'];
    const varinha = c.propWandGroup;
    const modelo = el.getObject3D('mesh');
    el.object3D.updateWorldMatrix(true, true);
    const centro = varinha.getWorldPosition(new THREE.Vector3());
    const eixo = new THREE.Vector3(0, 1, 0).transformDirection(varinha.matrixWorld);
    const distancias = [-1, 1].map(s => {
      const dir = eixo.clone().multiplyScalar(s);
      const origem = centro.clone().addScaledVector(dir, -0.055);
      return new THREE.Raycaster(origem, dir, 0, 0.055).intersectObject(modelo, true)[0]?.distance;
    });
    const fotos = [];
    if (capturar) {
      const cena = new THREE.Scene();
      cena.background = new THREE.Color(0x313844);
      cena.add(modelo.clone(), varinha.clone(), new THREE.HemisphereLight(0xffffff, 0x888899, 1.8));
      const luz = new THREE.DirectionalLight(0xffefdc, 2.2);
      luz.position.set(2, 4, 3);
      cena.add(luz);
      const camera = new THREE.OrthographicCamera(-0.47, 0.47, 0.34, -0.34, 0.01, 10);
      const render = new THREE.WebGLRenderer({ antialias: true });
      render.setSize(564, 408);
      for (const x of [0, 2.8]) {
        camera.position.set(0.26 + x, 1.45, x ? 1.3 : 3);
        camera.lookAt(0.26, 1.26, 0.17);
        render.render(cena, camera);
        fotos.push(render.domElement.toDataURL().split(',')[1]);
      }
      render.dispose();
    }
    const pai = varinha.parent, pos = varinha.position.clone(), rot = varinha.quaternion.clone();
    c.triggerExpelliarmus(new THREE.Vector3(0, 0, -1), false, false);
    const saiu = varinha.parent !== pai;
    await new Promise((resolve, reject) => {
      const limite = setTimeout(() => reject(new Error('Sem reposição da varinha')), 15000);
      el.addEventListener('boneco-reset', () => {
        clearTimeout(limite);
        resolve();
      }, { once: true });
    });
    return { fotos, distancias, eixo: eixo.toArray(), saiu, voltou: varinha.visible &&
      varinha.parent === pai && pos.equals(varinha.position) && rot.angleTo(varinha.quaternion) < 1e-6 };
  }, Boolean(process.env.CAPTURAS));
  resultado.fotos.forEach((foto, i) => fs.writeFileSync(path.join(process.env.CAPTURAS,
    'pose-' + i + '.png'), Buffer.from(foto, 'base64')));
  assert.ok(resultado.distancias.every(d => d > 0 && d < 0.045), JSON.stringify(resultado.distancias));
  assert.ok(resultado.eixo[1] > 0.2 && resultado.eixo[2] > 0.7);
  assert.ok(resultado.saiu && resultado.voltou);
  console.log('empunhadura-palha: ok');
}).catch(e => { console.error(e); process.exit(1); });
