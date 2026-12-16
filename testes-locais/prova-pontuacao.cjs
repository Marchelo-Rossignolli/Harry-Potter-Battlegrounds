const assert = require('node:assert/strict');
const {EventEmitter, once} = require('node:events');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {test} = require('node:test');

test('contagem, voz tardia, parcelas e classificação no placar local', async () => {
  const eventos = new EventEmitter();
  const cena = {
    addEventListener: eventos.on.bind(eventos),
    removeEventListener: eventos.off.bind(eventos),
    emit: (nome, detail = {}) => eventos.emit(nome, {detail})
  };
  const dados = new Map();
  let segundos = 0;
  let componente;
  const window = {};
  const contexto = vm.createContext({
    window, performance: {now: () => segundos * 1000},
    localStorage: {getItem: k => dados.get(k), setItem: (k, v) => dados.set(k, v)},
    AFRAME: {registerComponent(nome, definicao) { componente = Object.assign({el: cena}, definicao); }}
  });
  for (const arquivo of ['placar-armazenamento', 'pontuacao-prova']) {
    vm.runInContext(readFileSync(path.join(__dirname, '../src/js/components', arquivo + '.js'), 'utf8'), contexto);
  }
  componente.init();
  componente.play();
  const resultados = [];
  eventos.on('prova-pontuacao', e => resultados.push(e.detail));
  const tentativa = (rodada, disparo, resultado) => cena.emit('prova-tentativa', {rodada, disparo, resultado});
  cena.emit('prova-iniciada');
  cena.emit('prova-rodada-iniciada', {rodada: 1});
  segundos = 1;
  tentativa(1, 'erro', 'erro-mira');
  segundos = 2;
  tentativa(1, 1, 'acerto');
  tentativa(1, '1', 'acerto');
  segundos = 6;
  tentativa(1, 2, 'acerto');
  cena.emit('prova-rodada-concluida', {rodada: 1});
  segundos = 80;
  cena.emit('prova-rodada-iniciada', {rodada: 2});
  segundos = 83;
  tentativa(2, 3, 'acerto');
  cena.emit('prova-rodada-concluida', {rodada: 2});
  segundos = 99;
  cena.emit('prova-concluida');
  assert.equal(resultados[0].pontos, 12600);
  for (let i = 0; i < 2; i++) cena.emit('feitico-conjuracao', {disparo: 1, tipo: 'completa', momento: 'voz'});
  assert.equal(resultados.length, 2);
  const r = resultados[1];
  assert.deepEqual([r.pontos, r.tempoTotal, r.acertos, r.tentativas, r.precisao, r.simples, r.completos],
    [13600, 9, 3, 4, 0.75, 2, 1]);
  assert.deepEqual({...r.parcelas}, {velocidade: 5100, precisao: 7500, completos: 1000});
  assert.deepEqual(Array.from(r.rodadas, x => x.tempo), [6, 3]);
  const placar = window.HPBPlacar;
  for (const [iniciais, pontos, tempo, acertos, completos] of [
    ['ULT', 13599, 5, 8, 8], ['LEN', 13600, 10, 8, 8], ['ERR', 13600, 9, 2, 2],
    ['SIM', 13600, 9, 3, 0], ['RAP', 13600, 8, 1, 0]
  ]) await placar.salvar({iniciais, pontos, tempo, acertos, completos});

  const rejeitado = once(eventos, 'placar-erro');
  cena.emit('placar-iniciais', {iniciais: 'X'});
  assert.match((await rejeitado)[0].detail.mensagem, /iniciais/);
  const salvo = once(eventos, 'placar-salvo');
  cena.emit('placar-iniciais', {iniciais: 'MAG'});
  cena.emit('placar-iniciais', {iniciais: 'MAG'});
  const {registro, posicao, origem, top} = (await salvo)[0].detail;
  assert.deepEqual([registro.pontos, registro.tempo, posicao, origem], [13600, 9, 2, 'local']);
  assert.deepEqual(Array.from(top, x => x.iniciais), ['RAP', 'MAG', 'SIM', 'ERR', 'LEN', 'ULT']);
  cena.emit('prova-cancelada');
  assert.equal(componente.estado().pontos, 0);
  componente.pause();
  assert.equal(eventos.listenerCount('placar-iniciais'), 0);
});
