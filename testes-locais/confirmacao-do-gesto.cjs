const assert = require('node:assert/strict');
const { test } = require('node:test');
const { chromium } = require('playwright-core');
const { prepararPaginaDeVoz } = require('./pagina-de-voz.cjs');
const falas = require('./amostra-microfone-pt-br.json');

test('confirma o gesto nas 80 falas registradas com microfone em pt-BR', async t => {
  const navegador = await chromium.launch({ channel: 'chrome' });
  try {
    const pagina = await navegador.newPage();
    await prepararPaginaDeVoz(pagina);
    const resultados = await pagina.evaluate(falas => {
      const { confirmar } = AFRAME.components['comando-voz'];
      return falas.map(({ alvo, alternativas }) => ({
        alvo,
        temTexto: alternativas.some(a => a.transcript.trim().length > 0),
        confirmado: confirmar(alternativas, alvo)?.feitico ?? null
      }));
    }, falas);
    const comTexto = resultados.filter(r => r.temTexto);
    const vazias = resultados.filter(r => !r.temTexto);
    const corretas = comTexto.filter(r => r.confirmado === r.alvo);
    const atuaisComTexto = comTexto.filter(r => r.alvo !== 'sectumsempra');
    assert.equal(atuaisComTexto.length, 58);
    assert.ok(atuaisComTexto.filter(r => r.confirmado === r.alvo).length >= 51,
      'mínimo de 51 confirmações nos sete feitiços ainda presentes na entrega');
    assert.equal(comTexto.length, 68);
    assert.equal(vazias.length, 12);
    assert.ok(vazias.every(r => r.confirmado === null), 'fala vazia confirmou');
    assert.deepEqual(comTexto.filter(r => r.confirmado !== null && r.confirmado !== r.alvo), []);
    t.diagnostic(`${corretas.length}/68 confirmações do gesto e 12/12 vazias neutras`);
    assert.ok(corretas.length >= 61, 'mínimo de 61 confirmações');
  } finally {
    await navegador.close();
  }
});

test('escuta contínua entre traçados, graça após disparo e fechamento ocioso', async () => {
  const navegador = await chromium.launch({ channel: 'chrome' });
  try {
    const pagina = await navegador.newPage();
    await prepararPaginaDeVoz(pagina);
    await pagina.clock.install();
    await pagina.clock.pauseAt(new Date(Date.now() + 2000));
    const inicio = await pagina.evaluate(() => {
      window.voz = criarComponenteDeVoz('pt-BR');
      window.eventos = [];
      voz.el.addEventListener('feitico-voz', e => eventos.push(e.detail));
      voz.el.emit('tracado-iniciado');
      window.escuta = ensaioVoz.sessoes[0];
      window.indices = [];
      escuta.reconhecimento.addEventListener('result', e => indices.push([e.resultIndex, e.results.length]));
      escuta.resultado('di', 0.7, false);
      const antes = eventos.length;
      escuta.resultado('di findo', 0.9, false);
      voz.el.emit('feitico-reconhecido', { feitico: 'diffindo' });
      escuta.resultado('di findo', 0.95);
      voz.el.emit('feitico-disparado');
      return { antes, continuo: escuta.reconhecimento.continuous,
        parciais: escuta.reconhecimento.interimResults, indices,
        confirmacoes: eventos.map(e => [e.feitico, e.confirmado, e.depoisDoDisparo]) };
    });
    assert.deepEqual(inicio, { antes: 0, continuo: true, parciais: true,
      indices: [[0, 1], [0, 1], [0, 1]], confirmacoes: [['diffindo', true, false]] });

    await pagina.clock.runFor(10);
    await pagina.evaluate(() => {
      voz.el.emit('tracado-iniciado');
      voz.el.emit('feitico-reconhecido', { feitico: 'confringo' });
      escuta.resultado('');
      escuta.resultado('Bombarda');
      voz.el.emit('feitico-disparado');
    });
    await pagina.clock.runFor(1499);
    const segunda = await pagina.evaluate(() => {
      const antes = eventos.length;
      escuta.resultado('Confringo');
      return { antes, escutas: ensaioVoz.sessoes.length, indice: indices.at(-1),
        eventos: eventos.map(e => [e.feitico, e.depoisDoDisparo]) };
    });
    assert.deepEqual(segunda, { antes: 1, escutas: 1, indice: [3, 4],
      eventos: [['diffindo', false], ['confringo', true]] });

    await pagina.clock.runFor(1);
    await pagina.evaluate(() => {
      voz.el.emit('tracado-iniciado');
      voz.el.emit('feitico-reconhecido', { feitico: 'levioso' });
      voz.el.emit('feitico-disparado');
    });
    await pagina.clock.runFor(1501);
    await pagina.evaluate(() => escuta.resultado('Levioso'));
    assert.equal(await pagina.evaluate(() => eventos.length), 2);
    await pagina.clock.runFor(4000);
    assert.equal(await pagina.evaluate(() => voz.estado), 'inativo');

    for (const erro of ['no-speech', 'aborted']) {
      const neutro = await pagina.evaluate(erro => {
        voz.el.emit('tracado-iniciado');
        voz.el.emit('feitico-reconhecido', { feitico: 'bombarda' });
        ensaioVoz.sessoes.at(-1).falhar(erro);
        const antes = eventos.length;
        ensaioVoz.sessoes.at(-1).resultado('Bombarda');
        voz.el.emit('feitico-disparado');
        return [antes, eventos.length, eventos.at(-1).feitico];
      }, erro);
      assert.deepEqual(neutro, erro === 'no-speech' ? [2, 3, 'bombarda'] : [3, 4, 'bombarda']);
      await pagina.clock.runFor(1);
    }
  } finally {
    await navegador.close();
  }
});
