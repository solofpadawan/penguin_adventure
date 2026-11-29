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
- Coleta só com sobreposição 3D real (x, y e z) entre o corpo do Penta e o mesh, com folga pequena, ao pular alinhado. Cores MSX na ordem `03:BBD2`, só trocam ao aterrissar (`03:BBD6`): magenta 0D → verde 03 → ciano 07 → amarelo 0A. Efeitos de cada cor: ver PAM-37 (o turbo não vem do coração).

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

- A faixa **REALISTA** (`suno`, o padrão da barra ORIGINAL | REMASTER | REALISTA) passou a ser a nova música do Saulo,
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
- Linha do tempo capturada no openMSX (`work/shopcap/`): som `0x92` ao cair, Penta pousa em +97 (`0x1F`), texto + música da loja em +148 (`0x6B` boa / `0x6E` do mal). Na saída: jingle `0x9B` / `0x9E`, +154 Penta volta ao buraco da estrada (`0x95`), mesma DIST, mesmo X, velocidade 23, peixes/corações no ar apagados, música da fase recomeça e é preciso apertar ESPAÇO para sair do buraco.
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
