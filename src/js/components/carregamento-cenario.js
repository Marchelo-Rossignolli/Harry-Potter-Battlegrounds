AFRAME.registerComponent('carregamento-cenario', {
  init() {
    this.status = document.getElementById('scene-loading');
    this.models = Array.from(this.el.querySelectorAll('[gltf-model]'));
    this.updateReady = this.updateReady.bind(this);
    this.showError = event => {
      if (event?.target && !this.models.includes(event.target)) return;
      const nome = event?.target?.id || event?.target?.getAttribute?.('gltf-model') || '';
      this.status.textContent = nome
        ? `Falha ao carregar o cenário (${nome}). Recarregue a página.`
        : 'Falha ao carregar o cenário. Recarregue a página.';
    };
    this.el.addEventListener('model-loaded', this.updateReady);
    this.el.addEventListener('model-error', this.showError);
    this.updateReady();
  },

  remove() {
    this.el.removeEventListener('model-loaded', this.updateReady);
    this.el.removeEventListener('model-error', this.showError);
  },

  updateReady() {
    const carregados = this.models.filter(model => model.getObject3D('mesh')).length;
    const total = this.models.length;
    if (carregados < total) {
      if (total > 0) this.status.textContent = `Carregando o cenário… (${carregados}/${total})`;
      return;
    }
    this.status.hidden = true;
    this.el.setAttribute('xr-mode-ui', 'enabled', true);
  }
});
