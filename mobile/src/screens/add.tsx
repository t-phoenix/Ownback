/** Port of frontend/components/screens/add.tsx: capture, type it, reading, couldn't read, confirm, saved. */
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import * as ImagePicker from 'expo-image-picker';
import * as WebBrowser from 'expo-web-browser';
import { ArrowRight, Camera, ChevronDown, FileText, Image as ImageIcon, Lock, LockOpen, Mail, Mic, Plus, ShieldCheck, Square, Trash2, X } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { api, ApiError, type Allocation, type DetailField, type JuryRow, type Purchase, type PurchaseDetails, type ReadStep } from '../../../frontend/lib/api';
import { parseDollars, roundNice, spread, sumOf, type Cents } from '../../../frontend/lib/amounts';
import { assetName, toneFor } from '../../../frontend/lib/assets';
import { errorCopy, readErrorCopy, readErrorText, readTips } from '../../../frontend/lib/copy';
import { fmtBps, fmtCompact, fmtPrice } from '../../../frontend/lib/markets';
import { centsOf, fmtLocal, fmtUsd, fmtUsd6, pct1 } from '../../../frontend/lib/money';
import { lastRead, setLastRead, setPending, takePending, type PendingRead } from '../../../frontend/lib/pending';
import { signAction } from '../../../frontend/lib/sign-action';
import { refreshAll, useApi } from '../../../frontend/lib/use-api';
import { useApp, type Navigate } from '../nav';
import { useTheme } from '../theme';
import { Btn, Card, Chip, Chips, ConfirmAction, ErrorState, Field, FlowHead, GlassJar, HStack, Money, Monogram, Note, PageHead, Screen, Section, Segmented, Skeleton, StepIcon, T, haptic } from '../ui';

/** Start a read from anywhere. */
export function startRead(p: PendingRead, navigate: Navigate) { setPending(p); navigate('/add/reading'); }

/** RN's FormData takes `{ uri, name, type }` where the web passes a Blob; the API client appends it as-is. */
const fileOf = (uri: string, name: string, type: string) => ({ uri, name, type }) as unknown as Blob;

export function AddPurchase() {
  const { navigate, notify } = useApp();
  const { c } = useTheme();
  const gmail = useApi('gmail', api.gmailState);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [recording, setRecording] = useState(false);
  const [err, setErr] = useState('');

  const pick = async (from: 'camera' | 'library') => {
    setErr('');
    // The system photo picker needs no permission; only the camera does.
    if (from === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) { setErr('We need the camera to snap a receipt.'); return; }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.8 };
    const r = from === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    const a = r.canceled ? null : r.assets[0];
    if (a) startRead({ kind: 'image', file: fileOf(a.uri, a.fileName ?? 'receipt.jpg', a.mimeType ?? 'image/jpeg'), name: a.fileName ?? 'receipt.jpg' }, navigate);
  };
  const voice = async () => {
    setErr('');
    try {
      if (recording) {
        await recorder.stop(); setRecording(false);
        if (recorder.uri) startRead({ kind: 'audio', file: fileOf(recorder.uri, 'note.m4a', 'audio/m4a'), name: 'note.m4a' }, navigate);
        return;
      }
      if (!(await requestRecordingPermissionsAsync()).granted) { setErr('We need the microphone to record a voice note.'); return; }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync(); recorder.record(); setRecording(true); haptic('medium');
    } catch { setRecording(false); setErr('We need the microphone to record a voice note.'); }
  };
  const connectGmail = async () => {
    try { const { authUrl } = await api.gmailConnect(); await WebBrowser.openBrowserAsync(authUrl); gmail.reload(); }
    catch (e) { notify(errorCopy(e instanceof ApiError ? e.code : undefined)); }
  };
  const g = gmail.data;
  const tile = (label: string, sub: string, icon: React.ReactNode, onPress: () => void, on = false) =>
    <Pressable onPress={() => { haptic(); onPress(); }} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on }}
      style={{ flex: 1, backgroundColor: on ? c.accentSoft : c.surface, borderRadius: 18, padding: 16, gap: 6, borderWidth: StyleSheet.hairlineWidth, borderColor: c.line }}>
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}>{icon}</View>
      <T v="body" bold>{label}</T><T v="small">{sub}</T>
    </Pressable>;

  return <Screen>
    <PageHead kicker="Add" title="A purchase" />
    <Pressable onPress={() => { haptic(); void pick('camera'); }} accessibilityRole="button" accessibilityLabel="Snap a receipt with the camera"
      style={{ backgroundColor: c.vault, borderRadius: 24, padding: 22, gap: 8, minHeight: 170, justifyContent: 'flex-end' }}>
      <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}><Camera size={24} color={c.vault} /></View>
      <T v="title" color={c.onVault}>Snap a receipt</T>
      <HStack style={{ justifyContent: 'space-between' }}><T v="sub" color={c.onVaultMuted}>A receipt or an order screenshot</T><ArrowRight size={20} color={c.onVault} /></HStack>
    </Pressable>
    <HStack gap={10}>
      {tile('Upload', 'A screenshot or photo', <ImageIcon size={20} color={c.onSoft} />, () => void pick('library'))}
      {tile(recording ? 'Recording…' : 'Say it', recording ? 'Tap to stop' : 'Record a voice note', recording ? <Square size={18} color={c.onSoft} /> : <Mic size={20} color={c.onSoft} />, () => void voice(), recording)}
    </HStack>
    {tile('Type it', 'Enter the details', <FileText size={20} color={c.onSoft} />, () => navigate('/add/type'))}
    {!!err && <Note kind="error">{err}</Note>}

    {g && <Card>
      <HStack gap={12} style={{ alignItems: 'flex-start' }}>
        <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}><Mail size={20} color={c.onSoft} /></View>
        <View style={{ flex: 1, gap: 2 }}>
          {g.state === 'none' && <><T v="body" bold>Connect Gmail</T><T v="small">Find invoices in your inbox automatically. Pick a Google account; we only look at emails from shops.</T></>}
          {g.state === 'no_access' && <><T v="body" bold>Let us find your receipts</T><T v="small">You&apos;re signed in as {g.email}. Allow read-only access so we can find order emails from the last 30 days. We never send, delete or keep emails.</T></>}
          {g.state === 'scanning' && <><T v="body" bold>Looking through your inbox…</T><T v="small">Checking order emails from the last 30 days</T></>}
          {g.state === 'found' && <><T v="body" bold>{g.newCount} new invoices found</T><T v="small">{(g.firstShops ?? []).join(' · ')}</T></>}
          {g.state === 'caught_up' && <><T v="body" bold>You&apos;re all caught up</T><T v="small">We check again when you open the app.</T></>}
          {g.state === 'revoked' && <><T v="body" bold>Gmail disconnected</T><T v="small">Your past receipts stay. Reconnect to keep finding new ones.</T></>}
        </View>
      </HStack>
      {(g.state === 'none' || g.state === 'no_access' || g.state === 'revoked') && <Btn kind="secondary" label={g.state === 'none' ? 'Connect Gmail' : g.state === 'revoked' ? 'Reconnect' : 'Allow read access'} onPress={connectGmail} />}
    </Card>}
    <HStack gap={6} style={{ alignItems: 'flex-start' }}><ShieldCheck size={14} color={c.muted} /><T v="small" style={{ flex: 1 }}>Receipts and emails are read by a private AI model on 0G and not stored. Only shop, item, amount and date are kept.</T></HStack>
  </Screen>;
}

const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'JPY', 'CAD', 'AUD'];
const money = /^\d+(\.\d{1,2})?$/;
type ItemDraft = { name: string; brand: string; model: string; qty: string; lineTotal: string };
const toDraft = (i?: Partial<PurchaseDetails['items'][number]>): ItemDraft => ({ name: i?.name ?? '', brand: i?.brand ?? '', model: i?.model ?? '', qty: String(i?.qty ?? 1), lineTotal: i?.lineTotal ?? '' });
const opt = (v: string) => (v.trim() ? v.trim() : undefined);

/** "Check the details": the read's fields, prefilled and editable. Typed purchases use it too (D30). */
function DetailsForm({ initial, missing = [], single, submitLabel, onSubmit }: {
  initial?: Partial<PurchaseDetails>; missing?: DetailField[]; single?: boolean; submitLabel: string; onSubmit: (d: PurchaseDetails) => Promise<void> | void;
}) {
  const { c } = useTheme();
  const [merchant, setMerchant] = useState(initial?.merchant ?? '');
  const [date, setDate] = useState(initial?.date ?? '');
  const [currency, setCurrency] = useState(initial?.currency || 'INR');
  const [total, setTotal] = useState(initial?.total ?? '');
  const [items, setItems] = useState<ItemDraft[]>(initial?.items?.length ? initial.items.map(toDraft) : [toDraft()]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const miss = (f: DetailField) => missing.includes(f);
  const totalOk = money.test(total) && Number(total) > 0;
  const dateOk = !date.trim() || /^\d{4}-\d{2}-\d{2}$/.test(date.trim());
  const named = items.filter(i => i.name.trim());
  const valid = totalOk && dateOk && /^[A-Z]{3}$/.test(currency) && named.length > 0 && named.every(i => !i.lineTotal || money.test(i.lineTotal));
  const setItem = (n: number, k: keyof ItemDraft, v: string) => setItems(xs => xs.map((x, i) => (i === n ? { ...x, [k]: v } : x)));
  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true); setErr(null);
    try {
      await onSubmit({
        merchant: opt(merchant), date: opt(date), currency, total,
        items: named.map(i => ({ name: i.name.trim(), brand: opt(i.brand), model: opt(i.model), qty: Math.max(1, parseInt(i.qty, 10) || 1), lineTotal: opt(i.lineTotal) })),
      });
    } catch (e) { setErr(errorCopy(e instanceof ApiError ? e.code : undefined)); setBusy(false); }
  };
  const hint = (f: DetailField) => (miss(f) ? "· we couldn't read this" : undefined);
  return <Card>
    {items.map((it, n) => <View key={n} style={{ gap: 10, paddingBottom: 6, borderBottomWidth: items.length > 1 ? StyleSheet.hairlineWidth : 0, borderBottomColor: c.line }}>
      <Field label={single ? 'What did you buy?' : `Item ${n + 1}`} hint={n === 0 ? hint('items') : undefined} missing={miss('items') && !it.name} value={it.name} onChangeText={v => setItem(n, 'name', v)} placeholder="iPhone 17 Pro" />
      <HStack gap={10}>
        <Field label="Brand" hint="(optional)" value={it.brand} onChangeText={v => setItem(n, 'brand', v)} placeholder="Apple" />
        <Field label="Model" hint="(optional)" value={it.model} onChangeText={v => setItem(n, 'model', v)} placeholder="256 GB" />
      </HStack>
      {!single && <HStack gap={10} style={{ alignItems: 'flex-end' }}>
        <View style={{ width: 70 }}><Field label="Qty" value={it.qty} keyboardType="number-pad" onChangeText={v => setItem(n, 'qty', v.replace(/\D/g, ''))} /></View>
        <Field label="Line total" hint="(optional)" value={it.lineTotal} keyboardType="decimal-pad" onChangeText={v => setItem(n, 'lineTotal', v.replace(/[^\d.]/g, ''))} />
        {items.length > 1 && <Pressable accessibilityRole="button" accessibilityLabel={`Remove item ${n + 1}`} onPress={() => setItems(xs => xs.filter((_, i) => i !== n))} style={{ padding: 12 }}><Trash2 size={18} color={c.bad} /></Pressable>}
      </HStack>}
    </View>)}
    {!single && items.length < 30 && <Btn kind="quiet" label="Add an item" icon={<Plus size={16} color={c.primaryText} />} onPress={() => setItems(xs => [...xs, toDraft()])} />}
    <Field label="Amount paid" hint={hint('total')} missing={miss('total')} value={total} keyboardType="decimal-pad" placeholder="79900" onChangeText={v => setTotal(v.replace(/[^\d.]/g, ''))} />
    {!!total && !totalOk && <Note kind="error">Enter an amount above $0.</Note>}
    <View style={{ gap: 6 }}>
      <T v="small" bold color={miss('currency') ? c.warn : c.ink2}>Currency</T>
      <Chips>{[...new Set([currency, ...CURRENCIES])].map(x => <Chip key={x} label={x} on={currency === x} onPress={() => setCurrency(x)} />)}</Chips>
    </View>
    <Field label="Shop" hint="(optional)" missing={miss('merchant')} value={merchant} onChangeText={setMerchant} placeholder="Croma" />
    <Field label="Date" hint="(optional, YYYY-MM-DD)" value={date} onChangeText={setDate} placeholder={new Date().toISOString().slice(0, 10)} keyboardType="numbers-and-punctuation" />
    {!dateOk && <Note kind="error">Use a date like 2026-11-06.</Note>}
    {err && <Note kind="error">{err}</Note>}
    <Btn lg label={busy ? 'Saving…' : submitLabel} busy={busy} disabled={!valid} icon={busy ? undefined : <ArrowRight size={18} color={c.onPrimary} />} onPress={submit} />
  </Card>;
}

export function TypeIt() {
  const { navigate } = useApp();
  return <Screen refresh={false}>
    <FlowHead title="Type it" back="/add" />
    <DetailsForm single submitLabel="Find the companies" onSubmit={d => {
      const i = d.items[0]!;
      startRead({ kind: 'typed', text: { product: i.name, amount: d.total, currency: d.currency, ...(i.brand ? { maker: i.brand } : {}), ...(i.model ? { model: i.model } : {}), ...(d.merchant ? { shop: d.merchant } : {}), ...(d.date ? { date: d.date } : {}) } }, navigate);
    }} />
  </Screen>;
}

/** The read that needs a human: prefilled form, missing fields highlighted. Saving re-runs the jury. */
function CheckDetails({ p, onCancel }: { p: Purchase; onCancel?: () => void }) {
  const { navigate } = useApp();
  const { c } = useTheme();
  return <Screen refresh={false}>
    <FlowHead title="Check the details" back="/add" />
    <T v="sub">{p.status === 'needs_details' ? "We couldn't read everything. Fix or fill in what's highlighted, then we'll find the companies." : "Change anything that's wrong. We'll look for the companies again."}</T>
    <DetailsForm initial={p.details} missing={p.status === 'needs_details' ? p.details?.missing : []} submitLabel="Find the companies" onSubmit={async v => {
      await api.saveDetails(p.id, v);
      startRead({ kind: 'resume', id: p.id }, navigate);
    }} />
    {onCancel && <Btn kind="quiet" label="Keep the current match" icon={<X size={16} color={c.primaryText} />} onPress={onCancel} />}
  </Screen>;
}

const placeholderSteps: ReadStep[] = ['Read the receipt', 'Convert to dollars', 'Understand the product', 'Ask 3 private AI jurors', 'Merge their answers', 'Check which ones you can buy']
  .map((label, i) => ({ key: 'read', label, state: i === 0 ? 'running' : 'todo' }));
const READ_LIMIT_MS = 330_000; // server reaper fails a read after 5 min

export function Reading() {
  const { navigate } = useApp();
  const [steps, setSteps] = useState<ReadStep[]>(placeholderSteps);
  const [error, setError] = useState<ApiError | null>(null);
  const [req, setReq] = useState<string | null>(null);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return; started.current = true;
    const p = takePending();
    if (!p) { navigate('/add', { dir: 'back' }); return; }
    let alive = true;
    (async () => {
      try {
        // D30: the POST answers at once; the steps below are the server's real progress.
        const purchaseId = p.kind === 'resume' ? p.id : (p.kind === 'typed' ? await api.createPurchaseTyped(p.text) : await api.createPurchaseMedia(p.kind === 'image' ? 'image' : 'audio', p.file, p.name)).purchaseId;
        const t0 = Date.now();
        let pur: Purchase = await api.purchase(purchaseId);
        let done = 0;
        while (alive && pur.status === 'reading' && Date.now() - t0 < READ_LIMIT_MS) {
          if (pur.steps?.length) {
            const n = pur.steps.filter(s => s.state === 'done').length;
            if (n > done) { haptic(); done = n; }
            setSteps(pur.steps);
          }
          await new Promise(r => setTimeout(r, 700));
          pur = await api.purchase(purchaseId);
        }
        if (!alive) return;
        if (pur.steps?.length) setSteps(pur.steps);
        setReq(pur.ogRequestIds[0] ?? null);
        refreshAll();
        if (pur.status === 'reading') { setLastRead(p, 'timeout'); navigate('/add/error', { replace: true }); return; }
        if (pur.status === 'read_failed') { setLastRead(p, pur.readError); setTimeout(() => navigate('/add/error', { replace: true }), 300); return; }
        setTimeout(() => navigate(`/add/${purchaseId}`, { replace: true }), 450);
      } catch (e) { setError(e instanceof ApiError ? e : new ApiError('UPSTREAM', 0)); }
    })();
    return () => { alive = false; };
  }, [navigate]);
  return <Screen refresh={false}>
    <FlowHead title="Reading your receipt" back="/add" />
    <T v="title" center>Finding what&apos;s inside</T>
    <T v="sub" center>Three private AI models on 0G look at it. Usually under a minute.</T>
    <ErrorState error={error} onRetry={() => navigate('/add', { dir: 'back' })} />
    <Card>
      {steps.map((s, i) => <HStack key={`${s.key}-${i}`} gap={12}>
        <StepIcon state={s.state === 'done' ? 'done' : s.state === 'running' ? 'active' : s.state === 'failed' ? 'failed' : 'todo'} />
        <T v="body" bold={s.state === 'running'}>{s.label}</T>
      </HStack>)}
    </Card>
    <T v="small" center>Read by a private AI model on 0G. The photo is deleted after reading.{req ? `\nRequest ID ${req.slice(0, 4)}…${req.slice(-3)}` : ''}</T>
  </Screen>;
}

export function ReadError() {
  const { navigate } = useApp();
  const last = lastRead();
  const e = (last?.readError && readErrorText[last.readError]) || { text: readErrorCopy, retry: false };
  const canRetry = e.retry && last && last.input.kind !== 'resume';
  return <Screen refresh={false} dock={<>
    {canRetry ? <Btn lg label="Try again" onPress={() => startRead(last!.input, navigate)} /> : <Btn lg label="Retake photo" onPress={() => navigate('/add', { dir: 'back' })} />}
    <Btn kind="quiet" label="Type it instead" onPress={() => navigate('/add/type')} />
  </>}>
    <FlowHead title="Couldn't read" back="/add" />
    <T v="body" center>{e.text}</T>
    {!e.retry && <Card>{readTips.map(t => <T key={t} v="body">• {t}</T>)}</Card>}
  </Screen>;
}

const roleLabel: Record<string, string> = { maker: 'Maker', supplier: 'Behind it', material: 'Material', fallback: 'Fallback' };

/** D40: the why for rows you can buy; everything not on-chain folds into one list. */
function WhyThese({ a, allocs }: { a: NonNullable<Purchase['analysis']>; allocs: Allocation[] }) {
  const { c } = useTheme();
  const [open, setOpen] = useState<number | null>(null);
  const ids = new Set(allocs.map(x => x.assetId));
  const rows: (JuryRow & { group: string })[] = [
    ...(a.parent ? [{ ...a.parent, group: 'Parent company' }] : []),
    ...a.enablers.map(r => ({ ...r, group: 'Helps build it' })),
    ...a.commodities.map(r => ({ ...r, group: 'Commodity' })),
  ];
  const on = rows.filter(r => r.status === 'buyable' && r.assetId && ids.has(r.assetId));
  const off = rows.filter(r => !on.includes(r));
  const icon = (r: JuryRow) => allocs.find(x => x.assetId === r.assetId)?.icon;
  const venues = (r: JuryRow) => r.venues?.map(v => `${v.symbol}${v.issuer ? ` · ${v.issuer}` : ''}${v.priceUsd6 ? ` · ${fmtPrice(v.priceUsd6)}` : ''}${v.liquidityUsd6 ? ` · liquidity ${fmtCompact(v.liquidityUsd6)}` : ''}${v.tradable && v.feeBps != null ? ` · cost ${fmtBps(v.feeBps)} on $5` : !v.tradable ? ' · too thin' : ''}`).join('\n');
  return <>
    {!!on.length && <Section title="Why these"><Card pad={false}>{on.map((r, i) => <HStack key={`${r.name}-${i}`} gap={12} style={{ padding: 14, alignItems: 'flex-start', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }}>
      <Monogram name={r.name} icon={icon(r)} tone={toneFor(r.assetId ?? r.name)} size={38} />
      <View style={{ flex: 1, gap: 3 }}>
        <T v="body" bold>{r.name}{r.symbol ? <Text style={{ color: c.muted, fontWeight: '400' }}> {r.symbol}</Text> : null}</T>
        <T v="sub">{r.why}</T>
        {r.venues?.length ? <T v="mono">{venues(r)}</T> : null}
        <T v="small" bold color={c.onSoft}>{r.group} · {r.agree}/{r.of} agree</T>
      </View>
    </HStack>)}</Card></Section>}
    {!!off.length && <Section title="Also behind it · not on-chain yet"><Card pad={false}>{off.map((r, i) => <Pressable key={`${r.name}-${i}`} onPress={() => setOpen(open === i ? null : i)} accessibilityRole="button" accessibilityState={{ expanded: open === i }}
      style={{ padding: 14, gap: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }}>
      <HStack gap={10}><Monogram name={r.name} tone={toneFor(r.ticker ?? r.name)} size={30} /><View style={{ flex: 1 }}><T v="body" bold lines={1}>{r.name}</T><T v="small" lines={open === i ? undefined : 1}>{r.why}</T></View><ChevronDown size={16} color={c.muted} /></HStack>
      {open === i && <T v="small" bold>{r.status === 'private' ? 'Private company' : r.status === 'tokenized_unverified' ? 'Token not verified yet' : 'Not on-chain yet'} · {r.group} · {r.agree}/{r.of} agree</T>}
    </Pressable>)}</Card></Section>}
  </>;
}

type Mix = 'suggested' | 'even' | 'maker';
const short$ = (x: bigint) => fmtUsd(x).replace(/\.00$/, '');

export function Confirm({ id }: { id: string }) {
  const { navigate } = useApp();
  const { c } = useTheme();
  const p = useApi(`purchase:${id}`, () => api.purchase(id));
  const home = useApi('home', api.home);
  const [why, setWhy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const data = p.data;
  // Opened while the read still runs: go back to the live steps.
  useEffect(() => { if (data?.status === 'reading') startRead({ kind: 'resume', id }, navigate); }, [data?.status, id, navigate]);

  // Keyed on content, not identity: a background refetch must not wipe your edits.
  const sig = (data?.allocations ?? []).map(a => `${a.assetId}:${a.amountUsd6}:${a.selected}`).join('|');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const allocs = useMemo(() => data?.allocations ?? [], [sig]);
  const ids = useMemo(() => allocs.map(a => a.assetId), [allocs]);
  const suggested = useMemo(() => Object.fromEntries(allocs.map(a => [a.assetId, a.selected ? centsOf(a.amountUsd6) : 0n])) as Cents, [allocs]);
  const suggestedTotal = sumOf(suggested);
  const [amt, setAmt] = useState<Cents>({});
  const [locked, setLocked] = useState<Set<string>>(new Set());
  const [mix, setMix] = useState<Mix>('suggested');
  const [chip, setChip] = useState('suggested');
  const [typing, setTyping] = useState<Record<string, string>>({});
  const inFlight = useRef(false);
  useEffect(() => { setAmt(suggested); setLocked(new Set()); setMix('suggested'); setChip('suggested'); setTyping({}); }, [suggested]);

  const maker = allocs.find(a => a.role === 'maker') ?? allocs.find(a => a.role === 'fallback');
  const weights = (m: Mix): Cents => m === 'even' ? Object.fromEntries(ids.map(x => [x, 1n]))
    : m === 'maker' && maker ? Object.fromEntries(ids.map(x => [x, x === maker.assetId ? 1n : 0n])) : suggested;
  const total = sumOf(amt);
  const setTotal = (cents: bigint, keepLocks = true) => {
    const lk = keepLocks ? locked : new Set<string>();
    if (!keepLocks) setLocked(lk);
    setAmt(spread(ids, weights(mix), cents, lk, amt));
  };
  const setRow = (assetId: string, cents: bigint) => { setLocked(new Set(locked).add(assetId)); setChip(''); setAmt({ ...amt, [assetId]: cents }); };
  const pickMix = (m: Mix) => { setMix(m); setLocked(new Set()); setAmt(spread(ids, weights(m), total, new Set(), amt)); };

  const confirm = async () => {
    if (inFlight.current) return; // a double tap must not send a second save
    inFlight.current = true; setBusy(true); setErr(null);
    try {
      if (allocs.some(a => !a.selected)) await api.deselect(id, []);
      const amounts = ids.map(x => ({ assetId: x, amountUsd6: ((amt[x] ?? 0n) * 10_000n).toString() }));
      const { action } = await api.confirm(id, amounts);
      const signed = await signAction(action);
      await api.confirmSubmitted(id, signed.txHash);
      refreshAll(); navigate(`/add/${id}/saved`, { replace: true });
    } catch (e) {
      // The server is the truth: if it says saved, it's saved.
      const now = await api.purchase(id).catch(() => null);
      if (now?.status === 'saved') { refreshAll(); navigate(`/add/${id}/saved`, { replace: true }); return; }
      setErr(errorCopy(e instanceof ApiError ? e.code : (e as { code?: string }).code));
      setBusy(false); inFlight.current = false;
    }
  };
  if (p.error && !data) return <Screen><FlowHead title="Confirm purchase" back="/add" /><ErrorState error={p.error} onRetry={p.reload} /></Screen>;
  if (!data) return <Screen><FlowHead title="Confirm purchase" back="/add" /><Skeleton h={110} /><Skeleton h={260} /></Screen>;
  if (data.status === 'needs_details' || editing) return <CheckDetails p={data} onCancel={editing ? () => setEditing(false) : undefined} />;

  const r = data.receipt;
  const spent = r ? centsOf(r.amountUsd6) : 0n;
  const freeCents = home.data ? (w => (w > 0n ? w : 0n))(centsOf(home.data.balance.usdc.freeUsd6) - centsOf(home.data.balance.usdc.inJarsUsd6)) : null;
  const done = data.status === 'saved' || data.status === 'confirming';
  const kept = ids.filter(x => (amt[x] ?? 0n) > 0n).length;
  const chips: [string, string, bigint][] = [
    ...(spent ? [['1', '1%', spent / 100n], ['2', '2%', spent / 50n]] as [string, string, bigint][] : []),
    ['suggested', 'Suggested', suggestedTotal],
    ...(roundNice(suggestedTotal) !== suggestedTotal ? [['round', `Round ${short$(roundNice(suggestedTotal))}`, roundNice(suggestedTotal)]] as [string, string, bigint][] : []),
    ...(freeCents && freeCents > 0n && freeCents !== suggestedTotal ? [['free', `Free ${short$(freeCents)}`, freeCents]] as [string, string, bigint][] : []),
  ];
  const shortBy = freeCents != null && total > freeCents ? total - freeCents : 0n;

  return <Screen dock={done ? <Btn lg label="View your jars" onPress={() => navigate('/jars')} /> : <>
    {err && <Note kind="error">{err}</Note>}
    {busy ? <Btn lg busy label="Saving… usually 2 s" />
      : kept ? <ConfirmAction label={`Put ${fmtUsd(total)} in ${kept} jar${kept === 1 ? '' : 's'}`} onConfirm={confirm} />
      : ids.length ? <Btn lg disabled label="Set an amount first" /> : null}
    {data.status === 'not_listed' && <Btn kind="quiet" label="Skip this purchase" onPress={async () => { await api.fallback(id, 'skip').catch(() => {}); refreshAll(); navigate('/', { dir: 'back' }); }} />}
  </>}>
    <FlowHead title={data.status === 'not_listed' ? 'Brand not listed' : 'Confirm purchase'} back="/add" />
    <Card>
      <T v="micro">{[r?.shop, r?.date ? new Date(r.date).toLocaleDateString([], { day: 'numeric', month: 'short' }) : ''].filter(Boolean).join(' · ')}</T>
      <T v="title" lines={2}>{r?.items[0] ?? 'Purchase'}</T>
      {r && <T v="sub">{fmtLocal(r.local.amount, r.local.currency)}{r.local.currency !== 'USD' ? ` → ${fmtUsd6(r.amountUsd6)}` : ''}</T>}
    </Card>
    {data.status === 'not_listed' && <Note>{`This brand has no shares to buy yet, so your ${(data.rateBps ?? 500) / 100}% (${fmtUsd6(data.investUsd6)}) can go to your fallback instead.`}</Note>}
    {data.status === 'needs_review' && <Note kind="warn">We&apos;re not sure about one of these companies. Check the match before you confirm.</Note>}

    {!!ids.length && <Card>
      <HStack style={{ justifyContent: 'space-between' }}><T v="micro">Set aside</T>{spent > 0n && <T v="small">{pct1(total, spent)} of it</T>}</HStack>
      <Money cents={total} size={40} />
      <Chips>{chips.map(([k, label, v]) => <Chip key={k} label={label} on={chip === k} disabled={done} onPress={() => { setChip(k); setTotal(v, false); }} />)}</Chips>
    </Card>}

    {!!ids.length && <Card>
      <T v="h">Your jars</T>
      {ids.length > 1 && <Segmented<Mix> value={locked.size ? ('' as Mix) : mix} onChange={pickMix} options={[['suggested', 'Suggested'], ['even', 'Even'], ...(maker ? [['maker', 'Maker only'] as [Mix, string]] : [])]} />}
      <View style={{ flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', backgroundColor: c.paper2 }}>
        {allocs.map(a => <View key={a.assetId} style={{ flex: Number(amt[a.assetId] ?? 0n), backgroundColor: a.role === 'maker' ? c.primary : a.role === 'material' ? '#8FB9A3' : c.accent }} />)}
      </View>
      {allocs.map(a => {
        const name = assetName(a.assetId, a.name); const v = amt[a.assetId] ?? 0n; const lk = locked.has(a.assetId);
        const shown = typing[a.assetId] ?? `${v / 100n}.${(v % 100n).toString().padStart(2, '0')}`;
        return <HStack key={a.assetId} gap={10} style={{ opacity: v === 0n ? 0.55 : 1 }}>
          <Monogram name={name} icon={a.icon} tone={toneFor(a.assetId)} size={36} />
          <View style={{ flex: 1 }}><T v="body" bold lines={1}>{name}</T><T v="small">{roleLabel[a.role] ?? a.role}</T></View>
          <View style={{ width: 104 }}>
            <Field label={`${name} dollars`} value={`$${shown}`} editable={!done} keyboardType="decimal-pad" selectTextOnFocus
              onChangeText={raw => { const t = raw.replace(/^\$/, ''); setTyping(x => ({ ...x, [a.assetId]: t })); const cents = parseDollars(t); if (cents != null) setRow(a.assetId, cents); }}
              onBlur={() => setTyping(x => { const n = { ...x }; delete n[a.assetId]; return n; })}
              style={{ textAlign: 'right', minHeight: 40 }} />
          </View>
          <Pressable disabled={done} onPress={() => { const n = new Set(locked); if (lk) n.delete(a.assetId); else n.add(a.assetId); setLocked(n); }} hitSlop={6}
            accessibilityRole="button" accessibilityState={{ selected: lk }} accessibilityLabel={lk ? `Unlock ${name}` : `Lock ${name}`}>
            {lk ? <Lock size={18} color={c.primaryText} /> : <LockOpen size={18} color={c.muted} />}
          </Pressable>
        </HStack>;
      })}
      <HStack gap={6}><Lock size={13} color={c.muted} /><T v="small">Typed amounts lock. The total moves the rest.</T></HStack>
    </Card>}

    {!!ids.length && !done && freeCents != null && <T v="sub">{shortBy === 0n ? 'You can buy all of this today.' : `${fmtUsd(freeCents)} is ready to buy. Add ${fmtUsd(shortBy)} when you want the rest.`}</T>}
    <HStack gap={6}><ShieldCheck size={15} color={c.good} /><T v="small">Network fee $0.00 · we cover it</T></HStack>

    {data.analysis ? <WhyThese a={data.analysis} allocs={allocs} /> : <Section title="Why these"><Card pad={false}>{allocs.map(a => <HStack key={a.assetId} gap={12} style={{ padding: 14 }}>
      <Monogram name={assetName(a.assetId, a.name)} icon={a.icon} tone={toneFor(a.assetId)} size={38} />
      <View style={{ flex: 1 }}><T v="body" bold>{assetName(a.assetId, a.name)}</T>{a.why && <T v="sub">{a.why}</T>}<T v="small" bold color={c.onSoft}>{roleLabel[a.role] ?? a.role}</T></View>
    </HStack>)}</Card></Section>}
    <Btn kind="quiet" label="How we chose these" icon={<ChevronDown size={16} color={c.primaryText} />} onPress={() => setWhy(!why)} a11y={why ? 'Hide how we chose these' : 'How we chose these'} />
    {why && <Card>
      <T v="sub">{data.analysis ? `${data.analysis.cached ? 'Answered earlier by the jury for this product: ' : 'Three private AI jurors on 0G answered on their own, then a judge merged them: '}${data.analysis.jurors.map(j => `${j.model}${j.ok ? '' : ' (no answer)'}`).join(', ') || 'seed list'}. Code checked every name against the token registry; Ownback checks every venue's token and only offers ones a $5 buy can get at a fair price.`
        : "Matched from the company registry. Ownback checks every venue's token and only offers ones a $5 buy can get at a fair price."}</T>
      {!!data.ogRequestIds.length && <T v="mono">AI request ID: {data.ogRequestIds.map(x => `${x.slice(0, 4)}…${x.slice(-3)}`).join(', ')}</T>}
      {!data.ogRequestIds.length && data.source === 'typed' && <T v="small">Typed entry — matched from the company registry (no receipt AI read).</T>}
    </Card>}
    {!done && data.details && <Btn kind="quiet" label="Wrong details? Edit them" onPress={() => setEditing(true)} />}
  </Screen>;
}

export function Saved({ id }: { id: string }) {
  const { navigate } = useApp();
  const p = useApi(`purchase:${id}`, () => api.purchase(id));
  useEffect(() => { haptic('success'); }, []);
  const sel = p.data?.allocations.filter(a => a.selected && BigInt(a.amountUsd6) > 0n) ?? [];
  const maker = sel.find(a => a.role === 'maker') ?? sel[0];
  return <Screen refresh={false} dock={<>
    <Btn lg label="View your jars" onPress={() => navigate('/jars')} />
    <HStack><Btn kind="quiet" label="Add another" style={{ flex: 1 }} onPress={() => navigate('/add', { dir: 'back' })} /><Btn kind="quiet" label="Go home" style={{ flex: 1 }} onPress={() => navigate('/', { dir: 'back' })} /></HStack>
  </>}>
    <View style={{ alignItems: 'center', paddingTop: 40, gap: 14 }}>
      <GlassJar pct={100} ready size={120} icon={maker?.icon} name={maker ? assetName(maker.assetId, maker.name) : undefined} tone={maker ? toneFor(maker.assetId) : undefined} />
      <T v="kicker">Purchase saved</T>
      <T v="hero" center>{fmtUsd6(p.data?.investUsd6)} is in{'\n'}{sel.length || 'your'} jar{sel.length === 1 ? '' : 's'}</T>
      {maker && <T v="sub" center>{assetName(maker.assetId, maker.name)}&apos;s jar fills up from your next purchases. We&apos;ll remind you on Sunday.</T>}
    </View>
    {!!sel.length && <Card>{sel.map(a => <HStack key={a.assetId} style={{ justifyContent: 'space-between' }}><T v="body">{assetName(a.assetId, a.name)}</T><T v="body" bold>{fmtUsd6(a.amountUsd6)}</T></HStack>)}</Card>}
  </Screen>;
}
