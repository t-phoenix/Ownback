// The what-if calculator. The page ships with Apple's numbers already filled in; this only recalculates.
import { grow, usd } from './whatif-math.js';

const data = JSON.parse(document.getElementById('prices').textContent);
const form = document.getElementById('calc');
const $ = (id) => document.getElementById(id);

function run() {
  const brand = data.brands[form.brand.value];
  const perYear = Math.min(1e7, Math.max(0, Number(form.spend.value) || 0));
  const from = Number(form.from.value);
  const all = grow(brand, perYear, from), five = grow(brand, perYear * 0.05, from);
  const years = 2026 - from;
  $('w-spent').textContent = usd(all.spent);
  $('w-worth').textContent = usd(all.value);
  $('w-mult').textContent = all.multiple.toFixed(1) + '×';
  $('w-line').textContent = `${usd(perYear)} a year on ${brand.spendOn}, ${years} ${years === 1 ? 'year' : 'years'}. Bought as ${brand.ticker} instead, it would be worth ${usd(all.value)} at the ${data.latestLabel} close.`;
  $('w-five').textContent = `Just 5% of it, the Ownback default, is ${usd(five.spent)} set aside, worth ${usd(five.value)} today.`;
  $('w-ticker').textContent = brand.ticker;
  const text = `I spent ${usd(all.spent)} on ${brand.name} since ${from}. As ${brand.ticker} stock it'd be ${usd(all.value)} now. What's yours?`;
  $('w-share').href = 'https://x.com/intent/post?text=' + encodeURIComponent(text) + '&url=' + encodeURIComponent('https://www.ownback.tech/what-if');
}

form.addEventListener('input', run);
form.addEventListener('submit', (e) => e.preventDefault());
run();
