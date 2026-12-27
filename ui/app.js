'use strict';
const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)];
const cfg = {
  pl: false,
  theme: 'glass',
  motion: true,
  hidden: false,
  volume: 18,
  sfx: 50,
  play: true,
  track: '',
  skipSystem: true,
  pins: [],
  grid: false,
};
// Load only current settings so obsolete entries disappear on upgrade.
const savedPrefs = JSON.parse(localStorage.luma || '{}');
for (const key of Object.keys(cfg)) {
  if (typeof savedPrefs?.[key] === typeof cfg[key] && (key !== 'pins' || Array.isArray(savedPrefs[key])))
    cfg[key] = savedPrefs[key];
}
save();
function save() {
  localStorage.luma = JSON.stringify(cfg);
}
const L = (en, pl) => (cfg.pl ? pl : en),
  esc = (s) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
const I = (name, size = 18) =>
  '<svg width="' +
  size +
  '" height="' +
  size +
  '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  (icons[name] || icons.file) +
  '</svg>';
const btn = (a, ic, title = '', text = '', css = '', v = '', disabled = false) =>
  '<button class="' +
  css +
  '" data-a="' +
  a +
  '" data-v="' +
  esc(v) +
  '" title="' +
  esc(title || text) +
  '" aria-label="' +
  esc(title || text) +
  '" ' +
  (disabled ? 'disabled' : '') +
  '>' +
  (ic ? I(ic) : '') +
  esc(text) +
  '</button>';
const cmd = (a, ic, t, cl = '', v = '', off = false) => btn(a, ic, t, t, cl, v, off);
const base = (p) => p?.split('\\').filter(Boolean).at(-1) || '';
function parent(p) {
  let a = p.replace(/\\+$/, '').split('\\');
  a.pop();
  return a.length === 1 ? a[0] + '\\' : a.join('\\');
}
const locale = () => L('en-US', 'pl-PL'),
  num = (n) => Number(n || 0).toLocaleString(locale()),
  date = (t) =>
    t ? new Date(t * 1000).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }) : '—';
function size(n) {
  let i = Math.min(5, Math.floor(Math.log(Math.max(1, n)) / Math.log(1024)));
  return (
    (n / 1024 ** i).toLocaleString(locale(), { maximumFractionDigits: 1 }) +
    ' ' +
    ['B', 'KB', 'MB', 'GB', 'TB', 'PB'][i]
  );
}
const places = () => [
  [L('Desktop', 'Pulpit'), 'monitor', '#75acff'],
  [L('Downloads', 'Pobrane'), 'arrow-down-to-line', '#4cdecd'],
  [L('Documents', 'Dokumenty'), 'file-text', '#a88aff'],
  [L('Pictures', 'Obrazy'), 'image', '#ff8eb9'],
  [L('Music', 'Muzyka'), 'music-2', '#ffb76b'],
  [L('Videos', 'Wideo'), 'video', '#68d6ff'],
];
const modes = () => ({
  small: [L('Small files', 'Małe pliki'), 'file-minus', 64, 'KB'],
  old: [L('Inactive', 'Nieużywane'), 'history', 180, L('days', 'dni')],
  large: [L('Large files', 'Duże pliki'), 'file-plus', 100, 'MB'],
  empty: [L('Empty files', 'Puste pliki'), 'file', 0, ''],
  find: [L('By name', 'Po nazwie'), 'search', 0, ''],
});
const errors = () => ({
  invalidPath: L('Enter an absolute path, e.g. C:\\Users', 'Wpisz pełną ścieżkę, np. C:\\Users'),
  invalidName: L('Choose a valid Windows file name.', 'Podaj prawidłową nazwę dla Windows.'),
  exists: L('That name is already in use.', 'Ta nazwa jest już zajęta.'),
  protected: L(
    'Protected location or unsupported drive. Remove it from the selection.',
    'Chroniona lokalizacja lub nieobsługiwany dysk. Usuń z zaznaczenia.',
  ),
  changed: L(
    'Files changed. Refresh and check your selection.',
    'Pliki uległy zmianie. Odśwież i sprawdź zaznaczenie.',
  ),
  missing: L('File not found.', 'Nie znaleziono pliku.'),
  cannotOpen: L('Windows could not open this item.', 'Windows nie mógł otworzyć tego elementu.'),
  aborted: L(
    'Operation interrupted. Check the destination.',
    'Przerwano operację. Sprawdź miejsce docelowe.',
  ),
  stopped: L('Canceled', 'Anulowano'),
});
let seq = 0,
  pending = new Map(),
  toastTimer;
function send(op, data = {}) {
  window.ipc.postMessage(JSON.stringify({ op, id: ++seq, ...data }));
}
function rpc(op, data = {}, progress) {
  return new Promise((ok, fail) => {
    pending.set(seq + 1, { ok, fail, progress });
    send(op, data);
  });
}
window.receive = ({ id, progress, error, data }) => {
  const job = pending.get(id);
  if (!job) return;
  if (progress) return job.progress?.(progress);
  pending.delete(id);
  if (error)
    job.fail(
      new Error(
        errors()[error] ||
          (/os error (2|3)\)/.test(error)
            ? L('File or folder not found.', 'Nie znaleziono pliku lub folderu.')
            : /os error 5\)/.test(error)
              ? L('Access denied.', 'Odmowa dostępu.')
              : L('Windows error · ', 'Błąd Windows · ') + error),
      ),
    );
  else job.ok(data);
};
function toast(t) {
  clearTimeout(toastTimer);
  const e = $('#toast');
  e.textContent = t;
  e.hidden = false;
  toastTimer = setTimeout(() => (e.hidden = true), 4700);
}
const modal = $('#modal');
function dialog(title, content, foot = '', cls = '') {
  modal.className = cls;
  modal.innerHTML =
    '<div class="dhead"><h2>' +
    esc(title) +
    '</h2>' +
    btn('dismiss', 'x', L('Close', 'Zamknij')) +
    '</div><div class="dcontent">' +
    content +
    '</div>' +
    (foot ? '<div class="dfoot">' + foot + '</div>' : '');
  if (!modal.open) modal.showModal();
}
function feedback(t) {
  if (modal.open) {
    let e = $('#feedback');
    if (!e) {
      e = document.createElement('p');
      e.id = 'feedback';
      $('.dcontent').prepend(e);
    }
    e.textContent = t;
  } else toast(t);
}
window.onunhandledrejection = (e) => feedback(e.reason?.message || String(e.reason));
function appearance() {
  document.documentElement.lang = L('en', 'pl');
  document.body.className = cfg.theme + (cfg.motion ? '' : ' still');
  $('#petals').innerHTML =
    cfg.motion && cfg.theme === 'anime'
      ? Array.from(
          { length: 18 },
          () =>
            '<i style="left:' +
            Math.random() * 105 +
            '%;animation-delay:-' +
            Math.random() * 22 +
            's;animation-duration:' +
            (12 + Math.random() * 13) +
            's"></i>',
        ).join('')
      : '';
}
let audio = new Audio(),
  ctx = new AudioContext(),
  tap;
audio.loop = true;
audio.volume = cfg.volume / 100;
fetch('tap.wav')
  .then((r) => r.arrayBuffer())
  .then((b) => ctx.decodeAudioData(b))
  .then((v) => (tap = v))
  .catch(() => {});
function clickFx(e) {
  if (cfg.sfx && tap) {
    if (ctx.state === 'suspended') ctx.resume();
    let n = ctx.createBufferSource(),
      g = ctx.createGain();
    n.buffer = tap;
    n.playbackRate.value = (cfg.theme === 'anime' ? 1.32 : 1) + Math.random() * 0.16;
    g.gain.value = cfg.sfx / 100;
    n.connect(g).connect(ctx.destination);
    n.start();
  }
  if (!cfg.motion || !e.clientX) return;
  const dot = document.createElement('em');
  dot.className = 'ripple';
  dot.style.cssText = 'left:' + e.clientX + 'px;top:' + e.clientY + 'px';
  (modal.open ? modal : document.body).append(dot);
  setTimeout(() => dot.remove(), 520);
}
document.addEventListener('pointerdown', clickFx, true);
function transport(playing) {
  return (
    '<div class="transport">' +
    btn(
      'play',
      playing ? 'pause' : 'play',
      playing ? L('Pause', 'Pauza') : L('Play', 'Odtwórz'),
      '',
      'round',
    ) +
    '</div>'
  );
}
function player() {
  const playing = !audio.paused;
  const name = cfg.track ? base(cfg.track) : 'Blue Orbit';

  $('#player').innerHTML =
    '<div class="musicbox ' +
    (playing ? 'playing ' : '') +
    '"><button class="track" data-a="music" title="' +
    esc(name) +
    '"><div class="cover">' +
    I('music-2', 20) +
    '</div><div><b>' +
    esc(name) +
    '</b><small>' +
    (cfg.track ? 'MP3' : L('Luma Radio', 'Radio Luma')) +
    '</small></div></button>' +
    transport(playing) +
    '</div>';
}
async function track(path) {
  if (!(await rpc('track', { path }))) {
    path = '';
    feedback(L('MP3 unavailable. Using Blue Orbit.', 'MP3 niedostępny. Przywrócono Blue Orbit.'));
  }
  cfg.track = path;
  save();
  audio.pause();
  audio.src = path ? 'local.mp3?v=' + Date.now() : 'orbit.mp3';
  if (cfg.play) await audio.play().catch(() => {});
  player();
}
audio.onplay = audio.onpause = player;
audio.onerror = () => {
  if (cfg.track) {
    feedback(L('Cannot play this MP3.', 'Nie można odtworzyć tego MP3.'));
    track('');
  } else feedback(L('Audio unavailable', 'Dźwięk niedostępny'));
};
const opt = (v, text, sel) =>
  '<option value="' + esc(v) + '" ' + (sel ? 'selected' : '') + '>' + esc(text) + '</option>';
function settings(tab = 'look') {
  const row = (t, control) => '<label class="setting"><span>' + esc(t) + '</span>' + control + '</label>';
  const slider = (k, t) =>
    row(t, '<input type="range" min="0" max="100" data-setting="' + k + '" value="' + cfg[k] + '">');
  const toggle = (k, t) =>
    row(t, '<input type="checkbox" data-setting="' + k + '" ' + (cfg[k] ? 'checked' : '') + '>');
  let ui =
    '<div class="seg">' +
    [
      ['look', 'palette', L('General', 'Ogólne')],
      ['sound', 'music-2', L('Audio', 'Dźwięk')],
    ]
      .map(([k, ic, t]) => cmd('sett', ic, t, tab === k ? 'active' : '', k))
      .join('') +
    '</div>';
  if (tab === 'look')
    ui +=
      row(
        'Language / Język',
        '<select id="lang">' + opt('en', 'English', !cfg.pl) + opt('pl', 'Polski', cfg.pl) + '</select>',
      ) +
      '<div class="themegrid">' +
      ['glass', 'anime']
        .map(
          (k, i) =>
            '<button data-a="theme" data-v="' +
            k +
            '" class="swatch ' +
            (cfg.theme === k ? 'active' : '') +
            '"><div class="' +
            k +
            '"></div>' +
            ['Liquid Glass', 'Sakura Anime'][i] +
            (cfg.theme === k ? I('check', 16) : '') +
            '</button>',
        )
        .join('') +
      '</div>' +
      toggle('motion', L('Animations and click effects', 'Animacje i efekty kliknięć')) +
      toggle('hidden', L('Show hidden files in folders', 'Pokazuj ukryte pliki w folderach'));
  if (tab === 'sound')
    ui +=
      slider('sfx', L('Click sounds', 'Kliknięcia')) +
      slider('volume', L('Local music volume', 'Głośność muzyki lokalnej')) +
      '<h3>' +
      L('Background music', 'Muzyka w tle') +
      '</h3><p class="wrap">' +
      esc(cfg.track || 'Blue Orbit · Luma') +
      '</p><div class="line">' +
      cmd('pick', 'folder-open', L('Choose MP3', 'Wybierz MP3'), 'primary') +
      cmd('reset', 'rotate-ccw', L('Use Blue Orbit', 'Przywróć Blue Orbit')) +
      transport(!audio.paused) +
      '</div>';

  dialog(L('Settings', 'Ustawienia'), ui, '', 'settings ' + tab);
}
async function musicAction(a) {
  switch (a) {
    case 'music':
      return settings('sound');
    case 'pick': {
      const file = await rpc('pick');
      if (file) {
        cfg.play = true;
        await track(file);
        settings('sound');
      }
      return;
    }
    case 'useMP3':
      const r = [...sel][0];
      if (r && /\.mp3$/i.test(r.name)) {
        cfg.play = true;
        await track(r.path);
      }
      return;
    case 'reset':
      cfg.play = true;
      await track('');
      settings('sound');
      return;
    case 'play':
      if (audio.paused) await audio.play();
      else audio.pause();
      cfg.play = !audio.paused;
      save();
      if (modal.open) settings('sound');
      return;
  }
}

let sys = { places: [], drives: [] },
  tabs = [{ path: 'home', back: [], next: [] }],
  ti = 0,
  rows = [],
  view = [],
  sel = new Set(),
  anchor = 0,
  sort = 'time',
  order = -1,
  query = '',
  clip = null,
  skipped = 0,
  version = 0,
  loading = false,
  problem = '',
  busy = false;
const scan = { path: '', mode: 'small', limit: 64, query: '', running: false, result: null, progress: null };
const cur = () => tabs[ti],
  loc = () => cur().path,
  folder = () => !['home', 'scan', 'pins'].includes(loc());
const label = (p) =>
  p === 'home'
    ? L('Home', 'Start')
    : p === 'scan'
      ? L('Disk scanner', 'Skaner dysku')
      : p === 'pins'
        ? L('Favorites', 'Ulubione')
        : places()[sys.places.indexOf(p)]?.[0] || base(p);
const symbol = (p) =>
  ({ home: 'house', scan: 'scan-search', pins: 'star' })[p] ||
  places()[sys.places.indexOf(p)]?.[1] ||
  'folder';
const pathbtn = (p, ic, title) => cmd('go', ic, title, p === loc() ? 'active' : '', p);
const driveName = (d) =>
  (d.kind === 2
    ? L('Removable', 'Wymienny')
    : d.kind === 4
      ? L('Network', 'Sieciowy')
      : L('Local Disk', 'Dysk lokalny')) +
  ' (' +
  base(d.path) +
  ')';
const percent = (d) => Math.round((1 - d.free / (d.total || 1)) * 100);
function shell() {
  $('#tabs').innerHTML =
    tabs
      .map(
        (t, i) =>
          '<div class="tab ' +
          (i === ti ? 'active' : '') +
          '" data-a="tab" data-v="' +
          i +
          '" title="' +
          esc(t.path) +
          '">' +
          I(symbol(t.path), 16) +
          '<span>' +
          esc(label(t.path)) +
          '</span>' +
          btn('closeTab', 'x', L('Close tab', 'Zamknij kartę'), '', '', i) +
          '</div>',
      )
      .join('') + btn('addTab', 'plus', L('New tab', 'Nowa karta') + ' · Ctrl+T');
  $('#tools').innerHTML =
    btn('sett', 'palette', L('Appearance', 'Wygląd'), '', '', 'look') +
    btn('sett', 'settings-2', L('Settings', 'Ustawienia'), '', '', 'sound') +
    '<i></i>' +
    btn('win', 'minus', L('Minimize', 'Minimalizuj'), '', '', 'min') +
    btn('win', 'square', L('Maximize', 'Maksymalizuj'), '', '', 'max') +
    btn('win', 'x', L('Close', 'Zamknij'), '', '', 'close');
  $('#nav').innerHTML =
    ['home', 'pins', 'scan'].map((p) => pathbtn(p, symbol(p), label(p))).join('') +
    cmd('bin', 'trash-2', L('Recycle Bin', 'Kosz')) +
    '<h4>' +
    L('Quick access', 'Szybki dostęp') +
    '</h4>' +
    sys.places
      .map((p, i) =>
        p
          ? '<div style="--c:' + places()[i][2] + '">' + pathbtn(p, places()[i][1], places()[i][0]) + '</div>'
          : '',
      )
      .join('') +
    '<h4>' +
    L('Devices', 'Urządzenia') +
    '</h4>' +
    sys.drives.map((d) => pathbtn(d.path, 'hard-drive', driveName(d))).join('');
  $('#bar').innerHTML =
    btn('back', 'arrow-left', L('Back', 'Wstecz'), '', '', '', !cur().back.length) +
    btn('nextPath', 'arrow-right', L('Forward', 'Dalej'), '', '', '', !cur().next.length) +
    btn('up', 'arrow-up', L('Up', 'W górę'), '', '', '', !folder()) +
    '<div id="crumbs" data-a="address" title="Ctrl+L">' +
    crumbs() +
    '<span></span>' +
    btn('refresh', 'refresh-cw', L('Refresh', 'Odśwież') + ' · F5') +
    '</div><label class="search">' +
    I('search', 16) +
    '<input type="search" id="search" placeholder="' +
    L('Search', 'Szukaj') +
    ' · Ctrl+F" value="' +
    esc(query) +
    '"></label>';
  player();
}
function crumbs() {
  if (!folder()) return cmd('address', symbol(loc()), label(loc()));
  const parts = loc().split('\\').filter(Boolean),
    unc = loc().startsWith('\\\\');
  return parts
    .map((p, i) => {
      if (unc && !i) return '';
      if (i > 0 && i < parts.length - 3) return i === 1 ? '…' : '';
      let path = (unc ? '\\\\' : '') + parts.slice(0, i + 1).join('\\') + (i === 0 ? '\\' : '');
      return (i ? I('chevron-right', 14) : '') + cmd('go', i ? '' : 'hard-drive', p, '', path);
    })
    .join('');
}
function navigate(p, dir = '') {
  $('#menu').hidden = true;
  if (!p) return;
  if (dir) {
    const to = dir === 'back' ? 'next' : 'back';
    if (!cur()[dir].length) return;
    cur()[to].push(loc());
    cur().path = cur()[dir].pop();
  } else if (loc() !== p) {
    cur().back.push(loc());
    cur().next = [];
    cur().path = p;
  }
  query = '';
  sort = loc() === 'home' ? 'time' : 'name';
  order = loc() === 'home' ? -1 : 1;
  reload();
}
function newTab(p = 'home') {
  tabs.push({ path: p, back: [], next: [] });
  ti = tabs.length - 1;
  navigate(p);
  $('#tabs').scrollLeft = 9999;
}
async function reload() {
  const current = ++version,
    p = loc();
  sel.clear();
  rows = [];
  view = [];
  problem = '';
  skipped = 0;
  loading = true;
  shell();
  draw();
  try {
    let data;
    if (p === 'scan') data = scan.result || {};
    else if (p === 'pins') data = { rows: cfg.pins.map((path) => ({ path, name: base(path), dir: true })) };
    else if (p === 'home') {
      data = await rpc('recent');
    } else data = await rpc('list', { path: p, hidden: cfg.hidden });
    if (current !== version) return;
    rows = data.rows || [];
    skipped = data.skipped || 0;
  } catch (e) {
    if (current === version) problem = e.message;
  }
  if (current === version) {
    loading = false;
    filter();
    draw();
  }
}
function filter() {
  const q = query.toLowerCase(),
    collator = new Intl.Collator(locale(), { numeric: true, sensitivity: 'base' });
  view = rows.filter((r) => !q || r.name.toLowerCase().includes(q));
  view.sort(
    (a, b) =>
      Number(b.dir) - Number(a.dir) ||
      order * (sort === 'name' ? collator.compare(a.name, b.name) : a[sort] - b[sort]),
  );
  sel.clear();
  anchor = 0;
}
function home() {
  const d = sys.drives.find((d) => sys.home?.startsWith(d.path)) || sys.drives[0];
  return (
    (d
      ? '<div class="hero"><div class="disk"><div class="ring" style="--pct:' +
        percent(d) +
        '%"><div><strong>' +
        percent(d) +
        '%</strong><small>' +
        L('used', 'zajęte') +
        '</small></div></div><div><h2>' +
        esc(driveName(d)) +
        '</h2><p>' +
        size(d.free) +
        L(' free of ', ' wolne z ') +
        size(d.total) +
        '</p><div class="line">' +
        cmd('scanHere', 'scan-line', L('Scan drive', 'Skanuj dysk'), 'primary', d.path) +
        btn('go', 'folder-open', L('Open drive', 'Otwórz dysk'), '', 'frost', d.path) +
        '</div></div></div></div>'
      : '') +
    '<h2>' +
    L('Quick access', 'Szybki dostęp') +
    '</h2><div class="quick">' +
    sys.places
      .map((p, i) => {
        if (!p) return '';
        let [title, ic, c] = places()[i];
        return (
          '<button data-a="go" data-v="' +
          esc(p) +
          '" title="' +
          esc(p) +
          '" style="--c:' +
          c +
          ';--i:' +
          i +
          '"><div class="folder"><div>' +
          I(ic, 22) +
          '</div></div>' +
          title +
          '</button>'
        );
      })
      .join('') +
    '</div>'
  );
}
function scanner() {
  let [t, ic, n, unit] = modes()[scan.mode],
    busy = scan.running;
  const hint = {
    old: L(
      'Created, modified and last accessed before this cutoff. Windows may not update access times.',
      'Od utworzenia, modyfikacji i dostępu minęło co najmniej tyle dni. Windows może nie aktualizować daty dostępu.',
    ),
    small: L(
      'Nonempty files up to this size. Small files may still be important.',
      'Niepuste pliki do wskazanego rozmiaru. Małe pliki mogą być ważne.',
    ),
    large: L('Files at least this large.', 'Pliki o rozmiarze co najmniej równym podanemu.'),
    empty: L('Files containing zero bytes.', 'Pliki o wielkości zero bajtów.'),
    find: L('Search file names in all subfolders.', 'Wyszukaj nazwy plików we wszystkich podfolderach.'),
  }[scan.mode];
  return (
    '<div class="scanner"><h2>' +
    label('scan') +
    '</h2><fieldset ' +
    (busy ? 'disabled' : '') +
    '><div class="line modes">' +
    Object.entries(modes())
      .map(([k, [t, i]]) => cmd('mode', i, t, scan.mode === k ? 'active' : '', k))
      .join('') +
    '</div><div class="line"><input id="root" list="roots" value="' +
    esc(scan.path) +
    '"><datalist id="roots">' +
    [...sys.drives.map((d) => d.path), sys.home, ...sys.places]
      .filter(Boolean)
      .map((p) => opt(p, p))
      .join('') +
    '</datalist>' +
    (n
      ? '<input id="limit" type="number" min="1" max="1000000" value="' + scan.limit + '">' + unit
      : scan.mode === 'find'
        ? '<input id="needle" placeholder="' +
          L('File name', 'Nazwa pliku') +
          '" value="' +
          esc(scan.query) +
          '">'
        : '') +
    cmd('start', 'scan-line', L('Scan', 'Skanuj'), 'primary') +
    '</div><label class="scan-protect"><input type="checkbox" id="skipSystem" data-setting="skipSystem" ' +
    (cfg.skipSystem ? 'checked' : '') +
    '><span>' +
    L('Skip system files and drivers', 'Pomijaj pliki systemowe i sterowniki') +
    '</span></label></fieldset><p>' +
    hint +
    '</p><div class="line"><span id="progress"></span>' +
    (busy ? cmd('cancel', 'square', L('Stop', 'Zatrzymaj'), 'warn') : '') +
    '</div></div>'
  );
}
function progress() {
  const v = scan.progress || scan.result;
  if (!$('#progress')) return;
  $('#progress').textContent = v?.protectedRoot
    ? L(
        'This location is excluded by the system and driver filter.',
        'Filtr plików systemowych i sterowników pomija tę lokalizację.',
      )
    : v
      ? num(v.count) +
        L(' checked', ' sprawdzono') +
        ' · ' +
        size(v.bytes) +
        ' · ' +
        num(v.matches) +
        L(' matches', ' pasuje') +
        ' · ' +
        num(v.skipped) +
        L(' skipped', ' pominięto') +
        (v.matches > 20000 ? L(' · First 20,000 shown', ' · Pokazano pierwsze 20 000') : '')
      : L(
          'Hidden files, links and some application folders are always skipped.',
          'Ukryte pliki, łącza i wybrane foldery aplikacji są zawsze pomijane.',
        );
  $('#progress').title = v?.folder || '';
  $('#progress').className = scan.running ? 'pulse' : '';
}
async function runScan() {
  if (scan.running) return;
  if (
    !scan.path ||
    (scan.mode === 'find' && !scan.query.trim()) ||
    (modes()[scan.mode][2] && (!Number.isInteger(scan.limit) || scan.limit < 1 || scan.limit > 1000000))
  )
    return toast(L('Check the scan fields.', 'Sprawdź pola skanowania.'));
  scan.running = true;
  query = '';
  scan.result = null;
  scan.progress = null;
  reload();
  try {
    scan.result = await rpc(
      'scan',
      { path: scan.path, mode: scan.mode, limit: scan.limit, query: scan.query, skipSystem: cfg.skipSystem },
      (p) => {
        scan.progress = p;
        progress();
      },
    );
    toast(L('Scan finished', 'Skanowanie zakończone') + ' · ' + num(scan.result.matches));
  } finally {
    scan.running = false;
    scan.progress = null;
    if (loc() === 'scan') reload();
  }
}
function draw() {
  const p = loc();
  $('#page').className = p === 'home' ? 'home' : '';
  $('#page').innerHTML =
    (p === 'home' ? home() : p === 'scan' ? scanner() : '') +
    '<div id="actions"></div><div id="table"></div>';
  progress();
  table();
}
function actions() {
  const p = loc(),
    n = sel.size,
    f = folder(),
    pins = p === 'pins',
    isHome = p === 'home';
  let body = '';
  if (n) {
    body =
      cmd('clear', 'x', num(n) + L(' selected', ' zaznaczono'), 'active') +
      (n === 1 ? btn('open', 'folder-open', L('Open', 'Otwórz')) : '') +
      (pins
        ? cmd('unpin', 'star-off', L('Remove from favorites', 'Usuń z ulubionych'))
        : btn('copy', 'copy', L('Copy', 'Kopiuj') + ' · Ctrl+C') +
          btn('move', 'scissors', L('Cut', 'Wytnij') + ' · Ctrl+X') +
          (n === 1
            ? btn('rename', 'pencil', L('Rename', 'Zmień nazwę') + ' · F2') +
              btn('preview', 'eye', L('Preview · Space', 'Podgląd · Spacja'))
            : '') +
          btn('trash', 'trash-2', L('Move to Recycle Bin', 'Przenieś do Kosza') + ' · Del', '', 'warn'));
  } else if (f) {
    body =
      cmd('mkdir', 'folder-plus', L('New folder', 'Nowy folder'), 'primary') +
      btn('newfile', 'file-plus', L('New file', 'Nowy plik')) +
      btn('pin', 'star', label('pins'), '', cfg.pins.includes(p) ? 'gold' : '') +
      btn('scanHere', 'scan-search', label('scan'), '', '', p);
  } else
    body =
      '<h2>' +
      (isHome
        ? L('Recently modified', 'Ostatnio zmienione')
        : pins
          ? label('pins')
          : L('Results', 'Wyniki')) +
      '</h2>';
  if (clip && f)
    body += cmd('paste', 'clipboard-paste', L('Paste', 'Wklej') + ' (' + clip.items.length + ')');
  $('#actions').innerHTML =
    body +
    '<span class="space"></span>' +
    btn('all', 'list-checks', L('Select all', 'Zaznacz wszystko') + ' · Ctrl+A') +
    btn('list', 'list', L('List', 'Lista'), '', !cfg.grid ? 'active' : '') +
    btn('grid', 'layout-grid', L('Grid', 'Siatka'), '', cfg.grid ? 'active' : '');
  $('#status').innerHTML =
    '<span>' +
    num(view.length) +
    L(' items', ' elem.') +
    (n ? ' · ' + size([...sel].reduce((s, r) => s + (r.size || 0), 0)) : '') +
    (skipped ? ' · ' + skipped + L(' skipped', ' pominięto') : '') +
    '</span><span class="space"></span>' +
    (clip
      ? btn(
          'unclip',
          'x',
          L('Clear clipboard', 'Wyczyść schowek'),
          L('Clipboard', 'Schowek') + ' · ' + clip.items.length,
        )
      : '') +
    (scan.running ? cmd('go', 'scan-line', L('Scanning…', 'Skanowanie…'), 'pulse', 'scan') : '') +
    cmd('help', 'keyboard', L('Shortcuts', 'Skróty'));
}
function classify(r) {
  if (r.dir) return ['folder', '#77baff'];
  let ext = r.name.split('.').pop().toLowerCase();
  for (const [suffix, ic, c] of [
    ['png jpg jpeg gif webp bmp heic svg', 'image', '#ff8eb9'],
    ['mp3 flac wav m4a ogg', 'music-2', '#ffb76b'],
    ['mp4 avi mkv mov webm', 'video', '#9c93ff'],
    ['zip rar gz tar 7z', 'file-archive', '#ffd46f'],
    ['rs js py ts cpp html css json', 'file-code', '#54dbc4'],
    ['pdf', 'file-text', '#ff817d'],
    ['doc docx xlsx txt pptx md', 'file-text', '#80bcff'],
    ['exe msi', 'box', '#a89aff'],
  ])
    if (suffix.split(' ').includes(ext)) return [ic, c];
  return ['file', '#a9bad4'];
}
function table() {
  actions();
  const t = $('#table');
  if (!view.length) {
    t.innerHTML =
      '<div class="empty">' +
      I(
        loading ? 'loader-circle' : problem ? 'circle-alert' : loc() === 'scan' ? 'scan-line' : 'folder-open',
        32,
      ) +
      '<span>' +
      esc(
        problem ||
          (loading
            ? L('Loading…', 'Wczytywanie…')
            : query
              ? L('No matches', 'Brak wyników')
              : loc() === 'scan' && !scan.result
                ? scan.running
                  ? L('Scanning…', 'Skanowanie…')
                  : L('Choose a location and start scanning.', 'Wybierz lokalizację i rozpocznij skanowanie.')
                : loc() === 'pins'
                  ? L(
                      'Use the star inside a folder to save it here.',
                      'Kliknij gwiazdkę w folderze, aby dodać go tutaj.',
                    )
                  : loc() === 'home'
                    ? L('No recent files in Quick access.', 'Brak nowych plików w szybkim dostępie.')
                    : L('Nothing here', 'Brak elementów')),
      ) +
      '</span></div>';
    return;
  }
  const heading = (key, title) =>
    cmd('sort', sort === key ? (order === 1 ? 'chevron-up' : 'chevron-down') : '', title, '', key);
  t.innerHTML =
    '<div class="thead">' +
    btn('all', 'square', L('Select all', 'Zaznacz wszystko')) +
    heading('name', L('Name', 'Nazwa')) +
    heading('time', L('Date modified', 'Data modyfikacji')) +
    heading('size', L('Size', 'Rozmiar')) +
    '</div><div id="scroll"><div id="spacer"></div><div id="visible"></div></div>';
  $('#scroll').onscroll = paint;
  paint();
}
let cols = 1;
function paint() {
  const sc = $('#scroll');
  if (!sc) return;
  const h = cfg.grid ? 118 : 49;
  cols = cfg.grid ? Math.max(1, Math.floor(sc.clientWidth / 145)) : 1;
  const start = Math.max(0, Math.floor(sc.scrollTop / h) - 2),
    first = start * cols,
    last = Math.min(view.length, first + (Math.ceil(sc.clientHeight / h) + 5) * cols);
  $('#spacer').style.height = Math.ceil(view.length / cols) * h + 'px';
  const v = $('#visible');
  v.style.top = start * h + 'px';
  v.style.gridTemplateColumns = 'repeat(' + cols + ', minmax(0,1fr))';
  v.className = cfg.grid ? 'grid' : '';
  let html = '';
  for (let i = first; i < last; i++) {
    let r = view[i],
      [ic, c] = classify(r),
      on = sel.has(r);
    html +=
      '<div class="row ' +
      (on ? 'selected' : '') +
      '" data-row="' +
      i +
      '" title="' +
      esc(r.path) +
      '"><div class="tick">' +
      I(on ? 'square-check' : 'square', 16) +
      '</div><div class="file"><div class="fileicon" style="--c:' +
      c +
      '">' +
      I(ic, cfg.grid ? 32 : 19) +
      '</div><div><b>' +
      esc(r.name) +
      '</b>' +
      (!folder() && !cfg.grid ? '<small>' + esc(parent(r.path)) + '</small>' : '') +
      '</div></div><span>' +
      date(r.time) +
      '</span><span>' +
      (r.dir ? '—' : size(r.size)) +
      '</span>' +
      btn('more', 'ellipsis', L('More', 'Więcej'), '', '', i) +
      '</div>';
  }
  v.innerHTML = html;
}
function select(i, multi = false, range = false) {
  if (!view[i]) return;
  if (!multi) sel.clear();
  if (range) {
    for (let j = Math.min(anchor, i); j <= Math.max(anchor, i); j++) sel.add(view[j]);
  } else {
    anchor = i;
    if (multi && sel.has(view[i])) sel.delete(view[i]);
    else sel.add(view[i]);
  }
  $$('.row[data-row]').forEach((node) => {
    const on = sel.has(view[+node.dataset.row]);
    if (node.classList.contains('selected') !== on) {
      node.classList.toggle('selected', on);
      node.querySelector('.tick').innerHTML = I(on ? 'square-check' : 'square', 16);
    }
  });
  actions();
}
window.onresize = paint;

let confirmFn = null;
function confirm(title, html, ok, fn, danger = false) {
  confirmFn = fn;
  dialog(
    title,
    html,
    cmd('dismiss', '', L('Cancel', 'Anuluj')) +
      cmd('confirm', danger ? 'trash-2' : 'check', ok, danger ? 'danger' : 'primary'),
  );
}
function naming(a, r) {
  const title = {
    mkdir: L('New folder', 'Nowy folder'),
    newfile: L('New file', 'Nowy plik'),
    rename: L('Rename', 'Zmień nazwę'),
  }[a];
  const path = a === 'rename' ? r.path : loc();
  confirm(
    title,
    '<input id="name" maxlength="255" value="' +
      esc(a === 'rename' ? r.name : a === 'newfile' ? title + '.txt' : title) +
      '">',
    L('Save', 'Zapisz'),
    async () => {
      const dest = await rpc(a, { path, name: $('#name').value });
      if (a === 'rename') {
        cfg.pins = cfg.pins.map((p) => (p === path ? dest : p));
        save();
        clearResults();
      }
      modal.close();
      await reload();
    },
  );
  const inp = $('#name');
  inp.focus();
  const stop = inp.value.lastIndexOf('.');
  inp.setSelectionRange(0, stop > 0 && !r?.dir ? stop : inp.value.length);
}
function clearResults() {
  scan.result = null;
  scan.progress = null;
}
async function batch(op, items, path = '') {
  if (busy) return;
  busy = true;
  modal.close();
  toast(L('Working…', 'Przetwarzanie…'));
  try {
    await rpc(op, { items, path });
    if (op === 'move') clip = null;
    toast(L('Operation complete', 'Operacja zakończona'));
  } finally {
    busy = false;
    clearResults();
    sys = await rpc('system');
    reload();
  }
}
function trash(items) {
  const dirs = items.filter((x) => x.dir).length;
  confirm(
    L('Move to Recycle Bin?', 'Przenieść do Kosza?'),
    '<p>' +
      num(items.length) +
      L(' selected', ' zaznaczono') +
      ' · ' +
      size(items.reduce((a, b) => a + b.size, 0)) +
      (dirs ? L(' plus entire folders', ' oraz całe foldery') + ' (' + dirs + ')' : '') +
      '</p><div class="review">' +
      items.map((r) => '<div>' + esc(r.path) + '</div>').join('') +
      '</div><p>' +
      L(
        'Review every path. If Windows offers permanent deletion, cancel to keep your files recoverable.',
        'Sprawdź ścieżki. Jeśli Windows zaproponuje trwałe usunięcie, anuluj, aby móc odzyskać pliki.',
      ) +
      '</p>',
    L('Move to bin', 'Do Kosza'),
    () => batch('trash', items),
    true,
  );
}
async function preview(r) {
  dialog(
    r.name,
    '<div id="preview">' +
      I(classify(r)[0], 54) +
      '</div><p class="wrap">' +
      esc(r.path) +
      '</p><p>' +
      (r.dir ? '' : size(r.size) + ' · ') +
      date(r.time) +
      '</p>' +
      (r.access ? '<p>' + L('Last access', 'Ostatni dostęp') + ' · ' + date(r.access) + '</p>' : ''),
    cmd('open', 'folder-open', L('Open', 'Otwórz'), 'primary'),
    'preview',
  );
  const dest = $('#preview');
  if (r.dir) return;
  const data = await rpc('preview', { path: r.path });
  if (data?.src) dest.innerHTML = '<img src="' + esc(data.src) + '">';
  else if (data?.text !== undefined)
    dest.innerHTML = '<pre>' + esc(data.text) + (data.cut ? '\n…' : '') + '</pre>';
}
async function openItem(r) {
  if (!r) return;
  if (modal.open) modal.close();
  if (r.dir) return navigate(r.path);
  if (!/\.(png|jpe?g|gif|webp|bmp|txt|md|pdf|wav|mp3|flac|mp4|mkv|avi|docx|xlsx|pptx)$/i.test(r.name))
    return confirm(
      L('Open with Windows?', 'Otworzyć w Windows?'),
      '<p class="wrap">' +
        esc(r.path) +
        '</p><p>' +
        L('Only open files you trust.', 'Otwieraj tylko zaufane pliki.') +
        '</p>',
      L('Open', 'Otwórz'),
      () => {
        modal.close();
        return rpc('open', { path: r.path });
      },
    );
  await rpc('open', { path: r.path });
}
function menu(i, x, y) {
  if (!sel.has(view[i])) select(i);
  let m = $('#menu'),
    r = view[i],
    one = sel.size === 1;
  m.innerHTML =
    (one
      ? cmd('open', 'folder-open', L('Open', 'Otwórz')) +
        (r.dir ? cmd('addTab', 'plus', L('Open in new tab', 'Otwórz w nowej karcie'), '', r.path) : '') +
        cmd('preview', 'eye', L('Preview', 'Podgląd')) +
        (/\.mp3$/i.test(r.name) && !r.dir
          ? cmd('useMP3', 'music-2', L('Play as background', 'Odtwarzaj w tle'))
          : '') +
        cmd('go', 'folder', L('Show in folder', 'Pokaż w folderze'), '', parent(r.path))
      : '') +
    (loc() === 'pins'
      ? cmd('unpin', 'star-off', L('Remove favorite', 'Usuń z ulubionych'))
      : cmd('copy', 'copy', L('Copy', 'Kopiuj')) +
        cmd('move', 'scissors', L('Cut', 'Wytnij')) +
        (one ? cmd('rename', 'pencil', L('Rename', 'Zmień nazwę')) : '') +
        cmd('trash', 'trash-2', L('Move to bin', 'Do Kosza'), 'warn'));
  m.hidden = false;
  m.style.left = Math.min(x, innerWidth - m.offsetWidth - 8) + 'px';
  m.style.top = Math.min(y, innerHeight - m.offsetHeight - 8) + 'px';
}
function address() {
  $('#crumbs').innerHTML = '<input id="address" value="' + esc(folder() ? loc() : sys.home) + '">';
  const input = $('#address');
  input.select();
  input.onblur = () => {
    if (input.isConnected) $('#crumbs').innerHTML = crumbs();
  };
}
async function action(a, v, e) {
  const items = [...sel],
    r = items[0],
    pins = loc() === 'pins',
    f = folder();
  switch (a) {
    case 'win':
      send('win', { action: v });
      break;
    case 'tab':
      ti = +v;
      navigate(loc());
      break;
    case 'addTab':
      newTab(v || 'home');
      break;
    case 'closeTab':
      if (tabs.length === 1) return navigate('home');
      tabs.splice(+v, 1);
      if (ti > +v || ti >= tabs.length) ti--;
      navigate(loc());
      break;
    case 'go':
      navigate(v);
      break;
    case 'back':
    case 'nextPath':
      navigate('history', a === 'back' ? 'back' : 'next');
      break;
    case 'up':
      if (f) navigate(parent(loc()) || 'home');
      break;
    case 'bin':
      await rpc('bin');
      break;
    case 'refresh':
      sys = await rpc('system');
      reload();
      break;
    case 'address':
      address();
      break;
    case 'sett':
      settings(v || 'look');
      break;
    case 'theme':
      cfg.theme = v;
      save();
      appearance();
      settings();
      break;
    case 'dismiss':
      modal.close();
      break;
    case 'confirm':
      if (confirmFn) {
        let fn = confirmFn;
        confirmFn = null;
        try {
          await fn();
        } catch (err) {
          if (modal.open) confirmFn = fn;
          throw err;
        }
      }
      break;
    case 'grid':
    case 'list':
      cfg.grid = a === 'grid';
      save();
      table();
      break;
    case 'sort':
      order = sort === v ? -order : 1;
      sort = v;
      filter();
      table();
      break;
    case 'clear':
      sel.clear();
      actions();
      paint();
      break;
    case 'all':
      anchor = 0;
      sel = sel.size === view.length ? new Set() : new Set(view);
      actions();
      paint();
      break;
    case 'more':
      menu(+v, e.clientX, e.clientY);
      break;
    case 'open':
      if (sel.size === 1) await openItem(r);
      break;
    case 'preview':
      if (sel.size === 1) await preview(r);
      break;
    case 'pin':
      if (f) {
        cfg.pins = cfg.pins.includes(loc()) ? cfg.pins.filter((x) => x !== loc()) : [...cfg.pins, loc()];
        save();
        actions();
      }
      break;
    case 'unpin':
      cfg.pins = cfg.pins.filter((x) => !items.some((r) => r.path === x));
      save();
      reload();
      break;
    case 'mkdir':
    case 'newfile':
      if (f && !problem) naming(a);
      break;
    case 'rename':
      if (r && items.length === 1 && !pins) naming(a, r);
      break;
    case 'copy':
    case 'move':
      if (r && !pins) {
        clip = { op: a, items };
        actions();
        toast(L('Choose a destination and paste', 'Wybierz folder docelowy i wklej'));
      }
      break;
    case 'paste':
      if (f && clip && !problem) await batch(clip.op, clip.items, loc());
      break;
    case 'unclip':
      clip = null;
      actions();
      break;
    case 'trash':
      if (r && !pins && !busy) trash(items);
      break;
    case 'scanHere':
      if (!scan.running) {
        scan.path = v;
        clearResults();
      }
      navigate('scan');
      break;
    case 'mode':
      if (!scan.running) {
        scan.mode = v;
        scan.limit = modes()[v][2];
        clearResults();
        reload();
      }
      break;
    case 'start':
      await runScan();
      break;
    case 'cancel':
      send('cancel');
      break;
    case 'help':
      dialog(
        L('Shortcuts', 'Skróty'),
        [
          ['Ctrl + T / W', L('New / close tab', 'Nowa karta / zamknij')],
          ['Ctrl + L', L('Enter path', 'Wpisz ścieżkę')],
          ['Ctrl + F', L('Filter this view', 'Filtruj widok')],
          ['Ctrl + A', L('Select all visible results', 'Zaznacz wszystkie wyniki widoku')],
          ['Ctrl / Shift', L('Toggle / range selection', 'Zaznaczanie pojedyncze / zakres')],
          ['Ctrl + C / X / V', L('Copy / cut / paste in Luma', 'Kopiuj / wytnij / wklej w Lumie')],
          ['Ctrl + Shift + N', L('New folder', 'Nowy folder')],
          ['Space', L('Preview', 'Podgląd')],
          ['F2 / F5', L('Rename / refresh', 'Zmień nazwę / odśwież')],
          ['Del', L('Move to Recycle Bin', 'Przenieś do Kosza')],
          ['Alt + ← / →', L('Back / forward', 'Wstecz / dalej')],
        ]
          .map(([k, t]) => '<div class="setting"><span>' + t + '</span><code>' + k + '</code></div>')
          .join(''),
      );
      break;
    default:
      await musicAction(a);
  }
}
document.onpointermove = (e) => {
  if (!cfg.motion) return;
  let item = e.target.closest('.quick button,.hero,.musicbox');
  if (item) {
    let b = item.getBoundingClientRect();
    item.style.setProperty('--mx', e.clientX - b.x + 'px');
    item.style.setProperty('--my', e.clientY - b.y + 'px');
  }
};
document.oncontextmenu = (e) => {
  if (e.target.matches('input,textarea')) return;
  e.preventDefault();
  let row = e.target.closest('[data-row]');
  if (row) menu(+row.dataset.row, e.clientX, e.clientY);
};
document.addEventListener('auxclick', (e) => {
  let tab = e.target.closest('.tab');
  if (e.button === 1 && tab) action('closeTab', tab.dataset.v);
  if (e.button === 3) action('back');
  if (e.button === 4) action('nextPath');
});
document.onmousedown = (e) => {
  if (!e.target.closest('#menu')) $('#menu').hidden = true;
  if (e.button === 0 && e.target.closest('[data-edge]'))
    return send('win', { action: 'resize', edge: e.target.dataset.edge });
  if (e.button === 0 && e.target.closest('#drag,.brand')) send('win', { action: 'drag' });
};
document.onclick = (e) => {
  const b = e.target.closest('[data-a]'),
    row = e.target.closest('[data-row]');
  if (b) {
    if (b.disabled || e.target.matches('input')) return;
    $('#menu').hidden = true;
    return action(b.dataset.a, b.dataset.v, e);
  }
  if (row) return select(+row.dataset.row, e.ctrlKey || !!e.target.closest('.tick'), e.shiftKey);
  if (e.target.closest('#scroll')) action('clear');
};
document.ondblclick = (e) => {
  if (e.target.closest('#drag,.brand')) return send('win', { action: 'max' });
  const row = e.target.closest('[data-row]');
  if (row && !e.target.closest('.tick,button')) openItem(view[+row.dataset.row]);
};
document.onkeydown = (e) => {
  let k = e.key.toLowerCase(),
    ctrl = e.ctrlKey;
  if (modal.open) {
    if (k === 'enter' && e.target.id === 'name') action('confirm');
    if (k === ' ' && modal.classList.contains('preview')) {
      e.preventDefault();
      modal.close();
    }
    return;
  }
  if (e.target.matches('input,select')) {
    if (k === 'enter' && e.target.id === 'search') {
      e.target.blur();
      if (view.length) select(0);
    }
    if (k === 'enter' && e.target.id === 'address') navigate(e.target.value.trim().replaceAll('/', '\\'));
    if (k === 'escape') {
      if (e.target.id === 'search') {
        e.target.value = '';
        query = '';
        filter();
        table();
      }
      e.target.blur();
    }
    if (k === 'enter' && ['root', 'needle', 'limit'].includes(e.target.id)) runScan();
    return;
  }
  if (k === 'escape') $('#menu').hidden = true;
  if (ctrl && k === 'f') {
    e.preventDefault();
    $('#search').select();
    return;
  }
  if (!ctrl && !e.altKey && ['arrowdown', 'arrowup', 'arrowleft', 'arrowright'].includes(k) && view.length) {
    e.preventDefault();
    const step = { arrowdown: cols, arrowup: -cols, arrowright: 1, arrowleft: -1 }[k];
    let i = sel.size ? Math.max(0, Math.min(view.length - 1, anchor + step)) : 0;
    select(i);
    let sc = $('#scroll'),
      h = cfg.grid ? 118 : 49,
      top = Math.floor(i / cols) * h;
    sc.scrollTop = Math.min(top, Math.max(sc.scrollTop, top + h - sc.clientHeight));
    return;
  }
  const a = ctrl
    ? {
        a: 'all',
        c: 'copy',
        x: 'move',
        v: 'paste',
        l: 'address',
        t: 'addTab',
        w: 'closeTab',
        n: e.shiftKey ? 'mkdir' : '',
      }[k]
    : e.altKey
      ? { arrowleft: 'back', arrowright: 'nextPath', arrowup: 'up' }[k]
      : {
          f5: 'refresh',
          f2: 'rename',
          ' ': 'preview',
          delete: 'trash',
          enter: 'open',
          backspace: 'up',
          escape: 'clear',
        }[k];
  if (a) {
    e.preventDefault();
    if (e.repeat && ['trash', 'paste', 'mkdir', 'open', 'addTab', 'closeTab', 'rename'].includes(a)) return;
    action(a, a === 'closeTab' ? String(ti) : '');
  }
};
document.oninput = (e) => {
  const t = e.target,
    k = t.dataset.setting;
  if (k) {
    cfg[k] = t.type === 'checkbox' ? t.checked : +t.value;
    save();
    if (k === 'volume') audio.volume = cfg.volume / 100;
    if (k === 'motion') appearance();
    if (k === 'hidden') reload();
  }
  if (t.id === 'search') {
    query = t.value;
    filter();
    table();
  }
  if (['root', 'limit', 'needle', 'skipSystem'].includes(t.id) && scan.result) {
    clearResults();
    rows = [];
    filter();
    table();
    progress();
  }
  if (t.id === 'root') scan.path = t.value.trim().replaceAll('/', '\\');
  if (t.id === 'limit') scan.limit = +t.value;
  if (t.id === 'needle') scan.query = t.value;
};
document.onchange = (e) => {
  if (e.target.id === 'lang') {
    cfg.pl = e.target.value === 'pl';
    save();
    appearance();
    shell();
    draw();
    settings();
  }
};
async function init() {
  for (let edge of ['n', 'e', 's', 'w', 'ne', 'nw', 'se', 'sw']) {
    const el = document.createElement('div');
    el.dataset.edge = edge;
    el.style.cursor = edge + '-resize';
    document.body.append(el);
  }
  appearance();
  shell();
  track(cfg.track);
  sys = await rpc('system');
  scan.path = sys.home || sys.drives[0]?.path || '';
  await reload();
}
init();
