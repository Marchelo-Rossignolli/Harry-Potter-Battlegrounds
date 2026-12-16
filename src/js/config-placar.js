/**
 * Configuração do placar global (Supabase).
 *
 * Preencha `url` com a Project URL e `chave` com a chave publishable/anon do projeto.
 * Nunca coloque aqui a chave service_role: este arquivo é público no GitHub Pages.
 * Com `url` ou `chave` vazias, o jogo usa só o placar local (localStorage). Em 127.0.0.1/localhost
 * (ensaios), o placar global fica desligado, salvo com `?placar=remoto` na URL.
 * O banco é criado pelo script supabase-placar.sql.
 */
window.HPB_PLACAR_CONFIG = {
  url: 'https://tbvoryypibtffthuabxr.supabase.co',
  chave: 'sb_publishable_wZxcJ2QJk2bGTvtXScDwPA_8AMgGLZD',
  tabela: 'placar',
  tempoLimiteMs: 6000
};
