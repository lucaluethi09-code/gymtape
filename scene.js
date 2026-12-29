'use strict';
/* Tuschelandschaften: alles wird hier gezeichnet, es gibt keine Bilddateien. */
const THEMES = {
  sonne:  { name: 'Rote Sonne', kanji: '日', paper: [233, 220, 194], ink: [30, 25, 22], hill: [22, 18, 17], disc: [203, 48, 27], top: [38, 62, 92], cloud: [243, 233, 212], bloom: [208, 78, 66], fall: [196, 60, 48], scarf: [226, 172, 62], flora: 'kirsche' },
  mond:   { name: 'Mondnacht',  kanji: '月', paper: [52, 78, 108], ink: [10, 17, 30], hill: [7, 11, 20], disc: [240, 230, 203], top: [10, 17, 32], cloud: [92, 120, 148], bloom: [150, 170, 190], fall: [238, 205, 120], scarf: [205, 52, 34], flora: 'bambus' },
  gold:   { name: 'Goldschirm', kanji: '金', paper: [208, 162, 72], ink: [38, 24, 12], hill: [26, 16, 10], disc: [168, 34, 24], top: [92, 48, 20], cloud: [232, 196, 112], bloom: [186, 52, 24], fall: [178, 40, 22], scarf: [244, 230, 196], flora: 'kirsche' },
  schnee: { name: 'Schneeland', kanji: '雪', paper: [214, 221, 222], ink: [40, 50, 62], hill: [24, 30, 39], disc: [188, 44, 34], top: [66, 90, 114], cloud: [238, 242, 242], bloom: [255, 255, 255], fall: [255, 255, 255], scarf: [120, 165, 190], flora: 'bambus' }
};
const TAU = Math.PI * 2;
const rgba = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const themeFor = id => Object.keys(THEMES)[hash(id) % 4];
const rng = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
function noise(r) {
  const v = Array.from({ length: 256 }, r);
  const n = x => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return v[i & 255] * (1 - u) + v[i + 1 & 255] * u; };
  return x => (n(x) * .55 + n(x * 2.1 + 9) * .27 + n(x * 4.7 + 31) * .12 + n(x * 11 + 77) * .06);
}
function stroke(c, pts, width, color, r) {
  // Pinselstrich: Umriss mit wechselnder Breite, dazu trockene Streifen
  const L = [], R = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const w = width(i / (n - 1)) * (.8 + r() * .4) / 2, nx = -(b[1] - a[1]) / l * w, ny = (b[0] - a[0]) / l * w;
    L.push([pts[i][0] + nx, pts[i][1] + ny]); R.unshift([pts[i][0] - nx, pts[i][1] - ny]);
  }
  c.fillStyle = color; c.beginPath(); [...L, ...R].forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.fill();
}

class Scene {
  constructor(canvas, wide) {
    this.cv = canvas; this.c = canvas.getContext('2d'); this.wide = wide; this.progress = 0; this.active = false; this.calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
    this.playing = false; this.speed = .3; this.t = 0; this.cut = null;
  }
  set(theme, seed) {
    if (this.key === theme + seed) return;
    const old = this.key && this.active && !this.calm && this.cv.width;
    if (old) { const s = document.createElement('canvas'); s.width = this.cv.width; s.height = this.cv.height; s.getContext('2d').drawImage(this.cv, 0, 0); this.cut = { img: s, t0: performance.now() }; }
    this.key = theme + seed; this.theme = THEMES[theme]; this.seed = seed; this.build();
  }
  resize(ridge) {
    const w = this.cv.clientWidth, h = this.cv.clientHeight; if (!w || !h) return;
    ridge = ridge || h * .8;
    if (w === this.W && h === this.H && ridge === this.ridge) return;
    this.W = w; this.H = h; this.ridge = ridge; this.d = Math.min(2, devicePixelRatio || 1);
    this.cv.width = w * this.d; this.cv.height = h * this.d; this.cut = null; this.build();
  }
  layer() { const k = document.createElement('canvas'); k.width = this.cv.width; k.height = this.cv.height; const c = k.getContext('2d'); c.scale(this.d, this.d); return [k, c]; }
  build() {
    if (!this.W || !this.theme) return;
    const { W, H, ridge, theme: T, wide } = this, r = rng(this.seed), [bg, c] = this.layer(); this.bg = bg;
    c.fillStyle = rgba(T.paper); c.fillRect(0, 0, W, H);
    // Papierfasern
    for (let i = 0; i < W * H / 260; i++) { const x = r() * W, y = r() * H, l = 2 + r() * 9, a = r() * TAU; c.strokeStyle = r() < .5 ? rgba(T.ink, .05) : 'rgba(255,255,255,.09)'; c.lineWidth = .6; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke(); }
    // Bokashi: dunkler Verlauf am oberen Himmelsrand, wie bei alten Holzschnitten
    let g = c.createLinearGradient(0, 0, 0, H * (wide ? .55 : .24)); g.addColorStop(0, rgba(T.top)); g.addColorStop(.3, rgba(T.top, .75)); g.addColorStop(1, rgba(T.top, 0)); c.fillStyle = g; c.fillRect(0, 0, W, H);
    // Sonne / Mond
    const S = this.sun = wide ? { x: W * .7, y: H * .47, r: Math.min(H * .27, W * .17) } : { x: W / 2, y: ridge * .53, r: Math.min(W * .27, ridge * .28) };
    if (T === THEMES.mond) { g = c.createRadialGradient(S.x, S.y, S.r * .8, S.x, S.y, S.r * 2.3); g.addColorStop(0, rgba(T.disc, .32)); g.addColorStop(1, rgba(T.disc, 0)); c.fillStyle = g; c.fillRect(0, 0, W, H); }
    c.save(); c.beginPath(); for (let i = 0; i <= 120; i++) { const a = i / 120 * TAU, q = S.r * (1 + (r() - .5) * .014); c.lineTo(S.x + Math.cos(a) * q, S.y + Math.sin(a) * q); } c.fillStyle = rgba(T.disc); c.fill(); c.clip();
    for (let i = 0; i < 90; i++) { const y = S.y - S.r + r() * S.r * 2, x = S.x - S.r + r() * S.r * 2; c.fillStyle = r() < .5 ? rgba(T.paper, .1) : rgba(T.ink, .05); c.fillRect(x, y, S.r * (.2 + r() * .9), .5 + r() * 1.6); }
    c.restore();
    // Wolkenbänder
    const cloud = (x, y, w, h, a) => { c.fillStyle = rgba(T.cloud, a); for (const [dx, dy, k] of [[0, 0, 1], [w * .22, h * .95, .7], [-w * .1, h * 1.9, .55]]) { c.beginPath(); c.roundRect(x + dx, y + dy, w * k, h, h / 2); c.fill(); } };
    const ch = wide ? H * .035 : 10;
    cloud(-W * .12, (wide ? H * .3 : ridge * .3), W * .42, ch, .75); cloud(W * .72, (wide ? H * .24 : ridge * .42), W * .4, ch, .75);
    // Berge, von hinten nach vorn
    const layers = wide ? [[.62, .3, .34], [.74, .26, .6], [.86, .16, .85]] : [[.8, .3, .26], [.9, .26, .46], [.99, .2, .72]];
    layers.forEach(([base, amp, a], k) => {
      const n = noise(r), y0 = ridge * base, off = r() * 50, fr = 2.1 + k * .8, Y = x => { const u = x / W; let v = n(u * fr + off); v = Math.pow(v, 1.35) * 1.6; const dip = wide ? 1 : .3 + Math.min(1, Math.abs(u - .5) * 2.3) * .95; return y0 - v * dip * ridge * amp * 1.5; };
      const pts = []; for (let x = -4; x <= W + 4; x += 2) pts.push([x, Y(x)]);
      const top = Math.min(...pts.map(p => p[1])), bot = Math.max(y0 + ridge * .1, ...pts.map(p => p[1])), path = () => { c.beginPath(); c.moveTo(-4, bot + 60); pts.forEach(p => c.lineTo(p[0], p[1])); c.lineTo(W + 4, bot + 60); };
      path(); g = c.createLinearGradient(0, top, 0, bot); g.addColorStop(0, rgba(T.paper)); g.addColorStop(1, rgba(T.paper, .8)); c.fillStyle = g; c.fill();
      path(); g = c.createLinearGradient(0, top, 0, bot); g.addColorStop(0, rgba(T.ink, a)); g.addColorStop(.5, rgba(T.ink, a * .45)); g.addColorStop(1, rgba(T.ink, 0)); c.fillStyle = g; c.fill();
      for (let i = 0; i < W * .9; i++) { const x = r() * W, y = Y(x) + r() * r() * ridge * .13, l = 4 + r() * 16, s = Y(x + 3) - Y(x - 3); c.strokeStyle = rgba(T.ink, a * r() * .5); c.lineWidth = .5 + r() * 1.5; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (s > 0 ? 1 : -1) * l * .55, y + l); c.stroke(); }
      stroke(c, pts, () => .6 + r() * 1.7, rgba(T.ink, Math.min(1, a + .15)), r);
      if (k === 1) this.pagoda(c, wide ? W * .2 : W * .13, Y(wide ? W * .2 : W * .13) + 6, wide ? H * .34 : ridge * .27, rgba(T.ink, .92));
    });
    if (wide) { // Wasser
      const wy = ridge * .86; g = c.createLinearGradient(0, wy, 0, H); g.addColorStop(0, rgba(T.paper, .4)); g.addColorStop(.35, rgba(T.paper)); c.fillStyle = g; c.fillRect(0, wy, W, H);
      for (let i = 0; i < 90; i++) { const y = wy + 4 + r() * (H - wy), x = r() * W, l = 14 + r() * 60; c.strokeStyle = rgba(T.ink, .1 + r() * .25); c.lineWidth = .5 + r() * 1.2; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + l / 2, y - 2.5, x + l, y); c.stroke(); }
      for (let i = 0; i < 16; i++) { const l = S.r * (1.5 - i / 14) * (.5 + r() * .5); c.fillStyle = rgba(T.disc, .55); c.fillRect(S.x - l / 2 + (r() - .5) * 12, wy + 5 + i * 4, l, 1.6); }
    }
    if (T.flora === 'kirsche') this.branch(c, r); else this.bamboo(c, r);
    if (!wide) { // Vordergrundhügel, darauf liegt die Steuerung
      const n = noise(r); this.hillY = x => ridge + 6 - Math.exp(-Math.pow((x / W - .5) * 3.2, 2)) * 22 + (n(x / 60) - .5) * 9;
      c.fillStyle = rgba(T.hill); c.beginPath(); c.moveTo(0, H); for (let x = 0; x <= W + 3; x += 3) c.lineTo(x, this.hillY(x)); c.lineTo(W + 3, H); c.fill();
      for (let i = 0; i < 260; i++) { const y = ridge + 24 + r() * (H - ridge), x = r() * W; c.fillStyle = rgba(T.cloud, .035); c.fillRect(x, y, 20 + r() * 90, .6 + r()); }
      this.grass = Array.from({ length: Math.round(W / 3.2) }, () => ({ x: r() * W, h: 7 + r() * r() * 26, b: (r() - .4) * 9, p: r() * 6 }));
      this.makeEnso(r);
    }
    const n = wide ? 14 : 30;
    this.petals = Array.from({ length: n }, () => ({ x: r() * W, y: r() * H, s: 2 + r() * 3.4, v: .35 + r() * .8, a: r() * TAU, w: r() * TAU }));
    this.draw();
  }
  pagoda(c, x, y, h, col) {
    // Felsen unter der Pagode
    const g = c.createLinearGradient(0, y, 0, y + h * .75); g.addColorStop(0, col); g.addColorStop(1, rgba(this.theme.ink, 0)); c.fillStyle = g;
    c.beginPath(); c.moveTo(x - h * .2, y + 8); c.lineTo(x + h * .19, y + 6); c.lineTo(x + h * .27, y + h * .2); c.lineTo(x + h * .25, y + h * .36); c.lineTo(x + h * .4, y + h * .75); c.lineTo(x - h * .5, y + h * .75); c.lineTo(x - h * .33, y + h * .33); c.lineTo(x - h * .28, y + h * .16); c.fill();
    c.fillStyle = col; const n = 5, th = h * .155;
    c.fillRect(x - h * .15, y - 5, h * .3, 16);
    for (let i = 0; i < n; i++) {
      const w = h * (.2 - i * .022), by = y - i * th;
      c.fillRect(x - w * .42, by - th, w * .84, th);
      c.beginPath(); c.moveTo(x - w * 1.12, by - th * .72); c.quadraticCurveTo(x - w * .62, by - th * .74, x - w * .36, by - th * 1.1); c.lineTo(x + w * .36, by - th * 1.1); c.quadraticCurveTo(x + w * .62, by - th * .74, x + w * 1.12, by - th * .72); c.quadraticCurveTo(x, by - th * .42, x - w * 1.12, by - th * .72); c.fill();
    }
    c.fillRect(x - h * .008, y - h, h * .016, h * .24); for (let i = 0; i < 4; i++) c.fillRect(x - h * .022, y - h * (.82 + i * .035), h * .044, h * .012);
  }
  branch(c, r) {
    const { W, T = this.theme, wide } = this, tips = [], k = wide ? .62 : 1;
    const grow = (x, y, a, len, w, d) => {
      const pts = [[x, y]]; for (let i = 0; i < 9; i++) { a += (r() - .5) * .42; x += Math.cos(a) * len / 9; y += Math.sin(a) * len / 9; pts.push([x, y]); if (d < 3 && r() < .36) grow(x, y, a + (r() < .5 ? -1 : 1) * (.5 + r() * .5), len * .55, w * .5, d + 1); if (d > 0 && r() < .55) tips.push([x, y]); }
      stroke(c, pts, t => w * (1 - t * .65) + .5, rgba(T.ink, .94), r); tips.push([x, y]);
    };
    if (wide) grow(-8, this.H * .16, .12, W * .4, 8, 0); else grow(W + 10, this.ridge * .2, Math.PI + .1, W * .46, 13, 0);
    for (const [x, y] of tips) for (let i = 0; i < 3; i++) {
      const bx = x + (r() - .5) * 17 * k, by = y + (r() - .5) * 17 * k, s = (2 + r() * 3) * k, a = r() * TAU;
      c.fillStyle = r() < .3 ? rgba(T.cloud, .95) : rgba(T.bloom, .55 + r() * .45);
      for (let p = 0; p < 5; p++) { c.beginPath(); c.arc(bx + Math.cos(a + p * TAU / 5) * s * .8, by + Math.sin(a + p * TAU / 5) * s * .8, s * .62, 0, TAU); c.fill(); }
      c.fillStyle = rgba(T.ink, .7); c.beginPath(); c.arc(bx, by, s * .24, 0, TAU); c.fill();
    }
  }
  bamboo(c, r) {
    const { W, H, theme: T, wide, ridge } = this, hgt = wide ? H * .9 : ridge * 1.02;
    for (const [px, w, a] of wide ? [[.04, 7, .9], [.09, 4, .5]] : [[.93, 11, .92], [.85, 6, .5], [.985, 7, .65]]) {
      let x = W * px, y = hgt; const lean = (px < .5 ? 1 : -1) * .035;
      while (y > -20) {
        const l = 40 + r() * 16, nx = x + lean * l, ny = y - l; stroke(c, [[x, y - 1.5], [(x + nx) / 2, (y + ny) / 2], [nx, ny + 1.5]], t => w * (1 + Math.abs(t - .5) * .28), rgba(T.ink, a), r);
        if (y < hgt * .7 && r() < .85) for (let i = 0; i < 4; i++) {
          const an = (r() < .5 ? Math.PI : 0) + (r() - .5) * 1.1 + (.5) * (r()), L = 20 + r() * 26, ex = nx + Math.cos(an) * L, ey = ny + Math.abs(Math.sin(an)) * L * .8 + 7;
          c.fillStyle = rgba(T.ink, a * (.55 + r() * .45)); c.beginPath(); c.moveTo(nx, ny); c.quadraticCurveTo((nx + ex) / 2, (ny + ey) / 2 - 6, ex, ey); c.quadraticCurveTo((nx + ex) / 2 + 1, (ny + ey) / 2 + 3, nx, ny); c.fill();
        }
        x = nx; y = ny;
      }
    }
  }
  makeEnso(r) {
    // Enso: Kreis aus vielen Borsten. Er füllt sich mit dem Song.
    const { sun: S, theme: T } = this, [k, c] = this.layer(), R = this.ensoR = S.r * 1.33, w = S.r * .17; c.lineCap = 'round';
    for (let i = 0; i < 54; i++) {
      const o = (i / 53 - .5), rr = R + o * w * (1 + r() * .1), end = TAU * (.8 + r() * .2), dry = r() < .25;
      c.strokeStyle = rgba(T === THEMES.mond ? T.disc : T.ink, dry ? .3 : .85); c.lineWidth = w / 54 * (1.1 + r() * 1.8); c.beginPath();
      for (let a = 0; a <= end; a += .05) { const q = rr + Math.sin(a * 2 + 1) * S.r * .018 + (o * w * .5) * Math.sin(a / 2 + .4); c.lineTo(S.x + Math.cos(a - Math.PI / 2) * q, S.y + Math.sin(a - Math.PI / 2) * q); } c.stroke();
    }
    this.enso = k;
  }
  samurai(c, x, y, h, t) {
    const T = this.theme, w = this.wind(t); c.save(); c.translate(x, y); c.scale(h, h);
    const ink = rgba(T.hill), P = (f, ...a) => { c.fillStyle = f; c.beginPath(); for (const p of a) p.length === 2 ? (c._m ? c.lineTo(...p) : (c.moveTo(...p), c._m = 1)) : c.quadraticCurveTo(...p); c._m = 0; c.closePath(); c.fill(); };
    // Schal im Wind
    c.fillStyle = rgba(T.scarf); for (const [k, len, wd] of [[0, .62, .05], [1.4, .48, .038]]) {
      const top = [], bot = []; for (let i = 0; i <= 16; i++) { const u = i / 16, yy = -.765 - u * .05 + Math.sin(u * 7 - t * 4.2 + k) * .055 * u * w + k * .025 * u, ww = wd * (.55 + u * .7); top.push([.05 + u * len, yy - ww / 2]); bot.unshift([.05 + u * len, yy + ww / 2]); }
      c.beginPath(); [...top, ...bot].forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); c.fill();
    }
    // Katana hinter der Hüfte
    c.strokeStyle = ink; c.lineCap = 'round'; c.lineWidth = .026; c.beginPath(); c.moveTo(.13, -.47); c.quadraticCurveTo(-.18, -.36, -.46, -.2); c.stroke();
    c.lineWidth = .032; c.beginPath(); c.moveTo(.16, -.48); c.lineTo(.33, -.55); c.stroke(); c.lineWidth = .02; c.beginPath(); c.moveTo(.135, -.525); c.lineTo(.17, -.435); c.stroke();
    // Hakama und Füsse
    P(ink, [-.15, -.42], [-.2, -.2, -.23, -.03], [-.12, -.015], [-.03, -.035], [0, -.22], [.05, -.035], [.13, -.015], [.23, -.03], [.2, -.2, .14, -.42]);
    P(ink, [-.2, -.04], [-.23, .02], [-.08, .02], [-.08, -.04]); P(ink, [.08, -.04], [.08, .02], [.24, .02], [.2, -.04]);
    // Mantel, Saum bewegt sich
    const f = Math.sin(t * 2.6) * .022 * w, q = Math.sin(t * 3.4 + 1) * .018 * w;
    P(ink, [-.05, -.8], [-.17, -.77, -.205, -.68], [-.27, -.45, -.25 + q, -.25], [-.19, -.3], [-.13 + q, -.2], [-.07, -.28], [0, -.19], [.07, -.28], [.15 + f, -.19], [.2, -.27], [.32 + f * 1.6, -.23 + f], [.27, -.45, .205, -.68], [.17, -.77, .05, -.8]);
    c.strokeStyle = rgba(T.cloud, .2); c.lineWidth = .006; for (const [a, b] of [[-.06, -.12], [.05, .1], [0, .01]]) { c.beginPath(); c.moveTo(a, -.72); c.quadraticCurveTo(a * 1.5, -.5, b, -.3); c.stroke(); }
    // Kopf und Strohhut
    P(ink, [-.055, -.9], [.055, -.9], [.05, -.76], [-.05, -.76]);
    P(ink, [-.27, -.835], [-.12, -.92, 0, -1.02], [.12, -.92, .27, -.835], [0, -.775, -.27, -.835]);
    c.strokeStyle = rgba(T.cloud, .24); c.lineWidth = .005; for (const e of [-.18, -.09, 0, .09, .18]) { c.beginPath(); c.moveTo(0, -1); c.quadraticCurveTo(e * .5, -.92, e, -.835 + Math.abs(e) * -.03); c.stroke(); }
    c.restore();
  }
  boat(c, x, y, s, t) {
    c.save(); c.translate(x, y + Math.sin(t * 1.3) * 1.2); c.rotate(Math.sin(t) * .012); c.scale(s, s); c.fillStyle = c.strokeStyle = rgba(this.theme.hill);
    c.beginPath(); c.moveTo(-32, -7); c.quadraticCurveTo(0, 5, 34, -10); c.quadraticCurveTo(20, 7, 0, 7); c.quadraticCurveTo(-24, 7, -32, -7); c.fill();
    c.beginPath(); c.moveTo(-14, -1); c.lineTo(-17, -16); c.quadraticCurveTo(-13, -21, -8, -17); c.lineTo(-5, 0); c.fill(); c.beginPath(); c.moveTo(-21, -19); c.lineTo(-12, -26); c.lineTo(-3, -19); c.fill();
    c.lineWidth = 1.3; c.beginPath(); c.moveTo(-2, -28); c.lineTo(-25, 14); c.stroke(); c.restore();
  }
  wind(t) { return .55 + this.speed * .7 + Math.sin(t * .7) * .18; }
  draw() {
    if (!this.bg) return;
    const { c, W, H, d, t, theme: T, wide, sun: S } = this;
    c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(this.bg, 0, 0); c.scale(d, d);
    if (wide) this.boat(c, ((W * .42 + t * 3) % (W + 100)) - 50, this.ridge * .98, .9, t);
    else {
      const pie = to => { c.beginPath(); c.moveTo(S.x, S.y); c.arc(S.x, S.y, S.r * 2, -Math.PI / 2, -Math.PI / 2 + TAU * to); c.closePath(); };
      c.globalAlpha = .17; c.drawImage(this.enso, 0, 0, W, H); c.globalAlpha = 1;
      if (this.progress > .001) { c.save(); pie(Math.min(1, this.progress)); c.clip(); c.drawImage(this.enso, 0, 0, W, H); c.restore(); }
      const a = -Math.PI / 2 + TAU * this.progress; c.fillStyle = rgba(T === THEMES.mond ? T.scarf : T.disc); c.beginPath(); c.arc(S.x + Math.cos(a) * this.ensoR, S.y + Math.sin(a) * this.ensoR, S.r * .11, 0, TAU); c.fill();
      this.samurai(c, W / 2, this.hillY(W / 2) + 3, (this.ridge - S.y) + S.r * .06, t);
      c.strokeStyle = rgba(T.hill); c.lineCap = 'round'; const w = this.wind(t);
      for (const g of this.grass) { const y = this.hillY(g.x) + 3, s = g.b + Math.sin(t * 2.2 + g.p + g.x * .02) * 4 * w + 4 * w; c.lineWidth = 1.3; c.beginPath(); c.moveTo(g.x, y); c.quadraticCurveTo(g.x + s * .2, y - g.h * .6, g.x + s, y - g.h); c.stroke(); }
    }
    for (const p of this.petals) { c.save(); c.translate(p.x, p.y); c.rotate(p.a); c.fillStyle = rgba(T.fall, .88); c.beginPath(); if (T === THEMES.schnee || T === THEMES.mond) c.arc(0, 0, p.s * .55, 0, TAU); else { c.moveTo(-p.s, 0); c.quadraticCurveTo(0, -p.s * 1.1, p.s, 0); c.quadraticCurveTo(0, p.s * .7, -p.s, 0); } c.fill(); c.restore(); }
    if (this.cut) this.slash();
  }
  slash() { // Katana-Schnitt beim Songwechsel
    const { c, cut, W, H, d } = this, q = (performance.now() - cut.t0) / 620; if (q >= 1) { this.cut = null; return; }
    const y1 = H * .62, y2 = H * .1, e = q < .22 ? 0 : Math.pow((q - .22) / .78, 2.2);
    for (const s of [-1, 1]) {
      c.save(); c.translate(0, s * e * H * 1.1); c.beginPath(); c.moveTo(0, y1); c.lineTo(W, y2); c.lineTo(W, s < 0 ? -H : H * 2); c.lineTo(0, s < 0 ? -H : H * 2); c.closePath(); c.clip(); c.drawImage(cut.img, 0, 0, cut.img.width / d, cut.img.height / d); c.restore();
    }
    const u = Math.min(1, q / .16), fade = Math.max(0, 1 - q * 1.7), x = W * u, y = y1 + (y2 - y1) * u, th = 7 * fade;
    c.fillStyle = `rgba(255,252,240,${fade})`; c.beginPath(); c.moveTo(-10, y1); c.quadraticCurveTo(x / 2, (y1 + y) / 2 - th, x + 12, y); c.quadraticCurveTo(x / 2, (y1 + y) / 2 + th, -10, y1); c.fill();
  }
  frame(dt) {
    if (!this.bg || !this.cv.clientWidth) return;
    this.speed += ((this.playing ? 1 : .18) - this.speed) * Math.min(1, dt * 2);
    if (this.calm) return this.draw();
    this.t += dt * (.4 + this.speed * .6);
    for (const p of this.petals) { const v = p.v * (14 + this.speed * 44) * dt; p.x += v * 1.1; p.y += v * .75 + Math.sin(this.t * 2 + p.w) * .25; p.a += dt * p.v * (1 + this.speed * 2); if (p.y > (this.wide ? this.H : this.ridge + 30) || p.x > this.W + 10) { if (Math.random() < .5) { p.x = Math.random() * this.W; p.y = -10; } else { p.x = -10; p.y = Math.random() * this.ridge * .8; } } }
    this.draw();
  }
}

/* Mon: ein eigenes Familienwappen für jeden Song ohne Bild */
function mon(id) {
  const r = rng(hash(id)), n = 3 + Math.floor(r() * 6), kind = Math.floor(r() * 4), bg = ['#c23a22', '#263e5c', '#1d1917', '#9c7226'][Math.floor(r() * 4)], f = '#efe4cb'; let s = '';
  for (let i = 0; i < n; i++) s += `<g transform="rotate(${360 / n * i} 50 50)">` + [
    `<ellipse cx="50" cy="29" rx="${Math.min(12, 48 / n)}" ry="14"/>`,
    `<path d="M50 46Q${50 - 52 / n} 30 50 13Q${50 + 52 / n} 30 50 46"/>`,
    `<circle cx="50" cy="26" r="${Math.min(11, 42 / n)}"/><path d="M48.500 34h3v14h-3z"/>`,
    `<path d="M50 14a10 10 0 1 1-6 18q10 1 12-7t-6-11"/>`][kind] + '</g>';
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${bg}"/><circle cx="50" cy="50" r="42" fill="none" stroke="${f}" stroke-width="3.500"/><g fill="${f}">${s}<circle cx="50" cy="50" r="5"/></g></svg>`)}`;
}
