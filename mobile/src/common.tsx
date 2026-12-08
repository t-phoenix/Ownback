/** Pieces several mobile screens share: header icons, the Arc approval sheet, small parsers. */
import { ArrowRight, Bell, ChartCandlestick, PiggyBank, Plus, Settings as SettingsIcon, ShieldCheck } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { api, ApiError } from '../../frontend/lib/api';
import { arcStepWhy } from '../../frontend/lib/copy';
import { fmtUsd6 } from '../../frontend/lib/money';
import type { StepUpdate } from '../../frontend/lib/sign-action';
import { useApi } from '../../frontend/lib/use-api';
import { useApp } from './nav';
import { useTheme } from './theme';
import { Btn, Card, HStack, LinkText, Sheet, StepIcon, T } from './ui';

/** Markets (D34): on in dev builds, off in store builds until EXPO_PUBLIC_MARKETS=1 (web: NEXT_PUBLIC_MARKETS). */
export const MARKETS = process.env.EXPO_PUBLIC_MARKETS === '1' || (process.env.EXPO_PUBLIC_MARKETS !== '0' && __DEV__);

/** Safe BigInt for Usd6 fields — never throw in render. */
export const bi = (v: string | number | bigint | null | undefined) => { try { return BigInt(v ?? 0); } catch { return 0n; } };
export const codeOf = (e: unknown) => (e instanceof ApiError ? e.code : (e as { code?: string })?.code);
export const detailsOf = (e: unknown) => (e instanceof ApiError ? (e.details as Record<string, string> | undefined) : undefined);
export const MIN_BUY_USD6 = 100_000n;

// shortcut: "seen" lives in memory, so the dot comes back after a restart; persist it if users mind.
let activitySeen = '';
export const markActivitySeen = () => { activitySeen = new Date().toISOString(); };

export type HeaderAction = 'funds' | 'jars' | 'markets' | 'activity' | 'settings';
export function HeaderActions({ items }: { items: HeaderAction[] }) {
  const { navigate } = useApp();
  const { c } = useTheme();
  const a = useApi(items.includes('activity') ? 'activity' : null, api.activity);
  const unseen = (a.data?.groups.flatMap(g => g.items) ?? []).filter(i => i.at > activitySeen).length;
  const btn = (key: string, label: string, to: string, Icon: typeof Bell, dot = false, tint = false) =>
    <Pressable key={key} onPress={() => navigate(to)} accessibilityRole="button" accessibilityLabel={label} hitSlop={6}
      style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: tint ? c.soft : c.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: c.line }}>
      <Icon size={20} color={tint ? c.onSoft : c.ink} strokeWidth={1.75} />
      {dot && <View style={{ position: 'absolute', top: 8, right: 9, width: 8, height: 8, borderRadius: 4, backgroundColor: c.bad }} />}
    </Pressable>;
  return <HStack>
    {items.map(k => k === 'funds' ? <Pressable key={k} onPress={() => navigate('/funds')} accessibilityRole="button" accessibilityLabel="Add funds" hitSlop={6}
        style={{ height: 40, paddingLeft: 10, paddingRight: 13, borderRadius: 20, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: c.primary }}>
        <Plus size={16} color={c.onPrimary} strokeWidth={2.4} /><Text style={{ color: c.onPrimary, fontWeight: '700', fontSize: 14 }}>Add funds</Text>
      </Pressable>
      : k === 'activity' ? btn(k, unseen ? `Activity, ${unseen} new` : 'Activity', '/activity', Bell, unseen > 0)
      : k === 'markets' ? (MARKETS ? btn(k, 'Markets', '/markets', ChartCandlestick, false, true) : null)
      : k === 'jars' ? btn(k, 'Jars', '/jars', PiggyBank) : btn(k, 'Settings', '/settings', SettingsIcon))}
  </HStack>;
}

/** The Arc steps of a buy, explained before approval, then live per call (web ArcPlan + its Sheet). */
export function ArcPlanSheet({ open, labels, steps, phase, bridgeUsd6, what, onApprove, onCancel }: {
  open: boolean; labels: string[]; steps: StepUpdate[]; phase: string; bridgeUsd6?: string; what: string; onApprove: () => void; onCancel: () => void;
}) {
  const { c } = useTheme();
  const done = steps.filter(x => x.state === 'done').length;
  return <Sheet open={open} onClose={() => { if (phase === 'review') onCancel(); }} title={`Approve ${labels.length} step${labels.length > 1 ? 's' : ''} on Arc`}>
    <T v="sub">Moves {fmtUsd6(bridgeUsd6)} of your Arc USDC to your own Solana wallet, {what}. You approve once here; your wallet then signs each step in order.</T>
    <Card pad={false}>
      {labels.map((label, i) => {
        const s = steps.find(x => x.index === i);
        const state = s?.state === 'done' ? 'done' : s ? 'active' : 'todo';
        return <HStack key={i} gap={12} style={{ padding: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line, alignItems: 'flex-start' }}>
          <StepIcon state={state} n={i + 1} />
          <View style={{ flex: 1, gap: 2 }}>
            <T v="body" bold>{label}</T>
            <T v="small">{!s ? arcStepWhy(label) : s.state === 'signing' ? 'Signing…' : s.state === 'confirming' ? 'Confirming on Arc…' : 'Confirmed'}</T>
            {s?.txHash && <LinkText label="Arc explorer" url={`https://explorer.arc.io/tx/${s.txHash}`} />}
          </View>
        </HStack>;
      })}
    </Card>
    {phase === 'review'
      ? <><Btn lg label="Approve and start" icon={<ArrowRight size={18} color={c.onPrimary} />} onPress={onApprove} /><Btn kind="quiet" label="Cancel" onPress={onCancel} /></>
      : <Btn lg busy label={phase === 'submitting' ? 'Checking Arc receipt…' : `Step ${Math.min(done + 1, labels.length)} of ${labels.length}…`} />}
    <HStack gap={6} style={{ justifyContent: 'center' }}><ShieldCheck size={14} color={c.muted} /><T v="small">Only these steps, only this amount. Checked on your device before signing.</T></HStack>
  </Sheet>;
}

export function SafeNote() {
  const { c } = useTheme();
  return <HStack gap={6} style={{ justifyContent: 'center' }}><ShieldCheck size={14} color={c.muted} /><T v="small">You sign every step. Nothing moves without you.</T></HStack>;
}
