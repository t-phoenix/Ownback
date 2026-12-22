/** Port of frontend/components/screens/loans.tsx (D49): borrow USDC against your stocks. Maths and signing loop: frontend/lib/loans.ts. */
import { AlertTriangle, HandCoins, Lock } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { api, type Loan, type LoanHealth, type LoanLender } from '../../../frontend/lib/api';
import { decimalToRaw, dollarsToUsd6, rawToDecimal, usd6ToDollarsInput } from '../../../frontend/lib/amounts';
import { assetName, toneFor } from '../../../frontend/lib/assets';
import {
  LTV_BUFFER_BPS, afterAdding, bps, dropToLiqBps, healthBand, healthLabel, liqPriceUsd6, loanErrorCopy, ltvBps, maxDebtUsd6, monthlyInterestUsd6,
  phaseLabel, runLoanOp, usd6Of, valueOf, type LoanPhase,
} from '../../../frontend/lib/loans';
import { fmtUsd6 } from '../../../frontend/lib/money';
import { refreshAll, useApi } from '../../../frontend/lib/use-api';
import { useApp } from '../nav';
import { useTheme } from '../theme';
import { Btn, Card, Chip, Chips, ConfirmAction, Empty, ErrorState, Field, FlowHead, HStack, LinkText, Lines, Monogram, Note, Row, Screen, Section, Segmented, Sheet, Skeleton, SkeletonList, StepIcon, T, haptic } from '../ui';

const fmt = (u: string) => fmtUsd6(u);
const tokensOf = (l: Loan) => l.collateral.map(c => c.token).join(' + ') || 'Loan';

export function HealthPill({ h }: { h: LoanHealth }) {
  const { c } = useTheme();
  const [bg, fg] = h === 'safe' ? [c.soft, c.onSoft] : h === 'watch' ? [c.warnSoft, c.warn] : [c.badSoft, c.bad];
  return <View style={{ backgroundColor: bg, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, flexDirection: 'row', alignItems: 'center', gap: 3, alignSelf: 'flex-start' }}>
    {h === 'at_risk' && <AlertTriangle size={11} color={fg} />}<Text style={{ color: fg, fontSize: 12, fontWeight: '700' }}>{healthLabel[h]}</Text>
  </View>;
}

export function LtvMeter({ ltv, max, liq }: { ltv: number; max: number; liq: number }) {
  const { c } = useTheme();
  const scale = Math.max(liq, 1) / 0.82;
  const at = (b: number) => `${Math.min(100, (b / scale) * 100)}%` as const;
  const band = healthBand(ltv, liq);
  return <View style={{ gap: 6 }} accessibilityLabel={`Loan to value ${bps(ltv)}. Max ${bps(max)}. Sold at ${bps(liq)}.`}>
    <View style={{ height: 10, borderRadius: 5, backgroundColor: c.paper2, justifyContent: 'center' }}>
      <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: at(ltv), borderRadius: 5, backgroundColor: band === 'safe' ? c.good : band === 'watch' ? c.accent : c.bad }} />
      <View style={{ position: 'absolute', left: at(max), top: -4, bottom: -4, width: 2, backgroundColor: c.ink, opacity: 0.55 }} />
      <View style={{ position: 'absolute', left: at(liq), top: -4, bottom: -4, width: 2, backgroundColor: c.bad }} />
    </View>
    <HStack style={{ justifyContent: 'space-between' }}><T v="small">Borrowed {bps(ltv)}</T><T v="small">Max {bps(max)}</T><T v="small" color={c.bad}>Sold at {bps(liq)}</T></HStack>
  </View>;
}

function LoanRow({ loan }: { loan: Loan }) {
  const { navigate } = useApp();
  const c0 = loan.collateral[0];
  return <Row lead={c0 ? <Monogram name={assetName(c0.assetId, c0.name)} icon={c0.icon} tone={toneFor(c0.assetId)} size={40} /> : undefined}
    title={<HStack gap={6}><T v="body" bold>{tokensOf(loan)}</T><HealthPill h={loan.health} /></HStack>} sub={`${loan.venueLabel} · ${bps(loan.rateBps)} APR`}
    end={fmtUsd6(loan.owedUsd6)} endSub="owed" onPress={() => navigate(`/loans/${loan.loanId}`)} chevron />;
}

export function LoansSection() {
  const l = useApi('loans', api.loans);
  if (!l.data?.enabled || !l.data.loans.length) return null;
  return <Section title="Loans" right={<T v="small">{fmtUsd6(l.data.owedUsd6)} owed</T>}>
    <Card pad={false}>{l.data.loans.map(x => <LoanRow key={x.loanId} loan={x} />)}</Card>
  </Section>;
}

function IconTile({ children }: { children: React.ReactNode }) {
  const { c } = useTheme();
  return <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}>{children}</View>;
}

/** Holding page: the loan this stock is in, or how much it could borrow. */
export function BorrowCard({ assetId, token }: { assetId: string; token: string }) {
  const { navigate } = useApp();
  const { c } = useTheme();
  const l = useApi('loans', api.loans);
  const m = useApi(l.data?.enabled ? `loanmk:${assetId}` : null, () => api.loanMarkets(assetId));
  const inLoan = l.data?.loans.find(x => x.collateral.some(k => k.assetId === assetId));
  if (inLoan) return <Card pad={false}><Row lead={<IconTile><Lock size={18} color={c.onSoft} /></IconTile>}
    title={<HStack gap={6}><T v="body" bold>{inLoan.collateral.find(k => k.assetId === assetId)?.qty} {token} in a loan</T><HealthPill h={inLoan.health} /></HStack>}
    sub={`${fmtUsd6(inLoan.owedUsd6)} owed on ${inLoan.venueLabel}`} onPress={() => navigate(`/loans/${inLoan.loanId}`)} chevron style={{ borderBottomWidth: 0 }} /></Card>;
  const d = m.data;
  if (!d?.lenders.length) return null;
  const most = maxDebtUsd6(valueOf(BigInt(d.freeRaw), d.decimals, usd6Of(d.priceUsd6)), Math.max(...d.lenders.map(x => x.maxLtvBps)) - LTV_BUFFER_BPS);
  if (most < 1_000_000n) return null;
  const open = d.lenders.filter(x => !x.paused);
  return <Card>
    <HStack gap={12}><IconTile><HandCoins size={18} color={c.onSoft} /></IconTile>
      <View style={{ flex: 1 }}><T v="body" bold>Borrow up to {fmtUsd6(most.toString())} against your {token}</T><T v="small">Keep your shares. From {bps(Math.min(...(open.length ? open : d.lenders).map(x => x.rateBps)))} APR, repay any time.</T></View></HStack>
    <Btn kind="secondary" label="Borrow" onPress={() => navigate(`/borrow?asset=${encodeURIComponent(assetId)}`)} />
  </Card>;
}

export function LoanBanner() {
  const { navigate } = useApp();
  const { c } = useTheme();
  const l = useApi('loans', api.loans);
  const risky = l.data?.enabled ? l.data.loans.filter(x => x.health === 'at_risk') : [];
  return <>{risky.map(x => <Pressable key={x.loanId} onPress={() => navigate(`/loans/${x.loanId}`)} accessibilityRole="button"
    style={{ flexDirection: 'row', gap: 10, alignItems: 'center', padding: 12, borderRadius: 12, backgroundColor: c.badSoft }}>
    <AlertTriangle size={16} color={c.bad} /><Text style={{ flex: 1, color: c.bad, fontWeight: '600', fontSize: 14 }}>Your {tokensOf(x)} loan is at risk: a {bps(x.dropToLiqBps)} drop sells your stock. Repay some or add stock.</Text>
  </Pressable>)}</>;
}

export function LoansHomeCard({ top }: { top?: { assetId: string; token?: string; valueUsd6: string }[] }) {
  const { navigate } = useApp();
  const { c } = useTheme();
  const l = useApi('loans', api.loans);
  const pick = l.data?.enabled && !l.data.loans.length ? top?.find(h => h.token && h.assetId !== 'usdc' && h.assetId !== 'usdc-sol' && BigInt(h.valueUsd6) >= 20_000_000n) : undefined;
  const m = useApi(pick ? `loanmk:${pick.assetId}` : null, () => api.loanMarkets(pick!.assetId));
  if (!l.data?.enabled) return null;
  if (l.data.loans.length) {
    const worst = l.data.loans[0]!;
    const many = l.data.loans.length > 1;
    return <Card>
      <HStack style={{ justifyContent: 'space-between' }}><T v="h">Loans</T><HealthPill h={worst.health} /></HStack>
      <T v="display" style={{ fontSize: 30 }}>{fmtUsd6(l.data.owedUsd6)}</T>
      <T v="small">owed on {l.data.loans.length} loan{many ? 's' : ''} · {tokensOf(worst)} on {worst.venueLabel}</T>
      <Btn kind="secondary" label={many ? 'See loans' : 'See loan'} onPress={() => navigate(many ? '/holdings' : `/loans/${worst.loanId}`)} />
    </Card>;
  }
  const d = m.data;
  if (!d?.lenders.length) return null;
  const most = maxDebtUsd6(valueOf(BigInt(d.freeRaw), d.decimals, usd6Of(d.priceUsd6)), Math.max(...d.lenders.map(x => x.maxLtvBps)) - LTV_BUFFER_BPS);
  if (most < 5_000_000n) return null;
  return <Card>
    <HStack gap={10}><IconTile><HandCoins size={18} color={c.onSoft} /></IconTile><T v="h">Need cash?</T></HStack>
    <T v="sub">Borrow up to <Text style={{ fontWeight: '700' }}>{fmtUsd6(most.toString())}</Text> against your {d.token} without selling. Repay any time.</T>
    <Btn kind="secondary" label="See what you can borrow" onPress={() => navigate(`/borrow?asset=${encodeURIComponent(d.assetId)}`)} />
  </Card>;
}

/* ───────── Borrow ───────── */

export function Borrow({ assetId, loanId }: { assetId: string; loanId?: string }) {
  const { navigate, notify } = useApp();
  const { c } = useTheme();
  const m = useApi(`loanmk:${assetId}`, () => api.loanMarkets(assetId));
  const ln = useApi(loanId ? `loan:${loanId}` : null, () => api.loan(loanId!));
  const loan = ln.data && !ln.data.closed ? ln.data : undefined;
  const d = m.data;
  const lenders = (d?.lenders ?? []).filter(x => !loan || x.venue === loan.venue);
  const [venue, setVenue] = useState<string | null>(null);
  const lender: LoanLender | undefined = lenders.find(x => x.venue === venue) ?? lenders.find(x => x.recommended) ?? lenders[0];
  const more = !!loan;
  const [qty, setQty] = useState<string | null>(null);
  const [amt, setAmt] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [phase, setPhase] = useState<LoanPhase | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<{ loanId: string; url?: string; usd6: string } | null>(null);

  const free = BigInt(d?.freeRaw ?? '0');
  const colRaw = more ? 0n : (() => { const r = qty == null ? free : decimalToRaw(qty, d?.decimals ?? 6); return r != null && r <= free ? r : -1n; })();
  const price = usd6Of(lender?.priceUsd6) || usd6Of(d?.priceUsd6); // the lender's own price sets its limit
  const addValue = colRaw > 0n ? valueOf(colRaw, d!.decimals, price) : 0n;
  const exKamino = !more && lender?.venue === 'kamino' && lender.loanId ? lender.loanId : undefined;
  const ex = useApi(exKamino ? `loan:${exKamino}` : null, () => api.loan(exKamino!));
  const existing = loan ?? (ex.data && !ex.data.closed ? ex.data : undefined);
  const owedBefore = usd6Of(existing?.owedUsd6), colBefore = usd6Of(existing?.collateralUsd6);
  const after = afterAdding(existing, more || !lender ? [] : [{ valueUsd6: addValue, maxLtvBps: lender.maxLtvBps, liqLtvBps: lender.liqLtvBps }]);
  const liq = after.liqLtvBps;
  let room = after.roomUsd6;
  if (lender && usd6Of(lender.availableUsd6) < room) room = usd6Of(lender.availableUsd6);
  if (room < 0n) room = 0n;
  const fee = more ? 0n : usd6Of(lender?.setupFeeUsd6);
  const minFirst = more ? 10_000n : (() => { const a = usd6Of(lender?.minBorrowUsd6), b = fee > 0n ? fee + 1_000_000n : 0n; return a > b ? a : b; })();
  const defAmt = ((room / 2n) / 10_000n) * 10_000n;
  const debt = amt == null ? defAmt : BigInt(dollarsToUsd6(amt) ?? '-1');
  const owedAfter = owedBefore + (debt > 0n ? debt : 0n);
  const ltv = ltvBps(owedAfter, colBefore + addValue);
  const band = healthBand(ltv, liq);
  const oneStock = more ? loan!.collateral.length === 1 : !existing || existing.collateral.every(k => k.assetId === assetId);
  const rawAfter = more ? BigInt(loan!.collateral[0]?.raw ?? '0') : colRaw + BigInt(existing?.collateral.find(k => k.assetId === assetId)?.raw ?? '0');
  const liqPrice = oneStock && d ? liqPriceUsd6(owedAfter, rawAfter, d.decimals, liq) : 0n;
  const drop = dropToLiqBps(ltv, liq);
  const receive = debt - fee;
  const token = d?.token ?? '';
  useEffect(() => { setOk(false); }, [band]);
  const bad = !lender ? 'No lender takes this stock yet.'
    : colRaw < 0n ? `Enter up to ${d?.freeQty} ${token}.`
    : !more && colRaw === 0n ? `You need some ${token} in your wallet to borrow against.`
    : debt < 0n ? 'Enter dollars and cents.'
    : debt > room ? `The most you can borrow is ${fmtUsd6(room.toString())}.`
    : debt < minFirst ? `Borrow at least ${fmtUsd6(minFirst.toString())}.`
    : lender.paused ? 'Borrowing is paused for a few minutes.'
    : band === 'at_risk' && !ok ? 'Tick the box to confirm you understand the risk.' : null;

  const go = async () => {
    if (bad || phase || !lender) { if (bad) setErr(bad); return; }
    setErr(null);
    try {
      const r = await runLoanOp(more
        ? { kind: 'borrow', loanId: loan!.loanId, usd6: debt.toString() }
        : { kind: 'open', venue: lender.venue, assetId, ...(qty != null ? { colQty: rawToDecimal(colRaw, d!.decimals) } : {}), usd6: debt.toString(), ...(fee > 0n ? { maxFeeUsd6: fee.toString() } : {}) }, setPhase);
      refreshAll(); haptic('success'); notify('Borrowed');
      setDone({ loanId: r.loanId, url: r.explorerUrl, usd6: receive.toString() });
    } catch (e) { setErr(loanErrorCopy(e, fmt)); m.reload(); }
    finally { setPhase(null); }
  };
  const back = loanId ? `/loans/${loanId}` : `/holdings/${encodeURIComponent(assetId)}`;

  if (done) return <Screen dock={<Btn lg label="See your loan" onPress={() => navigate(`/loans/${done.loanId}`)} />}>
    <View style={{ alignItems: 'center', gap: 10, paddingTop: 40 }}>
      <StepIcon state="done" />
      <T v="kicker">USDC is in your Solana wallet</T>
      <T v="hero" center>You got {fmtUsd6(done.usd6)}</T>
      <T v="sub" center>Your {token} stays yours, locked in the loan until you repay.</T>
      {done.url && <LinkText label="View on Solscan" url={done.url} />}
    </View>
  </Screen>;

  const step = (p: number) => setAmt(usd6ToDollarsInput((((room * BigInt(p)) / 100n / 10_000n) * 10_000n).toString()));
  return <Screen dock={d && lender ? <>
    {err && <Note kind="error">{err}</Note>}
    {phase ? <Btn lg busy label={phaseLabel(phase) ?? ''} /> : <ConfirmAction label={`Borrow ${fmtUsd6((debt > 0n ? debt : 0n).toString())}`} onConfirm={go} />}
  </> : undefined}>
    <FlowHead title={more ? 'Borrow more' : `Borrow against ${token || 'your stock'}`} back={back} />
    <ErrorState error={m.error ?? ln.error} onRetry={() => { m.reload(); ln.reload(); }} />
    {m.loading && !d && <SkeletonList rows={3} />}
    {d && !lenders.length && <Empty title="No lender for this stock yet" body={`Jupiter Lend and Kamino don't take ${token} as collateral right now.`} />}
    {d && lender && <>
      {!more && <>
        <T v="sub">Borrow USDC and keep your {token}. It&apos;s locked as collateral until you repay. If its price falls too far, the lender sells some of it.</T>
        <Card pad={false}>{lenders.map(x => <Row key={x.venue} onPress={() => setVenue(x.venue)}
          title={<HStack gap={6}><T v="body" bold>{x.label}</T>{x.recommended && <HealthPill h="safe" />}</HStack>}
          sub={`${bps(x.rateBps)} APR · borrow up to ${bps(x.maxLtvBps)} · sold at ${bps(x.liqLtvBps)}${x.paused ? ' · paused' : ''}${x.loanId ? ' · adds to your loan' : ''}`}
          end={<View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: x.venue === lender.venue ? 6 : 2, borderColor: x.venue === lender.venue ? c.primary : c.lineStrong }} />} />)}</Card>
        <T v="small">{lenders.some(x => x.recommended) ? 'Recommended: the lowest rate right now.' : ''}</T>
        <HStack style={{ alignItems: 'flex-end' }}>
          <Field label={`${token} to lock`} keyboardType="decimal-pad" value={qty ?? d.freeQty} onChangeText={v => { setQty(v); setAmt(null); }} editable={!phase} />
          <Btn kind="secondary" small label="All" onPress={() => { setQty(null); setAmt(null); }} />
        </HStack>
        <T v="small">{d.freeQty} {token} in your wallet · worth {fmtUsd6(valueOf(free, d.decimals, price).toString())}</T>
      </>}
      <Card>
        <Field label="Borrow (USDC)" hint={`max ${fmtUsd6(room.toString())}`} keyboardType="decimal-pad" value={amt ?? usd6ToDollarsInput(defAmt.toString())} onChangeText={setAmt} editable={!phase && room > 0n} />
        <Chips>{[25, 50, 75, 100].map(p => <Chip key={p} label={p === 100 ? 'Max' : `${p}%`} onPress={() => step(p)} disabled={!!phase || room <= 0n} />)}</Chips>
        <LtvMeter ltv={ltv} max={after.maxLtvBps} liq={liq} />
        <HStack><HealthPill h={band} /><T v="small" style={{ flex: 1 }}>{band === 'safe' ? 'Plenty of room if prices dip.' : band === 'watch' ? 'A normal dip could put this at risk.' : 'A small drop could sell your stock.'}</T></HStack>
      </Card>
      <Card>
        <Lines rows={[
          [liqPrice > 0n ? `Sold if ${token} falls to` : 'Sold if your stocks fall', liqPrice > 0n ? `${fmtUsd6(liqPrice.toString())} (−${bps(drop)})` : `−${bps(drop)}`],
          [`Interest at ${bps(lender.rateBps)}`, `~${fmtUsd6(monthlyInterestUsd6(debt > 0n ? debt : 0n, lender.rateBps).toString())} a month`],
          ...(fee > 0n ? [['Account setup (once)', fmtUsd6(fee.toString())] as [string, string]] : []),
          ['Solana fees', 'Paid by Ownback'],
          ['You get', `${fmtUsd6((receive > 0n ? receive : 0n).toString())} USDC`],
        ]} />
        <T v="small">Into your Solana wallet. Repay from Solana USDC any time; interest adds up every second.</T>
      </Card>
      {lender.paused && <Note kind="warn">{`${lender.label} has paused borrowing for ${token} while the US market opens or closes, or over the weekend. Try again in a few minutes.`}</Note>}
      {band === 'at_risk' && <Pressable onPress={() => setOk(!ok)} accessibilityRole="checkbox" accessibilityState={{ checked: ok }}
        style={{ flexDirection: 'row', gap: 10, alignItems: 'center', padding: 12, borderRadius: 12, backgroundColor: c.badSoft }}>
        <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: ok ? c.primary : c.lineStrong, backgroundColor: ok ? c.primary : c.surface }} />
        <Text style={{ flex: 1, color: c.ink, fontWeight: '600' }}>I understand my {token} is sold if it falls {bps(drop)}.</Text>
      </Pressable>}
      <T v="small" center>Loans are with {lender.label}, not Ownback. You sign every step.</T>
    </>}
  </Screen>;
}

/* ───────── Loan ───────── */

type Mode = 'repay' | 'add' | 'withdraw' | 'close';

export function LoanPage({ loanId }: { loanId: string }) {
  const { navigate } = useApp();
  const { c } = useTheme();
  const l = useApi(`loan:${loanId}`, () => api.loan(loanId));
  const [mode, setMode] = useState<Mode | null>(null);
  const d = l.data;
  const loan = d && !d.closed ? d : undefined;
  const single = loan?.collateral.length === 1 ? loan.collateral[0] : undefined;
  const kindTitle: Record<string, string> = { open: 'Opened', borrow: 'Borrowed', repay: 'Repaid', add: 'Added stock', withdraw: 'Took stock back', close: 'Closed' };
  return <Screen>
    <FlowHead title={loan ? `${tokensOf(loan)} loan` : 'Loan'} kicker={loan?.venueLabel} back="/holdings" />
    <ErrorState error={l.error} onRetry={l.reload} />
    {l.loading && !d && <Skeleton h={160} />}
    {d?.closed && <Empty title="This loan is closed" body="You repaid it and took your stock back." />}
    {loan && <>
      <Card>
        <HStack style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}><T v="micro">You owe</T><T v="display" style={{ fontSize: 34 }}>{fmtUsd6(loan.owedUsd6)}</T>
            <T v="small">{fmtUsd6(loan.principalUsd6)} borrowed + {fmtUsd6(loan.interestUsd6)} interest · {bps(loan.rateBps)} APR, variable</T></View>
          <HealthPill h={loan.health} />
        </HStack>
        <LtvMeter ltv={loan.ltvBps} max={loan.maxLtvBps} liq={loan.liqLtvBps} />
        <T v="small">{single && loan.liqPriceUsd6 ? `Sold if ${single.token} falls to ${fmtUsd6(loan.liqPriceUsd6)} (−${bps(loan.dropToLiqBps)} from ${fmtUsd6(single.priceUsd6)}).` : `Sold if your stocks fall ${bps(loan.dropToLiqBps)} together.`}</T>
        {loan.health === 'at_risk' && <Note kind="warn">Repay some or add stock to keep this loan safe.</Note>}
      </Card>
      <HStack>
        <Btn label="Repay" style={{ flex: 1 }} onPress={() => setMode('repay')} />
        <Btn kind="secondary" label="Borrow more" style={{ flex: 1 }} disabled={usd6Of(loan.borrowRoomUsd6) < 10_000n} onPress={() => navigate(`/borrow?asset=${encodeURIComponent(loan.collateral[0]?.assetId ?? '')}&loan=${loan.loanId}`)} />
      </HStack>
      <HStack style={{ justifyContent: 'space-between' }}>
        <Btn kind="quiet" small label="Add stock" onPress={() => setMode('add')} />
        <Btn kind="quiet" small label="Take back" onPress={() => setMode('withdraw')} />
        <Btn kind="quiet" small label="Close loan" onPress={() => setMode('close')} />
      </HStack>
      <Section title="Locked as collateral" right={<T v="small">{fmtUsd6(loan.collateralUsd6)}</T>}>
        <Card pad={false}>{loan.collateral.map(k => <Row key={k.assetId} lead={<Monogram name={assetName(k.assetId, k.name)} icon={k.icon} tone={toneFor(k.assetId)} />}
          title={assetName(k.assetId, k.name)} sub={`${k.qty} ${k.token} · ${fmtUsd6(k.priceUsd6)} each`} end={fmtUsd6(k.valueUsd6)} onPress={() => navigate(`/holdings/${encodeURIComponent(k.assetId)}`)} chevron />)}</Card>
      </Section>
      <Section title="History">
        {!loan.history.length ? <T v="sub">Steps show here once they confirm.</T> : <Card pad={false}>{loan.history.map(h => <Row key={h.id}
          title={`${kindTitle[h.kind] ?? h.kind}${BigInt(h.debtUsd6) !== 0n ? ` ${fmtUsd6(h.debtUsd6.replace('-', ''))}` : ''}`}
          sub={`${new Date(h.at).toLocaleDateString([], { day: 'numeric', month: 'short' })}${h.qty ? ` · ${h.qty.replace('-', '')} ${h.token}` : ''}${BigInt(h.feeUsd6 || '0') > 0n ? ` · setup ${fmtUsd6(h.feeUsd6)}` : ''}`}
          end={h.explorerUrl ? <LinkText label="Solscan" url={h.explorerUrl} /> : undefined} />)}</Card>}
      </Section>
      <T v="small" color={c.muted}>Your loan is with {loan.venueLabel}, not Ownback. Rates change with demand. xStock prices pause on weekends and US holidays.</T>
      {loan.explorerUrl && <LinkText label="Loan account on Solscan" url={loan.explorerUrl} />}
    </>}
    {loan && <LoanSheet loan={loan} usdcFree={d?.usdcFreeUsd6 ?? null} mode={mode} onClose={() => setMode(null)} onDone={closed => { setMode(null); refreshAll(); if (closed) navigate('/holdings'); else l.reload(); }} />}
  </Screen>;
}

function LoanSheet({ loan, usdcFree, mode, onClose, onDone }: { loan: Loan; usdcFree: string | null; mode: Mode | null; onClose: () => void; onDone: (closed: boolean) => void }) {
  const { navigate, notify } = useApp();
  const [all, setAll] = useState<'all' | 'some'>('all');
  const [amt, setAmt] = useState('');
  const [asset, setAsset] = useState(loan.collateral[0]?.assetId ?? '');
  const [qty, setQty] = useState('');
  const [phase, setPhase] = useState<LoanPhase | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const k = loan.collateral.find(x => x.assetId === asset) ?? loan.collateral[0];
  const mk = useApi(mode === 'add' && k ? `loanmk:${k.assetId}` : null, () => api.loanMarkets(k!.assetId));
  useEffect(() => { setErr(null); setAmt(''); setQty(''); setAll('all'); }, [mode]);
  const owed = usd6Of(loan.owedUsd6), col = usd6Of(loan.collateralUsd6);
  const wallet = usdcFree == null ? null : BigInt(usdcFree);
  const decimals = k?.decimals ?? 6;
  const price = usd6Of(k?.priceUsd6);
  const view = useMemo(() => {
    if (mode === 'repay') {
      const pay = all === 'all' ? owed : BigInt(dollarsToUsd6(amt) ?? '-1');
      return { pay, need: all === 'all' ? owed + 10_000n : pay, ltv: ltvBps(owed - (pay > 0n ? pay : 0n), col), cap: 0n, raw: 0n, bad: pay <= 0n ? 'Enter dollars and cents.' : pay > owed ? "That's more than you owe. Tap Pay all instead." : null };
    }
    if (mode === 'close') return { pay: owed, need: owed > 0n ? owed + 10_000n : 0n, ltv: 0, cap: 0n, raw: 0n, bad: null };
    const cap = mode === 'add' ? BigInt(mk.data?.freeRaw ?? '0') : BigInt(k?.withdrawableRaw ?? '0');
    const raw = qty === '' ? cap : decimalToRaw(qty, decimals) ?? -1n;
    const delta = valueOf(raw > 0n ? raw : 0n, decimals, price);
    return { pay: 0n, need: 0n, cap, raw, ltv: ltvBps(owed, mode === 'add' ? col + delta : col - delta),
      bad: raw <= 0n ? (cap === 0n ? (mode === 'add' ? `No free ${k?.token} in your wallet.` : 'Repay some first to free up stock.') : 'Enter an amount.') : raw > cap ? `Up to ${rawToDecimal(cap, decimals)} ${k?.token}.` : null };
  }, [mode, all, amt, qty, owed, col, mk.data, k, decimals, price]);
  const short = wallet != null && view.need > wallet;
  const band = healthBand(view.ltv, loan.liqLtvBps);

  const go = async () => {
    if (!mode || view.bad || short || phase) return;
    setErr(null);
    try {
      const base = { loanId: loan.loanId };
      await runLoanOp(mode === 'repay' ? { ...base, kind: 'repay', ...(all === 'all' ? { all: true } : { usd6: view.pay.toString() }) }
        : mode === 'close' ? { ...base, kind: 'close' }
        : { ...base, kind: mode, venue: loan.venue, assetId: k!.assetId, ...(qty === '' ? (mode === 'withdraw' ? { all: view.cap === BigInt(k!.raw) } : {}) : { colQty: rawToDecimal(view.raw, decimals) }) }, setPhase);
      haptic('success');
      notify(mode === 'repay' ? 'Repaid' : mode === 'close' ? 'Loan closed' : mode === 'add' ? 'Stock added' : 'Stock is back in your wallet');
      onDone(mode === 'close');
    } catch (e) { setErr(loanErrorCopy(e, fmt)); }
    finally { setPhase(null); }
  };
  const title = mode === 'repay' ? 'Repay' : mode === 'add' ? 'Add stock' : mode === 'withdraw' ? 'Take stock back' : 'Close loan';
  return <Sheet open={!!mode} onClose={() => { if (!phase) onClose(); }} title={title}>
    {mode === 'repay' && <>
      <Segmented value={all} options={[['all', `Pay all ${fmtUsd6(loan.owedUsd6)}`], ['some', 'Some']]} onChange={setAll} />
      {all === 'some' ? <Field label="Amount (USDC)" keyboardType="decimal-pad" value={amt} placeholder={usd6ToDollarsInput(loan.owedUsd6)} onChangeText={setAmt} />
        : <T v="small">Interest runs to the second, so we keep 1¢ spare. Your stock stays locked; use Close loan to take it back too.</T>}
    </>}
    {(mode === 'add' || mode === 'withdraw') && <>
      {loan.collateral.length > 1 && <Chips>{loan.collateral.map(x => <Chip key={x.assetId} label={x.token} on={x.assetId === k?.assetId} onPress={() => { setAsset(x.assetId); setQty(''); }} />)}</Chips>}
      <HStack style={{ alignItems: 'flex-end' }}>
        <Field label={`${k?.token} ${mode === 'add' ? 'to add' : 'to take back'}`} keyboardType="decimal-pad" value={qty} placeholder={rawToDecimal(view.cap, decimals)} onChangeText={setQty} />
        <Btn kind="secondary" small label="Max" onPress={() => setQty('')} />
      </HStack>
      <T v="small">{mode === 'add' ? `${mk.data?.freeQty ?? '…'} ${k?.token} free in your wallet.${loan.venue === 'kamino' ? " To add another stock, open Borrow from that stock's page." : ''}` : `Up to ${rawToDecimal(view.cap, decimals)} ${k?.token} keeps the loan within its limit.`}</T>
    </>}
    {mode === 'close' && <Card><Lines rows={[['You pay', `${fmtUsd6(loan.owedUsd6)} USDC`], ['You get back', loan.collateral.map(x => `${x.qty} ${x.token}`).join(' + ')]]} /></Card>}
    {mode !== 'close' && <HStack><T v="small">After this:</T><HealthPill h={band} /><T v="small">{bps(view.ltv)} borrowed of value</T></HStack>}
    {mode === 'withdraw' && band === 'at_risk' && !view.bad && <Note kind="warn">{`This leaves little room: a ${bps(dropToLiqBps(view.ltv, loan.liqLtvBps))} drop would sell your stock. Take back less to stay safer.`}</Note>}
    {(mode === 'repay' || mode === 'close') && wallet != null && <T v="small">You have {fmtUsd6(wallet.toString())} USDC on Solana.</T>}
    {short && <Note kind="warn">{`You need ${fmtUsd6(view.need.toString())} USDC on Solana.`}</Note>}
    {short && <Btn kind="secondary" label="Add funds" onPress={() => { onClose(); navigate('/funds'); }} />}
    {(err || (view.bad && (amt || qty))) && <Note kind="error">{err ?? view.bad ?? ''}</Note>}
    {phase ? <Btn lg busy label={phaseLabel(phase) ?? ''} />
      : mode === 'close' ? <ConfirmAction label="Repay and close" disabled={short} onConfirm={go} />
      : <Btn lg label={mode === 'repay' && !view.bad ? `Pay ${fmtUsd6(view.pay.toString())}` : title} disabled={!!view.bad || short} onPress={go} />}
  </Sheet>;
}

