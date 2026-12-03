// Telegram: the daily pick (PIPELINE §7). Plain Bot API over HTTPS, polled; no server, no tokens.
//   node tg.mjs setup     after you message the bot once: saves your chat id (only that chat can pick)
//   node tg.mjs poll      handles taps, due reminders and due X/Instagram posts (launchd runs it every 5 minutes)
//   node tg.mjs queue <slug> [--at <ISO>]   cross-posts a Short that is already out
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, CFG, readJson, writeJson } from './lib.mjs';
import { upload } from './youtube.mjs';
import * as X from './x.mjs';
import * as IG from './ig.mjs';

// the other platforms post the same Short at the same slot; neither API can schedule, so poll() posts them when due
const SOCIAL = { x: { name: 'X', mod: X }, instagram: { name: 'Instagram', mod: IG } };
export const socialTargets = () => Object.keys(SOCIAL).filter(p => CFG.social?.[p] && SOCIAL[p].mod.connected());

const STATE = path.join(ROOT, 'out', 'tg.json');
export const state = () => ({ offset: 0, pending: {}, reminders: [], posts: [], ...(fs.existsSync(STATE) ? readJson(STATE) : {}) });
export const save = s => { fs.mkdirSync(path.dirname(STATE), { recursive: true }); writeJson(STATE, s); };

export async function api(method, params = {}, file = null) {
  const url = `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/${method}`;
  let body;
  if (file) {
    body = new FormData();
    for (const [k, v] of Object.entries(params)) body.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
    body.append(file.field, new Blob([fs.readFileSync(file.path)]), path.basename(file.path));
  }
  let r;
  for (let i = 1; ; i++) { // networks drop; a dropped connection gets 2 more tries
    try { r = await fetch(url, file ? { method: 'POST', body } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(params) }); break; }
    catch (e) { if (i === 3) throw e; await new Promise(ok => setTimeout(ok, 3000 * i)); }
  }
  const j = await r.json();
  if (!j.ok) throw new Error(`Telegram ${method}: ${j.description}`);
  return j.result;
}

export const say = (text, extra = {}) => api('sendMessage', { chat_id: state().chatId, text, disable_web_page_preview: true, ...extra });

/** The next best posting time (PIPELINE §8): the first researched hour at least minLeadMinutes away. */
export function nextSlot(slotsUtc, now = new Date(), leadMin = CFG.daily.minLeadMinutes) {
  const earliest = now.getTime() + leadMin * 60e3;
  for (let h = 0; h < 72; h++) {
    const t = new Date(now); t.setUTCMinutes(0, 0, 0); t.setUTCHours(t.getUTCHours() + h);
    if (t.getTime() >= earliest && slotsUtc.includes(t.getUTCHours())) return t;
  }
  return new Date(earliest);
}
const local = d => d.toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

async function pick(s, slug, cb) {
  const day = Object.keys(s.pending).find(d => s.pending[d].slugs.includes(slug));
  if (!day) return api('answerCallbackQuery', { callback_query_id: cb.id, text: 'That pick has expired.' });
  await api('answerCallbackQuery', { callback_query_id: cb.id, text: 'Uploading…' });
  const dir = path.join(ROOT, 'out', slug);
  const when = nextSlot(s.pending[day].slotsUtc);
  const yt = await upload(dir, false, when.toISOString());
  const w = readJson(path.join(dir, 'write.json'));
  // the ledger is what the uniqueness gate checks tomorrow
  const ledgerFile = path.join(ROOT, 'out', 'ledger.json');
  const ledger = fs.existsSync(ledgerFile) ? readJson(ledgerFile) : [];
  ledger.push({ date: new Date().toISOString(), slug, series: w.series, format: w.format, entities: w.entities, title: w.title, angle: w.angle, url: yt.url, publishAt: when.toISOString() });
  writeJson(ledgerFile, ledger);
  logRow(slug, w, yt.url, when);
  delete s.pending[day];
  const targets = socialTargets();
  for (const platform of targets) s.posts.push({ platform, slug, title: w.title, at: when.toISOString(), tries: 0 });
  save(s); // the queue must survive even if a message below fails
  const also = targets.length ? `\n${targets.map(p => SOCIAL[p].name).join(' and ')} post automatically then.` : '';
  if (yt.publishAt) await say(`✅ Scheduled: "${w.title}"\nGoes public ${local(when)}.${also}\n${yt.url}`);
  else {
    s.reminders.push({ at: when.toISOString(), text: `⏰ Best time to post is now.\nMake it public in YouTube Studio: ${yt.url}\n("${w.title}")` });
    await say(`✅ Uploaded Private: "${w.title}"\n${yt.url}\nBest time to post: ${local(when)}. I'll remind you then (YouTube keeps API uploads private until our API audit passes).${also}`);
  }
}

/** Posts the queued X/Instagram copies that are due. Each try is saved before it runs, so a crash never posts twice in a loop. */
async function runPosts(s) {
  for (const p of s.posts.filter(p => Date.parse(p.at) <= Date.now())) {
    const { name, mod } = SOCIAL[p.platform];
    p.tries++; save(s);
    try {
      const r = await mod.post(path.join(ROOT, 'out', p.slug));
      p.done = r.url;
      markPosted(p.slug, p.title, name, r.url);
      await say(`📣 Posted on ${name}: "${p.title}"\n${r.url}`);
    } catch (e) {
      if (p.tries >= 3) { p.failed = true; await say(`⚠️ ${name} post failed 3 times, giving up: "${p.title}"\n${e.message.slice(0, 300)}\nRetry by hand: node ${p.platform === 'x' ? 'x' : 'ig'}.mjs post out/${p.slug}`); }
      else p.at = new Date(Date.now() + 15 * 60e3).toISOString(); // try again in 15 minutes
      console.error(`${name}: ${e.message}`);
    }
    save(s);
  }
  s.posts = s.posts.filter(p => !p.done && !p.failed);
}

/** Records a cross-post in the ledger and in the Short's log row and sources line. */
export function markPosted(slug, title, name, url) {
  const ledgerFile = path.join(ROOT, 'out', 'ledger.json');
  if (fs.existsSync(ledgerFile)) {
    const ledger = readJson(ledgerFile), e = ledger.findLast(e => e.slug === slug);
    if (e) { (e.also ||= {})[name] = url; writeJson(ledgerFile, ledger); }
  }
  const LOG = path.join(ROOT, '..', 'log.md');
  const lines = fs.readFileSync(LOG, 'utf8').split('\n');
  const i = lines.findIndex(l => /^\| \d{3} \|/.test(l) && l.includes(`"${title.replace(/\|/g, '/')}"`));
  if (i < 0) return;
  const cells = lines[i].split(' | ');
  if (!cells[4].includes(name)) cells[4] += `, ${name}`;
  lines[i] = cells.join(' | ');
  const n = lines[i].slice(2, 5), j = lines.findIndex(l => l.startsWith(`Sources for ${n} (`));
  if (j > -1) lines[j] = lines[j].replace(/\):$/, `, ${name}: ${url}):`);
  fs.writeFileSync(LOG, lines.join('\n'));
}

/** A row in content/log.md with the fact sources under it (PLAYBOOK §8). */
export function logRow(slug, w, url, when) {
  const LOG = path.join(ROOT, '..', 'log.md');
  const text = fs.readFileSync(LOG, 'utf8');
  const n = String((text.split('<!-- Example')[0].match(/^\| \d{3} \|/gm) || []).length + 1).padStart(3, '0');
  const ask = w.lines.find(l => l.template === 'questionCard')?.text || '';
  const f = readJson(path.join(ROOT, 'out', slug, 'factcheck.json'));
  const row = `| ${n} | ${new Date().toLocaleDateString('en-CA')} | ${w.series} | "${w.title.replace(/\|/g, '/')}" | YT | "${ask.replace(/\|/g, '/')}" | picked in Telegram; uploaded Private, post at ${when.toISOString().slice(0, 16)}Z | — |`;
  const sources = `\nSources for ${n} (${url}):\n` + f.claims.map(c => `- ${c.verdict}: ${c.claim} — ${c.source}`).join('\n') + '\n';
  fs.writeFileSync(LOG, text.replace(/\n<!-- Example:/, m => `${row}\n${sources}${m}`)); // a function, so "$2.32" stays text, not a group reference
}

async function poll() {
  const s = state();
  if (!s.chatId) return console.log('no chat yet: message the bot, then run  node tg.mjs setup');
  for (const u of await api('getUpdates', { offset: s.offset, timeout: 0, allowed_updates: ['callback_query', 'message'] })) {
    s.offset = u.update_id + 1;
    const cb = u.callback_query;
    if (!cb || cb.message?.chat?.id !== s.chatId) continue; // only our chat can pick
    try {
      if (cb.data.startsWith('p:')) await pick(s, cb.data.slice(2), cb);
      else if (cb.data.startsWith('x:')) { delete s.pending[cb.data.slice(2)]; await api('answerCallbackQuery', { callback_query_id: cb.id, text: 'Skipped today.' }); await say('Skipped today. Nothing will be posted.'); }
    } catch (e) { await say(`⚠️ ${e.message.slice(0, 300)}`); }
    save(s);
  }
  const due = s.reminders.filter(r => Date.parse(r.at) <= Date.now());
  for (const r of due) await say(r.text);
  s.reminders = s.reminders.filter(r => Date.parse(r.at) > Date.now());
  save(s);
  await runPosts(s);
  save(s);
}

async function setup() {
  const ups = await api('getUpdates', { timeout: 0 });
  const chat = ups.map(u => u.message?.chat).filter(Boolean).at(-1);
  if (!chat) return console.log('No message yet. Open the bot in Telegram, send it "hi", then run this again.');
  const s = state(); s.chatId = chat.id; s.offset = ups.at(-1).update_id + 1; save(s);
  await say('Connected. Every morning I will send up to 3 Shorts here; tap the one to post.');
  console.log(`Saved chat ${chat.type} (${chat.first_name || chat.title || ''}).`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const cmd = process.argv[2];
  if (cmd === 'setup') await setup();
  else if (cmd === 'poll') await poll();
  else if (cmd === 'queue' && process.argv[3]) { // cross-post a Short that is already on YouTube: node tg.mjs queue <slug> [--at <ISO>]
    const slug = process.argv[3], i = process.argv.indexOf('--at'), at = i > -1 ? new Date(process.argv[i + 1]) : new Date();
    const w = readJson(path.join(ROOT, 'out', slug, 'write.json')), st = state(), targets = socialTargets();
    for (const platform of targets) st.posts.push({ platform, slug, title: w.title, at: at.toISOString(), tries: 0 });
    save(st);
    console.log(targets.length ? `Queued for ${targets.join(' and ')} at ${at.toISOString()}; the next poll posts it.` : 'Nothing queued: connect X (node x.mjs auth) or Instagram (node ig.mjs auth) first.');
  }
  else console.log('usage: node tg.mjs setup | poll | queue <slug> [--at <ISO time>]');
}
