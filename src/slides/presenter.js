const keys = [
  ['→ ↓ Space PageDown Enter ／ クリック', '次へ'], ['← ↑ PageUp Backspace ／ 右クリック', '戻る'],
  ['左右にスワイプ', '前後へ移動'], ['Home ／ End', '最初 ／ 最後の場面'],
  ['F', '全画面'], ['A', '自動送り'], ['M', '消音'], ['N', 'メモの帯'], ['P', '別窓のメモ'],
  ['O', '一覧'], ['? ／ H', 'キーの説明'], ['. ／ B', '暗転'], ['Esc', '一覧と説明を閉じる'],
];
function element(tag, parent, cls, value) {
  const el = parent.ownerDocument.createElement(tag);
  if (cls) el.className = cls;
  if (value) el.textContent = value;
  parent.append(el);
  return el;
}
function setText(el, value) { if (el.textContent !== value) el.textContent = value; }

export function presenter(host, scenes, api, controls, thumbs) {
  const hud = element('div', host, 'talk-page');
  const strip = element('aside', host, 'talk-notes');
  const counter = element('small', strip), note = element('div', strip);
  const help = element('aside', host, 'talk-help');
  const table = element('table', help);
  for (const [key, label] of keys) {
    const row = table.insertRow();
    row.insertCell().textContent = key; row.insertCell().textContent = label;
  }
  const grid = element('section', host, 'talk-index');
  grid.setAttribute('aria-label', '場面の一覧');
  const buttons = scenes.map((scene, i) => {
    const button = element('button', grid);
    const img = element('img', button);
    img.alt = '';
    if (thumbs[i]) img.src = thumbs[i];
    element('span', button, '', scene.title);
    button.onclick = () => { grid.hidden = true; api.jump(i, 0); };
    return button;
  });
  const toast = element('div', host, 'talk-toast');
  toast.setAttribute('role', 'status');
  strip.hidden = help.hidden = grid.hidden = toast.hidden = true;
  let popup, popupTitle, popupTime, popupNotes, elapsed = 0, startedAt = null;
  let noticeLeft = 0, idle = 0, info, label, lastSecond = -1;
  function notice(message) {
    toast.textContent = message; toast.hidden = false; noticeLeft = 1.5;
  }
  function clock() {
    const sec = Math.floor(elapsed);
    label = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}　場面 ${info.index + 1} / ${scenes.length} · 拍 ${info.beat + 1} / ${scenes[info.index].beats.length}`;
    setText(counter, label);
    if (popup && !popup.closed) setText(popupTime, label);
    lastSecond = sec;
  }
  function moved() {
    info = api.info();
    setText(note, info.notes);
    if (popup && !popup.closed) {
      setText(popupTitle, info.title); setText(popupNotes, info.notes);
    }
    buttons.forEach((b, i) => b.setAttribute('aria-current', String(i === info.index)));
    clock();
  }
  function openNotes() {
    if (popup && !popup.closed) { popup.focus(); return; }
    popup = window.open('', '_blank', 'popup,width=720,height=480');
    if (!popup) { strip.hidden = false; return; }
    const doc = popup.document;
    doc.title = '話し手のメモ';
    doc.documentElement.lang = 'ja';
    const style = element('style', doc.head);
    style.textContent = 'body{margin:0;padding:40px;display:grid;gap:20px;align-content:start;font:30px/1.55 "IBM Plex Sans JP",system-ui,sans-serif;color:#f1f5f3;background:#121b1e}'
      + 'h1{margin:0;font-size:20px;font-weight:500;color:#9db5b1}p{margin:0;max-width:34em;white-space:pre-wrap}'
      + 'small{font-size:20px;color:#9db5b1;font-variant-numeric:tabular-nums}';
    popupTime = element('small', doc.body); popupTitle = element('h1', doc.body); popupNotes = element('p', doc.body);
    popup.addEventListener('keydown', keydown);
    moved();
  }
  function toggleIndex() {
    grid.hidden = !grid.hidden;
    if (!grid.hidden) {
      help.hidden = true;
      buttons[info.index].focus();
      for (const [i, button] of buttons.entries()) {
        const image = button.querySelector('img');
        if (!image.hasAttribute('src')) image.src = controls.thumbnail(i);
      }
    }
  }
  function keydown(e) {
    if (e.altKey || e.metaKey || e.ctrlKey) return;
    const key = e.key.toLowerCase();
    if (e.repeat) { if (grid.hidden) e.preventDefault(); return; }
    controls.gesture();
    if (key === 'escape') { grid.hidden = help.hidden = true; return; }
    if (key === 'o') { toggleIndex(); e.preventDefault(); return; }
    if (!grid.hidden) {
      const i = buttons.indexOf(document.activeElement);
      const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
      const step = { arrowright: 1, arrowleft: -1, arrowdown: columns, arrowup: -columns }[key];
      if (step) { buttons[Math.max(0, Math.min(buttons.length - 1, i + step))].focus(); e.preventDefault(); }
      return;
    }
    switch (key) {
      case 'arrowright': case 'arrowdown': case ' ': case 'pagedown': case 'enter': api.advance(); break;
      case 'arrowleft': case 'arrowup': case 'pageup': case 'backspace': api.back(); break;
      case 'home': api.jump(0); break;
      case 'end': api.jump(scenes.length - 1); break;
      case 'f':
        (document.fullscreenElement ? document.exitFullscreen() : host.requestFullscreen()).catch(() => notice('全画面にできませんでした'));
        break;
      case 'a': controls.auto(); break;
      case 'm': controls.mute(); break;
      case 'n': strip.hidden = !strip.hidden; break;
      case 'p': openNotes(); break;
      case '?': case 'h': help.hidden = !help.hidden; break;
      case '.': case 'b': api.toggleBlack(); break;
      default: return;
    }
    e.preventDefault();
  }
  window.addEventListener('keydown', keydown);
  window.addEventListener('pagehide', () => popup?.close(), { once: true });
  moved();
  return { notice, moved,
    activity() { startedAt ??= performance.now(); },
    pointer() { idle = 0; host.classList.remove('talk-idle'); },
    frame(dt, seconds, now, value, style, black, state) {
      idle += seconds;
      if (idle >= 2.2 && !host.classList.contains('talk-idle')) host.classList.add('talk-idle');
      if (startedAt !== null) elapsed = Math.max(0, now - startedAt) / 1000;
      if (Math.floor(elapsed) !== lastSecond) clock();
      if (noticeLeft > 0 && (noticeLeft -= dt) <= 0) toast.hidden = true;
      if (hud.textContent !== value) {
        hud.textContent = value;
        hud.animate([{ transform: 'translateY(.4em) scaleY(.65)', opacity: 0 },
          { transform: 'none', opacity: 1 }], { duration: 200 });
      }
      const font = (typeof style?.font === 'function' ? style.font(state) : style?.font) ?? 'mono';
      const color = typeof style?.color === 'function' ? style.color(state) : style?.color;
      const alpha = typeof style?.alpha === 'function' ? style.alpha(state) : style?.alpha;
      hud.style.fontFamily = font === 'mono' ? 'monospace' : font;
      hud.style.color = color ?? '#999';
      hud.style.opacity = String((alpha ?? .75) * (1 - black));
    },
  };
}
