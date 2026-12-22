/** Port of frontend/components/screens/markets.tsx: the Markets list, the asset page and its buy/sell forms. */
import * as Clipboard from 'expo-clipboard';
import { ChevronRight, Copy, Search, Star } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';
import { api, type Candle, type ChartRange, type FeeMode, type MarketBuyReview, type MarketDetail, type NetworkFees, type SellReview, type SellSize } from '../../../frontend/lib/api';
import { assetName, toneFor } from '../../../frontend/lib/assets';
import { errorCopy, marketCopy as copy } from '../../../frontend/lib/copy';
import { ago, change, estQty, fmtBps, fmtCompact, fmtFee, fmtPrice, filterMarkets, isStale, isThin, pctOfUsd6, qtyValueUsd6, signedUsd, sortMarkets, sparkPoints, usMarketCopy } from '../../../frontend/lib/markets';
import { dollarsToUsd6, usd6ToDollarsInput } from '../../../frontend/lib/amounts';
import { fmtUsd6 } from '../../../frontend/lib/money';
import { signAction } from '../../../frontend/lib/sign-action';
import { refreshAll, useApi } from '../../../frontend/lib/use-api';
import { ArcPlanSheet, MIN_BUY_USD6, SafeNote, bi, codeOf, detailsOf } from '../common';
import { useApp } from '../nav';
import { useTheme } from '../theme';
import { Btn, Card, Chip, Chips, ConfirmAction, Empty, ErrorState, FlowHead, HStack, LinkText, Lines, Monogram, Note, Row, Screen, Section, Segmented, Sheet, Skeleton, SkeletonList, T, haptic } from '../ui';
import { FeePicker, lastGas, useBuyRunner } from './buy';
import { feeModeViews, gasForBatch } from '../../../frontend/lib/fee-modes';

const CHIPS: [string, string][] = [['all', 'All'], ['yours', 'Yours'], ['starred', 'Starred'], ['stock', 'Stocks'], ['index', 'Index funds'], ['commodity', 'Commodities']];
const RANGES: ChartRange[] = ['1D', '1W', '1M', '3M', '1Y', 'ALL'];
const rangeWord: Record<ChartRange, string> = { '1D': 'today', '1W': 'past week', '1M': 'past month', '3M': 'past 3 months', '1Y': 'past year', ALL: 'all time' };
const open = (id: string) => `/markets/${encodeURIComponent(id)}`;
// shortcut: stars live in memory only (no localStorage in RN); persist via SecureStore/AsyncStorage if users ask.
const starred = new Set<string>();

function useChangeColor() {
  const { c } = useTheme();
  return (cls?: 'up' | 'dn' | 'flat') => cls === 'up' ? c.good : cls === 'dn' ? c.bad : c.muted;
}

function Spark({ values, up }: { values: string[]; up: boolean | null }) {
  const { c } = useTheme();
  const pts = sparkPoints(values);
  if (!pts) return <View style={{ width: 48 }} />;
  return <Svg width={48} height={20}><Polyline points={pts} fill="none" stroke={up == null ? c.muted : up ? c.good : c.bad} strokeWidth={1.5} /></Svg>;
}

function Pill({ bps }: { bps: number | null | undefined }) {
  const col = useChangeColor();
  const ch = change(bps);
  return ch ? <T v="small" bold color={col(ch.cls)}>{ch.text}</T> : null;
}

export function Markets() {
  const { navigate } = useApp();
  const { c } = useTheme();
  const col = useChangeColor();
  const m = useApi('markets', api.markets);
  const [q, setQ] = useState('');
  const [chip, setChip] = useState('all');
  const [showAll, setShowAll] = useState(false);
  const items = m.data?.items ?? [];
  const shown = useMemo(() => sortMarkets(filterMarkets(items, q, chip, starred, 'all', showAll), 'popular'), [items, q, chip, showAll]);
  const held = items.filter(i => i.held);
  return <Screen>
    <FlowHead title="Markets" back="/" />
    {m.data && <T v="small" bold color={m.data.usMarket === 'open' ? c.good : c.muted}>{usMarketCopy[m.data.usMarket]}</T>}
    {!m.data && <ErrorState error={m.error} onRetry={m.reload} />}
    <HStack style={{ backgroundColor: c.surface, borderRadius: 14, borderWidth: 1, borderColor: c.line, paddingHorizontal: 12 }}>
      <Search size={16} color={c.muted} />
      <TextInput value={q} onChangeText={setQ} placeholder={`Search ${items.length || ''} assets: Apple, AAPL, gold…`} placeholderTextColor={c.muted}
        accessibilityLabel="Search markets" autoCorrect={false} clearButtonMode="while-editing" style={{ flex: 1, paddingVertical: 12, color: c.ink, fontSize: 16 }} />
    </HStack>
    <Chips>{CHIPS.filter(([k]) => k !== 'yours' || held.length).map(([k, label]) => <Chip key={k} label={`${label}${k === 'yours' ? ` · ${held.length}` : ''}`} on={chip === k} onPress={() => setChip(k)} />)}</Chips>
    {!m.data && m.loading && <SkeletonList rows={8} />}
    {held.length > 0 && chip === 'all' && !q && <Section title="Your assets">
      <Chips>{held.map(i => { const ch = change(i.change24hBps); return <Card key={i.assetId} style={{ minWidth: 120 }}>
        <Row title={i.token} sub={fmtUsd6(i.positionUsd6)} end={ch ? <T v="small" bold color={col(ch.cls)}>{ch.text}</T> : undefined} onPress={() => navigate(open(i.assetId))} />
      </Card>; })}</Chips>
    </Section>}
    {m.data && !q && chip === 'all' && <T v="small">{showAll ? `Showing all ${shown.length}` : `${shown.length} easy to trade`} · <LinkText label={showAll ? 'Only easy to trade' : `Show all ${items.length}`} onPress={() => setShowAll(v => !v)} /></T>}
    {m.data && (shown.length ? <Card pad={false}>{shown.map(i => {
      const name = assetName(i.assetId, i.name);
      const sub = `${i.token}${i.priceUsd6 == null ? ' · No live price' : isThin(i) ? ` · ${copy.thin}` : isStale(i.priceAt) ? ` · ${ago(i.priceAt)}` : i.exchanges ? ` · ${i.exchanges} exchange${i.exchanges === 1 ? '' : 's'}` : ''}`;
      return <Row key={i.assetId} lead={<Monogram name={name} icon={i.icon} tone={toneFor(i.assetId)} size={36} />} title={name} sub={sub}
        end={<HStack><Spark values={i.spark} up={i.change24hBps == null ? null : i.change24hBps >= 0} /><View style={{ alignItems: 'flex-end' }}><T v="body" bold color={isStale(i.priceAt) || isThin(i) ? c.muted : c.ink}>{fmtPrice(i.priceUsd6)}</T><Pill bps={i.change24hBps} /></View></HStack>}
        onPress={() => navigate(open(i.assetId))} />;
    })}</Card> : <Empty title={q ? copy.noMatch(q) : chip === 'starred' ? 'Nothing starred yet' : 'Nothing here'} body={chip === 'starred' ? 'Tap the star on an asset to keep it here.' : undefined} />)}
    <T v="small">{copy.legal}</T>
  </Screen>;
}

function withLive(candles: Candle[], live: string | null | undefined): Candle[] {
  const last = candles[candles.length - 1];
  if (!last || !live || bi(live) <= 0n) return candles;
  const v = bi(live);
  return [...candles.slice(0, -1), { ...last, c: live, h: bi(last.h) > v ? last.h : live, l: bi(last.l) < v ? last.l : live }];
}

// shortcut: a plain close-price line (no candles view, no touch scrubbing); add a gesture layer if users ask.
function LineChart({ candles }: { candles: Candle[] }) {
  const { c } = useTheme();
  const [w, setW] = useState(0);
  const h = 200;
  const nums = candles.map(x => Number(x.c)).filter(n => n > 0);
  const min = Math.min(...nums), max = Math.max(...nums), span = max - min || 1;
  const up = nums[nums.length - 1] >= nums[0];
  const pts = w && nums.length > 1 ? nums.map((n, i) => `${((i / (nums.length - 1)) * w).toFixed(1)},${(h - 6 - ((n - min) / span) * (h - 12)).toFixed(1)}`).join(' ') : '';
  return <View onLayout={e => setW(e.nativeEvent.layout.width)} style={{ height: h }}>
    {pts ? <Svg width={w} height={h}><Polyline points={pts} fill="none" stroke={up ? c.good : c.bad} strokeWidth={2} /></Svg> : null}
  </View>;
}

export function MarketAsset({ id, trade, trades }: { id: string; trade?: 'buy' | 'sell'; trades?: boolean }) {
  const { navigate, notify } = useApp();
  const { c } = useTheme();
  const col = useChangeColor();
  const d = useApi(`market:${id}`, () => api.market(id));
  const p = useApi(`mprice:${id}`, () => api.marketPrices([id]), { pollMs: 10_000 });
  const [range, setRange] = useState<ChartRange>('1D');
  const cd = useApi(`candles:${id}:${range}`, () => api.candles(id, range));
  const lastCandles = useRef<Candle[]>([]);
  if (cd.data?.candles.length) lastCandles.current = cd.data.candles;
  const [sheet, setSheet] = useState<'buy' | 'sell' | null>(trade ?? null);
  const [allTrades, setAllTrades] = useState(!!trades);
  const [star, setStar] = useState(starred.has(id));
  const md = d.data;
  const livePx = p.data?.prices[id];
  const price = livePx?.priceUsd6 ?? md?.priceUsd6 ?? null;
  const priceAt = livePx?.priceAt ?? md?.priceAt ?? null;
  const candles = useMemo(() => withLive(cd.data?.candles.length ? cd.data.candles : lastCandles.current, price), [cd.data, price]);
  const name = assetName(id, md?.name);

  if (d.error && !md && (d.error.code === 'NOT_FOUND' || d.error.code === 'FEATURE_OFF')) {
    return <Screen><FlowHead title="Markets" back="/markets" />
      <Empty title={copy.notListed} body="Only tokens we've verified on-chain are listed."><Btn label="Browse Markets" onPress={() => navigate('/markets')} /></Empty></Screen>;
  }
  const rangeBps = range === '1D' ? (livePx?.change24hBps ?? md?.change24hBps ?? null)
    : candles.length > 1 && bi(candles[0].o) > 0n ? Number(((bi(price ?? candles[candles.length - 1].c) - bi(candles[0].o)) * 10_000n) / bi(candles[0].o)) : null;
  const ch = change(rangeBps);
  const toggleStar = () => { if (starred.has(id)) starred.delete(id); else starred.add(id); setStar(starred.has(id)); haptic(); };
  const pnl = md?.position ? signedUsd(md.position.pnlUsd6) : null;

  return <Screen dock={md ? <HStack>
    {Number(md.position?.freeQty ?? md.position?.qty ?? 0) > 0 && <Btn kind="secondary" label="Sell" style={{ flex: 1 }} onPress={() => setSheet('sell')} />}
    <Btn label={md.tradable.buy ? 'Buy' : md.tradable.reason === 'relay_off' ? copy.relayOff : copy.notTradable} disabled={!md.tradable.buy} style={{ flex: 1 }} onPress={() => setSheet('buy')} />
  </HStack> : undefined}>
    <FlowHead title={name} kicker={md ? `${md.token} · Solana` : undefined} back="/markets"
      right={<Btn small kind="quiet" label="" a11y={star ? 'Unstar' : 'Star'} icon={<Star size={20} color={star ? c.accent : c.muted} fill={star ? c.accent : 'none'} />} onPress={toggleStar} />} />
    <ErrorState error={md ? null : d.error} onRetry={d.reload} />
    {md ? <T v="hero">{price ? fmtPrice(price) : copy.priceUnavailable}</T> : <Skeleton h={44} />}
    <HStack>
      {ch && <T v="body" bold color={col(ch.cls)}>{ch.text}</T>}
      <T v="small">{rangeWord[range]}</T>
      {priceAt && Date.now() - new Date(priceAt).getTime() > 10_000 && <T v="small" color={isStale(priceAt) ? c.warn : c.muted}>· {isStale(priceAt) ? `Price from ${ago(priceAt)}` : `Updated ${ago(priceAt)}`}</T>}
    </HStack>
    <Card>
      {cd.data?.reason === 'not_enough_history' ? <T v="body" bold center>{copy.noHistory}</T>
        : cd.data?.reason === 'upstream' && !candles.length ? <><T v="body" bold center>{copy.chartDown}</T><T v="small" center>{copy.chartDownSub}</T></>
        : candles.length > 1 ? <View style={{ opacity: cd.loading ? 0.5 : 1 }}><LineChart candles={candles} /></View> : <Skeleton h={200} />}
      <Segmented<ChartRange> value={range} onChange={setRange} options={RANGES.map(r => [r, r === 'ALL' ? 'All' : r])} />
      {cd.data?.stale && candles.length > 1 && <T v="small">Showing the last saved chart.</T>}
    </Card>
    {md?.position && <Card>
      <Lines rows={[['You own', `${md.position.qty} ${md.token}`], ['Value', fmtUsd6(md.position.valueUsd6)], ['Avg cost', bi(md.position.avgCostUsd6) > 0n ? fmtPrice(md.position.avgCostUsd6) : '—'],
        ['Return', pnl ? <T v="body" bold color={col(pnl.cls)}>{pnl.text}{md.position.pnlBps != null ? ` · ${fmtBps(md.position.pnlBps)}` : ''}</T> : '—']]} />
      <LinkText label="In Holdings" onPress={() => navigate(`/holdings/${encodeURIComponent(id)}`)} />
    </Card>}
    {md && <Card>
      <Lines rows={[['Liquidity', fmtCompact(md.liquidityUsd6)], ['24h volume', fmtCompact(md.volume24hUsd6)], ['Issuer', md.issuer ?? '—'], ['Routed by', 'Jupiter'],
        ['Mint', <T key="m" v="mono" color={c.primaryText} style={{ textDecorationLine: 'underline' }}>{`${md.mint.slice(0, 4)}…${md.mint.slice(-4)}`}</T>], ['Decimals', String(md.decimals)], ['Chain', 'Solana']]} />
      <Btn small kind="quiet" label="Copy mint address" icon={<Copy size={14} color={c.primaryText} />} onPress={() => { void Clipboard.setStringAsync(md.mint).then(() => notify('Mint copied')); }} />
    </Card>}
    {md && (md.exchanges?.length ?? 0) > 0 && <Section title="Exchanges">
      <Card pad={false}>{md.exchanges!.map(e => <Row key={e.key} title={e.key} sub={`${e.pools} pool${e.pools === 1 ? '' : 's'} · Liquidity ${fmtCompact(e.liquidityUsd6)} · 24h vol ${fmtCompact(e.volume24hUsd6)}${e.quotable ? '' : ' · best route only'}`}
        end={<T v="body" bold>{e.priceUsd6 ? fmtPrice(e.priceUsd6) : '—'}</T>} />)}</Card>
      <T v="small">Liquidity and volume count pools paired with USDC, USDT or SOL holding at least $1,000. Buys use the best price across all of them.</T>
    </Section>}
    {md && <View style={{ gap: 8 }}>
      <T v="sub">Tracks {name}{md.ticker ? ` (${md.ticker})` : ''}. {md.issuer === 'Ondo' ? 'Issued by Ondo Global Markets on Solana.' : 'Issued by Backed as an xStock on Solana.'}</T>
      <LinkText label="Solscan" url={md.links.mint} />
      {isThin(md) && <Note kind="warn">{copy.thinHint}</Note>}
      {md.usMarket !== 'open' && <Note>{usMarketCopy[md.usMarket]}. {copy.closedHint}</Note>}
    </View>}
    {md && md.recent.length > 0 && <Section title="Your trades" right={<LinkText label={md.recent.length > 5 ? `View all ${md.recent.length}` : 'Details'} onPress={() => setAllTrades(true)} />}>
      <Card pad={false}>{md.recent.slice(0, 5).map((t, i) => <Row key={i} title={`${t.kind === 'buy' ? 'Bought' : 'Sold'} ${t.qty} ${md.token}`}
        sub={`${when(t.at)} · ${sourceWord[t.source]}${t.priceUsd6 ? ` · at ${fmtPrice(t.priceUsd6)}` : ''}${t.exchange ? ` · on ${t.exchange}` : ''}`}
        end={<T v="body" bold>{fmtUsd6(t.amountUsd6)}</T>} onPress={() => navigate(t.link)} chevron />)}</Card>
    </Section>}
    {!md && d.loading && <Skeleton h={160} />}
    <T v="small">{copy.legal}</T>

    <Sheet open={!!sheet && !!md} onClose={() => setSheet(null)} title={`${sheet === 'sell' ? 'Sell' : 'Buy'} ${name}`}>
      {md && <>
        <Segmented<'buy' | 'sell'> value={sheet ?? 'buy'} onChange={m => { if (m === 'buy' || md.position) setSheet(m); }} options={md.position ? [['buy', 'Buy'], ['sell', 'Sell']] : [['buy', 'Buy']]} />
        {sheet === 'sell' && md.position ? <SellForm d={md} livePrice={price} /> : <BuyForm d={md} livePrice={price} />}
      </>}
    </Sheet>
    <Sheet open={allTrades && !!md} onClose={() => setAllTrades(false)} title={`Your ${md?.token ?? name} trades`}>
      {md?.recent.map((t, i) => <Card key={i}>
        <T v="body" bold>{`${t.kind === 'buy' ? 'Bought' : 'Sold'} ${t.qty} ${md.token} · ${fmtUsd6(t.amountUsd6)}`}</T>
        <Lines rows={[[t.kind === 'buy' ? 'Started' : 'Placed', new Date(t.at).toLocaleString()], ...(t.doneAt ? [['Settled', new Date(t.doneAt).toLocaleString()] as [string, string]] : []),
          ...(t.priceUsd6 ? [['Price', `${fmtPrice(t.priceUsd6)} per ${md.token}`] as [string, string]] : []), ['Source', sourceWord[t.source]], ['Exchange', t.exchange ?? 'Best price (any exchange)']]} />
        <HStack gap={16}>
          {t.txs?.arc && <LinkText label="Arc explorer" url={t.txs.arc} />}
          {t.txs?.solana && <LinkText label="Solscan" url={t.txs.solana} />}
          <LinkText label="Status" onPress={() => { setAllTrades(false); navigate(t.link); }} />
        </HStack>
      </Card>)}
    </Sheet>
  </Screen>;
}

const sourceWord = { jar: 'From jar', market: 'Market', holding: 'From Holdings' } as const;
const when = (iso: string) => new Date(iso).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function CostLines({ fee, amountUsd6, network, gas }: { fee: string; amountUsd6: string; network?: NetworkFees; gas?: ReactNode }): [string, ReactNode][] {
  return [['Swap fee', fmtFee(fee, amountUsd6)],
    ...(network?.arcUsd6 && BigInt(network.arcUsd6) > 0n ? [['Arc network', `${BigInt(network.arcUsd6) < 10_000n ? 'Under $0.01' : `≈ ${fmtUsd6(network.arcUsd6)}`} from your Arc USDC`] as [string, string]] : []),
    ['Solana network', gas ?? (network?.solanaPaidBy === 'buyer' ? 'You pick at signing: USDC, SOL or gasless' : 'Paid by Ownback')]];
}

const QUOTE_EVERY_S = 15;
/** Re-runs `fn` when `key` changes (after `ms` quiet) and every `everyS` seconds while `enabled`. Returns seconds to next refresh. */
function useDebouncedQuote(key: string, enabled: boolean, fn: () => void, ms = 250, everyS = QUOTE_EVERY_S) {
  const f = useRef(fn); f.current = fn;
  const [left, setLeft] = useState(everyS);
  useEffect(() => { if (!enabled) return; const t = setTimeout(() => { f.current(); setLeft(everyS); }, ms); return () => clearTimeout(t); }, [key, enabled, ms, everyS]);
  useEffect(() => {
    if (!enabled) return;
    const t = setInterval(() => setLeft(s => { if (s <= 1) { f.current(); return everyS; } return s - 1; }), 1000);
    return () => clearInterval(t);
  }, [enabled, everyS]);
  return left;
}

function AmountInput({ value, onChange, disabled, prefix, suffix, label }: { value: string; onChange: (v: string) => void; disabled?: boolean; prefix?: string; suffix?: string; label: string }) {
  const { c } = useTheme();
  return <HStack style={{ justifyContent: 'center' }}>
    {prefix && <T v="hero" color={c.muted}>{prefix}</T>}
    <TextInput value={value} editable={!disabled} onChangeText={t => onChange(t.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" accessibilityLabel={label} placeholder="0.00" placeholderTextColor={c.muted}
      style={{ fontSize: 40, fontWeight: '700', color: c.ink, minWidth: 80, textAlign: 'center' }} />
    {suffix && <T v="h" color={c.muted}>{suffix}</T>}
  </HStack>;
}

function BuyForm({ d, livePrice }: { d: MarketDetail; livePrice: string | null }) {
  const { navigate } = useApp();
  const [amt, setAmt] = useState('10.00');
  const [review, setReview] = useState<MarketBuyReview | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const usd6 = dollarsToUsd6(amt);
  const max = bi(d.funds.maxBuyUsd6);
  const tooMuch = !!usd6 && bi(usd6) > max;
  const local = !amt.trim() ? null : usd6 == null ? copy.enterAmount : bi(usd6) < MIN_BUY_USD6 ? copy.minBuy : tooMuch ? copy.haveFree(fmtUsd6(max)) : null;
  const valid = !!usd6 && !local;
  const seq = useRef(0);
  const quote = useCallback(async () => {
    if (!usd6) return;
    const n = ++seq.current; // only the newest answer may land
    setQuoting(true);
    try { const r = await api.marketBuyReview(d.assetId, usd6); if (n === seq.current) { setReview(r); setErr(null); } }
    catch (e) {
      if (n !== seq.current) return;
      const code = codeOf(e); const det = detailsOf(e);
      setReview(null);
      setErr(code === 'UPSTREAM' ? copy.noRoute : code === 'INSUFFICIENT_FREE' && det?.availableUsd6 ? copy.haveFree(fmtUsd6(det.availableUsd6)) : errorCopy(code));
    } finally { if (n === seq.current) setQuoting(false); }
  }, [d.assetId, usd6]);
  const runner = useBuyRunner(e => {
    const code = codeOf(e);
    if (code === 'QUOTE_EXPIRED' || code === 'PRICE_MOVED') { setNote(copy.priceMoved); void quote(); return; }
    setErr(code === 'CHALLENGE_FAILED' ? copy.cancelled : code === 'KEEPER_DISABLED' ? copy.relayOff : errorCopy(code));
  });
  const idle = runner.phase === 'idle';
  const left = useDebouncedQuote(`${usd6}`, valid && idle && d.tradable.buy, quote);
  const row = review?.row;
  const fresh = !!review && !!usd6 && review.row.amountUsd6 === usd6;
  // D50: pick how Solana gas is paid here, before Buy; tapping Buy is the go-ahead to sign with it.
  const { c } = useTheme();
  const [gas, setGas] = useState<FeeMode | null>(null);
  const [gasOpen, setGasOpen] = useState(false);
  const fo = useApi(row && fresh && row.selectable ? `feeopt:${d.assetId}:${row.amountUsd6}` : null, () => api.feeOptions(d.assetId, row!.amountUsd6));
  const gasViews = fo.data && row ? feeModeViews(fo.data, { [d.assetId]: row.amountUsd6 }) : null;
  const usable = (m: FeeMode | null) => gasViews?.find(v => v.mode === m && v.available);
  const gasView = usable(gas) ?? usable(lastGas.mode) ?? gasViews?.find(v => v.available); // their pick, else last used, else the first that works
  const gasRow = gasViews && <Pressable onPress={() => setGasOpen(true)} accessibilityRole="button" accessibilityLabel={`Solana gas: ${gasView?.title ?? 'none available'}. Change`} hitSlop={8} style={{ flexShrink: 1, marginLeft: 12, alignItems: 'flex-end' }}>
    <HStack gap={4}><T v="body" bold color={c.primaryText}>{gasView?.title ?? 'No way to pay gas right now'}</T><ChevronRight size={14} color={c.primaryText} /></HStack>
    <T v="small">{gasView?.sub ?? 'Tap to see why'}</T>
  </Pressable>;
  if (!d.tradable.buy) return <Note kind="error">{d.tradable.reason === 'relay_off' ? copy.relayOff : copy.noRoute}</Note>;
  const setA = (v: string) => { setAmt(v); setNote(null); };
  return <View style={{ gap: 12 }}>
    <AmountInput value={amt} onChange={setA} disabled={!idle} prefix="$" label="Amount in US dollars" />
    <T v="sub" center>{row && fresh && row.selectable ? `≈ ${row.estQty} ${row.token ?? d.token}` : valid && estQty(usd6, livePrice) ? `≈ ${estQty(usd6, livePrice)} ${d.token}` : quoting ? 'Getting a price…' : ' '}</T>
    <Chips>
      {['5', '10', '25', '50'].map(v => <Chip key={v} label={`$${v}`} on={amt === `${v}.00`} disabled={!idle} onPress={() => setA(`${v}.00`)} />)}
      {[25, 50].map(p => { const v = pctOfUsd6(d.funds.maxBuyUsd6, p); return <Chip key={p} label={`${p}%`} on={usd6 === v} disabled={!idle || bi(v) < MIN_BUY_USD6} onPress={() => setA(usd6ToDollarsInput(v))} />; })}
      <Chip label="Max" on={usd6 === d.funds.maxBuyUsd6} disabled={!idle || max < MIN_BUY_USD6} onPress={() => setA(usd6ToDollarsInput(d.funds.maxBuyUsd6))} />
    </Chips>
    <T v="small" center>{fmtUsd6(d.funds.maxBuyUsd6)} available to buy with</T>
    {local && <Note kind="error">{local}</Note>}
    {tooMuch && <LinkText label="Add funds" onPress={() => navigate('/funds')} />}
    {!local && row && fresh && review && <Card><Lines rows={[
      ['Price', `${fmtPrice(row.price.usd6PerUnit)} per ${row.token ?? d.token}`],
      ...(row.minQty && row.minQty !== '0' ? [['Least you get', `${row.minQty} ${row.token ?? d.token}`] as [string, string]] : []),
      ...CostLines({ fee: row.fees.totalUsd6, amountUsd6: row.amountUsd6, network: bi(review.funding.bridgeUsd6) > 0n ? review.network : { solanaPaidBy: review.network?.solanaPaidBy ?? 'buyer' }, gas: gasRow || undefined }),
      ['Pays from', bi(review.funding.bridgeUsd6) > 0n ? `${fmtUsd6((bi(review.totalUsd6) - bi(review.funding.bridgeUsd6)).toString())} Solana + ${fmtUsd6(review.funding.bridgeUsd6)} from Arc` : 'Your Solana USDC'],
      ['Lands in', 'Your Solana wallet'],
    ]} /></Card>}
    {row && !row.selectable && row.reason === 'fees_high' && <Note kind="error">{copy.feesOver(fmtBps(row.fees.pctBps))}</Note>}
    {row && !row.selectable && row.reason === 'fees_high' && <LinkText label="Change fee limit" onPress={() => navigate('/settings')} />}
    {row && !row.selectable && row.reason === 'no_venue' && <Note kind="error">{copy.noRoute}</Note>}
    {err && <Note kind="error">{err}</Note>}
    {note && <Note>{note}</Note>}
    {valid && idle && review && <T v="small" center>New price in {left} s</T>}
    {runner.phaseLabel ? <Btn lg busy disabled label={runner.phaseLabel} />
      : valid && row?.selectable && fresh ? <ConfirmAction label={`Buy ${fmtUsd6(usd6)}`} onConfirm={() => { setErr(null); setNote(null); void runner.start(async () => { const s = await api.buy(review!.quoteId); if (gasView) gasForBatch.set(s.batchId, gasView.mode); return s; }); }} />
      : <Btn lg disabled busy={quoting} label={quoting ? 'Getting a price…' : `Buy ${usd6 ? fmtUsd6(usd6) : ''}`} />}
    <SafeNote />
    <Sheet open={gasOpen} onClose={() => setGasOpen(false)} title="Solana gas">
      <FeePicker views={gasViews} loading={fo.loading} error={!!fo.error} onReload={fo.reload} value={gasView?.mode ?? null} disabled={false} onPick={m => { if (m !== 'legacy') { setGas(m); lastGas.mode = m; } }} />
      <Btn lg label="Done" onPress={() => setGasOpen(false)} />
    </Sheet>
    <ArcPlanSheet {...runner.sheet} bridgeUsd6={review?.funding.bridgeUsd6} what={`then buys ${d.token}`} onApprove={() => { haptic('medium'); void runner.runArc(); }} onCancel={runner.cancel} />
  </View>;
}

/** Does this review answer the size on screen? A stale one must never be signed. */
function answers(r: SellReview | null, size: SellSize | null): boolean {
  if (!r || !size) return false;
  if (!r.request) return true;
  if (size.pct) return r.request.pct === String(size.pct);
  if (size.usd6) return r.request.usd6 === size.usd6;
  return r.request.qty === size.qty;
}

function SellForm({ d, livePrice }: { d: MarketDetail; livePrice: string | null }) {
  const { navigate } = useApp();
  const col = useChangeColor();
  const [by, setBy] = useState<'usd' | 'qty'>('usd');
  const [input, setInput] = useState('');
  const [pct, setPct] = useState<SellSize['pct']>(50);
  const [review, setReview] = useState<SellReview | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [phase, setPhase] = useState<'idle' | 'building' | 'signing' | 'submitting'>('idle');
  const [err, setErr] = useState<string | null>(null);
  const held = d.position?.freeQty ?? d.position?.qty ?? '0'; // stock locked in a loan can't be sold
  const typedUsd6 = by === 'usd' ? dollarsToUsd6(input) : null;
  const typedQty = by === 'qty' && /^\d*\.?\d+$/.test(input.trim()) ? input.trim() : null;
  const overQty = typedQty != null && Number(typedQty) > Number(held); // display check only; the server re-checks in base units
  const local = pct ? null : by === 'qty' && input.trim() && !typedQty ? copy.enterAmount : overQty ? copy.haveQty(held, d.token) : by === 'usd' && input.trim() && !typedUsd6 ? copy.enterAmount : null;
  const size: SellSize | null = local ? null : pct ? { pct } : typedUsd6 && BigInt(typedUsd6) > 0n ? { usd6: typedUsd6 } : typedQty && Number(typedQty) > 0 ? { qty: typedQty } : null;
  const key = JSON.stringify(size);
  const seq = useRef(0);
  const quote = useCallback(async () => {
    if (!size) return;
    const n = ++seq.current;
    setQuoting(true);
    try { const r = await api.sellsReview(d.assetId, size); if (n === seq.current) { setReview(r); setErr(null); } }
    catch (e) { if (n !== seq.current) return; setReview(null); const code = codeOf(e); setErr(code === 'VALIDATION' && d.position ? copy.haveQty(held, d.token) : code === 'UPSTREAM' ? copy.noRoute : errorCopy(code)); }
    finally { if (n === seq.current) setQuoting(false); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d.assetId, key]);
  const left = useDebouncedQuote(key, !!size && phase === 'idle', quote);
  const fresh = answers(review, size);
  const instant = pct ? null : typedUsd6 ? (estQty(typedUsd6, livePrice) ? `≈ ${estQty(typedUsd6, livePrice)} ${d.token}` : null) : typedQty ? (qtyValueUsd6(typedQty, livePrice) ? `≈ ${fmtUsd6(qtyValueUsd6(typedQty, livePrice))}` : null) : null;
  const capped = fresh && review && typedUsd6 && review.qty === review.heldQty && BigInt(typedUsd6) > BigInt(review.estUsdcUsd6);
  const sell = async () => {
    if (!review || !fresh) return;
    setErr(null); setPhase('building');
    try {
      // shortcut: always the best price (no D47 exchange pinning on mobile); port CompareExchanges if users ask.
      const start = await api.sell(d.assetId, review.qty, 'market');
      if (start.action) { setPhase('signing'); const s = await signAction(start.action); setPhase('submitting'); await api.sellSubmit(start.sellId, s.signedTx!); }
      refreshAll(); navigate(`/sell/${start.sellId}`);
    } catch (e) {
      const code = codeOf(e); setPhase('idle');
      setErr(code === 'CHALLENGE_FAILED' ? copy.cancelled : errorCopy(code)); void quote();
    }
  };
  const label = phase === 'building' ? 'Getting the best route…' : phase === 'signing' ? 'Approve in wallet…' : phase === 'submitting' ? 'Confirming on Solana…' : null;
  const pnl = signedUsd(review?.pnlUsd6);
  const switchTo = (m: 'usd' | 'qty') => {
    if (m === by) return;
    const carry = m === 'usd'
      ? (fresh && review ? usd6ToDollarsInput(review.estUsdcUsd6) : typedQty && qtyValueUsd6(typedQty, livePrice) ? usd6ToDollarsInput(qtyValueUsd6(typedQty, livePrice)!) : '')
      : (fresh && review ? review.qty : typedUsd6 ? estQty(typedUsd6, livePrice) ?? '' : '');
    setBy(m); setPct(undefined); setInput(carry);
  };
  const shownValue = pct ? (by === 'usd' ? (review && fresh ? usd6ToDollarsInput(review.estUsdcUsd6) : '') : review && fresh ? review.qty : '') : input;
  return <View style={{ gap: 12 }}>
    <Segmented<'usd' | 'qty'> value={by} onChange={switchTo} options={[['usd', '$ amount'], ['qty', 'Quantity']]} />
    <AmountInput value={shownValue} onChange={v => { setPct(undefined); setInput(v); }} disabled={phase !== 'idle'} prefix={by === 'usd' ? '$' : undefined} suffix={by === 'qty' ? d.token : undefined} label={by === 'usd' ? 'Dollars to sell' : `${d.token} to sell`} />
    <T v="sub" center>{fresh && review ? `${review.qty} of your ${review.heldQty} ${d.token} · ≈ ${fmtUsd6(review.estUsdcUsd6)}` : instant ?? (quoting ? 'Getting a price…' : `You have ${held} ${d.token} · ${fmtUsd6(d.position?.freeValueUsd6 ?? d.position?.valueUsd6 ?? '0')}`)}</T>
    <Chips>{([25, 50, 75, 100] as const).map(p => <Chip key={p} label={p === 100 ? 'Max' : `${p}%`} on={pct === p} disabled={phase !== 'idle'} onPress={() => setPct(p)} />)}</Chips>
    {local && <Note kind="error">{local}</Note>}
    {capped && <Note>That&apos;s more than you hold, so this sells all of it.</Note>}
    {review && <Card style={{ opacity: fresh ? 1 : 0.5 }}><Lines rows={[
      ['You get', `≈ ${fmtUsd6(review.estUsdcUsd6)} USDC`],
      ...(review.minUsdcUsd6 ? [['Least you get', `${fmtUsd6(review.minUsdcUsd6)} USDC`] as [string, string]] : []),
      ['Price', `${fmtPrice(review.execPriceUsd6 ?? livePrice)} per ${d.token}`],
      ...CostLines({ fee: review.fees.totalUsd6, amountUsd6: review.estUsdcUsd6, network: review.network }),
      ...(pnl ? [['Return on this part', <T key="p" v="body" bold color={col(pnl.cls)}>{pnl.text}</T>] as [string, ReactNode]] : []),
    ]} /></Card>}
    {err && <Note kind="error">{err}</Note>}
    {review && fresh && phase === 'idle' && <T v="small" center>New price in {left} s</T>}
    <T v="small">{copy.sellNote}</T>
    {label ? <Btn lg busy disabled label={label} />
      : review && fresh ? <ConfirmAction label={`Sell ${review.qty} ${d.token} · ${fmtUsd6(review.estUsdcUsd6)}`} onConfirm={() => void sell()} />
      : <Btn lg disabled busy={quoting || (!!size && !fresh)} label={quoting || (size && !fresh) ? 'Getting a price…' : 'Sell'} />}
  </View>;
}
