const assert = require('node:assert/strict');
const { test } = require('node:test');
const { chromium } = require('playwright-core');
const { prepararPaginaDeVoz } = require('./pagina-de-voz.cjs');

// Transcrições finais simuladas, agrupadas por idioma configurado na escuta.
const amostras = [
  { feitico: 'levioso', 'pt-BR': ["leviôso"], 'en-US': ["levioso","levi oh so"] },
  { feitico: 'bombarda', 'pt-BR': ["bombarda"], 'en-US': ["bombarda","bomb ardah"] },
  { feitico: 'crucio', 'pt-BR': ["crússio","crucio","cruciu"], 'en-US': ["crucio","kroo see oh","crew see oh"] },
  { feitico: 'expelliarmus', 'pt-BR': ["expeliarmus"], 'en-US': ["expelliarmus","expelli armus"] },
  { feitico: 'wingardium-leviosa', 'pt-BR': ["uingárdium leviôsa"], 'en-US': ["wingardium leviosa"] },
  { feitico: 'accio', 'pt-BR': ["áquio","aquiô","ákio","ásio"], 'en-US': ["accio","akio"] },
  { feitico: 'confringo', 'pt-BR': ["confringo","com fringo"], 'en-US': ["confringo","con fringo"] },
  { feitico: 'diffindo', 'pt-BR': ['difindô', 'di findo'], 'en-US': ['Diffindo', 'dih fin doh'] },
  { feitico: 'glacius', 'pt-BR': ['glácius', 'glêicius', 'glacios', 'gleissius'], 'en-US': ['glacius', 'glay she us', 'glacier'] },
  { feitico: 'depulso', 'pt-BR': ['depulso', 'de pulso', 'dêpulso', 'depulsa'], 'en-US': ['depulso', 'day pull so', 'the pulso'] }
];

test('confirma o feitiço do gesto pelas transcrições nos dois idiomas', async t => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const pagina = await browser.newPage();
    await prepararPaginaDeVoz(pagina);
    const ativos = await pagina.evaluate(() => Object.keys(AFRAME.components['comando-voz'].nomes));
    assert.deepEqual(ativos.sort(), amostras.map(a => a.feitico).sort());

    for (const idioma of ['pt-BR', 'en-US']) {
      for (const amostra of amostras) {
        await t.test(idioma + ' / ' + amostra.feitico, async () => {
          const resultados = await pagina.evaluate(({ idioma, amostra }) => {
            const componente = window.criarComponenteDeVoz(idioma);
            const entidade = componente.el;
            const eventos = [];
            entidade.addEventListener('feitico-voz', evento => eventos.push(evento.detail));
            try {
              return amostra[idioma].map(transcricao => {
                eventos.length = 0;
                entidade.emit('tracado-iniciado');
                entidade.emit('feitico-reconhecido', { feitico: amostra.feitico });
                window.ensaioVoz.sessoes.at(-1).resultado(transcricao);
                entidade.emit('feitico-disparado', { feitico: amostra.feitico });
                const alternativa = { transcript: transcricao, confidence: 1 };
                const identificado = componente.identificar([alternativa])?.feitico ?? null;
                return { idioma: componente.reconhecimento.lang, transcricao, identificado,
                  confirmados: eventos.filter(e => e.confirmado).map(e => e.feitico) };
              });
            } finally {
              componente.remove();
            }
          }, { idioma, amostra });
          assert.deepEqual(resultados, amostra[idioma].map(transcricao => ({
            idioma, transcricao, identificado: amostra.feitico, confirmados: [amostra.feitico]
          })));
        });
      }
    }
  } finally {
    await browser.close();
  }
});
