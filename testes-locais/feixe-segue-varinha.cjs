// Ensaio D6 (feixe segue a ponta da varinha): lança Crucio (com modelo GLB efeito-crucio.glb e
// fallback procedural) e Expelliarmus na mesa e no perfil Meta Quest 3 do IWER, nas duas mãos
// (direita e esquerda), movendo a mão, andando, girando e executando o Aparato durante o feixe.
// Verifica a cada quadro que a origem do feixe (inclusive do GLB) acompanha #wand-tip, que o alvo
// e o ponto final permanecem fixos e que nenhum feixe sobra na cena após o término.
// Uso, a partir da raiz da worktree: node testes-locais/feixe-segue-varinha.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { comNavegador } = require('./ambiente.cjs');

const FEITICOS = ['crucio', 'expelliarmus'];

comNavegador(async (browser, url) => {
  const erros = [];

  // ---------------------------------------------------------------- 1. Modo de mesa (direita e esquerda)
  const mesa = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  mesa.setDefaultTimeout(30000);
  mesa.on('pageerror', (e) => erros.push(String(e)));
  await mesa.goto(url);
  await mesa.waitForFunction(() =>
    document.querySelector('a-scene')?.renderStarted &&
    document.querySelector('#training-dummy')?.getObject3D('mesh') &&
    document.querySelector('a-scene')?.components['efeitos-feiticos'] &&
    AFRAME.components['efeitos-feiticos'].modelos.pronto('crucio', 'feixe'));

  for (const mao of ['right', 'left']) {
    for (const feitico of FEITICOS) {
      const res = await mesa.evaluate(async ({ mao, feitico }) => {
        const scene = document.querySelector('a-scene');
        const fx = scene.components['efeitos-feiticos'];
        const loco = document.querySelector('#player-rig').components['locomocao-jogador'];
        const rig = document.querySelector('#player-rig').object3D;
        const hand = document.querySelector('#wand-hand').object3D;
        const tip = document.querySelector('#wand-tip').object3D;
        const select = document.getElementById('handedness');
        select.value = mao;
        select.dispatchEvent(new Event('change'));
        rig.position.set(0, 0, 1);
        rig.rotation.set(0, 0, 0);
        loco.recarga = 0;
        loco.parar();
        await new Promise((r) => requestAnimationFrame(r));

        const quadro = () => new Promise((r) => requestAnimationFrame(r));
        const esperarLimpo = async () => {
          const fim = performance.now() + 4000;
          while (fx.activeBeams.length && performance.now() < fim) await quadro();
        };
        await esperarLimpo();

        // Dispara pela ponta atual da varinha (igual ao tracado-varinha.fire).
        tip.updateWorldMatrix(true, false);
        const origemInicial = tip.getWorldPosition(new THREE.Vector3());
        const dirInicial = new THREE.Vector3(0, 0, -1).transformDirection(tip.matrixWorld);
        scene.emit('feitico-disparado', {
          feitico, cor: feitico === 'crucio' ? '#2be84a' : '#e6192e', disparo: 'd6-mesa',
          origem: { x: origemInicial.x, y: origemInicial.y, z: origemInicial.z },
          direcao: { x: dirInicial.x, y: dirInicial.y, z: dirInicial.z },
        }, false);

        const beam = fx.activeBeams.at(-1);
        const hitInicial = beam.hitPoint.clone();
        const temModelo = Boolean(beam.modelo);
        const segue = Boolean(beam.segue);
        let maxErrOrigem = 0;
        let maxErrDestino = 0;
        let maxErrModelo = 0;
        let maxDeslocPonta = 0;
        let amostras = 0;

        const amostrar = () => {
          if (!fx.activeBeams.includes(beam)) return;
          tip.updateWorldMatrix(true, false);
          const ponta = tip.getWorldPosition(new THREE.Vector3());
          beam.group.updateMatrixWorld(true);
          const origFeixe = beam.group.getWorldPosition(new THREE.Vector3());
          const fimFeixe = new THREE.Vector3(0, 0, -beam.beamLength).applyMatrix4(beam.group.matrixWorld);
          maxErrOrigem = Math.max(maxErrOrigem, ponta.distanceTo(origFeixe));
          maxErrDestino = Math.max(maxErrDestino, hitInicial.distanceTo(fimFeixe));
          maxDeslocPonta = Math.max(maxDeslocPonta, ponta.distanceTo(origemInicial));
          if (beam.modelo) {
            const origMod = beam.modelo.raiz.getWorldPosition(new THREE.Vector3());
            maxErrModelo = Math.max(maxErrModelo, ponta.distanceTo(origMod));
          }
          amostras += 1;
        };

        // 1) Move a mão (girando o punho), 2) anda, 3) gira o rig, 4) executa Aparato.
        for (let i = 0; i < 4; i++) {
          hand.rotation.y += 0.12;
          hand.rotation.x += 0.05;
          await quadro();
          amostrar();
        }
        for (let i = 0; i < 4; i++) {
          loco.andar(1, 0.5, 0.05);
          await quadro();
          amostrar();
        }
        loco.girar(1);
        await quadro();
        amostrar();
        loco.iniciarDash({ direcao: { x: -1, z: 0 } });
        for (let i = 0; i < 6; i++) {
          await quadro();
          amostrar();
        }

        const hitDepois = beam.hitPoint.distanceTo(hitInicial);
        await esperarLimpo();
        const sobrou = fx.activeBeams.length;
        const feixesNaCena = fx.effectsRoot.children.filter((c) => c === beam.group).length;
        const modelosOrfaos = beam.modelo?.raiz.parent ? 1 : 0;
        return {
          mao, feitico, segue, temModelo, amostras,
          maxErrOrigem, maxErrDestino, maxErrModelo, maxDeslocPonta,
          hitDepois, sobrou, feixesNaCena, modelosOrfaos,
        };
      }, { mao, feitico });

      assert.equal(res.segue, true, `mesa ${mao} ${feitico}: deveria seguir a ponta`);
      if (feitico === 'crucio') assert.equal(res.temModelo, true, 'Crucio deveria usar efeito-crucio.glb');
      assert(res.amostras >= 8, `amostras insuficientes: ${res.amostras}`);
      assert(res.maxDeslocPonta > 0.5, `ponta deveria se mover > 0,5 m (${res.maxDeslocPonta.toFixed(2)} m)`);
      assert(res.maxErrOrigem < 0.01, `mesa ${mao} ${feitico}: origem atrasou ${res.maxErrOrigem.toFixed(4)} m`);
      assert(res.maxErrDestino < 0.02, `mesa ${mao} ${feitico}: ponto final moveu ${res.maxErrDestino.toFixed(4)} m`);
      assert(res.maxErrModelo < 0.01, `mesa ${mao} ${feitico}: GLB atrasou ${res.maxErrModelo.toFixed(4)} m`);
      assert(res.hitDepois < 1e-6, `hitPoint alterou: ${res.hitDepois}`);
      assert.deepEqual([res.sobrou, res.feixesNaCena, res.modelosOrfaos], [0, 0, 0], 'nenhum feixe pode sobrar');
      console.log(`PASS mesa (${mao}) ${feitico}${res.temModelo ? ' [GLB]' : ''}: desloc=${res.maxDeslocPonta.toFixed(2)}m errOrig=${res.maxErrOrigem.toFixed(4)}m errDest=${res.maxErrDestino.toFixed(4)}m`);
    }
  }
  await mesa.close();

  // ---------------------------------------------------------------- 2. IWER Quest 3 (direita e esquerda)
  for (const mao of ['right', 'left']) {
    const vr = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    vr.setDefaultTimeout(30000);
    vr.on('pageerror', (e) => erros.push(String(e)));
    await vr.addInitScript({
      content:
        fs.readFileSync(require.resolve('iwer/build/iwer.min.js'), 'utf8') +
        ";IWER.metaQuest3.controllerConfig.layout.left.gamepad.buttons.splice(7,9,null,null,null,null,null,{id:'menu',type:'binary'}); window.device=new IWER.XRDevice(IWER.metaQuest3); device.installRuntime({forceInstall:true});",
    });
    await vr.goto(url);
    await vr.waitForFunction(() =>
      document.querySelector('a-scene')?.renderStarted &&
      document.querySelector('#training-dummy')?.getObject3D('mesh') &&
      AFRAME.components['efeitos-feiticos'].modelos.pronto('crucio', 'feixe'));
    await vr.locator('.a-enter-vr-button').click();
    await vr.waitForFunction(() =>
      document.querySelector('a-scene').is('vr-mode') &&
      document.querySelector('#vr-menu').object3D.visible);

    await vr.evaluate(async (mao) => {
      const scene = document.querySelector('a-scene');
      const session = scene.renderer.xr.getSession();
      window.qa = {
        scene,
        async frames(n = 2) { while (n-- > 0) await new Promise((r) => session.requestAnimationFrame(r)); },
        async apertar(id, lado) {
          device.controllers[lado].updateButtonValue(id, 1); await this.frames(2);
          device.controllers[lado].updateButtonValue(id, 0); await this.frames(2);
        },
      };
      await qa.apertar('trigger', mao);
      await qa.apertar('menu', 'left');
    }, mao);

    for (const feitico of FEITICOS) {
      const res = await vr.evaluate(async ({ mao, feitico }) => {
        const scene = qa.scene;
        const fx = scene.components['efeitos-feiticos'];
        const loco = document.querySelector('#player-rig').components['locomocao-jogador'];
        const rig = document.querySelector('#player-rig').object3D;
        const tip = document.querySelector('#wand-tip').object3D;
        const ctl = device.controllers[mao];
        const esq = device.controllers.left;
        const dir = device.controllers.right;

        const esperarLimpo = async () => {
          const fim = performance.now() + 4000;
          while (fx.activeBeams.length && performance.now() < fim) await qa.frames(1);
        };
        await esperarLimpo();

        rig.position.set(0, 0, 1);
        rig.rotation.set(0, 0, 0);
        loco.recarga = 0;
        loco.parar();
        ctl.position.set(mao === 'right' ? 0.2 : -0.2, 1.2, -0.3);
        ctl.quaternion.set(0, 0, 0, 1);
        await qa.frames(3);

        tip.updateWorldMatrix(true, false);
        const origemInicial = tip.getWorldPosition(new THREE.Vector3());
        const dirInicial = new THREE.Vector3(0, 0, -1).transformDirection(tip.matrixWorld);
        scene.emit('feitico-disparado', {
          feitico, cor: feitico === 'crucio' ? '#2be84a' : '#e6192e', disparo: 'd6-vr',
          origem: { x: origemInicial.x, y: origemInicial.y, z: origemInicial.z },
          direcao: { x: dirInicial.x, y: dirInicial.y, z: dirInicial.z },
        }, false);

        const beam = fx.activeBeams.at(-1);
        const hitInicial = beam.hitPoint.clone();
        const temModelo = Boolean(beam.modelo);
        const segue = Boolean(beam.segue);
        let maxErrOrigem = 0;
        let maxErrDestino = 0;
        let maxErrModelo = 0;
        let maxDeslocPonta = 0;
        let amostras = 0;

        const amostrar = () => {
          if (!fx.activeBeams.includes(beam)) return;
          tip.updateWorldMatrix(true, false);
          const ponta = tip.getWorldPosition(new THREE.Vector3());
          beam.group.updateMatrixWorld(true);
          const origFeixe = beam.group.getWorldPosition(new THREE.Vector3());
          const fimFeixe = new THREE.Vector3(0, 0, -beam.beamLength).applyMatrix4(beam.group.matrixWorld);
          maxErrOrigem = Math.max(maxErrOrigem, ponta.distanceTo(origFeixe));
          maxErrDestino = Math.max(maxErrDestino, hitInicial.distanceTo(fimFeixe));
          maxDeslocPonta = Math.max(maxDeslocPonta, ponta.distanceTo(origemInicial));
          if (beam.modelo) {
            const origMod = beam.modelo.raiz.getWorldPosition(new THREE.Vector3());
            maxErrModelo = Math.max(maxErrModelo, ponta.distanceTo(origMod));
          }
          amostras += 1;
        };

        // 1) Move a mão no VR, 2) anda no analógico esquerdo, 3) gira no analógico direito, 4) Aparato no A.
        for (let i = 1; i <= 5; i++) {
          ctl.position.set((mao === 'right' ? 0.2 : -0.2) + i * 0.08, 1.2 + i * 0.04, -0.3);
          await qa.frames(1);
          amostrar();
        }
        esq.updateAxes('thumbstick', 1, 0);
        for (let i = 0; i < 6; i++) { await qa.frames(1); amostrar(); }
        esq.updateAxes('thumbstick', 0, 0);

        dir.updateAxes('thumbstick', 1, 0);
        await qa.frames(2);
        amostrar();
        dir.updateAxes('thumbstick', 0, 0);
        await qa.frames(2);
        amostrar();

        dir.updateButtonValue('a-button', 1);
        for (let i = 0; i < 6; i++) { await qa.frames(1); amostrar(); }
        dir.updateButtonValue('a-button', 0);

        const hitDepois = beam.hitPoint.distanceTo(hitInicial);
        await esperarLimpo();
        const sobrou = fx.activeBeams.length;
        const feixesNaCena = fx.effectsRoot.children.filter((c) => c === beam.group).length;
        const modelosOrfaos = beam.modelo?.raiz.parent ? 1 : 0;
        return {
          mao, feitico, segue, temModelo, amostras,
          maxErrOrigem, maxErrDestino, maxErrModelo, maxDeslocPonta,
          hitDepois, sobrou, feixesNaCena, modelosOrfaos,
        };
      }, { mao, feitico });

      assert.equal(res.segue, true, `IWER ${mao} ${feitico}: deveria seguir a ponta`);
      if (feitico === 'crucio') assert.equal(res.temModelo, true, 'IWER Crucio deveria usar efeito-crucio.glb');
      assert(res.amostras >= 10, `amostras insuficientes no IWER: ${res.amostras}`);
      assert(res.maxDeslocPonta > 0.5, `IWER ponta moveu pouco (${res.maxDeslocPonta.toFixed(2)} m)`);
      assert(res.maxErrOrigem < 0.01, `IWER ${mao} ${feitico}: origem atrasou ${res.maxErrOrigem.toFixed(4)} m`);
      assert(res.maxErrDestino < 0.02, `IWER ${mao} ${feitico}: ponto final moveu ${res.maxErrDestino.toFixed(4)} m`);
      assert(res.maxErrModelo < 0.01, `IWER ${mao} ${feitico}: GLB atrasou ${res.maxErrModelo.toFixed(4)} m`);
      assert(res.hitDepois < 1e-6, `IWER hitPoint alterou: ${res.hitDepois}`);
      assert.deepEqual([res.sobrou, res.feixesNaCena, res.modelosOrfaos], [0, 0, 0], 'nenhum feixe pode sobrar no IWER');
      console.log(`PASS IWER (${mao}) ${feitico}${res.temModelo ? ' [GLB]' : ''}: desloc=${res.maxDeslocPonta.toFixed(2)}m errOrig=${res.maxErrOrigem.toFixed(4)}m errDest=${res.maxErrDestino.toFixed(4)}m`);
    }
    await vr.close();
  }

  assert.deepEqual(erros, []);
  console.log('feixe-segue-varinha: ok');
}).catch((erro) => {
  console.error(erro);
  process.exit(1);
});
