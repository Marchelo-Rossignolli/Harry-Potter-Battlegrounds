const http = require('node:http');
const path = require('node:path');
const { readFile } = require('node:fs/promises');
const { once } = require('node:events');
const { chromium } = require('playwright-core');

const raiz = path.resolve(__dirname, '..', 'src');
const tipos = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
};

async function servirCena(req, res) {
  try {
    const url = new URL(req.url, 'http://127.0.0.1');
    const rota = decodeURIComponent(url.pathname);
    const arquivo = path.resolve(
      raiz,
      '.' + (rota === '/' ? '/index.html' : rota),
    );
    if (!arquivo.startsWith(raiz + path.sep)) {
      res.writeHead(404).end();
      return;
    }
    const conteudo = await readFile(arquivo);
    const tipo = tipos[path.extname(arquivo)] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': tipo }).end(conteudo);
  } catch (error) {
    const ausente = ['ENOENT', 'ENOTDIR', 'EISDIR'].includes(error.code);
    res.writeHead(ausente ? 404 : 500).end();
  }
}

async function comNavegador(ensaio) {
  const servidor = http.createServer(servirCena);
  servidor.listen(0, '127.0.0.1');
  await once(servidor, 'listening');

  try {
    const navegador = await chromium.launch({
      channel: 'chrome',
      args: ['--enable-unsafe-swiftshader'],
    });
    try {
      await ensaio(navegador, 'http://127.0.0.1:' + servidor.address().port);
    } finally {
      await navegador.close();
    }
  } finally {
    await new Promise((resolve, reject) => {
      servidor.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

module.exports = { comNavegador };
