// Serve a página de ensaio de voz com microfone em http://127.0.0.1:<porta>/.
// Uso, a partir da raiz do repositório: node testes-locais/ensaio-microfone.cjs [porta]
const http = require('node:http');
const path = require('node:path');
const { readFile } = require('node:fs/promises');

const pagina = path.join(__dirname, 'ensaio-microfone.html');
const componente = path.resolve(__dirname, '..', 'src', 'js', 'components', 'comando-voz.js');

const servidor = http.createServer(async (req, res) => {
  const rota = new URL(req.url, 'http://127.0.0.1').pathname;
  const arquivo = rota === '/' ? pagina : rota === '/js/components/comando-voz.js' ? componente : null;
  if (!arquivo) return res.writeHead(404).end();
  const tipo = arquivo.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/javascript; charset=utf-8';
  res.writeHead(200, { 'Content-Type': tipo, 'Cache-Control': 'no-store' }).end(await readFile(arquivo));
});

servidor.listen(Number(process.argv[2]) || 0, '127.0.0.1', () => {
  console.log(`Ensaio de voz: http://127.0.0.1:${servidor.address().port}/ (Ctrl+C encerra)`);
});
