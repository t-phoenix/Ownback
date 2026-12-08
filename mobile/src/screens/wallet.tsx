/** Port of frontend/components/screens/wallet.tsx: Send and Delete wallet. Same API, same guards (frontend/lib/wallet-send.ts). */
import { ExternalLink } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { api } from '../../../frontend/lib/api';
import { decimalToRaw, rawToDecimal } from '../../../frontend/lib/amounts';
import { fmtUsd6 } from '../../../frontend/lib/money';
import { refreshAll, useApi } from '../../../frontend/lib/use-api';
import { EVM_ADDR, SOL_ADDR, runSend, sendErrorCopy, sendPicks } from '../../../frontend/lib/wallet-send';
import { useApp } from '../nav';
import { useSession } from '../session';
import { useTheme } from '../theme';
import { Btn, Card, ConfirmAction, ErrorState, Field, FlowHead, HStack, Note, Row, Screen, Section, Skeleton, StepIcon, T, openUrl } from '../ui';

export function Send({ asset }: { asset?: string } = {}) {
  const { navigate, notify } = useApp();
  const { c } = useTheme();
  const w = useApi('wallet:assets', api.walletAssets);
  const picks = useMemo(() => sendPicks(w.data), [w.data]);
  const [key, setKey] = useState<string | null>(asset ?? null);
  const [showAll, setShowAll] = useState(false);
  const pick = picks.find(p => p.key === key) ?? picks[0];
  // From an asset page: show just that asset, with a row to pick another.
  const shown = asset && !showAll && picks.some(p => p.key === asset) ? picks.filter(p => p.key === pick?.key) : picks;
  const back = asset ? `/holdings/${encodeURIComponent(asset)}` : '/';
  const [to, setTo] = useState('');
  const [amt, setAmt] = useState('');
  const [phase, setPhase] = useState<'idle' | 'building' | 'signing' | 'sending'>('idle');
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<{ url: string; what: string } | null>(null);
  const busy = phase !== 'idle';

  const go = async () => {
    if (!pick) return;
    const dest = to.trim();
    const raw = decimalToRaw(amt, pick.decimals);
    if (!(pick.chain === 'arc' ? EVM_ADDR : SOL_ADDR).test(dest)) { setErr(pick.chain === 'arc' ? 'Paste an Arc (EVM) address that starts with 0x.' : 'Paste a Solana address.'); return; }
    if (!raw || raw > pick.maxRaw) { setErr(`Enter an amount up to ${rawToDecimal(pick.maxRaw, pick.decimals)} ${pick.unit}.`); return; }
    setErr(null); setPhase('building');
    try {
      const r = await api.walletSend({ chain: pick.chain, asset: pick.asset, to: dest, amountRaw: raw.toString() });
      setPhase('signing');
      const url = await runSend(r, dest, raw, () => setPhase('sending'));
      refreshAll(); notify('Sent');
      setDone({ url, what: `${rawToDecimal(raw, pick.decimals)} ${pick.unit}` });
    } catch (e) { setErr(sendErrorCopy(e)); }
    finally { setPhase('idle'); }
  };

  // Same layout as the Sold screen: centred result, explorer link, Done in the dock.
  if (done) return <Screen dock={<Btn lg label="Done" onPress={() => navigate(back)} />}>
    <FlowHead title="Send" back={back} />
    <View style={{ alignItems: 'center', gap: 10, paddingVertical: 24 }}>
      <StepIcon state="done" />
      <T v="kicker" center>On its way</T>
      <T v="hero" center>Sent {done.what}</T>
      <T v="sub" center>To {to.trim().slice(0, 6)}…{to.trim().slice(-4)}</T>
      <Btn kind="secondary" label="View on explorer" icon={<ExternalLink size={16} color={c.onSoft} />} onPress={() => openUrl(done.url)} />
    </View>
  </Screen>;

  return <Screen>
    <FlowHead title="Send" back={back} />
    <T v="sub">Send from your own wallet to any address on the same network. Sends can&apos;t be undone.</T>
    <ErrorState error={w.error} onRetry={w.reload} />
    {w.loading && <Skeleton h={180} />}
    {w.data && !picks.length && <Card><T v="sub">Nothing to send yet.</T><Btn label="Add funds" onPress={() => navigate('/funds')} /></Card>}
    {pick && <>
      <Card pad={false}>
        {shown.map(p => <Row key={p.key} title={p.label} sub={p.chain === 'arc' ? 'Arc' : 'Solana'} end={`${rawToDecimal(p.maxRaw, p.decimals)} ${p.unit}`}
          endSub={p.key === pick.key ? 'Selected' : undefined} onPress={() => { setKey(p.key); setAmt(''); setErr(null); }} disabled={busy} />)}
        {shown.length < picks.length && <Row title="Send something else" onPress={() => setShowAll(true)} disabled={busy} />}
      </Card>
      <Field label="To" hint={pick.chain === 'arc' ? '(Arc / EVM address)' : '(Solana address)'} value={to} onChangeText={setTo}
        placeholder={pick.chain === 'arc' ? '0x…' : 'Solana address'} autoCapitalize="none" autoCorrect={false} editable={!busy} />
      <HStack gap={8} style={{ alignItems: 'flex-end' }}>
        <Field label={`Amount (${pick.unit})`} value={amt} onChangeText={setAmt} placeholder={rawToDecimal(pick.maxRaw, pick.decimals)} keyboardType="decimal-pad" editable={!busy} />
        <Btn small kind="secondary" label="Max" onPress={() => setAmt(rawToDecimal(pick.maxRaw, pick.decimals))} disabled={busy} />
      </HStack>
      <T v="small">{pick.chain === 'arc'
        ? `Arc network fee comes from your USDC (about ${fmtUsd6(w.data?.arc.reserveUsd6)} is kept back for it). Only send to an address that can receive USDC on Arc.`
        : 'Ownback pays the Solana network fee. Only send to a Solana address.'}</T>
      {err && <Note kind="error">{err}</Note>}
      <Btn lg label={phase === 'building' ? 'Preparing…' : phase === 'signing' ? 'Approve in your wallet…' : phase === 'sending' ? 'Sending…' : `Send ${pick.unit}`} busy={busy} disabled={!to.trim()} onPress={go} />
    </>}
  </Screen>;
}

type Step = { label: string; done: boolean; url?: string };

export function DeleteWallet() {
  const { navigate, notify } = useApp();
  const { signOut } = useSession();
  const w = useApi('wallet:assets', api.walletAssets);
  const d = w.data;
  const reserve = BigInt(d?.arc.reserveUsd6 ?? '0');
  const arcLeft = d ? BigInt(d.arc.usdcUsd6) + BigInt(d.arc.vaultFreeUsd6) : 0n;
  const solLeft = d ? BigInt(d.solana.usdcUsd6) > 0n || d.solana.tokens.length > 0 : false;
  const empty = !!d && arcLeft <= reserve && !solLeft;
  const [arcTo, setArcTo] = useState('');
  const [solTo, setSolTo] = useState('');
  const [steps, setSteps] = useState<Step[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const sweep = async () => {
    const a = arcLeft > reserve ? arcTo.trim() : '', s = solLeft ? solTo.trim() : '';
    if (a && !EVM_ADDR.test(a)) { setErr('Paste an Arc (EVM) address that starts with 0x.'); return; }
    if (s && !SOL_ADDR.test(s)) { setErr('Paste a Solana address.'); return; }
    if (!a && !s) { setErr('Paste where your money should go.'); return; }
    setErr(null); setBusy(true);
    const log: Step[] = [];
    const add = (st: Step) => { log.push(st); setSteps([...log]); };
    try {
      if (a) {
        const r = await api.walletClose({ arcTo: a });
        if (r.arc) add({ label: `Sent ${fmtUsd6(r.arc.amountUsd6)} USDC on Arc`, done: true, url: await runSend(r.arc, a) });
      }
      for (let n = 0; s && n < 10; n++) {
        const r = await api.walletClose({ solTo: s });
        if (!r.solana) break;
        add({ label: n ? 'Sent the rest on Solana' : 'Sent everything on Solana', done: true, url: await runSend(r.solana, s) });
        if (!r.solana.more) break;
      }
      refreshAll(); w.reload(); notify('Wallet emptied');
    } catch (e) { setErr(sendErrorCopy(e)); }
    finally { setBusy(false); }
  };

  const remove = async () => {
    setBusy(true); setErr(null);
    try { await api.deleteAccount(); await signOut(); navigate('/'); }
    catch (e) { setErr(sendErrorCopy(e)); setBusy(false); }
  };

  return <Screen>
    <FlowHead title="Delete wallet" back="/settings" />
    <T v="sub">Send everything left in your wallet to addresses you choose, then delete your Ownback account and data.</T>
    <ErrorState error={w.error} onRetry={w.reload} />
    {w.loading && <Skeleton h={160} />}
    {d && <Card pad={false}>
      <Row title="USDC on Arc" end={fmtUsd6(arcLeft.toString())} />
      <Row title="USDC on Solana" end={fmtUsd6(d.solana.usdcUsd6)} />
      {d.solana.tokens.map(t => <Row key={t.assetId} title={t.name} end={`${t.qty} ${t.token}`} />)}
    </Card>}
    {d && !empty && <Section title="1 · Send what's left">
      {arcLeft > reserve && <Field label="Arc / EVM address" hint="for your Arc USDC" value={arcTo} onChangeText={setArcTo} placeholder="0x…" autoCapitalize="none" autoCorrect={false} editable={!busy} />}
      {solLeft && <Field label="Solana address" hint="for your Solana USDC and shares" value={solTo} onChangeText={setSolTo} placeholder="Solana address" autoCapitalize="none" autoCorrect={false} editable={!busy} />}
      <T v="small">About {fmtUsd6(d.arc.reserveUsd6)} stays on Arc to pay that network fee. Ownback pays Solana fees. Sends can&apos;t be undone.</T>
      <Btn lg label={busy ? 'Approve in your wallet…' : 'Send everything'} busy={busy} onPress={sweep} />
    </Section>}
    {steps.length > 0 && <Card pad={false}>
      {steps.map((s, i) => <Row key={i} lead={<StepIcon state="done" />} title={s.label} end="Explorer" onPress={() => openUrl(s.url)} />)}
    </Card>}
    {err && <Note kind="error">{err}</Note>}
    {d && <Section title={empty ? 'Delete your account' : '2 · Delete your account'}>
      <T v="sub">Deletes your account, purchases, jars, rules and activity on Ownback. Blockchain records can&apos;t be deleted.{empty ? '' : ' Anything still in your wallet stays there: sign in again with the same Google account to reach it.'}</T>
      <View><ConfirmAction label={busy ? 'Working…' : 'Hold to delete my account'} disabled={busy} onConfirm={() => { void remove(); }} /></View>
    </Section>}
  </Screen>;
}
