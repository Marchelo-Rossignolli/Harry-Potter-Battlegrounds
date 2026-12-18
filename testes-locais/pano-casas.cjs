const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { comNavegador } = require('./ambiente.cjs');

// Ensaio do pano da tribuna com a cor da casa escolhida no painel. Confere que só os vértices
// verdes da malha "Tribuna da Sonserina" mudam, que a troca acontece ao vivo, que a casa salva
// é aplicada na carga e que a Sonserina ou nenhuma casa restauram as cores originais. Confere
// também que as iniciais e o emblema antigos em relevo na face do painel foram descartados, para
// que só o brasão da casa escolhida apareça.
// Com CAPTURAS=<pasta>, grava a tribuna de frente para cada casa.
const capturas = process.env.CAPTURAS;

comNavegador(async (browser, url) => {
  const erros = [];
  const pagina = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  pagina.setDefaultTimeout(60000);
  pagina.on('pageerror', (e) => erros.push(String(e)));

  const carregar = async () => {
    await pagina.waitForFunction(
      () =>
        document.querySelector('a-scene')?.renderStarted &&
        document.querySelector('#field-bounds').getObject3D('mesh') &&
        document.querySelector('a-scene').components['estandarte-casa']?.pano,
    );
  };
  await pagina.goto(url);
  await carregar();

  // Resumo das cores: vértices verdes do pano, demais vértices e cor média do pano.
  const estado = () =>
    pagina.evaluate(() => {
      const comp = document.querySelector('a-scene').components['estandarte-casa'];
      const { cor, original, vertices } = comp.pano;
      const doPano = new Set(vertices.map((v) => v.i));
      let outrosMudaram = 0;
      let panoIgual = 0;
      const media = [0, 0, 0];
      for (let i = 0; i < cor.count; i++) {
        const atual = [0, 1, 2].map((k) => cor.array[i * cor.itemSize + k]);
        const antes = [0, 1, 2].map((k) => original[i * cor.itemSize + k]);
        const igual = atual.every((v, k) => v === antes[k]);
        if (!doPano.has(i)) {
          if (!igual) outrosMudaram++;
          continue;
        }
        if (igual) panoIgual++;
        if (!vertices.find((v) => v.i === i).faixa) atual.forEach((v, k) => (media[k] += v));
      }
      const escuros = vertices.filter((v) => !v.faixa).length;
      return {
        casa: comp.casa,
        total: cor.count,
        pano: vertices.length,
        faixas: vertices.filter((v) => v.faixa).length,
        outrosMudaram,
        panoIgual,
        media: media.map((v) => v / escuros),
      };
    });
  const escolher = (casa) =>
    pagina.evaluate((c) => document.querySelector('a-scene').components['estandarte-casa'].escolher(c), casa);
  const dominante = ({ media: [r, g, b] }) => (r >= g && r >= b ? 'r' : g >= b ? 'g' : 'b');

  const enquadrar = () =>
    pagina.evaluate(() => {
      document.querySelectorAll('body > aside, .a-enter-vr, .a-enter-ar').forEach((d) => (d.style.display = 'none'));
      for (const s of ['#wand', '[grimorio]']) {
        const e = document.querySelector(s);
        if (e) e.object3D.visible = false;
      }
      document.querySelector('#player-rig').object3D.position.set(6.65, 0, -6.6);
      const olhar = document.querySelector('#head').components['look-controls'];
      olhar.pitchObject.rotation.x = 0.22;
      olhar.yawObject.rotation.y = 0;
    });
  const capturar = async (nome) => {
    if (!capturas) return;
    await pagina.waitForTimeout(400);
    fs.mkdirSync(capturas, { recursive: true });
    await pagina.screenshot({ path: path.join(capturas, `${nome}.png`), clip: { x: 340, y: 120, width: 600, height: 420 } });
  };

  // ------------------------------------------------ sem casa: cores originais
  const inicial = await estado();
  assert.equal(inicial.casa, null);
  assert.ok(inicial.pano > 500, `vértices do pano: ${inicial.pano}`);
  assert.ok(inicial.faixas > 0 && inicial.faixas < inicial.pano, `faixas claras: ${inicial.faixas}`);
  assert.ok(inicial.pano < inicial.total / 2, 'o pano é só parte da tribuna');
  assert.equal(inicial.panoIgual, inicial.pano);
  assert.equal(dominante(inicial), 'g');
  await enquadrar();
  await capturar('pano-padrao');

  // ------------------------------------------------ relevo antigo descartado
  const relevo = await pagina.evaluate(() => {
    const comp = document.querySelector('a-scene').components['estandarte-casa'];
    let malha = null;
    document.querySelector('a-scene').object3D.traverse((o) => {
      if (!malha && o.isMesh && /^Tribuna[ _]da[ _]Sonserina$/.test(o.name)) malha = o;
    });
    const { position, color } = malha.geometry.attributes;
    const a = malha.geometry.index.array;
    const v = new THREE.Vector3();
    // Triângulos visíveis (não colapsados) com algum vértice claro à frente da face do painel.
    let claros = 0;
    for (let t = 0; t < a.length; t += 3) {
      if (a[t] === a[t + 1] && a[t] === a[t + 2]) continue;
      for (let k = 0; k < 3; k++) {
        const i = a[t + k];
        v.fromBufferAttribute(position, i).applyMatrix4(malha.matrixWorld);
        const dentro = v.x > 5.5 && v.x < 10.8 && v.y > 1.45 && v.y < 3.7 && v.z > -12.75 && v.z < -12.5;
        if (dentro && color.getX(i) > 0.5 && color.getY(i) > 0.5) {
          claros++;
          break;
        }
      }
    }
    return { removidos: comp.relevo, claros };
  });
  assert.equal(relevo.claros, 0, 'nenhuma letra ou emblema antigo visível na face do painel');

  // ------------------------------------------------ troca ao vivo
  const esperado = { grifinoria: 'r', corvinal: 'b', 'lufa-lufa': 'r' };
  for (const casa of ['grifinoria', 'corvinal', 'lufa-lufa']) {
    await escolher(casa);
    const e = await estado();
    assert.equal(e.casa, casa);
    assert.equal(e.outrosMudaram, 0, `${casa}: madeira, pedra e letras não mudam`);
    assert.equal(e.panoIgual, 0, `${casa}: todo o pano muda`);
    assert.equal(dominante(e), esperado[casa], `${casa}: tom do pano ${e.media.map((v) => v.toFixed(3))}`);
    await capturar(`pano-${casa}`);
  }
  const lufa = await estado();
  assert.ok(lufa.media[1] > lufa.media[2] * 2, 'Lufa-Lufa: pano amarelo');

  // Sonserina e "nenhuma casa" restauram exatamente as cores do modelo.
  await escolher('sonserina');
  let e = await estado();
  assert.equal(e.panoIgual, e.pano);
  assert.equal(e.outrosMudaram, 0);
  await capturar('pano-sonserina');
  await escolher('corvinal');
  await escolher(null);
  e = await estado();
  assert.equal(e.casa, null);
  assert.equal(e.panoIgual, e.pano);

  // ------------------------------------------------ casa salva aplicada na carga
  await escolher('grifinoria');
  await pagina.reload();
  await carregar();
  e = await estado();
  assert.equal(e.casa, 'grifinoria');
  assert.equal(e.panoIgual, 0);
  assert.equal(dominante(e), 'r');
  await escolher(null);

  assert.deepEqual(erros, []);
  console.log(
    `pano-casas: ${inicial.pano} vértices do pano (${inicial.faixas} de faixa) em ${inicial.total}; ` +
      `${relevo.removidos} triângulos do relevo antigo descartados; ok`,
  );
});
