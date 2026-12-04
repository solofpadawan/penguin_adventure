# Penguin Adventure — Remake 3D (Fase 1)

Protótipo HTML5 / Three.js da **Trilha da Floresta**, a primeira fase do Penguin Adventure (MSX, Konami 1986).

Pasta estática, pronta para o Apache / XAMPP: copie `penguin_web/` para o `htdocs` e abra:

```
http://localhost/penguin_web/
```

Não há etapa de build. Todos os caminhos são relativos (`./...`), então a pasta funciona em qualquer subdiretório.

## Controles

- `←` `→` ou `A` `D` — direcionar o Penta na estrada
- `↑` `↓` ou `W` `S` — acelerar / desacelerar
- `Espaço` — pular (só num novo toque, como no MSX)
- `M` — atirar (só com a pistola da loja; gamepad `B`/`X`, botão `B` no toque). **`M` não liga/desliga mais o som** — o mudo fica só no botão SOM da barra de áudio
- Gamepad padrão: direcional / analógico, `A` pula, `B`/`X` atira, `Start` = Enter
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
e depois a caixa **"PRESSIONE ESPAÇO"** (no teclado só Espaço; no controle Xbox o botão X = `buttons[2]` da Gamepad API, detecção de borda de subida; toque só em aparelhos de toque). O jogo só começa com tudo carregado **e** compilado:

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
início, segue o mudo do botão SOM, e nunca toca durante o pré-aquecimento. Teste: `__game.sfx.log`.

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

## PAM-28 — coração 3D no lugar da cápsula (28/11/2026)
- O power-up de DIST 510 e 300 é um **coração-balão 3D** (forma inflada, sem faces planas, material brilhante com clearcoat e ponta lisa, sem nozinho), no tamanho do sprite MSX (`HEART_SCALE`, cerca de metade da largura do Penta). Gira devagar no eixo vertical (uma volta a cada 2,5 s).
- Movimento fiel ao ROM `03:BB2B`: nasce na borda oposta à do Penta (X=0xE8 se ele está à esquerda do centro, senão X=0x08), atravessa a 1 px a cada 2 ticks, com o bob `03:B5C1`. Permanece na mesma linha de profundidade do Penta, um pouco à frente (`HEART_DEPTH` ≈ 0,7 m), como o sprite na linha fixa da tela no MSX. Só sai quando termina de cruzar (X<0x08 ou X≥0xE9).
- Coleta só com sobreposição 3D real (x, y e z) entre o corpo do Penta e o mesh, ao pular alinhado. A caixa do Penta ignora a nuvem de voo (oculta) e malhas escondidas; `HEART_HIT_TOL` é 0 (antes a caixa inflada e a folga de 0,08 m apanhavam o coração sem encostar). Peixe e outros itens usam testes separados e não mudaram. Cores MSX na ordem `03:BBD2`, só trocam ao aterrissar (`03:BBD6`): magenta 0D → verde 03 → ciano 07 → amarelo 0A. Efeitos de cada cor: ver PAM-37 (o turbo não vem do coração).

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
- Padrão de música (04/12/2026): de novo **REMASTER**, chave `penguin-audio-track-v3` (a v2 não é lida, para quem ficou em ORIGINAL só porque essa era a default da v2 também começar em REMASTER). Quem escolher ORIGINAL ou REALISTA nesta versão tem a escolha gravada na v3. Tela de título: REMASTER toca `title_fm` (Solar Beard, «Tears of Longing and Bravery», loop, ~−14,4 LUFS, ogg/mp3 192k como o `stage1_fm`); ORIGINAL e REALISTA seguem com o PSG one-shot da MSX.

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

## PAM-29 — Coração amarelo (poder, ROM 03:B35E / 02:929F)

Coração amarelo (cor 0A, `E0C0 = 4`): `E1F1 = 1` e `E1F2 = 0x0400` (**1024 ticks ≈ 17,1 s**), som `0x28` e depois a música de
invencibilidade (na ROM o jingle `0x5C`; no remake a faixa Suno do Saulo, *Level Up Now*, a mesma nos três modos de música).
A faixa (~22,4 s úteis, loop do corpo em 7,22–22,41 s com crossfade de 120 ms) cobre o poder sem repetir; se um dia durar mais,
o loop entra sozinho. No fim ela some em 0,25 s (não corta) e a música da fase recomeça (`02:9493`). **Sem pontos e sem mudar
velocidade/física**. Durante o poder Penta tem as partes escuras em arco-íris (a ROM grava `contador & 15`, F…0, nos sprites
pretos `EE83/EE87/EE8B/EE8F` a cada tick — aqui um tom suave + brilho, sem as estrelinhas). Nos últimos `0x80` ticks toca o bip `0x1B`
a cada 16 ticks. Os ficheiros `assets/audio/yellow_invincible.{ogg,mp3}` não vão no espelho público até o Saulo autorizar;
sem eles o poder segue (arco-íris, bips, parar/voltar a música da fase), só sem a faixa de invencibilidade.
Na ROM o poder só protege contra **inimigos** (`01:7170/726B/73CB/759F/767D`: o inimigo morre, `0x1A`, +300); as crateras, rachaduras,
buracos e fendas da Fase 1 **não** leem `E1F1`, então no remake o amarelo também não os evita (`MSX_CFG.yellowShield = true`
liga o escudo, fora da ROM). Enquanto o poder está ativo a troca de cor ao pousar pula ciano/amarelo (`03:BBD6`).
Teste: `__game.giveYellow()`, `__game.spawnHeart(3)` (0 magenta · 1 verde · 2 ciano · 3 amarelo), `__game.yellow`.

## PAM-30 — Coração azul / ciano (voo, ROM 03:B331 / 02:9EAD / 02:9FC9)

Coração ciano (cor 03, `E0C0 = 3`): `E203 = 0x0F`, `E1F0 = 1`, timer `E1F4 = 0x0400` (**1024 ticks ≈ 17,1 s**), `E204 = 0x70`
(Penta 32 px acima da pista), duas sprites cinza 16×16 (padrões `0x70/0x74`) 29 px abaixo dele formam a **nuvenzinha**; sons `0x28` e
depois a música de invencibilidade (`0x5C`, no remake a faixa do Saulo, a mesma do amarelo). **Sem pontos e sem mudar a velocidade.**
- **Voo**: a tecla de pulo *bate asas* (tabela `02:9C74`: −4,−3,−3,−2,−2,−1,−1,−1,+1,+2,+3,+4 px a cada 4 ticks, depois cai 1 px/tick);
  teto 80 px; sem bater asas ele sobe um pouco (−17 px) e pousa em ~1,4 s. Se tocar a pista (Y ≥ 0x91) o voo acaba.
  A direção e a velocidade são as da corrida normal (`02:A84B/A87A`). A cada batida troca a cor do coração (ciano/amarelo pulados durante o poder).
- **Imune** a rachaduras, buracos secretos e fendas (`01:7205/72C4/7317` exigem `E203 == 0`); só as **crateras** ainda pegam se ele estiver a ≤ 8 px da pista.
- **Pose**: em cima da nuvem o Penta fica parado (sem andar/balançar), só **se inclina para o lado em que ele vai** (quadros MSX 0 reto / 1 esq. / 2 dir.).
- **Fim**: ao zerar o timer (ou na linha de chegada) a nuvem some, a música da fase volta (`02:9493`) e ele desce 3 px/tick (`E203 = 0x11`)
  com o som `0x20` ao tocar o chão. Nos últimos `0x80` ticks toca o bip `0x1B` a cada 16 ticks.
- Escala: 0,05 unidades de modelo por pixel da ROM (inicia a 1,6 · teto 4,0). Teste: `__game.giveCyan()`, `__game.cyan`, `__game.setCyan({px, ticks})`.

## PAM-31 — Peça de chegada MSX: plataforma + 2 estátuas de gelo (ROM `E0A5 = 2`, `06:661A`)

A chegada (DIST 0) deixou de ser o arco com faixa: agora é a peça da cena final do MSX — **uma plataforma hexagonal baixa** (topo branco,
borda azul, base vermelha) com **duas estátuas de pinguim alado** de gelo (azul-claro, brilho/realces brancos, bico, olho preto, asas grandes
varridas para trás), de frente uma para a outra; o Penta para no meio, entre elas. `js/GoalPlatform.js`: **uma só estátua** é modelada
(`makeStatue`, material `MeshPhysicalMaterial` com clearcoat/ior de gelo) e a segunda é um **clone espelhado** (`scale.x = -1`) que
compartilha geometria e material. A lógica de fim de fase foi mantida (ROM: ao chegar em DIST 0 `06:661A` grava `E0A5 = 2`, cancela o
voo ciano e o jogo para a corrida, toca a fanfarra `0x86/0xB0`, soma o bônus de tempo e mostra o resultado): o Penta ainda desacelera
em 80 ticks e comemora — só que agora o percurso é ajustado (`G.clearScale`) para ele parar exatamente no centro da plataforma
(9,5 m depois da linha), subindo a rampa de 0,26 m e centralizando em x.

## PAM-32 — Comemoração de frente para a câmera (chegada)

No quadro de chegada do MSX o Penta está no meio da plataforma, **de frente para o jogador** (peito e bico visíveis). Não há no ROM
uma animação de comemoração em loop óbvia (a rotina em `00:5212` só carrega os tiles da peça de chegada; o still mostra ele parado).
No remake, depois de deslizar e parar no centro (80 ticks), ele **vira suavemente 180°** (48 ticks, ease) para ficar de frente para a
câmera e entra numa comemoração em loop: nadadeiras levantadas batendo juntas, pulinhos baixos (~0,2 m), cabecinha acompanhando o ritmo
e o bico aberto, olhos abertos e alegres. O painel “FASE CONCLUÍDA!” aparece no tick 136 (depois da virada). No **desktop** o painel
sobe (para o rosto do Penta ficar visível embaixo); no **celular** (layout retrato/toque e o `@media (max-width: 900px)`) o painel
permanece exatamente no centro, e a câmera de fim de fase não muda.

## PAM-33 — Estátuas e plataforma de mármore

- `js/GoalPlatform.js` refeito: as duas estátuas do pinguim alado e a plataforma hexagonal agora são de mármore polido (cinza claro, veios cinza escuros e veios finos dourados/marrons, verniz `clearcoat`).
- Textura de mármore 100% procedural (canvas 512² com ruído fbm/ridged, periódica) aplicada por mapeamento triplanar no espaço do objeto (sem UVs) via `onBeforeCompile` em `MeshPhysicalMaterial`. Sem assets externos.
- Estátua (UM modelo só, a segunda é um clone espelhado `scale.x = -1`): pinguim gordinho sentado, cabeça redonda, olhos em fenda sob sobrancelha pesada, bico largo de pato levemente aberto, "V" dourado na barriga, nadadeiras curtas, pés grandes de dedos grossos sobre base baixa e um leque de penas curvas em camadas atrás/acima do corpo.
- Plataforma sem o topo branco/borda azul: tudo mármore. Fluxo de fase concluída, celebração de frente e posição dos painéis inalterados.

### PAM-33b — refinamento pela imagem de referência

- Asa refeita: UMA asa grande atrás das costas feita de lajes grossas de pedra esculpida (bordas arredondadas): meia-lua principal, primárias curvas em arco sobre a cabeça e penas arredondadas/recortadas empilhadas na borda de trás.
- Sem "V" dourado: a barriga tem apenas um babador/colar em relevo sutil no mesmo mármore. Olhos viram duas fendas verticais pequenas, sobrancelha menos pontuda.
- Mármore mais suave: base cinza-esbranquiçada, veios cinza finos, fios dourado-amarronzados raros e nuvens cinzas discretas; polido sem aspecto de cromo (roughness 0.3, clearcoat 0.45, envMapIntensity 0.42).

## PAM-34 — Estátuas = modelo GLB do Saulo (mármore, pinguim alado)

- `assets/models/winged_penguin_statue.glb` (≈1,7 MB): o modelo `statue_saulo_v2.glb` (Tripo, 1,48 M triângulos, 45 MB) **sem alterar a forma** (sem corte de cauda, sem espelhar asa — já estava limpo e simétrico), só girado 180° para olhar para +z, base em y=0 e altura 3,7. Simplificado (quadric edge collapse que preserva UV) para **120 000 triângulos**, texturas 2048² em **webp** (cor, normal, metal/rugosidade), geometria comprimida com **meshopt**. O original de 45 MB fica fora do repositório/deploy.
- Decoder meshopt empacotado localmente em `vendor/meshopt_decoder.module.js` (MIT, sem CDN); `GLTFLoader.setMeshoptDecoder`.
- `js/GoalPlatform.js`: o GLB é carregado UMA vez (`loadStatueModel`), a estátua da esquerda é o objeto e a da direita um clone espelhado (`scale.x = -1`, geometria e materiais compartilhados) — as duas se olham. Material `MeshPhysicalMaterial` com os mapas do modelo (rugosidade ≈ 0,17 = polido) + leve realce de tons médios para a luz do jogo. A estátua procedural (`makeStatue`) ficou só como fallback se o GLB falhar.
- Mármore da plataforma reajustado ao modelo: cinza mais frio e veios escuros finos em forma de rachadura. Fluxo de fase concluída, celebração de frente do Penta e painéis inalterados.

## PAM-35 — nova trilha REALISTA (Saulo, "Run With Me")

- A faixa **REALISTA** (`suno`, na barra ORIGINAL | REMASTER | REALISTA; o padrão na primeira carga, sem preferência salva, é **ORIGINAL** / `psg`) passou a ser a nova música do Saulo,
  `work/incoming/stage1_music_saulo.mp3` (Suno, "Run With Me", https://suno.com/song/5b9404c4-776b-4cc0-ac93-196685336644).
  Os ficheiros do jogo continuam `assets/audio/stage1_suno.ogg` (Vorbis q6) / `.mp3` (LAME V2), então o carregamento, a
  preferência `penguin-audio-track-v2` e a troca de faixa não mudam. ORIGINAL (PSG) e REMASTER (FM) ficam iguais.
- Análise original (corte com loop 8,022–44,955 s, 45 s) foi substituída em PAM-37: a faixa toca **uma vez inteira**,
  sem loop e sem crossfade, a partir da fonte de 114,23 s. Detalhes em `manifest.json` → `stage1.suno`.
- Os binários `stage1_suno.{ogg,mp3}` (como os do coração amarelo) estão no `.gitignore` e **não** vão no espelho
  público (`gh_export`) até o Saulo autorizar; no checkout público a opção REALISTA cai no ORIGINAL. O zip de deploy
  do Saulo-PC inclui as faixas. O mp3 original fica só em `work/incoming/`.
- A lógica de música não mudou: no poder amarelo/ciano a BGM para (`bgm('stop')`) e entra a faixa de invencibilidade
  (`AudioEngine.playPower`); no fim ela some em 0,25 s e a BGM recomeça do início. No GOAL a BGM para e toca a fanfarra
  (`sfx('clear')`).

## PAM-36 — plataforma de chegada no tamanho do MSX

- A plataforma hexagonal era uma praça grande (14,8 × 9,2 m). Agora é uma faixa baixa e larga, só um pouco maior do que as
  duas bases das estátuas com o Penta no meio, como na tela de chegada do MSX: **9,9 × 3,6 m** por fora, topo 8,6 × 2,7 m,
  altura 0,42 m, com três degraus de mármore bem visíveis (cerca de o dobro da altura inicial) (o de cima mais claro, os de baixo um pouco mais escuros — as faixas
  branca/azul/vermelha do MSX, no mesmo material).
- As estátuas (GLB, altura 3,7 ≈ **1,56×** o Penta, dentro do intervalo 1,5–1,8×) ficam bem mais perto: `statueX` 3,05,
  com cerca de uma largura do Penta de chão de cada lado. Continuam viradas uma para a outra (inclinação ~50°) para o
  rosto permanecer visível. O Penta ainda para no centro, vira e comemora.
- `centerOffset` 6,5 m (antes 9,5) para a frente da plataforma menor cair no mesmo lugar da abordagem; o Penta aterra no
  topo (sem flutuar). A rampa de `goalLift` usa a superfície de cima.

## PAM-36c — Penta no meio da plataforma; câmera da comemoração um pouco mais longe

- O deslizamento de 80 ticks da chegada agora interpola **exactamente** até o ponto de parada
  (`G.clearStartS` → `G.clearStopS`), em vez de uma soma aproximada de 40 ticks que deixava o
  Penta um pouco à frente do centro, no lábio da frente da plataforma rasa.
- `GOAL_PLATFORM.stopBias` (0,18 m) puxa o ponto de parada um pouco para trás do centro
  geométrico, na direção das estátuas, para ele ler como estando no meio (frente-fundo e
  esquerda-direita) na câmera que olha a estrada, com uma faixa visível de mármore à frente
  dos pés. `goalLift` continua a sentá-lo no topo de 0,42 m (sem flutuar nem afundar).
  `G.x *= 0.95` continua a centrar na lateral.
- No **desktop** a câmera da comemoração afasta-se um pouco (`CELEBRATE_CAM`: back 8,8 → 12,2,
  altura 4,8 → 5,5) e passa a olhar para a plataforma (em vez de 22 m à frente), para a
  plataforma inteira, as duas estátuas e o Penta caberem folgados abaixo do painel elevado.
  No **celular / retrato** a enquadramento da follow-cam não muda (o painel continua centrado).

## PAM-37 — corações fiéis ao MSX; REALISTA sem loop (28/11/2026)

- Corações da fase 1 (despacho `03:B2D9`, tabela `03:B30B`):
  - **Magenta** (`03:B313`): som `0x26`, +1000 pontos (BCD `DE=0x1000` em `09367h`). Sem turbo.
  - **Verde** (`03:B31E`): TIME +50 (BCD `E08B += 0x50` com DAA), som `0x27` (`sfx.green`). Sem pontos e sem turbo.
  - **Ciano** (`03:B331`): voo, `E203=0x0F`, teto 80 px, 1024 ticks (~17,1 s), sons `0x28` + `0x5C`; pouso `0x20`.
  - **Amarelo** (`03:B35E`): invencibilidade visual 1024 ticks, mesmos `0x28` + `0x5C`; aviso `0x1B` nos últimos 0x80 ticks. Sem escudo de obstáculos na fase 1.
  - Qualquer cor é ignorada se `E203` for 3 (tropeço), 8 ou `0x0A` (sala). O item de velocidade `E160` é da loja, não do coração.
- Peixe (`03:B3F3` / `B464`): +1 peixe, **+10 pontos** (`DE=0x0010`), som `0x0C`. Não coleciona em tropeço, queda ou sala.
- **REALISTA** (`stage1_suno`): a faixa do Saulo ("Run With Me") volta a ter a duração completa (**5.035.714 amostras @ 44,1 kHz, 114,189 s**), −14,0 LUFS / −1,5 dBTP, **sem loop e sem crossfade**. Toca do início ao fim e fica em silêncio; um novo run (ou o fim do poder amarelo/ciano) recomeça do 0. ORIGINAL e REMASTER continuam com o loop 22,400–71,967 s. A faixa do coração amarelo (`yellow_invincible`) mantém o loop 7,221–22,411 s (ver relatório).

## PAM-38 — Lojas da fase 1 (gruta de gelo 3D, ROM salas 3/4) (28/11/2026)

- Buracos da ROM: loja boa no DIST **483 (esquerda)** e **327 (direita)**, loja "do mal" no DIST **183 (direita)**. Cair no meio do buraco entra direto (como antes); TIME fica congelado lá dentro.
- Linha do tempo capturada no openMSX (`work/shopcap/`): um único `sfx('shop_enter')` no buraco da estrada, a captura original `0x92` intro + `0x1F` no pouso (mesmo ficheiro, 2,104 s, frames 1940–2086). A queda visual na grotto dura 36 ticks (0,60 s). O `0x1F` da ROM é um efeito distinto no pouso (+96), mas já vai embutido nesse jingle — não há um segundo `sfx()`. Texto + música da loja em +148 (`0x6B` boa / `0x6E` do mal). Na saída: jingle `0x9B` / `0x9E`, +154 Penta volta ao buraco da estrada (`0x95`), mesma DIST, mesmo X, velocidade 23, peixes/corações no ar apagados, música da fase recomeça e é preciso apertar ESPAÇO para sair do buraco.
- Cena: câmera travada, esquimó 3D (barba branca, cajado; parka verde com vermelho na boa, roxo/magenta na do mal) com animações de espera, fala, cumprimento, "sim" e "não"; balcão curvo de gelo, 5 itens 3D girando em pedestais, preço em peixes embaixo; escada de saída + placa SAIR; caça-níquel decorativo (não jogável).
- Preços: botas 19, chapéu-hélice 15, pistola 10, sino 17, pena dourada 23; loja do mal exatamente 2× (38/30/20/32/46).
- Controles na loja: `←` `→` movem o cursor (itens já comprados são pulados, dá a volta), `Espaço` / `A` compra ou confirma SAIR. Sem peixe suficiente: som `0x25`, nada é comprado. Cursor `0x23`, compra `0x24` (o cursor avança sozinho).
- Efeitos (permanentes até um novo jogo — o remake não tem vidas):
  - **Botas** (`E160`): velocidade máxima 6 → 4.
  - **Chapéu-hélice** (`E161`, `02:9809`): pulo mais alto; segurando ESPAÇO continua subindo. O chapéu aparece na cabeça do Penta.
  - **Pistola** (`E162`, som `0x0A`): `M` / botão B, um tiro por vez, 24 ticks. A fase 1 não tem inimigos.
  - **Sino** (`E166`, som `0x31`, 3 badaladas): toca uma vez quando o warp é armado no DIST 260 (só nesta fase).
  - **Pena dourada** (`E16F`): dá para mudar a direção no ar.
- Diálogos via i18next (`js/i18n.js`): pt-BR por padrão, `?lang=en` mostra o texto original da ROM ("MAY I HELP YOU? GET WHATEVER YOU LIKE." etc.).
- Teste: `capture-shop.py` (entra nas duas lojas, compra com e sem peixe, sai, confere os efeitos). Capturas em `work/screenshots/shop_*.png`.

## PAM-39 — novas faixas REALISTA do Saulo (fase, chegada, loja) (29/11/2026)

- A música **REALISTA** da fase 1 (`stage1_suno.{ogg,mp3}`) passou a ser **Forest Path** (Solar Beard, álbum *40 years of Penguin Adventure*, 2026; fonte `work/incoming/saulo_stage1_new.mp3`). **7.678.692 amostras @ 44,1 kHz, 174,12 s**, −14 LUFS / −1,5 dBTP, **sem loop e sem crossfade**: toca do início ao fim e silencia. Um novo run recomeça do 0. ORIGINAL e REMASTER continuam com o loop 22,400–71,967 s.
- **Jingle de chegada** (`stage_clear_suno.{ogg,mp3}`, "Button Press", 7,608 s, one-shot): no modo REALISTA, ao alcançar o GOAL a BGM da fase para e toca esta faixa uma vez. Não toca junto com o fanfarra MSX (`sfx('clear')`, `0x86`+`0xB0`) — esse continua nos modos ORIGINAL / REMASTER, e também é o fallback se os ficheiros REALISTA faltarem.
- **Música da loja de peixes** (`shop_suno.{ogg,mp3}`, "Deep Space Exploration", 124,514 s, one-shot): no modo REALISTA toca na loja boa e na loja "do mal" da fase 1 (há só uma faixa). ORIGINAL / REMASTER mantêm as capturas PSG (`shop_good_psg` / `shop_grim_psg`, `0x6B` / `0x6E`, com loop). A BGM da fase continua a parar na entrada (`bgm('stop')`) e a recomeçar na saída (`bgm('restart')`, ROM `0x44`). Se `shop_suno` faltar, o REALISTA cai na captura PSG.
- Os binários novos estão no `.gitignore` (como `stage1_suno` e `yellow_invincible`) e não vão no espelho público; o zip de deploy do Saulo-PC inclui-os.

## PAM-46 — neve Konami sem hitch (02/12/2026)
- A neve ainda travava no começo porque, por baixo do splash, o boot importava `main.js` / `TitleScene.js` (grafo do jogo, decode de áudio e GLB) e isso gerava long tasks de ~1 s na thread principal. Agora esse carregamento pesado só começa depois de o splash Konami ser dispensado; enquanto a neve corre, não há parse/decode pesado. O ecrã de carregamento e o título (só quando está completo) mantêm-se.

## PAM-45 — hitch da neve no splash Konami (02/12/2026)
- A neve da intro travava e saltava no começo (compile/upload do shader dos pontos e dt grande). Agora a cena (logo + flocos) é compilada e desenhada parada uma vez antes da animação, e um dt grande depois de um hitch é ignorado (sem avançar a neve).

## PAM-44 — volume da música da Start Screen (MSX) (02/12/2026)
- A faixa `title_psg` estava mais alta do que as outras músicas MSX/PSG (ficheiro a **−14,43 LUFS** contra −15,97 da fase 1 e ~−16,8 da loja/mapa). Foi normalizada para **−16,5 LUFS** (mesmo encoding: mono, Vorbis q4 / MP3 96k). O ganho de reprodução 0,85 (igual aos outros cues) mantém-se.

## PAM-43 — neve no splash Konami; logo quase parado (02/12/2026)
- A tela Konami ganhou um efeito leve de neve caindo (`js/KonamiSplash.js`): flocos brancos suaves, tamanhos variados, queda bem mais rápida, em diagonal para a direita (~25°; 44 flocos no desktop, 28 no telemóvel) com uma deriva leve, alguns à frente e outros atrás do logo. Fica sutil para o logo continuar legível.
- O giro de entrada do logo foi retirado. No lugar, um balanço/flutuação muito lento, de só uns graus, quase no sítio.

## PAM-42 — logo Konami 3D no splash (02/12/2026)
- O logo Konami da primeira tela deixou de ser o bitmap 162×48 e passou a ser uma extrusão 3D (`js/KonamiSplash.js`, `ExtrudeGeometry` com bevel leve). Os caminhos vêm do vetor do remake do Hinotori (`hinotori/web/konami.js`: as duas faixas em S, o «KONAMI» com o shear itálico e o ®). Tudo branco, fundo MSX1 `#5455ed` (inalterado). O prompt «Tecle algo para começar» e o gesto de início (qualquer tecla, clique, toque ou botão do controle) permanecem.

## PAM-41 — Forest Path mais curta (02/12/2026)
- Saulo trocou a faixa **REALISTA** da fase 1 pela mesma **Forest Path** (Solar Beard, álbum *40 years of Penguin Adventure*), com cortes para ficar mais leve e mais curta. **6.642.082 amostras @ 44,1 kHz, 150,614 s**, −14,0 LUFS / −2,22 dBTP, **sem loop e sem crossfade** (toca do início ao fim e silencia; um novo run recomeça do 0). Fonte `work/incoming/saulo_stage1_forest_path_cut.mp3`. Encoding inalterado: Vorbis q6 / LAME V2. O crédito no painel **FASE CONCLUÍDA!** permanece.

## PAM-40 — crédito de "Forest Path" (Solar Beard) (29/11/2026)

- A faixa REALISTA da fase 1, **Forest Path**, é de um usuário do Reddit (nome artístico **Solar Beard**, álbum *40 years of Penguin Adventure*, 2026). Ele autorizou o uso com a condição de ser creditado nos créditos do jogo.
- O crédito aparece no painel **FASE CONCLUÍDA!** (fim da fase 1), em pt-BR e en (`js/i18n.js`, `?lang=en`): «Fase 1 (Realista): "Forest Path" — Solar Beard (álbum 40 years of Penguin Adventure), usada com permissão». Não aparece na tela de título nem no carregamento (atrapalhava o logo). O texto fica no código público mesmo quando o ficheiro de áudio não vai no repositório.

## Tela de título 3D (build 20261202-b8e2c417)
O canvas da tela de título fica oculto (opacidade 0) enquanto carrega; créditos e o © ficam visíveis no fundo opaco. Quando tudo está pronto (assets, texturas, compile/IBL e o primeiro frame completo do título), a cena aparece de uma vez com um fade curto e o prompt «PRESSIONE ESPAÇO».

A tela de carregamento / título agora é uma cena 3D (`js/TitleScene.js`, canvas próprio dentro de `#loader`): céu noturno com estrelas piscando e Via Láctea pontilhada, iceberg distante no mar com o logo 3D «PENGUIN ADVENTURE» em cima (letras salmão com contorno escuro; fonte Alfa Slab One, OFL, subconjunto em `assets/fonts/`), reflexo na água, Penko dentro de um coração amarelo à direita, banquisa com blocos de gelo no canto inferior esquerdo e o Penta (`penta.glb`) de costas olhando o mar, com sombra longa. A caixa «PUSH SPACE KEY» (i18next: `title.*`; «TOQUE NA TELA» em telas de toque) substitui o painel antigo; Só a tecla Espaço, o botão X do controle Xbox (`buttons[2]`, borda de subida) ou um toque em aparelho de toque iniciam o jogo. Clique do mouse e as outras teclas não iniciam. O splash Konami continua aceitando qualquer tecla, clique ou toque.

### Splash + MSX title tune
- First screen: a 3D extruded Konami logo (Hinotori vector paths, white, slight bevel, background `#5455ed`) with "Tecle algo para começar" / "Press any key to start" / "Toque para começar". The first key, click, tap or pad button unlocks Web Audio, opens the 3D title and starts the MSX title tune (PSG capture, one-shot, ~9 s; every music mode uses it — there is no REALISTA title track). Starting the game stops it. `?splash=0`, `?autostart=1`, `?nogate=1` or `?manual` skip the splash.
- `assets/audio/title_psg.{ogg,mp3}` is a Konami PSG capture: keep it out of the public repo like the other PSG audio (`work/titlecap/render_title_audio.py` rebuilds it).

### Start sequence: blink + jingle + stage map
- Pressing start on the title (PUSH SPACE KEY): the prompt blinks while the MSX level-select jingle plays (PSG capture, 0.98 s; the title tune is stopped first), then the stage map (MSX mode 4 is up for 412 frames = 6.87 s with its own 6.5 s PSG tune; the map is not skippable), then ~0.5 s of full black, then the stage as before. `?intro=0`, `autostart` and the test API skip the whole intro.
- The title tune only starts once everything has loaded (loading panel gone, 3D title rendering).
- **Stage map = 3D parchment scroll** (`js/MapScroll.js`, own canvas `#sm-canvas` inside `#stagemap`, opaque dark backdrop from the first frame): wooden rollers with brass caps and a paper sheet are real three.js geometry. The closed scroll rises from the bottom-left, unrolls at mid-screen (rollers move apart, the sheet grows, curved bend at the roll edges), then Penta (`penta.glb`, run cycle in place) pops in at the upper left and the game's own 3D logo (`makeLogo` from TitleScene.js) drops in at the top centre. Timeline: rise 0.1–1.1 s (snappy ease-out), unroll 1.1–2.9 s, Penta 2.75 s, logo 3.05 s; the map stays 6.87 s, not skippable, then 0.5 s black, then the stage. The illustration inside the sheet is a flat texture, `assets/title/map_scroll.webp` (PARTIDA/CHEGADA are baked into it, pt-BR only). TIME/DIST/fish and STAGE/LIVES stay as localized HTML in the corners. The old 2D VRAM redraw (`map_bg.webp`, `map_penta.png`) moved to `work/titlecap/old_map/`.
- Audio: `start_jingle_psg.*`, `map_tune_psg.*` are Konami PSG captures (gitignored, rendered by `work/titlecap/render_level_audio.py`).
- The title logo is locked to the composition scale (same factor as iceberg / heart); on narrow screens the whole far scene shrinks together.

### Title ice
- Ice on the shelf, the iceberg and the floating chunks uses [Snow 02](https://polyhaven.com/a/snow_02) from Poly Haven (CC0): albedo, normal (OpenGL) and roughness, downscaled to 1K WebP, as a MeshPhysicalMaterial with a slight blue tint, a normal map, roughness, clearcoat and a hint of sheen.

## PAM-47 — sala secreta WARP (caverna de gelo) da Fase 1 (02/12/2026)

- Entrada: fenda larga do DIST 250 (colisão 237), cair no meio e apertar ↓ (ROM `01:7205/72C4`, secreto `0D:B076` → sala `E0A2=2`, modos `E000` 10/11). Teste: `__game.warpTo(262,{x:0}); __game.openWarpRoom()`.
- Linha do tempo medida no openMSX (`work/rA.log` + VRAM `work/vram/rA-f*.bin`): afunda 68 ticks (E203=0x12) → tela preta → queda (E203=0x11; no remake a queda dura o jingle 0x1F, 30 ticks) → corre pelo túnel com um DIST próprio 150→0 (450 ticks, TIME congelado) → escada amarela desce do teto → Penta sobe (E203=0x1B, 321 ticks no total) → volta à estrada no DIST 280 da **Fase 6** (curvas da Fase 6, velocidade 23, TIME mantido). HUD «-WARP-» pisca no lugar de DIST.
- Remake: `js/WarpCave.js` (túnel 3D facetado, gelo Snow 02 com tom lilás/azul do MSX, chão ciano, IBL da grotto, Penta caindo com um único `shop_enter`, parado ao fundo quase imóvel, escada). Como a Fase 6 não existe (`WARP_STAGE6=false`), a saída recoloca Penta na fenda (mesmo DIST/X da Fase 1, velocidade 23) com aviso na tela.
- Não verificado (sem openMSX na box, sem PSG regs da sala): id do som de entrada/subida e se existe música própria; usamos `0x92`/`0x1F`/`0x95` da loja e nenhuma música na sala (nenhum modo tem faixa de caverna). O `0xC5` do `sfx('warp')` antigo é o jingle da fase bônus (`A2=1`), não deste warp.

## PAM-48 — música e velocidade da sala WARP (02/12/2026)

- Música: faixa oficial **Warp Cave** (VGMRips pack *Penguin Adventure (MSX)*, faixa 18, `18 Warp Cave.vgz` sha1 `e8bfb53a8784716dcc84b49b81cd1816d4847476`, rip de Sonic of 8!; compositores Yoshinori Sasaki e Kenichi Matsubara). 11,401 s, sem loop (`loop_samples = 0`), renderizada no mesmo modelo AY-3-8910 do `title_psg`, loudness ≈ −16,7 LUFS (alvo −16,5, como o título). Toca em ORIGINAL, REMASTER e REALISTA (não há versão remasterizada nem REALISTA). O jingle curto de queda é o efeito ROM **0x1F** (`02:8618`, captura `shopcap/cap_music` frames 2036–2064, 29 frames, 0,506 s, `assets/sfx/warp_fall.wav`): começa no primeiro tick visível da queda (`WARP_T.drop` = 96) e a queda dura exatamente esse jingle (30 ticks, `land` = 126). A faixa 18 **Warp Cave** começa no pouso, no início da corrida no túnel, e para na saída; a BGM da Fase 1 volta com `bgm('resume')`.
- O `0xC5` do `sfx('warp')` continua sendo o jingle da fase bônus (modo `E000=8` em `02:8530`), não esta faixa. Ids de música da ROM são `≥ 0x3B` (driver em `work/sfx/extract_sfx.py`).
- Velocidade do túnel: `WARP_T.runSpeed` 9 → **80 m/s**, igual ao MSX (`E4C0 = 2` em `02:85F1`, `work/rA.log` SPD=2, 150 DIST em 450 ticks). A animação do Penta fica na corrida de alta velocidade (`speedMps(SP.top)` ≈ 34 m/s, pose aero) o tempo todo da corrida no túnel; o `speedVal` da estrada não muda.

## PAM-49 — Penta invisível na sala WARP (02/12/2026)

- Causa: em `renderWarp` a animação de corrida no túnel usava `speedMps(SP.top)`, mas `STAGE1.speed` não tem `top` (a velocidade máxima da estrada é `SP.min`, speedVal 6, ≈ 34,29 m/s). `undefined` virava `NaN`, o `BodyPivot` recebia rotação `NaN` (`lean`) e o corpo/nadadeiras desapareciam; os pés e a sombra (fora do BodyPivot) continuavam visíveis. O `lean` em NaN não se recuperava, então só os pezinhos acompanhavam a escada e a volta à estrada. Loja e queda normal na fenda não usam `SP.top`, mas um `lean` já envenenado também as deixaria só com os pés.
- Correção: `speedMps(SP.min)` na corrida do túnel; `Penguin.update` e `damp` rejeitam valores não finitos para o lean/squash/ciclo voltarem ao normal sozinhos.

## PAM-50 — WARP: barrancos MSX, tamanho do Penta, escada que sobe (02/12/2026)

- Chão: a mesma largura da estrada da Fase 1 (`TRACK_CFG.roadHalf` = 12 m); os barrancos começam nas bordas, como no MSX.
- Paredes: o túnel do MSX (`work/shop_ref/msx_stage1_warp_cave*.png`) são barrancos de gelo em faixas concêntricas onduladas (azul-royal `#5455ed`, azul-claro `#7d76fc`, preto `#000000`), com beira irregular no chão ciano `#42ebf5`. A geometria deixou de ser um tubo de cristais altos; agora são bancos baixos e inclinados que se fecham num arco, com a textura Snow 02 pintada por vertex colors nessa paleta.
- Tamanho: Penta usa a escala da estrada (`1.22`) e a câmara do `CAMERA_CFG` (fov 56, height 4.8, back 8.8, lookAhead 22), o mesmo enquadramento relativo da Fase 1.
- Final: a escada amarela desce no centro; o Penta corre até ela, agarra (pose de segurar, sem subir degrau a degrau) e a escada sobe levando-o embora (modo 11, E203=0x1B).

## PAM-51 — WARP: barrancos de terra, lâmpadas, escada da loja (02/12/2026)

- Paredes: terra/rocha irregular com textura de dirt da Fase 1 e tom azulado; sem faixas de cor. Pedras baratas na base. Chão continua na largura da estrada (`TRACK_CFG.roadHalf`).
- Luz: túnel escuro, lâmpadas quentes no teto a cada 20 m. Bulbos emissivos + poças no chão rolam com o túnel; 2–3 point lights recicladas seguem as lâmpadas mais próximas para o Penta ser iluminado ao passar (e continuar visível no trecho escuro).
- Escada: exatamente o construtor da loja (`makeShopLadder` em `js/Ladder.js`, comprimento 5,1 m, mesma largura). Sem objeto próprio de escada do WARP, e sem alargar.
- Câmara na subida: fica parada no enquadramento de antes do içamento; o Penta e a escada saem do quadro para cima, sem furar o teto.

## PAM-52 — WARP: jingle da queda 0x1F e abraço na escada (02/12/2026)

- Queda: jingle próprio, separado da faixa 18 (11,4 s). ROM `02:8618` `ld a,01fh / call 0413ah`. Varredura descendente no canal C (período 64→92, +1/frame, 29 frames). `sfx('warp_fall')` no início da queda visível; `WARP_T.drop` 96, `land` 126, `runEnd` 576 (450 ticks de corrida depois do pouso). O `shop_enter` (0x92 do buraco) é parado nesse tick para não tocar o 0x1F embutido. Em seguida `AE.playWarp()` com a Warp Cave da corrida.
- Corrida no túnel (confirmado em `work/rA.log`): do pouso (M=5, DIST 150, E203=0) até a escada começar a descer (M=11, E203=0x1B) são **450 frames** (7,50 s @ 60 Hz), DIST 150→0 quase sempre 3 ticks por DIST. O remake usa esses 450 ticks (`runEnd` 576 − `land` 126); a descida e o jingle `0x89` começam nesse instante (`ladderIn` 0), como no MSX.
- Escada (som): ROM `02:86BA` `ld a,089h / call 0413ah` **uma vez**, no início do modo 11, quando E203 passa a 0x1B (começo da descida). O handler `03:A7C8` (descida, 16 ticks de espera, subida) **não** chama `0413ah` de novo. O `0x89` é um jingle agudo (~2330 Hz, volume 10→8→6, 316 frames / 5,27 s) que cobre a descida e a subida. No remake: `sfx('warp_ladder')` no primeiro tick da descida (`ladderIn`), em PSG em todos os modos; a Warp Cave cede a vez (como o jingle substitui o BGM na ROM). O `shop_climb` (0x95) no agarrar foi retirado — era um placeholder. A animação da escada segue o jingle (o wav não é cortado nem retemizado): descida `ladderIn` 0 → `ladderOut` 154 (frase aguda 0–153, 22×7 frames); agarrar/`warp_grab` em 154 (tóin); içamento `rise` 175 → `top` 312 (segunda frase aguda 175–311). No MSX (`work/rA.log`) a descida dura 152 frames, a espera 16 e a subida ~152 (E203=27 por 320 frames, Y começa a subir no frame 169); o remake anterior (`ladderOut` 145, `grab` 200, `rise` 248, `top` 300) tinha a subida com só 52 frames, então o segundo agudo (frame 175 do wav) soava cedo demais.
- Agarrar (tóin): também **não** há um segundo `call 0413ah` no agarrar (`03:A800` só inicia os 16 ticks de espera e troca a pose). O «tóin» curto é a frase do canal B do mesmo jingle `0x89` (id da tabela `0x8A`, dados em bank15 `B2DA`): 21 frames (~0,39 s) começando no frame 154 do `0x89`, no fim da descida de ~152 frames no MSX. Extraído para `assets/sfx/warp_grab.wav` (mesmo modelo AY do `warp_fall`) e tocado uma vez em `r === WARP_T.grab` (154, no fim da primeira frase aguda / descida, como no MSX). O loop agudo do `0x89` continua (o `warp_grab` não é exclusivo). A frase embutida no meio do `warp_ladder.wav` permanece silenciada para não dobrar o tóin. Os wavs de sfx passam a ser pedidos com `?v=` do build (o `force-cache` do SfxEngine, sem versionar, servia o `warp_ladder` antigo com o tóin no frame 154).
- Escada: o Penta abraça os corrimãos com as nadadeiras, segura um tempo e é içado ainda nessa pose; a câmara não acompanha a subida (PAM-51).

## PAM-53 — WARP: escada à frente, içamento preso, luz das lâmpadas (02/12/2026)

- Escada: do lado longe do Penta (mais longe da câmara, `LADDER_Z` −0,82, ele fica 0,82 m mais perto da câmara que os corrimãos, com folga na barriga). No fim da corrida ele para onde está; a escada desce no X dele e no Z longe, e ele só a abraça — não caminha até ela. A base chega ao chão. A escada do WARP usa o mesmo modelo da loja em escala 2× (mais larga, degraus maiores); a da loja em si não muda. Três segmentos empilhados para o topo sair do quadro.
- Abraço: no agarre as nadadeiras ficam presas nos ombros, à altura do peito/ombro, segurando os corrimãos. No içamento a pose sobe para o abraço alto já aprovado, com transição suave. Ao sair do WARP (e em todo `update` fora do abraço) posição/rotação/escala das nadadeiras voltam ao rig de repouso, para não vazar para a Fase 1. No içamento o Penta é filho da escada (`holdPenta`), `jumpY` 0, sem squash — sobe com o mesmo Y, sem deriva.
- Queda (som): `shop_enter` (0x92 no buraco) é cortado aos 0,80 s, antes do 0x1F embutido (1,60 s). O `warp_fall` (0x1F) toca uma só vez no drop visível.
- Luz: túnel mais legível, ainda com clima. A abóbada é bem mais alta (`ARCH_H` 10,8, era 6,6); as lâmpadas sobem com ela e também iluminam o teto (spot para cima), para o alto não ficar preto. Cada lâmpada tem bulbo emissivo, halo e poça irregular. SpotLights com mais intensidade e alcance, Point fill no desktop, e um preenchimento frio baixo (hemisfério + ambiente) para barrancos, chão e teto entre as lâmpadas. Sem o facho visível (mesh de cone).

