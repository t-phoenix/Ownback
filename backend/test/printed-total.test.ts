/** Free totals for the To read list: better no amount than a wrong one. */
import { expect, it } from 'vitest';
import { printedTotal } from '../src/lib/gmail/facts.js';

it('finds the total next to its label', () => {
  const yes: [string, string][] = [['Subtotal ₹900.00\nDelivery ₹50\nGrand Total: ₹1,14,950.50', 'INR 114950.50'], ['Order total\nRs. 640', 'INR 640.00'], ['Total $14.99', 'USD 14.99'], ['Amount paid - US$20.00', 'USD 20.00'], ['Total 1.234,50 EUR', 'EUR 1234.50'], ['Total savings ₹200\nTotal ₹800', 'INR 800.00'], ['Total ₹800\nTotal: ₹800.00', 'INR 800.00']];
  for (const [t, want] of yes) { const r = printedTotal(t); expect(r && `${r.currency} ${r.total}`, t).toBe(want); }
});
it('says nothing when unsure', () => {
  for (const t of ['Subtotal ₹900', 'Sub total ₹900', 'Total 3 items', 'Total ₹1,600 ₹1,400', 'Total ₹800\nTotal ₹900', 'Total 500', 'Total CA$20', 'You saved ₹300', 'Total ₹0.00', '']) expect(printedTotal(t), t).toBeNull();
});
