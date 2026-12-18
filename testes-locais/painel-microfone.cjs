// Abas Microfone e Casa do painel, em modo de mesa, com o microfone simulado do Chrome
// (--use-fake-device-for-media-stream) e um reconhecimento de voz simulado, controlado pelo ensaio.
// Verifica: registro das abas, permissão, lista de dispositivos, medidor de nível, teste "fale um
// feitiço" identificado, não identificado e com erro de rede, retorno da voz do jogo (pausa,
// voz-erro e reativação), escolha da casa com estandarte único, persistência e volta ao original.
// Com CAPTURAS=<pasta>, grava a textura das duas abas em PNG.
// Uso: node testes-locais/painel-microfone.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const {chromium} = require('playwright-core');

const raiz = path.resolve(__dirname, '..', 'src');
const capturas = process.env.CAPTURAS;
const tipos = {'.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.glb': 'model/gltf-binary',
  '.png': 'image/png'};

// Garante as duas abas na cena servida, mesmo antes da integração no index.html.
function prepararIndex(html) {
  if (!html.includes('painel-microfone.js')) {
    html = html.replace('<script src="js/components/menu-painel.js"></script>',
      '<script src="js/components/menu-painel.js"></script>\n  <script src="js/components/painel-microfone.js"></script>' +
      '\n  <script src="js/components/estandarte-casa.js"></script>');
  }
  if (!/<a-scene[^>]*painel-microfone/.test(html)) html = html.replace('<a-scene ', '<a-scene painel-microfone estandarte-casa ');
  return html;
}

// Reconhecimento simulado: cada sessão segue `window.cenarioVoz` = {erro} ou {falas: [...]}.
const reconhecimentoSimulado = `
  window.cenarioVoz = {falas: ['accio']};
  window.sessoesVoz = 0;
  class ReconhecimentoSimulado extends EventTarget {
    constructor() { super(); this.lang = 'pt-BR'; }
    emitir(nome, dados = {}) {
      const ev = Object.assign(new Event(nome), dados);
      this.dispatchEvent(ev);
      this['on' + nome]?.(ev);
    }
    start() {
      window.sessoesVoz++;
      const cenario = window.cenarioVoz;
      this.ativo = true;
      setTimeout(() => {
        if (!this.ativo) return;
        this.emitir('start'); this.emitir('audiostart');
        if (cenario.erro) { this.emitir('error', {error: cenario.erro, message: ''}); this.fim(); return; }
        this.emitir('soundstart'); this.emitir('speechstart');
        const resultado = cenario.falas.map((t, i) => ({transcript: t, confidence: 0.9 - i * 0.1}));
        resultado.isFinal = true;
        this.emitir('result', {resultIndex: 0, results: [resultado]});
        this.emitir('speechend');
        this.fim();
      }, 60);
    }
    fim() { if (!this.ativo) return; this.ativo = false; this.emitir('end'); }
    stop() { this.fim(); }
    abort() { this.fim(); }
  }
  window.SpeechRecognition = window.webkitSpeechRecognition = ReconhecimentoSimulado;
`;

(async () => {
  const servidor = http.createServer(async (req, res) => {
    const rota = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    const arquivo = path.resolve(raiz, '.' + (rota === '/' ? '/index.html' : rota));
    if (!arquivo.startsWith(raiz + path.sep) || !fs.existsSync(arquivo)) { res.writeHead(404).end(); return; }
    let conteudo = fs.readFileSync(arquivo);
    if (arquivo.endsWith('index.html')) conteudo = prepararIndex(conteudo.toString('utf8'));
    res.writeHead(200, {'Content-Type': tipos[path.extname(arquivo)] || 'application/octet-stream'}).end(conteudo);
  });
  await new Promise(r => servidor.listen(0, '127.0.0.1', r));
  const url = 'http://127.0.0.1:' + servidor.address().port;
  const navegador = await chromium.launch({channel: 'chrome', args: ['--enable-unsafe-swiftshader',
    '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required']});
  const erros = [];
  try {
    const contexto = await navegador.newContext({viewport: {width: 1280, height: 720}});
    await contexto.grantPermissions(['microphone'], {origin: url});
    const pagina = await contexto.newPage();
    await pagina.addInitScript(require('./ambiente.cjs').pularTutorial);
    pagina.setDefaultTimeout(30000);
    pagina.on('pageerror', e => erros.push(String(e)));
    pagina.on('console', m => { if (m.type() === 'error') erros.push('console: ' + m.text()); });
    await pagina.addInitScript({content: reconhecimentoSimulado});
    const abrirCena = async () => {
      await pagina.goto(url);
      await pagina.waitForFunction(() => document.querySelector('a-scene')?.renderStarted &&
        document.querySelector('#vr-menu')?.components['menu-painel'] &&
        document.querySelector('a-scene').components['painel-microfone'] &&
        document.querySelector('a-scene').components['estandarte-casa'], null, {timeout: 120000});
    };
    await abrirCena();
    const ev = (fn, arg) => pagina.evaluate(fn, arg);
    const esperar = ms => pagina.waitForTimeout(ms);
    const gravar = async nome => {
      if (!capturas) return;
      const png = await ev(() => { const p = document.querySelector('#vr-menu').components['menu-painel']; p.desenhar();
        return p.canvas.toDataURL('image/png'); });
      fs.mkdirSync(capturas, {recursive: true});
      fs.writeFileSync(path.join(capturas, nome + '.png'), Buffer.from(png.split(',')[1], 'base64'));
    };
    // Aciona o botão `id` desenhado na aba ativa, como um clique do raio.
    const clicar = id => ev(alvo => {
      const p = document.querySelector('#vr-menu').components['menu-painel'];
      p.desenhar();
      const r = p.regioes.find(x => x.id === alvo);
      if (!r) throw new Error('botão ausente: ' + alvo + ' · ' + p.regioes.map(x => x.id).join(','));
      r.onClick();
      p.invalidar();
    }, id);

    // 1. Abas registradas, com conteúdo próprio.
    let s = await ev(() => {
      const p = document.querySelector('#vr-menu').components['menu-painel'];
      return p.abas().filter(a => ['microfone', 'casa'].includes(a.id)).map(a => [a.id, typeof a.desenhar]);
    });
    assert.deepEqual(s, [['microfone', 'function'], ['casa', 'function']]);
    console.log('abas registradas: ok');

    // 2. Aba Microfone: permissão, dispositivos e medidor.
    await ev(() => { const p = document.querySelector('#vr-menu').components['menu-painel']; p.abrir('abas'); p.selecionarAba('microfone'); });
    await pagina.waitForFunction(() => document.querySelector('a-scene').components['painel-microfone'].medidor, null, {timeout: 10000});
    // O microfone simulado emite bipes intermitentes: vale o maior nível lido em 2 s.
    s = await ev(async () => {
      const m = document.querySelector('a-scene').components['painel-microfone'];
      let maximo = -Infinity;
      for (let i = 0; i < 40; i++) { maximo = Math.max(maximo, m.lerNivel().db); await new Promise(r => setTimeout(r, 50)); }
      const n = {db: maximo};
      return {permissao: m.estado.permissao, dispositivos: m.estado.dispositivos.length, escolhido: m.estado.escolhido,
        db: n.db, ctx: m.medidor.contexto.state, faixa: m.medidor.stream.getAudioTracks()[0]?.readyState, rotulos: m.estado.dispositivos.map(d => d.id.slice(0, 8)), linhas: m.linhasEstado().map(l => l[0] + ':' + l[1])};
    });
    console.log('microfone', JSON.stringify(s));
    assert.equal(s.permissao, 'granted');
    assert(s.dispositivos >= 1 && s.escolhido, 'dispositivo escolhido');
    assert(s.db > -50, `o medidor capta o tom do microfone simulado (${s.db.toFixed(1)} dB)`);
    assert.equal(s.linhas.length, 6);
    await gravar('aba-microfone-medidor');

    // 3. Teste "fale um feitiço": identificado; a voz do jogo pausa durante o teste e volta depois.
    s = await ev(async () => {
      const cena = document.querySelector('a-scene');
      const m = cena.components['painel-microfone'];
      window.cenarioVoz = {falas: ['akio', 'acho']};
      m.testar();
      const pausadaDurante = cena.components['comando-voz'].pausada;
      await new Promise(r => setTimeout(r, 400));
      return {pausadaDurante, pausadaDepois: cena.components['comando-voz'].pausada, fase: m.teste.fase,
        resultado: m.teste.resultado?.feitico, eventos: m.teste.eventos.map(e => e.nome), parcial: m.teste.parcial};
    });
    console.log('teste identificado', JSON.stringify(s));
    assert.equal(s.pausadaDurante, true);
    assert.equal(s.pausadaDepois, false);
    assert.equal(s.fase, 'fim');
    assert.equal(s.resultado, 'accio');
    assert.deepEqual(s.eventos.slice(0, 4), ['start', 'audiostart', 'soundstart', 'speechstart']);
    await gravar('aba-microfone-identificado');

    // 4. Fala que não é feitiço.
    s = await ev(async () => {
      const m = document.querySelector('a-scene').components['painel-microfone'];
      window.cenarioVoz = {falas: ['bom dia']};
      m.testar();
      await new Promise(r => setTimeout(r, 400));
      return {resultado: m.teste.resultado, parcial: m.teste.parcial, erro: m.teste.erro};
    });
    assert.equal(s.resultado, null);
    assert.equal(s.parcial, 'bom dia');
    console.log('fala sem feitiço: ok');

    // 5. Erro de rede no teste: código cru e ação visíveis.
    s = await ev(async () => {
      const m = document.querySelector('a-scene').components['painel-microfone'];
      window.cenarioVoz = {erro: 'network'};
      m.testar();
      await new Promise(r => setTimeout(r, 400));
      const p = document.querySelector('#vr-menu').components['menu-painel'];
      const textos = [];
      const original = p.ctx.fillText.bind(p.ctx);
      p.ctx.fillText = (t, ...resto) => { textos.push(t); return original(t, ...resto); };
      p.desenhar();
      p.ctx.fillText = original;
      return {erro: m.teste.erro, eventos: m.teste.eventos.map(e => e.nome), textos: textos.join(' ')};
    });
    console.log('teste com erro', JSON.stringify({erro: s.erro, eventos: s.eventos}));
    assert.equal(s.erro, 'network');
    assert(s.eventos.includes('error: network'));
    assert(/network: O serviço de reconhecimento/.test(s.textos), 'mensagem do erro de rede no painel');
    await gravar('aba-microfone-erro-rede');

    // 6. Voz do jogo: voz-erro com o código, estado indisponível e reativação.
    s = await ev(async () => {
      const cena = document.querySelector('a-scene');
      const voz = cena.components['comando-voz'];
      const recebidos = [];
      cena.addEventListener('voz-erro', e => recebidos.push(e.detail.erro));
      window.cenarioVoz = {erro: 'not-allowed'};
      voz.abrir();
      await new Promise(r => setTimeout(r, 300));
      const estadoErro = voz.estado;
      const vozErroPainel = cena.components['painel-microfone'].estado.vozErro?.erro;
      const estadoReativado = await voz.reativar();
      return {recebidos, estadoErro, vozErroPainel, estadoReativado, ultimo: voz.ultimoErro};
    });
    console.log('voz do jogo', JSON.stringify(s));
    assert.deepEqual(s.recebidos, ['not-allowed']);
    assert.equal(s.estadoErro, 'indisponivel');
    assert.equal(s.vozErroPainel, 'not-allowed');
    assert.equal(s.estadoReativado, 'inativo');
    assert.equal(s.ultimo, null);

    // 7. Fechar o painel para o medidor e libera o microfone.
    s = await ev(() => {
      const p = document.querySelector('#vr-menu').components['menu-painel'];
      const m = document.querySelector('a-scene').components['painel-microfone'];
      const faixa = m.medidor.stream.getAudioTracks()[0];
      p.fechar();
      return {medidor: Boolean(m.medidor), faixa: faixa.readyState};
    });
    assert.deepEqual(s, {medidor: false, faixa: 'ended'});
    console.log('fechar libera o microfone: ok');

    // 7b. getUserMedia atrasado: a resposta que chega depois de fechar o painel, trocar de aba ou de uma
    // escolha mais nova é descartada e a faixa dela, parada; só a captura vigente alimenta o medidor.
    await ev(() => {
      const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      window.fluxos = [];
      window.atrasos = [];
      navigator.mediaDevices.getUserMedia = async restricoes => {
        const atraso = window.atrasos.shift() ?? 500;
        const stream = await original(restricoes);
        window.fluxos.push(stream);
        await new Promise(r => setTimeout(r, atraso));
        return stream;
      };
    });
    const situacao = () => ev(() => {
      const p = document.querySelector('#vr-menu').components['menu-painel'];
      const m = document.querySelector('a-scene').components['painel-microfone'];
      const vigente = m.medidor?.stream;
      return {visivel: p.visivel(), aberta: m.aberta, medidor: Boolean(m.medidor),
        vigente: vigente?.getAudioTracks()[0]?.getSettings().deviceId ?? null,
        vivas: window.fluxos.filter(f => f !== vigente).flatMap(f => f.getTracks()).filter(t => t.readyState === 'live').length};
    });
    // Fechar o painel com a captura pendente.
    await ev(() => { const p = document.querySelector('#vr-menu').components['menu-painel']; p.abrir('abas'); p.selecionarAba('microfone'); });
    await esperar(150);
    await ev(() => document.querySelector('#vr-menu').components['menu-painel'].fechar());
    await esperar(900);
    s = await situacao();
    console.log('getUserMedia atrasado e fechar', JSON.stringify(s));
    assert.deepEqual(s, {visivel: false, aberta: false, medidor: false, vigente: null, vivas: 0});
    // Trocar de aba com o "Permitir microfone" pendente.
    await ev(() => { const p = document.querySelector('#vr-menu').components['menu-painel']; p.abrir('abas'); p.selecionarAba('microfone'); });
    await esperar(900);
    await ev(() => { window.atrasos = [500]; document.querySelector('a-scene').components['painel-microfone'].permitir(true);
      document.querySelector('#vr-menu').components['menu-painel'].selecionarAba('casa'); });
    await esperar(900);
    s = await situacao();
    console.log('permitir atrasado e troca de aba', JSON.stringify(s));
    assert.deepEqual(s, {visivel: true, aberta: false, medidor: false, vigente: null, vivas: 0});
    // Troca rápida de dispositivo: a primeira escolha responde depois da segunda.
    await ev(() => document.querySelector('#vr-menu').components['menu-painel'].selecionarAba('microfone'));
    await esperar(900);
    const [d1, d2] = await ev(() => document.querySelector('a-scene').components['painel-microfone'].estado.dispositivos.slice(1, 3).map(d => d.id));
    await ev(([d1, d2]) => { window.atrasos = [700, 100]; const m = document.querySelector('a-scene').components['painel-microfone'];
      m.escolher(d1); m.escolher(d2); }, [d1, d2]);
    await esperar(1100);
    s = await situacao();
    console.log('troca rápida de dispositivo', JSON.stringify(s));
    assert.deepEqual(s, {visivel: true, aberta: true, medidor: true, vigente: d2, vivas: 0});
    await ev(() => document.querySelector('#vr-menu').components['menu-painel'].fechar());
    s = await situacao();
    assert.equal(s.medidor, false);
    console.log('capturas atrasadas descartadas: ok');

    // 8. Aba Casa: sem escolha, a tribuna exibe o brasão padrão da Sonserina (estado null);
    // cada uma das quatro casas troca os estandartes e persiste; desfazer e recarregar voltam ao padrão.
    const estandartes = () => ev(() => {
      const c = document.querySelector('a-scene').components['estandarte-casa'];
      return {casa: c.casa, visiveis: [...c.grupos].filter(([, g]) => g.visible).map(([id]) => id),
        salvo: localStorage.getItem('hpb.casa')};
    });
    await ev(() => localStorage.removeItem('hpb.casa'));
    await abrirCena();
    assert.deepEqual(await estandartes(), {casa: null, visiveis: ['sonserina'], salvo: null});
    await ev(() => { const p = document.querySelector('#vr-menu').components['menu-painel']; p.abrir('abas'); p.selecionarAba('casa'); });
    await ev(() => { window.casas = []; document.querySelector('a-scene').addEventListener('casa-escolhida', e => window.casas.push(e.detail.casa)); });
    for (const casa of ['corvinal', 'lufa-lufa', 'sonserina', 'grifinoria']) {
      await clicar(`casa-${casa}`);
      assert.deepEqual(await estandartes(), {casa, visiveis: [casa], salvo: casa});
    }
    assert.deepEqual(await ev(() => window.casas), ['corvinal', 'lufa-lufa', 'sonserina', 'grifinoria']);
    await pagina.waitForFunction(() => document.querySelector('a-scene').components['estandarte-casa'].imagens.size === 4,
      null, {timeout: 10000});
    await gravar('aba-casa');
    // Com a ampliação de 1,5 m por lado, a face da tribuna passou a z ≈ -12,59 m.
    // As quatro flâmulas devem preencher a largura e a altura dessa face.
    s = await ev(() => {
      const g = document.querySelector('a-scene').components['estandarte-casa'].grupos.get('grifinoria');
      const caixa = new THREE.Box3().setFromObject(g);
      return {min: caixa.min.toArray().map(n => +n.toFixed(2)), max: caixa.max.toArray().map(n => +n.toFixed(2))};
    });
    console.log('estandartes', JSON.stringify(s));
    assert(s.min[0] <= 5.7 && s.max[0] >= 10.6 && s.min[1] <= 1.6 && s.max[1] >= 3.6);
    const face = -12.59;
    assert(s.min[2] > face && s.max[2] <= face + 0.08, 'Flâmulas logo à frente da tribuna');
    await abrirCena();
    assert.deepEqual(await estandartes(), {casa: 'grifinoria', visiveis: ['grifinoria'], salvo: 'grifinoria'});
    await ev(() => { const p = document.querySelector('#vr-menu').components['menu-painel']; p.abrir('abas'); p.selecionarAba('casa'); });
    await clicar('casa-grifinoria');
    assert.deepEqual(await estandartes(), {casa: null, visiveis: ['sonserina'], salvo: null});
    await abrirCena();
    assert.deepEqual(await estandartes(), {casa: null, visiveis: ['sonserina'], salvo: null});
    console.log('casa: ok');

    // Seletor com seis microfones: páginas de 3 com ◀ ▶; todas as entradas são alcançáveis
    // e a página inicial é a do microfone escolhido.
    s = await ev(() => {
      const painel = document.querySelector('#vr-menu').components['menu-painel'];
      const mic = document.querySelector('a-scene').components['painel-microfone'];
      painel.abrir('abas');
      painel.selecionarAba('microfone');
      const original = {dispositivos: mic.estado.dispositivos, escolhido: mic.estado.escolhido,
        permissao: mic.estado.permissao, escolher: mic.escolher};
      const escolhas = [];
      mic.escolher = id => { escolhas.push(id); mic.estado.escolhido = id; };
      mic.estado.permissao = 'granted';
      mic.estado.dispositivos = Array.from({length: 6}, (_, i) => ({id: `sim-${i + 1}`, rotulo: `Microfone simulado ${i + 1}`}));
      mic.estado.escolhido = 'sim-6';
      mic.paginaMic = null;
      const visiveis = () => { painel.desenhar(); return painel.regioes.filter(r => /^mic-sim-/.test(r.id)).map(r => r.id.slice(4)); };
      const tocar = id => painel.regioes.find(r => r.id === id)?.onClick?.();
      const inicial = visiveis();
      tocar('mic-anterior');
      const primeira = visiveis();
      const semAnterior = !painel.regioes.some(r => r.id === 'mic-anterior');
      const alcancados = new Set(primeira);
      tocar('mic-proximo');
      for (const id of visiveis()) alcancados.add(id);
      tocar('mic-sim-5');
      const resultado = {inicial, primeira, alcancados: [...alcancados].sort(), escolhas, semAnterior};
      Object.assign(mic.estado, {dispositivos: original.dispositivos, escolhido: original.escolhido,
        permissao: original.permissao});
      mic.escolher = original.escolher;
      mic.paginaMic = null;
      return resultado;
    });
    console.log('seis microfones', JSON.stringify(s));
    assert.deepEqual(s.inicial, ['sim-4', 'sim-5', 'sim-6']);
    assert.deepEqual(s.primeira, ['sim-1', 'sim-2', 'sim-3']);
    assert.deepEqual(s.alcancados, ['sim-1', 'sim-2', 'sim-3', 'sim-4', 'sim-5', 'sim-6']);
    assert.deepEqual(s.escolhas, ['sim-5']);
    assert.equal(s.semAnterior, true);
    console.log('seletor com seis microfones: ok');

    assert.deepEqual(erros, []);
    console.log('OK: abas Microfone e Casa passaram.');
  } finally {
    await navegador.close();
    servidor.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
