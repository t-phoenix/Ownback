// X publishing (PIPELINE §8). OAuth 2.0 with PKCE, native video upload, one post per Short.
//   node x.mjs auth                    one time: you sign in to @ownbacktech in your browser; the refresh token goes to .secrets/
//   node x.mjs me                      checks the connection
//   node x.mjs post out/<slug> [--dry] posts the video with meta.x.post
// Cost (pay-per-use API, Dec 2026): about $0.015 a post. A post with a link costs about $0.20, so the link reply is off by default (config x.replyWithLink).
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, CFG, readJson, writeJson, oauthCode, pkce } from './lib.mjs';

const API = 'https://api.x.com/2';
const TOKEN_FILE = path.join(ROOT, '.secrets', 'x.json');
const REDIRECT = 'http://127.0.0.1:8765/x'; // register exactly this as the Callback URL in the X developer console
const SCOPES = 'tweet.read tweet.write users.read media.write offline.access';
const CHUNK = 4 * 1024 * 1024; // the docs allow 5 MB; 4 MB is the size known to work
const need = k => process.env[k] || (() => { throw new Error(`${k} is missing in .env (see README § X)`); })();
const basic = () => 'Basic ' + Buffer.from(`${need('X_CLIENT_ID')}:${need('X_CLIENT_SECRET')}`).toString('base64');

export const connected = () => fs.existsSync(TOKEN_FILE);

async function token(form) {
  const r = await fetch(`${API}/oauth2/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: basic() }, body: new URLSearchParams({ client_id: need('X_CLIENT_ID'), ...form }) });
  const j = await r.json();
  if (!r.ok) throw new Error(`X token: ${j.error_description || j.error || r.status}`);
  return j;
}

async function x(method, p, body, tok) {
  const r = await fetch(API + p, { method, headers: { authorization: `Bearer ${tok}`, ...(body && !(body instanceof FormData) ? { 'content-type': 'application/json' } : {}) }, body: body instanceof FormData ? body : body && JSON.stringify(body) });
  const text = await r.text();
  if (!r.ok) throw new Error(`X ${method} ${p.split('?')[0]}: ${r.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : {};
}

async function auth() {
  const { verifier, challenge, state } = await pkce();
  const url = 'https://x.com/i/oauth2/authorize?' + new URLSearchParams({ response_type: 'code', client_id: need('X_CLIENT_ID'), redirect_uri: REDIRECT, scope: SCOPES, state, code_challenge: challenge, code_challenge_method: 'S256' });
  const code = await oauthCode(url, REDIRECT, state);
  const t = await token({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT, code_verifier: verifier });
  if (!t.refresh_token) throw new Error('no refresh token: the offline.access scope was not granted');
  const me = (await x('GET', '/users/me', null, t.access_token)).data;
  fs.mkdirSync(path.dirname(TOKEN_FILE), { recursive: true, mode: 0o700 });
  fs.writeFileSync(TOKEN_FILE, JSON.stringify({ refresh_token: t.refresh_token, username: me.username, id: me.id }), { mode: 0o600 });
  console.log(`Connected to X as @${me.username}.`);
}

/** X rotates refresh tokens: every refresh returns a new one, saved at once. */
export async function accessToken() {
  if (!connected()) throw new Error('X is not connected yet: run  node x.mjs auth');
  const saved = readJson(TOKEN_FILE);
  const t = await token({ grant_type: 'refresh_token', refresh_token: saved.refresh_token });
  fs.writeFileSync(TOKEN_FILE, JSON.stringify({ ...saved, refresh_token: t.refresh_token || saved.refresh_token }), { mode: 0o600 });
  return { tok: t.access_token, username: saved.username };
}

/** What goes out: the writer's X line, checked against the 280-character limit (emoji count double on X). */
export function postText(meta) {
  const text = meta.x?.post?.trim();
  if (!text) throw new Error('meta.json has no x.post');
  const weight = [...text].reduce((n, ch) => n + (ch.codePointAt(0) > 0x2fff ? 2 : 1), 0);
  if (weight > 280) throw new Error(`X post is ${weight} characters; the limit is 280`);
  if (/https?:\/\//.test(text)) throw new Error('X post contains a link (costs ~13x more); keep links out of x.post');
  return text;
}

export async function post(dir, dry = false) {
  const meta = readJson(path.join(dir, 'meta.json'));
  const text = postText(meta), video = path.join(dir, 'video.mp4'), size = fs.statSync(video).size;
  console.log(`X post (${text.length} chars):\n${text}\nVideo: ${(size / 1e6).toFixed(1)} MB${CFG.x?.replyWithLink ? `\nReply: ${meta.x.firstReply}` : ''}\n`);
  if (dry) return console.log('Dry run: nothing posted.');
  const { tok, username } = await accessToken();

  // chunked upload: initialize → append 4 MB pieces → finalize → wait for processing
  const id = (await x('POST', '/media/upload/initialize', { media_type: 'video/mp4', total_bytes: size, media_category: 'tweet_video' }, tok)).data.id;
  const buf = fs.readFileSync(video);
  for (let i = 0; i * CHUNK < size; i++) {
    const f = new FormData();
    f.append('segment_index', String(i));
    f.append('media', new Blob([buf.subarray(i * CHUNK, (i + 1) * CHUNK)]), 'chunk.mp4');
    await x('POST', `/media/upload/${id}/append`, f, tok);
  }
  let info = (await x('POST', `/media/upload/${id}/finalize`, null, tok)).data?.processing_info;
  for (let waited = 0; info && info.state !== 'succeeded'; ) {
    if (info.state === 'failed') throw new Error(`X video processing failed: ${JSON.stringify(info.error || info)}`);
    if (waited > 300) throw new Error('X video still processing after 5 minutes');
    const s = Math.max(1, info.check_after_secs || 3); await new Promise(ok => setTimeout(ok, s * 1000)); waited += s;
    info = (await x('GET', `/media/upload?command=STATUS&media_id=${id}`, null, tok)).data?.processing_info;
  }

  const p = (await x('POST', '/tweets', { text, media: { media_ids: [String(id)] } }, tok)).data;
  if (!p?.id) throw new Error('X accepted the post but returned no id; check the profile before retrying');
  const url = `https://x.com/${username}/status/${p.id}`;
  if (CFG.x?.replyWithLink && meta.x.firstReply) await x('POST', '/tweets', { text: meta.x.firstReply, reply: { in_reply_to_tweet_id: p.id } }, tok);
  console.log(`Posted on X: ${url}`);
  const out = { id: p.id, url, at: new Date().toISOString() };
  writeJson(path.join(dir, 'x.json'), out);
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [cmd, dir] = process.argv.slice(2);
  try {
    if (cmd === 'auth') await auth();
    else if (cmd === 'me') { const { tok } = await accessToken(); const me = (await x('GET', '/users/me', null, tok)).data; console.log(`Connected as @${me.username}.`); }
    else if (cmd === 'post' && dir) await post(path.resolve(dir), process.argv.includes('--dry'));
    else console.log('usage: node x.mjs auth | me | post out/<slug> [--dry]');
  } catch (e) { console.error(e.message); process.exit(1); }
}
