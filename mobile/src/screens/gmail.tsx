/** Gmail on the phone: connect, fetch new invoices, last run and run history. */
import * as WebBrowser from 'expo-web-browser';
import { Mail } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { api, ApiError, type GmailRun } from '../../../frontend/lib/api';
import { errorCopy } from '../../../frontend/lib/copy';
import { refreshAll, useApi } from '../../../frontend/lib/use-api';
import { useApp } from '../nav';
import { useTheme } from '../theme';
import { Btn, Card, HStack, T, openUrl } from '../ui';

const DONE = 'ownback://gmail/finish';
const when = (iso: string) => new Date(iso).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const title = (r: GmailRun) => r.status === 'running' ? 'Looking…' : r.status === 'failed' ? "Didn't finish" : r.found ? `${r.found} new invoice${r.found > 1 ? 's' : ''}` : 'Nothing new';

export function GmailCard() {
  const { notify } = useApp();
  const { c } = useTheme();
  const [scanning, setScanning] = useState(false), [busy, setBusy] = useState(false), [history, setHistory] = useState(false);
  const gmail = useApi('gmail', api.gmailState, { pollMs: scanning ? 2_500 : undefined });
  const runs = useApi(history ? 'gmail:runs' : null, api.gmailRuns);
  const g = gmail.data, now = g?.state === 'scanning';
  useEffect(() => { if (scanning && !now) refreshAll(); setScanning(now); }, [now]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!g || (g.enabled === false && !g.email)) return null;

  const act = async (f: () => Promise<unknown>) => { setBusy(true); try { await f(); } catch (e) { notify(errorCopy(e instanceof ApiError ? e.code : undefined)); } setBusy(false); };
  const fetchNow = () => act(async () => { await api.gmailFetch(); await gmail.reload(); });
  const connect = () => act(async () => {
    const { authUrl } = await api.gmailConnect('native');
    // The system browser hands back only our own link; the code in it works once, and only for the person who started.
    const r = await WebBrowser.openAuthSessionAsync(authUrl, DONE);
    if (r.type !== 'success' || !r.url.startsWith(DONE)) return;
    const h = new URLSearchParams(r.url.split('#')[1] ?? ''), code = h.get('code'), state = h.get('state');
    if (!code || !state) { notify("You didn't give access, so nothing was connected."); return; }
    await api.gmailFinish(code, state);
    notify('Gmail connected');
    await api.gmailFetch(); await gmail.reload();
  });
  const off = g.state === 'none' || g.state === 'no_access' || g.state === 'revoked', last = g.lastRun;
  return <Card>
    <HStack gap={12} style={{ alignItems: 'flex-start' }}>
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}><Mail size={20} color={c.onSoft} /></View>
      <View style={{ flex: 1, gap: 2 }}>
        <T v="body" bold>{off ? (g.state === 'revoked' ? 'Gmail disconnected' : 'Find invoices in Gmail') : now ? 'Looking through your inbox…' : g.email ?? 'Gmail'}</T>
        <T v="small">{off ? (g.state === 'revoked' ? 'Google ended our access. What you already have stays.' : 'We search for order and invoice emails only, read-only. We never send, delete or keep emails.')
          : now ? `${last?.checked ?? 0} emails checked, ${last?.found ?? 0} invoices found` : last ? `Last checked ${when(last.finishedAt ?? last.startedAt)} · ${title(last)}` : 'Not checked yet'}</T>
      </View>
    </HStack>
    {off ? <Btn kind="secondary" label={g.state === 'revoked' ? 'Reconnect Gmail' : 'Connect Gmail'} onPress={connect} disabled={busy} />
      : <Btn label={now ? 'Looking…' : 'Fetch new invoices'} onPress={fetchNow} disabled={busy || now} />}
    {!off && !!g.counts?.waiting && <Btn kind="secondary" label={`Read ${g.counts.waiting} on the web`} onPress={() => openUrl('https://app.ownback.tech/invoices')} />}
    {!off && <Btn kind="quiet" label={history ? 'Hide history' : 'Fetch history'} onPress={() => setHistory(!history)} />}
    {history && runs.data?.runs.map(r => <HStack key={r.id} style={{ justifyContent: 'space-between' }}><View style={{ flex: 1 }}><T v="small" bold>{title(r)}</T><T v="small">{when(r.startedAt)}</T></View><T v="small">{r.checked} checked</T></HStack>)}
  </Card>;
}
// shortcut: reading, insights and AI credit open on the web; port those screens when phone users ask for them.
