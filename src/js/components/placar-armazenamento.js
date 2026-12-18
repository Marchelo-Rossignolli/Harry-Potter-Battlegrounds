/**
 * Camada de armazenamento do placar da prova (`window.HPBPlacar`).
 *
 * Usa dois adaptadores com a mesma interface, `salvar(registro)` e `top(n)`:
 * - `local`: grava em localStorage e funciona offline;
 * - `remoto`: usa a API REST do Supabase com a chave publishable/anon. A URL e a chave vêm de
 *   `window.HPB_PLACAR_CONFIG` (js/config-placar.js). O adaptador só fica ativo com as duas preenchidas
 *   e fora de 127.0.0.1/localhost (ensaios), salvo com `?placar=remoto` na URL.
 *
 * `salvar` sempre grava no local e tenta o remoto. Se o remoto falhar, o registro continua no local.
 * `top` usa o remoto e, se ele falhar, o local. Ordem do desempate: pontos (desc), tempo (asc),
 * acertos (desc), completos (desc).
 *
 * Registro: {iniciais: 'ABC', pontos, tempo (s), acertos, completos, versao?, data?}.
 */
(() => {
  const CHAVE_LOCAL = 'hpb-placar-v1';
  const MAX_LOCAL = 200;
  const VERSAO_FORMULA = '1';

  function ordenar(a, b) {
    return (b.pontos - a.pontos) || (a.tempo - b.tempo) ||
      (b.acertos - a.acertos) || (b.completos - a.completos);
  }

  // Mesmas regras do banco (supabase-placar.sql), para não enviar o que seria recusado.
  function validar(r) {
    const int = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
    if (!r || typeof r.iniciais !== 'string' || !/^[A-Z]{3}$/.test(r.iniciais)) return 'iniciais';
    if (!int(r.pontos, 0, 100000)) return 'pontos';
    if (!(typeof r.tempo === 'number' && r.tempo >= 5 && r.tempo <= 3600)) return 'tempo';
    if (!int(r.acertos, 0, 100)) return 'acertos';
    if (!int(r.completos, 0, r.acertos)) return 'completos';
    return null;
  }

  function normalizar(r) {
    return {
      iniciais: String(r.iniciais || '').toUpperCase(),
      pontos: Math.round(r.pontos),
      tempo: Math.round(r.tempo * 100) / 100,
      acertos: Math.round(r.acertos),
      completos: Math.round(r.completos),
      versao: String(r.versao || VERSAO_FORMULA),
      data: r.data || new Date().toISOString()
    };
  }

  const local = {
    nome: 'local',
    ler() {
      try {
        const lista = JSON.parse(localStorage.getItem(CHAVE_LOCAL) || '[]');
        return Array.isArray(lista) ? lista.filter(r => !validar(r)) : [];
      } catch (e) {
        return [];
      }
    },
    async salvar(registro) {
      const lista = this.ler();
      lista.push(registro);
      lista.sort(ordenar);
      try {
        localStorage.setItem(CHAVE_LOCAL, JSON.stringify(lista.slice(0, MAX_LOCAL)));
      } catch (e) { /* armazenamento cheio ou bloqueado: segue sem persistir */ }
      return registro;
    },
    async top(n = 10) {
      return this.ler().sort(ordenar).slice(0, n);
    }
  };

  // Ensaios locais (127.0.0.1/localhost) não gravam no placar global, salvo com `?placar=remoto` na URL.
  function remotoPermitido() {
    if (typeof location === 'undefined') return false;
    const host = location.hostname;
    const local = host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '';
    return !local || new URLSearchParams(location.search).get('placar') === 'remoto';
  }

  function criarRemoto(config) {
    if (!config || !config.url || !config.chave || !remotoPermitido()) return null;
    const base = `${config.url.replace(/\/+$/, '')}/rest/v1/${config.tabela || 'placar'}`;
    // A chave publishable (sb_publishable_…) não é JWT: vai só em `apikey`. A anon legada (JWT) vai também
    // como Bearer.
    const cabecalhos = {apikey: config.chave};
    if (/^eyJ/.test(config.chave)) cabecalhos.Authorization = `Bearer ${config.chave}`;
    const limite = config.tempoLimiteMs || 6000;

    async function pedir(url, opcoes = {}) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), limite);
      try {
        const resp = await fetch(url, {...opcoes, headers: {...cabecalhos, ...opcoes.headers}, signal: ctrl.signal});
        if (!resp.ok) throw new Error(`placar remoto: HTTP ${resp.status}`);
        return resp;
      } finally {
        clearTimeout(timer);
      }
    }

    return {
      nome: 'remoto',
      async salvar(registro) {
        const {data, ...corpo} = registro;
        await pedir(base, {
          method: 'POST',
          headers: {'Content-Type': 'application/json', Prefer: 'return=minimal'},
          body: JSON.stringify(corpo)
        });
        return registro;
      },
      async top(n = 10) {
        const q = 'select=iniciais,pontos,tempo,acertos,completos,versao,criado_em' +
          `&order=pontos.desc,tempo.asc,acertos.desc,completos.desc&limit=${Math.max(1, Math.min(n, 200))}`;
        const lista = await (await pedir(`${base}?${q}`)).json();
        // Só registros que passam nas mesmas regras do banco chegam à tela.
        return (Array.isArray(lista) ? lista : [])
          .map(r => ({...r, tempo: Number(r.tempo), data: r.criado_em}))
          .filter(r => !validar(r));
      }
    };
  }

  const remoto = criarRemoto(window.HPB_PLACAR_CONFIG);

  window.HPBPlacar = {
    ordenar,
    validar,
    remotoAtivo: () => Boolean(remoto),

    // Resolve {registro, origem, top, lista, posicao}. Com dados inválidos, rejeita com Error('placar: <campo>').
    async salvar(dados) {
      const registro = normalizar(dados);
      const erro = validar(registro);
      if (erro) throw new Error(`placar: ${erro}`);
      await local.salvar(registro);
      let origem = 'local';
      let falhaRemota = null;
      if (remoto) {
        try {
          await remoto.salvar(registro);
          origem = 'remoto';
        } catch (e) {
          falhaRemota = e;
        }
      }
      // `top` tem os 10 primeiros; `posicao` procura o registro entre os 200 primeiros, para a tela
      // destacar o jogador também fora do top 10 (null além de 200).
      const lista = await this.top(200, origem === 'remoto');
      const top = lista.slice(0, 10);
      const posicao = lista.findIndex(r => r.iniciais === registro.iniciais &&
        r.pontos === registro.pontos && r.tempo === registro.tempo) + 1 || null;
      // `lista` (até 200, da mesma origem da posição) poupa à tela uma segunda leitura do placar.
      return {registro, origem, top, lista, posicao, falhaRemota};
    },

    async top(n = 10, usarRemoto = Boolean(remoto)) {
      if (usarRemoto && remoto) {
        try {
          return await remoto.top(n);
        } catch (e) { /* sem rede: cai para o local */ }
      }
      return local.top(n);
    }
  };
})();
