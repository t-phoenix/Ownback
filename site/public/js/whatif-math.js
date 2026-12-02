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
