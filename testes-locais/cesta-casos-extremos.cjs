// Exercita os componentes da cena no Chrome com deltas reproduzíveis e mede a folga da esfera.
const assert = require('node:assert/strict');
const { comNavegador } = require('./ambiente.cjs');

comNavegador(async (browser, url) => {
  const page = await browser.newPage();
  await page.goto(url);
  await page.waitForFunction(() => {
    const cesta = document.querySelector('#minigame-cesta')?.components['minigame-cesta'];
    return document.querySelector('a-scene')?.renderStarted &&
      cesta?.colisorRegistrado && cesta.usandoModeloCesta && cesta.usandoModeloBola;
  });

  const resultado = await page.evaluate(() => {
    const scene = document.querySelector('a-scene');
    const cesta = document.querySelector('#minigame-cesta').components['minigame-cesta'];
    const bola = document.querySelector('#bola-cesta').components['objeto-lancavel'];
    const { tabela, aro, poste } = cesta.colisores;
    const vetor = (x, y, z) => new THREE.Vector3(x, y, z);
    const objeto = cesta.cestaEl.object3D;
    objeto.updateWorldMatrix(true, false);
    const mundo = objeto.matrixWorld.clone();
    const local = mundo.clone().invert();
    const rotacao = objeto.getWorldQuaternion(new THREE.Quaternion());
    const raio = bola.colisao;
    const alturaCentro = bola.altura / 2;
    const tolerancia = 0.001;
    const margemChegada = 0.06 + tolerancia;
    const caixote = Array.from(scene.querySelectorAll('.objeto-lancavel'), el => el.components['objeto-lancavel'])
      .find(obj => obj?.tipo === 'caixote' && obj.el.object3D.position.distanceTo(vetor(-2.6, 0, -3)) < tolerancia);
    if (!caixote) throw new Error('Caixote do pátio ausente.');
    const baseCaixote = caixote.el.object3D.getWorldPosition(vetor());
    const formas = {
      tabela: p => tabela.distanceToPoint(p) - raio,
      aro: p => Math.hypot(Math.hypot(p.x - aro.x, p.z - aro.z) - aro.raioToro, p.y - aro.y) -
        aro.raioTubo - raio,
      poste: p => Math.hypot(
        Math.max(0, Math.hypot(p.x - poste.x, p.z - poste.z) - poste.raio),
        Math.max(0, -p.y, p.y - poste.topo)
      ) - raio,
    };

    const arred = n => +n.toFixed(5);
    const coords = p => p.toArray().map(arred);
    let agora = 10000;
    const relogioOriginal = performance.now;
    let quadro, subpasso, amostras, chegada, pontos, retornos;
    const observar = (p, v, dt, modo) => {
      const centro = vetor(p.x, p.y + alturaCentro, p.z);
      const c = centro.clone().applyMatrix4(local);
      const folgas = Object.fromEntries(Object.entries(formas).map(([nome, medir]) => [nome, medir(c)]));
      amostras.push({ quadro, subpasso: dt ? ++subpasso : null, centro, velocidade: v.clone(), modo, folgas });
    };
    const registrarPonto = () => pontos.push(quadro);
    const registrarChegada = e => {
      if (e.target !== bola.el) return;
      chegada = { quadro, subpasso: subpasso || null, centro: bola.centro(), velocidade: bola.velocidade.clone() };
    };
    const registrarRetorno = () => retornos.push(quadro);
    function preparar(inicio) {
      cesta.resetarBola();
      const centro = inicio.clone().applyMatrix4(mundo);
      bola.el.object3D.position.copy(centro).y -= alturaCentro;
      // Mantém a posição anterior coerente com a posição inicial de cada cenário.
      cesta.anteriorBola.copy(centro);
      agora += 2000;
      quadro = subpasso = 0;
      amostras = [];
      chegada = null;
      pontos = [];
      retornos = [];
    }

    function simular(ms, segundos, parar = () => false) {
      observar(bola.el.object3D.position, bola.velocidade, 0, bola.estado);
      const quadros = Math.ceil(segundos * 1000 / ms);
      for (quadro = 1; quadro <= quadros; quadro++) {
        agora += ms;
        subpasso = 0;
        bola.tick(agora, ms);
        cesta.tick(agora, ms);
        observar(bola.el.object3D.position, bola.velocidade, 0, bola.estado);
        if (parar()) break;
      }
    }

    function descrever(a) {
      return { quadro: a.quadro, subpasso: a.subpasso, pos: coords(a.centro), vel: coords(a.velocidade) };
    }

    const falhas = [];
    const contatos = {};
    const fim = () => amostras.at(-1);
    function verificarFolgas(caso) {
      for (const nome of Object.keys(formas)) {
        const pior = amostras.reduce((a, b) => b.folgas[nome] < a.folgas[nome] ? b : a);
        if (pior.folgas[nome] < -tolerancia) {
          falhas.push({ ...caso, falha: 'interpenetração', objeto: nome, ...descrever(pior),
            profundidade: arred(-pior.folgas[nome]) });
        }
      }
      if (retornos.length) falhas.push({ ...caso, falha: 'retorno da bola', quadros: retornos, ...descrever(fim()) });
    }

    function verificarRebote(nome) {
      return amostras.find((a, i) => {
        if (!i || a.subpasso === null || Math.abs(a.folgas[nome]) > tolerancia) return false;
        return a.velocidade.distanceTo(amostras[i - 1].velocidade) > 0.65;
      });
    }

    function verificarChegada(caso, destino) {
      if (!chegada) {
        falhas.push({ ...caso, falha: 'bola não chegou à mão', ...descrever(fim()),
          falta: arred(fim().centro.distanceTo(destino)) });
        return null;
      }
      const falta = chegada.centro.distanceTo(destino);
      if (falta > margemChegada) {
        falhas.push({ ...caso, falha: 'objeto-chegou antes do destino', ...descrever(chegada), falta: arred(falta) });
      }
      return { ...descrever(chegada), falta: arred(falta) };
    }

    function arremessar(velocidade) {
      bola.arremessar(velocidade.clone().applyQuaternion(rotacao), { conjuracao: 'completa' });
    }

    // Observa após o colisor real, inclusive nos subpassos entre dois quadros.
    amostras = pontos = retornos = [];
    bola.adicionarColisor(observar);
    scene.addEventListener('cesta-marcada', registrarPonto);
    scene.addEventListener('objeto-chegou', registrarChegada);
    scene.addEventListener('cesta-bola-retornou', registrarRetorno);
    performance.now = () => agora;
    try {
      const graus = THREE.MathUtils.degToRad;
      const perfis = [
        [0, 0, 3, 72], [-12, 12, 4, 60], [20, -15, 5, 30], [-25, -8, 6, 72],
        [35, 17, 7, 60], [-32, 2, 8, 20], [10, -28, 9, 72], [-18, 29, 10, 30],
        [42, -12, 11, 60], [-42, 19, 12, 20], [24, -4, 14, 30], [0, 0, 15, 20],
      ];
      const alvoTabela = tabela.getCenter(vetor());
      alvoTabela.z = tabela.max.z;
      for (const nome of Object.keys(formas)) {
        contatos[nome] = 0;
        for (const [guinada, inclinacao, rapidez, hz] of perfis) {
          const angulo = graus(guinada);
          const elevacao = graus(inclinacao);
          const direcao = vetor(Math.sin(angulo) * Math.cos(elevacao), Math.sin(elevacao),
            -Math.cos(angulo) * Math.cos(elevacao));
          const alvo = nome === 'tabela' ? alvoTabela.clone() :
            nome === 'aro' ? vetor(aro.x, aro.y, aro.z + aro.raioToro) : vetor(poste.x, 1.2, poste.z + poste.raio);
          const distancia = 0.85;
          if (nome === 'tabela' && inclinacao > 20) alvo.y += 0.16;
          const inicio = alvo.clone().addScaledVector(direcao, -distancia);
          inicio.y += 0.5 * 9.81 * (distancia / rapidez) ** 2;
          preparar(inicio);
          arremessar(direcao.multiplyScalar(rapidez));
          const caso = { caso: 'arremesso', alvo: nome, guinada, inclinacao, rapidez, hz,
            inicio: descrever({ quadro: 0, centro: bola.centro(), velocidade: bola.velocidade }) };
          simular(1000 / hz, 0.55);
          verificarFolgas(caso);
          const rebote = verificarRebote(nome);
          if (rebote) contatos[nome]++;
          else falhas.push({ ...caso, falha: 'rebote no alvo ausente', ...descrever(fim()) });
        }
      }

      // Arremesso de tabela com contato posterior no anel e passagem pelo interior.
      const inicioBanco = vetor(0, aro.y + 0.28, tabela.max.z + 0.65);
      const velocidadeBanco = vetor(0, 1.65, -2.6);
      preparar(inicioBanco);
      arremessar(velocidadeBanco);
      simular(1000 / 72, 1.5);
      const banco = { caso: 'tabela → aro → cesta', inicio: coords(inicioBanco.clone().applyMatrix4(mundo)),
        velocidadeInicial: coords(velocidadeBanco.clone().applyQuaternion(rotacao)) };
      verificarFolgas(banco);
      const t = verificarRebote('tabela');
      const a = verificarRebote('aro');
      Object.assign(banco, { rebateTabela: t && descrever(t), rebateAro: a && descrever(a), pontos });
      if (!t || !a || a.quadro <= t.quadro || pontos.length !== 1 || pontos[0] < a.quadro) {
        falhas.push({ ...banco, falha: 'sequência incompleta', ...descrever(fim()) });
      }

      // A bola começa apoiada, sem velocidade, e fica sob ação da gravidade por mais de dois cooldowns.
      preparar(vetor(aro.x, aro.y + aro.raioTubo + raio, aro.z + aro.raioToro));
      arremessar(vetor(0, 0, 0));
      simular(1000 / 72, 3);
      const apoio = { caso: 'bola apoiada no aro', pontos,
        desvio: arred(Math.max(...amostras.map(a => a.centro.distanceTo(amostras[0].centro)))) };
      verificarFolgas(apoio);
      if (pontos.length || apoio.desvio > tolerancia) {
        falhas.push({ ...apoio, falha: 'apoio instável ou pontuação indevida', ...descrever(fim()) });
      }

      preparar(vetor(3, alturaCentro, 3));
      const posicaoInicial = bola.centro();
      const orientacaoInicial = cesta.modeloBolaEl.object3D.quaternion.clone();
      arremessar(vetor(2.2, 0, 0.3));
      simular(1000 / 72, 7);
      const parado = amostras.find(a => a.quadro && a.velocidade.lengthSq() === 0);
      const ruim = amostras.find(a => Math.abs(a.centro.y - alturaCentro) > tolerancia ||
        (parado && a.quadro > parado.quadro + 1 && a.centro.distanceTo(parado.centro) > tolerancia));
      const deslocamento = fim().centro.distanceTo(posicaoInicial);
      const giro = orientacaoInicial.angleTo(cesta.modeloBolaEl.object3D.quaternion);
      const rolamento = { quadroParada: parado?.quadro, deslocamento: arred(deslocamento), giro: arred(giro) };
      if (ruim || !parado || !bola.parado || deslocamento < 0.5 || giro < 0.1) {
        falhas.push({ caso: 'rolamento', falha: 'repouso, altura ou rotação inesperados',
          ...rolamento, ...descrever(ruim ?? fim()) });
      }

      const puxadas = [];
      for (const [atras, frente, x, yDestino, tipo, hz] of [
        [0.25, 0.9, 0.05, 1.25, 'simples', 72],
        [0.55, 1.7, -0.28, 1.5, 'completa', 60],
        [1.15, 3.0, 0.18, 1.6, 'simples', 30],
        [1.55, 5.0, -0.06, 1.65, 'completa', 20],
        [0.65, 1.1, 0, 2.15, 'simples', 72],
        [0.65, 1.1, 0, 1.95, 'completa', 30],
      ]) {
        const inicio = vetor(x, alvoTabela.y, tabela.min.z - atras);
        const destino = vetor(x, yDestino, tabela.max.z + frente);
        const linhaDireta = new THREE.Ray(inicio, destino.clone().sub(inicio).normalize());
        if (!linhaDireta.intersectsBox(tabela)) throw new Error('O percurso direto do Accio deve cruzar a tabela.');
        preparar(inicio);
        bola.puxar(destino.clone().applyMatrix4(mundo), { conjuracao: tipo });
        const caso = { caso: 'Accio', hz, tipo, rapidez: bola.velocidadePuxada,
          distancia: arred(inicio.distanceTo(destino)), inicio: coords(inicio.clone().applyMatrix4(mundo)),
          destino: coords(destino.clone().applyMatrix4(mundo)) };
        const destinoMundo = destino.clone().applyMatrix4(mundo);
        simular(1000 / hz, 4, () => chegada !== null);
        verificarFolgas(caso);
        puxadas.push({ ...caso, chegada: verificarChegada(caso, destinoMundo) });
      }

      // Destino do outro lado da tabela, a menos de um quadro de avanço direto.
      const inicioCurto = vetor(-5.65, 2.47, -9.412);
      const destinoCurto = vetor(-5.65, 2.47, -9.746);
      preparar(inicioCurto.clone().applyMatrix4(local));
      bola.puxar(destinoCurto, { conjuracao: 'completa' });
      const casoCurto = { caso: 'Accio curto com tabela no caminho', hz: 20, rapidez: bola.velocidadePuxada,
        inicio: coords(inicioCurto), destino: coords(destinoCurto) };
      simular(50, 4, () => chegada !== null);
      verificarFolgas(casoCurto);
      puxadas.push({ ...casoCurto, chegada: verificarChegada(casoCurto, destinoCurto) });

      // O destino fica no colisor do caixote. A flutuação também é testada a partir do mesmo lado.
      const inicioCaixote = vetor(-2.6, 0.24, -2.63);
      const destinoCaixote = vetor(-2.6, 0.24, -2.96);
      const alcance = raio + caixote.colisao;
      const folgaCaixote = ({ centro }) => {
        const baseBola = centro.y - alturaCentro;
        if (baseBola >= baseCaixote.y + caixote.altura || baseBola + bola.altura <= baseCaixote.y) return Infinity;
        return Math.hypot(centro.x - baseCaixote.x, centro.z - baseCaixote.z) - alcance;
      };
      const caixoteResultados = [];
      function verificarSoltura(caso, alturaApoio) {
        const solta = amostras.find(a => a.modo === 'livre' && a.subpasso === null);
        const tempoSoltura = solta ? arred(solta.quadro / caso.hz) : null;
        const queda = solta ? solta.centro.y - fim().centro.y : 0;
        const repouso = Math.abs(fim().centro.y - alturaApoio) <= 0.005 && fim().velocidade.length() <= 0.1;
        if (!solta || tempoSoltura > 2 + 1 / caso.hz + tolerancia || fim().modo !== 'livre' ||
          queda < 0.05 || !repouso) {
          falhas.push({ ...caso, falha: 'puxada bloqueada não liberou a bola para cair no prazo',
            tempoSoltura, estado: fim().modo, alturaApoio: arred(alturaApoio), ...descrever(fim()) });
        }
        return { tempoSoltura, queda: arred(queda), alturaFinal: arred(fim().centro.y), repouso };
      }

      for (const fase of ['puxada', 'flutuação']) {
        preparar(inicioCaixote.clone().applyMatrix4(local));
        bola.puxar(destinoCaixote, { conjuracao: 'completa' });
        if (fase === 'flutuação') bola.flutuarAte = agora + 6000;
        simular(50, 4);
        const pior = amostras.reduce((a, b) => folgaCaixote(b) < folgaCaixote(a) ? b : a);
        const folga = folgaCaixote(pior);
        const caso = { caso: `Accio com destino dentro do caixote (${fase})`, hz: 20,
          rapidez: bola.velocidadePuxada, inicio: coords(inicioCaixote), destino: coords(destinoCaixote) };
        if (chegada) {
          falhas.push({ ...caso, falha: 'objeto-chegou com destino obstruído', ...descrever(chegada),
            falta: arred(chegada.centro.distanceTo(destinoCaixote)) });
        }
        if (folga < -tolerancia) {
          falhas.push({ ...caso, falha: 'interpenetração', objeto: 'caixote', ...descrever(pior),
            profundidade: arred(-folga) });
        }
        const recuperacao = fase === 'puxada' ? verificarSoltura(caso, alturaCentro) : {};
        caixoteResultados.push({ fase, chegou: Boolean(chegada), folgaMinima: arred(folga), ...recuperacao });
      }

      const inicioPoste = vetor(-5.5, 1.25, -9.08);
      const destinoPoste = vetor(-6, 1.25, -9.68);
      preparar(inicioPoste.clone().applyMatrix4(local));
      bola.puxar(destinoPoste, { conjuracao: 'completa' });
      const casoPoste = { caso: 'Accio com destino dentro do poste', hz: 72, rapidez: bola.velocidadePuxada,
        inicio: coords(inicioPoste), destino: coords(destinoPoste) };
      simular(1000 / casoPoste.hz, 4);
      verificarFolgas(casoPoste);
      if (chegada) {
        falhas.push({ ...casoPoste, falha: 'objeto-chegou com destino obstruído', ...descrever(chegada),
          falta: arred(chegada.centro.distanceTo(destinoPoste)) });
      }
      // O rebordo da base do poste sustenta a bola acima do piso.
      const alturaBase = vetor(0, cesta.colisores.basePoste.topo, 0).applyMatrix4(mundo).y;
      const posteBloqueado = { ...casoPoste, chegou: Boolean(chegada),
        ...verificarSoltura(casoPoste, alturaBase + alturaCentro) };

      return { arremessos: perfis.length * 3, contatos, banco, apoio, rolamento, puxadas,
        caixoteResultados, posteBloqueado, falhas };
    } finally {
      performance.now = relogioOriginal;
      bola.removerColisor(observar);
      scene.removeEventListener('cesta-marcada', registrarPonto);
      scene.removeEventListener('objeto-chegou', registrarChegada);
      scene.removeEventListener('cesta-bola-retornou', registrarRetorno);
      cesta.resetarBola();
    }
  });

  console.log(JSON.stringify(resultado, null, 2));
  assert.equal(resultado.falhas.length, 0, 'casos extremos com falha');
}).catch(erro => {
  console.error(erro);
  process.exitCode = 1;
});
