# Mapa de assets — Entrega 03

## Introdução

Este documento inventaria todos os arquivos presentes em [`src/assets/`](../src/assets/) e os recursos gráficos gerados de forma procedural em código na versão da Entrega 03 do **Harry Potter Battlegrounds**. Para cada item são informados o tipo, o ponto de uso na cena ou nos componentes A-Frame, a origem e a situação de licenciamento.

![Mapa visual de assets por categoria: modelos 3D, texturas de efeito, traçados, voz, grimório, desenhos e efeitos procedurais.](assets/mapa-de-assets.svg)

## Resumo quantitativo

| Categoria | Quantidade | Formato / geração | Situação em cena |
| --- | ---: | --- | --- |
| Modelos 3D (`src/assets/models/`) | 7 | `.glb` (glTF binário) | 7 carregados em `src/index.html` |
| Texturas de efeito (`src/assets/textures/efeitos/`) | 8 | `.png` (256 × 256 px) | 7 ativas em componentes; 1 reserva |
| Traçados de referência (`src/assets/textures/tracados/`) | 4 | `.png` (256 × 256 px) | 4 ativas em `src/index.html` |
| Ícones de estado de voz (`src/assets/textures/voz/`) | 3 | `.png` (256 × 256 px) | 3 ativas em `reforco-voz.js` |
| Desenhos de conceito (`src/assets/conceito-feitico/`) | 8 | `.tiff` (2304 × 1440 px) | Referência de design (não carregados em execução) |
| Recursos procedurais em código (`src/js/components/` e `src/index.html`) | 10 grupos | Three.js / Canvas 2D / A-Frame | Ativos em tempo de execução |

> **Observação sobre áudio:** até a Entrega 03 não há diretório `src/assets/audio/` nem arquivos sonoros versionados; a interação por voz utiliza exclusivamente a *Web Speech API* (`src/js/components/comando-voz.js`) com retorno visual pelos ícones de estado em `src/assets/textures/voz/`.

---

## 1. Arquivos em `src/assets/`

### 1.1. Modelos 3D (`src/assets/models/`)

| Arquivo | Tipo | Onde é usado no jogo | Origem | Licença |
| --- | --- | --- | --- | --- |
| `src/assets/models/patio-de-treino.glb` | Modelo 3D (`.glb`, 3.527 KB, 13 malhas, 1 textura embutida) | `src/index.html` (`#courtyard-model` em `#field-bounds`); colisão de feitiços em `src/js/components/efeitos-feiticos.js` e limites espaciais em `locomocao-jogador.js` e `objeto-lancavel.js` | Produzido pela equipe (gerador `Atelier do campo de treino`, com marcação de perímetro de locomoção no piso) | Uso acadêmico (autoral do projeto; licença aberta a confirmar) |
| `src/assets/models/boneco-de-palha.glb` | Modelo 3D (`.glb`, 105,8 KB, 1 malha, 9 materiais) | `src/index.html` (`#dummy-model` em `#training-dummy`); alvo de vida, dano e reações em `src/js/components/alvo-boneco.js` | A confirmar (exportado via Blender `Khronos glTF Blender I/O v5.3.43`, sem metadado de autoria no arquivo) | A confirmar |
| `src/assets/models/varinha.glb` | Modelo 3D (`.glb`, 88,3 KB, 1 malha, 9 materiais) | `src/index.html` (`#wand-model` em `#grip`, filho de `#wand-hand`); empunhadura e mira em `src/js/components/controle-varinha.js` | A confirmar (exportado via Blender `Khronos glTF Blender I/O v5.3.43`, sem metadado de autoria no arquivo) | A confirmar |
| `src/assets/models/grimorio.glb` | Modelo 3D (`.glb`, 44,0 KB, 6 malhas, 5 materiais) | `src/index.html` (`#grimorio-model` em `#grimorio-livro`); livro aberto na mão secundária com troca de páginas em `src/js/components/grimorio.js` | Produzido pela equipe (gerador `Harry Potter Battlegrounds - Grimorio Generator`) | Uso acadêmico (autoral do projeto; licença aberta a confirmar) |
| `src/assets/models/caixote.glb` | Modelo 3D (`.glb`, 39,7 KB, 4 malhas, 5 materiais) | `src/index.html` (`#caixote-model` em 2 instâncias `.objeto-lancavel`); física, dano e arremesso em `src/js/components/objeto-lancavel.js` | Produzido pela equipe (gerador `HPB G4 Procedural Props`) | Uso acadêmico (autoral do projeto; licença aberta a confirmar) |
| `src/assets/models/barril.glb` | Modelo 3D (`.glb`, 69,2 KB, 5 malhas, 5 materiais) | `src/index.html` (`#barril-model` em 2 instâncias `.objeto-lancavel`); objeto pesado controlado em `src/js/components/objeto-lancavel.js` | Produzido pela equipe (gerador `HPB G4 Procedural Props`) | Uso acadêmico (autoral do projeto; licença aberta a confirmar) |
| `src/assets/models/balde.glb` | Modelo 3D (`.glb`, 38,3 KB, 5 malhas, 5 materiais) | `src/index.html` (`#balde-model` em 2 instâncias `.objeto-lancavel`); objeto leve controlado em `src/js/components/objeto-lancavel.js` | Produzido pela equipe (gerador `HPB G4 Procedural Props`) | Uso acadêmico (autoral do projeto; licença aberta a confirmar) |

### 1.2. Texturas de efeito (`src/assets/textures/efeitos/`)

| Arquivo | Tipo | Onde é usado no jogo | Origem | Licença |
| --- | --- | --- | --- | --- |
| `src/assets/textures/efeitos/brasa-confringo.png` | Textura 2D (`.png`, 256 × 256 px, 77,6 KB) | `src/js/components/efeitos-feiticos.js` (projétil e impacto de *Confringo*) e `src/js/components/queimando.js` (brasas na queimadura) | Produzido pela equipe | Uso acadêmico (autoral do projeto; licença aberta a confirmar) |
| `src/assets/textures/efeitos/chama-queimando.png` | Textura 2D (`.png`, 256 × 256 px, 31,3 KB) | `src/js/components/queimando.js` (chamas presas ao boneco e aos objetos lançáveis queimando) | Produzido pela equipe | Uso acadêmico (autoral do projeto; licença aberta a confirmar) |
| `src/assets/textures/efeitos/corte-diffindo.png` | Textura 2D (`.png`, 256 × 256 px, 25,6 KB) | `src/js/components/efeitos-feiticos.js` (lâmina em meia-lua do projétil de *Diffindo*) | Produzido pela equipe | Uso acadêmico (autoral do projeto; licença aberta a confirmar) |
| `src/assets/textures/efeitos/halo-accio.png` | Textura 2D (`.png`, 256 × 256 px, 87,1 KB) | `src/js/components/efeitos-laco.js` (halo sob o objeto que flutua após *Accio* completo) | Produzido pela equipe | Uso acadêmico (autoral do projeto; licença aberta a confirmar) |
| `src/assets/textures/efeitos/laco-accio.png` | Textura 2D (`.png`, 256 × 256 px, 37,5 KB) | `src/js/components/efeitos-laco.js` (argola âmbar ao redor do alvo enquanto o laço de *Accio* está ativo) | Produzido pela equipe | Uso acadêmico (autoral do projeto; licença aberta a confirmar) |
| `src/assets/textures/efeitos/laco-wingardium.png` | Textura 2D (`.png`, 256 × 256 px, 43,1 KB) | `src/js/components/efeitos-laco.js` (argola ciano ao redor do alvo enquanto o laço de *Wingardium Leviosa* está ativo) | Produzido pela equipe | Uso acadêmico (autoral do projeto; licença aberta a confirmar) |
| `src/assets/textures/efeitos/pluma-wingardium.png` | Textura 2D (`.png`, 256 × 256 px, 37,9 KB) | `src/js/components/efeitos-laco.js` (partículas de pluma no *Wingardium Leviosa* completo) | Produzido pela equipe | Uso acadêmico (autoral do projeto; licença aberta a confirmar) |
| `src/assets/textures/efeitos/marca-sectumsempra.png` | Textura 2D (`.png`, 256 × 256 px, 50,9 KB) | Não carregada na cena atual (reserva produzida para *Sectumsempra*, substituído por *Diffindo* na Entrega 03) | Produzido pela equipe | Uso acadêmico (autoral do projeto; licença aberta a confirmar) |

### 1.3. Traçados de referência (`src/assets/textures/tracados/`)

| Arquivo | Tipo | Onde é usado no jogo | Origem | Licença |
| --- | --- | --- | --- | --- |
| `src/assets/textures/tracados/levioso.png` | Ícone de traçado (`.png`, 256 × 256 px, 6,2 KB) | `src/index.html` (painel de mesa `.tracados` e menu imersivo `#vr-menu`) | Produzido pela equipe (vetorizado a partir do desenho do Marcelo) | Uso acadêmico (autoral do projeto; licença aberta a confirmar) |
| `src/assets/textures/tracados/bombarda.png` | Ícone de traçado (`.png`, 256 × 256 px, 4,3 KB) | `src/index.html` (painel de mesa `.tracados` e menu imersivo `#vr-menu`) | Produzido pela equipe (vetorizado a partir do desenho do Marcelo) | Uso acadêmico (autoral do projeto; licença aberta a confirmar) |
| `src/assets/textures/tracados/crucio.png` | Ícone de traçado (`.png`, 256 × 256 px, 5,5 KB) | `src/index.html` (painel de mesa `.tracados` e menu imersivo `#vr-menu`) | Produzido pela equipe (vetorizado a partir do desenho do Marcelo) | Uso acadêmico (autoral do projeto; licença aberta a confirmar) |
| `src/assets/textures/tracados/expelliarmus.png` | Ícone de traçado (`.png`, 256 × 256 px, 4,7 KB) | `src/index.html` (painel de mesa `.tracados` e menu imersivo `#vr-menu`) | Produzido pela equipe (vetorizado a partir do desenho do Marcelo) | Uso acadêmico (autoral do projeto; licença aberta a confirmar) |

### 1.4. Ícones de estado de voz (`src/assets/textures/voz/`)

| Arquivo | Tipo | Onde é usado no jogo | Origem | Licença |
| --- | --- | --- | --- | --- |
| `src/assets/textures/voz/voz-ouvindo.png` | Ícone HUD 2D (`.png`, 256 × 256 px, 41,5 KB) | `src/js/components/reforco-voz.js` (aplicado ao `<a-image id="voz-icone">` em `src/index.html` durante escuta ativa) | Produzido pela equipe | Uso acadêmico (autoral do projeto; licença aberta a confirmar) |
| `src/assets/textures/voz/voz-confirmado.png` | Ícone HUD 2D (`.png`, 256 × 256 px, 36,6 KB) | `src/js/components/reforco-voz.js` (aplicado ao `#voz-icone` quando a pronúncia do feitiço é confirmada) | Produzido pela equipe | Uso acadêmico (autoral do projeto; licença aberta a confirmar) |
| `src/assets/textures/voz/voz-indisponivel.png` | Ícone HUD 2D (`.png`, 256 × 256 px, 15,2 KB) | `src/js/components/reforco-voz.js` (aplicado ao `#voz-icone` quando microfone ou *Web Speech API* está indisponível) | Produzido pela equipe | Uso acadêmico (autoral do projeto; licença aberta a confirmar) |

### 1.5. Desenhos de conceito dos feitiços (`src/assets/conceito-feitico/`)

| Arquivo | Tipo | Onde é usado no jogo | Origem | Licença |
| --- | --- | --- | --- | --- |
| `src/assets/conceito-feitico/ascendio.tiff` | Ilustração de conceito (`.tiff`, 2304 × 1440 px, 1.559 KB) | Referência de design (não carregado em execução); citado em `alvo-boneco.js` e `efeitos-feiticos.js` para *Levioso* e convertido em `docs/assets/moodboard/conceito-levioso.png` | Desenho do Marcelo | Uso acadêmico (autoral do projeto; licença aberta a confirmar) |
| `src/assets/conceito-feitico/bombarda.tiff` | Ilustração de conceito (`.tiff`, 2304 × 1440 px, 1.819 KB) | Referência de design (não carregado em execução); citado em `efeitos-feiticos.js` e convertido em `docs/assets/moodboard/conceito-bombarda.png` | Desenho do Marcelo | Uso acadêmico (autoral do projeto; licença aberta a confirmar) |
| `src/assets/conceito-feitico/crucio.tiff` | Ilustração de conceito (`.tiff`, 2304 × 1440 px, 1.873 KB) | Referência de design (não carregado em execução); citado em `alvo-boneco.js` e `efeitos-feiticos.js` e convertido em `docs/assets/moodboard/conceito-crucio.png` | Desenho do Marcelo | Uso acadêmico (autoral do projeto; licença aberta a confirmar) |
| `src/assets/conceito-feitico/expelliarmus.tiff` | Ilustração de conceito (`.tiff`, 2304 × 1440 px, 1.406 KB) | Referência de design (não carregado em execução); citado em `efeitos-feiticos.js` e convertido em `docs/assets/moodboard/conceito-expelliarmus.png` | Desenho do Marcelo | Uso acadêmico (autoral do projeto; licença aberta a confirmar) |
| `src/assets/conceito-feitico/WingardiumLeviosa.tiff` | Ilustração de conceito (`.tiff`, 2304 × 1440 px, 1.924 KB) | Referência de design (não carregado em execução); base do gesto e do laço de *Wingardium Leviosa* em `tracado-varinha.js` e `efeitos-laco.js` | Desenho do Marcelo | Uso acadêmico (autoral do projeto; licença aberta a confirmar) |
| `src/assets/conceito-feitico/Accio.tiff` | Ilustração de conceito (`.tiff`, 2304 × 1440 px, 2.016 KB) | Referência de design (não carregado em execução); base do gesto e da puxada de *Accio* em `tracado-varinha.js` e `efeitos-laco.js` | Desenho do Marcelo | Uso acadêmico (autoral do projeto; licença aberta a confirmar) |
| `src/assets/conceito-feitico/Confringo.tiff` | Ilustração de conceito (`.tiff`, 2304 × 1440 px, 2.364 KB) | Referência de design (não carregado em execução); base do gesto, projétil e queimadura de *Confringo* em `tracado-varinha.js`, `efeitos-feiticos.js` e `queimando.js` | Desenho do Marcelo | Uso acadêmico (autoral do projeto; licença aberta a confirmar) |
| `src/assets/conceito-feitico/Diffindo.tiff` | Ilustração de conceito (`.tiff`, 2304 × 1440 px, 2.085 KB) | Referência de design (não carregado em execução); base do gesto, orientação e corte de *Diffindo* em `tracado-varinha.js`, `efeitos-feiticos.js` e `alvo-boneco.js` | Desenho do Marcelo | Uso acadêmico (autoral do projeto; licença aberta a confirmar) |

---

## 2. Efeitos e recursos procedurais gerados em código

Os itens abaixo não dependem de arquivos estáticos próprios (ou complementam as texturas da Seção 1) e são construídos diretamente em JavaScript com Three.js, Canvas 2D e primitivas A-Frame.

| Recurso procedural | Tipo | Onde é usado no jogo | Origem | Licença |
| --- | --- | --- | --- | --- |
| Páginas e traçados do grimório (8 páginas duplas, 2048 × 1365 px + guias 720 × 720 px) | Procedural (`CanvasTexture` 2D e malha provisória `BoxGeometry` / `PlaneGeometry`) | `src/js/components/grimorio.js` (aplicado sobre `#grimorio-livro` em `src/index.html`) | Procedural (produzido pela equipe) | Uso acadêmico (autoral do projeto) |
| Rastro luminoso do traçado no ar (até 639 segmentos) | Procedural (`InstancedMesh` com `CylinderGeometry`) | `src/js/components/tracado-varinha.js` (desenho dos 8 gestos no espaço 3D) | Procedural (produzido pela equipe) | Uso acadêmico (autoral do projeto) |
| Carga na ponta da varinha, prévia de corte e linha de mira | Procedural (`SphereGeometry`, prévia orientada de *Diffindo* e `line` A-Frame de 8 m) | `src/js/components/efeitos-feiticos.js` e `src/index.html` (`#wand-tip` e `#aim-ray`) | Procedural (produzido pela equipe) | Uso acadêmico (autoral do projeto) |
| Projéteis, feixes contínuos, partículas e onda de choque dos feitiços | Procedural (geometrias Three.js, `RingGeometry`, raios crepitantes e *muzzle burst*) | `src/js/components/efeitos-feiticos.js` (*Levioso*, *Bombarda*, *Crucio*, *Expelliarmus*, *Confringo* e *Diffindo*) | Procedural (produzido pela equipe) | Uso acadêmico (autoral do projeto) |
| Reações visuais no boneco e barra de vida diegética (250 HP) | Procedural (aura de *Levioso*, explosão e palha de *Bombarda*, grade wireframe de *Crucio*, rasgo `ShapeGeometry` de *Diffindo* e barra de vida) | `src/js/components/alvo-boneco.js` (`#training-dummy`) | Procedural (produzido pela equipe) | Uso acadêmico (autoral do projeto) |
| Chamas e brasas de queimadura | Procedural (`ConeGeometry` / `PlaneGeometry` animadas sobre o *bounding box*, combinadas com `chama-queimando.png` e `brasa-confringo.png`) | `src/js/components/queimando.js` (boneco e objetos lançáveis sob *Confringo*) | Procedural (produzido pela equipe) | Uso acadêmico (autoral do projeto) |
| Fio do laço, hélice dupla e fita de rastro em voo | Procedural (`THREE.Line` e `BufferGeometry` com cores por vértice, combinadas com texturas de laço) | `src/js/components/laco-feiticos.js` e `src/js/components/efeitos-laco.js` (*Wingardium Leviosa* e *Accio*) | Procedural (produzido pela equipe) | Uso acadêmico (autoral do projeto) |
| Lascas de quebra e primitiva de fallback dos objetos lançáveis | Procedural (`BoxGeometry` e `CylinderGeometry` geradas na destruição ou ausência do `.glb`) | `src/js/components/objeto-lancavel.js` (caixote, barril e balde) | Procedural (produzido pela equipe) | Uso acadêmico (autoral do projeto) |
| Anel de reforço por voz | Procedural (`RingGeometry` expansível na ponta da varinha; desativado por padrão via `anel: false`) | `src/js/components/reforco-voz.js` e `src/index.html` | Procedural (produzido pela equipe) | Uso acadêmico (autoral do projeto) |
| Balizas de mira, iluminação, névoa e menus planos da cena | Procedural / declarativo A-Frame (`#marker-post`, `#marker-orb`, luz hemisférica/direcional, `#vr-menu` e `#controller-required`) | `src/index.html` | Procedural (produzido pela equipe) | Uso acadêmico (autoral do projeto) |

---

## 3. Pontos de atenção para consolidação

1. **Autores e licenças a confirmar:** `boneco-de-palha.glb` e `varinha.glb` foram exportados do Blender sem metadado de `copyright` no cabeçalho glTF; convém registrar formalmente a fonte do modelo-base e a licença aplicável antes da publicação aberta.
2. **Nomenclatura de arquivos em `conceito-feitico/`:** quatro arquivos adicionados na Entrega 03 (`Accio.tiff`, `Confringo.tiff`, `Diffindo.tiff` e `WingardiumLeviosa.tiff`) ainda usam letras maiúsculas; a padronização para minúsculas em *kebab-case* mantém aderência à convenção do projeto.
3. **Textura de reserva:** `marca-sectumsempra.png` não possui referência ativa no código da Entrega 03 e pode ser mantida como reserva para iterações futuras ou removida caso o feitiço permaneça fora do escopo.
