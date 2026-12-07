// Instala o controle de fala no documento antes de carregar a cena.
function instalarReconhecimentoDeVoz({ api = 'ambas', idiomaLocal } = {}) {
  const sessoes = [];
  const tipos = ['start', 'result', 'nomatch', 'error', 'end'];

  function emitir(reconhecimento, tipo, dados = {}) {
    reconhecimento.dispatchEvent(Object.assign(new Event(tipo), dados));
  }

  class Reconhecimento extends EventTarget {
    constructor() {
      super();
      if (idiomaLocal) {
        this.processLocally = false;
        this.phrases = [];
      }
      this.sessao = null;
      this.lang = '';
      this.interimResults = false;
      this.continuous = false;
      this.maxAlternatives = 1;
      for (const tipo of tipos) {
        this.addEventListener(tipo, evento => this['on' + tipo]?.(evento));
      }
    }

    start() {
      if (this.sessao) throw new DOMException('Escuta em andamento', 'InvalidStateError');
      const resultados = [];
      const sessao = {
        reconhecimento: this,
        encerrar: () => {
          if (this.sessao !== sessao) return;
          this.sessao = null;
          emitir(this, 'end');
        },
        // Permite entregar um resultado antigo mesmo após o fim da escuta.
        resultado: (transcricao, confianca = 1, final = true) => {
          const ultimo = resultados.at(-1);
          const indice = ultimo && !ultimo.isFinal ? resultados.length - 1 : resultados.length;
          const resultado = Object.assign(
            [{ transcript: transcricao, confidence: confianca }],
            { isFinal: final }
          );
          resultados[indice] = resultado;
          emitir(this, 'result', { resultIndex: indice, results: resultados.slice() });
        },
        falhar: erro => {
          emitir(this, 'error', { error: erro });
          sessao.encerrar();
        }
      };
      this.sessao = sessao;
      sessoes.push(sessao);
      emitir(this, 'start');
    }

    stop() {
      // O ensaio controla a entrega do último resultado e do evento de término.
    }

    abort() {
      this.sessao?.encerrar();
    }
  }

  for (const nome of ['SpeechRecognition', 'webkitSpeechRecognition']) {
    if (api === 'ambas' || api === nome) {
      Object.defineProperty(window, nome, { configurable: true, writable: true, value: Reconhecimento });
    } else {
      delete window[nome];
    }
  }
  window.ensaioVoz = { sessoes, idiomaLocal, consultas: [] };
  if (idiomaLocal) {
    Reconhecimento.available = async consulta => {
      window.ensaioVoz.consultas.push(consulta);
      return window.ensaioVoz.idiomaLocal;
    };
    window.SpeechRecognitionPhrase = class {
      constructor(phrase, boost) { Object.assign(this, { phrase, boost }); }
    };
  }
}

module.exports = { instalarReconhecimentoDeVoz };
