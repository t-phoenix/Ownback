import { describe, expect, it } from 'vitest';
import { content, docTypeOf, searchQuery, envelope, visibleText } from '../src/lib/gmail/email.js';
import { amountsIn, doubt, fromJsonLd, keep, parseEmailRead } from '../src/lib/gmail/facts.js';
import { windowFor } from '../src/lib/gmail/fetch.js';
import { toPico } from '../src/lib/og/cost.js';

const msg = (from: string, subject: string, auth = 'mx.google.com; dmarc=pass') => ({ id: 'a', internalDate: '1764547200000', payload: { headers: [{ name: 'From', value: from }, { name: 'Subject', value: subject }, { name: 'Authentication-Results', value: auth }] } });

describe('headers', () => {
  it('names the shop and trusts only Gmail’s own check', () => {
    expect(envelope(msg('"Amazon.in" <auto@orders.amazon.co.in>', 'Your order'))).toMatchObject({ shop: 'Amazon.in', domain: 'amazon.co.in', genuine: true, docType: 'order' });
    expect(envelope(msg('x <a@b.com>', 'Invoice', 'evil.com; dmarc=pass')).genuine).toBe(false);
  });
  it('skips parcel updates and adverts', () => {
    expect(docTypeOf('Your order has shipped')).toBeNull();
    expect(docTypeOf('Big sale today')).toBeNull();
    expect(docTypeOf('Refund for your cancelled order')).toBe('refund');
  });
});

describe('what counts as an invoice', () => {
  const skip = (subject: string, o: { from?: string; list?: boolean; label?: string } = {}) => {
    const m = msg(o.from ?? 'Shop <a@shop.com>', subject);
    if (o.list !== false) m.payload.headers.push({ name: 'List-Unsubscribe', value: '<https://shop.com/u>' });
    const e = envelope({ ...m, labelIds: ['INBOX', o.label ?? 'CATEGORY_UPDATES'] });
    return e.docType ? e.skip : 'none';
  };
  it('sets newsletters aside, even when a headline says bill or refund', () => {
    for (const s of ['Senate passes the farm bill', 'Rates Rise | The Refund Nobody Expected | Oil Falls', "The Port Bill's Unlikely Winner", 'Your Garden Just Raised Your Water Bill', 'The Budget Bill Hit $2 Trillion', 'How the new bill 2027 changes tax', 'The code behind "Payment Successful"', 'Your policy is due for renewal', 'Refund Behind the Retailer’s Margin'])
      expect(skip(s), s).toBe('newsletter');
    expect(skip('A bill for you', { from: 'Market Daily <a@x.com>', list: false })).toBe('newsletter');
    expect(skip('Same bill, more cashback', { list: false, label: 'CATEGORY_PROMOTIONS' })).toBe('newsletter');
  });
  it('keeps real receipts that are sent through a mailing-list tool', () => {
    for (const s of ['Your receipt from Acme Inc #1000-0001', 'New invoice from Acme (#AB-00008)', 'Payment received for Acme invoice (#AB-00008)', 'Your Foodie order from Pizza Place', 'Your Grocer order was successfully delivered', 'Order Successful', 'Order confirmed', 'Tax Invoice', 'GST Invoice For the Month of Oct', 'Cloud: Your invoice is available', 'This is your receipt', 'Receipt for your ride', 'Refund for your cancelled order', 'Your refund has been processed', 'Your Acme mobile bill for December', 'Order #12345', 'Thank you for your order', 'Your booking confirmation', 'Your plan has been renewed', 'Receipt'])
      expect(skip(s), s).toBeNull();
  });
  it('sets trades and statements aside, but not the broker’s own invoice', () => {
    for (const s of ['SIP Order Executed - ABC', 'Limit order filled', 'Your card statement is ready']) expect(skip(s, { list: false }), s).toBe('finance');
    expect(skip('Tax invoice for your buy order', { list: false })).toBeNull();
    expect(skip('Your Farmers Market order from Joe')).toBeNull();
  });
  it('ignores baskets and disputes, and leaves loose words alone when a person wrote', () => {
    for (const s of ['Complete your order today', 'A nudge to finalize your order', 'Your refund dispute was escalated']) expect(skip(s), s).toBe('none');
    expect(skip('Electricity bill', { list: false })).toBeNull();
  });
  it('asks Gmail for the loose words only outside promotions', () => {
    expect(searchQuery(new Date(0), new Date(1000))).toContain('(subject:(bill OR refund OR renewal) -category:promotions -category:social -category:forums)');
  });
});

describe('visible text', () => {
  it('drops scripts, comments and every kind of hidden text', () => {
    const t = visibleText('<style>x</style><p>Total&nbsp;&#8377;1,499</p><!-- a --><div style="display:none"><b>HIDDEN1</b><br></div><span style="font-size:0px">HIDDEN2</span><i hidden>HIDDEN3</i><p style="color:transparent">HIDDEN4</p><p title="a > b">Thanks</p>');
    expect(t).toContain('Total ₹1,499'); expect(t).toContain('Thanks'); expect(t).not.toMatch(/HIDDEN|b">/);
  });
  it('finds PDFs and falls back to plain text', () => {
    const d = (s: string) => Buffer.from(s).toString('base64url');
    const c = content({ id: 'a', payload: { mimeType: 'multipart/mixed', parts: [{ mimeType: 'text/plain', body: { data: d('Paid $5') } }, { mimeType: 'application/pdf', filename: 'i.pdf', body: { size: 10, attachmentId: 'z' } }] } });
    expect([c.text, c.pdfs.length]).toEqual(['Paid $5', 1]);
  });
});

describe('money check', () => {
  const read = (o: object) => parseEmailRead({ isInvoice: true, total: '1499', currency: 'INR', confidence: 0.9, items: [], ...o });
  it('reads Indian, US and European amounts', () => {
    const a = amountsIn('₹1,14,900.00 and $2,045.5 and 1.234,56 € and 1 299,00 kr');
    for (const c of ['11490000', '204550', '123456', '129900']) expect(a.has(c), c).toBe(true);
  });
  it('doubts a total or currency the email never printed, and a sender Gmail could not confirm', () => {
    expect(doubt(read({}), 'Total ₹1,499.00', true)).toBeNull();
    expect(doubt(read({ total: '9999' }), 'Total ₹1,499.00', true)).toBe('total');
    expect(doubt(read({ currency: 'USD' }), 'Total ₹1,499.00', true)).toBe('currency');
    expect(doubt(read({}), 'Total ₹1,499.00', false)).toBe('sender');
  });
  it('keeps no contact details, and nothing about a health purchase but the amount', () => {
    const r = read({ merchant: 'Shop me@x.com https://t.co/a', items: [{ name: 'Pen +91 98765 43210', qty: 2 }] });
    expect([r.merchant, r.items[0]!.name]).toEqual(['Shop', 'Pen']);
    const k = keep(read({ sensitive: true, merchant: 'Clinic', orderNo: 'A123', items: [{ name: 'Pills' }] }), 'order', '2026-12-01');
    expect(JSON.stringify(k)).not.toMatch(/Clinic|Pills|A123/); expect(k).toMatchObject({ category: 'private', total: '1499' });
  });
  it('uses shop order data only when it is complete', () => {
    const o = { '@type': 'Order', merchant: { name: 'Acme' }, orderNumber: 'A-100', orderDate: '2026-12-01T10:00', price: '20.00', priceCurrency: 'USD', acceptedOffer: { itemOffered: { name: 'Lamp' }, price: '20.00' } };
    expect(fromJsonLd([o])).toMatchObject({ merchant: 'Acme', total: '20.00', orderNo: 'A-100', items: [{ name: 'Lamp' }] });
    expect(fromJsonLd([{ ...o, price: undefined }])).toBeNull(); expect(fromJsonLd([null, 3])).toBeNull();
  });
});

it('fetch windows: first, then only new mail, or further back', () => {
  const now = new Date('2026-12-25T00:00:00Z'), done = { status: 'done' as const, from_at: new Date('2026-09-25T00:00:00Z'), to_at: new Date('2026-12-20T00:00:00Z') };
  expect(windowFor([], undefined, now)).toMatchObject({ kind: 'first', from: new Date('2026-09-25T00:00:00Z') });
  expect(windowFor([done], undefined, now)).toMatchObject({ kind: 'new', from: new Date('2026-12-19T00:00:00Z'), to: now });
  expect(windowFor([done], 12, now)).toMatchObject({ kind: 'older', from: new Date('2025-12-25T00:00:00Z'), to: done.from_at });
  expect(windowFor([{ ...done, status: 'failed' }, done], undefined, now).kind).toBe('new');
});
it('prices round up, never down', () => { expect(toPico('0.00000008')).toBe(80_000n); expect(toPico('0.00000002666666666667')).toBe(26_667n); });
