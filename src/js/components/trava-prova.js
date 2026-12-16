/* global AFRAME */
/**
 * Componente A-Frame: trava-prova (na a-scene)
 *
 * Prende o jogador no lugar durante a prova de combos e enquanto ele escolhe as iniciais do placar.
 * Usa a API de travas de locomocao-jogador.js (no #player-rig):
 * - trava 'prova', da contagem até o fim ou o cancelamento da prova (`prova-estado` com fase
 *   'contagem', 'prova' ou 'pausa'). Bloqueia andar, correr e Aparato, mas o giro em passos continua
 *   livre para o jogador acompanhar o espantalho;
 * - trava 'iniciais', de `prova-pontuacao` até `placar-salvo`, `placar-iniciais-cancelado`, `placar-fechado`,
 *   `prova-jogar-de-novo` ou `prova-cancelada`. Bloqueia também o giro, porque os analógicos
 *   escolhem as letras.
 * O andar físico (roomscale) não é travado.
 *
 * API: `travas()` → lista dos motivos ativos, para os ensaios.
 */
AFRAME.registerComponent('trava-prova', {
  schema: {
    rig: {default: '#player-rig'}
  },

  init() {
    const FASES = new Set(['contagem', 'prova', 'pausa']);
    const iniciais = ativa => () => this.definir('iniciais', ativa, false);
    this.handlers = {
      'prova-estado': e => this.definir('prova', FASES.has(e.detail?.fase), true),
      'prova-cancelada': () => {
        this.definir('prova', false);
        this.definir('iniciais', false);
      },
      'prova-pontuacao': iniciais(true),
      'placar-salvo': iniciais(false),
      'placar-iniciais-cancelado': iniciais(false),
      'placar-fechado': iniciais(false),
      'prova-jogar-de-novo': iniciais(false)
    };
    for (const [nome, fn] of Object.entries(this.handlers)) this.el.addEventListener(nome, fn);
  },

  remove() {
    for (const [nome, fn] of Object.entries(this.handlers)) this.el.removeEventListener(nome, fn);
    this.definir('prova', false);
    this.definir('iniciais', false);
  },

  locomocao() {
    return document.querySelector(this.data.rig)?.components['locomocao-jogador'] || null;
  },

  definir(motivo, ativa, girar) {
    const loc = this.locomocao();
    if (!loc?.travar) return;
    if (ativa) {
      if (!loc.travas.has(motivo)) loc.travar(motivo, {girar});
    } else {
      loc.liberar(motivo);
    }
  },

  travas() {
    return [...(this.locomocao()?.travas?.keys() || [])];
  }
});
