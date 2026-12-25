// Swaps the dated price snapshot for live prices. If the call fails the page keeps the snapshot and its date.
(async () => {
  const usd = (n) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const pct = (n) => { const s = Math.abs(n).toFixed(2); return `${s === '0.00' ? '' : n > 0 ? '+' : '−'}${s}%`; };
  try {
    const r = await fetch('/api/prices');
    if (!r.ok) return;
    const { at, prices } = await r.json();
    let all = true;
    document.querySelectorAll('[data-px]').forEach((td) => {
      const p = prices[td.dataset.px], chg = td.querySelector('.chg');
      if (!p) { all = false; return; }
      td.querySelector('b').textContent = usd(p.price);
      chg.textContent = p.change == null ? '–' : pct(p.change);
      chg.className = `chg${p.change == null ? '' : p.change < 0 ? ' down' : ' up'}`;
    });
    document.querySelectorAll('[data-gap]').forEach((td) => {
      const p = prices[td.dataset.gap];
      if (p) td.textContent = p.share ? pct((p.price / p.share - 1) * 100) : '–';
    });
    const t = new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (all) document.querySelectorAll('[data-px-note]').forEach((n) => { n.textContent = `Live prices, updated ${t}.`; });
  } catch { /* keep the snapshot */ }
})();
