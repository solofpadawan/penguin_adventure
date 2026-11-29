/*
 * Bottom bar (Hinotori / King's Valley 2 web-remake mould): MÚSICA ORIGINAL (PSG) | REMASTER (FM Mega Drive) | REALISTA (Suno) · SOM · TELA CHEIA.
 * Captions/tooltips in pt-BR, English when the browser language is not Portuguese (labels *_en in AudioEngine).
 * Auto-hides after 2.5 s without mouse movement (body.idle), wakes on mousemove / touch.
 * Buttons never take focus (keyboard stays with the game) and their clicks never reach the start gate / canvas.
 * Keys: F = tela cheia (M is the gun key — Saulo: no mute shortcut; mute only via the SOM button).
 */
export function installAudioBar(AE) {
  const L0 = (AE && AE.labels) || {
    psg: { caption: 'ORIGINAL', title: 'Música original do MSX (PSG)' },
    fm: { caption: 'REMASTER', title: 'Remaster FM estilo Mega Drive (YM2612)' },
    suno: { caption: 'REALISTA', title: 'Música realista (versão Suno)' },
    group: 'MÚSICA',
  };
  const en = !/^pt/i.test(navigator.language || 'pt-BR');
  const pick = (o) => ({ caption: (en && o.caption_en) || o.caption, title: (en && o.title_en) || o.title });
  const L = { psg: pick(L0.psg), fm: pick(L0.fm || { caption: 'REMASTER', title: 'Remaster FM (YM2612)' }), suno: pick(L0.suno), group: (en && L0.group_en) || L0.group };
  const fsOK = document.fullscreenEnabled;
  const bar = document.createElement('div');
  bar.id = 'bar';
  bar.innerHTML =
    `<span class="lbl">${L.group}</span>` +
    `<button data-m="psg" title="${L.psg.title}">${L.psg.caption}</button>` +
    `<button data-m="fm" title="${L.fm.title}">${L.fm.caption}</button>` +
    `<button data-m="suno" title="${L.suno.title}">${L.suno.caption}</button>` +
    '<span class="sep"></span><button id="bMute" title="Som liga/desliga"></button>' +
    (fsOK ? '<span class="sep"></span><button id="bFull" title="Tela cheia (F)">TELA CHEIA</button>' : '') +
    '<span class="hint">F = tela cheia</span>';
  document.body.appendChild(bar);

  const trackBtns = [...bar.querySelectorAll('button[data-m]')];
  const muteBtn = bar.querySelector('#bMute');
  // Hide a mode whose files are absent (PSG in the public repo; REALISTA too until the Suno
  // binaries are approved for git). Saulo-PC has all three, so every button stays visible.
  const syncOptional = () => {
    if (!(AE && AE.ready && typeof AE.has === 'function')) return;
    trackBtns.forEach((b) => {
      const on = AE.has(b.dataset.m);
      b.hidden = !on;
      b.disabled = !on;
      if (!on) b.classList.remove('on');
    });
  };
  const paint = () => {
    const tr = AE ? AE.track : 'suno';
    trackBtns.forEach((b) => b.classList.toggle('on', !b.hidden && b.dataset.m === tr));
    const muted = AE ? AE.muted : true;
    muteBtn.textContent = muted ? '🔇 SOM' : '🔊 SOM';
    muteBtn.classList.toggle('muted', muted);
  };
  syncOptional();
  if (AE) {
    AE.on('track', paint);
    AE.on('mute', paint);
    AE.on('ready', () => { syncOptional(); paint(); });
    if (AE.ready) syncOptional();
  } else {
    bar.classList.add('noaudio');
    trackBtns.concat(muteBtn).forEach((b) => (b.disabled = true));
  }
  paint();

  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(() => {});
  };
  for (const b of bar.querySelectorAll('button')) {
    b.tabIndex = -1;
    b.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
  }
  for (const type of ['pointerdown', 'touchstart']) bar.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
  bar.addEventListener('click', (e) => {
    e.stopPropagation();
    const b = e.target.closest('button');
    if (!b) return;
    b.blur();
    if (b.dataset.m && AE) AE.setTrack(b.dataset.m);
    else if (b.id === 'bMute' && AE) AE.toggleMuted();
    else if (b.id === 'bFull') toggleFull();
  });
  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    // M is the gun key (Space jumps, M shoots); mute is only the on-screen SOM button
    if (e.code === 'KeyF' && fsOK) toggleFull();
  });

  let t = 0;
  const wake = () => {
    document.body.classList.remove('idle');
    clearTimeout(t);
    t = setTimeout(() => {
      if (!bar.matches(':hover')) document.body.classList.add('idle');
      else wake();
    }, 2500);
  };
  window.addEventListener('mousemove', wake);
  window.addEventListener('touchstart', wake, { passive: true });
  wake();
  return { bar, paint, wake };
}
