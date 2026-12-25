// Shared by the what-if page in the browser and by pages/build.mjs, so the page's numbers and the calculator agree.
// Illustration only: one buy at each year-end close, split-adjusted, no dividends, no fees.
export function grow(brand, perYear, from, to = 2025) {
  let shares = 0, spent = 0;
  for (let y = from; y <= to; y++) {
    const px = brand.dec[y];
    if (!px) continue;
    shares += perYear / px;
    spent += perYear;
  }
  const value = shares * brand.latest;
  return { spent, value, multiple: spent ? value / spent : 0 };
}

export const usd = (n) => '$' + Math.round(n).toLocaleString('en-US');

// Month by month, for the home page race. closes starts at December 2014; `from` is the index of the first buy.
// Each row is what the pot is worth at that close and what has gone in so far.
export function ride(closes, amount, from, once = false) {
  let units = 0, paid = 0;
  return closes.slice(from).map((c, i) => {
    if (!once || !i) { units += amount / c; paid += amount; }
    return { value: units * c, paid };
  });
}
// The deepest fall from a high, on month-end closes: 0.35 means it was once 35% below its best.
export function worstFall(closes, from) {
  let high = 0, fall = 0;
  for (const c of closes.slice(from)) { high = Math.max(high, c); fall = Math.max(fall, 1 - c / high); }
  return fall;
}
