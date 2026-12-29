'use strict';
const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
/* Smart Shuffle, Statistik, Tempo, Satzpause, Merkliste, Backup */
const HEART = svg('M12 20.500C5 15.500 2.500 12 2.500 8.500 2.500 5.500 4.700 3.500 7.200 3.500c2 0 3.700 1 4.800 3 1.100-2 2.800-3 4.800-3 2.500 0 4.700 2 4.700 5 0 3.500-2.500 7-9.500 12z');
const SMART = svg('M15 9l4 4-4 4v-3h-2.200l-2.500-3.300 1.300-1.700 2.100 2.700H15zM3 7h4.300l2 2.700L8 11.400 6.300 9H3zM15 3.500l4 4-4 4V9h-1.200L7.300 19H3v-2h3.300L12.800 7H15zM20 14l.9 2.600 2.600.9-2.600.9L20 21l-.9-2.600-2.600-.9 2.600-.9z');
const DAY = 864e5;
let log = new Map(), wishes = [], rate = 1, trackId = null, heard = 0, secs = 0, lastT = 0, ending = false;

/* ---------- Smart Shuffle ---------- */
function weight(s) {
  const h = s.last ? (Date.now() - s.last) / 36e5 : Infinity, plays = s.plays || 0, skips = s.skips || 0;
  return (s.fav ? 2 : 1) * (1 + Math.min(plays, 20) / 20) * (1 - .8 * skips / (plays + skips + 2))
    * (h < 1 ? .2 : h < 6 ? .6 : h > 168 ? 1.4 : 1) * (Date.now() - s.added < 3 * DAY ? 1.3 : 1);
}
function smart(ids, after) {
  const rest = ids.filter(i => songs.has(i)), out = []; let artist = after && songs.get(after) ? songs.get(after).artist : '';
  while (rest.length) {
    const w = rest.map(i => { const s = songs.get(i); return weight(s) * (artist && s.artist === artist ? .12 : 1); });
    let r = Math.random() * w.reduce((a, b) => a + b, 0), k = 0; while (k < rest.length - 1 && (r -= w[k]) > 0) k++;
    const id = rest.splice(k, 1)[0]; artist = songs.get(id).artist; out.push(id);
  }
  return out;
}
const mixer = (ids, after) => shuffle === 'smart' ? smart(ids, after) : mix(ids);

/* ---------- Mitzählen ---------- */
const dayKey = d => { d = new Date(d); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function flushLog() {
  if (secs < 1 || !db) return; const id = dayKey(Date.now()), l = log.get(id) || { id, secs: 0 };
  l.secs += secs; secs = 0; log.set(id, l); put('log', l).catch(() => {});
}
function commit(ended) {
  const s = songs.get(trackId), h = heard; heard = 0; flushLog(); if (!s) return;
  const len = (s.end || s.dur || 0) - (s.start || 0); if (!len || h < .5) return;
  if (h >= len * .5) { s.plays = (s.plays || 0) + 1; s.last = Date.now(); }
  else if (!ended && h < len * .3) s.skips = (s.skips || 0) + 1; else return;
  put('songs', s).catch(() => {});
}
function track() {
  const t = audio.currentTime, d = t - lastT; lastT = t;
  if (d > 0 && d < 3 && !audio.paused) { heard += d; secs += d / rate; if (secs > 20) flushLog(); }
  const s = songs.get(trackId); if (s && s.end && t >= s.end && !audio.paused && trackId === queue[pos]) finish();
  tickRest();
}
function finish() {
  if (ending) return; ending = true; commit(true);
  if (repeat === 'one') { const s = current(); audio.currentTime = lastT = (s && s.start) || 0; audio.play().catch(() => {}); ending = false; return; }
  if (repeat === 'off' && pos === queue.length - 1) return go(0, false);
  go(step(1));
}
function fav(s) { s.fav = !s.fav; guard(put('songs', s)); if (current() === s) showExtras(); render(); }
function playNext(s) {
  if (!queue.length) return playFrom([s.id], s.id); if (queue[pos] === s.id) return toast('Läuft gerade');
  const now = queue[pos]; queue = queue.filter(i => i !== s.id); pos = queue.indexOf(now); queue.splice(pos + 1, 0, s.id);
  if (!order.includes(s.id)) order.push(s.id); preload(); save(); toast('Kommt als Nächstes');
}

/* ---------- Tempo ---------- */
const RATES = [[.8, 'Slowed'], [.9, 'Leicht slowed'], [1, 'Normal'], [1.15, 'Leicht sped up'], [1.25, 'Sped up'], [1.4, 'Nightcore']];
function setRate(r) { rate = r; audio.preservesPitch = audio.webkitPreservesPitch = false; audio.defaultPlaybackRate = audio.playbackRate = r; $('tempo').lastChild.textContent = String(r).replace('.', ',') + '×'; $('tempo').classList.toggle('on', r !== 1); save(); }
const tempoMenu = () => dialog('Tempo', RATES.map(([r, n]) => item(`${n} (${String(r).replace('.', ',')}×)${r === rate ? '  ✓' : ''}`, () => setRate(r))));

/* ---------- Satzpause ---------- */
let rest = null, ac = null;
function gong() {
  if (!ac) return; const t = ac.currentTime + .03, k = ac;
  for (const [f, g, l] of [[98, .5, 4], [147, .3, 3.2], [233, .26, 2.6], [311, .16, 2], [523, .1, 1.2]]) { const o = k.createOscillator(), v = k.createGain(); o.frequency.value = f; v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(g, t + .012); v.gain.exponentialRampToValueAtTime(.0008, t + l); o.connect(v).connect(k.destination); o.start(t); o.stop(t + l); }
  ac = null; setTimeout(() => k.close(), 4600);
}
function startRest(s) {
  stopRest(); try { ac = new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch { ac = null; }
  rest = { end: Date.now() + s * 1000, iv: setInterval(tickRest, 250) }; tickRest();
}
function stopRest() { if (rest) clearInterval(rest.iv); rest = null; if (ac) { ac.close(); ac = null; } $('restTime').hidden = true; $('restBtn').lastChild.textContent = 'Satzpause'; $('restBtn').classList.remove('on'); }
function tickRest() {
  if (!rest) return; const left = Math.ceil((rest.end - Date.now()) / 1000);
  if (left <= 0) { gong(); clearInterval(rest.iv); rest = null; stopRest(); toast('Nächster Satz!'); return; }
  $('restTime').hidden = false; $('restTime').textContent = time(left); $('restBtn').lastChild.textContent = 'Stoppen'; $('restBtn').classList.add('on');
}
const restMenu = () => rest ? stopRest() : dialog('Satzpause', [el('p', { textContent: 'Am Ende ertönt ein Gong.' }), ...[60, 90, 120, 180, 240, 300].map(s => item(time(s) + ' Minuten', () => startRest(s)))]);

/* ---------- Als Nächstes, Zuschneiden, Szene ---------- */
function queueMenu() {
  const n = []; for (let i = 1; i < Math.min(queue.length, 21); i++) { const k = (pos + i) % queue.length, s = songs.get(queue[k]); if (k < pos && repeat === 'off') break; if (s) n.push(item(s.title, () => go(queue.indexOf(s.id)))); }
  dialog('Als Nächstes', n.length ? n : [el('p', { textContent: 'Danach kommt nichts mehr.' })]);
}
function trimSong(s) {
  if (current() !== s) playFrom(viewIds().includes(s.id) ? viewIds() : [s.id], s.id);
  const D = s.dur || audio.duration || 0; if (!D) return toast('Spiel den Song zuerst einmal ab');
  const mk = (l, v) => { const o = el('b'), i = el('input', { type: 'range', min: 0, max: D, step: .1, value: v }); i.setAttribute('aria-label', l); return [el('label', { className: 'trim' }, l + ' ', o, i), i, o]; };
  const [a, x, xo] = mk('Start', s.start || 0), [b, y, yo] = mk('Ende', s.end || D);
  const show = () => { xo.textContent = time(+x.value); yo.textContent = time(+y.value); }; show();
  const from = p => { audio.currentTime = lastT = Math.max(0, p); audio.play().catch(() => {}); };
  x.oninput = () => { if (+x.value > y.value - 1) x.value = y.value - 1; show(); }; y.oninput = () => { if (+y.value < +x.value + 1) y.value = +x.value + 1; show(); };
  x.onchange = () => from(+x.value); y.onchange = () => from(+y.value - 3);
  dialog('Zuschneiden', [el('p', { textContent: 'Schneidet Gelaber oder Stille weg. Die Datei bleibt ganz.' }), a, b], 'Speichern', () => { s.start = +x.value < .15 ? 0 : +x.value; s.end = +y.value > D - .15 ? 0 : +y.value; guard(put('songs', s)); from(s.start); });
}
const sceneMenu = s => dialog('Szene wählen', [['', 'Automatisch'], ...Object.entries(THEMES).map(([k, t]) => [k, t.name])].map(([k, n]) => item(n + ((s.scene || '') === k ? '  ✓' : ''), () => { s.scene = k; guard(put('songs', s)); if (current() === s) paintPlayer(); })));

/* ---------- Automatische Playlists ---------- */
const auto = (id, name, empty, f) => ({ id, name, empty, auto: true, get ids() { return f([...songs.values()]).map(s => s.id); } });
const AUTO = [
  auto('auto-fav', 'Favoriten', 'Tippe im Player auf das Herz.', a => a.filter(s => s.fav).sort((x, y) => y.added - x.added)),
  auto('auto-top', 'Meistgehört', 'Hör ein paar Songs, dann füllt sich das von selbst.', a => a.filter(s => s.plays).sort((x, y) => y.plays - x.plays).slice(0, 25)),
  auto('auto-old', 'Lange nicht gehört', 'Hier landen Songs, die du über zwei Wochen nicht gehört hast.', a => a.filter(s => Date.now() - (s.last || s.added) > 14 * DAY).sort((x, y) => (x.last || x.added) - (y.last || y.added)))
];

/* ---------- Merkliste (offizieller TikTok-Player) ---------- */
async function addWish(m) { const w = { id: uid(), title: m.title || 'TikTok-Song', artist: m.artist, link: m.link, vid: m.vid || '' }; wishes.push(w); await guard(put('wish', w)); toast('Auf der Merkliste'); render(); }
function dropWish(id) { wishes = wishes.filter(w => w.id !== id); guard(tx(['wish'], 'readwrite', t => t.objectStore('wish').delete(id))); render(); }
const wishMenu = () => dialog('Merkliste', wishes.length ? wishes.map(w => item(w.title + (w.artist ? ' · ' + w.artist : ''), () => openWish(w))) : [el('p', { textContent: 'Leer. Füge unter «Song holen» einen TikTok-Link ein und tippe auf «Nur merken».' })]);
function openWish(w) {
  const n = []; audio.pause();
  if (/^\d+$/.test(w.vid)) n.push(el('iframe', { className: 'tt', title: 'TikTok-Player', allow: 'autoplay; encrypted-media', referrerPolicy: 'strict-origin-when-cross-origin', src: `https://www.tiktok.com/player/v1/${w.vid}?loop=1&autoplay=1&rel=0` }));
  n.push(el('p', { textContent: 'Für offline: in TikTok sichern, dann hier wählen.' }), el('a', { className: 'line wide', href: w.link, target: '_blank', rel: 'noopener', textContent: 'In TikTok öffnen' }),
    btn('Gesichertes Video wählen', 'solid wide', () => pickFiles({ ...w, wish: w.id })), item('Von der Merkliste entfernen', () => dropWish(w.id), 'danger'));
  dialog(w.title, n);
}

/* ---------- Statistik ---------- */
const RANKS = [[0, 'Ashigaru'], [1, 'Ronin'], [5, 'Samurai'], [20, 'Hatamoto'], [60, 'Daimyo'], [150, 'Shogun']];
const mins = s => s < 5940 ? Math.round(s / 60) + ' min' : (s / 3600).toFixed(1).replace('.', ',') + ' h';
function streak() { let n = 0; const d = new Date(); const ok = () => (log.get(dayKey(d)) || { secs: 0 }).secs >= 60; if (!ok()) d.setDate(d.getDate() - 1); while (ok()) { n++; d.setDate(d.getDate() - 1); } return n; }
function renderStats() {
  flushLog(); const total = [...log.values()].reduce((a, l) => a + l.secs, 0), h = total / 3600, i = RANKS.findLastIndex(r => h >= r[0]), nx = RANKS[i + 1];
  const week = Array.from({ length: 7 }, (_, k) => { const d = new Date(); d.setDate(d.getDate() - 6 + k); return [d.toLocaleDateString('de-CH', { weekday: 'short' }).slice(0, 2), (log.get(dayKey(d)) || { secs: 0 }).secs]; });
  const max = Math.max(60, ...week.map(w => w[1])), days = streak(), bars = el('div', { className: 'bars' });
  for (const [n, s] of week) { const b = el('i'); b.style.height = Math.max(2, s / max * 88) + 'px'; bars.append(el('div', {}, el('small', { textContent: s >= 60 ? Math.round(s / 60) : '' }), b, el('span', { textContent: n }))); }
  const bar = el('div', { className: 'rankbar' }, el('i')); bar.firstChild.style.width = (nx ? (h - RANKS[i][0]) / (nx[0] - RANKS[i][0]) * 100 : 100) + '%';
  const top = AUTO[1].ids.slice(0, 5).map(id => songs.get(id)), ol = el('ol', { className: 'top' }, ...top.map(s => el('li', {}, cover(el('span', { className: 'cover' }), s), el('span', { className: 'names' }, el('b', { textContent: s.title }), el('small', { textContent: s.plays + '× gehört' })))));
  const f = el('input', { type: 'file', hidden: true }); f.onchange = () => f.files[0] && restore(f.files[0]);
  $('stats').replaceChildren(el('p', { className: 'rank' }, 'Dein Rang', el('strong', { textContent: RANKS[i][1] })), bar,
    el('p', { className: 'sub', textContent: `${mins(total)} gehört` + (nx ? `, noch ${mins(nx[0] * 3600 - total)} bis ${nx[1]}` : '') + (days ? `. ${days} ${days === 1 ? 'Tag' : 'Tage'} in Folge.` : '.') }),
    el('h2', { textContent: 'Letzte 7 Tage, in Minuten' }), bars, ...(top.length ? [el('h2', { textContent: 'Deine Top 5' }), ol] : []),
    el('h2', { textContent: 'Backup' }), el('p', { className: 'sub', textContent: 'Eine Datei mit allen Songs, Playlists und Zahlen. Damit ist nichts weg, falls die App gelöscht wird.' }),
    btn('Backup speichern', 'line wide', backup), btn('Backup laden', 'line wide', () => f.click()), f);
}

/* ---------- Backup: "GYM1", Länge, JSON, dann alle Dateien ---------- */
async function backup() {
  if (!songs.size) return toast('Noch keine Songs zum Sichern');
  try {
    const parts = [], files = []; let n = 0;
    for (const id of songs.keys()) { toast(`Packe ${++n} von ${songs.size}…`, true); const f = await get('files', id); if (f) { const b = new Blob([f.buf]); parts.push(b); files.push({ id, type: f.type, size: b.size }); } }
    const head = new TextEncoder().encode(JSON.stringify({ songs: [...songs.values()], lists, log: [...log.values()], wishes, files })), len = new Uint8Array(4); new DataView(len.buffer).setUint32(0, head.length);
    const file = new File(['GYM1', len, head, ...parts], `gymtape-${dayKey(Date.now())}.gymtape`, { type: 'application/octet-stream' }); $('toast').hidden = true;
    dialog('Backup ist bereit', [el('p', { textContent: `${files.length} Songs, ${(file.size / 1048576).toFixed(1).replace('.', ',')} MB. Speichere es am besten in «Dateien» oder iCloud Drive.` })], 'Speichern', async () => {
      if (navigator.canShare && navigator.canShare({ files: [file] })) { try { return await navigator.share({ files: [file] }); } catch (e) { if (e.name === 'AbortError') return; } }
      const u = URL.createObjectURL(file); el('a', { href: u, download: file.name }).click(); setTimeout(() => URL.revokeObjectURL(u), 60000);
    });
  } catch { toast('Backup hat nicht geklappt'); }
}
async function restore(file) {
  try {
    const h = new Uint8Array(await file.slice(0, 8).arrayBuffer()); if (new TextDecoder().decode(h.slice(0, 4)) !== 'GYM1') throw 0;
    let at = 8 + new DataView(h.buffer).getUint32(4); const j = JSON.parse(await file.slice(8, at).text()), by = new Map(j.songs.map(s => [s.id, s])); let n = 0;
    const num = v => Number.isFinite(v) && v > 0 ? v : 0, str = v => String(v || '').slice(0, 300);
    for (const f of j.files) {
      const a = at; at += f.size; const s = by.get(f.id); if (!s || songs.has(f.id) || at > file.size) continue;
      toast(`Lade ${n + 1}…`, true); const buf = await file.slice(a, at).arrayBuffer();
      const c = { id: str(s.id), title: str(s.title) || 'Song', artist: str(s.artist), link: tiktokUrl(s.link) ? s.link : '', cover: /^data:image\/jpeg;base64,[\w+/=]+$/.test(s.cover) ? s.cover : '', scene: THEMES[s.scene] ? s.scene : '', fav: !!s.fav, dur: num(s.dur), added: num(s.added) || Date.now(), start: num(s.start), end: num(s.end), plays: num(s.plays), skips: num(s.skips), last: num(s.last) };
      await tx(['songs', 'files'], 'readwrite', t => { t.objectStore('files').put({ id: c.id, buf, type: str(f.type) }); t.objectStore('songs').put(c); }); songs.set(c.id, c); n++;
    }
    for (const l of j.lists || []) if (!lists.some(x => x.id === l.id)) { const c = { id: str(l.id), name: str(l.name) || 'Playlist', ids: l.ids.filter(i => songs.has(i)) }; lists.push(c); await put('lists', c); }
    for (const l of j.log || []) if (/^\d{4}-\d\d-\d\d$/.test(l.id) && num(l.secs) > (log.get(l.id) || { secs: 0 }).secs) { const c = { id: l.id, secs: l.secs }; log.set(c.id, c); await put('log', c); }
    for (const w of j.wishes || []) if (tiktokUrl(w.link) && !wishes.some(x => x.id === w.id)) { const c = { id: str(w.id), title: str(w.title), artist: str(w.artist), link: w.link, vid: str(w.vid) }; wishes.push(c); await put('wish', c); }
    toast(n === 1 ? '1 Song geladen' : `${n} Songs geladen`); render();
  } catch (e) { toast(e && e.name === 'QuotaExceededError' ? 'Speicher ist voll' : 'Das ist kein gültiges Gymtape-Backup'); }
}

function showExtras() { const s = current(); if (!s) return; $('heart').classList.toggle('on', !!s.fav); $('heart').ariaPressed = !!s.fav; }
function setupExtras() {
  $('heart').innerHTML = HEART; $('heart').onclick = () => current() && fav(current());
  $('more').innerHTML = I.more; $('more').onclick = () => current() && songMenu(current(), true);
  $('tempo').onclick = tempoMenu; $('restBtn').onclick = restMenu; $('queueBtn').onclick = queueMenu; $('restTime').onclick = stopRest;
  $('dlg').addEventListener('close', () => { if (!$('dlg').open) $('dlgBody').querySelectorAll('iframe').forEach(f => f.remove()); });
  addEventListener('visibilitychange', () => { if (document.hidden) flushLog(); }); audio.addEventListener('pause', flushLog);
}
