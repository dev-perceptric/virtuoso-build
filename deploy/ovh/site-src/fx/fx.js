/*! Line figures: @lucasmarkes/hairline 0.5.1, MIT, (c) 2026 Lucas Marques. License in site-src/fx/hairline. */
import { blocks, hub, keyboard, plug, query, terminal } from './hairline/index.js';

const FIGURES = {
  hub, keyboard, plug, query, terminal,
  blocks1: (el, o) => blocks(el, { ...o, count: 1 }),
  blocks3: (el, o) => blocks(el, { ...o, count: 3 }),
  blocks10: (el, o) => blocks(el, { ...o, count: 10 }),
};
const FIELD = { rise: [0.45, 0.5, 0.42], pan: [0.8, 0.32, 0.7], white: [0.8, 0.45, 0.55], word: [0.45, 0.36, 0.7] };
const STEP = 60;
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const BLUE = getComputedStyle(document.documentElement).getPropertyValue('--brand').trim() || '#1348dc';

const jobs = new Set();
let raf = 0;
let last = 0;
function loop(now) {
  raf = jobs.size ? requestAnimationFrame(loop) : 0;
  if (now - last < STEP) return;
  last = now;
  jobs.forEach((job) => { if (job() === false) jobs.delete(job); });
}
function run(job) {
  jobs.add(job);
  if (!raf) raf = requestAnimationFrame(loop);
}

function field(c) {
  const kind = c.dataset.field;
  const [from, cap, alpha] = FIELD[kind];
  const ink = kind === 'white' ? '#ffffff' : BLUE;
  const g = c.getContext('2d');
  let w = 0, h = 0, q = 7, a = 2.5, cols = 0, rows = 0, noise, heat, solid, base, at = null;

  function plus(ctx, x, y) {
    ctx.fillRect(x - a, y - 0.5, a * 2, 1);
    ctx.fillRect(x - 0.5, y - a, 1, a * 2);
  }
  function word() {
    const o = document.createElement('canvas');
    o.width = w;
    o.height = h;
    const t = o.getContext('2d', { willReadFrequently: true });
    const font = (size) => `700 ${size}px Commissioner, sans-serif`;
    t.font = font(100);
    t.letterSpacing = '-3px';
    const size = Math.min(h * 0.8, (w * 0.94 * 100) / t.measureText('VirtuosoBuild').width);
    t.font = font(size);
    t.letterSpacing = `${-size * 0.03}px`;
    t.fillText('VirtuosoBuild', (w - t.measureText('VirtuosoBuild').width) / 2, h * 0.5 + size * 0.34);
    const d = t.getImageData(0, 0, w, h).data;
    for (let j = 0; j < rows; j++)
      for (let k = 0; k < cols; k++) {
        const y = Math.min(h - 1, j * q + (q >> 1)), x = Math.min(w - 1, k * q + (q >> 1));
        solid[j * cols + k] = d[(y * w + x) * 4 + 3] > 90 ? 1 : 0;
      }
  }
  function build() {
    if (!c.clientWidth || !c.clientHeight || (c.clientWidth === w && c.clientHeight === h)) return;
    w = c.clientWidth;
    h = c.clientHeight;
    const r = Math.min(devicePixelRatio || 1, 2);
    c.width = w * r;
    c.height = h * r;
    g.setTransform(r, 0, 0, r, 0, 0);
    const small = kind === 'word' && w < 900;
    q = small ? 4 : 7;
    a = small ? 1.5 : 2.5;
    cols = Math.ceil(w / q);
    rows = Math.ceil(h / q);
    noise = new Float32Array(cols * rows);
    heat = new Float32Array(cols * rows);
    solid = new Uint8Array(cols * rows);
    if (kind === 'word') word();
    base = document.createElement('canvas');
    base.width = c.width;
    base.height = c.height;
    const b = base.getContext('2d');
    b.scale(r, r);
    b.fillStyle = ink;
    let seed = 77;
    for (let j = 0, i = 0; j < rows; j++)
      for (let k = 0; k < cols; k++, i++) {
        seed = (seed * 16807) % 2147483647;
        noise[i] = seed / 2147483647;
        const x = k * q + q / 2, y = j * q + q / 2;
        const t = Math.max(0, (y / h - from) / (1 - from));
        if (solid[i] || noise[i] < t * t * cap + t * 0.06) {
          b.globalAlpha = solid[i] ? 1 : alpha;
          plus(b, x, y);
        } else if (noise[i] < 0.62) {
          b.globalAlpha = 0.2;
          b.fillRect(x, y, 1, 1);
        }
      }
    g.clearRect(0, 0, w, h);
    g.drawImage(base, 0, 0, w, h);
  }
  function tick() {
    let live = !!at;
    if (at) {
      const R = 92;
      for (let j = Math.max(0, Math.floor((at[1] - R) / q)); j <= Math.min(rows - 1, Math.ceil((at[1] + R) / q)); j++)
        for (let k = Math.max(0, Math.floor((at[0] - R) / q)); k <= Math.min(cols - 1, Math.ceil((at[0] + R) / q)); k++) {
          const m = 0.85 * (1 - Math.hypot(k * q - at[0], j * q - at[1]) / R);
          if (m > heat[j * cols + k]) heat[j * cols + k] = m;
        }
    }
    g.clearRect(0, 0, w, h);
    g.globalAlpha = 1;
    g.drawImage(base, 0, 0, w, h);
    g.fillStyle = ink;
    for (let i = 0; i < heat.length; i++) {
      const m = heat[i];
      if (m < 0.03) continue;
      live = true;
      heat[i] = m * 0.84;
      if (noise[i] > m) continue;
      const x = (i % cols) * q + q / 2, y = Math.floor(i / cols) * q + q / 2;
      if (solid[i]) g.clearRect(x - q / 2, y - q / 2, q, q);
      else {
        g.globalAlpha = Math.min(1, 0.35 + m);
        plus(g, x, y);
      }
    }
    return live;
  }

  new ResizeObserver(build).observe(c);
  build();
  if (still) return;
  const host = c.parentElement;
  host.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || !base) return;
    const b = c.getBoundingClientRect();
    at = [e.clientX - b.left, e.clientY - b.top];
    run(tick);
  });
  host.addEventListener('pointerleave', () => { at = null; });
}

function whenNear(el, fn) {
  const io = new IntersectionObserver((es) => {
    if (!es.some((e) => e.isIntersecting)) return;
    io.disconnect();
    fn(el);
  }, { rootMargin: '300px' });
  io.observe(el);
}

function figure(el) {
  const box = document.createElement('div');
  el.append(box);
  FIGURES[el.dataset.fig](box, { intensity: 0.7, theme: 'light', play: el.hasAttribute('data-play') && !still });
  box.removeAttribute('tabindex');
}

document.querySelectorAll('[data-fig]').forEach((el) => whenNear(el, figure));
document.querySelectorAll('canvas[data-field]').forEach((c) => {
  if (c.dataset.field === 'word') document.fonts.load('700 100px Commissioner').then(() => whenNear(c, field));
  else whenNear(c, field);
});
