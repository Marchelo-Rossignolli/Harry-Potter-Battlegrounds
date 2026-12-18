/* global AFRAME, THREE */
/**
 * Componente A-Frame: prova-combos (na a-scene)
 *
 * Prova de combos contra o espantalho inimigo parado, na área depois da mini ponte.
 *
 * Estados: 'espera' → 'contagem' → 'prova' → 'resultado' (→ 'contagem' de novo, sem recarregar a página).
 * - Espera: a marca no piso brilha; ficar `tempoMarca` segundos sobre ela começa a contagem.
 * - Contagem: 3, 2, 1 e "Já!" (`prova-contagem`), com `contagem` segundos; com 0, começa direto.
 * - Prova: rodadas de 2, 3 e 4 feitiços sorteados entre os 8 do grimório, sem repetição dentro
 *   da rodada. Entre rodadas, o espantalho alterna entre a posição perto (~4 m da marca) e a longe
 *   (~7,5 m, dentro do alcance do Accio simples). O HUD (visual-prova.js) mostra o feitiço pedido e o
 *   retorno de cada tentativa a partir de `prova-estado`; este componente não desenha placas.
 * - Resultado: a tela de resultado mostra o painel; `prova-jogar-de-novo` começa nova contagem.
 * Sair da área da prova (voltar para a ponte) durante a contagem ou a prova a cancela (`prova-cancelada`).
 * A trava do jogador no lugar fica em trava-prova.js, a partir de `prova-estado`.
 *
 * Regra do acerto: o passo só avança quando o feitiço pedido atinge o espantalho.
 * - Levioso, Bombarda, Expelliarmus, Crucio, Confringo e Diffindo: acerto direto (`feitico-acerto`
 *   no espantalho, sem contar a área da Bombarda).
 * - Accio: o laço prende o espantalho e a puxada conta (`laco-puxada` com o espantalho).
 * - Wingardium Leviosa: combo; um objeto levantado e arremessado precisa acertar o espantalho
 *   (`objeto-impacto` no espantalho com o objeto do mesmo disparo).
 * Cada disparo feito durante a prova vira exatamente uma tentativa: 'acerto', 'feitico-errado' (outro
 * feitiço reconhecido), 'erro-mira' (feitiço certo que não atingiu o espantalho), 'nao-reconhecido'
 * (gesto não reconhecido) ou 'excedente' (feitiço certo que atingiu o espantalho depois que o seu passo
 * já tinha sido concluído por outro disparo). A tentativa leva a rodada e o passo em que o disparo foi
 * lançado; um disparo antigo nunca conclui o passo seguinte. Na conclusão da prova, os disparos ainda
 * em voo são fechados como 'excedente', antes de `prova-concluida`.
 * O acerto que fecha uma rodada abre uma pausa de `pausaRodada` segundos: o espantalho mostra a reação
 * onde está, o HUD confirma o acerto e só depois ele troca de lugar (ou, na última, o placar aparece).
 * Disparos e gestos feitos na pausa não são tentativas; os lançados antes dela ainda contam. O placar
 * desconta a pausa do tempo, pois `prova-rodada-concluida` é emitido no início dela.
 * Cancelar ou iniciar zera todo o estado da prova anterior.
 * Tutorial: se o tutorial prático estiver em andamento (entre `tutorial-inicio` e `tutorial-fim`), iniciar
 * a prova chama `components['tutorial-pratico'].pular()`, para as instruções não disputarem a atenção.
 *
 * Eventos na cena (bubbles = false); contrato em hpb-worktrees/sprint-05/contrato-prova.md:
 * - `prova-estado` {fase, rodada, totalRodadas, passo, passos, pedido: {chave, nome} | null,
 *   retorno: {ok, texto, resultado} | null}, a cada mudança; `fase` é 'espera' | 'contagem' | 'prova' |
 *   'pausa' | 'resultado'
 * - `prova-contagem` {segundos}: 3, 2, 1 e 0 ("Já!"), este antes do `prova-estado` da fase 'prova'
 * - `prova-iniciada` {rodadas: [[feitico, ...], ...]}
 * - `prova-rodada-iniciada` {rodada, passos, posicao: 'perto' | 'longe'}
 * - `prova-tentativa` {rodada, passo, pedido, feitico, disparo, resultado, posicao, conjuracao}
 *   (`disparo` é o ID do `feitico-disparado`, ou `nr-<n>` para gesto não reconhecido)
 * - `prova-rodada-concluida` {rodada}, `prova-concluida` {}, `prova-cancelada` {}
 * Ouve `prova-jogar-de-novo` (tela de resultado) para começar de novo. Nenhum som é tocado aqui.
 *
 * API: comecar(rodadas?) (com contagem), iniciar(rodadas?) (sem contagem), cancelar(), fase(),
 * estadoHud() → {fase, tempoDecorrido, tempoRodada, contagemRestante} (s, para o cronômetro a cada
 * quadro; a pausa entre rodadas não conta), estado, rodada, passo, pedido(), posicao.
 */
(() => {
  const FEITICOS = ['levioso', 'bombarda', 'expelliarmus', 'crucio', 'wingardium-leviosa', 'accio',
    'confringo', 'diffindo'];
  const LACO = new Set(['wingardium-leviosa', 'accio']);
  const TAMANHOS = [2, 3, 4];
  const POSICOES = ['perto', 'longe', 'perto'];
  const MOTIVO = {
    acerto: 'Acertou!',
    'feitico-errado': 'Feitiço errado',
    'erro-mira': 'Não atingiu o espantalho',
    'nao-reconhecido': 'Gesto não reconhecido'
  };
  const chave = nome => {
    const s = String(nome || '').trim().toLowerCase().replace(/[\s_]+/g, '-');
    return s === 'wingardium' ? 'wingardium-leviosa' : s;
  };

  function paginas() {
    return AFRAME.components.grimorio?.PAGINAS || [];
  }
  function pagina(feitico) {
    return paginas().find(p => p.feitico === feitico) || {feitico, nome: feitico, cor: '#ffffff', pontos: null};
  }
  function vec(v) {
    return new THREE.Vector3(v.x, v.y, v.z);
  }

  // Sorteia as rodadas: cada uma sem feitiço repetido.
  function sortear(aleatorio = Math.random) {
    return TAMANHOS.map(n => {
      const lista = FEITICOS.slice();
      for (let i = lista.length - 1; i > 0; i--) {
        const j = Math.floor(aleatorio() * (i + 1));
        [lista[i], lista[j]] = [lista[j], lista[i]];
      }
      return lista.slice(0, n);
    });
  }

  AFRAME.registerComponent('prova-combos', {
    schema: {
      marca: {type: 'vec3', default: {x: 0, y: 0, z: 11.5}},
      raioMarca: {default: 0.6},
      tempoMarca: {default: 0.8},          // s sobre a marca para começar
      contagem: {default: 3},              // s de contagem regressiva antes da primeira rodada
      perto: {type: 'vec3', default: {x: 0, y: 0, z: 15.5}},     // 4,0 m da marca
      longe: {type: 'vec3', default: {x: 0, y: 0, z: 19}},   // 7,5 m da marca
      inicioArea: {default: 10.7},          // z em que a área da prova começa
      prazoProjetil: {default: 3},         // s até um disparo sem resolução contar como erro de mira
      prazoLaco: {default: 6},             // s para o Accio puxar ou o Wingardium arremessar
      pausaRodada: {default: 1.5},         // s com o espantalho no lugar depois do acerto que fecha a rodada
      prazoVoo: {default: 3},              // s de voo do objeto arremessado até contar como erro
      espantalho: {default: '#espantalho'}
    },

    init() {
      this.estado = 'espera';
      this.rodadas = [];
      this.rodada = 0;
      this.passo = 0;
      this.posicao = 'perto';
      this.agora = 0;
      this.tempoNaMarca = 0;
      this.pendentes = new Map();   // disparo → {feitico, pedido, inicio, fase, objetoEl}
      this.conjuracoes = new Map(); // disparo → 'simples' | 'completa'
      this.naoReconhecidos = 0;
      this.retorno = null;          // {texto, ok, ate}
      this.pausa = null;            // {ate} enquanto a reação do último acerto da rodada é mostrada
      this.tremor = 0;
      this.contagemAte = 0;         // instante (s) em que a contagem termina
      this.contagemMostrada = null; // último número emitido em `prova-contagem`
      this.rodadasContagem = null;  // rodadas fixadas para a prova que vem depois da contagem
      this.tempoProva = 0;          // s de prova, sem as pausas entre rodadas
      this.tempoRodada = 0;
      this.cabeca = new THREE.Vector3();
      this.head = document.getElementById('head');
      this.espantalhoEl = document.querySelector(this.data.espantalho);

      this.criarMarca();
      this.posicionarEspantalho('perto');

      const on = (nome, fn, captura = false) => {
        const f = fn.bind(this);
        this.el.addEventListener(nome, f, captura);
        (this.ouvintes ||= []).push([nome, f, captura]);
      };
      // Captura: o disparo é registrado antes do efeitos-feiticos, cujos feixes (Expelliarmus, Crucio)
      // resolvem o acerto dentro do mesmo despacho.
      on('feitico-disparado', this.onDisparado, true);
      on('feitico-falhou', this.onFalhou);
      on('feitico-acerto', this.onAcerto);
      on('feitico-erro', this.onErro);
      on('feitico-conjuracao', this.onConjuracao);
      on('laco-preso', this.onLacoPreso);
      on('laco-puxada', this.onLacoPuxada);
      on('laco-falhou', this.onLacoFalhou);
      on('laco-arremesso', this.onArremesso);
      on('objeto-impacto', this.onImpactoObjeto);
      on('prova-jogar-de-novo', () => this.comecar());
      this.tutorialAtivo = false;
      on('tutorial-inicio', () => { this.tutorialAtivo = true; });
      on('tutorial-fim', () => { this.tutorialAtivo = false; });
      this.redesenhar();
    },

    remove() {
      for (const [nome, f, captura] of this.ouvintes || []) this.el.removeEventListener(nome, f, captura);
      this.marca.parent?.remove(this.marca);
      this.marca.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
    },

    // ---------- cena ----------

    criarMarca() {
      const m = this.data.marca;
      this.marca = new THREE.Group();
      this.marca.name = 'prova-marca';
      this.marca.position.set(m.x, m.y + 0.03, m.z);
      const r = this.data.raioMarca;
      const disco = new THREE.Mesh(new THREE.CircleGeometry(r, 48),
        new THREE.MeshBasicMaterial({color: '#f2c14e', transparent: true, opacity: 0.18, depthWrite: false}));
      const anel = new THREE.Mesh(new THREE.RingGeometry(r - 0.06, r, 48),
        new THREE.MeshBasicMaterial({color: '#f2c14e', transparent: true, opacity: 0.85, depthWrite: false}));
      this.carga = new THREE.Mesh(new THREE.RingGeometry(r * 0.45, r * 0.6, 48, 1, Math.PI / 2, -Math.PI * 2),
        new THREE.MeshBasicMaterial({color: '#fff3c4', transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide}));
      for (const malha of [disco, anel, this.carga]) {
        malha.rotation.x = -Math.PI / 2;
        this.marca.add(malha);
      }
      this.carga.position.y = 0.002;
      this.carga.geometry.setDrawRange(0, 0);
      this.anelMarca = anel;
      this.el.object3D.add(this.marca);
    },

    posicionarEspantalho(posicao) {
      this.posicao = posicao;
      const el = this.espantalhoEl;
      if (!el) return;
      const p = this.data[posicao];
      const m = this.data.marca;
      el.object3D.position.set(p.x, p.y, p.z);
      // O modelo olha para +Z; gira para encarar a marca.
      el.object3D.rotation.set(0, Math.atan2(m.x - p.x, m.z - p.z), 0);
      this.baseRotacao = el.object3D.rotation.y;
      // Nova base das reações: as que estiverem em andamento terminam e a pose é restaurada.
      el.components?.['alvo-boneco']?.redefinirBase();
    },

    // Apaga a queimadura do Confringo no espantalho e nos objetos da área da prova (início, fim e
    // cancelamento), para nenhum fogo nem laço de som sobrar de uma prova para a seguinte.
    apagarFogo() {
      const alvos = [this.espantalhoEl, ...document.querySelectorAll('#objetos-prova [queimando]')];
      for (const el of alvos) el?.components?.queimando?.apagar?.('prova');
    },

    // ---------- fluxo ----------

    pedido() {
      return this.rodadas[this.rodada - 1]?.[this.passo - 1] || null;
    },

    // Zera tudo o que pertence a uma prova: passo, disparos pendentes, retorno e marca.
    zerar() {
      this.rodada = 0;
      this.passo = 0;
      this.pendentes.clear();
      this.conjuracoes.clear();
      this.retorno = null;
      this.pausa = null;
      this.tempoNaMarca = 0;
      this.tempoProva = 0;
      this.tempoRodada = 0;
      this.rodadasContagem = null;
    },

    // Pula o tutorial prático se ele estiver em andamento.
    pularTutorial() {
      if (!this.tutorialAtivo) return;
      const el = this.el.components['tutorial-pratico'] ? this.el : this.el.querySelector('[tutorial-pratico]');
      el?.components['tutorial-pratico']?.pular?.();
      this.tutorialAtivo = false;
    },

    // Começa pela contagem regressiva; sem contagem configurada, inicia direto.
    comecar(rodadas = null) {
      if (this.estado === 'contagem' || this.estado === 'prova') return;
      if (!(this.data.contagem > 0)) {
        this.iniciar(rodadas);
        return;
      }
      this.pularTutorial();
      this.zerar();
      this.apagarFogo();
      this.rodadasContagem = rodadas;
      this.estado = 'contagem';
      this.contagemAte = this.agora + this.data.contagem;
      this.contagemMostrada = null;
      this.redesenhar();
      this.atualizarContagem();
    },

    // Emite 3, 2, 1 conforme o tempo passa; no fim, "Já!" (0) e a prova.
    atualizarContagem() {
      const restante = this.contagemAte - this.agora;
      if (restante <= 0) {
        const rodadas = this.rodadasContagem;
        this.rodadasContagem = null;
        this.iniciar(rodadas);
        return;
      }
      // Arredondamento de ponto flutuante não pode gerar um número acima da contagem (ex.: 4 de 3).
      const n = Math.min(Math.ceil(restante - 1e-6), Math.ceil(this.data.contagem));
      if (n !== this.contagemMostrada) {
        this.contagemMostrada = n;
        this.el.emit('prova-contagem', {segundos: n}, false);
      }
    },

    iniciar(rodadas = null) {
      this.pularTutorial();
      this.zerar();
      this.apagarFogo();
      this.rodadas = (rodadas || sortear()).map(r => r.map(chave));
      this.estado = 'prova';
      this.el.emit('prova-contagem', {segundos: 0}, false);
      this.el.emit('prova-iniciada', {rodadas: this.rodadas.map(r => r.slice())}, false);
      this.comecarRodada(1);
    },

    comecarRodada(n) {
      this.rodada = n;
      this.passo = 1;
      this.tempoRodada = 0;
      this.posicionarEspantalho(POSICOES[(n - 1) % POSICOES.length]);
      this.el.emit('prova-rodada-iniciada', {
        rodada: n, passos: this.rodadas[n - 1].slice(), posicao: this.posicao
      }, false);
      this.redesenhar();
    },

    cancelar() {
      if (this.estado !== 'prova' && this.estado !== 'contagem') return;
      this.estado = 'espera';
      this.zerar();
      this.el.emit('prova-cancelada', {}, false);
      this.posicionarEspantalho('perto');
      this.apagarFogo();
      this.redesenhar();
    },

    concluirPasso() {
      const rodada = this.rodadas[this.rodada - 1];
      if (this.passo < rodada.length) {
        this.passo += 1;
        this.redesenhar();
        return;
      }
      const ultima = this.rodada === this.rodadas.length;
      this.pausa = {ate: this.agora + this.data.pausaRodada};
      this.retorno = {ok: true, texto: `Acertou! ${ultima ? 'Prova' : 'Rodada'} concluída`, resultado: 'acerto', ate: Infinity};
      this.el.emit('prova-rodada-concluida', {rodada: this.rodada}, false);
      this.redesenhar();
    },

    // Fim da pausa: próxima rodada ou, depois da última, o resultado.
    encerrarPausa() {
      this.pausa = null;
      if (this.rodada < this.rodadas.length) {
        this.comecarRodada(this.rodada + 1);
        this.retorno = {ok: true, texto: 'Rodada concluída! O espantalho mudou de lugar.', resultado: 'acerto',
          ate: this.agora + 1.8};
        this.redesenhar();
        return;
      }
      // Disparos ainda em voo pertencem a passos já concluídos: entram como tentativa antes do fim.
      for (const [id, p] of [...this.pendentes]) this.registrar(id, p, p.feitico, 'excedente');
      this.estado = 'resultado';
      this.pendentes.clear();
      this.el.emit('prova-concluida', {}, false);
      this.posicionarEspantalho('perto');
      this.apagarFogo();
      this.redesenhar();
    },

    // Contexto do passo atual, guardado em cada disparo no momento do lançamento.
    contexto() {
      return {rodada: this.rodada, passo: this.passo, pedido: this.pedido(), posicao: this.posicao};
    },

    // Emite a tentativa com o contexto em que o disparo foi lançado.
    registrar(disparo, ctx, feitico, resultado) {
      this.pendentes.delete(disparo);
      this.el.emit('prova-tentativa', {
        rodada: ctx.rodada, passo: ctx.passo, pedido: ctx.pedido, feitico, disparo, resultado,
        posicao: ctx.posicao, conjuracao: this.conjuracoes.get(String(disparo)) || null
      }, false);
    },

    // Julga um disparo. Um acerto só conclui o passo em que o disparo foi lançado, e só se esse passo
    // ainda for o atual; senão, é 'excedente'.
    julgar(disparo, feitico, resultado, ctx = this.contexto()) {
      if (this.estado !== 'prova') return;
      const atual = !this.pausa && ctx.rodada === this.rodada && ctx.passo === this.passo;
      if (resultado === 'acerto' && !atual) resultado = 'excedente';
      this.registrar(disparo, ctx, feitico, resultado);
      // Disparo de um passo anterior: conta, mas não mexe no HUD nem no passo atual.
      if (!atual) return;
      const nome = feitico ? pagina(feitico).nome : null;
      const detalhe = resultado === 'feitico-errado' && nome ? `${MOTIVO[resultado]}: ${nome}` : MOTIVO[resultado];
      this.retorno = {ok: resultado === 'acerto', texto: detalhe, resultado, ate: this.agora + 1.6};
      if (resultado === 'acerto') {
        this.tremor = 1;
        this.concluirPasso();
      } else {
        this.redesenhar();
      }
    },

    ativa() {
      return this.estado === 'prova';
    },

    eDoEspantalho(el) {
      const alvo = this.espantalhoEl;
      return Boolean(alvo && el && (el === alvo || alvo.contains(el)));
    },

    // ---------- eventos de feitiço ----------

    onDisparado({detail}) {
      if (!this.ativa() || this.pausa || !detail) return;
      const feitico = chave(detail.feitico);
      const disparo = detail.disparo ?? `d-${performance.now()}`;
      if (feitico !== this.pedido()) {
        this.julgar(disparo, feitico, 'feitico-errado');
        return;
      }
      this.pendentes.set(disparo, {feitico, inicio: this.agora, fase: LACO.has(feitico) ? 'laco' : 'voo',
        ...this.contexto()});
    },

    onFalhou() {
      if (!this.ativa() || this.pausa) return;
      this.naoReconhecidos += 1;
      this.julgar(`nr-${this.naoReconhecidos}`, null, 'nao-reconhecido');
    },

    // Disparo pendente de projétil ou feixe: por ID, ou o mais antigo se o evento não trouxer ID.
    pendenteDe(disparo, fases) {
      if (disparo != null && this.pendentes.has(disparo)) {
        const p = this.pendentes.get(disparo);
        return fases.includes(p.fase) ? [disparo, p] : null;
      }
      if (disparo != null) return null;
      for (const [id, p] of this.pendentes) if (fases.includes(p.fase)) return [id, p];
      return null;
    },

    onAcerto(e) {
      const detail = e.detail || {};
      if (!this.ativa() || detail.area) return;
      const achado = this.pendenteDe(detail.disparo, ['voo']);
      if (!achado) return;
      const [id, p] = achado;
      if (chave(detail.feitico) !== p.feitico) return;
      this.julgar(id, p.feitico, this.eDoEspantalho(e.target) ? 'acerto' : 'erro-mira', p);
    },

    onErro({detail}) {
      if (!this.ativa()) return;
      const achado = this.pendenteDe(detail?.disparo, ['voo']);
      if (!achado || chave(detail?.feitico) !== achado[1].feitico) return;
      this.julgar(achado[0], achado[1].feitico, 'erro-mira', achado[1]);
    },

    onConjuracao({detail}) {
      if (detail?.disparo == null) return;
      this.conjuracoes.set(String(detail.disparo), detail.tipo === 'completa' ? 'completa' : 'simples');
    },

    onLacoPreso({detail}) {
      if (!this.ativa()) return;
      const achado = this.pendenteDe(detail?.disparo, ['laco']);
      if (!achado) return;
      const [id, p] = achado;
      if (p.feitico === 'accio') {
        if (!this.eDoEspantalho(detail.alvoEl)) this.julgar(id, p.feitico, 'erro-mira', p);
        else p.fase = 'puxada';
        return;
      }
      // Wingardium: o objeto levantado precisa ser arremessado no espantalho.
      p.fase = 'levitando';
      p.objetoEl = detail.alvoEl || null;
      p.inicio = this.agora;
    },

    onLacoPuxada({detail}) {
      if (!this.ativa()) return;
      const achado = this.pendenteDe(detail?.disparo, ['puxada']);
      if (!achado) return;
      this.tremor = 1;
      this.julgar(achado[0], 'accio', this.eDoEspantalho(detail.alvoEl) ? 'acerto' : 'erro-mira', achado[1]);
    },

    onLacoFalhou({detail}) {
      if (!this.ativa()) return;
      const achado = this.pendenteDe(detail?.disparo, ['laco', 'puxada', 'levitando']);
      if (achado) this.julgar(achado[0], achado[1].feitico, 'erro-mira', achado[1]);
    },

    onArremesso({detail}) {
      if (!this.ativa()) return;
      const achado = this.pendenteDe(detail?.disparo, ['levitando']);
      if (!achado) return;
      achado[1].fase = 'arremesso';
      achado[1].objetoEl = detail.objetoEl || achado[1].objetoEl;
      achado[1].inicio = this.agora;
    },

    onImpactoObjeto(e) {
      if (!this.ativa() || !this.eDoEspantalho(e.target)) return;
      const objetoEl = e.detail?.objetoEl;
      for (const [id, p] of this.pendentes) {
        if (p.fase !== 'arremesso' || (objetoEl && p.objetoEl && objetoEl !== p.objetoEl)) continue;
        this.julgar(id, p.feitico, 'acerto', p);
        return;
      }
    },

    // Prazos: projétil sem resolução, laço sem puxada ou arremesso, objeto que parou longe do alvo.
    verificarPrazos() {
      const d = this.data;
      for (const [id, p] of [...this.pendentes]) {
        const decorrido = this.agora - p.inicio;
        const objeto = p.objetoEl?.components?.['objeto-lancavel'];
        const parou = p.fase === 'arremesso' && objeto && (objeto.parado || objeto.quebrado) && decorrido > 0.3;
        const prazo = {voo: d.prazoProjetil, laco: d.prazoLaco, puxada: d.prazoLaco, levitando: d.prazoLaco * 2,
          arremesso: d.prazoVoo}[p.fase];
        if (parou || decorrido > prazo) this.julgar(id, p.feitico, 'erro-mira', p);
      }
    },

    // ---------- quadro a quadro ----------

    tick(time, delta) {
      const dt = Math.min(delta || 0, 100) / 1000;
      this.agora = time / 1000;
      this.head.object3D.updateWorldMatrix(true, false);
      this.head.object3D.getWorldPosition(this.cabeca);
      const m = this.data.marca;
      const naMarca = Math.hypot(this.cabeca.x - m.x, this.cabeca.z - m.z) <= this.data.raioMarca;

      if (this.estado === 'espera' || this.estado === 'resultado') {
        // Na espera, ficar sobre a marca inicia; no resultado, é preciso sair e voltar (ou usar o placar).
        if (naMarca && this.estado === 'espera') this.tempoNaMarca += dt;
        else this.tempoNaMarca = 0;
        if (!naMarca && this.estado === 'resultado') {
          this.estado = 'espera';
          this.redesenhar();
        }
        if (this.tempoNaMarca >= this.data.tempoMarca) {
          this.tempoNaMarca = 0;
          this.comecar();
        }
      } else if (this.estado === 'contagem') {
        if (this.cabeca.z < this.data.inicioArea - 0.3) this.cancelar();
        else this.atualizarContagem();
      } else if (this.estado === 'prova') {
        if (this.cabeca.z < this.data.inicioArea - 0.3) {
          this.cancelar();
        } else {
          if (!this.pausa) {
            this.tempoProva += dt;
            this.tempoRodada += dt;
          }
          this.verificarPrazos();
          if (this.pausa && this.agora >= this.pausa.ate) this.encerrarPausa();
        }
      }

      this.animarMarca(dt, naMarca);
      this.animarEspantalho(dt);
      if (this.retorno && this.agora > this.retorno.ate) {
        this.retorno = null;
        this.redesenhar();
      }
    },

    animarMarca(dt, naMarca) {
      const visivel = this.estado !== 'prova' && this.estado !== 'contagem';
      this.marca.visible = true;
      this.anelMarca.material.opacity = visivel ? 0.6 + 0.3 * Math.sin(this.agora * 3) : 0.25;
      const progresso = this.estado === 'espera' && naMarca ? Math.min(1, this.tempoNaMarca / this.data.tempoMarca) : 0;
      this.carga.geometry.setDrawRange(0, Math.round(progresso * 48) * 6);
    },

    animarEspantalho(dt) {
      const el = this.espantalhoEl;
      if (!el || !this.tremor) return;
      this.tremor = Math.max(0, this.tremor - dt * 1.8);
      // Com o alvo-boneco, o tremor é somado à pose das reações, que ele recalcula a cada quadro.
      const alvo = el.components['alvo-boneco'];
      if (alvo) {
        alvo.tremor = this.tremor;
        return;
      }
      const o = el.object3D;
      o.rotation.z = Math.sin(this.agora * 38) * 0.12 * this.tremor;
      o.rotation.y = this.baseRotacao + Math.sin(this.agora * 23) * 0.08 * this.tremor;
      if (!this.tremor) o.rotation.z = 0;
    },

    // ---------- estado para o HUD ----------

    fase() {
      return this.estado === 'prova' && this.pausa ? 'pausa' : this.estado;
    },

    // Leitura a cada quadro, para o cronômetro do HUD.
    estadoHud() {
      return {
        fase: this.fase(),
        tempoDecorrido: this.tempoProva,
        tempoRodada: this.tempoRodada,
        contagemRestante: this.estado === 'contagem' ? Math.max(0, this.contagemAte - this.agora) : 0
      };
    },

    // Avisa o HUD (visual-prova.js) de cada mudança de estado; não há desenho aqui.
    redesenhar() {
      const emProva = this.estado === 'prova';
      const feitico = emProva ? this.pedido() : null;
      const r = this.retorno;
      this.el.emit('prova-estado', {
        fase: this.fase(),
        rodada: this.rodada,
        totalRodadas: this.rodadas.length,
        passo: this.passo,
        passos: emProva ? (this.rodadas[this.rodada - 1] || []).slice() : [],
        pedido: feitico ? {chave: feitico, nome: pagina(feitico).nome} : null,
        retorno: r ? {ok: r.ok, texto: r.texto, resultado: r.resultado || (r.ok ? 'acerto' : null)} : null
      }, false);
    }
  });

  AFRAME.components['prova-combos'].FEITICOS = FEITICOS;
  AFRAME.components['prova-combos'].sortear = sortear;
})();
