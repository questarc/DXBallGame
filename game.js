(() => {
'use strict';
const W = 800, H = 600;
const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
const $ = id => document.getElementById(id);

// ---------- Config ----------
const DIFFS = {
  easy:   { name: 'Easy',   speed: 330, paddle: 130, lives: 5, drop: 0.22, mult: 1,   info: 'Slow ball, wide paddle, 5 lives, many power-ups.' },
  normal: { name: 'Normal', speed: 400, paddle: 105, lives: 4, drop: 0.16, mult: 1.5, info: 'Balanced. 4 lives.' },
  hard:   { name: 'Hard',   speed: 480, paddle: 88,  lives: 3, drop: 0.12, mult: 2,   info: 'Fast ball, narrow paddle, 3 lives.' },
  tough:  { name: 'Tough',  speed: 560, paddle: 72,  lives: 2, drop: 0.09, mult: 3,   info: 'Brutal speed, tiny paddle, 2 lives, few power-ups.' }
};
const COLS = 12, BW = 60, BH = 24, BX = 40, BY = 70;
const PAD_Y = 560, PAD_H = 14;
const COLORS = ['#ff5252', '#ff9100', '#ffd600', '#69f0ae', '#18ffff', '#448aff', '#b388ff', '#ff4081'];
// hp: 1-3 breakable, 9 indestructible
const LEVELS = [
  (r, c) => r < 4 ? 1 : 0,
  (r, c) => r < 6 && (r + c) % 2 === 0 ? 1 : 0,
  (r, c) => r < 6 && c >= r && c < COLS - r ? 1 : 0,
  (r, c) => r < 7 ? (r % 3 === 1 ? 2 : 1) : 0,
  (r, c) => { const d = Math.abs(c - 5.5) + Math.abs(r - 4); return d <= 5 ? (d < 2 ? 2 : 1) : 0; },
  (r, c) => r < 7 ? (r === 0 || c === 0 || c === COLS - 1 ? 9 : (r < 3 ? 2 : 1)) : 0,
  (r, c) => { const y = Math.round(3 + 2 * Math.sin(c * 0.7)); return r === y || r === y + 1 || r === y - 1 ? (r === y ? 2 : 1) : 0; },
  (r, c) => r < 7 ? (r % 2 === 0 ? (c % 2 === 0 ? 2 : 1) : (c > 0 && c < COLS - 1 ? 1 : 0)) : 0,
  (r, c) => r < 8 ? (c % 3 === 1 && r > 0 && r < 7 ? 9 : (r % 2 ? 2 : 1)) : 0,
  (r, c) => r < 8 ? ((r + c) % 7 === 0 ? 9 : (r > 1 && r < 6 && c > 2 && c < 9 ? 3 : 2)) : 0
];

// ---------- Storage ----------
const store = {
  get(k, d) { try { const v = localStorage.getItem('dxball.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('dxball.' + k, JSON.stringify(v)); } catch (e) {} }
};
const settings = Object.assign({ diff: 'normal', music: 60, sfx: 70, start: 1 }, store.get('settings', {}));
let highs = store.get('highs', {});
const unlocked = () => store.get('unlocked', 1);

// ---------- Audio ----------
const Audio_ = (() => {
  let ac, master, musicGain, sfxGain, noiseBuf, timer, step = 0, nextT = 0, track = 0, running = false, muted = false;
  const N = n => 440 * Math.pow(2, (n - 69) / 12);
  // chord roots (midi) per bar, minor-key progression variants
  const TRACKS = [
    { bpm: 104, roots: [57, 53, 60, 55], lead: 'triangle', scale: [0, 3, 5, 7, 10, 12, 15] },
    { bpm: 126, roots: [52, 48, 55, 50], lead: 'square',   scale: [0, 2, 3, 7, 8, 12, 14] },
    { bpm: 148, roots: [50, 46, 53, 48], lead: 'sawtooth', scale: [0, 3, 7, 10, 12, 15, 19] }
  ];
  function init() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    ac = new (window.AudioContext || window.webkitAudioContext)();
    master = ac.createGain(); master.connect(ac.destination);
    musicGain = ac.createGain(); sfxGain = ac.createGain();
    musicGain.connect(master); sfxGain.connect(master);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 0.5, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    setVolumes();
  }
  function setVolumes() {
    if (!ac) return;
    master.gain.value = muted ? 0 : 1;
    musicGain.gain.value = settings.music / 100 * 0.35;
    sfxGain.gain.value = settings.sfx / 100 * 0.6;
  }
  function tone(dest, t, f, dur, type, vol, slide) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, f * slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(dest, t, dur, vol, hp) {
    const s = ac.createBufferSource(); s.buffer = noiseBuf;
    const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp;
    const g = ac.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest); s.start(t); s.stop(t + dur);
  }
  function schedule() {
    const tr = TRACKS[track], sd = 60 / tr.bpm / 4;
    while (nextT < ac.currentTime + 0.25) {
      const bar = Math.floor(step / 16) % 4, s = step % 16, root = tr.roots[bar];
      if (s % 4 === 0) tone(musicGain, nextT, N(root - 12), sd * 3.5, 'sine', 0.9);
      if (s % 8 === 4 || (track > 0 && s % 4 === 0)) { tone(musicGain, nextT, 150, 0.12, 'sine', 0.8, 0.3); }
      if (s % 8 === 4) noise(musicGain, nextT, 0.1, 0.35, 1500);
      if (s % 2 === 0 || track === 2) noise(musicGain, nextT, 0.03, 0.12, 7000);
      const arp = [0, 7, 12, 7][s % 4] + (s % 8 >= 4 ? 3 * (track % 2) : 0);
      tone(musicGain, nextT, N(root + 12 + arp), sd * 1.5, 'square', 0.12);
      // deterministic melodic phrase
      const m = (step * 7 + bar * 5 + (step >> 4) * 3) % 11;
      if (m < 6 && s % 2 === 0) tone(musicGain, nextT, N(root + 24 + tr.scale[(m + bar) % tr.scale.length]), sd * 2, tr.lead, 0.16);
      nextT += sd; step++;
    }
  }
  return {
    init,
    setVolumes,
    toggleMute() { muted = !muted; setVolumes(); return muted; },
    get muted() { return muted; },
    startMusic(t) {
      if (!ac) return;
      track = t; step = 0; nextT = ac.currentTime + 0.1;
      if (!running) { running = true; timer = setInterval(schedule, 60); }
    },
    stopMusic() { running = false; clearInterval(timer); },
    sfx(name, a) {
      if (!ac) return;
      const t = ac.currentTime, d = sfxGain;
      switch (name) {
        case 'paddle': tone(d, t, 260, 0.1, 'triangle', 0.7, 1.5); break;
        case 'wall': tone(d, t, 180, 0.06, 'sine', 0.5); break;
        case 'brick': tone(d, t, 500 + (a || 0) * 60, 0.12, 'square', 0.35, 1.3); break;
        case 'hit': tone(d, t, 120, 0.1, 'square', 0.4); break;
        case 'power': [523, 659, 784, 1047].forEach((f, i) => tone(d, t + i * 0.05, f, 0.12, 'triangle', 0.5)); break;
        case 'bad': tone(d, t, 300, 0.35, 'sawtooth', 0.4, 0.4); break;
        case 'laser': tone(d, t, 1400, 0.12, 'sawtooth', 0.25, 0.3); break;
        case 'life': [392, 523, 659, 784, 1047].forEach((f, i) => tone(d, t + i * 0.07, f, 0.15, 'square', 0.35)); break;
        case 'lose': tone(d, t, 400, 0.7, 'sawtooth', 0.5, 0.15); break;
        case 'clear': [523, 587, 659, 784, 880, 1047].forEach((f, i) => tone(d, t + i * 0.09, f, 0.2, 'triangle', 0.6)); break;
        case 'over': [330, 294, 262, 196].forEach((f, i) => tone(d, t + i * 0.2, f, 0.35, 'sawtooth', 0.4)); break;
        case 'launch': tone(d, t, 330, 0.12, 'triangle', 0.5, 2); break;
      }
    }
  };
})();

// ---------- State ----------
let state = 'menu';
let G = null;           // game data
let keys = {};
let mouseX = null;
let last = 0;
const particles = [], floaters = [];
let shake = 0;

function diff() { return DIFFS[settings.diff]; }

function newGame() {
  const d = diff();
  G = {
    level: settings.start, score: 0, lives: d.lives, combo: 0, bricks: [], balls: [], drops: [], lasers: [],
    paddle: { x: W / 2, w: d.paddle, baseW: d.paddle },
    fx: { wide: 0, narrow: 0, slow: 0, fast: 0, fire: 0, laser: 0 },
    nextLife: 10000, laserCd: 0, time: 0, bricksHit: 0
  };
  loadLevel();
}

function loadLevel() {
  const f = LEVELS[(G.level - 1) % LEVELS.length];
  G.bricks = [];
  for (let r = 0; r < 10; r++) for (let c = 0; c < COLS; c++) {
    const hp = f(r, c);
    if (hp) G.bricks.push({ x: BX + c * BW, y: BY + r * BH, hp, max: hp === 9 ? 9 : hp, row: r, flash: 0 });
  }
  G.drops = []; G.lasers = []; G.combo = 0;
  Object.keys(G.fx).forEach(k => G.fx[k] = 0);
  G.paddle.w = G.paddle.baseW;
  resetBall();
  Audio_.startMusic(G.level <= 3 ? 0 : G.level <= 7 ? 1 : 2);
}

function ballSpeed() {
  const d = diff();
  let s = d.speed + Math.min(G.level - 1, 9) * 9;
  if (G.fx.slow > 0) s *= 0.7;
  if (G.fx.fast > 0) s *= 1.35;
  return s;
}

function resetBall() {
  G.balls = [{ x: G.paddle.x, y: PAD_Y - 9, vx: 0, vy: 0, r: 8, stuck: true }];
}

function launch() {
  G.balls.forEach(b => {
    if (b.stuck) {
      b.stuck = false;
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 0.6;
      const s = ballSpeed();
      b.vx = Math.cos(a) * s; b.vy = Math.sin(a) * s;
      Audio_.sfx('launch');
    }
  });
}

// ---------- Effects ----------
function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.283, s = 60 + Math.random() * 200;
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.5 + Math.random() * 0.4, t: 0, c: color });
  }
}
function floater(x, y, text, color) { floaters.push({ x, y, text, color: color || '#fff', t: 0 }); }

const POWERS = {
  W: { label: 'Wide paddle', color: '#69f0ae', good: true },
  M: { label: 'Multi-ball', color: '#18ffff', good: true },
  S: { label: 'Slow ball', color: '#448aff', good: true },
  F: { label: 'Fireball', color: '#ff9100', good: true },
  L: { label: 'Lasers', color: '#ff4081', good: true },
  H: { label: 'Extra life', color: '#ffd600', good: true },
  N: { label: 'Narrow paddle', color: '#b0003a', good: false },
  Z: { label: 'Speed up', color: '#8e24aa', good: false }
};
function pickPower() {
  const r = Math.random();
  if (r < 0.2) return 'W'; if (r < 0.38) return 'M'; if (r < 0.52) return 'S';
  if (r < 0.64) return 'F'; if (r < 0.76) return 'L'; if (r < 0.80) return 'H';
  return r < 0.9 ? 'N' : 'Z';
}
function applyPower(k) {
  const P = POWERS[k], fx = G.fx;
  Audio_.sfx(P.good ? 'power' : 'bad');
  floater(G.paddle.x, PAD_Y - 24, P.label, P.color);
  addScore(50);
  switch (k) {
    case 'W': fx.wide = 12; fx.narrow = 0; break;
    case 'N': fx.narrow = 10; fx.wide = 0; break;
    case 'S': fx.slow = 12; fx.fast = 0; break;
    case 'Z': fx.fast = 8; fx.slow = 0; break;
    case 'F': fx.fire = 8; break;
    case 'L': fx.laser = 12; break;
    case 'H': G.lives = Math.min(9, G.lives + 1); Audio_.sfx('life'); break;
    case 'M': {
      const src = G.balls.filter(b => !b.stuck);
      if (!src.length) break;
      const add = [];
      src.slice(0, 4).forEach(b => [-0.4, 0.4].forEach(da => {
        const a = Math.atan2(b.vy, b.vx) + da, s = Math.hypot(b.vx, b.vy);
        add.push({ x: b.x, y: b.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, r: 8, stuck: false });
      }));
      G.balls.push(...add.slice(0, 12 - G.balls.length));
      break;
    }
  }
  G.paddle.w = G.paddle.baseW * (fx.wide > 0 ? 1.5 : fx.narrow > 0 ? 0.65 : 1);
}

function addScore(n) {
  G.score += Math.round(n);
  while (G.score >= G.nextLife) { G.nextLife += 10000; G.lives = Math.min(9, G.lives + 1); Audio_.sfx('life'); floater(W / 2, 300, '★ BONUS LIFE ★', '#ffd600'); }
}

function hitBrick(b, byLaser) {
  if (b.hp === 9) { Audio_.sfx('hit'); b.flash = 0.1; return false; }
  b.hp--; b.flash = 0.12;
  const cx = b.x + BW / 2, cy = b.y + BH / 2, col = COLORS[b.row % COLORS.length];
  if (!byLaser) G.combo++;
  const mult = (1 + Math.min(4, Math.floor(G.combo / 5))) * diff().mult;
  if (b.hp > 0) { Audio_.sfx('hit'); addScore(5 * mult); burst(cx, cy, '#ccc', 4); return true; }
  Audio_.sfx('brick', Math.min(G.combo, 12));
  const pts = 10 * b.max * mult * (1 + (G.level - 1) * 0.1);
  addScore(pts);
  floater(cx, cy, '+' + Math.round(pts), col);
  burst(cx, cy, col, 12);
  b.dead = true;
  if (Math.random() < diff().drop) G.drops.push({ x: cx, y: cy, k: pickPower() });
  return true;
}

// ---------- Update ----------
function update(dt) {
  if (state !== 'playing') return;
  const g = G, p = g.paddle;
  g.time += dt;
  for (const k in g.fx) if (g.fx[k] > 0) {
    g.fx[k] -= dt;
    if (g.fx[k] <= 0) { g.fx[k] = 0; p.w = p.baseW * (g.fx.wide > 0 ? 1.5 : g.fx.narrow > 0 ? 0.65 : 1); }
  }
  // paddle input
  const sp = 620 * dt;
  if (keys.ArrowLeft || keys.a) { p.x -= sp; mouseX = null; }
  if (keys.ArrowRight || keys.d) { p.x += sp; mouseX = null; }
  if (mouseX !== null) p.x += (mouseX - p.x) * Math.min(1, dt * 30);
  p.x = Math.max(p.w / 2, Math.min(W - p.w / 2, p.x));

  if (g.fx.laser > 0) {
    g.laserCd -= dt;
    if ((keys[' '] || keys.mouse) && g.laserCd <= 0 && !g.balls.every(b => b.stuck)) {
      g.laserCd = 0.28;
      g.lasers.push({ x: p.x - p.w / 2 + 6, y: PAD_Y }, { x: p.x + p.w / 2 - 6, y: PAD_Y });
      Audio_.sfx('laser');
    }
  }
  g.lasers.forEach(l => {
    l.y -= 700 * dt;
    for (const b of g.bricks) if (!b.dead && l.x > b.x && l.x < b.x + BW && l.y < b.y + BH && l.y > b.y - 10) { hitBrick(b, true); l.dead = true; break; }
    if (l.y < 0) l.dead = true;
  });
  g.lasers = g.lasers.filter(l => !l.dead);

  // balls
  for (const b of g.balls) {
    if (b.stuck) { b.x = p.x; b.y = PAD_Y - b.r - 1; continue; }
    const dist = Math.hypot(b.vx, b.vy) * dt, n = Math.max(1, Math.ceil(dist / 4)), h = dt / n;
    for (let i = 0; i < n; i++) { b.x += b.vx * h; b.y += b.vy * h; stepBall(b); if (b.dead) break; }
    // normalise speed toward target
    const s = Math.hypot(b.vx, b.vy), t = ballSpeed();
    if (s > 0) { const k = 1 + (t / s - 1) * Math.min(1, dt * 3); b.vx *= k; b.vy *= k; }
    // never allow near-horizontal travel
    if (Math.abs(b.vy) < t * 0.2) b.vy = (b.vy < 0 ? -1 : 1) * t * 0.2;
  }
  g.balls = g.balls.filter(b => !b.dead);
  g.bricks = g.bricks.filter(b => !b.dead);
  g.bricks.forEach(b => b.flash = Math.max(0, b.flash - dt));

  if (!g.balls.length) {
    g.lives--; g.combo = 0; shake = 0.4; Audio_.sfx('lose');
    Object.keys(g.fx).forEach(k => g.fx[k] = 0); p.w = p.baseW; g.drops = [];
    if (g.lives <= 0) return endGame(false);
    resetBall();
  }

  // drops
  for (const d of g.drops) {
    d.y += 150 * dt;
    if (d.y > PAD_Y - 6 && d.y < PAD_Y + 20 && Math.abs(d.x - p.x) < p.w / 2 + 12) { d.dead = true; applyPower(d.k); }
    else if (d.y > H + 20) d.dead = true;
  }
  g.drops = g.drops.filter(d => !d.dead);

  if (!g.bricks.some(b => b.hp !== 9)) levelClear();
}

function stepBall(b) {
  const g = G, p = g.paddle;
  if (b.x < b.r) { b.x = b.r; b.vx = Math.abs(b.vx); Audio_.sfx('wall'); }
  if (b.x > W - b.r) { b.x = W - b.r; b.vx = -Math.abs(b.vx); Audio_.sfx('wall'); }
  if (b.y < b.r + 40) { b.y = b.r + 40; b.vy = Math.abs(b.vy); Audio_.sfx('wall'); }
  if (b.y > H + 20) { b.dead = true; return; }
  // paddle
  if (b.vy > 0 && b.y + b.r >= PAD_Y && b.y - b.r <= PAD_Y + PAD_H && b.x > p.x - p.w / 2 - b.r && b.x < p.x + p.w / 2 + b.r) {
    const off = Math.max(-1, Math.min(1, (b.x - p.x) / (p.w / 2)));
    const a = -Math.PI / 2 + off * 1.05, s = Math.hypot(b.vx, b.vy);
    b.vx = Math.cos(a) * s; b.vy = Math.sin(a) * s; b.y = PAD_Y - b.r;
    g.combo = 0; Audio_.sfx('paddle');
  }
  // bricks
  for (const br of g.bricks) {
    if (br.dead) continue;
    const cx = Math.max(br.x, Math.min(b.x, br.x + BW)), cy = Math.max(br.y, Math.min(b.y, br.y + BH));
    const dx = b.x - cx, dy = b.y - cy;
    if (dx * dx + dy * dy >= b.r * b.r) continue;
    const fire = g.fx.fire > 0 && br.hp !== 9;
    if (fire) { br.hp = 1; hitBrick(br); continue; }
    hitBrick(br);
    const ox = b.r - Math.abs(dx), oy = b.r - Math.abs(dy);
    if (dx === 0 && dy === 0) { b.vy = -b.vy; }
    else if (Math.abs(dx) > Math.abs(dy) || (dy === 0 && dx !== 0)) { b.vx = Math.abs(b.vx) * Math.sign(dx || 1); b.x += Math.sign(dx) * ox * 0.5; }
    else { b.vy = Math.abs(b.vy) * Math.sign(dy || 1); b.y += Math.sign(dy) * oy * 0.5; }
    break;
  }
}

function levelClear() {
  state = 'clear';
  Audio_.sfx('clear');
  const bonus = 500 * G.level * diff().mult + G.lives * 200;
  addScore(bonus);
  if (G.level >= unlocked() && G.level < LEVELS.length) store.set('unlocked', G.level + 1);
  const last = G.level >= LEVELS.length;
  showMsg(last ? '<h2>YOU WIN!</h2>' : `<h2>Level ${G.level} clear!</h2>`,
    `<p>Clear bonus: <b>${Math.round(bonus)}</b></p><p>Score: <b>${G.score}</b></p>`,
    last ? () => endGame(true) : () => { G.level++; hideMsg(); loadLevel(); state = 'playing'; },
    last ? 'Finish' : 'Next level ▶');
}

function endGame(win) {
  state = 'over';
  if (!win) Audio_.sfx('over');
  Audio_.stopMusic();
  const key = settings.diff, prev = highs[key] || 0, isNew = G.score > prev;
  if (isNew) { highs[key] = G.score; store.set('highs', highs); }
  showMsg(win ? '<h2>🏆 YOU BEAT DX BALL!</h2>' : '<h2>GAME OVER</h2>',
    `<p>Score: <b>${G.score}</b> · ${diff().name} · Level ${G.level}</p>` + (isNew ? '<p style="color:#ffd600">★ New high score! ★</p>' : `<p>Best: ${prev}</p>`),
    () => { hideMsg(); toMenu(); }, 'Menu');
}

// ---------- UI ----------
let msgAction = null;
function showMsg(title, body, action, btn) {
  const m = $('msg');
  m.innerHTML = `${title}${body}<button class="big" id="msgBtn">${btn}</button>`;
  m.classList.remove('hidden');
  msgAction = action;
  $('msgBtn').onclick = () => msgAction && msgAction();
  $('msgBtn').focus();
}
function hideMsg() { $('msg').classList.add('hidden'); msgAction = null; }

function toMenu() {
  state = 'menu';
  Audio_.stopMusic();
  $('menu').classList.remove('hidden');
  renderMenu();
}

function renderMenu() {
  document.querySelectorAll('#difficulty .chip').forEach(c => c.classList.toggle('sel', c.dataset.d === settings.diff));
  $('diffInfo').textContent = diff().info;
  const sl = $('startLevel'); sl.innerHTML = '';
  for (let i = 1; i <= unlocked(); i++) sl.add(new Option('Level ' + i, i));
  settings.start = Math.min(settings.start, unlocked());
  sl.value = settings.start;
  $('musicVol').value = settings.music; $('sfxVol').value = settings.sfx;
  $('scores').innerHTML = '<b>High scores</b><br>' + Object.keys(DIFFS).map(k => `${DIFFS[k].name}: ${highs[k] || 0}`).join(' · ');
  $('muteBtn').textContent = Audio_.muted ? '🔇' : '🔊';
}

function startGame() {
  Audio_.init();
  Audio_.setVolumes();
  store.set('settings', settings);
  $('menu').classList.add('hidden'); hideMsg();
  newGame();
  state = 'playing';
}

function togglePause() {
  if (state === 'playing') {
    state = 'paused';
    showMsg('<h2>Paused</h2>', '<p class="small">Press P to resume</p>', togglePause, 'Resume');
    $('msg').dataset.pause = '1';
  } else if (state === 'paused') { hideMsg(); state = 'playing'; last = performance.now(); }
}

document.querySelectorAll('#difficulty .chip').forEach(c => c.onclick = () => { settings.diff = c.dataset.d; renderMenu(); store.set('settings', settings); });
$('startLevel').onchange = e => { settings.start = +e.target.value; };
$('musicVol').oninput = e => { settings.music = +e.target.value; Audio_.setVolumes(); };
$('sfxVol').oninput = e => { settings.sfx = +e.target.value; Audio_.setVolumes(); };
$('playBtn').onclick = startGame;
$('pauseBtn').onclick = () => { togglePause(); };
$('muteBtn').onclick = () => { Audio_.init(); $('muteBtn').textContent = Audio_.toggleMute() ? '🔇' : '🔊'; };

// ---------- Input ----------
function canvasX(clientX) { const r = cv.getBoundingClientRect(); return (clientX - r.left) / r.width * W; }
cv.addEventListener('mousemove', e => { mouseX = canvasX(e.clientX); });
cv.addEventListener('mousedown', () => { keys.mouse = true; if (state === 'playing') launch(); });
window.addEventListener('mouseup', () => { keys.mouse = false; });
cv.addEventListener('touchstart', e => { e.preventDefault(); mouseX = canvasX(e.touches[0].clientX); keys.mouse = true; if (state === 'playing') launch(); }, { passive: false });
cv.addEventListener('touchmove', e => { e.preventDefault(); mouseX = canvasX(e.touches[0].clientX); }, { passive: false });
cv.addEventListener('touchend', () => { keys.mouse = false; });
window.addEventListener('keydown', e => {
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (['ArrowLeft', 'ArrowRight', ' '].includes(k) && e.target === document.body) e.preventDefault();
  keys[k] = true;
  if (k === ' ' && state === 'playing') launch();
  if (k === 'p' || k === 'Escape') togglePause();
  if (k === 'm') { Audio_.init(); $('muteBtn').textContent = Audio_.toggleMute() ? '🔇' : '🔊'; }
  if (k === 'Enter' && msgAction && state !== 'paused') msgAction();
});
window.addEventListener('keyup', e => { keys[e.key.length === 1 ? e.key.toLowerCase() : e.key] = false; });
window.addEventListener('blur', () => { keys = {}; if (state === 'playing') togglePause(); });

// ---------- Render ----------
function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); }

function draw(dt) {
  const t = performance.now() / 1000;
  ctx.save();
  if (shake > 0) { shake -= dt; ctx.translate((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8); }
  const lv = G ? G.level : 1, hue = (220 + lv * 25) % 360;
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, `hsl(${hue},60%,8%)`); bg.addColorStop(1, `hsl(${(hue + 40) % 360},60%,14%)`);
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(255,255,255,.04)';
  for (let i = 0; i < W; i += 40) { ctx.beginPath(); ctx.moveTo(i, 40); ctx.lineTo(i, H); ctx.stroke(); }
  for (let j = 40; j < H; j += 40) { ctx.beginPath(); ctx.moveTo(0, j); ctx.lineTo(W, j); ctx.stroke(); }

  if (G) {
    // bricks
    for (const b of G.bricks) {
      const col = COLORS[b.row % COLORS.length];
      if (b.hp === 9) {
        const gr = ctx.createLinearGradient(b.x, b.y, b.x, b.y + BH);
        gr.addColorStop(0, '#9aa'); gr.addColorStop(1, '#556');
        ctx.fillStyle = gr;
      } else ctx.fillStyle = b.flash > 0 ? '#fff' : col;
      roundRect(b.x + 1.5, b.y + 1.5, BW - 3, BH - 3, 4); ctx.fill();
      if (b.hp !== 9) {
        ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect(b.x + 4, b.y + 3, BW - 8, 4);
        if (b.max > 1) {
          ctx.fillStyle = 'rgba(0,0,0,.45)';
          const inner = b.max - b.hp;
          ctx.fillRect(b.x + 1.5, b.y + BH - 7, (BW - 3) * (b.hp / b.max), 5);
          ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.lineWidth = 1.5; ctx.strokeRect(b.x + 3, b.y + 3, BW - 6, BH - 6);
          ctx.lineWidth = 1; void inner;
        }
      } else { ctx.strokeStyle = '#223'; ctx.strokeRect(b.x + 4, b.y + 4, BW - 8, BH - 8); }
    }
    // drops
    for (const d of G.drops) {
      const P = POWERS[d.k];
      ctx.fillStyle = P.color; ctx.shadowColor = P.color; ctx.shadowBlur = 12;
      roundRect(d.x - 14, d.y - 10, 28, 20, 8); ctx.fill(); ctx.shadowBlur = 0;
      ctx.fillStyle = '#000'; ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(d.k, d.x, d.y + 5);
      if (!P.good) { ctx.strokeStyle = '#fff'; ctx.setLineDash([3, 3]); ctx.strokeRect(d.x - 15, d.y - 11, 30, 22); ctx.setLineDash([]); }
    }
    // lasers
    ctx.fillStyle = '#ff4081';
    G.lasers.forEach(l => ctx.fillRect(l.x - 1.5, l.y - 12, 3, 14));
    // paddle
    const p = G.paddle;
    ctx.shadowColor = G.fx.laser > 0 ? '#ff4081' : '#00e5ff'; ctx.shadowBlur = 16;
    const pg = ctx.createLinearGradient(0, PAD_Y, 0, PAD_Y + PAD_H);
    pg.addColorStop(0, '#e0f7ff'); pg.addColorStop(1, G.fx.narrow > 0 ? '#b0003a' : '#0097a7');
    ctx.fillStyle = pg; roundRect(p.x - p.w / 2, PAD_Y, p.w, PAD_H, 7); ctx.fill();
    if (G.fx.laser > 0) { ctx.fillStyle = '#ff4081'; ctx.fillRect(p.x - p.w / 2 + 3, PAD_Y - 5, 6, 6); ctx.fillRect(p.x + p.w / 2 - 9, PAD_Y - 5, 6, 6); }
    // balls
    for (const b of G.balls) {
      const fire = G.fx.fire > 0;
      ctx.shadowColor = fire ? '#ff9100' : '#fff'; ctx.shadowBlur = 18;
      ctx.fillStyle = fire ? '#ffab40' : '#fff';
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 6.283); ctx.fill();
    }
    ctx.shadowBlur = 0;
    if (state === 'playing' && G.balls.some(b => b.stuck)) {
      ctx.fillStyle = 'rgba(255,255,255,' + (0.6 + 0.4 * Math.sin(t * 5)) + ')';
      ctx.font = '18px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('Click / Space to launch', W / 2, 400);
    }
  }
  // particles
  for (const q of particles) {
    q.t += dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 300 * dt;
    ctx.globalAlpha = Math.max(0, 1 - q.t / q.life); ctx.fillStyle = q.c; ctx.fillRect(q.x, q.y, 3, 3);
  }
  ctx.globalAlpha = 1;
  for (let i = particles.length - 1; i >= 0; i--) if (particles[i].t > particles[i].life) particles.splice(i, 1);
  for (const f of floaters) {
    f.t += dt; ctx.globalAlpha = Math.max(0, 1 - f.t / 1.1); ctx.fillStyle = f.color;
    ctx.font = 'bold 16px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(f.text, f.x, f.y - f.t * 40);
  }
  ctx.globalAlpha = 1;
  for (let i = floaters.length - 1; i >= 0; i--) if (floaters[i].t > 1.1) floaters.splice(i, 1);

  // HUD
  ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(0, 0, W, 40);
  ctx.font = 'bold 18px sans-serif'; ctx.textBaseline = 'middle';
  if (G) {
    ctx.textAlign = 'left'; ctx.fillStyle = '#fff'; ctx.fillText('SCORE ' + G.score, 14, 21);
    ctx.fillStyle = '#ffd600'; ctx.fillText('BEST ' + Math.max(highs[settings.diff] || 0, G.score), 190, 21);
    ctx.textAlign = 'center'; ctx.fillStyle = '#18ffff'; ctx.fillText(`LEVEL ${G.level}  ·  ${diff().name.toUpperCase()}`, 450, 21);
    ctx.textAlign = 'right'; ctx.fillStyle = '#ff5252'; ctx.fillText('♥'.repeat(Math.min(G.lives, 9)), 700, 21);
    const mult = (1 + Math.min(4, Math.floor(G.combo / 5)));
    if (G.combo >= 5) { ctx.fillStyle = '#69f0ae'; ctx.font = 'bold 14px sans-serif'; ctx.fillText('x' + mult + ' combo ' + G.combo, 790, 30); }
    // active effects
    let ex = 14; ctx.textAlign = 'left'; ctx.font = 'bold 12px sans-serif';
    const names = { wide: 'W', narrow: 'N', slow: 'S', fast: 'Z', fire: 'F', laser: 'L' };
    for (const k in G.fx) if (G.fx[k] > 0) {
      const P = POWERS[names[k]];
      ctx.fillStyle = P.color; ctx.fillRect(ex, H - 12, 40 * Math.min(1, G.fx[k] / 12), 5);
      ctx.fillText(names[k], ex, H - 18); ex += 50;
    }
  }
  ctx.textBaseline = 'alphabetic';
  ctx.restore();
}

function frame(now) {
  const dt = Math.min(0.033, (now - last) / 1000 || 0.016);
  last = now;
  update(dt);
  draw(dt);
  requestAnimationFrame(frame);
}

renderMenu();
requestAnimationFrame(frame);
window.__dx = { get G() { return G; }, get state() { return state; } };
})();
