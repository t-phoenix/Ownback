/**
 * Port of frontend/components/screens/buy.tsx: Jars, Buy review, Buy progress, Sell review, Sell done.
 * shortcut: no "Compare exchanges" sheet (D47) on mobile; every trade uses the best price over all exchanges. Port it if users ask to pin one.
 */
import { AlertTriangle, ArrowRight, Check, Copy, RefreshCw, Share2 } from 'lucide-react-native';
import * as Clipboard from 'expo-clipboard';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { api, type BuyEntry, type BuyOption, type BuyProgress, type BuyRow, type FeeMode, type Jar, type SignableAction } from '../../../frontend/lib/api';
import { feeErrorCopy, feeModeViews, gasForBatch, type FeeModeView } from '../../../frontend/lib/fee-modes';
import { dollarsToUsd6, usd6ToDollarsInput } from '../../../frontend/lib/amounts';
import { assetName, toneFor } from '../../../frontend/lib/assets';
import { errorCopy, pipelineCopy } from '../../../frontend/lib/copy';
import { fmtBps, fmtCompact } from '../../../frontend/lib/markets';
import { fmtUsd6, pct } from '../../../frontend/lib/money';
import { isNoopAction, signAction, type StepUpdate } from '../../../frontend/lib/sign-action';
import { refreshAll, useApi } from '../../../frontend/lib/use-api';
import { ArcPlanSheet, HeaderActions, MARKETS, MIN_BUY_USD6, SafeNote, bi, codeOf, detailsOf } from '../common';
import { useApp } from '../nav';
import { useTheme } from '../theme';
import { Btn, Card, Chip, ConfirmAction, Empty, ErrorState, Field, FlowHead, GlassJar, HStack, LinkText, Lines, Monogram, Note, PageHead, PriceTag, Screen, Section, Sheet, Skeleton, SkeletonList, StepIcon, T, haptic } from '../ui';

export function Jars() {
  const { navigate } = useApp();
  const { c } = useTheme();
  const j = useApi('jars', api.jars);
  const home = useApi('home', api.home);
  const [sheet, setSheet] = useState<Jar | null>(null);
  const jars = j.data?.jars ?? [];
  const ready = jars.filter(x => x.state === 'ready'), other = jars.filter(x => x.state !== 'ready');
  const readyTotal = ready.reduce((s, x) => s + bi(x.amountUsd6), 0n);
  const wallet = home.data ? bi(home.data.balance.usdc.freeUsd6) : null;
  const short = wallet != null && readyTotal > wallet ? readyTotal - wallet : 0n;
  const reviewOne = (x: Jar) => `/buy/review?asset=${encodeURIComponent(x.assetId)}&amount=${encodeURIComponent(x.amountUsd6)}`;

  const card = (x: Jar) => {
    const isReady = x.state === 'ready'; const name = assetName(x.assetId, x.name);
    const left = bi(x.readyMinUsd6) - bi(x.amountUsd6);
    return <Pressable key={x.assetId} onPress={() => (isReady ? navigate(reviewOne(x)) : setSheet(x))} onLongPress={() => { haptic('medium'); setSheet(x); }}
      accessibilityRole="button" accessibilityLabel={`${name} jar, ${fmtUsd6(x.amountUsd6)}. ${isReady ? 'Ready, tap to buy' : 'Filling'}. Long-press for options`}
      style={{ width: '48%', backgroundColor: c.surface, borderRadius: 18, padding: 14, gap: 6, alignItems: 'center', borderWidth: isReady ? 2 : StyleSheet.hairlineWidth, borderColor: isReady ? c.primary : c.line }}>
      <GlassJar pct={pct(bi(x.amountUsd6), bi(x.readyMinUsd6))} ready={isReady} size={72} icon={x.icon} name={name} tone={toneFor(x.assetId)} />
      <T v="body" bold lines={1}>{name}</T>
      <PriceTag token={x.token} usd6={x.price?.usd6PerUnit} />
      <T v="h">{fmtUsd6(x.amountUsd6)}</T>
      <T v="small" center color={isReady ? c.good : c.muted}>{isReady ? 'Ready · tap to buy' : x.state === 'no_venue' ? 'Buys when available' : `Filling · ${fmtUsd6(left > 0n ? left : 0n)} to go`}</T>
    </Pressable>;
  };
  const grid = (xs: Jar[]) => <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 }}>{xs.map(card)}</View>;

  return <Screen dock={ready.length ? <Btn lg label={`Review and buy ${ready.length} jar${ready.length > 1 ? 's' : ''}`} icon={<ArrowRight size={18} color={c.onPrimary} />} onPress={() => navigate('/buy/review')} /> : undefined}>
    <PageHead kicker="Set aside for each company" title="Jars" right={<HeaderActions items={['funds', 'activity']} />} />
    <T v="sub">Each purchase fills a jar per company. A jar at your capacity is ready to buy, and you can buy any jar sooner. Nothing buys without your OK.</T>
    <LinkText label={`Capacity ${fmtUsd6(jars[0]?.readyMinUsd6 ?? '5000000')}`} onPress={() => navigate('/settings')} />
    <ErrorState error={j.error} onRetry={j.reload} />
    {j.loading && <SkeletonList rows={3} />}
    {j.data && !jars.length && <Empty title="No jars yet" body="Confirm a purchase and its share lands in a jar for each company."><Btn label="Add a purchase" onPress={() => navigate('/add')} /></Empty>}
    {short > 0n && <Card style={{ backgroundColor: c.accentSoft, borderColor: c.accentSoft }}>
      <T v="sub" color={c.accentInk}>{fmtUsd6(wallet)} free. Add {fmtUsd6(short)} to buy all ready jars.</T>
      <Btn small kind="secondary" label="Add funds" style={{ alignSelf: 'flex-start' }} onPress={() => navigate('/funds')} />
    </Card>}
    {!!ready.length && <Section title={`${ready.length} ready to buy`} right={<T v="body" bold>{fmtUsd6(readyTotal)}</T>}>{grid(ready)}</Section>}
    {!!other.length && <Section title="Filling" right={<T v="small">Long-press a jar for options</T>}>{grid(other)}</Section>}
    <Sheet open={!!sheet} onClose={() => setSheet(null)} title={sheet ? `${assetName(sheet.assetId, sheet.name)} jar` : ''}>
      {sheet && <>
        <HStack gap={14}>
          <GlassJar pct={pct(bi(sheet.amountUsd6), bi(sheet.readyMinUsd6))} ready={sheet.state === 'ready'} size={64} icon={sheet.icon} name={assetName(sheet.assetId, sheet.name)} tone={toneFor(sheet.assetId)} />
          <View><T v="title">{fmtUsd6(sheet.amountUsd6)}</T><T v="sub">{sheet.state === 'ready' ? 'Ready · tap to buy' : 'Filling · fills from your next purchases'}</T></View>
        </HStack>
        <Btn lg label={sheet.state === 'ready' ? 'Review and buy' : 'Buy now anyway'} onPress={() => { setSheet(null); navigate(reviewOne(sheet)); }} />
      </>}
    </Sheet>
  </Screen>;
}

type ArcPlan = { batchId: string; action: Extract<SignableAction, { kind: 'evm_calls' }> };

/** Shared by Buy review and the Markets buy form: start a buy, run the Arc steps after one approval. */
export function useBuyRunner(onFail: (e: unknown) => void) {
  const { navigate } = useApp();
  const [phase, setPhase] = useState<'idle' | 'starting' | 'review' | 'arc' | 'submitting'>('idle');
  const [arcPlan, setArcPlan] = useState<ArcPlan | null>(null);
  const [steps, setSteps] = useState<StepUpdate[]>([]);
  const go = (batchId: string) => { navigate(`/buy/${batchId}`, { replace: true }); refreshAll(); };
  const fail = (e: unknown) => { setPhase('idle'); setArcPlan(null); onFail(e); };
  const start = async (begin: () => Promise<{ batchId: string; action?: Extract<SignableAction, { kind: 'evm_calls' }> }>) => {
    setSteps([]); setPhase('starting');
    try {
      const s = await begin();
      if (s.action?.kind === 'evm_calls' && !isNoopAction(s.action)) { setArcPlan({ batchId: s.batchId, action: s.action }); setPhase('review'); return; }
      if (s.action) { setPhase('arc'); const signed = await signAction(s.action); setPhase('submitting'); await api.buyArcSubmitted(s.batchId, signed.txHash!); }
      go(s.batchId);
    } catch (e) { fail(e); }
  };
  const runArc = async () => {
    if (!arcPlan) return;
    setPhase('arc');
    try {
      const signed = await signAction(arcPlan.action, { headless: true, onStep: st => setSteps(prev => [...prev.filter(x => x.index !== st.index), st].sort((a, b) => a.index - b.index)) });
      setPhase('submitting');
      await api.buyArcSubmitted(arcPlan.batchId, signed.txHash!);
      go(arcPlan.batchId);
    } catch (e) { fail(e); }
  };
  const cancel = () => { setArcPlan(null); setPhase('idle'); };
  const labels = arcPlan ? arcPlan.action.calls.map((_, i) => arcPlan.action.labels?.[i] ?? `Step ${i + 1}`) : [];
  const phaseLabel = phase === 'starting' ? 'Preparing…' : phase === 'review' ? 'Waiting for your approval…' : phase === 'arc' ? 'Signing on Arc…' : phase === 'submitting' ? 'Checking Arc receipt…' : null;
  return { phase, phaseLabel, start, runArc, cancel, sheet: { open: !!arcPlan, labels, steps, phase } };
}

export function BuyReview({ all = false, assetId, amountUsd6 }: { all?: boolean; assetId?: string; amountUsd6?: string }) {
  const { navigate } = useApp();
  const { c } = useTheme();
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [picks, setPicks] = useState<Record<string, string>>({});
  const seedAmt = amountUsd6 && bi(amountUsd6) >= MIN_BUY_USD6 ? amountUsd6 : '1000000';
  const seeded = assetId && !amounts[assetId] ? { [assetId]: seedAmt } : {};
  const req = { ...seeded, ...amounts };
  const r = useApi(`review:${all}:${JSON.stringify(req)}`, () => api.buysReview(all, Object.keys(req).length ? req : undefined));
  const runner = useBuyRunner(e => {
    const code = codeOf(e); const details = detailsOf(e);
    setErr(code === 'INSUFFICIENT_FREE' && details?.availableUsd6
      ? `You have ${fmtUsd6(details.availableUsd6)} available${details.where === 'solana' ? ' on Solana' : ' on Arc'}. Add funds or buy a smaller amount.`
      : errorCopy(code ?? 'CHALLENGE_FAILED'));
    if (code === 'QUOTE_EXPIRED' || code === 'TX_REVERTED' || code === 'TX_NOT_FOUND') r.reload();
    if (code === 'VALIDATION' && details?.reason === 'token_not_offered') { setPicks({}); r.reload(); }
  });
  const [left, setLeft] = useState(30);
  useEffect(() => {
    if (!r.data || runner.phase !== 'idle') return;
    const end = new Date(r.data.expiresAt).getTime();
    const t = setInterval(() => { const s = Math.max(0, Math.round((end - Date.now()) / 1000)); setLeft(s); if (s === 0) r.reload(); }, 1000);
    return () => clearInterval(t);
  }, [r.data, r, runner.phase]);
  useEffect(() => {
    const data = r.data; if (!data) return;
    setInputs(prev => { const next = { ...prev }; for (const row of data.rows) if (next[row.assetId] == null) next[row.assetId] = usd6ToDollarsInput(row.amountUsd6); return next; });
  }, [r.data]);
  const d = r.data;
  const rows = d?.rows ?? [];
  const chosen = (q: BuyRow): BuyRow | BuyOption => q.options?.find(o => o.assetId === picks[q.assetId] && o.selectable) ?? q;
  const selectable = rows.filter(x => chosen(x).selectable);
  const feeTotal = selectable.reduce((s, q) => s + bi(chosen(q).fees.totalUsd6), 0n);
  const feePct = bi(d?.totalUsd6) > 0n ? Number((feeTotal * 10_000n) / bi(d?.totalUsd6)) : 0;
  const tokenPicks = Object.fromEntries(rows.flatMap(q => { const ch = chosen(q); return ch !== q && 'recommended' in ch && ch.assetId !== q.tokenAssetId ? [[q.assetId, ch.assetId]] : []; }));
  const dirty = rows.some(q => { const v = dollarsToUsd6(inputs[q.assetId] ?? ''); return v !== null && v !== q.amountUsd6; });
  const applyAmounts = () => {
    const next: Record<string, string> = {};
    for (const q of rows) {
      const v = dollarsToUsd6(inputs[q.assetId] ?? '');
      if (!v) { setErr('Enter a dollar amount like 0.50'); return; }
      if (BigInt(v) < MIN_BUY_USD6) { setErr('The smallest buy is $0.10'); return; }
      next[q.assetId] = v;
    }
    setErr(null); setAmounts(next);
  };
  const busy = runner.phase !== 'idle';
  return <Screen dock={d ? <>
    {err && <Note kind="error">{err}</Note>}
    {runner.phaseLabel ? <Btn lg busy label={runner.phaseLabel} />
      : dirty ? <Btn lg label="Update quotes first" onPress={applyAmounts} />
      : selectable.length ? <ConfirmAction label={`Buy now · ${fmtUsd6(d.totalUsd6)}`} onConfirm={() => { setErr(null); void runner.start(() => api.buy(d.quoteId, tokenPicks)); }} />
      : <Btn lg disabled label="Nothing can be bought right now" />}
    <SafeNote />
  </> : undefined}>
    <FlowHead title={rows.length ? `Buy ${selectable.length || rows.length} asset${rows.length > 1 ? 's' : ''}` : 'Buy'} back="/jars" />
    <ErrorState error={r.error} onRetry={r.reload} />
    {d && !busy && <HStack gap={6}><RefreshCw size={14} color={c.muted} /><T v="small">Live Jupiter quotes · refresh in <T v="small" bold>{left} s</T></T></HStack>}
    {r.loading && !d && <SkeletonList rows={3} />}
    {rows.map(row => {
      const q = chosen(row); const name = assetName(row.assetId, row.name);
      return <Card key={row.assetId} style={{ opacity: q.selectable ? 1 : 0.6 }}>
        <HStack gap={12}>
          <Monogram name={name} icon={q.icon ?? row.icon} tone={toneFor(row.assetId)} />
          <View style={{ flex: 1, gap: 2 }}>
            <T v="body" bold>{name}</T>
            <T v="small">{q.selectable ? [q.issuer, q.venue === 'jupiter' ? 'Jupiter' : q.venue, q.chain === 'solana' ? 'Solana' : q.chain].filter(Boolean).join(' · ') : q.reason === 'fees_high' ? `Fees too high (${(q.fees.pctBps / 100).toFixed(2)}%)` : 'Not on-chain yet'}</T>
            <PriceTag token={q.token} usd6={q.refPriceUsd6} />
          </View>
          <T v="h">{fmtUsd6(row.amountUsd6)}</T>
        </HStack>
        {(row.options?.length ?? 0) > 1 && <TokenOptions row={row} value={q.assetId} disabled={busy} onPick={id => setPicks(p => ({ ...p, [row.assetId]: id }))} />}
        {q.thin && <HStack gap={6}><AlertTriangle size={14} color={c.warn} /><T v="small" color={c.warn}>Thin market: under $10k of liquidity across all exchanges.</T></HStack>}
        {q.mint && <T v="mono">{q.issuer ?? 'Token'} · mint {q.mint.slice(0, 4)}…{q.mint.slice(-4)} · {q.decimals} decimals</T>}
        {q.arkiv && <LinkText label="Token verified on Arkiv" url={q.arkiv.url} />}
        {bi(q.price?.usd6PerUnit) > 0n && <Lines rows={[
          ['Your price', `${fmtUsd6(q.price.usd6PerUnit)}${q.token ? ` / ${q.token}` : ''}`],
          ['You get', `${q.estQty} ${q.token ?? ''}`],
          ['At least', `${q.minQty ?? q.estQty} ${q.token ?? ''}`],
          ['Route cost', `${fmtUsd6(q.fees.totalUsd6)} (${((q.fees?.pctBps ?? 0) / 100).toFixed(2)}%)`],
        ]} />}
        {(q.mint || q.selectable) && <HStack style={{ alignItems: 'flex-end' }}>
          <Field label="Amount (USD)" keyboardType="decimal-pad" editable={!busy} value={inputs[row.assetId] ?? ''} onChangeText={v => setInputs(i => ({ ...i, [row.assetId]: v }))} />
          {bi(row.suggestedUsd6) > 0n && <Chip label={`Suggested ${fmtUsd6(row.suggestedUsd6)}`} disabled={busy} onPress={() => setInputs(i => ({ ...i, [row.assetId]: usd6ToDollarsInput(row.suggestedUsd6) }))} />}
        </HStack>}
      </Card>;
    })}
    {dirty && !busy && <Btn kind="secondary" label="Update quotes" onPress={applyAmounts} />}
    {d && <Card>
      <Lines rows={[
        ['Total', fmtUsd6(d.totalUsd6)],
        ['Route costs', `${fmtUsd6(feeTotal.toString())} (${(feePct / 100).toFixed(2)}%)`],
        ...(bi(d.funding?.solanaUsdc6) > 0n ? [['From your Solana USDC', fmtUsd6((bi(d.totalUsd6) - bi(d.funding?.bridgeUsd6)).toString())] as [string, string]] : []),
        ...(bi(d.funding?.bridgeUsd6) > 0n ? [['Moved from Arc (CCTP)', fmtUsd6(d.funding.bridgeUsd6)] as [string, string]] : []),
      ]} />
      <T v="small">Arc balance {fmtUsd6(d.funding.arcUsdc6)} · Solana USDC {fmtUsd6(d.funding.solanaUsdc6)}. Price protection 1%.</T>
    </Card>}
    {d?.destination && <T v="small">Shares go straight to your Solana wallet {d.destination.slice(0, 4)}…{d.destination.slice(-4)}. You pick how to pay the Solana gas when you sign.</T>}
    <ArcPlanSheet {...runner.sheet} bridgeUsd6={d?.funding.bridgeUsd6} what="where each share is bought" onApprove={() => { haptic('medium'); void runner.runArc(); }} onCancel={runner.cancel} />
  </Screen>;
}

/** D46: the tokens a company jar can buy, each quoted at this amount. The cheapest buyable one is pre-selected. */
function TokenOptions({ row, value, disabled, onPick }: { row: BuyRow; value: string; disabled: boolean; onPick: (assetId: string) => void }) {
  const { c } = useTheme();
  return <View accessibilityRole="radiogroup" accessibilityLabel={`Which ${row.name} token to buy`} style={{ gap: 8 }}>
    {row.options!.map(o => { const on = o.assetId === value; return <Pressable key={o.assetId} disabled={disabled || !o.selectable} onPress={() => { if (!on) { haptic(); onPick(o.assetId); } }}
      accessibilityRole="radio" accessibilityState={{ checked: on, disabled: disabled || !o.selectable }}
      style={{ borderWidth: on ? 2 : 1, borderColor: on ? c.primary : c.line, borderRadius: 12, padding: 10, gap: 4, opacity: o.selectable ? 1 : 0.5 }}>
      <HStack gap={8}>
        {on && <Check size={16} color={c.primary} />}
        <Monogram name={o.token ?? o.assetId} icon={o.icon} tone={toneFor(o.assetId)} size={24} />
        <T v="body" bold>{o.token ?? o.assetId}</T>
        {o.issuer && <T v="small">{o.issuer}</T>}
        {o.recommended && <T v="small" bold color={c.good}>Recommended</T>}
      </HStack>
      <T v="small">{[o.selectable ? `Cost ${fmtUsd6(o.fees.totalUsd6)} (${fmtBps(o.fees.pctBps)})` : o.reason === 'fees_high' ? `Fees too high (${fmtBps(o.fees.pctBps)})` : 'No route right now',
        o.selectable && `${o.estQty} ${o.token ?? ''}`, o.liquidityUsd6 && `Liquidity ${fmtCompact(o.liquidityUsd6)}`, o.volume24hUsd6 && `24h vol ${fmtCompact(o.volume24hUsd6)}`].filter(Boolean).join(' · ')}</T>
    </Pressable>; })}
  </View>;
}

const STAGES: { key: string; label: string; doneAfter: BuyProgress['status'][] }[] = [
  { key: 'arc', label: 'USDC leaves your Arc vault', doneAfter: ['attesting', 'minting', 'swap_ready', 'swapping', 'done', 'done_partial'] },
  { key: 'attest', label: 'Circle attests the transfer (CCTP)', doneAfter: ['minting', 'swap_ready', 'swapping', 'done', 'done_partial'] },
  { key: 'mint', label: 'USDC arrives in your Solana wallet', doneAfter: ['swap_ready', 'swapping', 'done', 'done_partial'] },
];
function elapsed(from: string) { const s = Math.max(0, Math.round((Date.now() - new Date(from).getTime()) / 1000)); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`; }

/** Last gas choice this app session, shown as "Last used" (never auto-used). shortcut: memory only, persist it if users ask. */
export const lastGas: { mode: FeeMode | null } = { mode: null };

/** D50: three ways to pay Solana gas, each with its exact costs; unavailable ones say why and how to turn them on. */
export function FeePicker({ views, loading, error, onReload, value, disabled, onPick }: {
  views: FeeModeView[] | null; loading: boolean; error: boolean; onReload: () => void; value: FeeMode | 'legacy' | null; disabled: boolean; onPick: (m: FeeMode | 'legacy') => void;
}) {
  const { c } = useTheme();
  const { notify } = useApp();
  return <Card>
    <T v="kicker">Pay the Solana gas with</T>
    {!views && loading && <Skeleton h={120} />}
    {!views && error && <HStack gap={8} style={{ flexWrap: 'wrap' }}><T v="small">Couldn't load the gas options.</T><LinkText label="Try again" onPress={onReload} />
      {value === 'legacy' ? <T v="small" bold>Ownback's gas wallet pays.</T> : <LinkText label="Let Ownback pay the gas" onPress={() => { if (!disabled) onPick('legacy'); }} />}</HStack>}
    {views && <View accessibilityRole="radiogroup" accessibilityLabel="Who pays the Solana gas" style={{ gap: 8 }}>
      {views.map(v => {
        const on = value === v.mode;
        return <View key={v.mode} style={{ gap: 6 }}>
          <Pressable disabled={disabled || !v.available} onPress={() => { haptic(); onPick(v.mode); }}
            accessibilityRole="radio" accessibilityState={{ checked: on, disabled: disabled || !v.available }}
            style={{ borderWidth: on ? 2 : 1, borderColor: on ? c.primary : c.line, borderRadius: 12, padding: 10, gap: 4, opacity: v.available ? 1 : 0.55 }}>
            <HStack gap={8}>
              {on && <Check size={16} color={c.primary} />}
              <T v="body" bold>{v.title}</T>
              {!on && v.available && lastGas.mode === v.mode && <T v="small" bold color={c.good}>Last used</T>}
            </HStack>
            <T v="small">{v.available ? v.sub : v.off}</T>
          </Pressable>
          {(on || !v.available) && <View style={{ paddingHorizontal: 4 }}><Lines rows={v.lines} /></View>}
          {v.fund && <Pressable onPress={() => { Clipboard.setStringAsync(v.fund!.address).then(() => notify('Address copied'), () => {}); }} accessibilityRole="button" accessibilityLabel="Copy address" style={{ paddingHorizontal: 4 }}>
            <T v="small">{v.fund.label} <T v="small" bold>{v.fund.address.slice(0, 4)}…{v.fund.address.slice(-4)}</T> <Copy size={12} color={c.muted} /></T>
          </Pressable>}
        </View>;
      })}
    </View>}
    {views && <T v="small">Picking an option doesn't sign anything.</T>}
  </Card>;
}

export function BuyDone({ batchId }: { batchId: string }) {
  const { navigate } = useApp();
  const { c } = useTheme();
  const [signing, setSigning] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [, tick] = useState(0);
  const b = useApi(`buy:${batchId}`, () => api.buyProgress(batchId), { pollMs: 2500 });
  const d = b.data;
  const finished = d && (d.status === 'done' || d.status === 'failed');
  useEffect(() => { if (finished) { refreshAll(); haptic('success'); } }, [finished]);
  useEffect(() => { if (finished) return; const t = setInterval(() => tick(x => x + 1), 1000); return () => clearInterval(t); }, [finished]);
  const [routeChanged, setRouteChanged] = useState<BuyEntry | null>(null);
  // D50: the buyer picks who pays Solana gas before any swap is signed.
  // 'legacy': options couldn't load (e.g. an older server); the relay pays as before D50.
  const [feeMode, setFeeMode] = useState<FeeMode | 'legacy' | null>(() => gasForBatch.get(batchId) ?? null);
  // Picking only selects; signing starts from the main button, or right away when the pick came with the Buy tap.
  const [armed, setArmed] = useState(() => gasForBatch.has(batchId));
  const swappable = !!d && (d.status === 'swap_ready' || d.status === 'swapping' || d.status === 'failed' || d.status === 'done_partial') && d.entries.some(e => e.status !== 'bought');
  const fo = useApi(swappable ? `fee:${batchId}` : null, () => api.buyFeeOptions(batchId));
  const pickMode = (m: FeeMode | 'legacy') => { setFeeMode(m); setArmed(false); if (m !== 'legacy') lastGas.mode = m; auto.current = false; };

  const swapOne = useCallback(async (e: BuyEntry, best = false) => {
    if (!feeMode) { setErr('Pick how to pay the Solana gas first.'); return; }
    setSigning(e.assetId); setErr(null);
    try {
      const { action } = await api.buySwap(batchId, e.assetId, best, feeMode === 'legacy' ? undefined : feeMode);
      const signed = await signAction(action);
      if (!signed.signedTx) throw Object.assign(new Error('CHALLENGE_FAILED'), { code: 'CHALLENGE_FAILED' });
      await api.buySwapSubmit(batchId, e.assetId, signed.signedTx);
    } catch (x) {
      if (codeOf(x) === 'ROUTE_CHANGED') { setRouteChanged(e); return; }
      const details = detailsOf(x);
      const feeMsg = feeErrorCopy(codeOf(x), details as Record<string, unknown> | undefined);
      const msg = feeMsg ? feeMsg : codeOf(x) === 'INSUFFICIENT_FREE' && details?.availableUsd6 ? `You have ${fmtUsd6(details.availableUsd6)} on Solana. Add funds or buy a smaller amount.` : errorCopy(codeOf(x));
      setErr(`${assetName(e.assetId, e.name)}: ${msg}`);
    } finally { setSigning(null); b.reload(); fo.reload(); }
  }, [batchId, b, fo, feeMode]);

  // Auto-sign only fresh quoted rows — paused ones wait for an explicit Retry so we don't loop failures.
  const auto = useRef(false);
  useEffect(() => {
    if (!d || !feeMode || !armed || auto.current || signing || retrying || (d.status !== 'swap_ready' && d.status !== 'swapping')) return;
    const pending = d.entries.filter(e => e.status === 'quoted' && !e.error);
    if (!pending.length) return;
    auto.current = true;
    (async () => { for (const e of pending) await swapOne(e); })();
  }, [d, feeMode, armed, signing, retrying, swapOne]);

  const retryPipeline = async () => {
    setRetrying(true); setErr(null); auto.current = false;
    try { await api.buyRetry(batchId); await b.reload(); }
    catch (x) { setErr(codeOf(x) === 'VALIDATION' && detailsOf(x)?.reason === 'needs_new_buy' ? 'This buy never left Arc. Start a new buy from Review.' : errorCopy(codeOf(x))); }
    finally { setRetrying(false); }
  };

  const views = fo.data && d ? feeModeViews(fo.data, Object.fromEntries(d.entries.map(e => [e.assetId, e.amountUsd6]))) : null;
  const quotedLeft = d?.entries.filter(e => e.status === 'quoted' && !e.error).length ?? 0;
  const bought = d?.entries.filter(e => e.status === 'bought') ?? [];
  const open = d?.entries.filter(e => e.status !== 'bought') ?? [];
  const canSwap = d && (d.status === 'swap_ready' || d.status === 'swapping' || d.status === 'failed' || d.status === 'done_partial');
  const stages = d && bi(d.bridgeUsd6) > 0n ? STAGES : [];
  const cctpStuck = d && (d.status === 'attesting' || d.status === 'minting' || (d.status === 'bridging' && !!d.links.arc));
  const needsNewBuy = d?.status === 'bridging' && !d.links.arc;
  const showRetry = !!(d && (d.error || cctpStuck || open.some(e => e.status === 'paused' || e.status === 'waiting') || d.status === 'failed' || d.status === 'done_partial'));
  const batchErr = pipelineCopy(d?.error);
  const kicker = !d ? 'Loading…' : d.status === 'done' ? 'In your wallet' : d.status === 'failed' ? 'Paused — tap Retry to continue'
    : d.status === 'bridging' ? 'Waiting for your Arc approval' : d.status === 'attesting' ? 'Circle is attesting the transfer · usually under a minute'
    : d.status === 'minting' ? 'Delivering USDC on Solana' : 'Sign each swap to finish';
  const market = d?.trigger === 'market' ? d.entries[0] : undefined; // D35: a Markets buy is one asset, no jars
  const marketBack = market ? `/markets/${encodeURIComponent(market.assetId)}` : null;

  return <Screen dock={<>
    {needsNewBuy && <Btn lg label="Start a new buy" onPress={() => navigate(marketBack ? `${marketBack}?trade=buy` : '/buy/review')} />}
    {showRetry && !needsNewBuy && <Btn lg busy={retrying} disabled={!!signing} label={retrying ? 'Retrying…' : 'Retry'} icon={<RefreshCw size={16} color={c.onPrimary} />} onPress={retryPipeline} />}
    <Btn lg kind={showRetry || needsNewBuy ? 'quiet' : 'primary'} label={market ? 'View in Holdings' : 'See what you own'} onPress={() => navigate(market ? `/holdings/${encodeURIComponent(market.assetId)}` : '/holdings')} />
    {bought[0] && <Btn kind="quiet" label="Share what I own" icon={<Share2 size={16} color={c.primaryText} />} onPress={() => navigate(`/holdings/${encodeURIComponent(bought[0].assetId)}`)} />}
  </>}>
    <FlowHead title={d?.status === 'done' ? (market ? 'Bought' : 'Buy done') : market ? `Buying ${market.token ?? assetName(market.assetId, market.name)}` : 'Buying'} back={marketBack ?? '/'} />
    <ErrorState error={b.error} onRetry={b.reload} />
    <View style={{ alignItems: 'center', gap: 8, paddingVertical: 12 }}>
      <T v="kicker" center>{kicker}</T>
      {market?.status === 'bought' ? <T v="hero" center>Bought{'\n'}{market.qty} {market.token}</T> : <T v="hero" center>{bought.length} of {d?.entries.length ?? '…'}{'\n'}bought</T>}
      {d && <T v="sub">{fmtUsd6(d.boughtUsd6)} of {fmtUsd6(d.totalUsd6)} · {elapsed(d.startedAt)}</T>}
    </View>
    {!!batchErr && <Note kind="error">{`${d?.status === 'attesting' || d?.status === 'minting' ? 'Still working: ' : ''}${batchErr}`}</Note>}
    {err && <Note kind="error">{err}</Note>}
    {!d && !b.error && <Skeleton h={180} />}
    {swappable && <FeePicker views={views} loading={fo.loading} error={!!fo.error} onReload={fo.reload} value={feeMode} disabled={!!signing} onPick={pickMode} />}
    {swappable && feeMode && !armed && quotedLeft > 0 && <Btn lg disabled={!!signing || retrying} onPress={() => { haptic('medium'); setArmed(true); }}
      label={`Sign and buy · ${feeMode === 'legacy' ? 'Ownback pays gas' : views?.find(v => v.mode === feeMode)?.title ?? 'gas picked'}`} />}
    {d && <Card pad={false}>
      {stages.map(st => {
        const done = st.doneAfter.includes(d.status);
        const active = !done && ((st.key === 'arc' && d.status === 'bridging') || (st.key === 'attest' && d.status === 'attesting') || (st.key === 'mint' && d.status === 'minting'));
        const link = st.key === 'arc' ? d.links.arc : st.key === 'mint' ? d.links.mint : undefined;
        return <HStack key={st.key} gap={12} style={{ padding: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line, alignItems: 'flex-start' }}>
          <StepIcon state={done ? 'done' : active ? 'active' : 'todo'} />
          <View style={{ flex: 1, gap: 2 }}>
            <T v="body" bold>{st.label}</T>
            <T v="small">{st.key === 'arc' ? fmtUsd6(d.bridgeUsd6) : active && d.error ? pipelineCopy(d.error) : active ? 'In progress' : done ? 'Done' : 'Waiting'}</T>
            {link && <LinkText label={st.key === 'arc' ? 'Arc explorer' : 'Solscan'} url={link} />}
          </View>
        </HStack>;
      })}
      {d.entries.map(e => {
        const name = assetName(e.assetId, e.name);
        const busy = signing === e.assetId || e.status === 'sent';
        const on = e.exchange ? ` · on ${e.exchange}` : '';
        const sub = e.status === 'bought' ? `${e.qty} ${e.token ?? ''} at ${fmtUsd6(e.fillPriceUsd6 ?? '0')}${on}`
          : busy ? 'Approve, then confirming on Solana…' : e.status === 'paused' ? (pipelineCopy(e.error) || "Didn't go through") : canSwap ? (feeMode ? `Ready to sign${on}` : 'Pick how to pay gas above') : 'Waits for USDC on Solana';
        return <HStack key={e.assetId} gap={12} style={{ padding: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }}>
          {e.status === 'bought' ? <StepIcon state="done" /> : busy ? <StepIcon state="active" /> : <Monogram name={name} icon={e.icon} tone={toneFor(e.assetId)} size={32} />}
          <View style={{ flex: 1, gap: 2 }}>
            <T v="body" bold>Buy {e.token ?? name}</T><T v="small">{sub}</T>
            {e.explorerUrl && <LinkText label="Solscan" url={e.explorerUrl} />}
          </View>
          <View style={{ alignItems: 'flex-end', gap: 6 }}>
            <T v="body" bold>{fmtUsd6(e.spentUsd6 ?? e.amountUsd6)}</T>
            {canSwap && !busy && e.status !== 'bought' && <Btn small kind="secondary" disabled={!!signing || retrying || !feeMode}
              label={e.status === 'quoted' && !e.error ? 'Sign and buy' : 'Retry'} onPress={() => (e.error?.startsWith('ROUTE_CHANGED') ? setRouteChanged(e) : void swapOne(e))} />}
          </View>
        </HStack>;
      })}
    </Card>}
    {d && d.status !== 'done' && <T v="small" center>You can leave this screen; the transfer keeps going. Come back from Activity to sign the swaps.</T>}
    {market && (d?.status === 'failed' || market.status === 'paused') && bi(d?.bridgeUsd6) > 0n && <Note kind="warn">{`Your ${fmtUsd6(d!.bridgeUsd6)} is safe as USDC in your Solana wallet. Retry the swap, or keep it for your next trade.`}</Note>}
    <Sheet open={!!routeChanged} onClose={() => setRouteChanged(null)} title="Route changed">
      <T v="sub">{routeChanged?.exchange ?? 'The exchange you picked'} can&apos;t fill your {routeChanged?.token ?? 'buy'} at a fair price any more. Nothing was bought, and your USDC is still in your Solana wallet.</T>
      <Btn lg label="Buy at the best price" icon={<ArrowRight size={18} color={c.onPrimary} />} onPress={() => { const e = routeChanged!; setRouteChanged(null); void swapOne(e, true); }} />
      <Btn kind="quiet" label="Not now" onPress={() => setRouteChanged(null)} />
    </Sheet>
  </Screen>;
}

/** Sell from Holdings (when Markets is off). */
export function SellReview({ assetId }: { assetId: string }) {
  const { navigate } = useApp();
  const [qty, setQty] = useState('');
  const [qtyApplied, setQtyApplied] = useState<string | undefined>();
  const r = useApi(`sell:${assetId}:${qtyApplied ?? 'all'}`, () => api.sellsReview(assetId, qtyApplied));
  const [phase, setPhase] = useState<'idle' | 'building' | 'signing' | 'submitting'>('idle');
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (r.data && !qty) setQty(r.data.qty); }, [r.data, qty]);
  const d = r.data;
  const dirty = !!d && qty.trim() !== '' && qty.trim() !== d.qty;
  const sell = async () => {
    if (!d) return;
    setErr(null); setPhase('building');
    try {
      const start = await api.sell(assetId, d.qty, 'holding');
      if (start.action) { setPhase('signing'); const signed = await signAction(start.action); setPhase('submitting'); await api.sellSubmit(start.sellId, signed.signedTx!); }
      refreshAll(); navigate(`/sell/${start.sellId}`, { replace: true });
    } catch (e) { setPhase('idle'); setErr(errorCopy(codeOf(e))); r.reload(); }
  };
  const label = phase === 'building' ? 'Getting the best route…' : phase === 'signing' ? 'Approve in wallet…' : phase === 'submitting' ? 'Confirming on Solana…' : null;
  return <Screen dock={d ? <>
    {err && <Note kind="error">{err}</Note>}
    {label ? <Btn lg busy label={label} /> : dirty ? <Btn lg label="Update quote" onPress={() => { setQtyApplied(qty.trim()); setErr(null); }} /> : <ConfirmAction label={`Sell · ${fmtUsd6(d.estUsdcUsd6)}`} onConfirm={sell} />}
  </> : undefined}>
    <FlowHead title="Sell" back={`/holdings/${encodeURIComponent(assetId)}`} />
    <ErrorState error={r.error} onRetry={r.reload} />
    {r.loading && !d && <SkeletonList rows={3} />}
    {d && <>
      <Card>
        <Lines rows={[['You hold', `${d.heldQty} ${d.token}`], ['Selling', `${d.qty} ${d.token}`], ['You get about', `${fmtUsd6(d.estUsdcUsd6)} USDC`], ['Route cost', `${fmtUsd6(d.fees.totalUsd6)} (${(d.fees.pctBps / 100).toFixed(2)}%)`]]} />
        <T v="mono">mint {d.mint.slice(0, 4)}…{d.mint.slice(-4)} · {d.decimals} decimals · market {fmtUsd6(d.priceUsd6)}</T>
      </Card>
      <HStack style={{ alignItems: 'flex-end' }}>
        <Field label="Quantity to sell" keyboardType="decimal-pad" value={qty} editable={phase === 'idle'} onChangeText={setQty} />
        <Chip label="Max" disabled={phase !== 'idle'} onPress={() => { setQty(d.heldQty); setQtyApplied(d.heldQty); }} />
      </HStack>
      <T v="small">USDC lands in your Solana wallet. You can move it to Arc from Holdings.</T>
    </>}
  </Screen>;
}

export function SellDone({ sellId }: { sellId: string }) {
  const { navigate } = useApp();
  const s = useApi(`sellDone:${sellId}`, () => api.sellProgress(sellId), { pollMs: 2000 });
  const d = s.data;
  const done = d?.status === 'done' || d?.status === 'failed';
  useEffect(() => { if (done) { refreshAll(); if (d?.status === 'done') haptic('success'); } }, [done, d?.status]);
  return <Screen dock={<>
    <Btn lg label="Back to holdings" onPress={() => navigate('/holdings')} />
    {MARKETS && d?.assetId && <Btn kind="secondary" label={`Back to ${assetName(d.assetId)}`} onPress={() => navigate(`/markets/${encodeURIComponent(d.assetId)}`)} />}
  </>}>
    <FlowHead title={d?.status === 'failed' ? 'Sell failed' : done ? 'Sold' : 'Selling'} back="/holdings" />
    <ErrorState error={s.error} onRetry={s.reload} />
    <View style={{ alignItems: 'center', gap: 10, paddingVertical: 24 }}>
      {done ? <StepIcon state={d?.status === 'failed' ? 'failed' : 'done'} /> : <StepIcon state="active" />}
      <T v="kicker" center>{d?.status === 'failed' ? 'Nothing was sold' : done ? 'USDC in your Solana wallet' : 'Confirming on Solana'}</T>
      <T v="hero" center>{d?.receivedUsd6 && done ? `Sold for\n${fmtUsd6(d.receivedUsd6)}` : d?.status === 'failed' ? 'Try again' : 'Selling…'}</T>
      {d?.error && <Note kind="error">{d.error}</Note>}
      {d?.exchange && d.status === 'done' && <T v="sub">Sold on {d.exchange}</T>}
      {d?.explorerUrl && <LinkText label="View on Solscan" url={d.explorerUrl} />}
    </View>
  </Screen>;
}
