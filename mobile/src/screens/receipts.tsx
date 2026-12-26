/** Port of frontend/components/screens/receipts.tsx. */
import { ReceiptText, Search, X } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { api, type ReceiptRow as RowT } from '../../../frontend/lib/api';
import { toneFor } from '../../../frontend/lib/assets';
import { fmtLocal, fmtUsd6 } from '../../../frontend/lib/money';
import { useApi } from '../../../frontend/lib/use-api';
import { HeaderActions } from '../common';
import { useApp } from '../nav';
import { useTheme } from '../theme';
import { Btn, Card, Chip, Chips, Empty, ErrorState, Monogram, PageHead, Row, Screen, Section, SkeletonList, T } from '../ui';

const stateLabel: Record<RowT['status'], string> = { bought: 'Bought', in_jar: 'In jars', needs_review: 'Needs review', to_confirm: 'Not in jars yet', skipped: 'Skipped', fallback: 'Fallback' };

function shortDate(d: string) {
  const dt = new Date(`${d.slice(0, 10)}T00:00:00`);
  return Number.isNaN(dt.getTime()) ? '' : dt.toLocaleDateString([], { day: 'numeric', month: 'short' });
}

export function ReceiptRow({ r }: { r: RowT }) {
  const { navigate } = useApp();
  const { c } = useTheme();
  const review = r.status === 'needs_review';
  // Unread shops come back as "Receipt"; show the receipt icon, not "RE".
  const shop = /^receipts?$/i.test(r.shop?.trim() ?? '') ? '' : r.shop;
  return <Row
    lead={shop ? <Monogram name={shop} tone={toneFor(shop)} /> : <View style={{ width: 44, height: 44, borderRadius: 13, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}><ReceiptText size={20} color={c.onSoft} /></View>}
    title={r.item || shop || 'Purchase'}
    sub={[shop, shortDate(r.date), r.local.amount !== '0' ? fmtLocal(r.local.amount, r.local.currency) : ''].filter(Boolean).join(' · ')}
    end={fmtUsd6(r.investUsd6)} endSub={<T v="small" color={review ? c.warn : c.muted}>{stateLabel[r.status]}</T>}
    onPress={() => navigate(`/add/${r.id}`)} />;
}

function monthLabel(m: string) {
  const d = new Date(`${m}-01T00:00:00`);
  return Number.isNaN(d.getTime()) ? m || 'Earlier' : d.toLocaleDateString([], { month: 'long', year: 'numeric' });
}

export function Receipts() {
  const { navigate } = useApp();
  const { c } = useTheme();
  const [f, setF] = useState<'all' | 'needs_review' | 'in_jars'>('all');
  const [q, setQ] = useState('');
  const all = useApi('receipts:all', () => api.receipts('all'));
  const data = useApi(`receipts:${f}`, () => api.receipts(f));
  const reviewCount = useMemo(() => all.data?.groups.flatMap(g => g.rows).filter(r => r.status === 'needs_review').length ?? 0, [all.data]);
  const groups = (data.data?.groups ?? []).map(g => ({ ...g, rows: g.rows.filter(r => `${r.item} ${r.shop}`.toLowerCase().includes(q.toLowerCase())) })).filter(g => g.rows.length);

  return <Screen>
    <PageHead kicker="Everything you've added" title="Receipts" right={<HeaderActions items={['funds', 'activity']} />} />
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.surface, borderRadius: 999, borderWidth: 1, borderColor: c.lineStrong, paddingHorizontal: 14, minHeight: 46 }}>
      <Search size={18} color={c.muted} />
      <TextInput value={q} onChangeText={setQ} placeholder="Search shops and items" placeholderTextColor={c.muted} accessibilityLabel="Search receipts" style={{ flex: 1, fontSize: 16, color: c.ink }} />
      {!!q && <Pressable onPress={() => setQ('')} accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={8} style={{ padding: 8, margin: -8 }}><X size={16} color={c.muted} /></Pressable>}
    </View>
    <Chips>
      <Chip label={`All${all.data ? ` ${all.data.stats.count}` : ''}`} on={f === 'all'} onPress={() => setF('all')} />
      <Chip label={`Needs review${reviewCount ? ` · ${reviewCount}` : ''}`} on={f === 'needs_review'} onPress={() => setF('needs_review')} />
      <Chip label="In jars" on={f === 'in_jars'} onPress={() => setF('in_jars')} />
    </Chips>
    <ErrorState error={data.error} onRetry={data.reload} />
    {data.loading && <SkeletonList rows={4} />}
    {data.data && !groups.length && (q ? <T v="sub" center>Nothing matches “{q}”.</T>
      : <Empty title={f === 'all' ? 'No receipts yet' : 'Nothing here'} body={f === 'all' ? 'Add a purchase and it shows up here, with where your share went.' : undefined}>
        {f === 'all' && <Btn label="Add a purchase" onPress={() => navigate('/add')} />}
      </Empty>)}
    {groups.map(g => <Section key={g.month} title={monthLabel(g.month)}><Card pad={false}>{g.rows.map(r => <ReceiptRow key={r.id} r={r} />)}</Card></Section>)}
  </Screen>;
}
