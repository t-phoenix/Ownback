// The homepage story: the visitor's own receipt is cut, saved in jars, approved, and becomes a pie.
// One number drives it all: p, how far the page has scrolled through #run (0 to 1).
// Without this script, or with reduced motion, the same pieces simply sit one under another.
(function () {
  const $ = (id) => document.getElementById(id);
  const run = $('run'), stage = $('stage');
  if (!run) return;
  const cl = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), seg = (p, a, b) => cl((p - a) / (b - a));
  const ease = (t) => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2), lerp = (a, b, k) => a + (b - a) * k;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const usd = (n) => '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const esc = (t) => t.replace('&', '&amp;');
  const qty = (n) => (n >= 1 ? n.toFixed(2) : n.toFixed(4));

  // ---------- the receipt and everything worked out from it ----------
  const ITEMS = JSON.parse($('labdata').textContent).items;
  const chips = [...$('goods').children], lines = $('lines'), paper = $('paper');
  let picked = chips.filter((c) => c.getAttribute('aria-pressed') === 'true').map((c) => Number(c.dataset.i));
  const GREENS = ['#0f7b4f', '#0b4a31', '#2f8f66', '#14603f', '#3f7f63', '#0f2a1e', '#1f8a5c', '#2a5f49'];
  const SAVE = .05, MAKER = .7;
  let saved = 0;

  function arc(a0, a1, r) {
    const pt = (a) => `${(Math.cos(a) * r).toFixed(2)},${(Math.sin(a) * r).toFixed(2)}`;
    return `M0,0L${pt(a0)}A${r},${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${pt(a1)}Z`;
  }
  const ico = (k) => `<svg class="ico" viewBox="0 0 96 96" aria-hidden="true"><use href="#g-${k}"/></svg>`, MOST = 6;
  function draw(newest) {
    const list = picked.map((i) => ({ ...ITEMS[i], i })), spent = list.reduce((a, x) => a + x.usd, 0);
    saved = spent * SAVE;
    lines.innerHTML = list.map((x) => `<li${x.i === newest ? ' class="new"' : ''}>${ico(x.icon)}<b>${esc(x.name)}</b><span>${usd(x.usd)}</span><small>${esc(x.maker)}</small><small class="cut">5% → ${usd(x.usd * SAVE)}</small></li>`).join('');
    $('spent').textContent = usd(spent); $('saved').textContent = usd(saved);
    [.7, .2, .1].forEach((k, n) => { $('j' + n).textContent = usd(saved * k); });
    const top = [...list].sort((a, b) => b.usd - a.usd), t = top[0], pay = t.usd * SAVE * MAKER;
    $('a-name').textContent = t.maker; $('a-pay').textContent = usd(pay); $('a-price').textContent = usd(t.price);
    $('a-cost').textContent = t.costBps < 10 ? 'under 0.1%' : (t.costBps / 100).toFixed(1) + '%';
    $('a-get').textContent = `${qty(pay * (1 - t.costBps / 1e4) / t.price)} ${t.symbol}`;
    // the pie: makers in green, everything behind them in the gold slice of the logo
    const start = -Math.PI / 2, goldEnd = start + Math.PI * 2 * (1 - MAKER), mid = (start + goldEnd) / 2;
    let a = goldEnd, svg = '';
    top.forEach((x, n) => {
      const b = a + (x.usd / spent) * Math.PI * 2 * MAKER, m = (a + b) / 2;
      svg += `<path d="${arc(a, b, 100)}" fill="${GREENS[n]}"/>`;
      if (b - a > .42) svg += `<text x="${(Math.cos(m) * 62).toFixed(1)}" y="${(Math.sin(m) * 62 + 4).toFixed(1)}">${esc(x.maker)}</text>`;
      a = b;
    });
    svg += `<g class="goldslice" style="--dx:${(Math.cos(mid) * 12).toFixed(1)}px;--dy:${(Math.sin(mid) * 12).toFixed(1)}px"><path d="${arc(start, goldEnd, 100)}" fill="#e9b949"/><text class="dk" x="${(Math.cos(mid) * 58).toFixed(1)}" y="${(Math.sin(mid) * 58).toFixed(1)}">Parts and</text><text class="dk" x="${(Math.cos(mid) * 58).toFixed(1)}" y="${(Math.sin(mid) * 58 + 13).toFixed(1)}">materials</text></g>`;
    $('pie').innerHTML = svg;
    $('folio').innerHTML = top.slice(0, 5).map((x, n) => `<li><i style="background:${GREENS[n]}"></i><b>${esc(x.maker)}</b><span>${qty(x.usd * SAVE * MAKER / x.price)} ${x.symbol}</span><em>${usd(x.usd * SAVE * MAKER)}</em></li>`).join('')
      + (top.length > 5 ? `<li><i style="background:${GREENS[5]}"></i><b>${top.length - 5} more</b><span></span><em>${usd(top.slice(5).reduce((s, x) => s + x.usd * SAVE * MAKER, 0))}</em></li>` : '')
      + `<li><i style="background:#e9b949"></i><b>Parts and materials</b><span></span><em>${usd(saved * (1 - MAKER))}</em></li>`;
  }
  // tap a product: it hops off the belt into the printer, then its line prints
  const track = $('track'), slot = $('slot');
  function hop(from) {
    const a = from.getBoundingClientRect(), b = slot.getBoundingClientRect(), c = from.cloneNode(true);
    c.classList.add('hop'); Object.assign(c.style, { left: a.left + 'px', top: a.top + 'px', width: a.width + 'px', height: a.height + 'px' });
    document.body.append(c);
    const dx = b.left + b.width / 2 - a.left - a.width / 2, dy = b.top - a.top - a.height / 2;
    c.animate([{ transform: 'none' }, { transform: `translate(${dx * .5}px,${dy * .75 - 90}px) scale(.8) rotate(10deg)`, offset: .55 }, { transform: `translate(${dx}px,${dy}px) scale(.2) rotate(24deg)` }], { duration: 420, easing: 'ease-in-out', fill: 'forwards' });
    setTimeout(() => { c.remove(); slot.classList.remove('scan'); void slot.offsetWidth; slot.classList.add('scan'); }, 420);
  }
  function print(newest) {
    draw(newest);
    document.dispatchEvent(new Event('ob:receipt'));
    if (newest != null && !reduce) paper.animate([{ transform: 'translateY(-52px)' }, { transform: 'none' }], { duration: 420, easing: 'steps(9)' });
    if (live) layout();
  }
  $('goods').addEventListener('click', (e) => {
    const c = e.target.closest('.good'); if (!c) return;
    const i = Number(c.dataset.i), on = picked.includes(i);
    if (on && picked.length === 1) return; // an empty receipt has no story
    picked = on ? picked.filter((x) => x !== i) : [...picked, i].slice(-MOST); // a full receipt drops its oldest line
    chips.forEach((b) => b.setAttribute('aria-pressed', String(picked.includes(Number(b.dataset.i)))));
    if (on || reduce) return print(on ? null : i);
    hop(c.querySelector('.ico')); setTimeout(() => print(picked.includes(i) ? i : null), 420);
  });
  $('belt').addEventListener('click', (e) => { const b = e.target.closest('[data-dir]'); if (b) track.scrollBy({ left: b.dataset.dir * track.clientWidth * .7, behavior: reduce ? 'auto' : 'smooth' }); });
  draw();

  // ---------- the scroll story ----------
  let live = false;
  if (reduce) { run.classList.add('still'); return; }
  live = true; run.classList.add('live');
  const printer = $('printer'), copy = $('copy'), dock = $('dock'), belt = $('belt'), plate = $('plate'), jars = $('jars'), handset = $('handset'), approve = $('approve');
  const say = [1, 2, 3, 4].map((n) => run.querySelector(`.b${n} .say`)), folio = run.querySelector('.folio'), rail = [...$('rail').children];
  const cv = $('fly'), g = cv.getContext('2d');
  const AR = 1376 / 768, STOPS = [.17, .46, .69, .97];
  const sun = run.querySelector('.sun');
  let W = 0, H = 0, tall = false, D = 1, from = {}, to = {}, mouth = {}, shown = -1, target = 0, ticking = false;

  function layout() {
    W = stage.clientWidth; H = stage.clientHeight; tall = W < 860; D = Math.min(devicePixelRatio || 1, 2);
    cv.width = W * D; cv.height = H * D;
    const pw = printer.offsetWidth, ph = paper.offsetHeight + 14, st = stage.getBoundingClientRect(), dk = dock.getBoundingClientRect();
    from = { x: dk.left - st.left + dk.width / 2 - pw / 2, y: dk.top - st.top, r: tall ? 0 : 2.5, s: tall ? 1 : Math.min(1, (H - belt.offsetHeight - 104) / ph) };
    const s = Math.min(tall ? .92 : 1.12, (tall ? H * .56 : H - 130) / ph);
    to = { x: (tall ? W / 2 : W * .7) - pw / 2, y: tall ? H * .06 : (H - ph * s) / 2, r: tall ? -1.5 : -2, s };
    // the jars photo sits right of the caption, and above it on tall screens; its edges fade into the green
    const rw = tall ? W * 1.62 : W * 1.02, rh = rw / AR, x = tall ? (W - rw) / 2 : W * .19, y = tall ? H * .07 : (H - rh) * .55;
    Object.assign(plate.style, { left: x + 'px', top: y + 'px', width: rw + 'px', height: rh + 'px' });
    mouth = { x: x + rw * .5, y: y + rh * .41, floor: y + rh * .72, w: rw * .055, r: Math.max(7, rw * .011) };
    frame(true);
  }

  // a gold slice, the corner of the logo
  function slice(x, y, r, rot, a) {
    g.save(); g.translate(x, y); g.rotate(rot); g.globalAlpha = a;
    const gr = g.createLinearGradient(-r, -r, r, r); gr.addColorStop(0, '#fff1c8'); gr.addColorStop(.45, '#e9b949'); gr.addColorStop(1, '#8a6417');
    g.fillStyle = gr; g.beginPath(); g.moveTo(-r * .42, r * .42); g.lineTo(r * .58, r * .42); g.arc(-r * .42, r * .42, r, 0, -Math.PI / 2, true); g.closePath(); g.fill(); g.restore();
  }
  const N = 42, bits = Array.from({ length: N }, (_, i) => ({ d: (i / N) * .55, j: Math.sin(i * 12.9) * .5, k: Math.sin(i * 78.2) * .5, r: i * 1.7 }));
  let cuts = [];
  function fly(p) {
    g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, W, H);
    const t = seg(p, .25, .5); if (t <= 0 || t >= 1) { if (t <= 0) cuts = []; return; }
    if (!cuts.length || t < .08) {
      const st = stage.getBoundingClientRect();
      cuts = [...lines.querySelectorAll('.cut')].map((c) => { const r = c.getBoundingClientRect(); return { x: r.right - st.left, y: r.top - st.top + r.height / 2 }; });
    }
    bits.forEach((b, i) => {
      const k = seg(t, b.d, b.d + .42); if (k <= 0 || k >= 1) return;
      const c = cuts[i % cuts.length], u = ease(cl(k / .6)), f = cl((k - .6) / .4);
      const x = lerp(c.x, mouth.x + b.j * mouth.w, u), y = (lerp(c.y, mouth.y, u) - Math.sin(u * Math.PI) * H * .16) + f * f * (mouth.floor - mouth.y);
      slice(x, y, lerp(9, mouth.r, u), b.r + k * 9, Math.min(1, k * 12) * (1 - seg(f, .8, 1)));
    });
  }

  const PAPER = [238, 235, 227], DEEP = [15, 42, 30];
  function frame(force) {
    const r = run.getBoundingClientRect(), p = cl(-r.top / Math.max(1, r.height - H));
    if (!force && Math.abs(p - shown) < .0002) return;
    shown = p;
    // hero copy leaves, the receipt takes the stage
    const out = ease(seg(p, .02, .11)), m = ease(seg(p, .03, .15)), up = ease(seg(p, .33, .43));
    copy.style.opacity = 1 - out; copy.style.transform = `translateX(${-out * 60}px)`; copy.style.visibility = out >= 1 ? 'hidden' : '';
    belt.style.opacity = 1 - out; belt.style.transform = `translateY(${out * 90}px)`; belt.style.visibility = copy.style.visibility;
    // the logo behind the receipt: it rolls away here and comes back as the visitor's own pie
    const S = sun.clientWidth, sx = from.x + (printer.offsetWidth - S) / 2, roll = ease(seg(p, .02, .2));
    sun.style.transform = `translate(${sx + roll * (W + 20 - sx)}px,${tall ? from.y + 40 : (H - S) / 2 - (1 - roll) * 60}px) rotate(${roll * 200}deg)`;
    sun.style.visibility = roll >= 1 ? 'hidden' : '';
    $('slot').style.opacity = 1 - seg(p, .02, .08);
    printer.style.transform = `translate(${lerp(from.x, to.x, m)}px,${lerp(from.y, to.y, m) - up * H * 1.25}px) rotate(${lerp(from.r, to.r, m)}deg) scale(${lerp(from.s, to.s, m)})`;
    printer.style.visibility = up >= 1 ? 'hidden' : '';
    printer.style.setProperty('--cut', seg(p, .16, .24));
    // the jars open like an iris from the middle jar
    const iris = ease(seg(p, .29, .4)), leave = seg(p, .53, .59);
    jars.style.visibility = iris > 0 && leave < 1 ? 'visible' : 'hidden';
    jars.style.clipPath = iris < 1 ? `circle(${iris * Math.hypot(W, H)}px at ${mouth.x}px ${mouth.floor}px)` : '';
    jars.style.opacity = 1 - leave; plate.style.transform = `scale(${1.08 - .08 * seg(p, .29, .55)})`;
    jars.classList.toggle('full', p > .43);
    // paper, then deep green while money moves, then paper again
    const dark = Math.min(ease(seg(p, .29, .4)), 1 - ease(seg(p, .76, .84)));
    stage.style.backgroundColor = `rgb(${PAPER.map((c, i) => Math.round(lerp(c, DEEP[i], dark))).join()})`;
    stage.classList.toggle('dark', dark > .5);
    // approve
    const hs = ease(seg(p, .56, .64)), gone = ease(seg(p, .76, .82));
    handset.style.transform = `translate(-50%,-50%) translateY(${(1 - hs) * H * .9 - gone * H * .9}px) rotate(${(1 - hs) * 8 - gone * 6}deg)`;
    handset.style.visibility = hs > 0 && gone < 1 ? 'visible' : 'hidden';
    const tap = seg(p, .66, .72); approve.style.setProperty('--k', tap); approve.classList.toggle('ok', tap >= 1);
    approve.lastElementChild.textContent = tap >= 1 ? '✓ Bought' : 'Approve buy';
    // the pie
    const pie = ease(seg(p, .82, .91));
    folio.style.visibility = pie > 0 ? 'visible' : 'hidden'; folio.style.opacity = seg(p, .82, .87);
    folio.style.setProperty('--turn', `${(1 - pie) * -200}deg`); folio.style.setProperty('--pop', ease(seg(p, .9, .95)));
    // captions and the step rail
    [[.12, .27], [.41, .54], [.61, .76], [.84, 2]].forEach(([a, b], i) => say[i].classList.toggle('on', p >= a && p < b));
    const at = p < .1 ? -1 : p < .3 ? 0 : p < .57 ? 1 : p < .79 ? 2 : 3;
    rail.forEach((b, i) => { if (i === at) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
    $('rail').classList.toggle('on', at >= 0);
    fly(p);
  }
  const jump = (i) => { const r = run.getBoundingClientRect(); scrollTo({ top: scrollY + r.top + STOPS[i] * (r.height - H), behavior: 'smooth' }); };
  $('rail').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) jump(Number(b.dataset.step)); });
  $('howlink').addEventListener('click', (e) => { e.preventDefault(); jump(0); });
  const tick = () => { if (!ticking) { ticking = true; requestAnimationFrame(() => { ticking = false; frame(); }); } };
  addEventListener('scroll', tick, { passive: true });
  let lastW = 0; // phones fire resize when the address bar hides: only the width matters there
  addEventListener('resize', () => { if (tall && innerWidth === lastW) return; lastW = innerWidth; layout(); });
  lastW = innerWidth;
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(layout);
  layout();
  paper.animate([{ transform: 'translateY(-62%)' }, { transform: 'none' }], { duration: 800, easing: 'steps(18)' });
  $('goods').animate([{ transform: 'translateX(220px)' }, { transform: 'none' }], { duration: 1100, easing: 'cubic-bezier(.2,.8,.2,1)' });

  // ---------- the opened phone: each layer slides from its closed place to its open one ----------
  const inside = $('inside'), opened = $('opened'), rig = $('rig'), list = $('makers');
  const nums = (t) => t.split(',').map(Number), RW = 2322, RH = 1325, CX = (RW - 485) / 2;
  const layers = [...rig.children].map((el) => ({ el, c: nums(el.dataset.c), e: nums(el.dataset.e) }));
  const makers = [...list.children].map((el) => ({ el, at: nums(el.dataset.at), up: el.classList.contains('up') }));
  const NSV = 'http://www.w3.org/2000/svg', leads = document.createElementNS(NSV, 'svg');
  leads.setAttribute('class', 'leads'); leads.setAttribute('aria-hidden', 'true');
  leads.innerHTML = makers.map((m) => `<g class="${m.el.className}"><path class="halo"/><path/><circle r="5"/></g>`).join('');
  makers.forEach((m, i) => { const g = leads.children[i]; m.lines = g.querySelectorAll('path'); m.dot = g.querySelector('circle'); m.g = g; });
  rig.after(leads);
  let on = false, S = 0, ox = 0, oy = 0, pan = false, areaW = 0, areaH = 0;
  function fit() {
    const box = rig.parentNode; pan = matchMedia('(max-width: 1100px)').matches;
    // too short for the pinned stage (a phone on its side): show the still version
    on = innerHeight >= (pan ? 480 : 600); inside.classList.toggle('live', on);
    if (!on) { rig.style.cssText = ''; layers.forEach((L) => { L.el.style.transform = L.el.style.clipPath = ''; }); makers.forEach((m) => { m.el.style.cssText = ''; }); return; }
    areaW = box.clientWidth; areaH = box.clientHeight;
    S = pan ? (areaH - 146) / RH : Math.min(areaW / RW, (areaH - 192) / RH);
    rig.style.width = RW * S + 'px'; rig.style.height = RH * S + 'px';
    ox = pan ? 0 : (areaW - RW * S) / 2; oy = pan ? 8 : 66 + (areaH - 192 - RH * S) / 2;
    leads.setAttribute('viewBox', `0 0 ${areaW} ${areaH}`);
    makers.forEach((m) => {
      const x = ox + m.at[0] * S;
      if (pan) { m.el.style.left = ''; m.el.style.right = ''; m.el.style.top = areaH - 126 + 'px'; return; }
      m.el.style.top = m.up ? oy - 62 + 'px' : oy + RH * S + 14 + 'px';
      if (m.el.classList.contains('l')) { m.el.style.left = 'auto'; m.el.style.right = areaW - x + 12 + 'px'; } else { m.el.style.right = 'auto'; m.el.style.left = x + 12 + 'px'; }
    });
  }
  function openUp() {
    if (!on) return;
    const r = inside.getBoundingClientRect(), p = cl(-r.top / Math.max(1, r.height - opened.clientHeight));
    const end = pan ? .3 : .52;
    // on a phone the camera walks along the parts, one company at a time
    const n = makers.length, walk = cl((p - end) / (.97 - end)) * (n - 1), at = Math.floor(walk), hold = ease(cl((walk - at - .3) / .4));
    const spot = (i) => cl(areaW / 2 - makers[Math.min(n - 1, i)].at[0] * S, areaW - RW * S - 20, 20);
    const camX = pan ? lerp(areaW / 2 - RW * S / 2, lerp(spot(at), spot(at + 1), hold), ease(seg(p, .06, end))) : ox;
    rig.style.transform = `translate(${camX.toFixed(1)}px,${oy.toFixed(1)}px)`;
    layers.forEach((L, i) => {
      const k = ease(seg(p, .06 + (4 - i) * .025, end - i * .02));
      L.el.style.transform = `translate(${((L.c[0] + CX - L.e[0]) * (1 - k) * S).toFixed(1)}px,${((L.c[1] - L.e[1]) * (1 - k) * S).toFixed(1)}px)`;
      if (i === 3) L.el.style.clipPath = `inset(0 ${(13 * (1 - seg(k, 0, .35))).toFixed(1)}% 0 0)`; // the display's connectors stay tucked in while it's closed
    });
    const now = Math.round(at + hold);
    makers.forEach((m, i) => {
      const k = pan ? (i === now && p > end - .04 ? 1 : 0) : seg(p, end - .06 + i * .035, end + .02 + i * .035);
      const x = camX + m.at[0] * S, y = oy + m.at[1] * S, y1 = pan ? oy + RH * S + 14 : m.up ? oy - 60 : oy + RH * S + 56;
      m.el.style.transform = pan ? `translateX(${cl(x - areaW / 2, 100 - areaW / 2, areaW / 2 - 100).toFixed(1)}px)` : '';
      m.el.style.opacity = k; m.g.style.opacity = k;
      m.lines.forEach((l) => l.setAttribute('d', `M${x.toFixed(1)},${y.toFixed(1)}V${lerp(y, y1, ease(k)).toFixed(1)}`));
      m.dot.setAttribute('cx', x.toFixed(1)); m.dot.setAttribute('cy', y.toFixed(1));
    });
  }
  let due = false;
  const ask = () => { if (!due) { due = true; requestAnimationFrame(() => { due = false; openUp(); }); } };
  addEventListener('scroll', ask, { passive: true });
  new ResizeObserver(() => { fit(); ask(); }).observe(rig.parentNode);
})();
