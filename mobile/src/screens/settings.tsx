/** Port of frontend/components/screens/settings.tsx: Settings and Add funds. */
import * as Clipboard from 'expo-clipboard';
import { BookOpen, Coins, Copy, Download, FileText, LifeBuoy, Percent, PiggyBank, Plus, Send, ShieldAlert, Trash2, UserRound, WalletCards } from 'lucide-react-native';
import QRCode from 'qrcode';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Share, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { api, ApiError } from '../../../frontend/lib/api';
import { assetName } from '../../../frontend/lib/assets';
import { errorCopy } from '../../../frontend/lib/copy';
import { fmtUsd6 } from '../../../frontend/lib/money';
import { refreshAll, useApi } from '../../../frontend/lib/use-api';
import { useApp } from '../nav';
import { useSession } from '../session';
import { useTheme, type ThemePref } from '../theme';
import { Btn, Card, ErrorState, FlowHead, HStack, Monogram, Row, Screen, Section, Segmented, Sheet, Skeleton, SkeletonList, Stepper, T, haptic, openUrl } from '../ui';

const SITE = 'https://app.ownback.tech';
type SheetKind = 'rate' | 'fees' | 'ready' | 'fallback' | null;
const FALLBACKS = [['idx:sp500', 'S&P 500'], ['idx:nasdaq100', 'Nasdaq 100'], ['mat:gold', 'Gold'], ['crypto:btc', 'Bitcoin'], ['crypto:eth', 'Ethereum'], ['idx:tbills', 'T-bills']] as const;

export function Settings() {
  const { navigate, notify } = useApp();
  const { c, pref, setPref } = useTheme();
  const { me, signOut, refresh } = useSession();
  const rules = useApi('rules', api.rules);
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [rate, setRate] = useState(5);
  const [fees, setFees] = useState(5);
  const [ready, setReady] = useState(5);
  const [fallback, setFallback] = useState('idx:sp500');
  useEffect(() => {
    if (!rules.data) return;
    setRate(rules.data.rateBps / 100); setFees(rules.data.maxFeeBps / 100);
    setReady(Number(BigInt(rules.data.readyMinUsd6) / 1_000_000n) || 5); setFallback(rules.data.fallbackAsset);
  }, [rules.data]);
  const save = async (patch: Parameters<typeof api.putRules>[0]) => {
    try { await api.putRules(patch); setSheet(null); rules.reload(); await refresh(); notify('Saved'); }
    catch (e) { notify(errorCopy(e instanceof ApiError ? e.code : undefined)); }
  };
  const download = async () => {
    try { const data = await api.exportData(); await Share.share({ title: 'ownback-export.json', message: JSON.stringify(data, null, 2) }); }
    catch (e) { notify(errorCopy(e instanceof ApiError ? e.code : undefined)); }
  };
  const icon = (I: typeof Percent) => <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}><I size={17} color={c.onSoft} /></View>;
  const r = rules.data;
  return <Screen>
    {/* Native has no browser back, so Settings (not a tab) needs its own. */}
    <FlowHead kicker="Your rules, your data" title="Settings" back="/" />
    <Card>
      <HStack gap={12}>
        <Monogram tone="green" size={52}><UserRound size={24} color={c.onSoft} /></Monogram>
        <View style={{ flex: 1 }}><T v="h">{me?.displayName ?? 'You'}</T><T v="small">{me?.email ?? (me?.authKind === 'seed' ? 'Seed phrase' : 'Google')}</T></View>
        <Btn small kind="secondary" label="Add funds" icon={<Plus size={15} color={c.onSoft} />} onPress={() => navigate('/funds')} />
      </HStack>
    </Card>
    <ErrorState error={rules.error} onRetry={rules.reload} />
    <Section title="Investing">
      {!r ? <SkeletonList rows={4} /> : <Card pad={false}>
        <Row lead={icon(Percent)} title="Purchase rate" end={<T v="body" color={c.muted}>{`${r.rateBps / 100}%`}</T>} onPress={() => setSheet('rate')} chevron />
        <Row lead={icon(PiggyBank)} title="Jar capacity" end={<T v="body" color={c.muted}>{fmtUsd6(r.readyMinUsd6)}</T>} onPress={() => setSheet('ready')} chevron />
        <Row lead={icon(Coins)} title="Max fees" end={<T v="body" color={c.muted}>{`${r.maxFeeBps / 100}% of each buy`}</T>} onPress={() => setSheet('fees')} chevron />
        <Row lead={icon(LifeBuoy)} title="Fallback" end={<T v="body" color={c.muted}>{assetName(r.fallbackAsset)}</T>} onPress={() => setSheet('fallback')} chevron />
      </Card>}
    </Section>
    <Section title="Appearance">
      <Segmented<ThemePref> value={pref} onChange={setPref} options={[['system', 'System'], ['light', 'Light'], ['dark', 'Dark']]} />
    </Section>
    <Section title="Money & access">
      <Card pad={false}>
        <Row lead={icon(WalletCards)} title="Arc wallet" sub={me?.evmAddress ? `${me.evmAddress.slice(0, 6)}…${me.evmAddress.slice(-4)}` : undefined}
          onPress={me?.evmAddress ? () => { Clipboard.setStringAsync(me.evmAddress!).then(() => notify('Address copied')); } : undefined} end={me?.evmAddress ? <Copy size={15} color={c.muted} /> : undefined} />
        <Row lead={icon(WalletCards)} title="Solana wallet" sub={me?.solAddress ? `${me.solAddress.slice(0, 4)}…${me.solAddress.slice(-4)}` : undefined}
          onPress={me?.solAddress ? () => { Clipboard.setStringAsync(me.solAddress!).then(() => notify('Address copied')); } : undefined} end={me?.solAddress ? <Copy size={15} color={c.muted} /> : undefined} />
        <Row lead={icon(Plus)} title="Add funds" onPress={() => navigate('/funds')} chevron />
        <Row lead={icon(Send)} title="Send" onPress={() => navigate('/send')} chevron />
      </Card>
    </Section>
    <Section title="Privacy & help">
      <Card pad={false}>
        <Row lead={icon(BookOpen)} title="How Ownback works" onPress={() => openUrl(`${SITE}/how-it-works`)} chevron />
        <Row lead={icon(ShieldAlert)} title="Risks" onPress={() => openUrl(`${SITE}/risks`)} chevron />
        <Row lead={icon(FileText)} title="Terms and privacy" onPress={() => openUrl(`${SITE}/terms`)} chevron />
        <Row lead={icon(Download)} title="Download my data" onPress={download} chevron />
        <Row lead={icon(Trash2)} title="Delete wallet and account" onPress={() => navigate('/wallet/delete')} chevron />
      </Card>
    </Section>
    <Btn kind="quiet" label="Sign out" onPress={async () => { await signOut(); navigate('/'); }} />
    <T v="small" center>Ownback v1.0 · Built with proof, not promises.</T>

    <Sheet open={sheet === 'rate'} onClose={() => setSheet(null)} title="Purchase rate">
      <T v="sub" center>of each purchase</T>
      <Stepper label="Purchase rate" value={rate} min={2} max={10} onChange={setRate} fmt={v => `${v}%`} />
      <Btn lg label="Save" onPress={() => save({ rateBps: rate * 100 })} />
    </Sheet>
    <Sheet open={sheet === 'fees'} onClose={() => setSheet(null)} title="Max fees">
      <T v="sub" center>of each buy</T>
      <Stepper label="Max fees" value={fees} min={0.5} max={10} step={0.5} onChange={setFees} fmt={v => `${v}%`} />
      <Btn lg label="Save" onPress={() => save({ maxFeeBps: Math.round(fees * 100) })} />
    </Sheet>
    <Sheet open={sheet === 'ready'} onClose={() => setSheet(null)} title="Jar capacity">
      <T v="sub">A jar at this amount shows Ready to buy, so you buy in fewer, bigger buys. It&apos;s a helper, not a limit: you can buy any jar at any amount.</T>
      <Stepper label="Jar capacity" value={ready} min={1} max={50} onChange={setReady} fmt={v => `$${v}`} />
      <Btn lg label="Save" onPress={() => save({ readyMinUsd6: (BigInt(ready) * 1_000_000n).toString() })} />
    </Sheet>
    <Sheet open={sheet === 'fallback'} onClose={() => setSheet(null)} title="Fallback">
      <Card pad={false}>{FALLBACKS.map(([id, label]) => <Row key={id} title={label} end={fallback === id ? <T v="small" bold color={c.good}>Selected</T> : undefined} onPress={() => { haptic(); setFallback(id); }} />)}</Card>
      <Btn lg label="Save" onPress={() => save({ fallbackAsset: fallback })} />
    </Sheet>
  </Screen>;
}

const chains = [['arc', 'Arc'], ['solana', 'Solana'], ['base', 'Base'], ['ethereum', 'Ethereum'], ['arbitrum', 'Arbitrum']] as const;

function Qr({ value }: { value: string }) {
  const [svg, setSvg] = useState('');
  // Always dark on white (design-tokens.md), generated from our own address string.
  useEffect(() => { QRCode.toString(value, { type: 'svg', margin: 1, color: { dark: '#0E2A1F', light: '#FFFFFF' } }).then(setSvg, () => setSvg('')); }, [value]);
  return <View accessible accessibilityRole="image" accessibilityLabel="QR code for your address" style={{ alignSelf: 'center', backgroundColor: '#fff', padding: 8, borderRadius: 12 }}>
    {svg ? <SvgXml xml={svg} width={200} height={200} /> : <View style={{ width: 200, height: 200 }} />}
  </View>;
}

export function Funds() {
  const { navigate, notify } = useApp();
  const { c } = useTheme();
  const [chain, setChain] = useState<(typeof chains)[number][0]>('arc');
  const { me } = useSession();
  // A brand-new Google user's wallets appear a few seconds after sign-in; fetch once the session has the address.
  const has = chain === 'solana' ? me?.solAddress : me?.evmAddress;
  const addr = useApi(has ? `deposit:${chain}` : null, () => api.depositAddress(chain));
  const [since] = useState(() => new Date(Date.now() - 120_000).toISOString());
  const watch = useApi(has ? `watch:${chain}:${since}` : null, () => api.depositWatch(chain, since), { pollMs: 5000 });
  const [ago, setAgo] = useState(0);
  const announced = useRef<string | null>(null);
  useEffect(() => { const t = setInterval(() => setAgo(watch.data ? Math.max(0, Math.round((Date.now() - new Date(watch.data.checkedAt).getTime()) / 1000)) : 0), 1000); return () => clearInterval(t); }, [watch.data]);
  useEffect(() => {
    const d = watch.data?.deposit;
    if (d?.status === 'added' && announced.current !== d.id) { announced.current = d.id; haptic('success'); notify(`${fmtUsd6(d.amountUsd6)} added`); refreshAll(); }
  }, [watch.data?.deposit, notify]);
  const label = chains.find(x => x[0] === chain)![1];
  const copy = async () => { if (!addr.data?.address) return; await Clipboard.setStringAsync(addr.data.address); haptic(); notify('Address copied'); };
  const tabs: ReactNode = <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
    {chains.map(([k, name]) => <Btn key={k} small kind={chain === k ? 'primary' : 'secondary'} label={name} onPress={() => setChain(k)} />)}
  </View>;
  return <Screen dock={<Btn kind="quiet" label="Skip for now" onPress={() => navigate('/')} />}>
    <FlowHead title="Add funds" back="/" />
    <T v="sub">Send USDC to your wallet. Arc is the default — money lands where your jars live.</T>
    {tabs}
    <ErrorState error={addr.error} onRetry={addr.reload} />
    {(addr.loading || !has) && <Skeleton h={260} />}
    {!has && <T v="sub" center>Setting up your wallet. The first time takes a few seconds.</T>}
    {addr.data && <Card style={{ alignItems: 'stretch' }}>
      <Qr value={addr.data.address} />
      <T v="mono" center>{addr.data.address}</T>
      <Btn kind="secondary" label={`Copy ${label} address`} icon={<Copy size={16} color={c.onSoft} />} onPress={copy} />
      <T v="small" center>Min {fmtUsd6(addr.data.minUsd6)} · checked {ago}s ago</T>
      {watch.data?.deposit && <T v="sub" center color={c.good}>{fmtUsd6(watch.data.deposit.amountUsd6)} {watch.data.deposit.status}</T>}
    </Card>}
  </Screen>;
}
