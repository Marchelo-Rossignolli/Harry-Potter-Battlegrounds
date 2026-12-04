// Motor de som do campo de treino: um sistema A-Frame compartilhado pelos componentes som-*.
// Todos os sons são sintetizados com a Web Audio API, sem arquivos de áudio. Os sons espaciais
// usam THREE.PositionalAudio (painel HRTF, distância linear até o alcance indicado) e os demais
// vão direto ao AudioListener da câmera. O AudioContext só é criado depois do primeiro gesto do
// usuário (política de autoplay); antes disso, os pedidos de som são descartados.
(() => {
  // Volume de cada categoria; o ambiente fica baixo para não competir com o jogo.
  const VOLUMES = {ambiente: 0.3, jogador: 0.55, interface: 0.6, feitico: 0.85, alvo: 0.85};
  const GESTOS = ['pointerdown', 'keydown', 'touchstart'];

  AFRAME.registerSystem('som', {
    init() {
      this.pronto = false;
      this.ctx = null;
      this.listener = null;
      this.buffers = new Map();
      this.ativos = new Set();          // fontes em reprodução (one-shots e loops)
      this.contagem = {};               // sons tocados por nome, para os ensaios
      this.posicao = new THREE.Vector3();
      this.desbloquear = this.desbloquear.bind(this);
      for (const tipo of GESTOS) window.addEventListener(tipo, this.desbloquear, true);
      // No Quest, o gatilho dentro da sessão também conta como gesto.
      this.onEnterVR = () => {
        this.el.renderer.xr.getSession?.()?.addEventListener('selectstart', this.desbloquear);
        this.desbloquear();
      };
      this.el.addEventListener('enter-vr', this.onEnterVR);
    },

    remove() {
      for (const tipo of GESTOS) window.removeEventListener(tipo, this.desbloquear, true);
      this.el.removeEventListener('enter-vr', this.onEnterVR);
      for (const fonte of Array.from(this.ativos)) fonte.parar(0);
    },

    desbloquear() {
      if (this.pronto) return;
      if (!this.listener) {
        const camera = this.el.camera;
        if (!camera) return;
        // Reaproveita o ouvinte do componente sound do A-Frame, se existir.
        this.listener = this.el.audioListener || new THREE.AudioListener();
        this.el.audioListener = this.listener;
        if (this.listener.parent !== camera) camera.add(this.listener);
        this.ctx = this.listener.context;
        // Compressor no master: explosões e acertos simultâneos não saturam a saída.
        if (!this.listener.getFilter()) {
          const compressor = this.ctx.createDynamicsCompressor();
          compressor.threshold.value = -14;
          compressor.knee.value = 12;
          compressor.ratio.value = 6;
          compressor.attack.value = 0.003;
          compressor.release.value = 0.25;
          this.listener.setFilter(compressor);
        }
        this.el.addEventListener('camera-set-active', ({detail}) => detail.cameraEl.getObject3D('camera').add(this.listener));
      }
      if (this.ctx.state === 'running') return this.liberar();
      this.ctx.resume().then(() => {
        if (this.ctx.state === 'running') this.liberar();
      }).catch(() => {});
    },

    liberar() {
      if (this.pronto) return;
      this.pronto = true;
      for (const tipo of GESTOS) window.removeEventListener(tipo, this.desbloquear, true);
      this.el.emit('som-pronto', {}, false);
    },

    agora() { return this.ctx ? this.ctx.currentTime : 0; },

    // Posição de mundo de um Object3D, de uma entidade ou de um {x, y, z}.
    mundo(alvo, destino = new THREE.Vector3()) {
      if (!alvo) return null;
      const objeto = alvo.object3D || (alvo.isObject3D ? alvo : null);
      if (objeto) {
        objeto.updateWorldMatrix(true, false);
        return objeto.getWorldPosition(destino);
      }
      return destino.set(alvo.x || 0, alvo.y || 0, alvo.z || 0);
    },

    /**
     * Cria uma fonte e devolve {entrada, t0, parar(fade)}: a receita conecta seus nós a `entrada`.
     * Opções: categoria, volume, posicao ({x,y,z}) ou seguir (Object3D/entidade) e, para o espaço,
     * alcance (m: fontes de ambiente, distância linear, silêncio além dele) ou envelope (m: eventos,
     * volume pleno até o envelope do sound map e queda inversa além dele, sem corte).
     */
    fonte(nome, opcoes = {}) {
      if (!this.pronto) return null;
      const ctx = this.ctx;
      const volume = (opcoes.volume ?? 1) * (VOLUMES[opcoes.categoria] ?? 1);
      const entrada = ctx.createGain();
      let audio = null;
      let suporte = null;
      if (opcoes.posicao || opcoes.seguir) {
        audio = new THREE.PositionalAudio(this.listener);
        audio.panner.panningModel = 'HRTF';
        if (opcoes.envelope) {
          audio.setDistanceModel('inverse');
          audio.setRefDistance(opcoes.envelope);
          audio.setMaxDistance(10000);
        } else {
          audio.setDistanceModel('linear');
          audio.setRefDistance(opcoes.referencia ?? 0.5);
          audio.setMaxDistance(Math.max(opcoes.alcance ?? 8, 1));
        }
        audio.setRolloffFactor(1);
        audio.setNodeSource(entrada);
        audio.setVolume(volume);
        const pai = opcoes.seguir ? (opcoes.seguir.object3D || opcoes.seguir) : null;
        if (pai) {
          pai.add(audio);
        } else {
          suporte = new THREE.Object3D();
          suporte.position.set(opcoes.posicao.x, opcoes.posicao.y, opcoes.posicao.z);
          this.el.object3D.add(suporte);
          suporte.add(audio);
        }
        // Posiciona o painel já no primeiro instante, sem a rampa a partir da origem.
        const p = this.mundo(audio, this.posicao);
        const t = ctx.currentTime;
        audio.panner.positionX.setValueAtTime(p.x, t);
        audio.panner.positionY.setValueAtTime(p.y, t);
        audio.panner.positionZ.setValueAtTime(p.z, t);
      } else {
        entrada.gain.value = volume;
        entrada.connect(this.listener.getInput());
      }
      this.contagem[nome] = (this.contagem[nome] || 0) + 1;
      const fonte = {
        nome, entrada, t0: ctx.currentTime + 0.005, audio, suporte, parado: false,
        parar: (fade = 0.15) => {
          if (fonte.parado) return;
          fonte.parado = true;
          const t = ctx.currentTime;
          entrada.gain.cancelScheduledValues(t);
          entrada.gain.setValueAtTime(entrada.gain.value, t);
          entrada.gain.linearRampToValueAtTime(0, t + fade);
          setTimeout(() => this.liberarFonte(fonte), (fade + 0.05) * 1000);
        }
      };
      if (audio) entrada.gain.value = 1;
      this.ativos.add(fonte);
      return fonte;
    },

    liberarFonte(fonte) {
      this.ativos.delete(fonte);
      for (const no of fonte.nos || []) {
        try { no.stop?.(); } catch (e) { /* já parado */ }
        no.disconnect();
      }
      // Desliga os nós diretamente: o disconnect() do THREE.Audio falha se a entrada já saiu.
      fonte.entrada.disconnect();
      if (fonte.audio) {
        fonte.audio.panner.disconnect();
        fonte.audio.gain.disconnect();
        fonte.audio.parent?.remove(fonte.audio);
      }
      fonte.suporte?.parent?.remove(fonte.suporte);
    },

    /** Som curto: a receita recebe (sintese, fonte) e devolve a duração em segundos. */
    tocar(nome, receita, opcoes = {}) {
      const fonte = this.fonte(nome, opcoes);
      if (!fonte) return null;
      fonte.nos = [];
      const duracao = receita(this.sintese(fonte), fonte);
      setTimeout(() => {
        if (!fonte.parado) {
          fonte.parado = true;
          this.liberarFonte(fonte);
        }
      }, (duracao + 0.25) * 1000);
      return fonte;
    },

    /** Som contínuo: a receita monta o loop; o retorno tem parar(fade) e ajustar(parametros). */
    loop(nome, receita, opcoes = {}) {
      const fonte = this.fonte(nome, opcoes);
      if (!fonte) return null;
      fonte.nos = [];
      const ataque = opcoes.ataque ?? 0.2;
      const g = fonte.entrada.gain;
      const alvo = g.value;
      g.setValueAtTime(0, fonte.t0);
      g.linearRampToValueAtTime(alvo, fonte.t0 + ataque);
      fonte.ajustar = receita(this.sintese(fonte), fonte) || (() => {});
      return fonte;
    },

    /** Buffer mono gerado uma vez por nome: gerador(i, t, sr) devolve a amostra. */
    buffer(nome, duracao, gerador) {
      if (this.buffers.has(nome)) return this.buffers.get(nome);
      const sr = this.ctx.sampleRate;
      const buffer = this.ctx.createBuffer(1, Math.round(duracao * sr), sr);
      const dados = buffer.getChannelData(0);
      for (let i = 0; i < dados.length; i++) dados[i] = gerador(i, i / sr, sr);
      // Normaliza o pico em 0,9 para manter os volumes comparáveis entre receitas.
      let pico = 0;
      for (const v of dados) pico = Math.max(pico, Math.abs(v));
      if (pico > 0) for (let i = 0; i < dados.length; i++) dados[i] *= 0.9 / pico;
      this.buffers.set(nome, buffer);
      return buffer;
    },

    // Blocos de síntese ligados a uma fonte; os nós criados ficam em fonte.nos para a limpeza.
    sintese(fonte) {
      const ctx = this.ctx;
      const sistema = this;
      const t0 = fonte.t0;
      const registrar = no => (fonte.nos.push(no), no);
      const ruido = () => sistema.buffer('ruido-branco', 2, () => Math.random() * 2 - 1);

      // Envelope de ganho: ataque linear e queda exponencial até `dur`.
      function envelope(inicio, dur, pico = 1, ataque = 0.005) {
        const g = registrar(ctx.createGain());
        g.gain.setValueAtTime(0.0001, inicio);
        g.gain.linearRampToValueAtTime(pico, inicio + ataque);
        g.gain.exponentialRampToValueAtTime(0.0001, inicio + Math.max(dur, ataque + 0.01));
        return g;
      }

      function filtro(tipo, freq, q = 1, freqFim = null, inicio = t0, dur = 0) {
        const f = registrar(ctx.createBiquadFilter());
        f.type = tipo;
        f.Q.value = q;
        f.frequency.setValueAtTime(freq, inicio);
        if (freqFim) f.frequency.exponentialRampToValueAtTime(freqFim, inicio + dur);
        return f;
      }

      // Liga uma cadeia de nós em série e a última à saída (entrada da fonte, por padrão).
      function cadeia(...nos) {
        for (let i = 0; i < nos.length - 1; i++) nos[i].connect(nos[i + 1]);
        nos[nos.length - 1].connect(fonte.entrada);
        return nos[0];
      }

      return {
        ctx, t0, fonte, envelope, filtro, cadeia, buffer: sistema.buffer.bind(sistema),

        /** Tom: forma, freq (e freqFim), ganho, ataque, com início relativo a t0. */
        tom({forma = 'sine', freq, freqFim, dur, ganho = 0.5, ataque = 0.005, atraso = 0, filtrar = null, destino = null}) {
          const inicio = t0 + atraso;
          const osc = registrar(ctx.createOscillator());
          osc.type = forma;
          osc.frequency.setValueAtTime(freq, inicio);
          if (freqFim) osc.frequency.exponentialRampToValueAtTime(freqFim, inicio + dur);
          const env = envelope(inicio, dur, ganho, ataque);
          if (filtrar) {
            osc.connect(filtrar);
            filtrar.connect(env);
          } else {
            osc.connect(env);
          }
          env.connect(destino || fonte.entrada);
          osc.start(inicio);
          osc.stop(inicio + dur + 0.05);
          return osc;
        },

        /** Rajada de ruído filtrado (tipo, freq, freqFim, q), com envelope. */
        ruido({tipo = 'bandpass', freq = 1000, freqFim, q = 1, dur, ganho = 0.5, ataque = 0.005, atraso = 0, destino = null}) {
          const inicio = t0 + atraso;
          const src = registrar(ctx.createBufferSource());
          src.buffer = ruido();
          src.loop = true;
          const f = filtro(tipo, freq, q, freqFim, inicio, dur);
          const env = envelope(inicio, dur, ganho, ataque);
          src.connect(f);
          f.connect(env);
          env.connect(destino || fonte.entrada);
          src.start(inicio, Math.random() * 1.5);
          src.stop(inicio + dur + 0.05);
          return src;
        },

        /** Fonte contínua de um buffer em loop, com início aleatório. */
        tocarBuffer(buffer, {taxa = 1, destino = null, loop = true} = {}) {
          const src = registrar(ctx.createBufferSource());
          src.buffer = buffer;
          src.loop = loop;
          src.playbackRate.value = taxa;
          src.connect(destino || fonte.entrada);
          src.start(t0, loop ? Math.random() * buffer.duration : 0);
          return src;
        },

        ruidoContinuo() {
          const src = registrar(ctx.createBufferSource());
          src.buffer = ruido();
          src.loop = true;
          src.start(t0, Math.random() * 1.5);
          return src;
        },

        oscilador(forma, freq) {
          const osc = registrar(ctx.createOscillator());
          osc.type = forma;
          osc.frequency.value = freq;
          osc.start(t0);
          return osc;
        },

        ganho(valor) {
          const g = registrar(ctx.createGain());
          g.gain.value = valor;
          return g;
        }
      };
    }
  });
})();
