const assert = require('node:assert/strict');
const { test } = require('node:test');
const { chromium } = require('playwright-core');
const { prepararPaginaDeVoz } = require('./pagina-de-voz.cjs');

const nomes = ['Accio', 'Bombarda', 'Confringo', 'Crucio', 'Depulso', 'Diffindo', 'Expelliarmus', 'Glacius',
  'Levioso', 'Wingardium Leviosa'];

test('falha de rede na escuta de uma conjuração', async t => {
  const navegador = await chromium.launch({ channel: 'chrome' });
  try {
    async function preparar(t, idiomaLocal = 'downloadable') {
      const pagina = await navegador.newPage();
      t.after(() => pagina.close());
      await prepararPaginaDeVoz(pagina, { idiomaLocal });
      await pagina.evaluate(() => {
        window.voz = criarComponenteDeVoz('pt-BR');
        window.estados = [];
        window.confirmacoes = [];
        voz.el.addEventListener('voz-estado', e => estados.push(e.detail.estado));
        voz.el.addEventListener('feitico-voz', e => confirmacoes.push(e.detail));
      });
      // A consulta inicial de disponibilidade termina antes do primeiro gesto.
      await pagina.evaluate(() => {
        voz.el.emit('tracado-iniciado');
        voz.el.emit('feitico-reconhecido', { feitico: 'accio' });
      });
      return pagina;
    }

    async function conferirIndisponivel(pagina) {
      const resultado = await pagina.evaluate(() => {
        const antes = estados.at(-1);
        voz.el.emit('tracado-iniciado');
        voz.el.emit('feitico-reconhecido', { feitico: 'bombarda' });
        return { antes, depois: estados.at(-1), escutas: ensaioVoz.sessoes.length, confirmacoes };
      });
      assert.deepEqual(resultado, {
        antes: 'indisponivel', depois: 'indisponivel', escutas: 1, confirmacoes: []
      });
    }

    await t.test('repete Accio localmente com o pacote disponível', async t => {
      const pagina = await preparar(t);
      await pagina.evaluate(() => {
        ensaioVoz.idiomaLocal = 'available';
        ensaioVoz.sessoes[0].falhar('network');
      });
      const resultado = await pagina.evaluate(() => {
        const [nuvem, local] = ensaioVoz.sessoes;
        local.resultado('ákio');
        return {
          escutas: ensaioVoz.sessoes.length,
          instanciasDistintas: nuvem.reconhecimento !== local.reconhecimento,
          modos: [nuvem.reconhecimento.processLocally, local.reconhecimento.processLocally],
          nomes: local.reconhecimento.phrases.map(item => item.phrase).sort(),
          consultas: ensaioVoz.consultas,
          estado: estados.at(-1),
          confirmados: confirmacoes.filter(e => e.confirmado).map(e => e.feitico)
        };
      });
      const consulta = { langs: ['pt-BR'], processLocally: true };
      assert.deepEqual(resultado, {
        escutas: 2, instanciasDistintas: true, modos: [false, true], nomes,
        consultas: [consulta, consulta], estado: 'confirmado', confirmados: ['accio']
      });
    });

    await t.test('pacote disponível para download mantém a voz indisponível no gesto seguinte', async t => {
      const pagina = await preparar(t);
      await pagina.evaluate(() => ensaioVoz.sessoes[0].falhar('network'));
      await conferirIndisponivel(pagina);
    });

    await t.test('erro de rede local encerra a escuta', async t => {
      const pagina = await preparar(t, 'available');
      assert.equal(await pagina.evaluate(() => ensaioVoz.sessoes[0].reconhecimento.processLocally), true);
      await pagina.evaluate(() => ensaioVoz.sessoes[0].falhar('network'));
      await conferirIndisponivel(pagina);
    });

    await t.test('erro de rede entregue após o disparo com o pacote ausente', async t => {
      const pagina = await preparar(t);
      await pagina.evaluate(() => {
        voz.el.emit('feitico-disparado', { feitico: 'accio' });
        ensaioVoz.sessoes[0].falhar('network');
      });
      await conferirIndisponivel(pagina);
    });

    await t.test('erro de uma escuta antiga preserva a conjuração seguinte em andamento', async t => {
      const pagina = await preparar(t);
      await pagina.evaluate(() => {
        voz.el.emit('feitico-disparado', { feitico: 'accio' });
        voz.encerrar();
        voz.el.emit('tracado-iniciado');
        voz.el.emit('feitico-reconhecido', { feitico: 'bombarda' });
        ensaioVoz.sessoes[0].falhar('network');
      });
      const resultado = await pagina.evaluate(() => {
        const antes = estados.at(-1);
        ensaioVoz.sessoes[1].resultado('Bombarda');
        return { antes, depois: estados.at(-1), escutas: ensaioVoz.sessoes.length,
          confirmados: confirmacoes.filter(e => e.confirmado).map(e => e.feitico) };
      });
      assert.deepEqual(resultado, {
        antes: 'ouvindo', depois: 'confirmado', escutas: 2, confirmados: ['bombarda']
      });
    });
  } finally {
    await navegador.close();
  }
});
