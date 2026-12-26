/** Pure email handling: who sent it, what kind it is, and the visible text. Everything here stays in memory. */
import type { Header, Message, Part } from './google.js';

export type DocType = 'invoice' | 'receipt' | 'order' | 'refund' | 'bill' | 'renewal';
const WORDS: [DocType, RegExp][] = [
  ['refund', /\brefund(ed|s)?\b|credit note/i],
  ['renewal', /\brenew(al|s|ed)?\b|subscription (payment|confirm|receipt)|free trial/i],
  ['invoice', /\binvoice\b|\btax invoice\b|\be-?invoice\b|\bfactura\b|\brechnung\b|\bfacture\b/i],
  ['receipt', /\breceipt\b|payment (received|successful|confirm)|you paid|thanks for (your payment|paying)/i],
  ['bill', /\bbill\b|\bstatement\b|amount due|payment due/i],
  ['order', /\border\b|\bpurchase\b|\bbooking\b|\bitinerary\b|\bticket(s)?\b/i],
];
const NOISE = /\b(shipped|dispatched|out for delivery|arriving|has been delivered|was delivered|rate your|review your|how was|feedback|abandoned|left (something )?in your (cart|bag)|cancel(l)?ed)\b/i;
/** Never a purchase, whatever other word is in the subject. */
const NUDGE = /\b(complete|finish|finali[sz]e) your (order|purchase|booking|payment)\b|\bin your (cart|bag)\b|\bdispute\b/i;
/** Investments and account statements: money, but not something bought. */
const FINANCE = /\bsip (order|purchase|instal\w*)\b|\b(buy|sell|limit|gtt|stop[- ]loss) order\b|\border (executed|filled)\b|\btrade (executed|confirm\w*)\b|\bcontract note\b|\bstatement\b/i;
/**
 * What a mailing-list email must say to count. News headlines use "bill" and "refund" too ("Congress passes the chip bill"),
 * so a single word isn't enough; many real receipts are sent through mailing-list tools, so they can't just be dropped either.
 */
const CLEAR = new RegExp([
  String.raw`\b(invoice|receipt|order|booking|bill|payment)\s*(no\.?|number|id)?\s*[:(#-]*\s*(?=[\w/-]*\d)[\w/-]{5,}`, // carries its number
  String.raw`\b(your|new|tax|gst|this is your|e-?)\s?(invoice|receipt)\b`, String.raw`\b(invoice|receipt) (from|for|of|is)\b`, String.raw`^\W*(invoice|receipt|refund)\W*$`,
  String.raw`\byour [^|]{0,40}\border (from|with|is|has|was|of|for|confirm\w*)\b`, String.raw`\border (confirm\w*|placed|successful|received)\b`,
  String.raw`\b(booking|reservation) confirm\w*`, String.raw`\byour (e-?ticket|itinerary)\b`,
  String.raw`^\W*(your )?payment (received|successful|confirm\w*|of|to)\b`, String.raw`\byou paid\b`, String.raw`\bthank(s| you) for (your )?(order|payment|purchase|paying|shopping)`,
  String.raw`\byour [^|]{0,20}\brefund (of|for|is|has|was)\b`, String.raw`\brefund (for your|issued|processed|initiated|credited|successful)\b`,
  String.raw`\byour (\S+ ){0,3}bill (is|for|of|dated|has)\b`, String.raw`\bsubscription (payment|confirm\w*|receipt|renewed)\b`, String.raw`\b(has been|was) renewed\b`,
].join('|'), 'i');
const BULK_LABEL = new Set(['CATEGORY_PROMOTIONS', 'CATEGORY_SOCIAL', 'CATEGORY_FORUMS']);
const NEWS_NAME = /newsletter|digest|\b(daily|weekly|brief|news)\b/i;

/** What Gmail is asked for. Free: only headers are read for the matches. */
export function searchQuery(from: Date, to: Date): string {
  const s = (d: Date) => Math.floor(d.getTime() / 1000);
  return `(category:purchases OR subject:(invoice OR receipt OR "order confirmation" OR "your order" OR "payment received" OR "payment successful") OR (subject:(bill OR refund OR renewal) -category:promotions -category:social -category:forums)) after:${s(from)} before:${s(to)}`;
}
/** null: not a document about money (parcel updates, review requests). The subject is only looked at here and never kept. */
export function docTypeOf(subject: string): DocType | null {
  if (NUDGE.test(subject)) return null;
  const hit = WORDS.find(([, re]) => re.test(subject))?.[0] ?? null;
  return NOISE.test(subject) && hit !== 'refund' && hit !== 'invoice' && hit !== 'receipt' ? null : hit;
}

const header = (h: Header[] | undefined, name: string) => h?.filter((x) => x.name.toLowerCase() === name).map((x) => x.value) ?? [];
const TWO_PART = /\.(co|com|net|org|gov|ac|edu)\.[a-z]{2}$/;
export type Envelope = { shop: string | null; domain: string | null; genuine: boolean; docType: DocType | null; /** Why it's probably not an invoice; it waits under "Filtered out". */ skip: 'newsletter' | 'finance' | null; sentAt: Date };
export function envelope(m: Message): Envelope {
  const h = m.payload?.headers;
  const from = header(h, 'from')[0] ?? '';
  const host = from.match(/@([a-z0-9.-]+\.[a-z]{2,})>?\s*$/i)?.[1]?.toLowerCase() ?? null;
  const domain = host ? host.split('.').slice(TWO_PART.test(host) ? -3 : -2).join('.') : null;
  const name = from.includes('<') ? from.slice(0, from.lastIndexOf('<')).replace(/^\s*"?|"?\s*$/g, '').trim() : '';
  // Only Gmail's own verdict counts; a sender can write any other Authentication-Results line.
  const auth = header(h, 'authentication-results').find((v) => /^\s*mx\.google\.com\s*;/i.test(v)) ?? '';
  const subject = header(h, 'subject')[0] ?? '', docType = docTypeOf(subject);
  const bulk = header(h, 'list-unsubscribe').length > 0 || header(h, 'list-id').length > 0 || /bulk|list/i.test(header(h, 'precedence')[0] ?? '') || !!m.labelIds?.some((l) => BULK_LABEL.has(l)) || NEWS_NAME.test(name);
  return {
    shop: name && !name.includes('@') ? name.slice(0, 80) : domain, domain, genuine: /\bdmarc=pass\b/i.test(auth),
    docType, skip: !docType ? null : docType !== 'invoice' && docType !== 'receipt' && FINANCE.test(subject) ? 'finance' : bulk && !CLEAR.test(subject) ? 'newsletter' : null,
    sentAt: new Date(Number(m.internalDate ?? 0)),
  };
}

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', euro: '€', pound: '£', yen: '¥', cent: '¢', ndash: '-', mdash: '-', rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', times: 'x', copy: '', reg: '', trade: '', zwnj: '', zwj: '', shy: '' };
const decode = (s: string) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (all, e: string) => {
  if (e[0] !== '#') return ENT[e.toLowerCase()] ?? all;
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
});
const VOID = /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr|!doctype)$/i;
const HIDDEN = /display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0(\.0+)?\s*(;|$|!)|font-size\s*:\s*[01](\.\d+)?(px|pt|em|%)?\s*(;|$|!)|max-height\s*:\s*0|mso-hide\s*:\s*all|(?<!-)color\s*:\s*transparent/i;

/** The text a person would see. Hidden text is dropped so an email can't whisper to the model. */
export function visibleText(html: string): string {
  const src = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|head|title|noscript|template)\b[\s\S]*?<\/\1\s*>/gi, ' ');
  let out = '', last = 0;
  const open: { tag: string; hidden: boolean }[] = [];
  const hidden = () => open.at(-1)?.hidden ?? false;
  for (const m of src.matchAll(/<(\/?)([a-z!][\w:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/gi)) {
    if (!hidden()) out += src.slice(last, m.index);
    last = m.index + m[0].length;
    const tag = m[2]!.toLowerCase(), attrs = m[3] ?? '';
    if (/^(br|p|div|tr|li|h\d|table|td|th)$/.test(tag)) out += /^t[dh]$/.test(tag) ? ' ' : '\n';
    if (VOID.test(tag)) continue;
    if (m[1]) { const i = open.map((o) => o.tag).lastIndexOf(tag); if (i >= 0) open.length = i; continue; }
    if (attrs.trimEnd().endsWith('/')) continue;
    const style = attrs.match(/style\s*=\s*("([^"]*)"|'([^']*)')/i);
    open.push({ tag, hidden: hidden() || HIDDEN.test(decode(style?.[2] ?? style?.[3] ?? '')) || /(^|\s)hidden(\s|=|$)/i.test(attrs.replace(/"[^"]*"|'[^']*'/g, '')) });
  }
  if (!hidden()) out += src.slice(last);
  return tidy(decode(out));
}
const tidy = (s: string) => s.replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff\u00ad\u{e0000}-\u{e007f}]/gu, '').replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{2,}/g, '\n').trim();

const flat = (p: Part | undefined): Part[] => (p ? [p, ...(p.parts ?? []).flatMap(flat)] : []);
const body = (p: Part) => Buffer.from(p.body?.data ?? '', 'base64url').toString('utf8');
export type Content = { text: string; jsonLd: unknown[]; pdfs: { data?: string; attachmentId?: string }[]; image: boolean };
export function content(m: Message): Content {
  const parts = flat(m.payload);
  const html = parts.filter((p) => p.mimeType === 'text/html' && !p.filename).map(body).join('\n').slice(0, 2_000_000);
  const plain = parts.filter((p) => p.mimeType === 'text/plain' && !p.filename).map(body).join('\n').slice(0, 500_000);
  const jsonLd = [...html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].flatMap((x) => { try { const v = JSON.parse(x[1]!) as unknown; return Array.isArray(v) ? v : [v]; } catch { return []; } });
  const files = parts.filter((p) => p.filename && (p.body?.size ?? 0) < 8_000_000);
  return {
    text: visibleText(html) || tidy(plain), jsonLd,
    pdfs: files.filter((p) => p.mimeType === 'application/pdf' || /\.pdf$/i.test(p.filename!)).slice(0, 3).map((p) => ({ data: p.body?.data, attachmentId: p.body?.attachmentId })),
    image: files.some((p) => p.mimeType?.startsWith('image/') && (p.body?.size ?? 0) > 40_000),
  };
}
