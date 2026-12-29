'use strict';
const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const I = {
  play: svg('M7 4.5v15l12.5-7.5z'), pause: svg('M6 5h4v14H6zM14 5h4v14h-4z'),
  next: svg('M5 5v14l10-7zM16 5h3v14h-3z'), prev: svg('M19 5v14L9 12zM5 5h3v14H5z'),
  shuffle: svg('M17 3l4 4-4 4V8h-2.2L7.3 18H3v-2h3.3L13.8 6H17zM3 6h4.3l2 2.7-1.3 1.7L6.3 8H3zM12.6 13l2.2 3H17v-3l4 4-4 4v-3h-3.2l-2.5-3.3z'),
  repeat: svg('M7 7h9v3l4-4-4-4v3H5v7h2zM17 17H8v-3l-4 4 4 4v-3h11v-7h-2z'),
  one: svg('M7 7h9v3l4-4-4-4v3H5v7h2zM17 17H8v-3l-4 4 4 4v-3h11v-7h-2zM13 15h-1.6v-4.4H10V9.4l2-.6h1z'),
  down: svg('M4.6 8L12 15.4 19.4 8l1.4 1.4L12 18.2 3.2 9.4z'),
  more: svg('M5 10a2 2 0 110 4 2 2 0 010-4zM12 10a2 2 0 110 4 2 2 0 010-4zM19 10a2 2 0 110 4 2 2 0 010-4z')
};
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const time = s => { s = Math.floor(s || 0); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

/* ---------- Speicher (IndexedDB) ---------- */
let db;
const openDB = () => new Promise((ok, no) => {
  const r = indexedDB.open('gymtape', 2);
  r.onupgradeneeded = () => ['songs', 'files', 'lists', 'log', 'wish'].forEach(s => r.result.objectStoreNames.contains(s) || r.result.createObjectStore(s, { keyPath: 'id' }));
  r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); ok(r.result); }; r.onerror = () => no(r.error);
});
const tx = (stores, mode, fn) => new Promise((ok, no) => {
  const t = db.transaction(stores, mode); const r = fn(t);
  t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => no(t.error);
});
const getAll = s => tx([s], 'readonly', t => t.objectStore(s).getAll());
const get = (s, id) => tx([s], 'readonly', t => t.objectStore(s).get(id));
const put = (s, v) => tx([s], 'readwrite', t => t.objectStore(s).put(v));

/* ---------- Zustand ---------- */
let songs = new Map(), lists = [], tab = 'songs', openList = null;
let queue = [], order = [], pos = -1, shuffle = false, repeat = 'all', seeking = false;
const audio = new Audio(); audio.preload = 'auto';
const urls = new Map();
try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}

const current = () => songs.get(queue[pos]);
function save() { try { localStorage.setItem('gymtape', JSON.stringify({ queue, order, pos, shuffle, repeat, rate })); } catch {} }

/* ---------- Wiedergabe ---------- */
async function urlFor(id) {
  if (urls.has(id)) return urls.get(id);
  const f = await get('files', id);
  if (!f) throw new Error('Datei fehlt');
  if (!urls.has(id)) urls.set(id, URL.createObjectURL(new Blob([f.buf], { type: f.type })));
  return urls.get(id);
}
const step = d => queue.length ? (pos + d + queue.length) % queue.length : -1;
// Nachbarn vorladen: bei gesperrtem Bildschirm muss der Songwechsel sofort (synchron) passieren.
async function preload() {
  const keep = new Set([queue[pos], queue[step(1)], queue[step(-1)]]);
  for (const [id, u] of urls) if (!keep.has(id)) { URL.revokeObjectURL(u); urls.delete(id); }
  for (const id of keep) if (id && songs.has(id)) await urlFor(id).catch(() => {});
}
let token = 0;
function go(i, start = true) {
  if (i < 0 || !queue[i]) return;
  commit(); const id = queue[i], t = ++token; pos = i;
  // Runde fertig? Dann schon beim letzten Song neu mischen, damit der Wechsel nahtlos bleibt.
  if (shuffle && repeat !== 'off' && pos === queue.length - 1 && queue.length > 2) { queue = [id, ...mixer(queue.filter(x => x !== id), id)]; pos = 0; }
  const run = url => {
    if (t !== token) return;
    audio.src = url; trackId = id; heard = lastT = 0; ending = false;
    if (start) audio.play().catch(e => { if (e.name === 'NotSupportedError') toast('Diese Datei kann das Handy nicht abspielen'); });
    showCurrent(); preload(); save();
  };
  if (urls.has(id)) run(urls.get(id)); else urlFor(id).then(run, () => toast('Song konnte nicht geladen werden'));
}
function mix(a) { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function playFrom(ids, id) {
  order = [...ids];
  if (shuffle) { id = id || mixer(ids)[0]; queue = [id, ...mixer(ids.filter(x => x !== id), id)]; go(0); }
  else { queue = [...ids]; go(id ? queue.indexOf(id) : 0); }
}
function setShuffle(on) {
  shuffle = on; const id = queue[pos];
  if (id) { queue = on ? [id, ...mixer(order.filter(x => x !== id), id)] : [...order]; pos = queue.indexOf(id); preload(); }
  modes(); save();
}
const toggle = () => audio.paused ? audio.play().catch(() => {}) : audio.pause();
const prev = () => { if (audio.currentTime > 4) audio.currentTime = 0; else go(step(-1)); };
audio.onended = finish;
function playState() {
  const p = !audio.paused; art.playing = hero.playing = p;
  for (const b of ['play', 'miniPlay']) { $(b).innerHTML = p ? I.pause : I.play; $(b).ariaLabel = p ? 'Pause' : 'Abspielen'; }
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = p ? 'playing' : 'paused';
}
audio.onplay = audio.onpause = playState;
audio.ontimeupdate = () => {
  track();
  const d = isFinite(audio.duration) ? audio.duration : 0, q = d ? audio.currentTime / d : 0;
  art.progress = q; $('seek').style.setProperty('--p', (seeking ? $('seek').value / 10 : q * 100) + '%');
  $('miniBar').style.transform = `scaleX(${q})`; $('dur').textContent = time(d);
  if (!seeking) { $('seek').value = q * 1000; $('cur').textContent = time(audio.currentTime); }
};
audio.onloadedmetadata = () => {
  const s = current(); if (s && s.start) audio.currentTime = lastT = s.start;
  audio.playbackRate = rate; audio.ontimeupdate();
  if (s && !s.dur && isFinite(audio.duration)) { s.dur = audio.duration; put('songs', s).catch(() => {}); render(); }
  try { navigator.mediaSession.setPositionState({ duration: audio.duration, position: audio.currentTime, playbackRate: rate }); } catch {}
};
if ('mediaSession' in navigator) for (const [k, f] of Object.entries({
  play: () => audio.play(), pause: () => audio.pause(), nexttrack: () => go(step(1)), previoustrack: prev,
  seekto: e => { audio.currentTime = e.seekTime; }
})) try { navigator.mediaSession.setActionHandler(k, f); } catch {}

/* ---------- Anzeige ---------- */
function cover(n, s) { n.style.backgroundImage = `url("${s.cover || mon(s.id)}")`; return n; }
function showCurrent() {
  const s = current(); $('mini').hidden = !s; if (!s) { $('player').hidden = true; return; }
  $('miniTitle').textContent = $('pTitle').textContent = s.title;
  $('miniArtist').textContent = $('pArtist').textContent = s.artist || '';
  cover($('miniCover'), s); cover($('bigCover'), s); paintPlayer(); showExtras();
  document.querySelectorAll('li[data-id]').forEach(l => l.classList.toggle('on', l.dataset.id === s.id));
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({
    title: s.title, artist: s.artist || 'Gymtape', artwork: [{ src: s.cover || new URL('icon-512.png', location.href).href, sizes: s.cover ? '400x400' : '512x512' }] });
}
function modes() {
  $('shuffle').classList.toggle('on', shuffle); $('shuffle').ariaPressed = !!shuffle; $('shuffle').innerHTML = shuffle === 'smart' ? SMART : I.shuffle; $('shuffle').ariaLabel = shuffle === 'smart' ? 'Smart Shuffle' : 'Zufällig';
  $('repeat').classList.toggle('on', repeat !== 'off'); $('repeat').innerHTML = repeat === 'one' ? I.one : I.repeat;
  $('repeat').ariaLabel = { off: 'Wiederholen aus', all: 'Alle wiederholen', one: 'Diesen Song wiederholen' }[repeat];
}
const allIds = () => [...songs.values()].sort((a, b) => b.added - a.added).map(s => s.id);
const viewIds = () => {
  const q = $('search').value.trim().toLowerCase();
  return (openList ? openList.ids : allIds()).filter(id => songs.has(id) && (!q || (songs.get(id).title + ' ' + (songs.get(id).artist || '')).toLowerCase().includes(q)));
};
function render() {
  const inLists = tab === 'lists' && !openList, ul = $('list'), st = tab === 'stats'; ul.replaceChildren();
  $('stats').hidden = !st; $('add').hidden = st || !!(openList && openList.auto);
  $('heading').textContent = openList ? openList.name : inLists ? 'Playlists' : st ? 'Statistik' : 'Songs';
  $('back').hidden = !openList; $('add').textContent = openList ? 'Songs wählen' : inLists ? 'Neue Playlist' : 'Song holen';
  document.querySelectorAll('nav button').forEach(b => b.dataset.tab === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  if (st) { $('tools').hidden = $('empty').hidden = true; return renderStats(); }
  const ids = inLists ? [] : viewIds(), source = openList ? openList.ids.length : songs.size;
  $('tools').hidden = inLists || !source;
  if (inLists) {
    const w = el('button', { className: 'open' }, cover(el('span', { className: 'cover' }), { id: 'merkliste-7' }), el('span', { className: 'names' }, el('b', { textContent: 'Merkliste' }), el('small', { textContent: wishes.length + (wishes.length === 1 ? ' TikTok-Link' : ' TikTok-Links') + ', noch nicht offline' })));
    w.onclick = wishMenu; ul.append(el('li', {}, w));
  }
  if (inLists) for (const l of [...AUTO, ...lists]) {
    const first = l.ids.map(i => songs.get(i)).find(s => s && s.cover);
    const o = el('button', { className: 'open' }, cover(el('span', { className: 'cover' }), { id: l.id, cover: first && first.cover }),
      el('span', { className: 'names' }, el('b', { textContent: l.name }), el('small', { textContent: l.ids.length + (l.ids.length === 1 ? ' Song' : ' Songs') })));
    o.onclick = () => { openList = l; $('search').value = ''; render(); };
    ul.append(el('li', {}, o, ...(l.auto ? [] : [moreBtn(l.name, () => listMenu(l))])));
  }
  else for (const id of ids) {
    const s = songs.get(id);
    const o = el('button', { className: 'open' }, cover(el('span', { className: 'cover' }), s),
      el('span', { className: 'names' }, el('b', { textContent: s.title }), el('small', { textContent: [s.fav && '♥', s.artist, s.dur && time((s.end || s.dur) - (s.start || 0))].filter(Boolean).join(' · ') })));
    o.onclick = () => playFrom(viewIds(), id);
    const li = el('li', {}, o, moreBtn(s.title, () => songMenu(s))); li.dataset.id = id; li.classList.toggle('on', queue[pos] === id); ul.append(li);
  }
  const e = $('empty'); e.hidden = ul.children.length > 0;
  if (!e.hidden) {
    const [h, p] = inLists ? ['Noch keine Playlist', 'Mach z.B. eine fürs Aufwärmen und eine für schwere Sätze.']
      : source ? ['Nichts gefunden', 'Kein Song passt zu dieser Suche.']
      : openList ? ['Noch leer', openList.empty || 'Tippe oben auf «Songs wählen».']
      : ['Noch keine Songs', 'Tippe auf «Song holen» und füge einen TikTok-Link ein oder wähle Dateien vom Handy.'];
    e.replaceChildren(el('h2', { textContent: h }), el('p', { textContent: p }));
  }
}
const moreBtn = (name, fn) => { const b = el('button', { className: 'icon', innerHTML: I.more, ariaLabel: 'Mehr zu ' + name }); b.onclick = fn; return b; };
let toastT;
function toast(m, keep) { $('toast').textContent = m; $('toast').hidden = false; clearTimeout(toastT); if (!keep) toastT = setTimeout(() => $('toast').hidden = true, 3500); }

/* ---------- Dialoge ---------- */
function dialog(title, nodes, okText, onOk) {
  const f = $('dlgBody'), row = el('div', { className: 'row' });
  const c = el('button', { type: 'button', className: 'text', textContent: okText ? 'Abbrechen' : 'Schliessen' }); c.onclick = () => $('dlg').close(); row.append(c);
  if (okText) row.append(el('button', { className: 'solid', textContent: okText }));
  f.replaceChildren(el('h2', { textContent: title }), ...nodes, row);
  f.onsubmit = e => { e.preventDefault(); $('dlg').close(); if (onOk) onOk(); };
  if (!$('dlg').open) $('dlg').showModal();
}
const item = (text, fn, cls = '') => { const b = el('button', { type: 'button', className: 'item ' + cls, textContent: text }); b.onclick = () => { $('dlg').close(); fn(); }; return b; };
const field = (label, value = '') => { const i = el('input', { type: 'text', value, autocomplete: 'off' }); return [el('label', {}, label, i), i]; };
const guard = p => p.catch(() => toast('Speichern hat nicht geklappt'));

function songMenu(s, inPlayer) {
  const n = [...(inPlayer ? [] : [item('Als Nächstes spielen', () => playNext(s)), item(s.fav ? 'Aus Favoriten entfernen' : 'Zu Favoriten', () => fav(s))]), item('Zuschneiden', () => trimSong(s)), item('Szene wählen', () => sceneMenu(s)), item('Umbenennen', () => editSong(s)), item('Zu Playlist hinzufügen', () => pickList(s))];
  if (s.link) n.push(item('In TikTok öffnen', () => window.open(s.link, '_blank', 'noopener')));
  if (openList && !openList.auto && !inPlayer) n.push(item('Aus dieser Playlist entfernen', () => { openList.ids = openList.ids.filter(i => i !== s.id); guard(put('lists', openList)); render(); }));
  n.push(item('Song löschen', () => dialog(`«${s.title}» löschen?`, [el('p', { textContent: 'Der Song verschwindet aus der App. Deine Originaldatei bleibt.' })], 'Löschen', () => guard(delSong(s))), 'danger'));
  dialog(s.title, n);
}
function editSong(s) {
  const [a, t] = field('Titel', s.title), [b, r] = field('Künstler (optional)', s.artist);
  dialog('Song benennen', [a, b], 'Speichern', () => { s.title = t.value.trim() || s.title; s.artist = r.value.trim(); guard(put('songs', s)); render(); if (current() === s) showCurrent(); });
  t.select();
}
async function delSong(s) {
  await tx(['songs', 'files', 'lists'], 'readwrite', t => {
    t.objectStore('songs').delete(s.id); t.objectStore('files').delete(s.id);
    for (const l of lists) if (l.ids.includes(s.id)) { l.ids = l.ids.filter(i => i !== s.id); t.objectStore('lists').put(l); }
  });
  songs.delete(s.id); const at = queue.indexOf(s.id), was = at === pos, on = !audio.paused;
  order = order.filter(i => i !== s.id); queue = queue.filter(i => i !== s.id);
  if (at >= 0) {
    if (was) { audio.pause(); if (queue.length) go(at % queue.length, on); else { token++; pos = -1; audio.removeAttribute('src'); audio.load(); showCurrent(); } }
    else if (at < pos) pos--;
  }
  save(); render();
}
function pickList(s) {
  dialog('Zu Playlist hinzufügen', [
    ...lists.map(l => item(l.name, () => { if (!l.ids.includes(s.id)) { l.ids.push(s.id); guard(put('lists', l)); } toast(`In «${l.name}»`); render(); })),
    item('Neue Playlist…', () => newList([s.id]))]);
}
function newList(ids = []) {
  const [a, i] = field('Name');
  dialog('Neue Playlist', [a], 'Erstellen', () => { const l = { id: uid(), name: i.value.trim() || 'Playlist', ids }; lists.push(l); guard(put('lists', l)); if (!ids.length) { tab = 'lists'; openList = l; } render(); });
}
function chooseSongs(l) {
  const boxes = allIds().map(id => { const c = el('input', { type: 'checkbox', checked: l.ids.includes(id), value: id }); return [el('label', { className: 'check' }, c, songs.get(id).title), c]; });
  if (!boxes.length) return toast('Importiere zuerst Songs');
  dialog('Songs wählen', boxes.map(b => b[0]), 'Speichern', () => {
    const on = boxes.map(b => b[1]).filter(c => c.checked).map(c => c.value);
    l.ids = [...l.ids.filter(i => on.includes(i)), ...on.filter(i => !l.ids.includes(i))]; guard(put('lists', l)); render();
  });
}
function listMenu(l) {
  dialog(l.name, [
    item('Umbenennen', () => { const [a, i] = field('Name', l.name); dialog('Playlist umbenennen', [a], 'Speichern', () => { l.name = i.value.trim() || l.name; guard(put('lists', l)); render(); }); }),
    item('Playlist löschen', () => dialog(`«${l.name}» löschen?`, [el('p', { textContent: 'Die Songs bleiben in der App.' })], 'Löschen', () => { lists = lists.filter(x => x !== l); guard(tx(['lists'], 'readwrite', t => t.objectStore('lists').delete(l.id))); render(); }), 'danger')]);
}

/* ---------- Import ---------- */
const TYPES = { mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', flac: 'audio/flac', mp4: 'video/mp4', mov: 'video/quicktime' };
function probe(blob, video) {
  return new Promise(ok => {
    const m = document.createElement(video ? 'video' : 'audio'), u = URL.createObjectURL(blob), out = { dur: 0, cover: '', bad: false };
    let ended = false;
    const end = () => { if (ended) return; ended = true; clearTimeout(t); m.removeAttribute('src'); m.load(); URL.revokeObjectURL(u); ok(out); };
    const t = setTimeout(end, 5000);
    m.muted = true; m.playsInline = true; m.preload = 'auto';
    m.onerror = () => { if (!ended) { out.bad = !out.dur; end(); } };
    m.onloadedmetadata = () => {
      out.dur = isFinite(m.duration) ? m.duration : 0;
      if (!video || !m.videoWidth) return end();
      m.onseeked = () => {
        try {
          const c = el('canvas', { width: 400, height: 400 }), s = Math.min(m.videoWidth, m.videoHeight);
          c.getContext('2d').drawImage(m, (m.videoWidth - s) / 2, (m.videoHeight - s) / 2, s, s, 0, 0, 400, 400);
          out.cover = c.toDataURL('image/jpeg', .8);
        } catch {}
        end();
      };
      m.currentTime = Math.min(1, out.dur / 3);
    };
    m.src = u; m.load();
  });
}
async function importFiles(files, meta) {
  const added = [], failed = []; let full = false;
  for (const [i, f] of files.entries()) {
    toast(`Importiere ${i + 1} von ${files.length}…`, true);
    try {
      const type = f.type || TYPES[f.name.split('.').pop().toLowerCase()] || 'audio/mpeg', buf = await f.arrayBuffer();
      const p = await probe(new Blob([buf], { type }), type.startsWith('video'));
      if (p.bad) { failed.push(f.name); continue; }
      const s = { id: uid(), title: (files.length === 1 && meta && meta.title) || f.name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim() || 'Song', artist: (meta && meta.artist) || '', link: (meta && meta.link) || '', dur: p.dur, cover: p.cover, added: Date.now() + i };
      await tx(['songs', 'files'], 'readwrite', t => { t.objectStore('files').put({ id: s.id, buf, type }); t.objectStore('songs').put(s); });
      songs.set(s.id, s); added.push(s);
    } catch (e) { failed.push(f.name); if (e && e.name === 'QuotaExceededError') { full = true; break; } }
  }
  render();
  toast(full ? 'Speicher ist voll, nicht alles wurde importiert' : failed.length ? `${added.length} importiert, nicht lesbar: ${failed.join(', ')}` : added.length === 1 ? 'Song importiert' : `${added.length} Songs importiert`);
  if (added.length && meta && meta.wish) dropWish(meta.wish);
  if (added.length === 1 && !(meta && meta.title)) editSong(added[0]);
  try { navigator.storage.persist(); } catch {}
}

/* ---------- TikTok-Link ---------- */
let pending = null;
const tiktokUrl = t => { const m = String(t).match(/https:\/\/[^\s]+/); if (!m) return null; try { const u = new URL(m[0]); return /(^|\.)tiktok\.com$/.test(u.hostname) ? u : null; } catch { return null; } };
async function linkInfo(u) {
  const out = { title: '', artist: '', link: u.origin + u.pathname, vid: (u.pathname.match(/\/video\/(\d+)/) || [])[1] || '' };
  const sound = u.pathname.match(/\/music\/(.+)-\d+/), user = u.pathname.match(/\/@([^/]+)/);
  if (sound) { try { out.title = decodeURIComponent(sound[1]).replace(/-/g, ' '); } catch {} return out; }
  if (user) out.artist = '@' + user[1];
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 6000);
  try { // offizielle TikTok-Schnittstelle: liefert Titel und Ersteller, keinen Ton
    const j = await (await fetch('https://www.tiktok.com/oembed?url=' + encodeURIComponent(out.link), { signal: stop.signal, credentials: 'omit', referrerPolicy: 'no-referrer' })).json();
    out.title = String(j.title || '').replace(/[#@]\S+/g, '').replace(/\s+/g, ' ').trim().slice(0, 60); out.artist = String(j.author_name || out.artist); if (/^\d+$/.test(j.embed_product_id)) out.vid = j.embed_product_id;
  } catch {} finally { clearTimeout(t); }
  return out;
}
const btn = (text, cls, fn) => { const b = el('button', { type: 'button', className: cls, textContent: text }); b.onclick = fn; return b; };
const pickFiles = meta => { pending = meta; $('dlg').close(); $('file').click(); };
function getSong() {
  const i = el('input', { type: 'url', placeholder: 'https://vm.tiktok.com/…', autocomplete: 'off' });
  const use = async v => { const u = tiktokUrl(v); if (!u) return toast('Das ist kein TikTok-Link'); $('dlg').close(); toast('Lese den Link…', true); const m = await linkInfo(u); $('toast').hidden = true; fromLink(m); };
  const paste = btn('TikTok-Link einfügen', 'solid wide', async () => { let v = ''; try { v = await navigator.clipboard.readText(); } catch {} if (tiktokUrl(v)) use(v); else { i.focus(); toast('Kein TikTok-Link kopiert. Du kannst ihn auch ins Feld tippen.'); } });
  const f = el('label', {}, 'Oder Link hier eintragen', i); i.onchange = () => i.value && use(i.value);
  dialog('Song holen', [paste, f, btn('Videos oder MP3s wählen', 'line wide', () => pickFiles(null))]);
}
function fromLink(m) {
  const [a, t] = field('Titel', m.title), [b, r] = field('Künstler (optional)', m.artist);
  const open = el('a', { className: 'line wide', href: m.link, target: '_blank', rel: 'noopener', textContent: '1. In TikTok öffnen' });
  dialog('Fast geschafft', [a, b, el('p', { textContent: 'In TikTok: Teilen → Video sichern. Schon gesichert? Dann direkt zu Schritt 2.' }), open,
    btn('2. Gesichertes Video wählen', 'solid wide', () => pickFiles({ title: t.value.trim(), artist: r.value.trim(), link: m.link })), btn('Nur merken', 'line wide', () => { $('dlg').close(); addWish({ ...m, title: t.value.trim(), artist: r.value.trim() }); })]);
}

/* ---------- Bilder ---------- */
const hero = new Scene($('heroArt'), true), art = new Scene($('art'), false);
function paintHero() { const h = new Date().getHours(); hero.resize(); hero.set(h >= 19 || h < 6 ? 'mond' : 'sonne', 21); hero.active = true; }
function paintPlayer() {
  const s = current(); if (!s || $('player').hidden) return;
  const th = THEMES[s.scene] ? s.scene : themeFor(s.id); art.resize($('panel').offsetTop); art.set(th, hash(s.id)); art.active = true; $('sceneSeal').textContent = THEMES[th].kanji;
}
let lastFrame = 0;
function loop(now) {
  requestAnimationFrame(loop); const dt = now - lastFrame; if (dt < 30) return; lastFrame = now;
  if (document.hidden) return;
  if (!$('player').hidden) art.frame(Math.min(.1, dt / 1000)); else if (scrollY < 260) hero.frame(Math.min(.1, dt / 1000));
}
addEventListener('resize', () => { paintHero(); paintPlayer(); });
// Wischen im Bild: links/rechts wechselt den Song, runter schliesst den Player
let sx, sy; $('art').onpointerdown = e => { sx = e.clientX; sy = e.clientY; };
$('art').onpointerup = e => { const x = e.clientX - sx, y = e.clientY - sy; if (Math.abs(x) > 60 && Math.abs(x) > Math.abs(y)) x < 0 ? go(step(1)) : go(step(-1)); else if (y > 80) $('close').click(); };

/* ---------- Bedienung ---------- */
$('close').innerHTML = I.down; $('prev').innerHTML = I.prev; $('next').innerHTML = $('miniNext').innerHTML = I.next; $('shuffle').innerHTML = I.shuffle;
$('add').onclick = () => openList ? chooseSongs(openList) : tab === 'lists' ? newList() : getSong();
$('file').onchange = async e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) { $('add').disabled = true; try { const m = pending; pending = null; await importFiles(f, m); } finally { $('add').disabled = false; } } };
$('back').onclick = () => { openList = null; $('search').value = ''; render(); };
document.querySelectorAll('nav button').forEach(b => b.onclick = () => { tab = b.dataset.tab; openList = null; $('search').value = ''; render(); });
$('search').oninput = render;
$('shuffleAll').onclick = () => { const ids = viewIds(); if (ids.length) { shuffle = 'smart'; modes(); playFrom(ids); } };
$('play').onclick = $('miniPlay').onclick = toggle;
$('next').onclick = $('miniNext').onclick = () => go(step(1)); $('prev').onclick = prev;
$('miniOpen').onclick = () => { $('player').hidden = false; paintPlayer(); $('close').focus({ preventScroll: true }); }; $('close').onclick = () => { $('player').hidden = true; art.active = false; };
$('shuffle').onclick = () => { setShuffle(shuffle === 'smart' ? false : shuffle ? 'smart' : true); toast(shuffle === 'smart' ? 'Smart Shuffle: Lieblinge öfter vorne, Übersprungenes später' : shuffle ? 'Zufällig' : 'Der Reihe nach'); };
$('repeat').onclick = () => { repeat = { off: 'all', all: 'one', one: 'off' }[repeat]; modes(); save(); };
$('seek').oninput = () => { seeking = true; $('seek').style.setProperty('--p', $('seek').value / 10 + '%'); $('cur').textContent = time($('seek').value / 1000 * (audio.duration || 0)); };
$('seek').onchange = () => { if (isFinite(audio.duration)) audio.currentTime = $('seek').value / 1000 * audio.duration; seeking = false; };

(async () => {
  paintHero(); requestAnimationFrame(loop); setupExtras(); playState(); modes();
  if (!(matchMedia('(display-mode: standalone)').matches || navigator.standalone)) {
    $('hint').hidden = false; $('hint').textContent = 'Zuerst installieren: Teilen → «Zum Home-Bildschirm». Importiere Songs erst dort, denn Safari und die installierte App haben getrennte Speicher.';
  }
  try {
    db = await openDB();
    songs = new Map((await getAll('songs')).map(s => [s.id, s])); lists = await getAll('lists'); log = new Map((await getAll('log')).map(l => [l.id, l])); wishes = await getAll('wish');
  } catch { toast('Kein Speicher verfügbar. Ist der private Modus an?', true); $('add').disabled = true; }
  try {
    const o = JSON.parse(localStorage.getItem('gymtape'));
    if (o) { shuffle = o.shuffle; repeat = o.repeat; if (RATES.some(r => r[0] === o.rate)) rate = o.rate; const id = o.queue[o.pos]; queue = o.queue.filter(i => songs.has(i)); order = o.order.filter(i => songs.has(i)); modes(); if (queue.length) go(Math.max(0, queue.indexOf(id)), false); }
  } catch {}
  setRate(rate); render();
  if ('serviceWorker' in navigator) {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.oncontrollerchange = () => { if (had && audio.paused && !$('dlg').open) location.reload(); };
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
