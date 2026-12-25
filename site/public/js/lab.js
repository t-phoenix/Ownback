// Two small toys on the homepage: "Rewind your month" (a race between investments) and "Which grew more?". Real closing prices, no real money.
import { ride, usd, worstFall } from './whatif-math.js';

const $ = (id) => document.getElementById(id);
const data = JSON.parse($('labdata').textContent);
const amp = (t) => t.replace('&', '&amp;'), ico = (k, x = '') => `<svg class="ico" viewBox="0 0 96 96" aria-hidden="true"${x}><use href="#g-${k}"/></svg>`;

// ---------- Rewind your month ----------
const COLORS = ['#0f7b4f', '#c98500', '#d6156b', '#2b5fd0'], CASH = { symbol: 'cash', name: 'Kept as cash', color: '#6b6b66' };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const EVENTS = [[63, 'Covid crash'], [93, '2022 slump']]; // months after December 2014
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const form = $('rewind'), plot = $('plot'), scrub = $('scrub'), ranks = $('ranks');
const racer = Object.fromEntries(data.racers.map((r) => [r.symbol, r]));
const month = (m) => `${MON[(m + 11) % 12]} ${2014 + Math.floor((m + 11) / 12)}`;
let closes, picks = [], match = 'receipt', from = 13, rows = [], geo = null, at = 0, raf = 0, played = false;

// a colour stays with its investment for as long as it is in the race
function choose(symbols) {
  const next = symbols.map((s) => picks.find((p) => p.symbol === s) || { ...racer[s] });
  const free = COLORS.filter((c) => !next.some((p) => p.color === c));
  next.forEach((p) => { if (!p.color) { const want = p.symbol === 'GLDx' ? COLORS[1] : p.symbol === 'SPYx' ? COLORS[0] : null, i = Math.max(0, free.indexOf(want)); p.color = free.splice(i, 1)[0]; } });
  picks = next;
}
const receipt = () => [...document.querySelectorAll('#goods [aria-pressed=true]')].map((b) => data.items[b.dataset.i]).sort((a, b) => b.usd - a.usd).slice(0, 3).map((x) => x.symbol).concat('SPYx');

function build() {
  const amount = Math.min(1e5, Math.max(1, Number($('r-amt').value) || 1)), once = Boolean($('r-mode').value);
  from = (Number($('r-from').value) - 2015) * 12 + 1; // the first January close
  rows = picks.map((p) => ({ ...p, line: ride(closes[p.symbol], amount, from, once), fall: worstFall(closes[p.symbol], from) }));
  rows.push({ ...CASH, line: rows[0].line.map((r) => ({ value: r.paid, paid: r.paid })) });
  scrub.max = rows[0].line.length - 1;
  const habit = $('r-habit'); habit.value = [...habit.options].some((o) => o.value === String(amount)) ? String(amount) : '';
  document.querySelectorAll('#tray .tile').forEach((t) => { const p = picks.find((x) => x.symbol === t.dataset.s); t.setAttribute('aria-pressed', String(Boolean(p))); t.style.setProperty('--c', p ? p.color : ''); });
  document.querySelectorAll('#matchups .ticket').forEach((t) => t.setAttribute('aria-pressed', String(t.dataset.m === match)));
  ranks.innerHTML = rows.map((r) => `<li data-s="${r.symbol}" style="--c:${r.color}"><i class="disc">${r.icon ? ico(r.icon) : ''}</i><span class="n">${amp(r.name)}</span><b></b><small></small><i class="bar"></i>${r.icon && picks.length > 1 ? `<button type="button" data-x="${r.symbol}" aria-label="Remove ${amp(r.name)}">×</button>` : ''}</li>`).join('');
  ranks.style.height = `${rows.length * 74}px`;
  $('r-lesson').textContent = lesson();
  const last = rows[0].line.length - 1, marks = rows[0].line.map((_, i) => i).filter((i) => i === last || (from + i) % 12 === 0);
  $('r-table').innerHTML = `<table class="fit"><thead><tr><th>Month</th>${rows.map((r) => `<th>${amp(r.name)}</th>`).join('')}</tr></thead><tbody>${marks.map((i) => `<tr><td>${month(from + i)}</td>${rows.map((r) => `<td>${usd(r.line[i].value)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  chart(); show(last);
}
function lesson() {
  const end = (r) => r.line.at(-1), order = rows.slice(0, -1).sort((a, b) => end(b).value - end(a).value), top = order[0], low = order.at(-1), paid = end(top).paid;
  const held = `${top.name} was once ${Math.round(top.fall * 100)}% below its high, so the hard part was not selling.`;
  if (end(top).value < paid) return `Everything here is worth less than what went in. It happens, even with names everyone knows.`;
  const first = `${top.name} turned ${usd(paid)} into ${usd(end(top).value)}.`;
  if (order.length > 1 && end(low).value < paid) return `${first} ${low.name} lost money over the same months. ${held}`;
  return `${first} ${held} Put in 5% of it, Ownback’s usual share, and that’s ${usd(paid * .05)} turned into ${usd(end(top).value * .05)}.`;
}
function chart() {
  const w = plot.clientWidth, small = w < 520, h = small ? 270 : 400, L = 46, R = small ? 26 : 34, T = 34, B = 30, n = rows[0].line.length;
  if (!w) return;
  const max = Math.max(...rows.flatMap((r) => r.line.map((x) => x.value))), raw = max / 4, mag = 10 ** Math.floor(Math.log10(raw));
  const tick = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => k >= raw), top = max * 1.04, ticks = [0, 1, 2, 3, 4].filter((k) => k * tick <= top);
  const X = (i) => L + i / (n - 1) * (w - L - R), Y = (v) => h - B - v / top * (h - T - B);
  const short = (v) => (v >= 1e6 ? `$${+(v / 1e6).toFixed(1)}M` : v >= 1000 ? `$${+(v / 1000).toFixed(1)}K` : `$${+v.toFixed(1)}`);
  let svg = ticks.map((k) => `<line class="grid" x1="${L}" x2="${w - R}" y1="${Y(k * tick)}" y2="${Y(k * tick)}"/><text x="${L - 8}" y="${Y(k * tick) + 4}" text-anchor="end">${short(k * tick)}</text>`).join('');
  const years = []; for (let i = 0; i < n; i++) if ((from + i) % 12 === 1) years.push(i);
  const every = Math.ceil(years.length / (small ? 4 : 7));
  years.forEach((i, k) => { if (k % every === 0) svg += `<text x="${X(i)}" y="${h - 8}" text-anchor="middle">${2014 + Math.floor((from + i + 11) / 12)}</text>`; });
  for (const [m, t] of EVENTS) if (m - from > 4) svg += `<line class="event" x1="${X(m - from)}" x2="${X(m - from)}" y1="${T - 6}" y2="${h - B}"/><text x="${X(m - from)}" y="${T - 14}" text-anchor="middle">${small ? t.split(' ')[0] : t}</text>`;
  svg += `<clipPath id="shown"><rect x="0" y="0" width="${w}" height="${h}"/></clipPath><g clip-path="url(#shown)">${[...rows].reverse().map((r) => `<polyline${r.icon ? '' : ' class="cash"'} stroke="${r.color}" points="${r.line.map((x, i) => `${X(i).toFixed(1)},${Y(x.value).toFixed(1)}`).join(' ')}"/>`).join('')}</g>`;
  svg += `<line class="cross" y1="${T}" y2="${h - B}"/>` + [...rows].reverse().map((r) => (r.icon ? `<g class="head" data-s="${r.symbol}"><circle r="${small ? 13 : 17}" stroke="${r.color}"/>${ico(r.icon, small ? ' x="-9" y="-10" width="18" height="18"' : ' x="-11.5" y="-12.500" width="23" height="23"')}</g>` : `<circle class="dot" data-s="cash" r="5"/>`)).join('');
  plot.innerHTML = `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Value over time, ending at ${rows.map((r) => `${amp(r.name)} ${usd(r.line.at(-1).value)}`).join(', ')}">${svg}</svg>`;
  geo = { X, Y, w, L, R, n, gap: small ? 27 : 35, top: T, low: h - B };
}
// everything on screen for one month: the lines so far, the runners' heads, the ranking
function show(i) {
  if (!geo) return;
  at = Math.min(geo.n - 1, Math.max(0, i));
  const k = Math.round(at), x = geo.X(at);
  plot.querySelector('#shown rect').setAttribute('width', x);
  const cross = plot.querySelector('.cross'); cross.setAttribute('x1', x); cross.setAttribute('x2', x);
  const order = rows.map((r) => ({ r, v: r.line[k].value })).sort((a, b) => b.v - a.v), best = order[0].v;
  let prev = -1e9;
  const runners = order.filter((o) => o.r.icon).map((o) => { prev = Math.max(geo.Y(o.v), prev + geo.gap); return { s: o.r.symbol, y: prev }; });
  let floor = geo.low; // near the floor, stack upwards, moving only the ones in the way
  for (const o of [...runners].reverse()) { o.y = Math.min(o.y, floor); floor = o.y - geo.gap; }
  runners.forEach((o) => plot.querySelector(`.head[data-s="${o.s}"]`).setAttribute('transform', `translate(${x},${o.y})`));
  plot.querySelector('.dot').setAttribute('transform', `translate(${x},${geo.Y(rows.at(-1).line[k].value)})`);
  order.forEach(({ r, v }, n) => {
    const li = ranks.querySelector(`[data-s="${r.symbol}"]`);
    li.style.transform = `translateY(${n * 74}px)`; li.classList.toggle('first', n === 0);
    li.style.setProperty('--w', v / best);
    li.querySelector('b').textContent = usd(v);
    li.querySelector('small').textContent = r.icon ? `${(v / r.line[k].paid).toFixed(1)}× what went in` : 'what went in';
  });
  $('when').textContent = month(from + k); scrub.value = k; scrub.setAttribute('aria-valuetext', month(from + k));
}
function stop() { cancelAnimationFrame(raf); raf = 0; $('r-play').textContent = '▶ Play'; }
function play() {
  stop(); played = true;
  const n = geo.n - 1, first = at >= n ? 0 : at, t0 = performance.now(), ms = 4800 * (n - first) / n;
  $('r-play').textContent = '❚❚ Pause';
  const step = (now) => { const t = Math.min(1, Math.max(0, now - t0) / ms); show(first + (n - first) * t); if (t < 1) raf = requestAnimationFrame(step); else stop(); };
  raf = requestAnimationFrame(step);
}
function change(symbols, name) { match = name; choose(symbols); stop(); build(); if (!still && name !== 'receipt') { show(0); play(); } }

function setUp() {
  choose(receipt()); build();
  $('matchups').addEventListener('click', (e) => { const t = e.target.closest('.ticket'); if (t) change(t.dataset.m === 'receipt' ? receipt() : t.dataset.m.split(','), t.dataset.m); });
  const keep = (list) => { match = ''; choose(list); stop(); build(); };
  $('tray').addEventListener('click', (e) => {
    const t = e.target.closest('.tile'); if (!t) return;
    const s = t.dataset.s, list = picks.map((p) => p.symbol);
    if (!list.includes(s)) keep([...list, s].slice(-4)); else if (list.length > 1) keep(list.filter((x) => x !== s));
  });
  ranks.addEventListener('click', (e) => { const x = e.target.closest('[data-x]'); if (x) { keep(picks.map((p) => p.symbol).filter((s) => s !== x.dataset.x)); $('r-play').focus({ preventScroll: true }); } });
  $('r-habit').addEventListener('change', (e) => { if (e.target.value) $('r-amt').value = e.target.value; });
  form.addEventListener('input', (e) => { if (e.target === scrub) { stop(); show(Number(scrub.value)); } else if (e.target !== $('r-habit')) { stop(); build(); } });
  $('r-habit').addEventListener('change', () => { stop(); build(); });
  form.addEventListener('submit', (e) => e.preventDefault());
  $('r-play').addEventListener('click', () => (raf ? stop() : play()));
  plot.addEventListener('pointermove', (e) => { if (raf) return; const x = e.clientX - plot.getBoundingClientRect().left; show(Math.round((x - geo.L) / (geo.w - geo.L - geo.R) * (geo.n - 1))); });
  plot.addEventListener('pointerleave', () => { if (!raf) show(geo.n - 1); });
  document.addEventListener('ob:receipt', () => { if (match === 'receipt') { choose(receipt()); build(); } });
  let lastW = innerWidth;
  addEventListener('resize', () => { if (innerWidth !== lastW) { lastW = innerWidth; const k = at; chart(); show(k); } });
  if (!still) new IntersectionObserver(([e], io) => { if (e.isIntersecting) { io.disconnect(); if (!played) { show(0); play(); } } }, { threshold: .6 }).observe(plot);
}
fetch('/closes.json').then((r) => (r.ok ? r.json() : Promise.reject())).then((d) => { closes = d.closes; setUp(); }).catch(() => { plot.textContent = 'The price history didn’t load. Refresh to try again.'; });

// ---------- Which grew more? ----------
const ROUNDS = 5;
const POOL = [
  ...data.brands.map((b) => ({ name: b.name, what: b.spendOn, x: b.latest / b.base })),
  ...Object.values(data.bench).map((b) => ({ name: b.name, what: b.name === 'Gold' ? 'a metal in a vault' : '500 US companies at once', x: b.latest / b.dec[2016] })),
];
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
let deck, round, score;

function why(w, l) {
  const times = w.x / l.x;
  if (l.x < 1) return `${l.name} lost money: $100 became ${usd(l.x * 100)}. You can love the product and still lose on the stock.`;
  if (w.name === 'S&P 500') return `The S&P 500 is 500 companies in one. It beat ${l.name} without anyone having to pick a winner.`;
  if (l.name === 'S&P 500') return `${w.name} beat 500 companies put together. It’s easy to see now, and very hard to see in 2016.`;
  if (w.name === 'Gold') return `Gold doesn’t sell anything or pay dividends, and it still beat ${l.name} on price. It often moves differently from stocks.`;
  if (l.name === 'Gold') return `${w.name} grew faster. Some people hold a little gold anyway, because it often moves differently from stocks.`;
  if (times > 4) return `A ${times.toFixed(0)}× gap between two names everyone knows. Being famous tells you very little about the stock.`;
  return 'Not far apart per year, but ten years of compounding turns a small lead into a big one.';
}
function start() {
  const pairs = [];
  POOL.forEach((a, i) => POOL.slice(i + 1).forEach((b) => { if (Math.max(a.x / b.x, b.x / a.x) > 1.15) pairs.push(shuffle([a, b])); }));
  deck = shuffle(pairs).slice(0, ROUNDS); round = 0; score = 0;
  ask();
}
function ask(focus) {
  const pair = deck[round];
  $('g-count').textContent = `Round ${round + 1} of ${ROUNDS} · ${score} right`;
  $('g-ask').hidden = false; $('g-lesson').innerHTML = '';
  $('duel').innerHTML = pair.map((p, i) => `<button type="button" data-i="${i}">${ico(data.icons[p.name])}<b>${p.name.replace('&', '&amp;')}</b><span>${p.what}</span><i></i><strong></strong></button>`).join('<em>or</em>');
  if (focus) $('duel').querySelector('button').focus();
}
$('duel').addEventListener('click', (e) => {
  const btn = e.target.closest('button'); if (!btn || btn.disabled) return;
  const pair = deck[round], win = pair[0].x > pair[1].x ? 0 : 1, right = Number(btn.dataset.i) === win;
  if (right) score++;
  $('duel').querySelectorAll('button').forEach((b, i) => {
    b.disabled = true; b.classList.add(i === win ? 'won' : 'lost'); if (b === btn) b.classList.add('mine');
    b.querySelector('strong').textContent = `$100 → ${usd(pair[i].x * 100)}`;
    b.style.setProperty('--w', pair[i].x / pair[win].x);
  });
  $('g-count').textContent = `Round ${round + 1} of ${ROUNDS} · ${score} right`;
  const last = round === ROUNDS - 1;
  $('g-lesson').innerHTML = `<p><b>${right ? 'Right.' : 'Not this time.'}</b> <span></span></p><button type="button" class="btn btn-ink">${last ? 'See my score' : 'Next pair'}</button>`;
  $('g-lesson').querySelector('span').textContent = why(pair[win], pair[1 - win]);
  const next = $('g-lesson').querySelector('button');
  next.addEventListener('click', () => { if (last) finish(); else { round++; ask(true); } });
  next.focus({ preventScroll: true });
});
function finish() {
  const spx = POOL.find((p) => p.name === 'S&P 500').x, beaten = data.brands.filter((b) => b.latest / b.base < spx).length;
  const text = `I got ${score} of ${ROUNDS} on "Which grew more?" Knowing the brand isn't knowing the stock. Your turn:`;
  $('g-count').textContent = ''; $('g-ask').hidden = true;
  $('duel').innerHTML = `<div class="score"><b>${score} / ${ROUNDS}</b><p>${score >= 4 ? 'Sharp eye. Or a lucky one, which is the point.' : 'That’s normal. These are brands you know by heart.'} The S&amp;P 500 beat ${beaten} of the ${data.brands.length} famous names in this game, and nobody had to choose.</p></div>`;
  $('g-lesson').innerHTML = `<button type="button" class="btn btn-green">Play again</button><a class="btn btn-line" target="_blank" rel="noopener" href="https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent('https://www.ownback.tech/#quiz')}">Share my score on X</a>`;
  $('g-lesson').querySelector('button').addEventListener('click', () => { start(); $('duel').querySelector('button').focus(); });
}
start();
