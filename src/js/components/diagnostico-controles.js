/* global AFRAME, THREE */
// Painel de diagnóstico dos controles, para os ensaios no Quest.
//
// Mostra, para cada controle físico, o perfil WebXR, o mapeamento, todos os botões (índice,
// pressionado, tocado e valor) e todos os eixos, com destaque para o que está em uso. Embaixo,
// registra os últimos eventos: bordas de qualquer botão, eventos de entrada-controles e
// mudanças de visibilidade da sessão (o ☰ pode pausar a sessão em vez de chegar como botão).
//
// O painel fica preso à cabeça, abaixo do centro da visão. Liga e desliga pelo botão
// "Diagnóstico" na aba Controles do painel, pelo parâmetro ?diagnostico na URL ou por
// `diagnostico-controles="ativo: true"` na a-scene.
(() => {
  const TEX = {w: 1024, h: 640};
  const LARGURA = 0.56;
  const INTERVALO = 80;  // ms entre redesenhos
  const MAX_EVENTOS = 8;
  const EVENTOS_CENA = ['controle-menu', 'controle-dash', 'protego-inicio', 'protego-fim', 'corrida',
    'corrida-estado', 'dash-inicio', 'dash-fim', 'dash-recusado'];
  const ROTULOS = ['gatilho', 'grip', 'touchpad', 'analógico', 'X/A', 'Y/B', 'thumbrest', '☰?'];

  AFRAME.registerComponent('diagnostico-controles', {
    schema: {
      ativo: {default: false}
    },

    init() {
      this.canvas = null;
      this.ctx = null;
      this.textura = null;
      this.mesh = null;
      this.eventos = [];
      this.anterior = {left: [], right: []};
      this.ultimoDesenho = 0;
      this.ouvintes = EVENTOS_CENA.map(nome => [nome, event => this.registrar(nome, event.detail)]);
      this.onVisibilidade = event => this.registrar('sessão', {estado: event.session?.visibilityState});
      this.onEnterVR = () => {
        this.sessao = this.el.sceneEl.renderer.xr.getSession();
        this.sessao?.addEventListener('visibilitychange', this.onVisibilidade);
      };
      this.porUrl = /[?&]diagnostico\b/.test(window.location.search);
    },

    garantirPainel() {
      if (this.mesh) return;
      this.canvas = document.createElement('canvas');
      this.canvas.width = TEX.w;
      this.canvas.height = TEX.h;
      this.ctx = this.canvas.getContext('2d');
      this.textura = new THREE.CanvasTexture(this.canvas);
      this.textura.colorSpace = THREE.SRGBColorSpace;
      this.textura.generateMipmaps = false;
      this.textura.minFilter = THREE.LinearFilter;
      this.mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(LARGURA, LARGURA * TEX.h / TEX.w),
        new THREE.MeshBasicMaterial({map: this.textura, transparent: true, depthTest: false, fog: false})
      );
      this.mesh.name = 'diagnostico-controles';
      this.mesh.position.set(0, -0.3, -0.85);
      this.mesh.rotation.x = -0.3;
      this.mesh.renderOrder = 9000;
      this.mesh.visible = false;
      const head = this.el.sceneEl.querySelector('#head');
      if (head) head.object3D.add(this.mesh);
    },

    play() {
      if (this.porUrl) {
        this.porUrl = false;
        this.el.setAttribute('diagnostico-controles', 'ativo', true);
      }
      if (this.data.ativo) {
        this.garantirPainel();
        this.mesh.visible = true;
      }
      for (const [nome, fn] of this.ouvintes) this.el.sceneEl.addEventListener(nome, fn);
      this.el.sceneEl.addEventListener('enter-vr', this.onEnterVR);
    },

    pause() {
      for (const [nome, fn] of this.ouvintes) this.el.sceneEl.removeEventListener(nome, fn);
      this.el.sceneEl.removeEventListener('enter-vr', this.onEnterVR);
      this.sessao?.removeEventListener('visibilitychange', this.onVisibilidade);
    },

    remove() {
      if (!this.mesh) return;
      this.mesh.parent?.remove(this.mesh);
      this.mesh.geometry.dispose();
      this.mesh.material.dispose();
      this.textura.dispose();
      this.mesh = null;
    },

    update() {
      if (this.data.ativo) this.garantirPainel();
      if (this.mesh) this.mesh.visible = this.data.ativo;
    },

    alternar() {
      this.el.setAttribute('diagnostico-controles', 'ativo', !this.data.ativo);
      this.el.sceneEl.querySelector('#vr-menu')?.components['menu-painel']?.invalidar();
    },

    registrar(nome, detalhe) {
      let texto = nome;
      if (detalhe && typeof detalhe === 'object') {
        const partes = Object.entries(detalhe).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) =>
          `${k}: ${typeof v === 'object' ? Object.values(v).map(n => Number(n).toFixed(2)).join(' ') :
            typeof v === 'number' ? v.toFixed(2) : v}`);
        if (partes.length) texto += ` · ${partes.join(' · ')}`;
      }
      this.eventos.unshift({texto, instante: performance.now()});
      this.eventos.length = Math.min(this.eventos.length, MAX_EVENTOS);
    },

    fontes() {
      const xr = this.el.sceneEl.renderer?.xr;
      if (!xr?.isPresenting) return [];
      return Array.from(xr.getSession()?.inputSources ?? []).filter(input => input.gamepad && !input.hand);
    },

    tick(time) {
      const fontes = this.fontes();
      // As bordas são registradas mesmo com o painel desligado, para o histórico ficar completo.
      for (const fonte of fontes) {
        const lado = fonte.handedness;
        const antes = this.anterior[lado] ?? [];
        fonte.gamepad.buttons.forEach((b, i) => {
          if (b.pressed && !antes[i]) this.registrar(`botão ${i} (${ROTULOS[i] ?? '?'}) ${lado === 'left' ? 'esq.' : 'dir.'}`);
        });
        this.anterior[lado] = Array.from(fonte.gamepad.buttons, b => b.pressed);
      }
      if (!this.data.ativo || time - this.ultimoDesenho < INTERVALO) return;
      this.ultimoDesenho = time;
      this.desenhar(fontes);
    },

    desenhar(fontes) {
      const ctx = this.ctx;
      ctx.clearRect(0, 0, TEX.w, TEX.h);
      ctx.fillStyle = 'rgba(16, 28, 27, 0.92)';
      ctx.beginPath();
      ctx.roundRect(0, 0, TEX.w, TEX.h, 24);
      ctx.fill();
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#efbf71';
      ctx.font = '700 30px "Segoe UI", Arial, sans-serif';
      const sessao = this.el.sceneEl.renderer?.xr?.getSession?.();
      ctx.fillText(`Diagnóstico dos controles · sessão: ${sessao?.visibilityState ?? 'fora do VR'}`, 24, 18);

      const colunas = ['left', 'right'];
      colunas.forEach((lado, c) => {
        const x = 24 + c * 500;
        const fonte = fontes.find(f => f.handedness === lado);
        ctx.fillStyle = '#f6edd7';
        ctx.font = '700 24px "Segoe UI", Arial, sans-serif';
        ctx.fillText(lado === 'left' ? 'Esquerdo' : 'Direito', x, 62);
        if (!fonte) {
          ctx.font = '22px "Segoe UI", Arial, sans-serif';
          ctx.fillStyle = '#9a8664';
          ctx.fillText('sem controle', x, 96);
          return;
        }
        const gp = fonte.gamepad;
        ctx.font = '18px "Segoe UI", Arial, sans-serif';
        ctx.fillStyle = '#b9ad94';
        ctx.fillText(`${fonte.profiles?.[0] ?? '?'} · ${gp.mapping || 'sem mapping'} · ${gp.buttons.length} botões`,
          x + 120, 66);
        gp.buttons.forEach((b, i) => {
          const y = 96 + i * 30;
          const ativo = b.pressed || b.value > 0.05;
          ctx.fillStyle = b.pressed ? '#2f8f5b' : b.touched ? '#5b6b4a' : '#2a3a38';
          ctx.fillRect(x, y, 22, 22);
          ctx.fillStyle = ativo ? '#ffffff' : '#9a8664';
          ctx.font = `${ativo ? 700 : 400} 20px "Segoe UI", Arial, sans-serif`;
          ctx.fillText(`b${i} ${ROTULOS[i] ?? ''}  ${b.pressed ? 'APERTADO' : b.touched ? 'tocado' : ''}  ${b.value.toFixed(2)}`,
            x + 32, y);
        });
        const yEixos = 96 + Math.max(gp.buttons.length, 7) * 30 + 6;
        ctx.font = '20px "Segoe UI", Arial, sans-serif';
        ctx.fillStyle = gp.axes.some(v => Math.abs(v) > 0.1) ? '#ffffff' : '#9a8664';
        ctx.fillText(`eixos: ${Array.from(gp.axes, v => v.toFixed(2)).join('  ')}`, x, yEixos);
      });

      ctx.font = '19px "Segoe UI", Arial, sans-serif';
      const agora = performance.now();
      this.eventos.forEach((e, i) => {
        const y = TEX.h - 30 - i * 24;
        ctx.fillStyle = i === 0 ? '#efbf71' : '#b9ad94';
        ctx.fillText(`${((agora - e.instante) / 1000).toFixed(1)} s  ${e.texto}`, 24, y);
      });
      this.textura.needsUpdate = true;
    }
  });
})();
