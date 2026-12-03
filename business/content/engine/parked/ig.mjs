// Instagram publishing (PIPELINE §8): Reels through the Instagram Graph API with Facebook Login for Business.
// That login is the one that can upload a local file (resumable upload); Instagram Login needs the video on a public URL.
// Needs: an Instagram Professional account (Creator or Business) linked to a Facebook Page, and a Meta app you are admin of.
//   node ig.mjs auth                    one time: you sign in with Facebook; the Page token (does not expire) goes to .secrets/
//   node ig.mjs me                      checks the connection and today's publishing quota
//   node ig.mjs post out/<slug> [--dry] posts the Short as a Reel with meta.ig.caption
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, CFG, readJson, writeJson, oauthCode, pkce } from './lib.mjs';

const V = CFG.instagram?.apiVersion || 'v25.0';
const GRAPH = `https://graph.facebook.com/${V}`;
const TOKEN_FILE = path.join(ROOT, '.secrets', 'instagram.json');
const REDIRECT = 'http://localhost:8766/'; // add exactly this under Facebook Login → Valid OAuth Redirect URIs
const SCOPES = 'instagram_basic,instagram_content_publish,pages_show_list,pages_read_engagement,business_management';
const need = k => process.env[k] || (() => { throw new Error(`${k} is missing in .env (see README § Instagram)`); })();

export const connected = () => fs.existsSync(TOKEN_FILE);

async function g(method, p, params = {}, tok) {
  const url = new URL(p.startsWith('http') ? p : GRAPH + p);
  const init = { method, headers: tok ? { authorization: `Bearer ${tok}` } : {} };
  if (method === 'GET') for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  else init.body = new URLSearchParams(params);
  const r = await fetch(url, init);
  const j = await r.json();
  if (!r.ok || j.error) throw new Error(`Instagram ${method} ${url.pathname}: ${j.error?.message || r.status}`);
  return j;
}

async function auth() {
  const id = need('META_APP_ID'), secret = need('META_APP_SECRET');
  const { state } = await pkce();
  const q = { client_id: id, redirect_uri: REDIRECT, state, response_type: 'code' };
  // Business-type apps sign in through a Login for Business configuration; other app types take plain scopes
  if (process.env.META_LOGIN_CONFIG_ID) q.config_id = process.env.META_LOGIN_CONFIG_ID; else q.scope = SCOPES;
  const code = await oauthCode(`https://www.facebook.com/${V}/dialog/oauth?` + new URLSearchParams(q), REDIRECT, state);
  const short = await g('GET', '/oauth/access_token', { client_id: id, client_secret: secret, redirect_uri: REDIRECT, code });
  const long = await g('GET', '/oauth/access_token', { grant_type: 'fb_exchange_token', client_id: id, client_secret: secret, fb_exchange_token: short.access_token });
  // a Page token taken from a long-lived user token does not expire
  const pages = (await g('GET', '/me/accounts', { fields: 'id,name,access_token,instagram_business_account{id,username}' }, long.access_token)).data || [];
  const want = CFG.instagram?.username?.replace(/^@/, '');
  const page = pages.find(p => p.instagram_business_account && (!want || p.instagram_business_account.username === want));
  if (!page) throw new Error(`no Facebook Page with ${want ? `@${want}` : 'an Instagram Professional account'} linked. Pages seen: ${pages.map(p => p.name).join(', ') || 'none'}. Link the account to a Page (Instagram app → Settings → Accounts Center or the Page settings), then run auth again`);
  fs.mkdirSync(path.dirname(TOKEN_FILE), { recursive: true, mode: 0o700 });
  fs.writeFileSync(TOKEN_FILE, JSON.stringify({ page_token: page.access_token, ig_user_id: page.instagram_business_account.id, username: page.instagram_business_account.username, page: page.name }), { mode: 0o600 });
  console.log(`Connected to Instagram as @${page.instagram_business_account.username} (through the Page "${page.name}").`);
}

const saved = () => { if (!connected()) throw new Error('Instagram is not connected yet: run  node ig.mjs auth'); return readJson(TOKEN_FILE); };

/** Reel captions: at most 2,200 characters and 30 hashtags. */
export function caption(meta) {
  const c = meta.ig?.caption?.trim();
  if (!c) throw new Error('meta.json has no ig.caption');
  if (c.length > 2200) throw new Error(`Instagram caption is ${c.length} characters; the limit is 2,200`);
  if ((c.match(/#\w+/g) || []).length > 30) throw new Error('Instagram caption has more than 30 hashtags');
  return c;
}

export async function post(dir, dry = false) {
  const meta = readJson(path.join(dir, 'meta.json'));
  const text = caption(meta), video = path.join(dir, 'video.mp4'), size = fs.statSync(video).size;
  console.log(`Instagram Reel caption:\n${text}\nVideo: ${(size / 1e6).toFixed(1)} MB\n`);
  if (dry) return console.log('Dry run: nothing posted.');
  const { page_token: tok, ig_user_id: ig, username } = saved();

  // 1 container (resumable) → 2 send the file to rupload → 3 wait until FINISHED → 4 publish
  const c = await g('POST', `/${ig}/media`, { media_type: 'REELS', upload_type: 'resumable', caption: text, share_to_feed: 'true' }, tok);
  const up = await fetch(c.uri || `https://rupload.facebook.com/ig-api-upload/${V}/${c.id}`, { method: 'POST', headers: { authorization: `OAuth ${tok}`, offset: '0', file_size: String(size) }, body: fs.readFileSync(video) });
  const uj = await up.json().catch(() => ({}));
  if (!up.ok || uj.success === false) throw new Error(`Instagram upload: ${up.status} ${uj.debug_info?.message || uj.message || ''}`);
  for (let waited = 0; ; waited += 15) {
    const s = await g('GET', `/${c.id}`, { fields: 'status_code,status' }, tok);
    if (s.status_code === 'FINISHED') break;
    if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') throw new Error(`Instagram processing: ${s.status_code} ${s.status || ''}`);
    if (waited >= 600) throw new Error('Instagram still processing after 10 minutes');
    await new Promise(ok => setTimeout(ok, 15000));
  }
  const m = await g('POST', `/${ig}/media_publish`, { creation_id: c.id }, tok);
  const url = (await g('GET', `/${m.id}`, { fields: 'permalink' }, tok)).permalink || `https://www.instagram.com/${username}/`;
  console.log(`Posted on Instagram: ${url}`);
  const out = { id: m.id, url, at: new Date().toISOString() };
  writeJson(path.join(dir, 'instagram.json'), out);
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [cmd, dir] = process.argv.slice(2);
  try {
    if (cmd === 'auth') await auth();
    else if (cmd === 'me') {
      const s = saved();
      const lim = (await g('GET', `/${s.ig_user_id}/content_publishing_limit`, { fields: 'quota_usage,config' }, s.page_token)).data?.[0];
      console.log(`Connected as @${s.username} (Page "${s.page}"). Posts in the last 24h: ${lim?.quota_usage ?? '?'} of ${lim?.config?.quota_total ?? '?'}.`);
    }
    else if (cmd === 'post' && dir) await post(path.resolve(dir), process.argv.includes('--dry'));
    else console.log('usage: node ig.mjs auth | me | post out/<slug> [--dry]');
  } catch (e) { console.error(e.message); process.exit(1); }
}
