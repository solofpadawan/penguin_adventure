# Penguin Adventure 3D

Remake hobby, não comercial, do **Penguin Adventure** (MSX1, Konami, 1986), feito por **Saulo Padovan**. A fase 1, **Trilha da Floresta**, roda no navegador com HTML5, [Three.js](https://threejs.org/) r170 e módulos ES puros. Não há etapa de build para jogar: qualquer servidor de arquivos estáticos serve.

O endereço canônico do jogo é [https://fliperama3d.com.br/penguin_web/](https://fliperama3d.com.br/penguin_web/).

![Penta na Trilha da Floresta — fase 1 do Penguin Adventure 3D](penguin_web/img/thumb.png)

## Como rodar localmente

Na raiz deste repositório:

```bash
python3 -m http.server 8080
```

Abra [http://127.0.0.1:8080/penguin_web/](http://127.0.0.1:8080/penguin_web/).

O mesmo vale com `npx serve .` (a pasta do jogo continua em `/penguin_web/`). Dá para servir só a pasta do jogo, porque os caminhos são relativos:

```bash
npx serve penguin_web
# ou: python3 -m http.server 8080   (com o terminal já dentro de penguin_web/)
```

Nesse caso a URL é a raiz do servidor (`http://127.0.0.1:8080/`). Não abra o `index.html` direto pelo disco (`file://`): os módulos ES e o áudio precisam de HTTP.

Para pular a tela de “pressione uma tecla”, use `?autostart=1`.

## Controles

Teclado:

| Tecla | Ação |
| --- | --- |
| `←` `→` ou `A` `D` | Direcionar o Penta |
| `↑` `↓` ou `W` `S` | Acelerar / frear |
| `Espaço` | Pular (só num toque novo, como no MSX) |
| `R` | Reiniciar |
| `Enter` | Jogar de novo depois do GOAL ou do TIME OVER |
| `M` | Som liga / desliga |
| `F` | Tela cheia |
| `L` | Liga / desliga a iluminação cinematográfica |

Toque (celular e tablet):

- Os controles na tela aparecem em aparelho de toque (`pointer: coarse`) ou no primeiro toque. `?touch=1` força; `?touch=0` desliga.
- Direcional de 8 direções à esquerda (direção e aceleração). Botão **A** à direita (pulo, o mesmo que Espaço).
- Botões pequenos abrem o seletor de música e a tela cheia.
- Em retrato, o jogo fica na faixa de cima e os controles logo abaixo. Um aviso pede para virar o aparelho.

Idioma da barra de música e do aviso de girar o aparelho: português se o navegador estiver em `pt`; inglês caso contrário. `?lang=pt` ou `?lang=en` força a escolha. O HUD (DIST, TIME, PEIXES) continua em português.

`?cinematic=0` começa com a iluminação padrão.

## Música

A barra de baixo tem três faixas. **REMASTER** é o padrão.

| Botão | O que é | No repositório público |
| --- | --- | --- |
| ORIGINAL | Música de PSG do MSX (Konami) | `penguin_web/assets/audio/stage1_psg.ogg` / `.mp3` e `stage1_psg_regs.bin` |
| REMASTER | Remaster FM estilo Mega Drive (YM2612) | `penguin_web/assets/audio/stage1_fm.ogg` / `.mp3` |
| REALISTA | Versão realista por Solar Beard | `penguin_web/assets/audio/stage1_suno.ogg` / `.mp3` |

As faixas REALISTA — «Forest Path» e as demais desse modo — são de **Solar Beard**, que as envia ao Saulo para inserir no jogo.

Os arquivos PSG (`stage1_psg.ogg`, `stage1_psg.mp3`, `stage1_psg_regs.bin` e as outras capturas: título, mapa, loja e WARP) estão no repositório, não no `.gitignore`. No build público o botão ORIGINAL aparece, porque as faixas são carregadas normalmente (o manifesto não marca mais `stage1.psg.available` como `false`).

## Estrutura

```
penguin_web/          jogo estático (é isto que o servidor publica)
  index.html          entrada; URL canônica fliperama3d.com.br/penguin_web/
  css/                estilo da HUD, do loader e da barra de música
  js/                 módulos ES (fase, Penta, áudio, toque)
  assets/             modelos, texturas, música redistribuível, efeitos
  img/thumb.png       imagem de divulgação (Open Graph)
  vendor/             Three.js r170 e pós-processamento, sem CDN
tools/                carimbador de versão, geradores de modelo, checagem da fase 1
package.json          dependência do Three só para regenerar vendor/ (não é preciso para jogar)
```

O diário técnico da fase 1 está em [`penguin_web/README.md`](penguin_web/README.md).

## Estado atual

- **Fase 1 — Trilha da Floresta:** jogável (pista, obstáculos, peixes, cápsulas, GOAL, TIME OVER, som e controles de teclado e toque).
- **Demais fases:** ainda não existem. O jogo original tem um continente inteiro pela frente; a ajuda mais útil é a próxima fase, em cima do mesmo motor (`js/Track.js`, `js/stage1Data.js` como referência da fase 1).

Ganchos para quem for testar no console, depois que o jogo carregou: `window.__game.getState()`, `window.__game.warpTo(dist)`, `window.__game.setGod(true)`.

## Como ajudar

Leia [CONTRIBUTING.md](CONTRIBUTING.md). Issues de bug e de ideia já têm modelo em `.github/ISSUE_TEMPLATE/`.

## Aviso

**Penguin Adventure**, **Penta** e a música original de PSG são da **Konami**. Este repositório é um projeto de fã, não oficial e não comercial. Não é afiliado à Konami e não inclui a ROM. As capturas PSG da trilha original estão no repositório, com crédito à Konami. As faixas REALISTA («Forest Path» e as demais desse modo) são de **Solar Beard**. A licença MIT em [LICENSE](LICENSE) cobre só o código e os assets originais deste remake, feitos pelo Saulo.

---

## English

**Penguin Adventure 3D** is Saulo Padovan's unofficial, non-commercial hobby remake of Konami's 1986 MSX1 game *Penguin Adventure*. Stage 1, Forest Path (*Trilha da Floresta*), is an HTML5 + Three.js (r170) page made of plain ES modules. There is no build step. Serve the repo with any static server and open `/penguin_web/`, or serve the `penguin_web/` folder itself. Do not open `index.html` via `file://`. Canonical URL: https://fliperama3d.com.br/penguin_web/

**Run:** `python3 -m http.server 8080` at the repo root, then http://127.0.0.1:8080/penguin_web/ . Add `?autostart=1` to skip the press-any-key gate.

**Controls:** arrow keys or WASD steer and set speed, Space jumps, R restarts, Enter continues after the goal or time over, M mutes, F is fullscreen, L toggles cinematic lighting. On-screen touch controls show on touch devices; `?touch=1` forces them and `?touch=0` hides them. `?lang=pt` or `?lang=en` sets the music-bar and rotate-hint language (the HUD stays in Portuguese). `?cinematic=0` starts in standard lighting.

**Music:** REMASTER (YM2612 FM) is the default. ORIGINAL (Konami PSG) and REALISTA also ship with the repo. PSG files (`stage1_psg.ogg`, `stage1_psg.mp3`, `stage1_psg_regs.bin`, and the other PSG cues) are in the tree, not gitignored; the ORIGINAL button is visible in the public build. REALISTA tracks — "Forest Path" and the others in that mode — are by Solar Beard, who sends them to Saulo for the game.

**Status:** stage 1 is playable. Later stages are not started. See [CONTRIBUTING.md](CONTRIBUTING.md).

**Disclaimer:** Penguin Adventure, Penta, and the original PSG music are Konami's. This is an unofficial non-commercial fan project and does not include the ROM. PSG soundtrack captures are in the repository, credited to Konami. REALISTA music ("Forest Path" and the other tracks in that mode) is by Solar Beard. The MIT license covers only the original code and assets in this remake.
