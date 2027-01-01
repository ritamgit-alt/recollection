// The 365 sheets. One unit in this world is one pixel on the screen, so a sheet can land exactly on an element of the page.
import { Color, DynamicDrawUsage, Euler, InstancedBufferAttribute, InstancedMesh, Matrix4, PerspectiveCamera, PlaneGeometry, Quaternion, Scene, ShaderMaterial, Vector3, WebGLRenderer, DoubleSide } from 'three';
import { BLUE, RED, THEIR_GRID, makeInk } from './ink.js';
import { YEAR, clamp, fallAt, indexOf, rippleAt, turnAt, wallGrid, wallSpot } from './year.js';

const N = 365, FOV = 32, HOME = indexOf('2026-03-10');
const luckOf = (i, salt) => { const s = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453; return s - Math.floor(s); };
const LUCK = YEAR.map((d) => [1, 2, 3, 4].map((k) => luckOf(d.i, k)));
const mix = (a, b, t) => a + (b - a) * t;
const ease = (t) => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2);

const vertexShader = /* glsl */`
attribute vec4 aInk; // front picture, back picture, how faint, how far turned
attribute vec2 aPaper; // bend, tone
varying vec2 vUv; varying vec4 vInk; varying float vTone; varying vec3 vN;
void main() {
  vUv = uv; vInk = aInk; vTone = aPaper.y;
  float b = aPaper.x, hang = 1.0 - uv.y;
  vec3 p = position;
  p.z += b * (0.5 * sin(3.14159 * uv.x) + 0.5 * hang * hang);
  float sx = length(instanceMatrix[0].xyz), sy = length(instanceMatrix[1].xyz), sz = length(instanceMatrix[2].xyz);
  vec3 n = vec3(-b * 1.5708 * cos(3.14159 * uv.x) * sz / max(sx, .001), b * hang * sz / max(sy, .001), 1.0);
  mat3 r = mat3(instanceMatrix[0].xyz / max(sx, .001), instanceMatrix[1].xyz / max(sy, .001), instanceMatrix[2].xyz / max(sz, .001));
  vN = r * normalize(n);
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
}`;
const fragmentShader = /* glsl */`
uniform sampler2D uAtlas; uniform sampler2D uTheirs; uniform sampler2D uBlanks; uniform vec2 uGrid; uniform vec2 uTheirGrid; uniform vec3 uBlue; uniform vec3 uRed;
varying vec2 vUv; varying vec4 vInk; varying float vTone; varying vec3 vN;
float line(float x, float at, float w) { float f = fwidth(x); return (1.0 - smoothstep(w, w + f, abs(x - at))) * clamp(w * 2.5 / max(f, .0001), 0.0, 1.0); }
void main() {
  bool front = gl_FrontFacing;
  vec2 uv = front ? vUv : vec2(1.0 - vUv.x, vUv.y);
  vec3 n = normalize(front ? vN : -vN);
  vec3 paper = vec3(.984, .988, .996);
  float rows = uv.y * 13.0;
  float rule = (1.0 - smoothstep(.02, .02 + fwidth(rows), abs(fract(rows) - .5))) * clamp(.3 / max(fwidth(rows), .001), 0.0, 1.0);
  paper = mix(paper, vec3(.78, .85, .92), rule * .8);
  paper = mix(paper, vec3(.92, .64, .68), line(uv.x, .155, .004) * .9);
  float cell = floor((front ? vInk.x : vInk.y) + .5);
  vec4 ink = vec4(0.0);
  vec2 inside = clamp(uv, .004, .996);
  vec2 at = vec2(mod(cell, uGrid.x) + inside.x, uGrid.y - 1.0 - floor(cell / uGrid.x) + inside.y) / uGrid;
  float own = max(cell - 1000.0, 0.0);
  vec2 ownAt = vec2(mod(own, uTheirGrid.x) + inside.x, uTheirGrid.y - 1.0 - floor(own / uTheirGrid.x) + inside.y) / uTheirGrid;
  vec4 shared = texture2D(uAtlas, at), theirs = texture2D(uTheirs, ownAt);
  vec4 blank = texture2D(uBlanks, vec2((max(cell - 500.0, 0.0) + inside.x) / 4.0, inside.y));
  if (cell > 999.0) ink = theirs; else if (cell > 499.0) ink = blank; else if (cell > -.5) ink = shared;
  vec3 c = paper * (1.0 - ink.a) + ink.rgb;
  float light = clamp(dot(n, normalize(vec3(-.35, .5, .8))), 0.0, 1.0);
  c *= vTone * (.6 + .5 * light);
  vec2 e = min(uv, 1.0 - uv) / fwidth(uv);
  c *= mix(.8, 1.0, smoothstep(.4, 1.6, min(e.x, e.y)));
  gl_FragColor = vec4(mix(c, mix(uBlue, uRed, vInk.w), vInk.z), 1.0);
}`;

const FIELDS = 11; // x y z rx ry rz sx sy flip faint bend
const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return new Color().setRGB((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };

export function createStage(canvas, { words, named, found, calm, months, onHover, onPick, onFlick, onRustle }) {
  const small = innerWidth < 800;
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const ink = makeInk(words, renderer, small);
  const scene = new Scene(), camera = new PerspectiveCamera(FOV, 1, 20, 12000);
  const geometry = new PlaneGeometry(1, 1, 10, 10);
  const aInk = new InstancedBufferAttribute(new Float32Array(N * 4), 4).setUsage(DynamicDrawUsage);
  const aPaper = new InstancedBufferAttribute(new Float32Array(N * 2), 2).setUsage(DynamicDrawUsage);
  geometry.setAttribute('aInk', aInk); geometry.setAttribute('aPaper', aPaper);
  const material = new ShaderMaterial({ vertexShader, fragmentShader, side: DoubleSide, uniforms: {
    uAtlas: { value: ink.atlas }, uTheirs: { value: ink.theirs }, uBlanks: { value: ink.blanks }, uGrid: { value: ink.grid }, uTheirGrid: { value: THEIR_GRID }, uBlue: { value: rgb(BLUE) }, uRed: { value: rgb(RED) } } });
  const mesh = new InstancedMesh(geometry, material, N);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage); mesh.frustumCulled = false;
  scene.add(mesh);

  const isNamed = new Set(named.map(indexOf)), isFound = new Set(found.map(indexOf));
  const kept = (i) => isNamed.has(i) || isFound.has(i);
  const now = new Float32Array(N * FIELDS), from = new Float32Array(N * FIELDS), goal = new Float32Array(FIELDS);
  const key = new Array(N).fill(''), start = new Float64Array(N).fill(-1e9), wait = new Float32Array(N), lift = new Float32Array(N);
  const landedAt = new Float64Array(N).fill(0);
  const pointer = { x: -1e4, y: -1e4, sx: 0, sy: 0, moved: 0, blocked: false };
  const peek = new Float32Array(N), peeking = new Set(), dimmed = new Float32Array(N), thrown = new Map();
  let ripples = [], theirs = new Map();
  const state = { looseness: 0, looseGoal: 0, scene: '', first: true, hover: -1, wash: 0, gust: 0, rush: 0, y: scrollY, last: 0, turn: 0, fall: 0, focus: null, grab: null, canPeek: false, touch: false, kept: -1, raised: null, top: HOME, arriving: [0, 90, 180, 270, 364], running: true };
  let W = 1, H = 1, D = 1;

  function resize() {
    W = innerWidth; H = innerHeight; D = H / 2 / Math.tan((FOV * Math.PI) / 360);
    renderer.setSize(W, H); // sets the canvas to the real window size, so sheets still meet the page when a phone hides its address bar
    camera.aspect = W / H; camera.position.set(0, 0, D); camera.updateProjectionMatrix();
  }
  const put = (x, y, z, rx, ry, rz, sx, sy, flip, faint, bend) => { goal[0] = x - W / 2; goal[1] = H / 2 - y; goal[2] = z; goal[3] = rx; goal[4] = ry; goal[5] = rz; goal[6] = sx; goal[7] = sy; goal[8] = flip; goal[9] = faint; goal[10] = bend; };
  const boxOf = (el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };

  function inWall(i, box, grid, { turn, fall, depth, faint, t, ours }) {
    const day = YEAR[i], s = wallSpot(day, grid), [a, b, c] = LUCK[i];
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2, tiltX = -0.16 + pointer.sy * 0.05, tiltY = pointer.sx * 0.1;
    const dx = s.x - cx, dy = cy - s.y, u = dx / (box.w / 2);
    const breeze = calm ? 0 : Math.sin(t * 1.1 - s.x * 0.006 + s.y * 0.004) * 0.06;
    const near = calm ? 0 : Math.exp(-((s.x - pointer.x) ** 2 + (s.y - pointer.y) ** 2) / (9000 + state.gust * 26000)) * (depth ? 0 : 1) * (1 + state.gust * 1.6);
    const flip = turnAt(s.across, turn), f = kept(i) ? 0 : fallAt(a, fall);
    const written = !ours ? theirs.has(i) : flip > 0.5 ? kept(i) : isNamed.has(i) || (i === HOME && theirs.has(i));
    let wave = 0;
    for (const r of ripples) wave += rippleAt(Math.hypot(s.x - r.x, s.y - r.y), t - r.t);
    put(cx + dx * Math.cos(tiltY), cy - dy * Math.cos(tiltX) + f * H * 1.5,
      (u * u - 1.15) * grid.stepX * 2.4 - (box.h / 2) * 0.21 + dy * Math.sin(tiltX) - dx * Math.sin(tiltY) - depth + f * 260 * c + near * 26 + wave * 70 + Math.sin(flip * Math.PI) * grid.sheetW * 1.2,
      tiltX + breeze - near * 0.5 + wave * 0.7 + state.rush * 0.4 + f * 5 * (b - 0.5), tiltY - u * 0.16 + f * 4 * (c - 0.5), f * 5 * (a - 0.5), grid.sheetW, grid.sheetH, flip,
      faint === 2 ? 1 : written ? faint * 0.88 : mix(0.66, 0.955, faint), 0.1 + breeze + near * 0.5 + wave * 0.8 + state.rush * 0.5 + Math.sin(flip * Math.PI) * 0.7 + f * 0.8);
  }
  function inPile(i, box, loose, t) {
    const [a, b, c, d] = LUCK[i], under = (i - state.top + N) % N, top = under === 0, stir = top || calm ? 0 : state.gust;
    const angle = a * Math.PI * 2, far = Math.max(box.w * 3, Math.min(W, H) * 0.9) * (0.25 + 0.75 * b) * loose, sway = calm ? 0 : Math.sin(t * 0.7 + a * 9) * 0.12 * loose, size = 1 - loose * 0.62;
    let px = box.x + box.w / 2 + Math.cos(angle) * far, py = box.y + box.h / 2 + Math.sin(angle) * far * 0.8;
    const ax = px - pointer.x, ay = py - pointer.y, push = calm ? 0 : Math.exp(-(ax * ax + ay * ay) / 30000) * 130 * loose, len = Math.hypot(ax, ay) || 1;
    px += (ax / len) * push; py += (ay / len) * push;
    put(px + (top ? 0 : (b - 0.5) * 16 * (1 + stir)), py + (top ? 0 : (c - 0.5) * 12 * (1 + stir)),
      -under * 0.22 + loose * (d - 0.8) * 500, loose * (b - 0.5) * 2.4 + sway, loose * (c - 0.5) * 2.4, (top ? 0 : (d - 0.5) * 0.075 * (1 + stir * 1.3)) + loose * (a - 0.5) * 2 + sway,
      box.w * size, box.h * size, 0, 0, loose * 0.35);
  }

  // The sheet under the pointer right now, so a quick click or a tap never picks the one before it.
  function under() {
    if (!state.reach || pointer.blocked) return -1;
    // Once the blank sheets have fallen there is room around the rest, so a finger can be less exact.
    const give = state.touch && state.reach.onlyKept ? 2 : 1;
    let best = -1, close = 1e9;
    for (let i = 0; i < N; i++) {
      if (key[i] !== 'wall' || state.last * 1000 - start[i] - wait[i] < 1250 || (state.reach.onlyKept && !kept(i))) continue;
      const o = i * FIELDS, s = D / (D - now[o + 2]), dx = Math.abs(now[o] * s + W / 2 - pointer.x), dy = Math.abs(H / 2 - now[o + 1] * s - pointer.y);
      if (dx < state.reach.x * give && dy < state.reach.y * give && dx + dy < close) { close = dx + dy; best = i; }
    }
    return best;
  }
  // A finger has no resting place, so a tapped sheet stays up until the next tap. Tapping the raised sheet means that sheet, not the ones it covers.
  const over = (r) => Boolean(r) && Math.abs(pointer.x - r.x) < r.w / 2 && Math.abs(pointer.y - r.y) < r.h / 2;
  function chosen() {
    const r = state.raised, k = state.kept;
    if (k < 0 || !state.reach || (state.reach.onlyKept && !kept(k))) { state.kept = -1; return under(); }
    if (over(r)) return k;
    const i = under();
    return i < 0 ? k : i;
  }
  const nameBlank = (i) => {
    if (i < 0) return;
    if (state.scene === 'yours') { if (!theirs.has(i)) ink.liftBlank(i, 'Write on this day'); }
    else if (!isNamed.has(i) && !(i === HOME && theirs.has(i) && !state.canPeek)) ink.liftBlank(i, 'I didn’t name this day.');
  };
  const tell = () => onHover(state.hover < 0 ? null : { date: YEAR[state.hover].date, turned: state.canPeek, peek: peeking.has(state.hover) });
  const m4 = new Matrix4(), q = new Quaternion(), e3 = new Euler(), pos = new Vector3(), scl = new Vector3();
  function frame(ms) {
    if (!state.running) return;
    requestAnimationFrame(frame);
    const t = ms / 1000, dt = Math.min(0.05, Math.max(0.001, t - state.last));
    const soft = (f) => 1 - (1 - f) ** (dt * 120); // the same speed on every screen
    state.last = t;
    pointer.sx = mix(pointer.sx, calm || pointer.x < -9e3 ? 0 : (pointer.x / W - 0.5) * 2, soft(0.05));
    pointer.sy = mix(pointer.sy, calm || pointer.x < -9e3 ? 0 : (pointer.y / H - 0.5) * 2, soft(0.05));
    const speed = pointer.moved / dt / 10800; pointer.moved = 0;
    state.gust = mix(state.gust, clamp(speed), soft(speed > state.gust ? 0.3 : 0.035));
    const rush = calm ? 0 : Math.max(-1, Math.min(1, (scrollY - state.y) / dt / 5200)); state.y = scrollY;
    state.rush = mix(state.rush, rush, soft(Math.abs(rush) > Math.abs(state.rush) ? 0.12 : 0.05));
    ripples = ripples.filter((r) => t - r.t < 3);
    const before = state.looseness;
    state.looseness = mix(before, state.looseGoal, calm ? 1 : soft(state.looseGoal > before ? 0.09 : 0.06));

    // The section in the middle of the screen decides where the sheets are.
    const sections = [...document.querySelectorAll('[data-scene]')];
    const active = sections.find((s) => s.getBoundingClientRect().bottom > H * 0.55) ?? sections.at(-1);
    const box = active.getBoundingClientRect(), name = active.dataset.scene;
    const run = clamp(-box.top / Math.max(1, box.height - H));
    const turn = name === 'turn' ? clamp((run - 0.06) / 0.3) : name === 'page' || name === 'days' ? 1 : 0;
    const fall = name === 'turn' ? clamp((run - 0.46) / 0.24) : name === 'page' || name === 'days' ? 1 : 0;
    state.wash = calm || state.first ? turn : mix(state.wash, turn, soft(0.14));
    document.documentElement.style.setProperty('--turned', state.wash.toFixed(4));
    if (name !== state.scene) { state.scene = name; state.top = name === 'proof' ? indexOf('2026-11-28') : HOME; onHover(null); state.hover = state.kept = -1; state.raised = null; state.grab = null; }

    const docks = new Map(), tabs = new Map();
    active.querySelectorAll('[data-sheet]').forEach((el) => docks.set(indexOf(el.dataset.sheet), el));
    active.querySelectorAll('[data-tab]').forEach((el) => tabs.set(indexOf(el.dataset.tab), el));
    document.querySelectorAll('[data-sheet][data-landed]').forEach((el) => { if (!active.contains(el)) delete el.dataset.landed; });
    const wallEl = active.querySelector('[data-wall]'), pileEl = active.querySelector('[data-pile]');
    const wall = wallEl ? boxOf(wallEl) : { x: W * 0.02, y: H * 0.06, w: W * 0.96, h: H * 0.88 };
    const grid = wallGrid(wall), pile = pileEl && boxOf(pileEl);
    const flat = { turn, fall, t, depth: wallEl ? 0 : 1500, faint: wallEl ? 0 : name === 'game' && W >= 1000 ? 1 : 2, ours: name !== 'yours' };
    const interactive = Boolean(wallEl) && (turn === 0 || turn === 1);
    let flying = 0;
    state.reach = interactive && !(name === 'yours' && docks.size) ? { x: grid.stepX * 0.55, y: grid.stepY * 0.55, onlyKept: fall > 0.05 } : null;

    for (let i = 0; i < N; i++) {
      const o = i * FIELDS, dock = docks.get(i), tab = !dock && tabs.get(i);
      const place = dock ? `dock:${dock.dataset.place}` : tab ? 'tab' : pile ? 'pile' : wallEl ? 'wall' : 'far';
      if (key[i] !== place) {
        const wasPile = key[i] === 'pile' || key[i].startsWith('dock');
        from.set(now.subarray(o, o + FIELDS), o);
        start[i] = state.first || calm ? -1e9 : ms;
        wait[i] = dock ? 0 : pile ? LUCK[i][0] * 420 : wasPile && place === 'wall' ? Math.abs(i - HOME) * 2.6 : LUCK[i][1] * 260;
        key[i] = place; landedAt[i] = 0;
      }
      if (dock || tab) {
        const b = boxOf(dock || tab), breeze = calm || dock ? 0 : Math.sin(t * 1.3 + i) * 0.05;
        put(b.x + b.w / 2, b.y + b.h / 2, dock ? 2 : 0, breeze, breeze, 0, b.w, b.h, dock?.dataset.side === 'back' ? 1 : 0, 0, tab ? 0.06 + breeze : 0);
      } else if (pile) inPile(i, pile, name === 'proof' ? state.looseness : 0, t);
      else inWall(i, wall, grid, flat);

      const long = pile || key[i] === 'wall' ? 1250 : 950, go = clamp((ms - start[i] - wait[i]) / long), k = ease(go), air = Math.sin(go * Math.PI);
      for (let f = 0; f < FIELDS; f++) now[o + f] = go >= 1 ? goal[f] : mix(from[o + f], goal[f], k);
      if (go < 1) {
        if (go > 0) flying++;
        now[o + 2] += air * (120 + 420 * LUCK[i][2]);
        now[o + 3] += air * (LUCK[i][1] - 0.5) * 1.6; now[o + 5] += air * (LUCK[i][3] - 0.5) * 1.4; now[o + 10] += air * 0.5;
      }
      if (dock) {
        if (go >= 1 && !landedAt[i]) { landedAt[i] = ms; dock.dataset.landed = ''; }
        if (landedAt[i] && dock.dataset.landed === undefined) dock.dataset.landed = '';
      }
    }
    let hover = chosen();
    state.canPeek = interactive && turn === 1;
    if (turn < 1 && peeking.size) peeking.clear();
    if (state.grab) hover = state.grab.i;
    if (hover !== state.hover) { state.hover = hover; nameBlank(hover); tell(); if (hover >= 0) onFlick(); }
    document.documentElement.style.cursor = state.grab ? 'grabbing' : hover >= 0 ? 'grab' : '';
    for (const [i, p] of thrown) {
      const held = state.grab?.i === i, tx = held ? pointer.x - state.grab.x : 0, ty = held ? state.grab.y - pointer.y : 0;
      for (let n = 0; n < 4; n++) {
        const h = dt / 4, k = held ? 420 : 46, c = held ? 30 : 5;
        p.vx += (k * (tx - p.x) - c * p.vx) * h; p.vy += (k * (ty - p.y) - c * p.vy) * h; p.x += p.vx * h; p.y += p.vy * h;
      }
      if (!held && Math.hypot(p.x, p.y) < 0.3 && Math.hypot(p.vx, p.vy) < 4) thrown.delete(i);
    }
    onRustle(clamp((flying / N) * 0.9 + Math.abs(turn - state.turn) / dt * 0.7 + Math.abs(fall - state.fall) / dt * 0.6 + Math.abs(state.looseness - before) / dt * 0.25 + (wallEl ? state.gust * 0.22 : 0) + Math.abs(state.rush) * 0.12 + (ripples.length ? 0.1 : 0)));
    state.turn = turn; state.fall = fall;
    const settled = !state.arriving.some((i) => ms - start[i] - wait[i] < 820);
    if (settled !== (active.dataset.settled !== undefined)) settled ? (active.dataset.settled = '') : delete active.dataset.settled;

    const labels = Boolean(wallEl) && grid.byMonth && settled;
    months.style.opacity = labels ? 1 : 0;
    // A month keeps its name when its sheets fall, so the name goes where the 1st would hang.
    if (labels) for (let i = 0; i < N; i++) if (YEAR[i].day === 1) {
      inWall(i, wall, grid, { ...flat, turn: 0, fall: 0 });
      const s = D / (D - goal[2]);
      months.children[YEAR[i].month].style.transform = `translate(${(goal[0] - goal[6] / 2) * s + W / 2 - 14}px, ${H / 2 - goal[1] * s}px) translate(-100%, -50%)`;
    }
    for (let i = 0; i < N; i++) {
      const o = i * FIELDS;
      lift[i] = mix(lift[i], i === hover ? 1 : 0, calm ? 1 : soft(0.1));
      if (lift[i] < 0.02 && i !== hover) ink.dropBlank(i);
      const up = lift[i] < 0.002 ? 0 : lift[i], hidden = landedAt[i] && ms - landedAt[i] > 260, flip = now[o + 8] - (peek[i] = mix(peek[i], peeking.has(i) ? 1 : 0, calm ? 1 : soft(0.08)));
      let x = now[o], y = now[o + 1], z = now[o + 2], sx = now[o + 6], sy = now[o + 7];
      if (up) {
        const big = Math.max(1, (small ? 150 : 210) / sx), w2 = W / 2 - (sx * big) / 2 - 12, h2 = H / 2 - (sy * big) / 2 - 12;
        x = mix(x, Math.max(-w2, Math.min(w2, x)), up); y = mix(y, Math.max(-h2, Math.min(h2, y)), up);
        sx *= mix(1, big, up); sy *= mix(1, big, up); z = mix(z, 160, up);
        const s = mix(1, (D - 160) / D, up); x *= s; y *= s; sx *= s; sy *= s;
      }
      if (i === hover) state.raised = { x: x + W / 2, y: H / 2 - y, w: sx, h: sy };
      const toss = thrown.get(i);
      if (toss) { x += toss.x; y += toss.y; z += 12; }
      e3.set(now[o + 3] * (1 - up), now[o + 4] * (1 - up) + flip * Math.PI, now[o + 5] - (toss ? Math.max(-0.8, Math.min(0.8, toss.vx * 0.0006)) : 0));
      pos.set(x, y, z); scl.set(hidden ? 0 : sx, hidden ? 0 : sy, hidden ? 0 : sy);
      mesh.setMatrixAt(i, m4.compose(pos, q.setFromEuler(e3), scl));
      const date = YEAR[i].date, onTab = key[i] === 'tab';
      const own = theirs.has(i) && (name === 'yours' || (i === HOME && state.top === HOME && !onTab)), front = own ? theirs.get(i) : name === 'yours' ? -1 : onTab || key[i].startsWith('dock') || isNamed.has(i) || (i === state.top && i !== HOME) ? ink.cells.front.get(date) ?? -1 : -1;
      const spare = front < 0 ? ink.blankCell(i) : -1;
      aInk.setXYZW(i, spare < 0 || key[i] !== 'wall' ? front : 500 + spare, ink.cells.back.get(date) ?? -1, Math.max(now[o + 9], dimmed[i] = mix(dimmed[i], state.focus && wallEl && !(state.focus === 'named' ? isNamed : isFound).has(i) ? 0.86 : 0, soft(0.08))) * (1 - up), key[i] === 'wall' || key[i] === 'far' ? clamp(flip * 1.4 - 0.2) : turn);
      aPaper.setXY(i, now[o + 10] * (1 - up * 0.8) + (toss ? Math.min(0.5, Math.hypot(toss.vx, toss.vy) * 0.0004) : 0), key[i].startsWith('dock') || i === state.top ? 1 : 0.95 + LUCK[i][3] * 0.05);
    }
    mesh.instanceMatrix.needsUpdate = true; aInk.needsUpdate = true; aPaper.needsUpdate = true;
    renderer.render(scene, camera);
    state.first = false;
  }

  const onControl = (el) => Boolean(el.closest?.('.paper, button, input, textarea, a, label'));
  const move = (ev) => { if (pointer.x > -9e3) pointer.moved += Math.hypot(ev.clientX - pointer.x, ev.clientY - pointer.y); pointer.x = ev.clientX; pointer.y = ev.clientY; pointer.blocked = onControl(ev.target); };
  const leave = () => { pointer.x = pointer.y = -1e4; };
  const drop = (ev) => { if (ev.pointerType !== 'mouse') leave(); };
  // With a mouse, a sheet can be pulled off the wall and thrown. It always finds its way back to its day.
  const take = (ev) => {
    move(ev);
    state.dragged = false; state.touch = ev.pointerType !== 'mouse';
    const i = under();
    if (ev.pointerType !== 'mouse' || ev.button || i < 0) return;
    state.grab = { i, x: ev.clientX, y: ev.clientY };
    if (!thrown.has(i)) thrown.set(i, { x: 0, y: 0, vx: 0, vy: 0 });
  };
  const letGo = (ev) => { if (state.grab) { state.dragged = Math.hypot(ev.clientX - state.grab.x, ev.clientY - state.grab.y) > 6; state.grab = null; } };
  const noSelect = (ev) => { if (state.grab) ev.preventDefault(); };
  const ripple = (x, y) => { if (!calm) ripples = [...ripples.slice(-3), { x, y, t: state.last }]; };
  // A click ripples through the wall, then turns the sheet over or, in the visitor's own year, picks it up to write on.
  const click = (ev) => {
    // A button pressed from the keyboard also sends a click, wherever the mouse happens to rest.
    // Lifting a finger has already cleared the pointer, so a tap says again where it was.
    if (state.touch) move(ev);
    if (state.dragged || pointer.blocked || onControl(ev.target) || !['wall', 'turn', 'yours'].includes(state.scene)) return;
    ripple(ev.clientX, ev.clientY);
    const i = chosen(), again = i === state.kept;
    if (state.touch) {
      const hit = i >= 0 && (!again || over(state.raised));
      if (!hit || (state.scene === 'wall' && again)) { state.kept = -1; leave(); return; }
      state.kept = i; leave();
    }
    if (i < 0) return;
    if (state.touch && i !== state.hover) { state.hover = i; nameBlank(i); tell(); onFlick(); }
    state.hover = i;
    if (state.scene === 'yours') onPick(YEAR[i].date);
    // With a finger, the first tap lifts the sheet to read it and the next one turns it over.
    else if (state.canPeek && (again || !state.touch)) { peeking.has(i) ? peeking.delete(i) : peeking.add(i); onFlick(); tell(); }
  };
  addEventListener('click', click); addEventListener('pointerup', letGo); document.addEventListener('selectstart', noSelect);
  addEventListener('pointermove', move, { passive: true });
  addEventListener('pointerdown', take);
  addEventListener('pointercancel', drop); document.addEventListener('pointerleave', leave); addEventListener('resize', resize);
  resize();
  requestAnimationFrame(frame);

  return {
    setTheirs(year) { theirs = ink.setTheirs(year); },
    focus(set) { state.focus = set; },
    ripple(date) { const s = wallSpot(YEAR[indexOf(date)], wallGrid(boxOf(document.querySelector('[data-scene=yours] [data-wall]')))); ripple(s.x, s.y); },
    stir() { state.gust = Math.min(1, state.gust + 0.35); },
    setLoose(v) { state.looseGoal = v; },
    stop() {
      state.running = false;
      removeEventListener('click', click); removeEventListener('pointerup', letGo); document.removeEventListener('selectstart', noSelect);
      removeEventListener('pointermove', move); removeEventListener('pointerdown', take); removeEventListener('pointercancel', drop);
      document.removeEventListener('pointerleave', leave); removeEventListener('resize', resize);
      geometry.dispose(); material.dispose(); ink.atlas.dispose(); ink.theirs.dispose(); ink.blanks.dispose(); document.documentElement.style.cursor = ''; renderer.dispose();
    },
  };
}
