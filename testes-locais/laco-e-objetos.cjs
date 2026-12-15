// Objetos lançáveis, laço de Wingardium Leviosa e Accio e efeitos do laço, em modo de mesa, com os eventos
// do laço e da voz simulados. Serve a pasta src/ desta cópia; raízes extras opcionais completam arquivos
// ausentes, como as texturas de efeitos: node laco-e-objetos.cjs [raiz-extra ...]
const {chromium} = require('playwright-core');
const path = require('node:path'), fs = require('node:fs'), http = require('node:http');
const root = path.resolve(__dirname, '..', 'src');
const extras = process.argv.slice(2).map(p => path.resolve(p));
// As texturas do laço podem estar na própria src/ ou numa raiz extra.
const comTexturas = [root, ...extras].some(r => fs.existsSync(path.join(r, 'assets/textures/efeitos/laco-wingardium.png')));
const results = [];
const check = (nome, ok, info = '') => results.push([ok ? 'PASSA' : 'FALHA', nome, info]);
(async () => {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname);
    const file = [root, ...extras].map(r => path.join(r, rel)).find(f => fs.existsSync(f));
    if (!file) { res.writeHead(404).end(); return; }
    res.setHeader('Content-Type', ({'.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript',
      '.glb': 'model/gltf-binary', '.png': 'image/png'})[path.extname(file)] || 'application/octet-stream');
    fs.createReadStream(file).pipe(res);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({channel: 'chrome', args: ['--enable-unsafe-swiftshader']});
  try {
    const page = await browser.newPage({viewport: {width: 1280, height: 800}});
    await page.addInitScript(require('./ambiente.cjs').pularTutorial);
    page.setDefaultTimeout(30000);
    const errors = []; page.on('pageerror', e => errors.push(String(e.stack || e)));
    const ausentes = [];
    page.on('response', r => { if (r.status() === 404) ausentes.push(new URL(r.url()).pathname); });
    page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
    await page.goto('http://127.0.0.1:' + server.address().port, {timeout: 120000});
    await page.waitForFunction(() => document.querySelector('a-scene')?.renderStarted &&
      Array.from(document.querySelectorAll('[gltf-model]')).every(e => e.getObject3D('mesh')), null, {timeout: 120000});
    const wait = ms => page.waitForTimeout(ms);
    await page.evaluate(() => {
      const scene = document.querySelector('a-scene');
      window.qa = {log: []};
      // Só os seis objetos do pátio; os da área da prova são conferidos em prova-combos.cjs.
      window.obj = i => document.querySelectorAll('#objetos-lancaveis .objeto-lancavel')[i].components['objeto-lancavel'];
      for (const evt of ['objeto-impacto', 'objeto-quebrado', 'objeto-restaurado', 'objeto-chegou', 'laco-preso',
        'laco-falhou', 'laco-puxada', 'laco-arremesso', 'accio-puxada', 'objeto-colisao', 'laco-promovido'])
        scene.addEventListener(evt, e => qa.log.push([evt, e.detail]));
      window.emit = (nome, detail, el = scene) => el.emit(nome, detail, true);
      // Conjuração: com o reforço de voz na cena, a voz confirmada antes do disparo fica pendente e o próprio
      // reforço anuncia o tipo no disparo; a confirmação tardia (momento 'voz') é anunciada diretamente.
      window.conj = (feitico, tipo, momento = 'disparo') => {
        const reforco = scene.components['reforco-voz'];
        if (reforco && momento === 'disparo') { reforco.pendente = tipo === 'completa' ? feitico : null; return; }
        emit('feitico-conjuracao', {feitico, tipo, fator: tipo === 'completa' ? 1 : 0.5, momento});
      };
      // Dispara o laço mirando o centro do objeto i (ou o boneco com i = -1), a partir da ponta da varinha.
      window.lacar = (feitico, i) => {
        const tip = document.querySelector('#wand-tip').object3D, o = new THREE.Vector3();
        tip.getWorldPosition(o);
        const alvo = i < 0 ? document.querySelector('#training-dummy').object3D.getWorldPosition(new THREE.Vector3()).setY(1.2)
          : obj(i).centro();
        const d = alvo.sub(o).normalize();
        emit('feitico-disparado', {feitico, origem: {x: o.x, y: o.y, z: o.z}, direcao: {x: d.x, y: d.y, z: d.z}, laco: true});
      };
      // Solta o laço com velocidade apontada do objeto i ao peito do boneco.
      window.soltarNoBoneco = (feitico, i, rapidez) => {
        const c = obj(i).centro(), alvo = new THREE.Vector3(0, 1.25, -4);
        const v = alvo.sub(c).normalize().multiplyScalar(rapidez);
        emit('feitico-solto', {feitico, posicao: {x: c.x, y: c.y, z: c.z}, velocidade: {x: v.x, y: v.y, z: v.z}});
      };
      window.ultimo = nome => qa.log.filter(e => e[0] === nome).pop()?.[1] || null;
      // Estado visível dos efeitos do laço.
      window.amostrarFx = async ms => {
        const vistos = {rastro: new Set(), argola: false, helice: false, plumas: 0};
        for (const fim = performance.now() + ms; performance.now() < fim;) {
          await new Promise(r => requestAnimationFrame(r));
          const f = fx();
          if (f.rastro) vistos.rastro.add(f.rastro);
          vistos.argola ||= f.argola; vistos.helice ||= f.helice; vistos.plumas = Math.max(vistos.plumas, f.plumas);
        }
        return {...vistos, rastro: [...vistos.rastro].join() || null};
      };
      window.fx = () => {
        const c = scene.components['efeitos-laco'];
        const rastros = Array.from(c.rastros.values()).filter(r => r.malha.visible);
        return {argola: c.argola.visible, mapa: c.argola.material.map?.image?.src?.split('/').pop() || null,
          helice: c.helices.every(h => h.visible), plumas: c.plumas.filter(p => p.visible).length, halo: c.halo.visible,
          rastro: rastros.map(r => r.completa ? 'completa' : 'simples').join() || null};
      };
    });
    const ev = (expr, arg) => page.evaluate(expr, arg);

    // 1. Objetos na cena.
    const inicial = await ev(() => Array.from(document.querySelectorAll('#objetos-lancaveis .objeto-lancavel'), el => {
      const c = el.components['objeto-lancavel'], p = el.object3D.position;
      return {tipo: c.tipo, raio: c.raio, vida: c.vida, estado: c.estado, y: p.y,
        classes: el.classList.contains('alvo-feitico') && el.classList.contains('obstaculo-feitico'), malha: !!el.getObject3D('mesh')};
    }));
    check('Seis objetos com modelo, classes e contrato', inicial.length === 6 && inicial.every(o => o.malha && o.classes && o.y === 0 && o.estado === 'livre'),
      inicial.map(o => `${o.tipo}:r${o.raio}/v${o.vida}`).join(' '));

    // 2. Queda, quique e repouso no piso.
    const queda = await ev(async () => {
      const o = obj(0); o.el.object3D.position.y = 2; o.parado = false;
      let maxApos = 0, tocou = false;
      for (let i = 0; i < 60; i++) {
        await new Promise(r => setTimeout(r, 40));
        const y = o.el.object3D.position.y;
        if (o.velocidade.y > 0) tocou = true;
        if (tocou) maxApos = Math.max(maxApos, y);
      }
      return {y: o.el.object3D.position.y, parado: o.parado, quique: maxApos};
    });
    check('Objeto solto cai, quica e repousa no piso', queda.y === 0 && queda.parado && queda.quique > 0.02,
      `y=${queda.y} quique=${queda.quique.toFixed(3)}`);

    // 3. Dano imediato, dano contínuo, quebra e retorno em 10 s (balde esquerdo, vida 20).
    await ev(() => emit('feitico-acerto', {feitico: 'bombarda', conjuracao: 'simples', direcao: {x: -1, y: 0, z: 0}}, obj(2).el));
    await wait(100);
    let s = await ev(() => ({vida: obj(2).vida, x: obj(2).el.object3D.position.x}));
    check('Bombarda simples tira 18 e empurra o balde', s.vida === 2 && s.x < -2.36, `vida=${s.vida} x=${s.x.toFixed(3)}`);
    await wait(1500);
    await ev(() => emit('feitico-dano', {dano: 3, feitico: 'confringo', conjuracao: 'simples', origem: 'queimadura'}, obj(2).el));
    s = await ev(() => ({q: obj(2).quebrado, vis: obj(2).el.object3D.visible, lascas: obj(2).lascas.length,
      classe: obj(2).el.classList.contains('alvo-feitico'), evento: !!ultimo('objeto-quebrado')}));
    check('Dano contínuo zera a vida e quebra em 6 a 10 lascas', s.q && !s.vis && s.lascas >= 6 && s.lascas <= 10 && !s.classe && s.evento,
      `lascas=${s.lascas}`);
    await wait(1400);
    s = await ev(() => obj(2).lascas.length);
    check('Lascas somem em cerca de 1,2 s', s === 0, `restantes=${s}`);

    // 4. Wingardium simples no caixote esquerdo, arremesso contra o boneco.
    await ev(() => { conj('wingardium-leviosa', 'simples'); lacar('wingardium-leviosa', 0); });
    await wait(600);
    s = await ev(() => ({estado: obj(0).estado, y: obj(0).el.object3D.position.y,
      fio: document.querySelector('a-scene').components['laco-feiticos'].fio.visible}));
    check('Wingardium prende o caixote, que sobe e segue a ponta', s.estado === 'levitando' && s.y > 0.3 && s.fio,
      `estado=${s.estado} y=${s.y.toFixed(3)}`);
    s = await ev(() => fx());
    check(comTexturas ? 'Argola ciano no alvo; sem hélice nem plumas na simples' : 'Sem textura, a argola não aparece',
      (comTexturas ? s.argola && s.mapa === 'laco-wingardium.png' : !s.argola) && !s.helice && s.plumas === 0, JSON.stringify(s));
    s = await ev(async () => { soltarNoBoneco('wingardium-leviosa', 0, 6); await new Promise(r => requestAnimationFrame(r)); await new Promise(r => requestAnimationFrame(r)); return fx(); });
    check('Arremesso simples encerra a argola', !s.argola, JSON.stringify(s));
    await wait(1200);
    s = await ev(() => ({imp: ultimo('objeto-impacto'), q: obj(0).quebrado}));
    check('Caixote lançado na simples causa 52 e se quebra', s.imp?.dano === 52 && s.imp.objeto === 'caixote' &&
      s.imp.conjuracao === 'simples' && s.q, JSON.stringify(s.imp && {dano: s.imp.dano, v: s.imp.velocidade?.toFixed(2)}));

    // 5. Barril na simples: balança e não sai do chão; sem promoção, o laço se desfaz.
    await ev(() => { qa.log = []; conj('wingardium-leviosa', 'simples'); lacar('wingardium-leviosa', 1); });
    let incl = 0;
    for (let i = 0; i < 8; i++) { await wait(40); incl = Math.max(incl, await ev(() => Math.abs(obj(1).el.object3D.rotation.z))); }
    await wait(1700);
    s = await ev(() => ({y: obj(1).el.object3D.position.y, estado: obj(1).estado,
      laco: document.querySelector('a-scene').components['laco-feiticos'].laco, rz: obj(1).el.object3D.rotation.z}));
    check('Barril na simples balança ±8–10° e fica no chão', incl > THREE_DEG(6) && incl <= THREE_DEG(10) && s.y === 0 && s.estado === 'livre' && s.rz === 0,
      `inclinação=${(incl * 180 / Math.PI).toFixed(1)}°`);
    check('Sem promoção por voz, o laço do barril se desfaz', s.laco === null);

    // 6. Barril com promoção por voz dentro da janela: sobe e, lançado na completa, causa 84.
    await ev(() => { qa.log = []; conj('wingardium-leviosa', 'simples'); lacar('wingardium-leviosa', 3); });
    await wait(500);
    await ev(() => conj('wingardium-leviosa', 'completa', 'voz'));
    await wait(600);
    s = await ev(() => ({estado: obj(3).estado, y: obj(3).el.object3D.position.y}));
    check('Promoção por voz faz o barril subir', s.estado === 'levitando' && s.y > 0.2, `y=${s.y.toFixed(3)}`);
    s = await ev(() => fx());
    check('Wingardium completo mostra hélice dupla' + (comTexturas ? ' e plumas' : ''),
      s.helice && (comTexturas ? s.plumas > 0 : s.plumas === 0), JSON.stringify(s));
    s = await ev(async () => { soltarNoBoneco('wingardium-leviosa', 3, 6); await new Promise(r => requestAnimationFrame(r)); await new Promise(r => requestAnimationFrame(r)); return fx(); });
    check('Arremesso completo encerra hélice e plumas', !s.helice && s.plumas === 0, JSON.stringify(s));
    await wait(1200);
    s = await ev(() => ultimo('objeto-impacto'));
    check('Barril lançado na completa causa 84', s?.dano === 84 && s.objeto === 'barril' && s.conjuracao === 'completa', JSON.stringify(s && s.dano));

    // 7. Accio simples no balde direito (puxada automática no modo de mesa).
    await ev(() => { qa.log = []; conj('accio', 'simples'); lacar('accio', 5); });
    await wait(1500);
    s = await ev(() => {
      const h = new THREE.Vector3(); document.querySelector('#head').object3D.getWorldPosition(h);
      const c = obj(5).centro();
      return {estado: obj(5).estado, chegou: !!ultimo('objeto-chegou'), dist: Math.hypot(c.x - h.x, c.z - h.z), y: c.y};
    });
    check('Accio puxa o balde até ~0,8 m e ele flutua', s.estado === 'puxando' && s.chegou && Math.abs(s.dist - 0.8) < 0.08 && s.y > 0.9,
      `dist=${s.dist.toFixed(3)} y=${s.y.toFixed(3)}`);
    await wait(6500);
    s = await ev(() => ({estado: obj(5).estado, y: obj(5).el.object3D.position.y}));
    check('Após 6 s de flutuação, o balde volta ao chão e fica livre', s.estado === 'livre' && s.y === 0, `y=${s.y}`);

    // 8. Accio pela pose: o laço espera 3 s, pulsando; sem puxada, desfaz; com a ponta indo à cabeça, puxa.
    await ev(() => { document.querySelector('a-scene').setAttribute('laco-feiticos', 'puxadaAutomaticaMesa', false);
      qa.log = []; conj('accio', 'completa'); lacar('accio', 4); });
    await wait(2300);
    s = await ev(() => ({aberto: !!document.querySelector('a-scene').components['laco-feiticos'].laco, falhou: ultimo('laco-falhou'),
      puxe: document.querySelector('a-scene').components['efeitos-laco'].argola.userData.puxeAgora === true}));
    check('Aos 2,3 s o laço do Accio ainda espera a puxada', s.aberto && !s.falhou, JSON.stringify(s));
    check(comTexturas ? 'Argola do Accio pulsa como "puxe agora" enquanto espera' : 'Sem textura, a argola não pulsa',
      s.puxe === comTexturas, JSON.stringify(s));
    await wait(1000);
    s = await ev(() => ultimo('laco-falhou'));
    check('Sem puxada em 3 s, o laço do Accio se desfaz', s?.motivo === 'sem-puxada');
    await ev(() => { qa.log = []; conj('accio', 'completa'); lacar('accio', 4); });
    await ev(async () => {
      const hand = document.querySelector('#wand-hand').object3D;
      for (let i = 0; i < 8; i++) { hand.position.z += 0.05; await new Promise(r => setTimeout(r, 16)); }
    });
    await wait(300);
    s = await ev(() => ({puxada: ultimo('laco-puxada'), estado: obj(4).estado}));
    check('Puxada da ponta em direção à cabeça aciona o Accio completo', s.puxada?.conjuracao === 'completa' && s.estado === 'puxando',
      JSON.stringify(s.puxada));
    await page.waitForFunction(() => obj(4).flutuarAte > 0, null, {timeout: 5000}).catch(() => {});
    await wait(200);
    s = await ev(() => ({...fx(), flutua: obj(4).flutuarAte > 0}));
    check(comTexturas ? 'Halo sob o objeto que flutua após o Accio completo' : 'Sem textura, o halo não aparece',
      s.flutua && s.halo === comTexturas, JSON.stringify(s));
    await ev(() => document.querySelector('#reset-wand').click());

    // 8b. Puxada tolerante: deriva lenta e gesto lateral não puxam; puxão para baixo ou para trás a ~1 m/s puxa.
    const mover = (dx, dy, dz, passos = 8) => page.evaluate(async ([dx, dy, dz, passos]) => {
      const hand = document.querySelector('#wand-hand').object3D;
      for (let i = 0; i < passos; i++) { hand.position.x += dx; hand.position.y += dy; hand.position.z += dz;
        await new Promise(r => requestAnimationFrame(r)); }
    }, [dx, dy, dz, passos]);
    // Os objetos puxados aqui voltam ao chão, na posição de origem, para não alterar os casos seguintes.
    const devolver = i => page.evaluate(([i, p]) => { const o = obj(i); o.soltar(); o.el.object3D.position.set(p[0], 0, p[2]);
      o.velocidade.set(0, 0, 0); o.parado = true; }, [i, origem8b[i]]);
    await page.waitForFunction(() => obj(3).estado === 'livre' && obj(4).estado === 'livre', null, {timeout: 15000});
    const origem8b = await ev(() => ({3: obj(3).el.object3D.position.toArray(), 4: obj(4).el.object3D.position.toArray()}));
    await ev(() => { qa.log = []; conj('accio', 'simples'); lacar('accio', 3); });
    await mover(0, -0.004, 0.004, 20);   // ~0,3 m/s em diagonal para baixo e para trás
    await mover(0.016, 0, 0, 12);        // ~1 m/s para o lado de fora
    s = await ev(() => ({puxada: ultimo('laco-puxada'), aberto: !!document.querySelector('a-scene').components['laco-feiticos'].laco}));
    check('Deriva lenta e gesto lateral não acionam a puxada', !s.puxada && s.aberto, JSON.stringify(s));
    await mover(0, -0.016, 0, 10);       // ~1 m/s para baixo
    s = await ev(() => ultimo('laco-puxada'));
    check('Puxão para baixo a ~1 m/s aciona o Accio', !!s && s.forca > 0.7 && s.forca < 1.6, JSON.stringify(s));
    await devolver(3);
    await ev(() => document.querySelector('#reset-wand').click());
    // Andar para trás e girar com a mão parada em relação ao jogador não puxam; a mesma marcha somada a um puxão, sim.
    await ev(() => { qa.log = []; conj('accio', 'simples'); lacar('accio', 3); });
    const moverRig = (dz, giro, passos) => page.evaluate(async ([dz, giro, passos]) => {
      const rig = document.querySelector('#player-rig').object3D;
      for (let i = 0; i < passos; i++) { rig.position.z += dz; rig.rotation.y += giro; await new Promise(r => requestAnimationFrame(r)); }
    }, [dz, giro, passos]);
    await moverRig(0.025, 0, 12);        // ~1,5 m/s para trás
    await moverRig(0, 0.03, 12);         // giro de ~100°/s
    s = await ev(() => ({puxada: ultimo('laco-puxada'), aberto: !!document.querySelector('a-scene').components['laco-feiticos'].laco}));
    check('Marcha e giro com a mão parada preservam o laço do Accio', !s.puxada && s.aberto, JSON.stringify(s));
    await moverRig(0, -0.36, 1);
    await mover(0, -0.016, 0, 10);       // puxão para baixo durante a espera
    s = await ev(() => ultimo('laco-puxada'));
    check('Depois da marcha, o puxão da mão ainda aciona o Accio', !!s && s.forca > 0.7, JSON.stringify(s));
    await ev(() => { const r = document.querySelector('#player-rig').object3D; r.position.set(0, 0, 0); r.rotation.set(0, 0, 0); });
    await devolver(3);
    await ev(() => document.querySelector('#reset-wand').click());
    await ev(() => { qa.log = []; conj('accio', 'simples'); lacar('accio', 4); });
    await mover(0, 0, 0.013, 10);        // ~0,8 m/s para trás, no plano
    s = await ev(() => ultimo('laco-puxada'));
    check('Puxão para trás a ~0,8 m/s aciona o Accio', !!s && s.forca > 0.7, JSON.stringify(s));
    await devolver(4);
    await ev(() => document.querySelector('#reset-wand').click());

    // 9. Accio no boneco: evento para o boneco tratar.
    await ev(() => { qa.log = []; document.querySelector('a-scene').setAttribute('laco-feiticos', 'puxadaAutomaticaMesa', true);
      conj('accio', 'simples'); document.querySelector('a-scene').setAttribute('laco-feiticos', 'puxadaAutomaticaMesa', false);
      lacar('accio', -1); });
    await wait(300);
    s = await ev(() => fx());
    check(comTexturas ? 'Argola âmbar no boneco laçado pelo Accio' : 'Sem textura, a argola do Accio não aparece',
      comTexturas ? s.argola && s.mapa === 'laco-accio.png' : !s.argola, JSON.stringify(s));
    await ev(() => document.querySelector('a-scene').setAttribute('laco-feiticos', 'puxadaAutomaticaMesa', true));
    await wait(200);
    s = await ev(() => ultimo('accio-puxada'));
    check('Accio no boneco emite accio-puxada', !!s && s.conjuracao === 'simples');
    // 9b. O boneco para a 1,6–2,0 m da cabeça, com a face mais próxima a ~1,6 m e o alvo na altura do peito.
    await page.waitForFunction(() => document.querySelector('#training-dummy').components['alvo-boneco'].accioState?.fase === 'flutuando',
      null, {timeout: 5000}).catch(() => {});
    s = await ev(() => {
      const h = new THREE.Vector3(); document.querySelector('#head').object3D.getWorldPosition(h);
      const el = document.querySelector('#training-dummy'), d = ultimo('accio-puxada').destino;
      el.object3D.updateWorldMatrix(true, true);
      const caixa = new THREE.Box3().setFromObject(el.getObject3D('mesh'));
      const p = el.object3D.getWorldPosition(new THREE.Vector3());
      const perto = caixa.clampPoint(h, new THREE.Vector3());
      return {fase: el.components['alvo-boneco'].accioState?.fase, centro: +Math.hypot(p.x - h.x, p.z - h.z).toFixed(3),
        face: +Math.hypot(perto.x - h.x, perto.z - h.z).toFixed(3), peito: +(d.y - (h.y - 0.35)).toFixed(3),
        alvoY: +(p.y + 1.1).toFixed(3), destinoY: +d.y.toFixed(3)};
    });
    check('Boneco puxado para a 1,6–2,0 m, com a face a ≥1,5 m e o alvo na altura do peito',
      s.fase === 'flutuando' && s.centro >= 1.6 && s.centro <= 2.0 && s.face >= 1.5 && Math.abs(s.peito) < 0.01 &&
      Math.abs(s.alvoY - s.destinoY) < 0.06, JSON.stringify(s));
    // O boneco reage ao Accio: vem para perto do jogador e flutua por 6 s. Volta à base agora para não ficar
    // no caminho dos arremessos seguintes.
    await ev(() => document.querySelector('#training-dummy').components['alvo-boneco']?.resetDummyImmediate());

    // 10. Levioso: flutua a 1,0 m por 2 s na simples e cai.
    await ev(() => emit('feitico-acerto', {feitico: 'levioso', conjuracao: 'simples'}, obj(1).el));
    await wait(1200);
    let y1 = await ev(() => obj(1).el.object3D.position.y);
    await wait(1800);
    let y2 = await ev(() => obj(1).el.object3D.position.y);
    check('Levioso ergue o objeto a ~1 m e ele cai após 2 s', y1 > 0.85 && y1 < 1.1 && y2 === 0, `y1=${y1.toFixed(3)} y2=${y2}`);

    // 11. Arremesso forte contra o muro não sai do campo.
    s = await ev(async () => {
      const o = obj(1); o.el.object3D.position.set(4.5, 0, -6); o.arremessar({x: 14, y: 2, z: 0}, {conjuracao: 'simples'});
      let maxX = -Infinity;
      for (let i = 0; i < 50; i++) { await new Promise(r => setTimeout(r, 30)); maxX = Math.max(maxX, o.el.object3D.position.x); }
      return {maxX, lim: 6.5 - o.colisao};
    });
    check('Arremesso contra o muro fica dentro do pátio', s.maxX <= s.lim + 1e-6, `maxX=${s.maxX.toFixed(3)} limite=${s.lim}`);

    // 11b. Rastro do objeto em voo: discreto na simples e intenso na completa; some depois do pouso.
    for (const tipo of ['simples', 'completa']) {
      s = await page.evaluate(async tipo => {
        const o = obj(1); o.el.object3D.position.set(0.5, 0, 1); o.arremessar({x: 0, y: 4, z: -2}, {conjuracao: tipo});
        const voo = await amostrarFx(250);
        await new Promise(r => setTimeout(r, 2000));
        return {voo: voo.rastro, depois: fx().rastro};
      }, tipo);
      check(`Rastro ${tipo === 'simples' ? 'discreto na simples' : 'intenso na completa'} e esmaecido após o pouso`,
        s.voo === tipo && s.depois === null, JSON.stringify(s));
    }

    // 12. Retorno do balde quebrado no passo 3 (10 s após a quebra).
    await page.waitForFunction(() => !obj(2).quebrado, null, {timeout: 15000}).catch(() => {});
    s = await ev(() => ({q: obj(2).quebrado, vida: obj(2).vida, vis: obj(2).el.object3D.visible,
      p: obj(2).el.object3D.position.toArray().map(n => +n.toFixed(2))}));
    check('Objeto quebrado volta em 10 s com vida cheia na posição original', !s.q && s.vida === 20 && s.vis &&
      s.p.join() === '-2.35,0,-2.1', JSON.stringify(s));

    // 13. Objeto no caminho: o primeiro contato encerra o voo e não há dano atrás dele.
    await page.waitForFunction(() => [0, 3].every(i => !obj(i).quebrado && obj(i).estado === 'livre'), null, {timeout: 15000});
    s = await ev(async () => {
      qa.log = [];
      const barril = obj(3), caixote = obj(0);
      barril.el.object3D.position.set(0, 0, -2.6); barril.velocidade.set(0, 0, 0); barril.parado = true;
      caixote.el.object3D.position.set(0, 0.6, -1); caixote.arremessar({x: 0, y: 0.5, z: -8}, {conjuracao: 'simples'});
      await new Promise(r => setTimeout(r, 1500));
      const r = {colisao: ultimo('objeto-colisao'), impacto: ultimo('objeto-impacto'), q: caixote.quebrado, zc: caixote.el.object3D.position.z,
        zb: barril.el.object3D.position.z};
      barril.el.object3D.position.set(2.7, 0, -3.2); barril.velocidade.set(0, 0, 0); barril.parado = true;
      caixote.el.object3D.position.set(-2.6, 0, -3); caixote.velocidade.set(0, 0, 0); caixote.parado = true;
      return r;
    });
    check('Caixote arremessado para no barril interposto, sem dano no boneco', s.colisao?.outro === 'barril' && !s.impacto && !s.q &&
      s.zc > -2.6, JSON.stringify(s));

    // 14. Accio: a soltura antes da puxada mantém o laço; a voz tardia promove; a puxada depois da soltura vale.
    await page.waitForFunction(() => !obj(5).quebrado && obj(5).estado === 'livre', null, {timeout: 15000});
    s = await ev(async () => {
      qa.log = [];
      document.querySelector('a-scene').setAttribute('laco-feiticos', 'puxadaAutomaticaMesa', false);
      conj('accio', 'simples'); lacar('accio', 5);
      emit('feitico-solto', {feitico: 'accio', posicao: null, velocidade: null});
      await new Promise(r => setTimeout(r, 400));
      const aberto = !!document.querySelector('a-scene').components['laco-feiticos'].laco;
      conj('accio', 'completa', 'voz');
      const hand = document.querySelector('#wand-hand').object3D;
      for (let i = 0; i < 8; i++) { hand.position.z += 0.05; await new Promise(r => setTimeout(r, 16)); }
      await new Promise(r => setTimeout(r, 300));
      document.querySelector('#reset-wand').click();
      document.querySelector('a-scene').setAttribute('laco-feiticos', 'puxadaAutomaticaMesa', true);
      return {aberto, promovido: ultimo('laco-promovido'), puxada: ultimo('laco-puxada'), vel: obj(5).velocidadePuxada, estado: obj(5).estado};
    });
    check('Soltar o gatilho não desfaz o laço do Accio', s.aberto, JSON.stringify(s));
    check('Voz tardia promove o Accio à espera da puxada (9 m/s)', s.promovido?.feitico === 'accio' && s.puxada?.conjuracao === 'completa' &&
      s.vel === 9 && s.estado === 'puxando', JSON.stringify(s));

    // 15. Wingardium: caixote suspenso na simples, voz tardia, arremesso com o rebote da completa (64).
    await page.waitForFunction(() => !obj(4).quebrado && obj(4).estado === 'livre', null, {timeout: 15000});
    await ev(() => { qa.log = []; conj('wingardium-leviosa', 'simples'); lacar('wingardium-leviosa', 4); });
    await wait(400);
    await ev(() => conj('wingardium-leviosa', 'completa', 'voz'));
    await wait(100);
    s = await ev(() => ({promovido: ultimo('laco-promovido'), voo: obj(4).conjuracaoVoo}));
    check('Voz tardia promove o caixote suspenso', s.promovido?.alvo === 'caixote' && s.voo === 'completa', JSON.stringify(s));
    await ev(() => soltarNoBoneco('wingardium-leviosa', 4, 6));
    await wait(1200);
    s = await ev(() => ultimo('objeto-impacto'));
    check('Caixote promovido causa 64 no boneco', s?.dano === 64 && s.conjuracao === 'completa', JSON.stringify(s && s.dano));

    // 15b. Com ID de disparo, a voz de outro disparo não promove o laço aberto.
    await page.waitForFunction(() => !obj(5).quebrado && obj(5).estado === 'livre', null, {timeout: 15000});
    s = await ev(async () => {
      document.querySelector('a-scene').setAttribute('laco-feiticos', 'puxadaAutomaticaMesa', false);
      qa.log = []; conj('accio', 'simples');
      const tip = document.querySelector('#wand-tip').object3D, o = new THREE.Vector3(); tip.getWorldPosition(o);
      const d = obj(5).centro().sub(o).normalize();
      emit('feitico-disparado', {feitico: 'accio', disparo: 41, origem: {x: o.x, y: o.y, z: o.z}, direcao: {x: d.x, y: d.y, z: d.z}, laco: true});
      emit('feitico-conjuracao', {feitico: 'accio', tipo: 'completa', fator: 1, momento: 'voz', disparo: 40});
      const outro = !!ultimo('laco-promovido');
      emit('feitico-conjuracao', {feitico: 'accio', tipo: 'completa', fator: 1, momento: 'voz', disparo: 41});
      const mesmo = !!ultimo('laco-promovido');
      document.querySelector('a-scene').components['laco-feiticos'].desfazer();
      document.querySelector('a-scene').setAttribute('laco-feiticos', 'puxadaAutomaticaMesa', true);
      return {outro, mesmo};
    });
    check('Voz com ID de outro disparo não promove; com o mesmo ID, promove', !s.outro && s.mesmo, JSON.stringify(s));

    // 16. Accio simples com alvo entre 8 e 14 m: sem voz, expira por alcance; com voz tardia, é promovido e puxa a 9 m/s.
    await page.waitForFunction(() => !obj(5).quebrado && obj(5).estado === 'livre', null, {timeout: 15000});
    s = await ev(async () => {
      const espera = ms => new Promise(r => setTimeout(r, ms));
      const b = obj(5); b.el.object3D.position.set(3, 0, -10); b.velocidade.set(0, 0, 0); b.parado = true;
      qa.log = []; conj('accio', 'simples'); lacar('accio', 5);
      await espera(400);
      const semPuxada = !ultimo('laco-puxada') && !!document.querySelector('a-scene').components['laco-feiticos'].laco;
      await espera(1500);
      const falhou = ultimo('laco-falhou');
      qa.log = []; conj('accio', 'simples'); lacar('accio', 5);
      await espera(300);
      conj('accio', 'completa', 'voz');
      await espera(600);
      return {semPuxada, falhou, promovido: ultimo('laco-promovido'), puxada: ultimo('laco-puxada'), vel: b.velocidadePuxada};
    });
    check('Accio simples entre 8 e 14 m aguarda a voz e expira por alcance', s.semPuxada && s.falhou?.motivo === 'alcance', JSON.stringify(s));
    check('Voz tardia promove o Accio entre 8 e 14 m e puxa a 9 m/s', s.promovido?.feitico === 'accio' && s.puxada?.conjuracao === 'completa' &&
      s.vel === 9, JSON.stringify(s));
    // Wingardium contra os bonecos: o objeto levitado não entra no volume; solto parado encostado, em
    // cima ou dentro do volume, quebra e causa dano (no boneco de treino e num `.boneco-alvo`).
    for (const [nome, seletor] of [['boneco de treino', '#training-dummy'], ['espantalho da prova', '#espantalho']]) {
      for (const modo of ['atravessando', 'em cima', 'dentro', 'solto pelo cancelamento', 'longe']) {
        s = await ev(async ([seletor, modo]) => {
          const b = obj(4);
          if (b.quebrado) b.restaurar();
          const alvoEl = document.querySelector(seletor);
          const c = alvoEl.object3D.getWorldPosition(new THREE.Vector3());
          const quadro = () => new Promise(r => requestAnimationFrame(r));
          const p = b.el.object3D.position;
          qa.log = [];
          b.levitar({conjuracao: 'simples'});
          let menor = Infinity, topo = Infinity;
          const ate = async (x, y, z, ms) => {
            b.definirAlvo(new THREE.Vector3(x, y, z));
            for (const fim = performance.now() + ms; performance.now() < fim;) {
              await quadro();
              const d = Math.hypot(p.x - c.x, p.z - c.z);
              if (p.y < c.y + 1.75 && p.y + b.altura > c.y) menor = Math.min(menor, d);
              if (d < 0.4) topo = Math.min(topo, p.y - c.y);
            }
          };
          if (modo === 'em cima') {
            p.set(c.x, 2.4, c.z);
            await ate(c.x, 1, c.z, 700);
          } else if (modo === 'longe') {
            p.set(c.x + 1.6, 1, c.z + 1.2);
            await ate(c.x + 1.6, 1, c.z + 1.2, 200);
          } else {
            p.set(c.x, 1, c.z + 1.6);
            await ate(c.x, 1.2, c.z, 600);
            await ate(c.x, 1.2, c.z - 1.5, 400);
            if (modo === 'dentro') { p.x = c.x + 0.05; p.z = c.z; }
          }
          const z = p.z - c.z;
          if (modo === 'solto pelo cancelamento') b.soltar();
          else b.arremessar({x: 0, y: 0, z: 0}, {conjuracao: 'simples'});
          for (const fim = performance.now() + 1500; performance.now() < fim;) await quadro();
          const imp = qa.log.filter(e => e[0] === 'objeto-impacto');
          const r = {menor, topo, z, q: b.quebrado, n: imp.length, dano: imp[0]?.[1].dano, dir: imp[0]?.[1].direcao,
            soltas: !b.armado, log: qa.log.map(e => e[0])};
          if (!b.quebrado) b.restaurar();
          return r;
        }, [seletor, modo]);
        const info = JSON.stringify(s);
        if (modo === 'longe') check(`Solto longe do ${nome} não quebra nem causa dano`, !s.q && s.n === 0, info);
        else {
          check(`Wingardium (${modo}) no ${nome}: quebra uma vez e causa 52 de dano`, s.q && s.n === 1 && s.dano === 52 &&
            Math.abs(Math.hypot(s.dir.x, s.dir.y, s.dir.z) - 1) < 1e-6, info);
          if (modo === 'atravessando') check(`Levitado não atravessa o ${nome}`, s.menor > 0.6, info);
          if (modo === 'em cima') check(`Levitado apoia no topo do ${nome}`, s.topo >= 1.75, info);
        }
      }
    }
    // Sem as texturas, só os 404 das texturas de efeitos são tolerados.
    const ausentesEfeitos = ausentes.filter(p => p.startsWith('/assets/textures/efeitos/'));
    const reais = errors.filter(e => !/status of 404/.test(e));
    const erros404 = errors.length - reais.length;
    check('Sem erros de página', reais.length === 0 && erros404 === ausentesEfeitos.length && ausentes.length === ausentesEfeitos.length &&
      (!comTexturas || ausentes.length === 0), reais.join(' | ') + (ausentes.length ? ` ausentes: ${[...new Set(ausentes)].join(', ')}` : ''));
  } finally {
    await browser.close(); server.close();
    for (const r of results) console.log(r.join(' · '));
  }
  if (!results.length || results.some(r => r[0] !== 'PASSA')) process.exitCode = 1;
  function THREE_DEG(g) { return g * Math.PI / 180; }
})().catch(e => { console.error(e); process.exit(1); });
