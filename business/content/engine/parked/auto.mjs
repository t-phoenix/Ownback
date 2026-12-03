// Automated mode: one cycle = pick (or write) a brief → make the Short → upload it Private → log it.
// Private uploads are the review queue: you watch each one in YouTube Studio and make it public or delete it.
// Usage: node auto.mjs [--no-upload]        Scheduled by launchd (see README).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, CFG, readJson, writeJson, claude } from './lib.mjs';

const LOCK = path.join(ROOT, 'out', 'auto.lock');
const LOG = path.join(ROOT, '..', 'log.md');
const today = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD on this Mac's clock, not UTC
const say = m => console.log(`[${new Date().toISOString().slice(0, 16)}] ${m}`);
const notify = m => spawnSync('osascript', ['-e', `display notification ${JSON.stringify(m)} with title "Ownback content"`]);

function main() {
fs.mkdirSync(path.dirname(LOCK), { recursive: true });
if (fs.existsSync(LOCK) && Date.now() - fs.statSync(LOCK).mtimeMs < 3 * 3600e3) { say('another run is in progress; skipping'); process.exit(0); }
fs.writeFileSync(LOCK, String(process.pid));

try {
  // the weekly ceiling (PLAYBOOK cadence): count uploads in the last 7 days
  const outs = fs.readdirSync(path.join(ROOT, 'out')).map(s => path.join(ROOT, 'out', s, 'youtube.json')).filter(f => fs.existsSync(f));
  const week = outs.filter(f => Date.now() - Date.parse(readJson(f).at) < 7 * 864e5).length;
  if (week >= CFG.auto.maxPerWeek) { say(`${week} uploads this week; the ceiling is ${CFG.auto.maxPerWeek}. Nothing to do.`); process.exit(0); }

  const brief = nextBrief() || newBrief();
  say(`making ${brief}`);
  const slug = readJson(brief).slug;
  const make = spawnSync('node', [path.join(ROOT, 'make.mjs'), brief], { stdio: 'inherit', cwd: ROOT });
  if (make.status !== 0) throw new Error(`make failed for ${slug}; see the log above`);

  const out = path.join(ROOT, 'out', slug);
  const w = readJson(path.join(out, 'write.json'));
  const flag = w.critic.belowBar ? ' (critic: below bar)' : '';
  if (process.argv.includes('--no-upload')) { say(`made ${slug}${flag}; upload skipped`); notify(`Made "${w.title}"${flag}. Not uploaded.`); process.exit(0); }
  const up = spawnSync('node', [path.join(ROOT, 'youtube.mjs'), 'upload', out], { stdio: 'inherit', cwd: ROOT });
  if (up.status !== 0) throw new Error(`upload failed for ${slug}`);
  const yt = readJson(path.join(out, 'youtube.json'));
  logRow(slug, readJson(brief).series, w, yt.url, flag);
  say(`uploaded Private: ${yt.url}`);
  notify(`New Short to review${flag}: ${w.title}`);
} catch (e) {
  say(`FAILED: ${e.message}`);
  notify(`Run failed: ${e.message.slice(0, 120)}`);
  process.exitCode = 1;
} finally {
  fs.rmSync(LOCK, { force: true });
}
}

/** The first brief with no finished video yet (briefs are made in name order). */
function nextBrief() {
  const dir = path.join(ROOT, 'briefs');
  return fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort().map(f => path.join(dir, f))
    .find(f => !fs.existsSync(path.join(ROOT, 'out', readJson(f).slug, 'package.json'))) || null;
}

const BRIEF_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['slug', 'series', 'pillar', 'topic', 'keyword', 'angle', 'kind', 'symbol', 'name', 'perWeekUsd', 'start', 'purchases', 'screenNote', 'note'],
  properties: {
    slug: { type: 'string', pattern: '^[a-z0-9-]{3,48}$' }, series: { type: 'string', enum: ['Who Did You Pay?', 'Spent vs. Owned', 'Money Myths', 'Compounding, Shown'] },
    pillar: { type: 'string' }, topic: { type: 'string' }, keyword: { type: 'string' }, angle: { type: 'string' },
    kind: { type: 'string', enum: ['regularBuys', 'spentVsOwned'] }, symbol: { type: 'string', pattern: '^[A-Z]{1,5}$' }, name: { type: 'string' },
    perWeekUsd: { type: 'number' }, start: { type: 'string', pattern: '^20[0-2][0-9]-(0[1-9]|1[0-2])$' },
    purchases: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['date', 'item', 'usd'], properties: { date: { type: 'string', pattern: '^20[0-2][0-9]-(0[1-9]|1[0-2])$' }, item: { type: 'string' }, usd: { type: 'number' } } } },
    screenNote: { type: 'string' }, note: { type: 'string' },
  },
};

/** One Sonnet call writes a new brief in a shape the engine can compute (PIPELINE §4, until Phase C's idea bank exists). */
function newBrief() {
  const done = fs.readdirSync(path.join(ROOT, 'briefs')).map(f => readJson(path.join(ROOT, 'briefs', f))).map(b => `${b.series}: ${b.topic}`);
  const r = claude({
    model: CFG.models.write, schema: BRIEF_SCHEMA,
    system: 'You plan Shorts for @ownbacktech, a money-literacy channel for 18-35 year olds who spend daily and have never bought a share. Education, never advice. Ideas must be concrete, relatable and honest.',
    prompt: `Write the brief for the next Short. It must be different in topic and angle from all of these:\n${done.map(x => '- ' + x).join('\n')}

The engine can compute exactly two kinds:
- regularBuys: a fixed amount set aside every week, invested once a month (52 weeks / 12) at that month's closing price, split-adjusted, into one US-listed fund or stock (symbol), from "start" (YYYY-MM, at least 5 years ago) to now. Fill perWeekUsd (1-50) and start; purchases = [].
- spentVsOwned: 4-10 real purchases from one company (US launch prices, month bought) against owning its stock. Fill purchases; perWeekUsd = 0 and start = the first purchase month.
Rules: no Apple or AAPL (it carries our intro and demo videos). Prefer broad index funds or companies young people pay every day. Never pick a stock as a tip; the point is the habit or the spending, not the company. screenNote is the method in at most 70 characters, shown on screen. note is the full method for the description (prices, timing, dividends left out, no fees or taxes). keyword is the search phrase to say aloud in the first 2 lines. name is the fund or company name.`,
  });
  const b = r.data;
  const brief = { slug: b.slug, series: b.series, pillar: b.pillar, topic: b.topic, keyword: b.keyword, angle: b.angle, lengthS: [35, 50],
    data: b.kind === 'regularBuys'
      ? { kind: 'regularBuys', symbol: b.symbol, fund: b.name, perWeekUsd: b.perWeekUsd, start: b.start, screenNote: b.screenNote, note: b.note }
      : { kind: 'spentVsOwned', symbol: b.symbol, company: b.name, purchases: b.purchases, screenNote: b.screenNote, note: b.note } };
  if (/apple|aapl/i.test(JSON.stringify(brief))) throw new Error('the new brief broke the no-Apple rule (D18)');
  const f = path.join(ROOT, 'briefs', `${today()}-${b.slug}.json`);
  writeJson(f, brief);
  say(`new brief: ${path.basename(f)} (${r.tokens} tokens)`);
  return f;
}

function logRow(slug, series, w, url, flag) {
  const rows = fs.readFileSync(LOG, 'utf8').split('<!-- Example')[0].match(/^\| \d{3} \|/gm) || []; // not the example row
  const n = String(rows.length + 1).padStart(3, '0');
  const ask = w.lines.find(l => l.template === 'questionCard')?.text || '';
  const row = `| ${n} | ${today()} | ${series} | "${w.title.replace(/\|/g, '/')}" | YT | "${ask.replace(/\|/g, '/')}" | uploaded Private, awaiting review${flag} | — |`;
  const f = readJson(path.join(ROOT, 'out', slug, 'factcheck.json'));
  const sources = `\nSources for ${n} (${url}):\n` + f.claims.map(c => `- ${c.verdict}: ${c.claim} — ${c.source}`).join('\n') + '\n';
  const text = fs.readFileSync(LOG, 'utf8').replace(/\n<!-- Example:/, m => `${row}\n${sources}${m}`); // a function, so "$2.32" stays text
  fs.writeFileSync(LOG, text);
}

main(); // last, so every definition above is loaded first
