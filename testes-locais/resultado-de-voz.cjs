const assert = require('node:assert/strict');
const { test } = require('node:test');
const { chromium } = require('playwright-core');
const { instalarReconhecimentoDeVoz } = require('./reconhecimento-de-voz.cjs');

test('instala a API antes dos scripts e entrega o resultado à escuta de origem', async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    for (const api of ['ambas', 'webkitSpeechRecognition', 'ausente']) {
      const page = await browser.newPage();
      await page.addInitScript(instalarReconhecimentoDeVoz, { api });
      await page.goto('data:text/html,<script>window.APIInicial = window.SpeechRecognition || window.webkitSpeechRecognition</script>');
      const estado = await page.evaluate(() => ({
        padrao: typeof window.SpeechRecognition,
        prefixada: typeof window.webkitSpeechRecognition,
        inicial: typeof window.APIInicial
      }));
      assert.equal(estado.padrao, api === 'ambas' ? 'function' : 'undefined');
      assert.equal(estado.prefixada, api === 'ausente' ? 'undefined' : 'function');
      assert.equal(estado.inicial, estado.prefixada);
      if (api !== 'ausente') {
        const eventos = await page.evaluate(() => {
          const eventos = [];
          function iniciar(nome) {
            const escuta = new window.APIInicial();
            escuta.onresult = evento => {
              const resultado = evento.results[evento.resultIndex];
              eventos.push([nome, resultado.isFinal, resultado[0].transcript, resultado[0].confidence]);
            };
            escuta.onerror = evento => eventos.push([nome, evento.error]);
            escuta.addEventListener('end', () => eventos.push([nome, 'fim']));
            escuta.start();
            return escuta;
          }
          const a = iniciar('A');
          a.abort();
          const b = iniciar('B');
          window.ensaioVoz.sessoes[0].resultado('Levioso', 0.8);
          b.stop();
          window.ensaioVoz.sessoes[1].resultado('Bombarda');
          window.ensaioVoz.sessoes[1].encerrar();
          iniciar('C');
          window.ensaioVoz.sessoes[2].falhar('not-allowed');
          return eventos;
        });
        assert.deepEqual(eventos, [
          ['A', 'fim'], ['A', true, 'Levioso', 0.8], ['B', true, 'Bombarda', 1],
          ['B', 'fim'], ['C', 'not-allowed'], ['C', 'fim']
        ]);
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
});
