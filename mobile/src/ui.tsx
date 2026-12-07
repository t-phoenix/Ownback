/** Native counterparts of frontend/components/ui.tsx + states.tsx, styled from the same tokens. */
import * as Haptics from 'expo-haptics';
import { ArrowLeft, Check, ChevronRight, ExternalLink as ExtIcon, X } from 'lucide-react-native';
import { isValidElement, useState, type ReactNode } from 'react';
import {
  ActivityIndicator, Image, Linking, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ApiError } from '../../frontend/lib/api';
import type { Tone } from '../../frontend/lib/assets';
import { errorCopy } from '../../frontend/lib/copy';
import { splitUsd } from '../../frontend/lib/money';
import { fmtUsd6 } from '../../frontend/lib/money';
import { refreshAll } from '../../frontend/lib/use-api';
import { useApp } from './nav';
import { font, radius, space, useTheme } from './theme';

export const haptic = (kind: 'light' | 'medium' | 'success' = 'light') => {
  (kind === 'success' ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    : Haptics.impactAsync(kind === 'medium' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light)).catch(() => {});
};

export const openUrl = (url?: string) => { if (url) Linking.openURL(url).catch(() => {}); };

/* ───────── Text ───────── */

type Variant = 'hero' | 'display' | 'title' | 'h' | 'body' | 'sub' | 'small' | 'micro' | 'mono' | 'kicker';
export function T({ v = 'body', color, center, bold, style, children, lines }: { v?: Variant; color?: string; center?: boolean; bold?: boolean; style?: StyleProp<TextStyle>; children: ReactNode; lines?: number }) {
  const { c } = useTheme();
  const base = ({
    hero: { fontSize: 34, lineHeight: 40, fontWeight: '800', color: c.ink },
    display: { fontSize: font.hero, lineHeight: 44, fontWeight: '800', color: c.ink },
    title: { fontSize: font.title, lineHeight: 30, fontWeight: '700', color: c.ink },
    h: { fontSize: font.h, lineHeight: 22, fontWeight: '700', color: c.ink },
    body: { fontSize: font.body, lineHeight: 24, color: c.ink },
    sub: { fontSize: 14, lineHeight: 20, color: c.muted },
    small: { fontSize: font.small, lineHeight: 18, color: c.muted },
    micro: { fontSize: font.micro, lineHeight: 14, letterSpacing: 0.7, textTransform: 'uppercase', fontWeight: '600', color: c.muted },
    mono: { fontSize: font.small, lineHeight: 18, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', color: c.muted },
    kicker: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: c.primaryText },
  } satisfies Record<Variant, TextStyle>)[v];
  return <Text numberOfLines={lines} style={[base, color ? { color } : null, center ? { textAlign: 'center' } : null, bold ? { fontWeight: '700' } : null, style]}>{children}</Text>;
}

/* ───────── Layout ───────── */

/** A scrolling page with pull-to-refresh; `dock` stays pinned above the home indicator. */
export function Screen({ children, dock, refresh = true }: { children: ReactNode; dock?: ReactNode; refresh?: boolean }) {
  const { c } = useTheme();
  const inset = useSafeAreaInsets();
  const [spin, setSpin] = useState(false);
  const { notify } = useApp();
  // Inset sits outside the scroll so content never shows through the status bar.
  return <View style={{ flex: 1, backgroundColor: c.paper, paddingTop: inset.top }}>
    <ScrollView
      keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets keyboardDismissMode="interactive"
      contentContainerStyle={{ paddingTop: 8, paddingHorizontal: space.s4, paddingBottom: dock ? 24 : 40, gap: space.s4 }}
      refreshControl={refresh ? <RefreshControl refreshing={spin} tintColor={c.primary} onRefresh={() => { haptic(); setSpin(true); refreshAll(); setTimeout(() => { setSpin(false); notify('Updated just now'); }, 700); }} /> : undefined}>
      {children}
    </ScrollView>
    {dock && <View style={{ paddingHorizontal: space.s4, paddingTop: space.s3, paddingBottom: Math.max(inset.bottom, 12), gap: space.s2, backgroundColor: c.paper, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }}>{dock}</View>}
  </View>;
}

export function Card({ children, style, pad = true }: { children: ReactNode; style?: StyleProp<ViewStyle>; pad?: boolean }) {
  const { c } = useTheme();
  return <View style={[{ backgroundColor: c.surface, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, borderColor: c.line, overflow: 'hidden' }, pad ? { padding: space.s4, gap: space.s3 } : null, style]}>{children}</View>;
}

export const HStack = ({ children, gap = 8, style }: { children: ReactNode; gap?: number; style?: StyleProp<ViewStyle> }) =>
  <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;

export function Section({ title, right, children }: { title?: string; right?: ReactNode; children: ReactNode }) {
  return <View style={{ gap: space.s2 }}>
    {(title || right) && <HStack style={{ justifyContent: 'space-between' }}>{title ? <T v="micro">{title}</T> : <View />}{right}</HStack>}
    {children}
  </View>;
}

/** List row: leading tile, title + sub, trailing value, chevron when pressable. */
export function Row({ lead, title, sub, end, endSub, onPress, chevron, disabled, style }: {
  lead?: ReactNode; title: ReactNode; sub?: ReactNode; end?: ReactNode; endSub?: ReactNode; onPress?: () => void; chevron?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const { c } = useTheme();
  return <Pressable onPress={onPress} disabled={!onPress || disabled} accessibilityRole={onPress ? 'button' : undefined}
    style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: space.s3, paddingHorizontal: space.s4, paddingVertical: space.s3, minHeight: 56, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line, backgroundColor: pressed ? c.paper2 : 'transparent' }, style]}>
    {lead}
    <View style={{ flex: 1, gap: 2 }}>
      {isValidElement(title) ? title : <T v="body" bold lines={2}>{title}</T>}
      {sub != null && sub !== '' && (isValidElement(sub) ? sub : <T v="small">{sub}</T>)}
    </View>
    {(end != null || endSub != null) && <View style={{ alignItems: 'flex-end', gap: 2, maxWidth: '45%' }}>
      {end == null || isValidElement(end) ? end : <T v="body" bold>{end}</T>}
      {endSub == null || isValidElement(endSub) ? endSub : <T v="small">{endSub}</T>}
    </View>}
    {chevron && onPress && <ChevronRight size={16} color={c.muted} />}
  </Pressable>;
}

/* ───────── Controls ───────── */

type BtnKind = 'primary' | 'secondary' | 'quiet' | 'danger';
export function Btn({ label, onPress, kind = 'primary', disabled, busy, icon, lg, small, style, a11y }: {
  label: string; onPress?: () => void; kind?: BtnKind; disabled?: boolean; busy?: boolean; icon?: ReactNode; lg?: boolean; small?: boolean; style?: StyleProp<ViewStyle>; a11y?: string;
}) {
  const { c } = useTheme();
  const bg = { primary: c.primary, secondary: c.soft, quiet: 'transparent', danger: 'transparent' }[kind];
  const fg = { primary: c.onPrimary, secondary: c.onSoft, quiet: c.primaryText, danger: c.bad }[kind];
  const off = disabled || busy;
  return <Pressable onPress={() => { haptic(); onPress?.(); }} disabled={off} accessibilityRole="button" accessibilityLabel={a11y ?? label} accessibilityState={{ disabled: !!off, busy: !!busy }}
    style={({ pressed }) => [{ backgroundColor: bg, borderRadius: 999, minHeight: small ? 36 : lg ? 54 : 46, paddingHorizontal: small ? 14 : 20, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, opacity: off ? 0.5 : pressed ? 0.85 : 1 }, style]}>
    {busy ? <ActivityIndicator color={fg} size="small" /> : icon}
    <Text style={{ color: fg, fontWeight: '700', fontSize: small ? 14 : lg ? 17 : 16 }} numberOfLines={1}>{label}</Text>
  </Pressable>;
}

/**
 * Deliberate confirm for money moves (web: swipe-to-confirm on touch). Hold for half a second;
 * screen readers get a plain "activate" action. The wallet step after it still asks for Face ID / passcode.
 */
export function ConfirmAction({ label, onConfirm, disabled }: { label: string; onConfirm: () => void; disabled?: boolean }) {
  const { c } = useTheme();
  const [hold, setHold] = useState<'off' | 'holding' | 'armed'>('off');
  const holding = hold !== 'off';
  // Confirm on release, not mid-hold: a sheet opened while the finger is down loses its first tap on iOS.
  return <View style={{ gap: 4 }}>
    <Pressable disabled={disabled} delayLongPress={500} onPressIn={() => { setHold('holding'); haptic(); }}
      onPressOut={() => { if (hold === 'armed') onConfirm(); setHold('off'); }}
      onLongPress={() => { setHold('armed'); haptic('medium'); }}
      accessibilityRole="button" accessibilityLabel={label} accessibilityHint="Press and hold to confirm"
      accessibilityActions={[{ name: 'activate' }]} onAccessibilityAction={() => onConfirm()}
      style={{ backgroundColor: holding ? c.onSoft : c.primary, borderRadius: 999, minHeight: 54, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.5 : 1 }}>
      <Text style={{ color: holding ? c.soft : c.onPrimary, fontWeight: '700', fontSize: 17 }}>{hold === 'armed' ? 'Let go to confirm' : holding ? 'Keep holding…' : label}</Text>
    </Pressable>
    <T v="small" center>Press and hold to confirm</T>
  </View>;
}

export function Chip({ label, on, onPress, disabled }: { label: string; on?: boolean; onPress?: () => void; disabled?: boolean }) {
  const { c } = useTheme();
  return <Pressable onPress={() => { haptic(); onPress?.(); }} disabled={disabled} accessibilityRole="button" accessibilityState={{ selected: !!on, disabled: !!disabled }}
    style={{ paddingHorizontal: 14, minHeight: 36, justifyContent: 'center', borderRadius: 999, backgroundColor: on ? c.primary : c.surface, borderWidth: 1, borderColor: on ? c.primary : c.lineStrong, opacity: disabled ? 0.45 : 1 }}>
    <Text style={{ color: on ? c.onPrimary : c.ink, fontWeight: '600', fontSize: 14 }}>{label}</Text>
  </Pressable>;
}

export function Chips({ children }: { children: ReactNode }) {
  return <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>{children}</ScrollView>;
}

export function Segmented<K extends string>({ value, options, onChange }: { value: K; options: [K, string][]; onChange: (k: K) => void }) {
  const { c } = useTheme();
  return <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', backgroundColor: c.paper2, borderRadius: 999, padding: 3 }}>
    {options.map(([k, label]) => <Pressable key={k} onPress={() => { haptic(); onChange(k); }} accessibilityRole="radio" accessibilityState={{ checked: value === k }}
      style={{ flex: 1, minHeight: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 999, backgroundColor: value === k ? c.surface : 'transparent' }}>
      <Text style={{ color: value === k ? c.ink : c.muted, fontWeight: '600' }}>{label}</Text>
    </Pressable>)}
  </View>;
}

/** − value + : replaces the web's range sliders (no native slider dependency). */
export function Stepper({ value, min, max, step = 1, onChange, label, fmt }: { value: number; min: number; max: number; step?: number; onChange: (v: number) => void; label: string; fmt: (v: number) => string }) {
  const { c } = useTheme();
  const btn = (d: number, text: string) => {
    const next = Math.round((value + d) * 100) / 100;
    const off = next < min || next > max;
    return <Pressable disabled={off} onPress={() => { haptic(); onChange(next); }} accessibilityRole="button" accessibilityLabel={`${d > 0 ? 'Increase' : 'Decrease'} ${label}`}
      style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center', opacity: off ? 0.4 : 1 }}>
      <Text style={{ color: c.onSoft, fontSize: 26, fontWeight: '700' }}>{text}</Text>
    </Pressable>;
  };
  return <View accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ text: fmt(value) }}
    accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
    onAccessibilityAction={e => { const d = e.nativeEvent.actionName === 'increment' ? step : -step; const n = Math.round((value + d) * 100) / 100; if (n >= min && n <= max) onChange(n); }}
    style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
    {btn(-step, '−')}
    <T v="display" style={{ fontSize: 34 }}>{fmt(value)}</T>
    {btn(step, '+')}
  </View>;
}

export function Field({ label, hint, missing, ...input }: TextInputProps & { label: string; hint?: string; missing?: boolean }) {
  const { c } = useTheme();
  return <View style={{ gap: 6, flex: 1 }}>
    <T v="small" color={missing ? c.warn : c.ink2} bold>{label}{hint ? <Text style={{ fontWeight: '400', color: c.muted }}> {hint}</Text> : null}</T>
    <TextInput placeholderTextColor={c.muted} accessibilityLabel={label} {...input}
      style={[{ borderWidth: 1, borderColor: missing ? c.warn : c.lineStrong, borderRadius: radius.input, paddingHorizontal: 12, minHeight: 46, fontSize: 16, color: c.ink, backgroundColor: c.surface }, input.style]} />
  </View>;
}

/* ───────── Identity & money ───────── */

export function Monogram({ name, tone, size = 44, icon, children }: { name?: string; tone: Tone; size?: number; icon?: string; children?: ReactNode }) {
  const { tone: tc } = useTheme();
  const [broken, setBroken] = useState(false);
  const [bg, fg] = tc(tone);
  const logo = !children && !broken && icon?.startsWith('https://') ? icon : null;
  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={{ width: size, height: size, borderRadius: size * 0.3, backgroundColor: bg, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
    {logo ? <Image source={{ uri: logo }} style={{ width: size, height: size }} onError={() => setBroken(true)} />
      : children ?? <Text style={{ color: fg, fontWeight: '800', fontSize: size * 0.36 }}>{(name ?? '').replace(/[^A-Za-z]/g, '').slice(0, 2).toUpperCase()}</Text>}
  </View>;
}

export function Money({ cents, size = 34, color }: { cents: bigint; size?: number; color?: string }) {
  const { c } = useTheme();
  const [whole, frac] = splitUsd(cents);
  return <Text style={{ color: color ?? c.ink, fontWeight: '800', fontSize: size }}>{whole}<Text style={{ fontSize: size * 0.55, fontWeight: '600', opacity: 0.7 }}>{frac}</Text></Text>;
}

export function PriceTag({ token, usd6 }: { token?: string; usd6?: string }) {
  const { c } = useTheme();
  if (!token || !usd6 || usd6 === '0') return null;
  return <View style={{ flexDirection: 'row', borderWidth: 1, borderColor: c.line, borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1, gap: 4, alignSelf: 'flex-start' }}>
    <Text style={{ fontSize: 11, color: c.muted, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' }}>1 {token}</Text>
    <Text style={{ fontSize: 11, color: c.ink2, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' }}>{fmtUsd6(usd6)}</Text>
  </View>;
}

/** The jar: a rounded glass with the fill level; the company logo floats inside. */
export function GlassJar({ pct, ready, size = 84, icon, name, tone }: { pct: number; ready?: boolean; size?: number; icon?: string; name?: string; tone?: Tone }) {
  const { c } = useTheme();
  const h = size * 1.1;
  return <View style={{ width: size, height: h, borderRadius: size * 0.28, borderWidth: 2, borderColor: ready ? c.primary : c.lineStrong, backgroundColor: c.paper2, overflow: 'hidden', justifyContent: 'flex-end' }}>
    <View style={{ height: `${Math.max(4, Math.min(100, pct))}%`, backgroundColor: c.accent, opacity: ready ? 1 : 0.75 }} />
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
      <Monogram name={name} icon={icon} tone={tone ?? 'green'} size={size * 0.42} />
    </View>
  </View>;
}

export type StepState = 'todo' | 'active' | 'done' | 'failed';
export function StepIcon({ state, n }: { state: StepState; n?: number }) {
  const { c } = useTheme();
  const bg = state === 'done' ? c.primary : state === 'failed' ? c.bad : state === 'active' ? c.soft : c.paper2;
  return <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
    {state === 'done' ? <Check size={14} color={c.onPrimary} strokeWidth={3} /> : state === 'failed' ? <X size={14} color="#fff" strokeWidth={3} />
      : state === 'active' ? <ActivityIndicator size="small" color={c.primary} /> : <Text style={{ color: c.muted, fontSize: 12, fontWeight: '700' }}>{n ?? ''}</Text>}
  </View>;
}

export function LinkText({ label, url, onPress }: { label: string; url?: string; onPress?: () => void }) {
  const { c } = useTheme();
  return <Pressable onPress={onPress ?? (() => openUrl(url))} accessibilityRole="link" hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
    {url && <ExtIcon size={13} color={c.primaryText} />}
    <Text style={{ color: c.primaryText, fontWeight: '600', fontSize: 14 }}>{label}</Text>
    {!url && <ChevronRight size={14} color={c.primaryText} />}
  </Pressable>;
}

/** Tinted note: insight (soft), callout (accent), error (bad). */
export function Note({ children, kind = 'soft' }: { children: ReactNode; kind?: 'soft' | 'warn' | 'error' }) {
  const { c } = useTheme();
  const [bg, fg] = kind === 'warn' ? [c.accentSoft, c.accentInk] : kind === 'error' ? ['transparent', c.bad] : [c.soft, c.onSoft];
  return <View accessibilityRole={kind === 'error' ? 'alert' : undefined} style={{ backgroundColor: bg, borderRadius: 12, padding: kind === 'error' ? 0 : 12 }}>
    {isValidElement(children) ? children : <Text style={{ color: fg, fontSize: 14, lineHeight: 20 }}>{children}</Text>}
  </View>;
}

/* ───────── Headers ───────── */

export function FlowHead({ title, back, kicker, right }: { title: string; back: string; kicker?: string; right?: ReactNode }) {
  const { navigate } = useApp();
  const { c } = useTheme();
  return <HStack gap={12} style={{ minHeight: 48 }}>
    <Pressable onPress={() => navigate(back, { dir: 'back' })} accessibilityRole="button" accessibilityLabel="Back" hitSlop={10}
      style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: c.line, alignItems: 'center', justifyContent: 'center' }}>
      <ArrowLeft size={20} color={c.ink} />
    </Pressable>
    <View style={{ flex: 1 }}>{kicker && <T v="micro">{kicker}</T>}<T v="h" lines={1} style={{ fontSize: 19 }}>{title}</T></View>
    {right}
  </HStack>;
}

export function PageHead({ kicker, title, right }: { kicker?: string; title: string; right?: ReactNode }) {
  return <HStack style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
    <View style={{ flexShrink: 1 }}>{kicker && <T v="kicker">{kicker}</T>}<T v="title" style={{ fontSize: 30, lineHeight: 36 }}>{title}</T></View>
    {right}
  </HStack>;
}

/* ───────── States ───────── */

export function Skeleton({ h = 66 }: { h?: number }) {
  const { c } = useTheme();
  return <View accessibilityLabel="Loading" style={{ height: h, borderRadius: radius.card, backgroundColor: c.paper2 }} />;
}
export const SkeletonList = ({ rows = 3 }: { rows?: number }) => <View style={{ gap: 10 }}>{Array.from({ length: rows }, (_, i) => <Skeleton key={i} h={60} />)}</View>;

export function ErrorState({ error, onRetry }: { error: ApiError | null; onRetry?: () => void }) {
  const { c } = useTheme();
  if (!error) return null;
  return <Card style={{ borderColor: c.bad }}>
    <T v="body" color={c.ink2}>{errorCopy(error.code)}</T>
    {onRetry && <Btn label="Try again" kind="secondary" small onPress={onRetry} style={{ alignSelf: 'flex-start' }} />}
  </Card>;
}

export function Empty({ title, body, children }: { title: string; body?: string; children?: ReactNode }) {
  return <Card style={{ alignItems: 'center', paddingVertical: 28 }}>
    <T v="h" center>{title}</T>
    {body && <T v="sub" center>{body}</T>}
    {children}
  </Card>;
}

/* ───────── Sheet ───────── */

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const { c } = useTheme();
  const inset = useSafeAreaInsets();
  return <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
    <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' }} onPress={onClose} accessibilityLabel="Close" />
    <View style={{ backgroundColor: c.paper, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '88%', paddingBottom: Math.max(inset.bottom, 16) }}>
      <HStack style={{ justifyContent: 'space-between', padding: space.s4, paddingBottom: space.s2 }}>
        <T v="h" style={{ flex: 1 }}>{title}</T>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={10}><X size={22} color={c.muted} /></Pressable>
      </HStack>
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets keyboardDismissMode="interactive" contentContainerStyle={{ paddingHorizontal: space.s4, gap: space.s3, paddingBottom: space.s3 }}>{children}</ScrollView>
    </View>
  </Modal>;
}

/** Key/value lines (web `dl.quote-grid`, `.summary-line`). */
export function Lines({ rows }: { rows: [string, ReactNode][] }) {
  const { c } = useTheme();
  return <View style={{ gap: 8 }}>{rows.map(([k, v]) => <HStack key={k} style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
    <Text style={{ color: c.muted, fontSize: 14 }}>{k}</Text>
    {!isValidElement(v) ? <Text style={{ color: c.ink, fontWeight: '600', fontSize: 14, textAlign: 'right', flexShrink: 1, marginLeft: 12 }}>{v}</Text> : v}
  </HStack>)}</View>;
}
