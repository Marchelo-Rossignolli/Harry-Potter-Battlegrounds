// Ensaio do reconhecedor de gestos com traçados sintéticos.
// Cada modelo da tabela de gestos gera traços com ruído, inclinação, escala,
// velocidade irregular e pontas extras. O critério é acerto de pelo menos 90 %
// por feitiço e nenhuma troca entre feitiços (rejeitar é aceitável).
// Uso, a partir da raiz do repositório: node testes-locais/reconhecedor-de-gestos.cjs
// Com variantes da tabela: ALTERNATIVOS=diffindo node testes-locais/reconhecedor-de-gestos.cjs
const http = require('node:http');
const path = require('node:path');
const { readFile } = require('node:fs/promises');
const { once } = require('node:events');
const { chromium } = require('playwright-core');

const raiz = path.resolve(__dirname, '..', 'src');
const pagina = `<!doctype html><meta charset="utf-8">
<script src="https://aframe.io/releases/1.8.0/aframe.min.js"></script>
<script src="/js/components/tracado-varinha.js"></script>`;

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

// Executado na página: gera os traços e devolve a matriz de confusão.
function ensaiar({ amostras, semente, alternativos }) {
  const { reconhecer, gestos, usarAlternativos } = AFRAME.components['tracado-varinha'];
  usarAlternativos(alternativos);
  let estado = semente;
  const aleatorio = () => (estado = (estado * 16807) % 2147483647) / 2147483647;
  const normal = () => Math.sqrt(-2 * Math.log(aleatorio() || 1e-9)) * Math.cos(2 * Math.PI * aleatorio());
  const direita = new THREE.Vector3(1, 0, 0);

  function tracar(pontos, nivel) {
    // Escala entre 0,25 e 0,6 m, proporção levemente alterada e inclinação no plano.
    const escala = 0.25 + aleatorio() * 0.35;
    const esticar = 1 + (aleatorio() - 0.5) * 0.3 * nivel;
    const giro = normal() * 0.12 * nivel;
    const [c, s] = [Math.cos(giro), Math.sin(giro)];
    let base = pontos.map(([x, y]) => [(x - 0.5) * esticar, y - 0.5]);
    // Deformação suave dos vértices, como um desenho à mão.
    base = base.map(([x, y]) => [x + normal() * 0.04 * nivel, y + normal() * 0.04 * nivel]);
    // Velocidade irregular: amostragem com passos de tamanho variável.
    const saida = [];
    for (let i = 1; i < base.length; i++) {
      const [ax, ay] = base[i - 1];
      const [bx, by] = base[i];
      const passos = 4 + Math.floor(aleatorio() * 16);
      for (let k = 0; k < passos; k++) {
        const t = k / passos;
        saida.push([ax + (bx - ax) * t, ay + (by - ay) * t]);
      }
    }
    saida.push(base[base.length - 1]);
    // Pequenas pontas no início e no fim, comuns ao apertar e soltar o gatilho.
    if (aleatorio() < 0.5 * nivel) saida.unshift([saida[0][0] + normal() * 0.04, saida[0][1] + normal() * 0.04]);
    if (aleatorio() < 0.5 * nivel) saida.push([saida.at(-1)[0] + normal() * 0.04, saida.at(-1)[1] + normal() * 0.04]);
    return saida.map(([x, y]) => {
      const rx = x * c - y * s;
      const ry = x * s + y * c;
      return new THREE.Vector3(rx * escala + normal() * 0.003 * nivel, 1.3 + ry * escala + normal() * 0.003 * nivel, -0.5);
    });
  }

  const nomes = gestos.map(g => g.feitico);
  const resultado = {};
  for (const nivel of [1, 2]) {
    const tabela = {};
    for (const gesto of gestos) {
      const linha = Object.fromEntries([...nomes, 'rejeitado'].map(n => [n, 0]));
      for (let i = 0; i < amostras; i++) {
        const modelo = (alternativos.includes(gesto.feitico) && gesto.alternativo) || gesto.pontos;
        const achado = reconhecer(tracar(modelo, nivel), direita);
        linha[achado ? achado.feitico : 'rejeitado']++;
      }
      tabela[gesto.feitico] = linha;
    }
    resultado['nivel ' + nivel] = tabela;
  }
  return resultado;
}

(async () => {
  const servidor = http.createServer(servir).listen(0, '127.0.0.1');
  await once(servidor, 'listening');
  const navegador = await chromium.launch({ channel: 'chrome' });
  let falhou = false;
  try {
    const pagina = await navegador.newPage();
    await pagina.goto('http://127.0.0.1:' + servidor.address().port + '/');
    await pagina.waitForFunction(() => AFRAME.components['tracado-varinha']?.reconhecer);
    const resultado = await pagina.evaluate(ensaiar, {
      amostras: 200, semente: 20261130, alternativos: (process.env.ALTERNATIVOS || '').split(',').filter(Boolean)
    });
    for (const [nivel, tabela] of Object.entries(resultado)) {
      console.log(`\n${nivel} (1 = traço cuidadoso, 2 = traço apressado)`);
      console.table(tabela);
      if (nivel !== 'nivel 1') continue;
      for (const [feitico, linha] of Object.entries(tabela)) {
        const total = Object.values(linha).reduce((a, b) => a + b, 0);
        const trocas = total - linha[feitico] - linha.rejeitado;
        const acerto = linha[feitico] / total;
        if (acerto < 0.9 || trocas > 0) {
          falhou = true;
          console.log(`FALHA ${feitico}: acerto ${(acerto * 100).toFixed(1)} %, ${trocas} trocas`);
        }
      }
    }
    console.log(falhou ? '\nReprovado no nível 1.' : '\nAprovado no nível 1: acerto ≥ 90 % por feitiço e nenhuma troca.');
  } finally {
    await navegador.close();
    servidor.close();
  }
  process.exitCode = falhou ? 1 : 0;
})();
