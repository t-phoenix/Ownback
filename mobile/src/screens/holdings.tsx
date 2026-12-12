/** Port of frontend/components/screens/holdings.tsx. */
import * as Clipboard from 'expo-clipboard';
import { Copy, Eye, EyeOff, Share2 } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, Share, Text, View } from 'react-native';
import { api, ApiError, type HoldingRow as RowT, type MoveProgress } from '../../../frontend/lib/api';
import { dollarsToUsd6, usd6ToDollarsInput } from '../../../frontend/lib/amounts';
import { assetName, toneFor } from '../../../frontend/lib/assets';
import { errorCopy } from '../../../frontend/lib/copy';
import { centsOf, fmtUsd6, pct } from '../../../frontend/lib/money';
import { signAction } from '../../../frontend/lib/sign-action';
import { refreshAll, useApi } from '../../../frontend/lib/use-api';
import { HeaderActions, MARKETS } from '../common';
import { useApp } from '../nav';
import { useTheme } from '../theme';
import { Btn, Card, Chip, Empty, ErrorState, Field, FlowHead, HStack, LinkText, Money, Monogram, Note, PageHead, PriceTag, Row, Screen, Section, Sheet, Skeleton, SkeletonList, StepIcon, T, haptic } from '../ui';
import { Logo } from './home';
import { BorrowCard, LoansSection } from './loans';

const sectionTitle: Record<string, string> = { stocksCommodities: 'What you own', stablecoins: 'Your dollars', makers: 'Makers', behind: 'Behind the product', commodities: 'Materials', index: 'Index', crypto: 'Crypto' };

function HoldingRow({ h, onSolUsdc }: { h: RowT; onSolUsdc: (h: RowT) => void }) {
  const { navigate } = useApp();
  const isUsd = h.assetId === 'usdc' || h.assetId === 'usdc-sol';
  const name = isUsd ? h.name : assetName(h.assetId, h.name);
  return <Row
    lead={<Monogram name={isUsd ? undefined : name} icon={h.icon} tone={isUsd ? 'green' : toneFor(h.assetId)}>{isUsd ? <T v="h">$</T> : undefined}</Monogram>}
    title={name} sub={h.qty && h.token ? `${h.qty} ${h.token}${h.lockedQty ? ` · ${h.lockedQty} locked in a loan` : h.issuer ? ` · ${h.issuer}` : ''}` : h.subtitle}
    end={fmtUsd6(h.valueUsd6)} endSub={<PriceTag token={h.token} usd6={h.price?.usd6PerUnit} />}
    // D50: SOL (for paying gas yourself) has no stock page; Settings shows the Solana address to add more.
    onPress={() => (h.assetId === 'usdc-sol' ? onSolUsdc(h) : navigate(isUsd ? '/funds' : h.assetId === 'sol' ? '/settings' : `/holdings/${encodeURIComponent(h.assetId)}`))} chevron />;
}

export function Holdings() {
  const { navigate } = useApp();
  const { c } = useTheme();
  const h = useApi('holdings', api.holdings);
  const b = h.data?.balance;
  const owned = centsOf(b?.byType.stocksCommodities), total = centsOf(b?.totalUsd6);
  const sections = h.data?.sections ?? [];
  const [move, setMove] = useState<RowT | null>(null);
  return <Screen>
    <PageHead kicker="Your portfolio" title="Holdings" right={<HeaderActions items={['funds', 'jars', 'markets', 'activity']} />} />
    <ErrorState error={h.error} onRetry={h.reload} />
    {h.loading ? <Skeleton h={150} /> : <Card>
      <HStack style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View><T v="micro">You own</T><Money cents={owned} size={30} /><T v="small">Companies and materials</T></View>
        <View style={{ alignItems: 'flex-end' }}><T v="micro">Dollars</T><Money cents={centsOf(b?.byType.stablecoins)} size={22} color={c.muted} /><T v="small">Free + in jars</T></View>
      </HStack>
      <View accessibilityLabel={`${pct(owned, total || 1n)}% owned`} style={{ flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', backgroundColor: c.paper2 }}>
        <View style={{ flex: Number(owned) || 0, backgroundColor: c.accent }} /><View style={{ flex: Number(total - owned) || 1, backgroundColor: c.primary }} />
      </View>
      {b?.stale && <T v="small">Prices may be out of date.</T>}
      {BigInt(b?.loansOwedUsd6 ?? '0') > 0n && <T v="small">Owed on loans {fmtUsd6(b?.loansOwedUsd6)} · your total is after it</T>}
      <Row title={`In jars ${fmtUsd6(b?.usdc.inJarsUsd6)}`} sub="Saved for your next buys" onPress={() => navigate('/jars')} chevron style={{ paddingHorizontal: 0, borderBottomWidth: 0 }} />
    </Card>}
    {h.data && !sections.some(s => s.rows.length) && <Empty title="You don't own anything yet" body="Add a purchase to fill a jar, or buy directly. Shares land in your own wallet and show up here.">
      {MARKETS && <Btn label="Browse Markets" onPress={() => navigate('/markets')} />}
      <Btn kind={MARKETS ? 'secondary' : 'primary'} label="Go to Jars" onPress={() => navigate('/jars')} />
    </Empty>}
    <LoansSection />
    {sections.filter(s => s.rows.length).map(s => <Section key={s.key} title={sectionTitle[s.key] ?? s.key} right={<T v="small">{fmtUsd6(s.totalUsd6)}</T>}>
      <Card pad={false}>{s.rows.map(r => <HoldingRow key={r.assetId} h={r} onSolUsdc={setMove} />)}</Card>
    </Section>)}
    <LinkText label="Wallet and settings" onPress={() => navigate('/settings')} />
    <MoveToArc row={move} onClose={() => { setMove(null); h.reload(); }} />
  </Screen>;
}

export function Holding({ id }: { id: string }) {
  const { navigate, notify } = useApp();
  const { c } = useTheme();
  const d = useApi(`holding:${id}`, () => api.holding(id));
  const [hide, setHide] = useState(true);
  const name = assetName(id, d.data?.name);
  const proof = d.data?.proof;
  const token = d.data?.token ?? '';
  const when = (iso?: string) => iso ? new Date(iso).toLocaleString([], { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : undefined;
  const short = (x: string) => `${x.slice(0, 6)}…${x.slice(-4)}`;
  type Step = { key: string; label: string; sub?: string; href?: string; go?: string; linkLabel?: string; done: boolean };
  const steps: Step[] = !proof?.batchId ? [] : [
    proof.source === 'market'
      ? { key: 'src', label: 'Ordered in Markets', sub: when(proof.startedAt), done: true }
      : { key: 'src', label: proof.receipts ? `Saved from ${proof.receipts.count} receipt${proof.receipts.count > 1 ? 's' : ''}` : `Saved in your ${name} jar`,
          sub: proof.receipts?.lastAt ? `Last receipt ${when(proof.receipts.lastAt)}` : undefined, go: proof.receipts?.lastId ? `/add/${proof.receipts.lastId}` : undefined, linkLabel: 'Receipt', done: true },
    proof.arcTx
      ? { key: 'arc', label: 'USDC moved from Arc to Solana', sub: `Arc ${short(proof.arcTx)} · ${when(proof.startedAt) ?? ''}`, href: proof.links.arc, linkLabel: 'Arc explorer', done: true }
      : { key: 'arc', label: 'Paid from your Solana USDC', sub: 'No bridge needed', done: true },
    { key: 'swap', label: proof.qty ? `${proof.qty} ${token} bought on Jupiter` : `${name} bought on Jupiter`,
      sub: proof.venueTx ? [proof.fillPriceUsd6 && `at ${fmtUsd6(proof.fillPriceUsd6)}`, proof.spentUsd6 && `${fmtUsd6(proof.spentUsd6)} spent`, when(proof.finishedAt)].filter(Boolean).join(' · ') : 'Waiting for the swap',
      href: proof.links.venue, linkLabel: 'Solscan', done: !!proof.venueTx },
    { key: 'arkiv', label: proof.arkiv ? `${token || name} verified on Arkiv` : 'Token record on Arkiv', sub: proof.arkiv ? `Entity ${short(proof.arkiv.key)}` : 'Not found right now', href: proof.arkiv?.url, linkLabel: 'Arkiv', done: !!proof.arkiv },
  ];
  const shareText = `I bought something I love. Now I own a piece of ${name}.`;
  const free = d.data?.freeQty ?? d.data?.qty;
  const hasFree = !!free && !/^0*\.?0*$/.test(free);
  const canSell = hasFree && BigInt(d.data?.valueUsd6 || '0') > 0n;
  return <Screen>
    <FlowHead title={name} kicker={d.data?.token} back="/holdings" />
    <ErrorState error={d.error} onRetry={d.reload} />
    {d.loading ? <Skeleton h={100} /> : <Card>
      <HStack gap={14}>
        <Monogram name={name} icon={d.data?.icon} tone={toneFor(id)} size={56} />
        <View style={{ flex: 1, gap: 2 }}>
          <T v="micro">{name}{d.data?.token ? ` · ${d.data.token}` : ''}</T>
          <Money cents={centsOf(d.data?.valueUsd6)} size={30} />
          <T v="small">{!d.data?.qty ? 'Nothing bought yet' : d.data.lockedQty ? `${free} ${d.data.token ?? ''} in your wallet · ${d.data.lockedQty} in a loan` : `${d.data.qty} ${d.data.token ?? ''} in your wallet`}</T>
        </View>
      </HStack>
      <HStack><PriceTag token={d.data?.token} usd6={d.data?.price?.usd6PerUnit} />{d.data && BigInt(d.data.avgPriceUsd6 || '0') > 0n && <T v="small">You paid {fmtUsd6(d.data.avgPriceUsd6)} avg</T>}</HStack>
    </Card>}
    {d.data?.token && <HStack>
      {canSell && <Btn kind="secondary" label="Sell" style={{ flex: 1 }} onPress={() => navigate(MARKETS ? `/markets/${encodeURIComponent(id)}?trade=sell` : `/sell/review/${encodeURIComponent(id)}`)} />}
      {hasFree && <Btn kind="secondary" label="Send" style={{ flex: 1 }} onPress={() => navigate(`/send?asset=${encodeURIComponent(id)}`)} />}
      <Btn label={`Buy more ${d.data.token}`} style={{ flex: 2 }} onPress={() => navigate(MARKETS ? `/markets/${encodeURIComponent(id)}?trade=buy` : `/buy/review?asset=${encodeURIComponent(id)}`)} />
    </HStack>}
    {d.data?.token && d.data.qty && <BorrowCard assetId={id} token={d.data.token} />}

    {d.data && BigInt(d.data.spentThisYearUsd6 || '0') > 0n && <Card>
      <T v="body">You spent <Text style={{ fontWeight: '700' }}>{fmtUsd6(d.data.spentThisYearUsd6)}</Text> on {name} this year. You now own <Text style={{ fontWeight: '700', color: c.good }}>{fmtUsd6(d.data.valueUsd6)}</Text> of {name}.</T>
      {[['Spent', 100, d.data.spentThisYearUsd6, c.lineStrong], ['Own', Math.max(2, pct(BigInt(d.data.valueUsd6), BigInt(d.data.spentThisYearUsd6))), d.data.valueUsd6, c.accent]].map(([k, w, v, color]) =>
        <HStack key={k as string}><T v="small" style={{ width: 44 }}>{k as string}</T><View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: c.paper2 }}><View style={{ width: `${w as number}%`, height: 8, borderRadius: 4, backgroundColor: color as string }} /></View><T v="small" bold>{fmtUsd6(v as string)}</T></HStack>)}
    </Card>}

    <Section title="Proof trail for the last buy" right={MARKETS && d.data?.token ? <LinkText label="All trades" onPress={() => navigate(`/markets/${encodeURIComponent(id)}?trades=1`)} /> : undefined}>
      {d.loading ? <SkeletonList rows={4} /> : !steps.length ? <T v="sub">No buys yet. Your first buy shows its proof here.</T> : <Card>
        {steps.map(s => <HStack key={s.key} gap={12} style={{ alignItems: 'flex-start' }}>
          <StepIcon state={s.done ? 'done' : 'todo'} />
          <View style={{ flex: 1, gap: 2 }}>
            <T v="body" bold>{s.label}</T>
            {s.sub && <T v="mono">{s.sub}</T>}
            {s.href ? <LinkText label={s.linkLabel ?? 'View'} url={s.href} /> : s.go ? <LinkText label={s.linkLabel ?? 'Open'} onPress={() => navigate(s.go!)} /> : null}
          </View>
        </HStack>)}
      </Card>}
    </Section>

    <Section title="Share it" right={<Pressable onPress={() => setHide(!hide)} accessibilityRole="switch" accessibilityState={{ checked: !hide }} accessibilityLabel="Show amounts" hitSlop={8}>
      <HStack gap={4}>{hide ? <EyeOff size={15} color={c.primaryText} /> : <Eye size={15} color={c.primaryText} />}<T v="small" color={c.primaryText} bold>{hide ? 'Amounts hidden' : 'Amounts shown'}</T></HStack>
    </Pressable>}>
      <View style={{ backgroundColor: c.vault, borderRadius: 20, padding: 20, gap: 8 }}>
        <T v="micro" color={c.accent}>Own what you buy.</T>
        <T v="title" color={c.onVault}>Now I own a piece of {name}.</T>
        {!hide && d.data && <T v="body" color={c.onVaultMuted}>{fmtUsd6(d.data.valueUsd6)} of {name}</T>}
        <View style={{ backgroundColor: '#fff', alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, marginTop: 6 }}><Logo onWhite /></View>
      </View>
      <HStack>
        <Btn kind="secondary" label="Copy text" icon={<Copy size={16} color={c.onSoft} />} style={{ flex: 1 }} onPress={() => { Clipboard.setStringAsync(shareText).then(() => notify('Share text copied'), () => {}); }} />
        <Btn kind="quiet" label="Share" icon={<Share2 size={16} color={c.primaryText} />} style={{ flex: 1 }} onPress={() => { Share.share({ message: shareText }).catch(() => {}); }} />
      </HStack>
    </Section>
    {d.data?.issuerNote && <T v="small">{d.data.issuerNote}</T>}
  </Screen>;
}

/** Solana USDC → CCTP → your Arc wallet. You sign on Solana; Ownback pays SOL and the Arc mint gas. */
function MoveToArc({ row, onClose }: { row: RowT | null; onClose: () => void }) {
  const [amt, setAmt] = useState('');
  const [phase, setPhase] = useState<'idle' | 'building' | 'signing' | 'sending'>('idle');
  const [err, setErr] = useState<string | null>(null);
  const [moveId, setMoveId] = useState<string | null>(null);
  const m = useApi<MoveProgress | null>(moveId ? `move:${moveId}` : null, () => api.moveProgress(moveId!), { pollMs: 3000 });
  const max = row?.valueUsd6 ?? '0';
  const go = async () => {
    const usd6 = dollarsToUsd6(amt || usd6ToDollarsInput(max));
    if (!usd6 || BigInt(usd6) > BigInt(max)) { setErr('Enter an amount up to your Solana USDC'); return; }
    setErr(null); setPhase('building');
    try {
      const { moveId: id, action } = await api.moveToArc(usd6);
      setPhase('signing');
      const signed = await signAction(action);
      setPhase('sending');
      await api.moveSubmit(id, signed.signedTx!);
      setMoveId(id); refreshAll(); haptic('success');
    } catch (e) { setErr(errorCopy(e instanceof ApiError ? e.code : (e as { code?: string }).code)); }
    finally { setPhase('idle'); }
  };
  const st = m.data;
  const label = phase === 'building' ? 'Preparing…' : phase === 'signing' ? 'Approve in wallet…' : phase === 'sending' ? 'Burning on Solana…' : null;
  return <Sheet open={!!row} onClose={() => { setMoveId(null); setAmt(''); onClose(); }} title="Move USDC to Arc">
    {!moveId ? <>
      <T v="sub">You have {fmtUsd6(max)} USDC on Solana. It moves through Circle CCTP to your Arc wallet, usually in a minute.</T>
      <HStack style={{ alignItems: 'flex-end' }}>
        <Field label="Amount (USD)" value={amt} placeholder={usd6ToDollarsInput(max)} keyboardType="decimal-pad" editable={!label} onChangeText={setAmt} />
        <Chip label="Max" onPress={() => setAmt(usd6ToDollarsInput(max))} />
      </HStack>
      {err && <Note kind="error">{err}</Note>}
      <Btn lg label={label ?? 'Move to Arc'} busy={!!label} onPress={go} />
    </> : <Card>
      <HStack gap={12}><StepIcon state="done" /><View style={{ flex: 1 }}><T v="body" bold>Burned on Solana</T>{st?.links.sol && <LinkText label="Solscan" url={st.links.sol} />}</View></HStack>
      <HStack gap={12}><StepIcon state={st?.status === 'sent' ? 'done' : 'active'} /><View style={{ flex: 1 }}>
        <T v="body" bold>{st?.status === 'sent' ? 'Arrived on Arc' : 'Circle attests, then we mint on Arc'}</T>
        {st?.error && <T v="small">Retrying: {st.error}</T>}
        {st?.links.arc && <LinkText label="Arc" url={st.links.arc} />}
      </View></HStack>
    </Card>}
  </Sheet>;
}
