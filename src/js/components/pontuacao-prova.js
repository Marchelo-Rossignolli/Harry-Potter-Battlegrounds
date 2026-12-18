/* global AFRAME */
(() => {
  const agora = () => performance.now() / 1000;
  const chave = disparo => disparo == null ? null : String(disparo);

  AFRAME.registerComponent('pontuacao-prova', {
    init() {
      this.zerar();
      this.eventos = {
        'prova-iniciada': () => { this.zerar(); this.ativa = true; },
        'prova-cancelada': () => this.zerar(),
        'prova-rodada-iniciada': e => this.iniciarRodada(e.detail),
        'prova-rodada-concluida': e => this.fecharRodada(e.detail.rodada),
        'prova-tentativa': e => this.tentativa(e.detail),
        'feitico-conjuracao': e => this.conjuracao(e.detail),
        'prova-concluida': () => this.concluir(),
        'placar-iniciais': e => this.salvar(e.detail.iniciais)
      };
    },

    play() {
      for (const [nome, fn] of Object.entries(this.eventos)) this.el.addEventListener(nome, fn);
    },

    pause() {
      for (const [nome, fn] of Object.entries(this.eventos)) this.el.removeEventListener(nome, fn);
    },

    zerar() {
      this.ativa = this.concluida = this.envioIniciado = false;
      this.rodadas = new Map();
      this.disparos = new Set();
      this.acertos = new Map();
      this.completas = new Set();
      this.velocidade = 0;
    },

    iniciarRodada({rodada, posicao}) {
      if (!this.ativa || this.rodadas.has(rodada)) return;
      const inicio = agora();
      this.rodadas.set(rodada, {rodada, posicao, inicio, passoDesde: inicio, fim: null,
        tentativas: 0, acertos: 0, completos: 0});
    },

    fecharRodada(rodada) {
      const r = this.rodadas.get(rodada);
      if (r && r.fim === null) r.fim = agora();
    },

    tentativa({disparo, rodada, resultado, conjuracao}) {
      const r = this.rodadas.get(rodada);
      if (!this.ativa || !r) return;
      const id = chave(disparo) ?? Symbol();
      if (!this.disparos.has(id)) {
        this.disparos.add(id);
        r.tentativas++;
      }
      if (resultado !== 'acerto' || this.acertos.has(id) || r.fim !== null) return;
      const fim = agora();
      this.velocidade += Math.max(0, 2000 - Math.round(100 * (fim - r.passoDesde)));
      r.passoDesde = fim;
      this.acertos.set(id, r);
      r.acertos++;
      if (conjuracao === 'completa' || this.completas.has(id)) {
        this.completas.add(id);
        r.completos++;
      }
    },

    conjuracao({disparo, tipo}) {
      const id = chave(disparo);
      const r = this.acertos.get(id);
      if (id === null || tipo !== 'completa' || this.completas.has(id) || (!this.ativa && !r)) return;
      this.completas.add(id);
      if (r) {
        r.completos++;
        if (this.concluida) this.el.emit('prova-pontuacao', this.estado(), false);
      }
    },

    concluir() {
      if (!this.ativa) return;
      for (const rodada of this.rodadas.keys()) this.fecharRodada(rodada);
      this.ativa = false;
      this.concluida = true;
      this.el.emit('prova-pontuacao', this.estado(), false);
    },

    estado() {
      const fim = agora();
      const rodadas = Array.from(this.rodadas.values(), r => ({
        rodada: r.rodada, posicao: r.posicao, tempo: (r.fim ?? fim) - r.inicio,
        tentativas: r.tentativas, acertos: r.acertos, simples: r.acertos - r.completos, completos: r.completos
      }));
      const tentativas = this.disparos.size;
      const acertos = this.acertos.size;
      const completos = rodadas.reduce((soma, r) => soma + r.completos, 0);
      const precisao = tentativas ? acertos / tentativas : 0;
      const parcelas = {velocidade: Math.min(60000, this.velocidade), precisao: Math.round(10000 * precisao),
        completos: Math.min(30000, 1000 * completos)};
      const tempo = Math.round(100 * rodadas.reduce((soma, r) => soma + r.tempo, 0)) / 100;
      return {pontos: parcelas.velocidade + parcelas.precisao + parcelas.completos,
        tempoTotal: this.concluida ? Math.max(5, Math.min(3600, tempo)) : tempo,
        tentativas, acertos, precisao, simples: acertos - completos, completos, rodadas, parcelas};
    },

    async salvar(iniciais) {
      if (!this.concluida || this.envioIniciado) return;
      const prova = this.rodadas;
      const {pontos, tempoTotal, acertos, completos} = this.estado();
      this.envioIniciado = true;
      try {
        const {registro, posicao, top, lista, origem, falhaRemota} = await window.HPBPlacar.salvar({
          iniciais, pontos, tempo: tempoTotal, acertos, completos
        });
        if (this.rodadas !== prova) return;
        this.el.emit('placar-salvo', {registro, posicao, top, lista, origem}, false);
        if (falhaRemota) this.el.emit('placar-erro', {mensagem: falhaRemota.message || String(falhaRemota)}, false);
      } catch (erro) {
        if (this.rodadas !== prova) return;
        this.envioIniciado = false;
        this.el.emit('placar-erro', {mensagem: erro.message || String(erro)}, false);
      }
    }
  });
})();
