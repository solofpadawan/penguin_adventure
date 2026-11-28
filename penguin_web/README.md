# Penguin Adventure — Remake 3D (Fase 1)

Protótipo HTML5 / Three.js da **Trilha da Floresta**, a primeira fase do Penguin Adventure (MSX, Konami 1986).

> Notas de desenvolvimento desta pasta. O guia do repositório público está no [README da raiz](../README.md).
> A faixa **ORIGINAL** (PSG da Konami: `stage1_psg.ogg`, `stage1_psg.mp3`, `stage1_psg_regs.bin`) **não vai no git**. Com `stage1.psg.available: false` em `assets/audio/manifest.json` o jogo não pede esses arquivos e esconde o botão. **REMASTER** e **REALISTA** continuam aqui.

Pasta estática, pronta para o Apache / XAMPP: copie `penguin_web/` para o `htdocs` e abra:

```
http://localhost/penguin_web/
```

Não há etapa de build. Todos os caminhos são relativos (`./...`), então a pasta funciona em qualquer subdiretório.

## Controles

- `←` `→` ou `A` `D` — direcionar o Penta na estrada
- `↑` `↓` ou `W` `S` — acelerar / desacelerar
- `Espaço` — pular (só num novo toque, como no MSX)
- `R` — reiniciar a qualquer momento · `Enter` — jogar de novo após GOAL / TIME OVER

O pinguim fica no mesmo Z da tela. Quem avança é o cenário (estrada, árvores e nuvens), com curvas e aclives / declives.

## Estrutura

```
penguin_web/
  index.html
  css/style.css
  js/          módulos do jogo (ES modules)
  vendor/      three.module.js (cópia local, sem CDN)
```

A classe `Penguin` aceita `colorTheme` e `bodyColor` para, mais adiante, vários pinguins coloridos no multiplayer.

## Penta 3D (assets/models/penta.glb)

Modelo procedural (superfícies paramétricas suaves) gerado por `../tools/penta-model.js` e exportado com `GLTFExporter` (three 0.170) via `../tools/build-penta.py`. Texturas de penas/penugem embutidas no `.glb`.

Hierarquia (modelo olha para +Z; esquerda = +X):

- `PentaRoot`
  - `BodyPivot` – gingado, inclinação, squash & stretch
    - `TorsoMesh` – corpo em gota + barriga/máscara + olhos + bico
    - `TailPivot` – rabinho
    - `Wing_L_Pivot` / `Wing_R_Pivot` – ombros (asas)
  - `Foot_L_Pivot` / `Foot_R_Pivot` – quadril/tornozelo (pés)

Materiais recoloríveis no multiplayer: `PentaFeathers` e `PentaFeathersInner` (`penguin.setColorTheme('blue')`).
`preview-penta.html` mostra o turnaround do modelo (fora da UI do jogo; `?pose=flap` abre as asas).


## Fase 1 fiel ao MSX (js/stage1Data.js)

`js/stage1Data.js` é gerado por `../tools/build_stage1_data.py` a partir de `../data/stage1_rom_extract.json`
(engenharia reversa da ROM, validada no openMSX: 59/59 spawns). A lógica roda num tick fixo de 60 Hz:

- DIST 600 × 4 m = 2400 m, sem curvas (ROM). Relevo (aclives/declives) inventado, cosseno, máx. 4,7%, chegada plana a partir de DIST 60.
- Velocidade `speedVal` (E4C0): começa 23, máx. 6 (4 com cápsula), mín. 25. `↑` −1 a cada 6 ticks, `↓` +1 a cada 4 ticks, soltar mantém. `v = 4·60/(speedVal+1)` m/s.
- TIME 200, −1 a cada 32 ticks. Pulo 44 ticks. Tropeço 80 ticks (DIST parado, volta para 23). Fenda: espera 32 ticks, depois `Espaço` sai.
- Objetos aparecem 13 DIST (52 m) antes do impacto; crateras lançam o peixe 6 DIST depois de surgir (arco e deriva lateral da ROM, 1 px/tick).
- Fendas com código "mirado" (2B/2F) escolhem o lado pela posição do Penta no momento do spawn (tabela 0A:84A0).
- Segredos: lojas em DIST 496/340/196 e fenda WARP em 250 (`↓` dentro dela) mostram aviso "(em breve)". Cápsulas em DIST 510/300 (pule para pegar: turbo 10 s + 1000).
- Ganchos de teste: `window.__game.warpTo(dist, {speedVal, x})`, `setGod(true)`, `getState()`.

## Visual upgrade (realistic forest)
- Road: red terracotta dirt (`assets/textures/dirt_albedo.jpg` + `dirt_normal.jpg`), grassy verges, forest floor, mossy rocks.
- Trees: `assets/models/spruce.glb` (2 spruce variants built in Blender from CC0 Poly Haven fir twig/bark textures), instanced; no backdrop wall.
- Sun from the right with PCF soft shadows: right-side spruces and Penta cast shadows across the road.
- Sky dome gradient + drifting painterly cumulus/cirrus (`assets/textures/cloud_*.png`, `cirrus.png`).
- Real 3D crevasse trenches (stencil-cut road), small raised fish craters, smaller cracks; road widened (roadHalf 7.6, lane 6.42) and camera recalibrated vs the MSX framing.

## Cinematic lighting (toggle with `L`, or `?cinematic=0` to start in standard mode)
`js/Cinematic.js`: procedural HDR sky/sun/forest/terracotta environment baked once with PMREMGenerator → `scene.environment`;
ACES Filmic + subtle half-res UnrealBloom via EffectComposer (vendored in `vendor/postprocessing` + `vendor/shaders`, 4× MSAA half-float target with stencil);
additive sun-shaft quads from the right tree line. Extras switched per module: dirt ORM (AO+roughness) + stronger normal map,
grass normal map, crater normal/ORM, grounding AO decals (trees, rocks, craters, crevasses), wet fish sheen, tighter Penta contact shadow.
`window.__game.setCinematicLighting(true|false)`.

## Tela de carregamento (PAM-9)

Estilo do remaster web de King's Valley 2: título, checklist ao vivo de cada componente, barra amarela com %,
e depois **"Pressione qualquer tecla ou botão do controle para começar"** (teclado, clique, toque ou gamepad via
`navigator.getGamepads()`). O jogo só começa com tudo carregado **e** compilado:

- `js/boot.js` — entrada do módulo; baixa `vendor/three.module.js` com progresso real de bytes e importa `main.js`.
- `js/Loader.js` — `window.PA_LOADER` / `import { loader }`: `task(id, label, weight)` → `.progress(f) / .done() / .fail()`,
  `track(id, label, promise)`, `allDone()`, `showReady()`.
- Texturas contadas via `THREE.DefaultLoadingManager` (apenas `assets/textures/`); GLBs via as promises `ready`.
- Pré-aquecimento: `renderer.compile` nos dois modos de iluminação + visita escondida a cratera/peixe, fenda, rachadura
  (canvas oculto), depois `resetGame()` — sem travadas no início.
- Durante o carregamento a simulação fica parada; só a cena é renderizada atrás do painel translúcido.
- **Slot de áudio** (`data-task="audio"`, oculto): o `AudioEngine.js` (PAM-10) deve registrar
  `loader.task('audio', 'Trilha sonora …', 2)` durante a importação e chamar `.progress()/.done()`; `loader.onStart(cb)` roda dentro do gesto de início (bom para `AudioContext.resume()`). A tela só libera o
  início quando ele terminar.
- Testes: `?autostart=1` ou `window.__game.startNow()`; `window.__game.gated`, `window.__started` (origem do start).

## Efeitos sonoros originais do MSX (SfxEngine)

`assets/sfx/*.wav` são os efeitos **originais** do ROM (AY-3-8910), capturados no openMSX 20 por `work/sfx/`:
`bot.tcl` joga a Fase 1 e registra cada pedido de som (registrador A em `0x413A/0x4145` → driver Konami no banco
`0x0E`, `0x86BA`) + os registradores do PSG e as estruturas de canal do driver a cada quadro; `extract_sfx.py`
renderiza cada efeito só do canal C (+ruído) nos quadros em que a estrutura de efeitos `E04F` toca aquele ID (sem a
música), e as vinhetas (`clear`, `time_over`, `warp`, `shop`) dos três canais. 16-bit mono 22.05 kHz, pico −1.5 dBFS.

| arquivo | ID ROM | evento |
|---|---|---|
| jump | 0x03 | pulo (e ao sair da fenda, como no ROM) |
| stumble | 0x07→0x08→0x09×2 | tropeço / escorregão |
| fall | 0x0B | cair na fenda |
| fish | 0x0C | pegar peixe |
| capsule | 0x26 | pegar a cápsula |
| capsule_cycle | 0x0D | aterrissar com a cápsula no ar (troca de cor) |
| time_low | 0x19 | aviso de TIME (< 15, valores pares) |
| clear | 0x86 + 0xB0 | GOAL + fanfarra |
| time_over | 0x8C + 0x8F | TIME 0 |
| warp / shop | 0xC5 / 0x92 | entrar no warp / numa loja |

`js/SfxEngine.js`: pré-carrega na tela de loading (linha "Áudio (Trilhas PSG / Suno + Efeitos MSX)"), destrava no gesto de
início, segue o mudo do botão SOM / tecla M, e nunca toca durante o pré-aquecimento. Teste: `__game.sfx.log`.

## Estrada larga + leito côncavo + pulo sem controle no ar (27/11/2026)
- `TRACK_CFG.roadHalf` 7.6 → 12.0 m: como no MSX, as bordas da estrada saem pelas laterais da tela (~70–75% da altura em
  1280×720 e 1920×940); os cantos inferiores são só terra. `roadTile` 15.2 m mantém a densidade da textura; ROAD_COLS 5 → 20.
- Leito côncavo sutil: `roadSurfaceY(x) = 0.32·(x/12)²` (config.js), contínuo na grama; Penta, sombra, obstáculos
  (geometria curvada por `warpToRoad`), peixes, cápsulas, árvores, pedras e o arco GOAL apoiam nessa altura.
- Câmera: FOV/altura/distância iguais (Penta mesmo tamanho); seguimento lateral 0.72 → 0.45 (lookAt 0.85 → 0.55).
- Faixa de direção do Penta (±6.42 m = ROM X 0x14..0xCC) e colisões/spawns inalterados (são relativos à tela no MSX).
- Sol um pouco mais baixo (SUN_DIR y 0.74 → 0.5) para as sombras dos pinheiros cruzarem a estrada mais larga.
- GOAL: arco/faixa xadrez/bandeirinhas acompanham a largura, texto GOAL sem esticar.
- Pulo como no original: a direção (reto/esquerda/direita) é travada na decolagem; ←/→ ignorados até aterrissar.

## PAM-16 (27/11/2026)
- Concavidade lateral cancelada (`TRACK_CFG.dish = 0`, `roadSurfaceY(x) ≡ 0`); estrada larga (12 m) mantida.
- Tropeço = 3 pulinhos numa perna só, idêntico ao ROM 02:98B0: pulos nos ticks 0–32 / 32–56 / 56–80 (alturas 8:5:5 px →
  0,60 / 0,375 / 0,375 m), SFX 0x07/0x08/0x09 nos ticks 0/32/56 (+0x09 no fim) = onsets do stumble.wav 0 / 0,515 / 0,913 / 1,311 s.
  Pé do lado oposto ao empurrão levantado e chutado para fora, corpo inclinado sobre a perna de apoio, nadadeiras abertas.
- Inclinação ao virar: máx. 0,10 rad (5,7°) de roll + 0,08 rad de yaw, amortecida (antes ≈0,31 rad / 18°).
- Buraco secreto curto: mesma trincheira horizontal da fenda larga (largura 45%), brilho dourado mantido por enquanto.
- HUD: REST → DIST.
- Cache: `.htaccess` (Cache-Control no-cache para html/js/json/css) + import map com `?v=<build>` em todos os módulos
  (gerado por `tools/stamp_version.py`; rode antes de empacotar).

## PAM-27b — lead do REMASTER trocado para synth do Mega Drive (28/11/2026)
- O lead do REMASTER (FM1) e o eco/dobra (FM2 / FM6) passaram do timbre de metals (brass) para um **synth lead clássico de Mega Drive**
  (algoritmo 5, um modulador com feedback 4 entrando em três portadoras levemente desafinadas, ataque rápido e som contínuo, no estilo
  Thunder Force / Streets of Rage / Sonic 3). Baixo, linha do canal C, bateria, pontos de loop e loudness (−14,4 LUFS) iguais.
  Patch de brass guardado em `work/audio/ym2612/brass_lead.py`.

## PAM-27 — REMASTER de volta: FM estilo Mega Drive (YM2612) (28/11/2026)
- A barra de música agora tem **ORIGINAL | REMASTER | REALISTA** (REALISTA continua o padrão). REMASTER = `assets/audio/stage1_fm.ogg` /
  `.mp3` (Vorbis 192 kb/s / LAME 192 kb/s), 3.173.730 amostras @ 44,1 kHz, estéreo, mesmo loop do ORIGINAL (**22,400 s → 71,967 s**,
  intro 1344 + loop 2974 quadros @ 60 Hz), ~-14,4 LUFS (igual ao REALISTA). Pontos em `manifest.json` → `stage1.fm`.
- Som: síntese FM real do **YM2612** (emulador Nuked-OPN2, modo YM2612 com o "ladder" do DAC) + ruído do **SN76489**, gerado como
  VGM e renderizado fora do jogo. FM1 synth lead (alg. 5; o brass original ficou como alternativa), FM2 eco em colcheia pontuada (R), FM3 baixo slap, FM4 linha do canal C
  (glissandos do PSG original como glides FM), FM5 corpo de caixa/tom, FM6 dobra do lead desafinada (+7 cents, L), PSG: chimbal + caixa.
  Vibrato nas notas longas do lead. Fonte e patches em `work/audio/ym2612/` (não vai para o jogo).
- Trocar de faixa mantém a posição (ORIGINAL e REMASTER compartilham o mesmo loop). Preferência `penguin-audio-track-v2`:
  `remaster`/`fm` → REMASTER; `mod` (antigo tracker) → REALISTA.

## PAM-18 — músicas: ORIGINAL e REALISTA (padrão) (28/11/2026)
- A barra de música tinha só **ORIGINAL** (PSG) e **REALISTA** (Suno): a REMASTER antiga (MOD / `stage1_fm`) foi removida com seus
  arquivos; a REMASTER atual (FM Mega Drive) é outra versão, ver PAM-27 acima.
- `assets/audio/stage1_suno.ogg` (Vorbis q6) / `.mp3` (LAME V2): versão realista do Saulo feita no Suno, 2.897.579 amostras
  @ 44,1 kHz (65,705 s). Loop sem emenda: **24,857 s → 65,705 s** (40,848 s = 88 batidas a ~129,2 bpm), alinhado pelos
  ataques das batidas (similaridade de croma 0,98) com crossfade equal-power de 120 ms embutido no fim do arquivo.
  Pontos em `manifest.json` → `stage1.suno` (cada trilha usa os próprios pontos de loop no AudioEngine).
- Dicas em pt-BR, inglês se o navegador não for pt ("Realistic music (Suno version)"). Ao trocar de trilha, a posição é
  encaixada no loop da faixa de destino. REALISTA é o padrão. Preferência salva em `penguin-audio-track-v2`; um valor
  antigo `mod` cai em REALISTA (`fm` / `remaster` agora abrem a REMASTER FM, PAM-27).

## PAM-17 — Penta cai de costas no TIME OVER (27/11/2026)
- Ao acabar o tempo, Penta (ainda de costas para a câmera, sem virar) tomba direto para trás (queda acelerada ~0,43 s),
  quica uma vez e fica deitado de costas como no MSX: cabeça perto da câmera (parte de baixo da tela), barriga/rosto para
  o céu, nadadeiras abertas, pezinhos para cima no lado da estrada à frente mexendo/chutando alternado; sombra sob o corpo.
- `Penguin.update({ knocked })` (ticks desde o TIME OVER, passado por `main.js`); fica assim até reiniciar.
- O quadro TIME OVER agora aparece no tick 80 (~1,33 s, fim do jingle) em vez do 50, para a queda e os primeiros chutes ficarem visíveis; reiniciar continua liberado após o tick 40.
- Cache: `.htaccess` agora também manda `no-cache, must-revalidate` para .ogg/.mp3/.wav/.bin (trilhas novas com o mesmo nome).

## PAM-17b / corrida — pezinhos e braços de corredor (27/11/2026)
- TIME OVER: os pezinhos ficam presos na base/cauda do corpo (sem vão), visíveis por cima da barriga na câmera de trás, chutando alternado.
- Em velocidade normal/baixa (~9–13 m/s) as nadadeiras balançam para frente e para trás como um corredor, no ritmo dos pés e no lado oposto da perna. A partir de ~13 m/s a pose mistura até a de alta velocidade (~26 m/s para cima): nadadeiras um pouco abertas para os lados e para trás (o visual que já existia). Pulo, tropeço e queda não mudam.

## Versão para celular (27/11/2026)
Mesma abordagem de Hinotori e King's Valley 2 (`web/touch.js` / `fit.js`): a mesma página (`index.html`), não uma entrada à parte.
- Controles na tela só em aparelho de toque (`pointer: coarse` ao carregar, ou no primeiro toque). `?touch=1` força, `?touch=0` desliga. Num notebook com tela de toque os botões somem na primeira tecla de verdade. O desktop não muda.
- Direcional digital de 8 direções (←/→ direcionar, ↑/↓ acelerar/frear) à esquerda; botão **A** (pulo / confirmar, tecla Espaço) à direita; botões pequenos de música (abre a barra ORIGINAL / REALISTA · SOM · TELA CHEIA) e tela cheia. Visual igual ao das outras remakes (anéis semitransparentes, setas, opacidade 0,42 / 0,88). Multitoque, toque curto de no mínimo 100 ms.
- Paisagem: os controles ficam nos cantos (o jogo 3D ocupa a tela toda, sem faixa preta). Retrato: a imagem 3D fica no topo no mesmo aspecto 256×212 do `fit.js` do King's Valley 2 (quase widescreen, ~1,21:1, cerca de 45% da altura num telefone alto), e a faixa de baixo é do direcional, com os botões logo abaixo da imagem (não grudados na base). A barra do HUD reduz para caber na largura (VELOC. visível). O aviso "Vire o aparelho para a horizontal" aparece pequeno na base da imagem e some em ~4 s.
- Desempenho no celular: pixel ratio no máximo 1,25 (no desktop continua 2), sombras PCF 1024 (no desktop Soft 2048), antialias desligado, `low-power`. HUD e painéis menores; `viewport-fit=cover`.
- O toque que começa o jogo não dá um pulo. "Toque para começar" no lugar do texto do teclado.

Para testar no celular na mesma rede do Saulo-PC: no computador, `ipconfig` (IPv4, em geral 192.168.x.x); no telefone, abra `http://ESSE-IP/penguin_web/` (o Apache do XAMPP escuta na porta 80). Os dois precisam estar no mesmo Wi-Fi; o firewall do Windows tem de deixar a porta 80 entrar.

## Raios de sol (27/11/2026)
Os raios volumétricos tinham origem e inclinação fixas da estrada estreita (roadHalf 7,6, sol y=0,74). Com a estrada larga as árvores saíram 4,4 m para o lado e o sol de iluminação baixou (y=0,5), então os feixes nasciam no asfalto e apontavam quase para a câmera — viravam um feixe apertado no ponto de fuga, fora das frestas das árvores. A origem agora acompanha a primeira fileira de pinheiros; a inclinação dos raios voltou à do sol original (y=0,74). O sol mais baixo da iluminação/sombras e a estrada larga continuam.
- O nome da fase no HUD ('FASE 1 · TRILHA DA FLORESTA') aparece por ~3 s no começo e após cada reinício, some em 0,5 s e fica escondido.

## TIME OVER — olhos fechados e corpo parado (27/11/2026)
Depois da queda e do quique, o Penta fica deitado de costas, imóvel (corpo, cabeça, nadadeiras, bico, sem balanço nem respiração), com as pernas um pouco mais abertas em V e os pezinhos ainda presos ao corpo. Só os pezinhos se mexem. Na hora em que ele encosta no chão os olhos (branco, íris e pupilas) somem e um X preto fica no lugar de cada um; voltam os olhos abertos ao reiniciar ou no jogo normal.

## Preview social
A página traz as tags Open Graph / Twitter (mesmo molde do Moo Mesa / Moonwalker) apontando para `https://fliperama3d.com.br/penguin_web/`, com a imagem `img/thumb.png` (1200×630).
