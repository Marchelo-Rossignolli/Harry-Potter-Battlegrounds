const path = require('node:path');
const { instalarReconhecimentoDeVoz } = require('./reconhecimento-de-voz.cjs');

async function prepararPaginaDeVoz(pagina, opcoes) {
  await pagina.addInitScript(instalarReconhecimentoDeVoz, opcoes);
  await pagina.goto('data:text/html,<main></main>');
  await pagina.evaluate(() => {
    window.AFRAME = {
      components: {},
      registerComponent(nome, definicao) { this.components[nome] = definicao; }
    };
    window.criarComponenteDeVoz = idioma => {
      const entidade = document.createElement('div');
      entidade.emit = (tipo, detail) => entidade.dispatchEvent(new CustomEvent(tipo, { detail }));
      const componente = Object.create(AFRAME.components['comando-voz']);
      componente.el = entidade;
      componente.data = Object.fromEntries(Object.entries(componente.schema)
        .map(([nome, campo]) => [nome, campo.default]));
      componente.data.idioma = idioma;
      componente.init();
      return componente;
    };
  });
  await pagina.addScriptTag({ path: path.join(__dirname, '../src/js/components/comando-voz.js') });
}

module.exports = { prepararPaginaDeVoz };
