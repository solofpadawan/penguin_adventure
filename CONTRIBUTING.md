# Como contribuir

Obrigado por ajudar a terminar o Penguin Adventure 3D. O jogo é um hobby não comercial do Saulo Padovan. A fase 1 (Trilha da Floresta) está jogável; as outras fases ainda não existem. Pode escrever em português.

## Rodar

Não há build para jogar. Na raiz do repositório:

```bash
python3 -m http.server 8080
```

Abra http://127.0.0.1:8080/penguin_web/ . `npx serve .` ou `npx serve penguin_web` também servem. Não use `file://`.

`?autostart=1` pula a espera de tecla. `?touch=1` mostra o controle de toque no desktop. `?cinematic=0` desliga a iluminação cinematográfica. No console, depois do load: `window.__game.getState()`, `warpTo(dist)`, `setGod(true)`.

O script `tools/verify_stage1.py` é um ensaio antigo da fase 1 com Playwright. Ele espera um servidor já no ar e grava capturas num caminho fixo da máquina do Saulo; trate-o como referência, não como teste de CI.

## Estilo de código

- JavaScript puro, módulos ES, sem bundler, sem TypeScript e sem framework novo. O Three.js vendored fica em `penguin_web/vendor/` (r170). Não troque por CDN.
- Siga o estilo do arquivo que você for editar (tem módulo com classe e arquivo com IIFE). Comentários podem ficar no idioma que o arquivo já usa.
- Caminhos relativos a `penguin_web/`. A página precisa continuar abrindo em `https://fliperama3d.com.br/penguin_web/` e também num servidor local qualquer.
- Não coloque a ROM, dump de ROM, nem a música PSG original da Konami no commit. Os padrões `*_psg.ogg`, `*_psg.mp3` e `*_psg_regs.bin` estão no `.gitignore`.
- A faixa ORIGINAL só é pedida se `stage1.psg.available` for `true` em `penguin_web/assets/audio/manifest.json`. No git esse valor fica `false`. Se você tiver os arquivos na sua máquina, mude para `true` localmente e não faça commit disso.

## Carimbo de versão

`index.html` carrega cada módulo com `?v=<build>` (import map) para o navegador não misturar arquivos velhos. Depois de mudar qualquer coisa em `penguin_web/js/` ou `penguin_web/css/style.css`, rode na raiz:

```bash
python3 tools/stamp_version.py
```

Ele reescreve o import map, o `<meta name="build">` e os `?v=` de `style.css`, `AudioEngine.js` e `boot.js`. Inclua o `index.html` atualizado no mesmo commit. Sem esse passo, quem já jogou a versão anterior pode ficar com módulo em cache.

## Issues

Use os modelos em `.github/ISSUE_TEMPLATE/`:

- **Bug:** o que aconteceu, o que você esperava, passos, navegador, se foi teclado ou `?touch=1`, e o texto do console.
- **Feature:** a ideia e como ela ajuda a chegar na próxima fase. A fase 2 em diante é o buraco mais aberto do projeto.

Não abra issue pedindo a ROM ou a trilha PSG original. Esse material não entra aqui.

## Pull requests

1. Crie um branch a partir de `main`.
2. Mantenha o diff no assunto do PR. Uma fase nova pode ser grande; um ajuste de câmera não precisa arrastar arquivos de áudio.
3. Confira no navegador, servindo a pasta de verdade: a fase 1 ainda sobe, o console não ganha erro novo, e REMASTER / REALISTA continuam trocando com a ORIGINAL escondida.
4. Se mexeu em JS ou CSS, rode `python3 tools/stamp_version.py`.
5. Descreva o que mudou e como testar. Pode ser em português.

PRs que adicionem ROM, binário extraído de ROM ou `stage1_psg.ogg` / `.mp3` / `stage1_psg_regs.bin` não serão aceitos.

---

## English (short)

Play by serving the repo (`python3 -m http.server 8080`) and opening `/penguin_web/`. Plain ES modules, no build, Three.js r170 vendored under `penguin_web/vendor/`. Match the style of the file you edit. Do not commit the Konami ROM, ROM dumps, or the original PSG track (`*_psg.ogg`, `*_psg.mp3`, `*_psg_regs.bin`). Leave `stage1.psg.available` set to `false` in git.

After any change under `penguin_web/js/` or `penguin_web/css/style.css`, run `python3 tools/stamp_version.py` and commit the updated `index.html`.

Use the bug and feature issue templates. PRs should target `main`, keep stage 1 loading with no new console errors, and say how you tested. Portuguese is welcome.
