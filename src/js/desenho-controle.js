/**
 * Desenho vetorial dos controles do Meta Quest em Canvas2D para as páginas de lição do grimório.
 *
 * Inspirado no esquema do pitch (controle em perfil lateral para Gatilho/Grip e vista superior
 * para analógicos, A/B, X/Y e ☰), adaptado à paleta de pergaminho, tinta sépia e latão do
 * grimório, sem texturas externas.
 *
 * Contrato (A5):
 *   window.HPBControleDesenho.desenhar(ctx, caixa, itens, pulso)
 * - `caixa`: {x, y, w, h} nas coordenadas lógicas do canvas do grimório (2048 × 1365).
 * - `itens`: lista [{lado: 'left' | 'right', botao, rotulo, modo: 'perfil' | 'topo'}, ...]
 *   `botao`: 'gatilho' | 'grip' | 'analogico' | 'analogico-clique' | 'a' | 'b' | 'x' | 'y' | 'menu'.
 * - `pulso`: número de 0 a 1 para o realce pulsante do botão em destaque.
 */
(() => {
  const COR = {
    cartao: '#e7d7b2',
    cartaoBorda: '#9b7a4a',
    corpoClaro: '#ebe7dc',
    corpoEscuro: '#c2bba8',
    traco: '#4a3f32',
    inativo: '#6e6456',
    inativoClaro: '#8b806f',
    inativoLetra: '#efe7d4',
    destaque: '#e66400',
    destaqueClaro: '#ffb74d',
    destaqueBorda: '#8c3300',
    destaqueLetra: '#fffaf0',
    etiquetaFundo: '#1a302f',
    etiquetaBorda: '#c99e52',
    etiquetaTexto: '#f8f4e6',
    cabecalho: '#5a4428',
    linha: '#9a4400'
  };
  const SANS = '"Segoe UI", Arial, sans-serif';
  const SERIFA = 'Georgia, "Times New Roman", serif';

  function retanguloArredondado(ctx, x, y, w, h, r) {
    const raio = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + raio, y);
    ctx.arcTo(x + w, y, x + w, y + h, raio);
    ctx.arcTo(x + w, y + h, x, y + h, raio);
    ctx.arcTo(x, y + h, x, y, raio);
    ctx.arcTo(x, y, x + w, y, raio);
    ctx.closePath();
  }

  function gradienteCorpo(ctx, x0, y0, x1, y1) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, COR.corpoClaro);
    g.addColorStop(1, COR.corpoEscuro);
    return g;
  }

  function desenharCabecalho(ctx, cx, y, lado, compacto) {
    const texto = lado === 'left' ? '◀  CONTROLE ESQUERDO' : 'CONTROLE DIREITO  ▶';
    ctx.save();
    ctx.font = `700 ${compacto ? 28 : 36}px ${SANS}`;
    ctx.fillStyle = COR.cabecalho;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(texto, cx, y);
    ctx.restore();
  }

  function desenharEtiqueta(ctx, alvoX, alvoY, pillX, pillY, texto, alinhamento, compacto, pulso, opcoes = {}) {
    ctx.save();
    const {cotovelo = null, pontoRaio = compacto ? 7 : 9} = opcoes;
    const fonte = compacto ? 30 : 36;
    ctx.font = `700 ${fonte}px ${SANS}`;
    const largTexto = ctx.measureText(texto).width;
    const padX = compacto ? 22 : 28;
    const w = Math.max(compacto ? 110 : 132, largTexto + padX * 2);
    const h = compacto ? 54 : 64;
    const x = alinhamento === 'left' ? pillX : alinhamento === 'right' ? pillX - w : pillX - w / 2;
    const y = pillY - h / 2;

    // Linha-guia com ponto no destino (ou na borda do botão com letra).
    const inicioX = alinhamento === 'left' ? x : alinhamento === 'right' ? x + w : pillX;
    const inicioY = alinhamento === 'center' ? (alvoY < pillY ? y : y + h) : pillY;
    ctx.strokeStyle = COR.linha;
    ctx.lineWidth = compacto ? 4 : 5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(inicioX, inicioY);
    if (cotovelo) {
      ctx.lineTo(cotovelo[0], cotovelo[1]);
    } else if (alinhamento !== 'center') {
      const meioX = inicioX + (alvoX - inicioX) * 0.45;
      ctx.lineTo(meioX, inicioY);
    }
    ctx.lineTo(alvoX, alvoY);
    ctx.stroke();

    // Ponto pulsante sobre o destino.
    if (pontoRaio > 0) {
      ctx.fillStyle = COR.destaque;
      ctx.beginPath();
      ctx.arc(alvoX, alvoY, pontoRaio + pulso * 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = COR.destaqueLetra;
      ctx.beginPath();
      ctx.arc(alvoX, alvoY, Math.max(3, pontoRaio * 0.45), 0, Math.PI * 2);
      ctx.fill();
    }

    // Cápsula da legenda.
    retanguloArredondado(ctx, x, y, w, h, h / 2);
    ctx.fillStyle = COR.etiquetaFundo;
    ctx.fill();
    ctx.lineWidth = compacto ? 3 : 4;
    ctx.strokeStyle = COR.etiquetaBorda;
    ctx.stroke();

    ctx.fillStyle = COR.etiquetaTexto;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(texto, x + w / 2, pillY + 1);
    ctx.restore();
  }

  function desenharHalo(ctx, x, y, rx, ry, pulso) {
    ctx.save();
    const fator = 1.18 + pulso * 0.34;
    ctx.fillStyle = `rgba(230, 100, 0, ${(0.22 + pulso * 0.26).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(x, y, rx * fator, ry * fator, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(255, 198, 70, ${(0.55 + pulso * 0.4).toFixed(3)})`;
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.restore();
  }

  // ------------------------------------------------------------------ vista de perfil (Gatilho / Grip)

  function desenharPerfil(ctx, box, lado, itens, pulso, compacto) {
    const dir = lado === 'left' ? -1 : 1;
    const ativos = new Set(itens.map(i => i.botao));
    const escala = Math.min(box.w / 510, (box.h - 68) / 315);
    // Desloca o controle ligeiramente para o lado oposto da frente para abrir espaço às legendas.
    const cx = box.x + box.w * (dir > 0 ? 0.33 : 0.67);
    const cy = box.y + 52 + (box.h - 52) * 0.46;

    desenharCabecalho(ctx, box.x + box.w / 2, box.y + 30, lado, compacto);

    // Coordenadas locais do controle (referência: controle direito apontando para +X, centro em 0,0).
    // Convertidas a partir do esquema de `controle-pitch-2.svg`.
    const paraTela = (lx, ly) => [cx + dir * lx * escala, cy + ly * escala];

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(dir * escala, escala);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Cabo.
    ctx.beginPath();
    ctx.moveTo(-45, -35);
    ctx.lineTo(35, -35);
    ctx.lineTo(20, 155);
    ctx.quadraticCurveTo(16, 178, -6, 178);
    ctx.lineTo(-38, 178);
    ctx.quadraticCurveTo(-62, 178, -63, 155);
    ctx.closePath();
    ctx.fillStyle = gradienteCorpo(ctx, -70, -50, 70, 180);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = COR.traco;
    ctx.stroke();

    // Cabeça do controle.
    ctx.beginPath();
    ctx.moveTo(-88, -62);
    ctx.quadraticCurveTo(-88, -104, -38, -106);
    ctx.lineTo(126, -106);
    ctx.quadraticCurveTo(164, -104, 164, -64);
    ctx.quadraticCurveTo(164, -28, 126, -26);
    ctx.lineTo(-46, -26);
    ctx.quadraticCurveTo(-88, -26, -88, -62);
    ctx.closePath();
    ctx.fillStyle = gradienteCorpo(ctx, -90, -110, 165, -20);
    ctx.fill();
    ctx.stroke();

    // Silhueta dos botões superiores (referência visual).
    ctx.fillStyle = COR.inativo;
    ctx.beginPath();
    ctx.ellipse(-6, -106, 26, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = COR.inativoClaro;
    ctx.beginPath();
    ctx.ellipse(48, -106, 13, 6, 0, 0, Math.PI * 2);
    ctx.ellipse(82, -106, 13, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Gatilho (indicador, frente inferior da cabeça).
    const gatilhoAtivo = ativos.has('gatilho');
    if (gatilhoAtivo) desenharHalo(ctx, 108, 6, 36, 44, pulso);
    ctx.beginPath();
    ctx.moveTo(92, -26);
    ctx.quadraticCurveTo(132, -22, 128, 28);
    ctx.quadraticCurveTo(124, 46, 106, 40);
    ctx.quadraticCurveTo(96, 8, 64, -18);
    ctx.closePath();
    ctx.fillStyle = gatilhoAtivo ? COR.destaque : COR.inativo;
    ctx.fill();
    ctx.lineWidth = gatilhoAtivo ? 5 : 3.5;
    ctx.strokeStyle = gatilhoAtivo ? COR.destaqueBorda : COR.traco;
    ctx.stroke();

    // Grip (dedo médio, frente do cabo).
    const gripAtivo = ativos.has('grip');
    if (gripAtivo) desenharHalo(ctx, 44, 58, 28, 56, pulso);
    ctx.beginPath();
    ctx.moveTo(30, 8);
    ctx.quadraticCurveTo(60, 14, 56, 84);
    ctx.quadraticCurveTo(54, 112, 26, 112);
    ctx.closePath();
    ctx.fillStyle = gripAtivo ? COR.destaque : COR.inativo;
    ctx.fill();
    ctx.lineWidth = gripAtivo ? 5 : 3.5;
    ctx.strokeStyle = gripAtivo ? COR.destaqueBorda : COR.traco;
    ctx.stroke();

    ctx.restore();

    // Chamadas e rótulos curtos no lado frontal livre (sem sobrepor o cabo).
    const alinhamento = dir > 0 ? 'left' : 'right';
    const xEtiqueta = dir > 0 ? box.x + box.w * 0.60 : box.x + box.w * 0.40;
    const itemGatilho = itens.find(i => i.botao === 'gatilho');
    const itemGrip = itens.find(i => i.botao === 'grip');

    if (itemGatilho) {
      const [ax, ay] = paraTela(112, 10);
      const pillY = itemGrip ? cy - 42 * escala : cy - 4 * escala;
      desenharEtiqueta(ctx, ax, ay, xEtiqueta, pillY, itemGatilho.rotulo || 'Gatilho', alinhamento, compacto, pulso);
    }
    if (itemGrip) {
      const [ax, ay] = paraTela(46, 62);
      const pillY = itemGatilho ? cy + 72 * escala : cy + 56 * escala;
      desenharEtiqueta(ctx, ax, ay, xEtiqueta, pillY, itemGrip.rotulo || 'Grip', alinhamento, compacto, pulso);
    }
  }

  // ------------------------------------------------------------------ vista superior (Analógico, A/B, X/Y, ☰)

  // Posições na vista de cima, em unidades locais (x para a direita do desenho, y para baixo).
  function posicoesTopo(esquerdo) {
    const s = esquerdo ? 1 : -1; // espelho horizontal
    return {
      analogico: {x: -48 * s, y: -16, r: 40},
      topo: {x: 46 * s, y: -48, r: 26, chave: esquerdo ? 'y' : 'b', letra: esquerdo ? 'Y' : 'B'},
      baixo: {x: 56 * s, y: 20, r: 26, chave: esquerdo ? 'x' : 'a', letra: esquerdo ? 'X' : 'A'},
      menu: {x: -28 * s, y: 66, w: 38, h: 20}
    };
  }

  function desenharTopo(ctx, box, lado, itens, pulso, compacto) {
    const esquerdo = lado === 'left';
    const ativos = new Set(itens.map(i => i.botao));
    const horizontal = box.w > box.h * 1.4;
    const escala = horizontal
      ? Math.min((box.w * 0.56) / 300, (box.h - 68) / 290)
      : Math.min(box.w / 325, (box.h - 155) / 300);
    const cx = horizontal ? box.x + box.w * 0.33 : box.x + box.w / 2;
    const cy = horizontal
      ? box.y + 52 + (box.h - 52) * 0.45
      : box.y + 56 + (box.h - 150) * 0.47;

    desenharCabecalho(ctx, box.x + box.w / 2, box.y + 30, lado, compacto);

    const paraTela = (lx, ly) => [cx + lx * escala, cy + ly * escala];

    // Layout real dos controles Touch (Quest 3), visto de cima com o controle na mão (como no esquema
    // do pitch, `controle-pitch-2.svg`): o analógico fica do lado de fora e os botões do lado de dentro.
    // - Esquerdo: analógico à esquerda (-48, -16), Y alto-direita (46, -48), X baixo-direita (56, 20),
    //   ☰ baixo-esquerda (-28, 66).
    // - Direito: espelho do esquerdo, com o analógico à direita, B e A à esquerda.
    const pos = posicoesTopo(esquerdo);
    const s = Math.sign(pos.topo.x); // lado dos botões, para as legendas contornarem por fora

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(escala, escala);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Silhueta do cabo saindo abaixo da face.
    ctx.beginPath();
    ctx.moveTo(-46, 86);
    ctx.lineTo(46, 86);
    ctx.lineTo(36, 146);
    ctx.quadraticCurveTo(32, 160, 0, 160);
    ctx.quadraticCurveTo(-32, 160, -36, 146);
    ctx.closePath();
    ctx.fillStyle = COR.corpoEscuro;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = COR.traco;
    ctx.stroke();

    // Face superior ovalada do controle Touch.
    ctx.beginPath();
    ctx.ellipse(0, 0, 128, 114, 0, 0, Math.PI * 2);
    ctx.fillStyle = gradienteCorpo(ctx, -128, -114, 128, 114);
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = COR.traco;
    ctx.stroke();

    // Aro interno sutil da face.
    ctx.beginPath();
    ctx.ellipse(0, 0, 114, 100, 0, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(74, 63, 50, 0.25)';
    ctx.stroke();

    // Analógico (mover ou clique).
    const stickMover = ativos.has('analogico');
    const stickClique = ativos.has('analogico-clique');
    const stickAtivo = stickMover || stickClique;
    if (stickAtivo) desenharHalo(ctx, pos.analogico.x, pos.analogico.y, 48, 48, pulso);

    // Base do poço do analógico.
    ctx.beginPath();
    ctx.arc(pos.analogico.x, pos.analogico.y, pos.analogico.r + 5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(74, 63, 50, 0.22)';
    ctx.fill();

    // Cabeça do analógico.
    ctx.beginPath();
    ctx.arc(pos.analogico.x, pos.analogico.y, pos.analogico.r, 0, Math.PI * 2);
    ctx.fillStyle = stickAtivo ? COR.destaque : COR.inativo;
    ctx.fill();
    ctx.lineWidth = stickAtivo ? 5 : 3.5;
    ctx.strokeStyle = stickAtivo ? COR.destaqueBorda : COR.traco;
    ctx.stroke();

    // Detalhe interno do analógico: setas direcionais (mover), anel de clique ou ambos (correr).
    ctx.strokeStyle = stickAtivo ? COR.destaqueLetra : 'rgba(239, 231, 212, 0.45)';
    ctx.fillStyle = stickAtivo ? COR.destaqueLetra : 'rgba(239, 231, 212, 0.45)';
    if (stickMover) {
      const r = (stickClique ? 26 : 24) + pulso * 2.5;
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        const px = pos.analogico.x + dx * r;
        const py = pos.analogico.y + dy * r;
        ctx.beginPath();
        ctx.moveTo(px + dx * 8, py + dy * 8);
        ctx.lineTo(px - dy * 7, py + dx * 7);
        ctx.lineTo(px + dy * 7, py - dx * 7);
        ctx.closePath();
        ctx.fill();
      }
    }
    if (stickClique) {
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(pos.analogico.x, pos.analogico.y, (stickMover ? 14 : 18) - pulso * 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(pos.analogico.x, pos.analogico.y, stickMover ? 5 : 7, 0, Math.PI * 2);
      ctx.fill();
    } else if (stickMover) {
      ctx.beginPath();
      ctx.arc(pos.analogico.x, pos.analogico.y, 8, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(pos.analogico.x, pos.analogico.y, 24, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Botões A/B (direito) ou X/Y (esquerdo).
    for (const btn of [pos.topo, pos.baixo]) {
      const ativo = ativos.has(btn.chave);
      if (ativo) desenharHalo(ctx, btn.x, btn.y, btn.r + 7, btn.r + 7, pulso);
      ctx.beginPath();
      ctx.arc(btn.x, btn.y, btn.r, 0, Math.PI * 2);
      ctx.fillStyle = ativo ? COR.destaque : COR.inativo;
      ctx.fill();
      ctx.lineWidth = ativo ? 5 : 3;
      ctx.strokeStyle = ativo ? COR.destaqueBorda : COR.traco;
      ctx.stroke();

      ctx.font = `700 30px ${SANS}`;
      ctx.fillStyle = ativo ? COR.destaqueLetra : COR.inativoLetra;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(btn.letra, btn.x, btn.y + 2);
    }

    // Botão ☰ (menu, no controle esquerdo, em pílula). No direito, a mesma posição é do botão Meta,
    // do sistema: o WebXR não o expõe, nunca fica em destaque e é desenhado redondo e sem símbolo.
    const menuAtivo = esquerdo && ativos.has('menu');
    if (menuAtivo) desenharHalo(ctx, pos.menu.x, pos.menu.y, 28, 18, pulso);
    if (esquerdo) {
      retanguloArredondado(ctx, pos.menu.x - pos.menu.w / 2, pos.menu.y - pos.menu.h / 2, pos.menu.w, pos.menu.h, 10);
    } else {
      ctx.beginPath();
      ctx.arc(pos.menu.x, pos.menu.y, pos.menu.h * 0.6, 0, Math.PI * 2);
    }
    ctx.fillStyle = menuAtivo ? COR.destaque : COR.inativoClaro;
    ctx.fill();
    ctx.lineWidth = menuAtivo ? 4 : 2.5;
    ctx.strokeStyle = menuAtivo ? COR.destaqueBorda : COR.traco;
    ctx.stroke();
    if (esquerdo) {
      ctx.strokeStyle = menuAtivo ? COR.destaqueLetra : COR.inativoLetra;
      ctx.lineWidth = 2.6;
      for (const dy of [-4.5, 0, 4.5]) {
        ctx.beginPath();
        ctx.moveTo(pos.menu.x - 9, pos.menu.y + dy);
        ctx.lineTo(pos.menu.x + 9, pos.menu.y + dy);
        ctx.stroke();
      }
    }

    ctx.restore();

    // Legenda(s) conectadas à borda do botão ativo (sem cobrir letras ou ícones).
    const ancoraDe = (botao, lateral) => {
      if (botao === 'analogico' || botao === 'analogico-clique') {
        const dx = lateral ? pos.analogico.r : 0;
        const dy = lateral ? 0 : pos.analogico.r;
        return {ponto: paraTela(pos.analogico.x + dx, pos.analogico.y + dy), cotovelo: null};
      }
      if (botao === pos.topo.chave) {
        if (lateral) {
          return {ponto: paraTela(pos.topo.x + pos.topo.r, pos.topo.y), cotovelo: null};
        }
        // Contorna pelo lado externo para não cruzar o botão de baixo (A ou X).
        return {
          ponto: paraTela(pos.topo.x + s * pos.topo.r * 0.92, pos.topo.y + pos.topo.r * 0.38),
          cotovelo: paraTela(s * 116, 46)
        };
      }
      if (botao === pos.baixo.chave) {
        return {
          ponto: lateral
            ? paraTela(pos.baixo.x + pos.baixo.r, pos.baixo.y)
            : paraTela(pos.baixo.x, pos.baixo.y + pos.baixo.r),
          cotovelo: null
        };
      }
      if (botao === 'menu') {
        return {
          ponto: lateral
            ? paraTela(pos.menu.x + pos.menu.w / 2, pos.menu.y)
            : paraTela(pos.menu.x, pos.menu.y + pos.menu.h / 2),
          cotovelo: null
        };
      }
      return {ponto: paraTela(0, 0), cotovelo: null};
    };

    if (horizontal) {
      const xEtiqueta = box.x + box.w * 0.60;
      itens.forEach((item, idx) => {
        const {ponto: [ax, ay]} = ancoraDe(item.botao, true);
        const pillY = itens.length === 1 ? cy : cy + (idx === 0 ? -52 : 52);
        desenharEtiqueta(ctx, ax, ay, xEtiqueta, pillY, item.rotulo || item.botao.toUpperCase(),
          'left', compacto, pulso, {pontoRaio: 5});
      });
    } else {
      const compactoPill = compacto || itens.length > 1;
      const yBase = Math.min(box.y + box.h - (compactoPill ? 36 : 46), cy + 160 * escala + (compactoPill ? 54 : 66));
      const rotulos = itens.map(i => i.rotulo || i.botao.toUpperCase());
      let centrosX;
      if (itens.length === 1) {
        centrosX = [cx];
      } else {
        ctx.save();
        ctx.font = `700 ${compactoPill ? 30 : 36}px ${SANS}`;
        const padX = compactoPill ? 22 : 28;
        const largs = rotulos.map(t => Math.max(compactoPill ? 110 : 132, ctx.measureText(t).width + padX * 2));
        ctx.restore();
        const gap = 20;
        const totalW = largs.reduce((a, b) => a + b, 0) + gap * (largs.length - 1);
        let cursor = Math.max(box.x + 8, cx - totalW / 2);
        centrosX = largs.map(w => {
          const centro = cursor + w / 2;
          cursor += w + gap;
          return centro;
        });
      }
      const doisStick = stickMover && stickClique && itens.length === 2;
      itens.forEach((item, idx) => {
        let {ponto: [ax, ay], cotovelo} = ancoraDe(item.botao, false);
        if (doisStick) {
          ax += (idx === 0 ? -14 : 14) * escala;
          ay -= 3 * escala;
        }
        desenharEtiqueta(ctx, ax, ay, centrosX[idx], yBase, rotulos[idx],
          'center', compactoPill, pulso, {cotovelo, pontoRaio: 5});
      });
    }
  }

  // ------------------------------------------------------------------ entrada pública

  function desenharUnico(ctx, box, lado, itens, pulso, compacto) {
    const modo = itens[0]?.modo === 'perfil' ? 'perfil' : 'topo';
    if (modo === 'perfil') desenharPerfil(ctx, box, lado, itens, pulso, compacto);
    else desenharTopo(ctx, box, lado, itens, pulso, compacto);
  }

  function desenhar(ctx, caixa, lista, pulso = 0) {
    if (!Array.isArray(lista) || !lista.length) return;
    const itens = lista.filter(i => i && (i.lado === 'left' || i.lado === 'right') && i.botao);
    if (!itens.length) return;

    ctx.save();
    // Cartão de apoio integrado ao pergaminho.
    retanguloArredondado(ctx, caixa.x, caixa.y, caixa.w, caixa.h, 24);
    ctx.fillStyle = COR.cartao;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = COR.cartaoBorda;
    ctx.stroke();

    const esquerdos = itens.filter(i => i.lado === 'left');
    const direitos = itens.filter(i => i.lado === 'right');
    const pad = 16;
    const interno = {x: caixa.x + pad, y: caixa.y + pad, w: caixa.w - pad * 2, h: caixa.h - pad * 2};

    if (esquerdos.length && direitos.length) {
      const gap = 18;
      const metade = (interno.w - gap) / 2;
      // Divisória sutil entre os dois controles.
      ctx.strokeStyle = 'rgba(155, 122, 74, 0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(caixa.x + caixa.w / 2, caixa.y + 24);
      ctx.lineTo(caixa.x + caixa.w / 2, caixa.y + caixa.h - 24);
      ctx.stroke();
      desenharUnico(ctx, {x: interno.x, y: interno.y, w: metade, h: interno.h}, 'left', esquerdos, pulso, true);
      desenharUnico(ctx, {x: interno.x + metade + gap, y: interno.y, w: metade, h: interno.h}, 'right', direitos, pulso, true);
    } else {
      const lado = esquerdos.length ? 'left' : 'right';
      const compacto = caixa.h < 520;
      desenharUnico(ctx, interno, lado, itens, pulso, compacto);
    }
    ctx.restore();
  }

  // `posicoes(lado)`: x de cada peça na vista de cima ({analogico, a|x, b|y, menu}), para os ensaios.
  const posicoes = lado => {
    const p = posicoesTopo(lado === 'left');
    return {analogico: p.analogico.x, [p.baixo.chave]: p.baixo.x, [p.topo.chave]: p.topo.x, menu: p.menu.x};
  };
  window.HPBControleDesenho = {desenhar, posicoes, COR, SERIFA, SANS};
})();
