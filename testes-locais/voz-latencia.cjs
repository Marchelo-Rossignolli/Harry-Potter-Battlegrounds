// Ensaio da escuta contínua da voz (latência): a escuta aquecida antes do traço ouve a fala dita
// durante o desenho, reabre sozinha quando o serviço a encerra durante o traço (e só então, com o
// repouso 0), não é reiniciada a cada conjuração e mede a latência do fim da fala até a confirmação. Usa o reconhecimento simulado
// (reconhecimento-de-voz.cjs) e o relógio controlado do Playwright.
// Uso, a partir da raiz da worktree: node testes-locais/voz-latencia.cjs
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { chromium } = require('playwright-core');
const { prepararPaginaDeVoz } = require('./pagina-de-voz.cjs');

async function abrirPagina(navegador) {
  const pagina = await navegador.newPage();
  await prepararPaginaDeVoz(pagina);
  await pagina.clock.install();
  await pagina.clock.pauseAt(new Date(Date.now() + 2000));
  await pagina.evaluate(() => {
    window.voz = criarComponenteDeVoz('pt-BR');
    window.eventos = [];
    window.estados = [];
    voz.el.addEventListener('feitico-voz', e => eventos.push(e.detail));
    voz.el.addEventListener('voz-estado', e => estados.push(e.detail.estado));
    window.ultima = () => ensaioVoz.sessoes.at(-1);
    window.ativas = () => ensaioVoz.sessoes.filter(s => s.reconhecimento.sessao === s).length;
  });
  return pagina;
}

test('escuta contínua: aquecida antes do traço e reaberta no fim do serviço', async () => {
  const navegador = await chromium.launch({ channel: 'chrome' });
  try {
    const pagina = await abrirPagina(navegador);

    // 1. Aquecer (botão da página 2D ou entrada em VR) abre a escuta sem mudar o estado.
    const aquecida = await pagina.evaluate(() => {
      voz.aquecer();
      return { escutas: ensaioVoz.sessoes.length, estado: voz.estado, aquecida: voz.aquecida };
    });
    assert.deepEqual(aquecida, { escutas: 1, estado: 'inativo', aquecida: true });

    // 2. Fala durante o traço, antes do gesto ser reconhecido: confirma no reconhecimento do gesto,
    //    na mesma escuta, sem iniciar outra.
    await pagina.clock.runFor(500);
    const durante = await pagina.evaluate(() => {
      voz.el.emit('tracado-iniciado');
      const estadoNoTraco = voz.estado;
      ultima().resultado('bombarda', 0.9, false);
      ultima().reconhecimento.onspeechend();
      ultima().resultado('Bombarda', 0.95);
      voz.el.emit('feitico-reconhecido', { feitico: 'bombarda' });
      return { estadoNoTraco, escutas: ensaioVoz.sessoes.length,
        confirmacao: eventos.map(e => [e.feitico, e.depoisDoDisparo, e.aquecida, e.latencia]) };
    });
    assert.deepEqual(durante, { estadoNoTraco: 'ouvindo', escutas: 1,
      confirmacao: [['bombarda', false, true, 0]] });
    await pagina.evaluate(() => voz.el.emit('feitico-disparado'));

    // 3. O serviço encerra a escuta por silêncio no meio de um traço novo (sem feitiço preparado):
    //    ela reabre na hora e a fala seguinte ainda confirma.
    await pagina.clock.runFor(300);
    const silencio = await pagina.evaluate(() => {
      voz.el.emit('tracado-iniciado');
      ultima().encerrar();
      const escutas = ensaioVoz.sessoes.length;
      ultima().resultado('Confringo');
      voz.el.emit('feitico-reconhecido', { feitico: 'confringo' });
      return { escutas, ativas: ativas(), ultimo: eventos.at(-1).feitico };
    });
    assert.deepEqual(silencio, { escutas: 2, ativas: 1, ultimo: 'confringo' });

    // 4. Latência: fim da fala, resultado 300 ms depois.
    await pagina.evaluate(() => voz.el.emit('feitico-disparado'));
    await pagina.clock.runFor(2000);
    await pagina.evaluate(() => {
      voz.el.emit('tracado-iniciado');
      voz.el.emit('feitico-reconhecido', { feitico: 'levioso' });
      ultima().resultado('le', 0.5, false);
      ultima().reconhecimento.onspeechend();
    });
    await pagina.clock.runFor(300);
    const latencia = await pagina.evaluate(() => {
      ultima().resultado('Levioso');
      return [eventos.at(-1).feitico, eventos.at(-1).latencia, voz.medicoes.length];
    });
    assert.deepEqual(latencia, ['levioso', 300, 3]);

    // 5. Ociosidade: o estado volta a inativo, mas a escuta segue aberta (a próxima fala não espera).
    await pagina.evaluate(() => voz.el.emit('feitico-disparado'));
    await pagina.clock.runFor(4100);
    const ocioso = await pagina.evaluate(() => ({ estado: voz.estado, ativas: ativas(),
      escutas: ensaioVoz.sessoes.length }));
    assert.deepEqual(ocioso, { estado: 'inativo', ativas: 1, escutas: 2 });

    // 6. Um traço cancelado e substituído não reinicia a escuta (reiniciar atrasaria a voz).
    const cancelado = await pagina.evaluate(() => {
      voz.el.emit('tracado-iniciado');
      voz.el.emit('feitico-reconhecido', { feitico: 'crucio' });
      voz.el.emit('feitico-cancelado');
      voz.el.emit('tracado-iniciado');
      voz.el.emit('feitico-reconhecido', { feitico: 'accio' });
      ultima().resultado('akio');
      return { escutas: ensaioVoz.sessoes.length, ultimo: eventos.at(-1).feitico };
    });
    assert.deepEqual(cancelado, { escutas: 2, ultimo: 'accio' });
    await pagina.evaluate(() => voz.el.emit('feitico-disparado'));
    await pagina.clock.runFor(4100);

    // 7. Encerramentos muito rápidos em sequência desligam o aquecimento (sem laço de reaberturas).
    //    Com o repouso 0, a escuta só reabre sozinha durante um traço: é aí que o laço poderia surgir.
    const rapidas = await pagina.evaluate(() => {
      voz.el.emit('tracado-iniciado');
      for (let i = 0; i < 8; i++) if (ativas()) ultima().encerrar();
      voz.el.emit('feitico-cancelado');
      return { aquecida: voz.aquecida, ativas: ativas(), estado: voz.estado };
    });
    assert.deepEqual(rapidas, { aquecida: false, ativas: 0, estado: 'inativo' });

    // 8. Página oculta: a escuta fecha.
    const oculta = await pagina.evaluate(() => {
      voz.aquecer();
      const antes = ativas();
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
      return { antes, depois: ativas(), aquecida: voz.aquecida };
    });
    assert.deepEqual(oculta, { antes: 1, depois: 0, aquecida: false });

    // 9. Pausa da aba Microfone: fecha e, ao sair dela, volta aquecida.
    const pausa = await pagina.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
      voz.aquecer();
      voz.pausarEscuta(true);
      const pausada = ativas();
      voz.pausarEscuta(false);
      return { pausada, depois: ativas(), aquecida: voz.aquecida };
    });
    assert.deepEqual(pausa, { pausada: 0, depois: 1, aquecida: true });
  } finally {
    await navegador.close();
  }
});

test('fala começada logo antes do traço vale; fala antiga não', async () => {
  const navegador = await chromium.launch({ channel: 'chrome' });
  try {
    const pagina = await abrirPagina(navegador);
    // Parcial antes do traço, final no mesmo índice durante o traço: confirma.
    const emAndamento = await pagina.evaluate(() => {
      voz.aquecer();
      ultima().resultado('bom', 0.5, false);
      voz.el.emit('tracado-iniciado');
      ultima().resultado('Bombarda', 0.95, true);
      voz.el.emit('feitico-reconhecido', { feitico: 'bombarda' });
      return eventos.map(e => e.feitico);
    });
    assert.deepEqual(emAndamento, ['bombarda']);
    await pagina.evaluate(() => voz.el.emit('feitico-disparado'));
    await pagina.clock.runFor(4100);

    // Parcial começado 2 s antes do traço (fala de outro momento): não confirma o traço novo.
    await pagina.evaluate(() => ultima().resultado('con', 0.5, false));
    await pagina.clock.runFor(2000);
    const antiga = await pagina.evaluate(() => {
      voz.el.emit('tracado-iniciado');
      ultima().resultado('Confringo', 0.95, true);
      voz.el.emit('feitico-reconhecido', { feitico: 'confringo' });
      return eventos.map(e => e.feitico);
    });
    assert.deepEqual(antiga, ['bombarda']);
  } finally {
    await navegador.close();
  }
});

test('sem escuta contínua, o comportamento anterior é mantido', async () => {
  const navegador = await chromium.launch({ channel: 'chrome' });
  try {
    const pagina = await abrirPagina(navegador);
    await pagina.evaluate(() => {
      voz.data.continua = false;
      voz.aquecer();
    });
    assert.equal(await pagina.evaluate(() => ensaioVoz.sessoes.length), 0);
    await pagina.evaluate(() => {
      voz.el.emit('tracado-iniciado');
      voz.el.emit('feitico-reconhecido', { feitico: 'bombarda' });
      ultima().resultado('Bombarda');
      voz.el.emit('feitico-disparado');
    });
    await pagina.clock.runFor(4100);
    assert.deepEqual(await pagina.evaluate(() => ({ estado: voz.estado, ativas: ativas() })),
      { estado: 'inativo', ativas: 0 });
  } finally {
    await navegador.close();
  }
});

test('repouso 0: sem ação a escuta não reabre (sem bipes); o traço abre e a mantém até o reconhecimento', async () => {
  const navegador = await chromium.launch({ channel: 'chrome' });
  try {
    const pagina = await abrirPagina(navegador);
    assert.equal(await pagina.evaluate(() => voz.data.repouso), 0, 'repouso padrão');
    await pagina.evaluate(() => voz.aquecer());
    // Parado: o serviço encerra por silêncio e nenhuma escuta nova é aberta (cada start() é um bipe).
    const aberturas = [];
    for (let t = 0; t < 6; t++) {
      await pagina.clock.runFor(5000);
      aberturas.push(await pagina.evaluate(() => {
        if (ativas()) ultima().encerrar();
        return ensaioVoz.sessoes.length;
      }));
    }
    assert.deepEqual(aberturas, [1, 1, 1, 1, 1, 1]);
    assert.deepEqual(await pagina.evaluate(() => ({ ativas: ativas(), aquecida: voz.aquecida, estados })),
      { ativas: 0, aquecida: true, estados: [] }, 'parado: sem escuta e sem mudança de estado');

    // O traço abre a escuta na hora; se o serviço a encerrar no meio do traço, ela reabre e a fala
    // dita durante o traço confirma.
    const traco = await pagina.evaluate(() => {
      voz.el.emit('tracado-iniciado');
      const abriu = ativas();
      ultima().encerrar();
      const reabriu = ativas();
      ultima().resultado('Bombarda', 0.9, false);
      voz.el.emit('feitico-reconhecido', { feitico: 'bombarda' });
      return { abriu, reabriu, escutas: ensaioVoz.sessoes.length, ultimo: eventos.at(-1)?.feitico };
    });
    assert.deepEqual(traco, { abriu: 1, reabriu: 1, escutas: 3, ultimo: 'bombarda' });

    // Fala começada até 1,5 s antes do traço, na escuta aberta pelo traço anterior, ainda vale.
    await pagina.evaluate(() => voz.el.emit('feitico-disparado'));
    await pagina.clock.runFor(300);
    const antes = await pagina.evaluate(() => {
      ultima().resultado('conf', 0.4, false);
      return ensaioVoz.sessoes.length;
    });
    await pagina.clock.runFor(1000);
    const antecipada = await pagina.evaluate(() => {
      voz.el.emit('tracado-iniciado');
      voz.el.emit('feitico-reconhecido', { feitico: 'confringo' });
      ultima().resultado('Confringo');
      return { escutas: ensaioVoz.sessoes.length, ultimo: eventos.at(-1)?.feitico };
    });
    assert.deepEqual(antecipada, { escutas: antes, ultimo: 'confringo' });

    // Depois do disparo e da janela tardia, o fim do serviço não reabre a escuta.
    await pagina.evaluate(() => voz.el.emit('feitico-disparado'));
    await pagina.clock.runFor(6000);
    const depois = await pagina.evaluate(() => {
      const n = ensaioVoz.sessoes.length;
      if (ativas()) ultima().encerrar();
      return { reabriu: ensaioVoz.sessoes.length > n, ativas: ativas() };
    });
    assert.deepEqual(depois, { reabriu: false, ativas: 0 });

    // Um traço que falha também encerra o "traço em curso": o fim do serviço não reabre.
    const falha = await pagina.evaluate(() => {
      voz.el.emit('tracado-iniciado');
      voz.el.emit('feitico-falhou');
      const n = ensaioVoz.sessoes.length;
      if (ativas()) ultima().encerrar();
      return { reabriu: ensaioVoz.sessoes.length > n };
    });
    assert.deepEqual(falha, { reabriu: false });
  } finally {
    await navegador.close();
  }
});
