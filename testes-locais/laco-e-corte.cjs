// Ensaio do feitiço armado: laço (Wingardium Leviosa e Accio) e corte (Diffindo).
// O traço é alimentado ponto a ponto, como faz o controle XR, e o modo de mesa é
// exercitado pelas mesmas funções usadas pelo teclado.
// Uso, a partir da raiz do repositório: node testes-locais/laco-e-corte.cjs
const http = require('node:http');
const path = require('node:path');
const { readFile } = require('node:fs/promises');
const { once } = require('node:events');
const { chromium } = require('playwright-core');

const raiz = path.resolve(__dirname, '..', 'src');
const pagina = `<!doctype html><meta charset="utf-8">
<script src="https://aframe.io/releases/1.8.0/aframe.min.js"></script>
<script src="/js/components/tracado-varinha.js"></script>
<a-scene embedded style="width:320px;height:240px" tracado-varinha>
  <a-entity id="wand-tip" position="0 1.3 -0.5"></a-entity>
</a-scene>`;

async function servir(req, res) {
  const rota = new URL(req.url, 'http://127.0.0.1').pathname;
  if (rota === '/') return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(pagina);
  const arquivo = path.resolve(raiz, '.' + rota);
  if (!arquivo.startsWith(raiz + path.sep)) return res.writeHead(404).end();
  let conteudo;
  try {
    conteudo = await readFile(arquivo);
  } catch {
    return res.writeHead(404).end();
  }
  res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' }).end(conteudo);
}

// Executado na página: devolve a lista de casos com o resultado de cada um.
async function ensaiar() {
  const cena = document.querySelector('a-scene');
  const tracado = cena.components['tracado-varinha'];
  const { gestos } = AFRAME.components['tracado-varinha'];
  const eventos = [];
  for (const nome of ['tracado-iniciado', 'feitico-reconhecido', 'feitico-disparado', 'feitico-solto',
    'feitico-orientado', 'feitico-cancelado', 'feitico-falhou']) {
    cena.addEventListener(nome, e => eventos.push({ nome, detalhe: e.detail }));
  }
  const casos = [];
  const caso = (nome, ok, info) => casos.push({ nome, ok: Boolean(ok), info });
  let t = 1000;
  const ponto = (x, y) => { tracado.position.set(x, y, -0.5); };
  // Traço do controle: pontos interpolados a 72 Hz, gatilho apertado do início ao fim.
  function tracar(pontos, escala = 0.4) {
    const p = pontos.map(([x, y]) => [(x - 0.5) * escala, 1.3 + (y - 0.5) * escala]);
    ponto(...p[0]);
    tracado.updateStroke(true, true, t);
    for (let i = 1; i < p.length; i++) {
      for (let k = 1; k <= 10; k++) {
        t += 14;
        ponto(p[i - 1][0] + (p[i][0] - p[i - 1][0]) * k / 10, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * k / 10);
        tracado.updateStroke(true, false, t);
      }
    }
    t += 14;
    tracado.updateStroke(false, false, t);
  }
  const gesto = feitico => gestos.find(g => g.feitico === feitico).pontos;
  const ultimo = nome => [...eventos].reverse().find(e => e.nome === nome);
  const limpar = () => { eventos.length = 0; };

  // 1. Laço do Accio: a pressão abre sem traço; a soltura mede a velocidade da ponta.
  limpar();
  tracar(gesto('accio'));
  caso('accio armado com modo laço', ultimo('feitico-reconhecido')?.detalhe.modo === 'laco',
    ultimo('feitico-reconhecido')?.detalhe);
  limpar();
  ponto(0, 1.3);
  t += 100;
  tracado.updateStroke(true, true, t);
  const aberto = ultimo('feitico-disparado')?.detalhe;
  caso('gatilho abre o laço sem começar traço', aberto?.laco === true && aberto.feitico === 'accio' &&
    !ultimo('tracado-iniciado') && !tracado.drawing, aberto);
  // Puxada: a ponta volta 0,6 m em direção ao corpo (+Z) em 200 ms, ou seja, 3 m/s.
  for (let i = 1; i <= 14; i++) {
    t += 14;
    tracado.position.set(0, 1.3, -0.5 + 0.6 * i / 14);
    tracado.updateStroke(true, false, t);
  }
  caso('gatilho segurado não desenha', !tracado.drawing && tracado.points.length === 0);
  t += 14;
  tracado.updateStroke(false, false, t);
  const solto = ultimo('feitico-solto')?.detalhe;
  caso('soltura emite feitico-solto com a velocidade da ponta', solto?.feitico === 'accio' &&
    Math.abs(solto.velocidade.z - 3) < 0.6 && Math.abs(solto.velocidade.x) < 0.2, solto);
  caso('laço fechado e nada armado', !tracado.estaComLaco() && !tracado.estaArmado());

  // 2. Wingardium: o grip não abre o laço; o gatilho abre.
  limpar();
  tracar(gesto('wingardium-leviosa'));
  caso('wingardium armado com modo laço', ultimo('feitico-reconhecido')?.detalhe.feitico === 'wingardium-leviosa');
  caso('laço segue armado até a pressão do gatilho', tracado.estaArmado() && tracado.armed.modo === 'laco');

  // 3. Corte do Diffindo: traço reto define a orientação; o toque dispara com ela.
  tracado.armed = null;
  limpar();
  tracar(gesto('diffindo'));
  caso('diffindo armado com modo corte', ultimo('feitico-reconhecido')?.detalhe.modo === 'corte');
  limpar();
  tracar([[0, 1], [1, 0]], 0.3);
  const orientado = ultimo('feitico-orientado')?.detalhe;
  caso('traço reto emite feitico-orientado com o ângulo', orientado && Math.abs(orientado.corte.angulo + 45) < 2 &&
    tracado.estaArmado(), orientado);
  limpar();
  ponto(0, 1.3);
  t += 100;
  tracado.updateStroke(true, true, t);
  t += 60;
  tracado.updateStroke(false, false, t);
  const corte = ultimo('feitico-disparado')?.detalhe;
  caso('toque dispara o corte com a orientação desenhada', corte?.feitico === 'diffindo' &&
    Math.abs(corte.corte.angulo + 45) < 2 && corte.corte.inicio && corte.corte.fim, corte);

  // 4. Corte sem orientação: dispara na horizontal.
  limpar();
  tracar(gesto('diffindo'));
  tracado.dispararMesa();
  caso('corte sem traço reto sai a 0°', ultimo('feitico-disparado')?.detalhe.corte?.angulo === 0);

  // 5. Corte armado e traço que não é reto: desarma e reconhece o gesto novo.
  limpar();
  tracar(gesto('diffindo'));
  limpar();
  tracar(gesto('bombarda'));
  caso('traço não reto troca o feitiço armado', ultimo('feitico-cancelado') &&
    ultimo('feitico-reconhecido')?.detalhe.feitico === 'bombarda', eventos.map(e => e.nome));
  tracado.armed = null;

  // 6. Modo de mesa: Espaço segurado abre o laço e a soltura fecha sem velocidade.
  limpar();
  tracar(gesto('accio'));
  tracado.dispararMesa(true);
  caso('mesa: Espaço abre o laço', ultimo('feitico-disparado')?.detalhe.laco === true && tracado.estaComLaco());
  tracado.soltarMesa();
  caso('mesa: soltura sem velocidade', ultimo('feitico-solto') && ultimo('feitico-solto').detalhe.velocidade === null);

  // 7. Mesa pelo botão: o laço fecha sozinho.
  limpar();
  tracar(gesto('wingardium-leviosa'));
  tracado.dispararMesa(false);
  await new Promise(r => setTimeout(r, 900));
  caso('mesa: botão fecha o laço sozinho', ultimo('feitico-solto')?.detalhe.feitico === 'wingardium-leviosa' &&
    !tracado.estaComLaco());

  // 8. Pausa com laço aberto: o laço é solto, sem objeto preso para sempre.
  limpar();
  tracar(gesto('accio'));
  ponto(0, 1.3);
  t += 100;
  tracado.updateStroke(true, true, t);
  tracado.suspender();
  caso('suspender solta o laço aberto', ultimo('feitico-solto') && !tracado.estaComLaco());

  // 9. Disparo comum continua igual.
  limpar();
  tracar(gesto('confringo'));
  tracado.dispararMesa();
  const comum = ultimo('feitico-disparado')?.detalhe;
  caso('confringo dispara sem laço nem corte', comum?.feitico === 'confringo' && !comum.laco && !comum.corte, comum);
  return casos;
}

(async () => {
  const servidor = http.createServer(servir).listen(0, '127.0.0.1');
  await once(servidor, 'listening');
  const navegador = await chromium.launch({ channel: 'chrome' });
  let falhou = false;
  try {
    const aba = await navegador.newPage();
    await aba.addInitScript(require('./ambiente.cjs').pularTutorial);
    const erros = [];
    aba.on('pageerror', e => erros.push(e.message));
    await aba.goto('http://127.0.0.1:' + servidor.address().port + '/');
    await aba.waitForFunction(() => document.querySelector('a-scene')?.components?.['tracado-varinha']);
    for (const { nome, ok, info } of await aba.evaluate(ensaiar)) {
      if (!ok) falhou = true;
      console.log(`${ok ? 'PASS' : 'FALHA'} ${nome}${ok || info === undefined ? '' : ' ' + JSON.stringify(info)}`);
    }
    if (erros.length) falhou = true;
    console.log(erros.length ? `FALHA erros de página: ${erros.join(' | ')}` : 'PASS sem erros de página');
  } finally {
    await navegador.close();
    servidor.close();
  }
  process.exitCode = falhou ? 1 : 0;
})();
