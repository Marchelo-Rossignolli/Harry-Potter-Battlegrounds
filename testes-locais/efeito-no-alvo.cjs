// O efeito visual do impacto aparece em todo alvo: espantalho da prova (perto e longe, pelos quatro
// lados) e objeto, nos oito feitiços, no modo de mesa e no Quest emulado (IWER) com o rig girado.
// A medida compara duas imagens da mesma pose, com e sem o efeito, e conta os pixels que mudam.
// Uso, a partir da raiz do repositório: node testes-locais/efeito-no-alvo.cjs
// Com CAPTURAS=<pasta>, grava a imagem de cada caso em PNG.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { comNavegador } = require('./ambiente.cjs');

const DIRETOS = ['bombarda', 'levioso', 'confringo', 'diffindo', 'expelliarmus', 'crucio'];
const MINIMO = 150; // pixels de 480 × 480
const capturas = process.env.CAPTURAS;

async function preparar(page) {
  await page.evaluate(() => {
    const scene = document.querySelector('a-scene');
    const fx = scene.components['efeitos-feiticos'];
    const L = 480;
    const rt = new THREE.WebGLRenderTarget(L, L);
    const cam = new THREE.PerspectiveCamera(50, 1, 0.05, 60);
    const esperar = ms => new Promise(r => setTimeout(r, ms));
    const lerImagem = () => {
      const r = scene.renderer;
      const xr = r.xr.enabled;
      const alvo = r.getRenderTarget();
      r.xr.enabled = false;
      r.setRenderTarget(rt);
      r.clear();
      r.render(scene.object3D, cam);
      const buf = new Uint8Array(L * L * 4);
      r.readRenderTargetPixels(rt, 0, 0, L, L, buf);
      r.setRenderTarget(alvo);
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
    let n = 0;
    window.qa = {
      scene, fx, esperar,
      espantalho: document.querySelector('#espantalho'),
      prova: scene.components['prova-combos'],
      // Limpa os efeitos do caso anterior.
      async limpar() { await qa.ate(() => !fx.transientBursts.length && !fx.activeBeams.length && !fx.activeProjectiles.length, 6000); },
      async ate(cond, ms) {
        const fim = performance.now() + ms;
        while (performance.now() < fim) { if (cond()) return true; await esperar(8); }
        return false;
      },
      // Jogador a `dist` metros do alvo, no lado `graus` (0 = lado da marca), olhando para ele.
      posicionar(alvo, graus, dist) {
        const p = alvo.object3D.getWorldPosition(new THREE.Vector3());
        const a = graus * Math.PI / 180;
        const rig = document.querySelector('#player-rig').object3D;
        rig.position.set(p.x + Math.sin(a) * dist, 0, p.z - Math.cos(a) * dist);
        rig.rotation.set(0, Math.PI - a, 0);
        rig.updateMatrixWorld(true);
      },
      disparar(feitico, para, daVarinha) {
        const d = { feitico, disparo: 'qa-' + (++n) };
        if (!daVarinha) {
          const head = document.querySelector('#head').object3D.getWorldPosition(new THREE.Vector3());
          const de = head.clone().setY(1.25);
          d.origem = { ...de };
          d.direcao = { ...para.clone().sub(de).normalize() };
        }
        scene.emit('feitico-disparado', d, false);
      },
      // Pixels que mudam quando os objetos de `selecionar()` somem.
      medir(selecionar, alvoPonto) {
        const head = document.querySelector('#head').object3D.getWorldPosition(new THREE.Vector3());
        cam.position.copy(head);
        cam.lookAt(alvoPonto);
        cam.updateMatrixWorld();
        const lista = selecionar();
        const com = lerImagem();
        const antes = lista.map(o => o.visible);
        lista.forEach(o => { o.visible = false; });
        const sem = lerImagem();
        lista.forEach((o, i) => { o.visible = antes[i]; });
        let pixels = 0;
        for (let i = 0; i < com.length; i += 4) {
          if (Math.abs(com[i] - sem[i]) + Math.abs(com[i + 1] - sem[i + 1]) + Math.abs(com[i + 2] - sem[i + 2]) > 24) pixels++;
        }
        return { pixels, png: png(com) };
      },
      // Desenhos do impacto: os de efeitos-feiticos e as malhas que o próprio alvo criou no acerto.
      novas: antes => {
        const lista = qa.impactos();
        scene.object3D.traverse(o => {
          if (!(o.isMesh || o.isSprite) || antes.has(o.uuid)) return;
          for (let p = o; p; p = p.parent) if (p === fx.effectsRoot) return;
          lista.push(o);
        });
        return lista;
      },
      impactos: () => fx.effectsRoot.children.filter(o => /^spell-impact-/.test(o.name)),
      async caso(feitico, alvo, daVarinha) {
        await qa.limpar();
        const centro = new THREE.Box3().setFromObject(alvo.getObject3D('mesh')).getCenter(new THREE.Vector3());
        const antes = new Set();
        scene.object3D.traverse(o => antes.add(o.uuid));
        let acerto = null;
        const ouvir = e => { if (e.target === alvo) acerto = e.detail; };
        scene.addEventListener('feitico-acerto', ouvir);
        if (feitico === 'expelliarmus') {
          // O feixe acerta no disparo. A dispersão das faíscas usa uma semente fixa.
          let semente = 17;
          const random = Math.random;
          try {
            Math.random = () => {
              semente = (Math.imul(1664525, semente) + 1013904223) >>> 0;
              return semente / 2 ** 32;
            };
            qa.disparar(feitico, centro, daVarinha);
          } finally {
            Math.random = random;
            scene.removeEventListener('feitico-acerto', ouvir);
          }
          const impacto = fx.transientBursts.find(b =>
            b.group.name === 'spell-impact-expelliarmus' && !antes.has(b.group.uuid));
          if (!acerto || !impacto) return { acertou: false };
          // Avança o impacto até a mesma fase em todo caso, sem deixar a pose do alvo avançar.
          for (let quadro = 0; quadro < 18; quadro++) fx.tick(scene.time, 1000 / 60);
          return { acertou: acerto, ...qa.medir(() => [impacto.group], centro) };
        }
        qa.disparar(feitico, centro, daVarinha);
        const acertou = await qa.ate(() => acerto, 4000);
        scene.removeEventListener('feitico-acerto', ouvir);
        if (!acertou) return { acertou };
        // O impacto é o desenho procedural ou a peça do modelo de efeito (GLB): `spell-impact-*` em
        // efeitos-feiticos ou a peça `impacto` que o próprio alvo-boneco desenha (Confringo, Bombarda).
        await qa.ate(() => fx.transientBursts.some(b => /^spell-impact-/.test(b.group.name) && b.elapsed > 0.1) ||
          fx.efeitosModelo.some(i => /^spell-impact-/.test(i.raiz.name) && i.tempo > 0.1) ||
          (alvo.components['alvo-boneco']?.efeitosModelo || []).some(i => i.peca === 'impacto' && i.tempo > 0.1), 400);
        await esperar(60);
        return { acertou, ...qa.medir(() => qa.novas(antes), centro) };
      }
    };
    qa.espantalho.object3D.updateMatrixWorld(true);
    // O jogador posicionado pelos casos pode ficar sobre a marca da prova; se ela começasse, moveria o
    // espantalho no meio de um caso e apagaria o fogo do Confringo antes da medida.
    qa.prova.data.tempoMarca = Infinity;
  });
}

comNavegador(async (navegador, base) => {
  const falhas = [];
  const conferir = (nome, r) => {
    if (capturas && r.png) fs.writeFileSync(path.join(capturas, nome.replace(/[^\w-]+/g, '-') + '.png'), Buffer.from(r.png.split(',')[1], 'base64'));
    const ok = r.acertou !== false && r.pixels >= MINIMO;
    console.log(ok ? 'PASSA' : 'FALHA', nome, r.acertou === false ? 'não acertou' : `${r.pixels} pixels`);
    if (!ok) falhas.push(nome);
  };
  const pronta = () => document.querySelector('a-scene')?.renderStarted &&
    document.querySelector('#espantalho')?.getObject3D('mesh') && document.querySelector('#field-bounds')?.getObject3D('mesh') &&
    [...document.querySelectorAll('.objeto-lancavel')].every(el => el.getObject3D('mesh'));

  // ---------- mesa ----------
  const mesa = await navegador.newPage({ viewport: { width: 960, height: 600 } });
  mesa.setDefaultTimeout(60000);
  const erros = [];
  mesa.on('pageerror', e => erros.push(String(e)));
  await mesa.goto(base);
  await mesa.waitForFunction(pronta);
  await preparar(mesa);
  for (const [posicao, dist] of [['perto', 4], ['longe', 7.5]]) {
    for (const f of DIRETOS) {
      conferir(`mesa ${posicao} ${f}`, await mesa.evaluate(async ([f, posicao, dist]) => {
        qa.prova.posicionarEspantalho(posicao);
        qa.posicionar(qa.espantalho, 0, dist);
        await qa.esperar(60);
        return qa.caso(f, qa.espantalho, false);
      }, [f, posicao, dist]));
    }
  }
  for (const graus of [90, 180, 270]) {
    conferir(`mesa bombarda lado ${graus}`, await mesa.evaluate(async (graus) => {
      qa.prova.posicionarEspantalho('perto');
      qa.posicionar(qa.espantalho, graus, 2.5);
      await qa.esperar(60);
      return qa.caso('bombarda', qa.espantalho, false);
    }, graus));
  }
  conferir('mesa levioso no caixote', await mesa.evaluate(async () => {
    const alvo = document.querySelector('#objetos-prova .objeto-lancavel');
    qa.posicionar(alvo, 180, 2.5);
    await qa.esperar(60);
    return qa.caso('levioso', alvo, false);
  }));
  // Accio: a argola fica no espantalho laçado e a puxada também aparece nele.
  const accio = await mesa.evaluate(async () => {
    qa.prova.posicionarEspantalho('perto');
    qa.posicionar(qa.espantalho, 0, 4);
    await qa.esperar(60);
    await qa.limpar();
    const laco = qa.scene.components['efeitos-laco'];
    const centro = qa.espantalho.object3D.getWorldPosition(new THREE.Vector3()).setY(1.2);
    let puxou = false;
    let acertou = false;
    qa.scene.addEventListener('laco-puxada', () => { puxou = true; }, { once: true });
    const preso = new Promise(r => qa.scene.addEventListener('laco-preso', () => {
      const t = performance.now();
      const ver = () => laco.argola.visible || puxou || performance.now() - t > 3000 ? r(true) : setTimeout(ver, 5);
      ver();
    }, { once: true }));
    const marcaZ = qa.prova.data.marca.z;
    qa.scene.emit('feitico-disparado', { feitico: 'accio', disparo: 'qa-accio', laco: true, origem: { x: 0, y: 1.2, z: marcaZ }, direcao: { x: 0, y: 0, z: 1 } }, false);
    acertou = await Promise.race([preso, qa.esperar(4000)]);
    const argola = { distancia: laco.argola.visible ? laco.argola.position.distanceTo(centro) : null,
      ...qa.medir(() => [laco.argola], centro) };
    await qa.ate(() => puxou, 5000);
    await qa.ate(() => qa.fx.transientBursts.some(b => b.group.name === 'spell-impact-accio' && b.elapsed > 0.1), 400);
    return { argola, puxada: { acertou: Boolean(acertou && puxou), ...qa.medir(qa.impactos, centro) } };
  });
  console.log('argola a', accio.argola.distancia, 'm do espantalho');
  if (!(accio.argola.distancia < 0.3)) falhas.push('argola do Accio fora do espantalho');
  conferir('mesa accio argola', accio.argola);
  conferir('mesa accio puxada', accio.puxada);
  // Wingardium: o objeto arremessado que acerta o espantalho mostra o impacto.
  conferir('mesa wingardium-leviosa', await mesa.evaluate(async () => {
    await qa.limpar();
    // O Accio deixou o espantalho puxado; ele volta à pose de base antes do arremesso.
    const boneco = qa.espantalho.components['alvo-boneco'];
    boneco.descongelar?.();
    boneco.resetDummyImmediate();
    await qa.esperar(100);
    const marcaZ = qa.prova.data.marca.z;
    const objeto = document.querySelector('#objetos-prova .objeto-lancavel').components['objeto-lancavel'];
    const centro = qa.espantalho.object3D.getWorldPosition(new THREE.Vector3()).setY(1.2);
    let acertou = false;
    qa.espantalho.addEventListener('objeto-impacto', () => { acertou = true; }, { once: true });
    qa.scene.emit('feitico-disparado', { feitico: 'wingardium-leviosa', disparo: 'qa-wing', laco: true,
      origem: { x: 0, y: 1.2, z: marcaZ }, direcao: { ...objeto.centro(new THREE.Vector3()).sub(new THREE.Vector3(0, 1.2, marcaZ)).normalize() } }, false);
    await qa.esperar(700);
    const v = centro.clone().sub(objeto.centro(new THREE.Vector3())).divideScalar(0.55);
    v.y += 0.5 * 9.81 * 0.55;
    v.divideScalar(1.5);
    qa.scene.emit('feitico-solto', { feitico: 'wingardium-leviosa', velocidade: { ...v } }, false);
    await qa.ate(() => acertou, 4000);
    await qa.ate(() => qa.fx.transientBursts.some(b => b.group.name === 'spell-impact-wingardium-leviosa' && b.elapsed > 0.1), 400);
    return { acertou, ...qa.medir(qa.impactos, centro) };
  }));
  // Alvo com alvo-boneco: a explosão da Bombarda é só a dele. O acerto não emite `feitico-impacto`
  // (o som tocaria duas vezes).
  const boneco = await mesa.evaluate(async () => {
    await qa.limpar();
    const alvo = document.querySelector('#training-dummy');
    let impactos = 0;
    qa.scene.addEventListener('feitico-impacto', () => { impactos++; });
    qa.posicionar(alvo, 180, 4);
    await qa.esperar(60);
    const r = await qa.caso('bombarda', alvo, false);
    return { acertou: r.acertou, desenhos: qa.impactos().length, impactos };
  });
  if (!boneco.acertou || boneco.desenhos || boneco.impactos) falhas.push('boneco: ' + JSON.stringify(boneco));
  await mesa.close();

  // ---------- Quest emulado, rig girado ----------
  const vr = await navegador.newPage();
  vr.setDefaultTimeout(60000);
  vr.on('pageerror', e => erros.push(String(e)));
  await vr.addInitScript({ content: fs.readFileSync(require.resolve('iwer/build/iwer.min.js'), 'utf8') +
    ';window.device=new IWER.XRDevice(IWER.metaQuest3); device.installRuntime({forceInstall:true});' });
  await vr.goto(base);
  await vr.waitForFunction(pronta);
  await vr.locator('.a-enter-vr-button').click();
  await vr.waitForFunction(() => document.querySelector('#vr-menu').object3D.visible);
  await preparar(vr);
  await vr.evaluate(() => document.querySelector('#vr-menu').components['menu-painel'].fechar());
  for (const graus of [0, 90, 180, 270]) {
    for (const f of DIRETOS) {
      conferir(`quest ${graus} ${f}`, await vr.evaluate(async ([f, graus]) => {
        qa.prova.posicionarEspantalho('perto');
        qa.posicionar(qa.espantalho, graus, 3);
        device.controllers.right.position.set(0, 1.25, -0.3);
        device.controllers.right.quaternion.set(0, 0, 0, 1);
        await qa.esperar(250);
        return qa.caso(f, qa.espantalho, true);
      }, [f, graus]));
    }
  }
  assert.deepEqual(erros, []);
  assert.deepEqual(falhas, []);
  console.log('efeito-no-alvo: ok');
}).catch(erro => { console.error(erro); process.exit(1); });
