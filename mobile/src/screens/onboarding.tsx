/** Port of frontend/components/screens/onboarding.tsx: Sign in and the first-run rules. */
import { ArrowRight, Mail } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, ApiError } from '../../../frontend/lib/api';
import { errorCopy } from '../../../frontend/lib/copy';
import { C, fmtUsd, share } from '../../../frontend/lib/money';
import { useApi } from '../../../frontend/lib/use-api';
import { useApp } from '../nav';
import { useSession } from '../session';
import { useTheme } from '../theme';
import { Btn, Card, ErrorState, FlowHead, HStack, Lines, Note, Screen, Skeleton, Stepper, T, openUrl } from '../ui';
import { Logo } from './home';

const SITE = 'https://app.ownback.tech';

export function SignIn() {
  const { signIn, busy, error, configured } = useSession();
  const { c } = useTheme();
  const inset = useSafeAreaInsets();
  return <View style={{ flex: 1, backgroundColor: c.paper }}>
    <View style={{ backgroundColor: c.vault, paddingTop: inset.top + 16, paddingHorizontal: 20, paddingBottom: 32, borderBottomLeftRadius: 32, borderBottomRightRadius: 32, gap: 24 }}>
      <View style={{ backgroundColor: '#ffffff', alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}><Logo onWhite /></View>
      <View style={{ backgroundColor: '#14382A', borderRadius: 20, padding: 18, gap: 8 }}>
        <T v="micro" color={c.onVaultMuted}>Croma · iPhone</T>
        <T v="h" color={c.onVault} style={{ fontSize: 22 }}>₹79,900 → $47.75</T>
        <View style={{ flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden' }}>
          <View style={{ flex: 70, backgroundColor: '#4CC38A' }} /><View style={{ flex: 20, backgroundColor: c.accent }} /><View style={{ flex: 10, backgroundColor: '#8FB9A3' }} />
        </View>
        <T v="small" color={c.onVaultMuted}>Apple · TSMC · Corning · Gold</T>
      </View>
    </View>
    <View style={{ flex: 1, padding: 20, gap: 14, justifyContent: 'flex-end', paddingBottom: Math.max(inset.bottom, 20) + 8 }}>
      <T v="kicker">Own what you buy.</T>
      <T v="display" style={{ fontSize: 36, lineHeight: 40 }}>Own a piece of what you buy.</T>
      <T v="sub" style={{ fontSize: 17, lineHeight: 24 }}>A small share of every purchase goes into the companies behind it.</T>
      <Btn lg label={busy ? 'Signing in…' : 'Continue with Google'} disabled={busy || !configured} busy={busy} icon={<Mail size={18} color={c.onPrimary} />} onPress={signIn} />
      {!configured && <Note kind="error">Sign-in isn&apos;t set up on this build yet.</Note>}
      {configured && error && <Note kind="error">{errorCopy(error)}</Note>}
      <T v="small" center>By continuing you accept the{' '}
        <Text style={{ color: c.primaryText, fontWeight: '600' }} onPress={() => openUrl(`${SITE}/terms`)} accessibilityRole="link">Terms</Text> ·{' '}
        <Text style={{ color: c.primaryText, fontWeight: '600' }} onPress={() => openUrl(`${SITE}/risks`)} accessibilityRole="link">Risks</Text> ·{' '}
        <Text style={{ color: c.primaryText, fontWeight: '600' }} onPress={() => openUrl(`${SITE}/privacy`)} accessibilityRole="link">Privacy</Text>
      </T>
      <T v="small" center><Text style={{ color: c.primaryText, fontWeight: '600' }} onPress={() => openUrl(`${SITE}/how-it-works`)} accessibilityRole="link">How Ownback works</Text></T>
    </View>
  </View>;
}

const IPHONE = C(955);

export function Rules() {
  const { navigate } = useApp();
  const { c } = useTheme();
  const { refresh, signOut } = useSession();
  const rules = useApi('rules', api.rules);
  const [rate, setRate] = useState(5);
  const [ready, setReady] = useState(5);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!rules.data) return;
    setRate(rules.data.rateBps / 100);
    setReady(Number(BigInt(rules.data.readyMinUsd6) / 1_000_000n) || 5);
  }, [rules.data]);
  const save = async () => {
    setBusy(true); setErr(null);
    try {
      await api.putRules({ rateBps: rate * 100, readyMinUsd6: (BigInt(ready) * 1_000_000n).toString() });
      await refresh();
      // First-time empty wallet → Funds; returning users with USDC/jars go straight home.
      const home = await api.home().catch(() => null);
      const sum = BigInt(home?.balance.usdc.freeUsd6 ?? '0') + BigInt(home?.balance.usdc.inJarsUsd6 ?? '0') + BigInt(home?.balance.byType.stocksCommodities ?? '0');
      navigate(sum > 0n ? '/' : '/funds', { replace: true });
    } catch (e) { setErr(errorCopy(e instanceof ApiError ? e.code : undefined)); setBusy(false); }
  };
  const r = rules.data;
  return <Screen dock={<>
    {err && <Note kind="error">{err}</Note>}
    <Btn lg label={busy ? 'Saving…' : 'Save rules'} busy={busy} disabled={!r} icon={<ArrowRight size={18} color={c.onPrimary} />} onPress={save} />
    <Btn kind="quiet" label="Sign out" onPress={() => void signOut()} />
  </>}>
    <FlowHead title="Set your rules" kicker="Step 1 of 2" back="/" right={undefined} />
    <ErrorState error={rules.error} onRetry={rules.reload} />
    <T v="title">Make every purchase count.</T>
    <T v="sub">You can change these any time.</T>
    <Card>
      <HStack style={{ justifyContent: 'space-between' }}><View><T v="body" bold>How much of each purchase?</T><T v="small">Between 2% and 10%</T></View></HStack>
      <Stepper label="Purchase rate" value={rate} min={2} max={10} onChange={setRate} fmt={v => `${v}%`} />
      <T v="sub">$955 iPhone → <Text style={{ fontWeight: '700', color: c.ink }}>{fmtUsd(share(IPHONE, rate))}</Text> into Apple and the companies behind it.</T>
    </Card>
    <Card>
      <T v="body" bold>Jar capacity</T>
      <T v="small">A jar at this amount is ready to buy. Never a limit.</T>
      <Stepper label="Jar capacity" value={ready} min={1} max={50} onChange={setReady} fmt={v => `$${v}`} />
    </Card>
    {!r ? <Skeleton h={90} /> : <Card>
      <Lines rows={[['Max fees', `${r.maxFeeBps / 100}%`], ['If a company isn\'t listed', r.fallbackAsset === 'idx:sp500' ? 'S&P 500' : r.fallbackAsset]]} />
    </Card>}
  </Screen>;
}
