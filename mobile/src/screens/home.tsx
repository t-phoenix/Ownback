/** Port of frontend/components/screens/home.tsx (phone layout). */
import { ArrowUpRight, BellRing, CheckCircle2, CircleDollarSign, Gauge, Inbox, Mail, Plus, ReceiptText, Send, Zap, Bell } from 'lucide-react-native';
import { useEffect, useMemo, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api, type MarketItem, type ReceiptRow as RowT } from '../../../frontend/lib/api';
import { assetName, toneFor } from '../../../frontend/lib/assets';
import { activityTitle } from '../../../frontend/lib/copy';
import { change, fmtPrice, usMarketCopy } from '../../../frontend/lib/markets';
import { centsOf, fmtUsd6, pct } from '../../../frontend/lib/money';
import { useApi } from '../../../frontend/lib/use-api';
import { HeaderActions, MARKETS, markActivitySeen } from '../common';
import { useApp } from '../nav';
import { useSession } from '../session';
import { useTheme } from '../theme';
import { Btn, Card, Empty, ErrorState, FlowHead, GlassJar, HStack, LinkText, Money, Monogram, Row, Screen, Section, Skeleton, SkeletonList, T } from '../ui';
import { ReceiptRow } from './receipts';
import { LoanBanner, LoansHomeCard } from './loans';

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

/** Monday-first index of today, and which days this week had a receipt. */
function weekStrip(rows: RowT[]) {
  const now = new Date();
  const today = (now.getDay() + 6) % 7;
  const monday = new Date(now); monday.setHours(0, 0, 0, 0); monday.setDate(now.getDate() - today);
  const added = Array(7).fill(false) as boolean[];
  for (const r of rows) {
    const i = Math.floor((new Date(`${r.date.slice(0, 10)}T00:00:00`).getTime() - monday.getTime()) / 86_400_000);
    if (i >= 0 && i < 7) added[i] = true;
  }
  return { added, today, count: added.filter(Boolean).length };
}
const DAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** `onWhite`: drawn on a white pill, so keep light-theme colours in dark mode. */
export function Logo({ onWhite }: { onWhite?: boolean }) {
  const { c } = useTheme();
  const ink = onWhite ? '#0E2A1F' : c.ink, primary = onWhite ? '#0F7B4F' : c.primary;
  return <HStack gap={8}>
    <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: primary, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: 12, height: 12, borderTopRightRadius: 12, backgroundColor: c.accent, position: 'absolute', top: 4, right: 4 }} />
    </View>
    <Text style={{ fontSize: 20, fontWeight: '800', color: ink }}>Ownback</Text>
  </HStack>;
}

export function Home() {
  const { navigate } = useApp();
  const { c } = useTheme();
  const { me } = useSession();
  const home = useApi('home', api.home);
  const jars = useApi('jars', api.jars);
  const receipts = useApi('receipts:all', () => api.receipts('all'));
  const gmail = useApi('gmail', api.gmailState);

  const allRows = useMemo(() => receipts.data?.groups.flatMap(g => g.rows) ?? [], [receipts.data]);
  const week = weekStrip(allRows);
  const ready = (jars.data?.jars ?? []).filter(j => j.state === 'ready');
  const review = allRows.filter(r => r.status === 'needs_review');
  const b = home.data?.balance;
  const owned = centsOf(b?.byType.stocksCommodities), dollars = centsOf(b?.byType.stablecoins);
  const total = centsOf(b?.totalUsd6);
  const firstTime = home.data && home.data.stats.receipts === 0;

  const deck: { id: string; title: string; body: string; icon: ReactNode; meta?: string; path: string }[] = [
    ...(ready.length ? [{ id: 'jars', title: `${ready.length} jar${ready.length > 1 ? 's' : ''} ready`, body: 'Review the prices and buy', icon: <Zap size={18} color={c.onSoft} />, meta: fmtUsd6(ready.reduce((s, j) => s + BigInt(j.amountUsd6), 0n)), path: '/jars' }] : []),
    ...(review.length ? [{ id: 'review', title: activityTitle.needs_review, body: `${review[0].shop} receipt · ${review[0].item}`, icon: <ReceiptText size={18} color={c.onSoft} />, path: `/add/${review[0].id}` }] : []),
    ...(gmail.data?.state === 'found' && gmail.data.newCount ? [{ id: 'gmail', title: `${gmail.data.newCount} new invoices in Gmail`, body: (gmail.data.firstShops ?? []).join(' · '), icon: <Mail size={18} color={c.onSoft} />, path: '/add' }] : []),
  ];

  return <Screen>
    <HStack style={{ justifyContent: 'space-between' }}><Logo /><HeaderActions items={['markets', 'activity', 'settings']} /></HStack>
    <T v="kicker">{greeting()}{me?.displayName && me.displayName !== 'You' ? `, ${me.displayName}` : ''}</T>
    <ErrorState error={home.error} onRetry={home.reload} />
    <LoanBanner />

    {/* The vault: the one dark, heavy object on the page. */}
    <Pressable onPress={() => navigate('/holdings')} accessibilityRole="button" accessibilityLabel={`Total balance ${fmtUsd6(b?.totalUsd6)}. View holdings`}
      style={{ backgroundColor: c.vault, borderRadius: 24, padding: 20, gap: 10 }}>
      <HStack style={{ justifyContent: 'space-between' }}>
        <HStack gap={6}><CircleDollarSign size={15} color={c.onVaultMuted} /><T v="small" color={c.onVaultMuted}>Total balance</T></HStack>
        <ArrowUpRight size={18} color={c.onVaultMuted} />
      </HStack>
      {b ? <Money cents={total} size={40} color={c.onVault} /> : <T v="display" color={c.onVault}>$—</T>}
      <View style={{ height: 8, borderRadius: 4, backgroundColor: '#2C4A3D', overflow: 'hidden' }}><View style={{ width: `${pct(owned, total || 1n)}%`, height: 8, backgroundColor: c.accent }} /></View>
      <HStack gap={16}>
        <T v="small" color={c.onVaultMuted}>You own <Text style={{ color: c.onVault, fontWeight: '700' }}>{fmtUsd6(b?.byType.stocksCommodities)}</Text></T>
        <T v="small" color={c.onVaultMuted}>Dollars <Text style={{ color: c.onVault, fontWeight: '700' }}>{fmtUsd6(b?.byType.stablecoins)}</Text></T>
      </HStack>
    </Pressable>
    <HStack gap={10}>
      <Btn label="Add funds" icon={<Plus size={18} color={c.onPrimary} strokeWidth={2.4} />} onPress={() => navigate('/funds')} style={{ flex: 1 }} />
      <Btn kind="secondary" label="Send" icon={<Send size={17} color={c.onSoft} />} onPress={() => navigate('/send')} style={{ flex: 1 }} />
    </HStack>

    {firstTime ? <Card>
      <T v="title">Add your first purchase</T>
      <T v="sub">Snap a receipt or an order screenshot. {dollars === 0n ? 'Then add a few dollars so it has something to put to work.' : 'A small share goes into the companies behind it.'}</T>
      <Btn label="Add a purchase" onPress={() => navigate('/add')} />
    </Card> : <Section title="Waiting for you" right={deck.length ? <T v="small" bold>{deck.length}</T> : undefined}>
      {deck.length ? deck.map(d => <Card key={d.id} pad={false}>
        <Row lead={<View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}>{d.icon}</View>}
          title={d.title} sub={d.body} end={d.meta} onPress={() => navigate(d.path)} chevron style={{ borderBottomWidth: 0 }} />
      </Card>) : <Card><HStack gap={12}><CheckCircle2 size={22} color={c.good} /><View style={{ flex: 1 }}><T v="body" bold>You&apos;re all caught up</T><T v="small">We&apos;ll remind you on Sunday.</T></View></HStack></Card>}
    </Section>}

    {!!jars.data?.jars.length && <Section title="Brands you buy, owned" right={<LinkText label="All" onPress={() => navigate('/jars')} />}>
      <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
        {jars.data.jars.map(j => <Pressable key={j.assetId} onPress={() => navigate('/jars')} accessibilityRole="button" accessibilityLabel={`${assetName(j.assetId, j.name)} jar ${fmtUsd6(j.amountUsd6)}`}
          style={{ width: 150, backgroundColor: c.surface, borderRadius: 16, padding: 14, gap: 6, borderWidth: StyleSheet.hairlineWidth, borderColor: c.line }}>
          <HStack style={{ justifyContent: 'space-between' }}>
            <Monogram name={assetName(j.assetId, j.name)} icon={j.icon} tone={toneFor(j.assetId)} size={36} />
            <T v="small" bold color={j.state === 'ready' ? c.good : c.accentInk}>{j.state === 'ready' ? 'Ready' : 'Filling'}</T>
          </HStack>
          <T v="body" bold lines={1}>{assetName(j.assetId, j.name)}</T>
          <T v="h">{fmtUsd6(j.amountUsd6)}</T>
          <T v="small">{pct(BigInt(j.amountUsd6), BigInt(j.readyMinUsd6))}% of {fmtUsd6(j.readyMinUsd6)}</T>
        </Pressable>)}
      </ScrollView>
    </Section>}

    <Card>
      <HStack style={{ justifyContent: 'space-between' }}><View><T v="micro">This week</T><T v="h">Buy day is Sunday</T></View><BellRing size={18} color={c.accentInk} /></HStack>
      <HStack style={{ justifyContent: 'space-between' }} >
        {DAYS.map((d, i) => <View key={i} style={{ alignItems: 'center', gap: 4 }} accessibilityLabel={`${d}${week.added[i] ? ', receipt added' : ''}`}>
          <T v="small" bold={i === week.today}>{d}</T>
          <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: week.added[i] ? c.primary : c.paper2, borderWidth: i === week.today ? 2 : 0, borderColor: c.primary }} />
        </View>)}
      </HStack>
      <T v="sub">{week.count ? `${week.count} ${week.count === 1 ? 'day' : 'days'} with a receipt this week.` : 'No receipts yet this week.'} Add the rest before Sunday and they&apos;re in this week&apos;s buy.</T>
    </Card>

    <Card>
      <HStack style={{ justifyContent: 'space-between' }}><T v="h">Next buy</T>{ready.length > 0 && <T v="small" bold color={c.good}>{ready.length} ready</T>}</HStack>
      {jars.loading ? <Skeleton h={90} /> : jars.data?.jars.length ? <HStack gap={14} style={{ justifyContent: 'flex-start' }}>
        {jars.data.jars.slice(0, 4).map(j => <View key={j.assetId} style={{ alignItems: 'center', gap: 4, width: 64 }}>
          <GlassJar pct={pct(BigInt(j.amountUsd6), BigInt(j.readyMinUsd6))} ready={j.state === 'ready'} size={52} icon={j.icon} name={assetName(j.assetId, j.name)} tone={toneFor(j.assetId)} />
          <T v="small" lines={1}>{assetName(j.assetId, j.name)}</T>
          <T v="small" bold>{fmtUsd6(j.amountUsd6)}</T>
        </View>)}
      </HStack> : <T v="sub">Your jars fill as you add purchases.</T>}
      <Btn disabled={!ready.length} onPress={() => navigate('/jars')} label={ready.length ? `Review and buy ${ready.length} jar${ready.length > 1 ? 's' : ''}` : 'Nothing ready yet'} />
      <T v="small" center>Nothing buys without your OK.</T>
    </Card>

    <LoansHomeCard top={home.data?.topHoldings} />
    {MARKETS && <MarketsCard />}

    <Section title="Recent receipts" right={<LinkText label="All" onPress={() => navigate('/receipts')} />}>
      {home.loading ? <SkeletonList rows={2} /> : home.data?.recentReceipts.length
        ? <Card pad={false}>{home.data.recentReceipts.map(r => <ReceiptRow key={r.id} r={r} />)}</Card>
        : <Empty title="No receipts yet" body="Snap one from the Add tab." />}
    </Section>

    {receipts.data && receipts.data.stats.count > 0 && <Card style={{ backgroundColor: c.soft, borderColor: c.soft }}>
      <T v="sub" color={c.onSoft}>You&apos;ve put <Text style={{ fontWeight: '700' }}>{fmtUsd6(receipts.data.stats.putToWorkUsd6)}</Text> to work from <Text style={{ fontWeight: '700' }}>{receipts.data.stats.count}</Text> receipts worth {fmtUsd6(receipts.data.stats.spentUsd6)}.</T>
    </Card>}
  </Screen>;
}

const MOVER_MIN_LIQ = 50_000_000_000n; // $50K in Usd6

/** Home · top 3 movers among priced assets (D34). Never shows an error on Home. */
function MarketsCard() {
  const { navigate } = useApp();
  const { c } = useTheme();
  const m = useApi('markets', api.markets);
  const movers = (m.data?.items ?? [])
    .filter((i): i is MarketItem & { change24hBps: number } => i.change24hBps != null && i.priceUsd6 != null && BigInt(i.liquidityUsd6 ?? 0) >= MOVER_MIN_LIQ)
    .sort((a, b) => Math.abs(b.change24hBps) - Math.abs(a.change24hBps)).slice(0, 3);
  if (m.error && !m.data) return null;
  return <Card pad={false}>
    <HStack style={{ justifyContent: 'space-between', padding: 16, paddingBottom: 4 }}><T v="h">Markets</T>{m.data && <T v="small">{usMarketCopy[m.data.usMarket]}</T>}</HStack>
    {!m.data ? <View style={{ padding: 16 }}><SkeletonList rows={3} /></View> : movers.map(i => {
      const ch = change(i.change24hBps); const name = assetName(i.assetId, i.name);
      return <Row key={i.assetId} lead={<Monogram name={name} icon={i.icon} tone={toneFor(i.assetId)} size={32} />} title={name} sub={i.token}
        end={fmtPrice(i.priceUsd6)} endSub={ch ? <T v="small" bold color={ch.cls === 'up' ? c.good : ch.cls === 'dn' ? c.bad : c.muted}>{ch.text}</T> : undefined}
        onPress={() => navigate(`/markets/${encodeURIComponent(i.assetId)}`)} />;
    })}
    <View style={{ padding: 14 }}><LinkText label="See all markets" onPress={() => navigate('/markets')} /></View>
  </Card>;
}

const activityIcon = (kind: string, color: string) => {
  const p = { size: 17, color };
  return ({ jar_ready: <Zap {...p} />, receipt_matched: <ReceiptText {...p} />, needs_review: <Inbox {...p} />, deposit_added: <CircleDollarSign {...p} />, buy_done: <CheckCircle2 {...p} />, limit_warning: <Gauge {...p} /> } as Record<string, ReactNode>)[kind] ?? <Bell {...p} />;
};

export function Activity() {
  const { navigate } = useApp();
  const { c } = useTheme();
  const a = useApi('activity', api.activity);
  useEffect(() => { if (a.data) markActivitySeen(); }, [a.data]);
  return <Screen>
    <FlowHead title="Activity" back="/" />
    <ErrorState error={a.error} onRetry={a.reload} />
    {a.loading && <SkeletonList rows={4} />}
    {a.data && !a.data.groups.length && <Empty title="Nothing here yet" body="Receipts, jars and buys show up here as they happen." />}
    {a.data?.groups.map(g => <Section key={g.label} title={g.label}>
      <Card pad={false}>{g.items.map(it => <Row key={it.id}
        lead={<View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}>{activityIcon(it.kind, c.onSoft)}</View>}
        title={activityTitle[it.kind] ?? it.title} sub={it.body}
        endSub={new Date(it.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        onPress={() => navigate(it.link || '/')} />)}</Card>
    </Section>)}
  </Screen>;
}
