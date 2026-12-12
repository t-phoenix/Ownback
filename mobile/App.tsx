/** App shell: same session gate and route table as frontend/components/ownback-app.tsx, with a native tab bar. */
import { StatusBar } from 'expo-status-bar';
import { ChartPie, House, PiggyBank, Plus, Receipt } from 'lucide-react-native';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { MARKETS } from './src/common';
import { NavProvider, TAB_PATHS, useApp } from './src/nav';
import { SessionProvider, useSession } from './src/session';
import { ThemeProvider, useTheme } from './src/theme';
import { Btn, T, haptic } from './src/ui';
import { AddPurchase, Confirm, ReadError, Reading, Saved, TypeIt } from './src/screens/add';
import { BuyDone, BuyReview, Jars, SellDone, SellReview } from './src/screens/buy';
import { Holding, Holdings } from './src/screens/holdings';
import { Borrow, LoanPage } from './src/screens/loans';
import { Activity, Home } from './src/screens/home';
import { MarketAsset, Markets } from './src/screens/markets';
import { Rules, SignIn } from './src/screens/onboarding';
import { Receipts } from './src/screens/receipts';
import { Funds, Settings } from './src/screens/settings';
import { DeleteWallet, Send } from './src/screens/wallet';

/** A screen that throws shows a retry card instead of a white app. */
class ScreenBoundary extends Component<{ children: ReactNode; resetKey: string }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error(error, info.componentStack); }
  componentDidUpdate(prev: { resetKey: string }) { if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null }); }
  render() {
    if (!this.state.error) return this.props.children;
    return <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 12 }}>
      <T v="title" center>Something went wrong</T>
      <Btn label="Try again" onPress={() => this.setState({ error: null })} />
    </View>;
  }
}

function route(path: string, onboarded: boolean): ReactNode {
  const [route, query = ''] = path.split('?');
  const q = new URLSearchParams(query);
  const seg = route.split('/').filter(Boolean);
  if (!onboarded) return route === '/funds' ? <Funds /> : <Rules />;
  if (route === '/funds') return <Funds />;
  if (route === '/send') return <Send asset={q.get('asset') ?? undefined} />;
  if (route === '/wallet/delete') return <DeleteWallet />;
  if (route === '/activity') return <Activity />;
  if (route === '/add/reading') return <Reading />;
  if (route === '/add/error') return <ReadError />;
  if (route === '/add/type') return <TypeIt />;
  if (seg[0] === 'add' && seg[1] && seg[2] === 'saved') return <Saved id={seg[1]} />;
  if (seg[0] === 'add' && seg[1]) return <Confirm id={seg[1]} />;
  if (route === '/jars') return <Jars />;
  if (MARKETS && route === '/markets') return <Markets />;
  if (MARKETS && seg[0] === 'markets' && seg[1]) { const t = q.get('trade'); return <MarketAsset id={decodeURIComponent(seg[1])} trade={t === 'buy' || t === 'sell' ? t : undefined} trades={q.get('trades') === '1'} />; }
  if (route === '/buy/review') return <BuyReview all={q.has('all')} assetId={q.get('asset') ?? undefined} amountUsd6={q.get('amount') ?? undefined} />;
  if (seg[0] === 'buy' && seg[1]) return <BuyDone batchId={seg[1]} />;
  if (seg[0] === 'sell' && seg[1] === 'review' && seg[2]) return MARKETS ? <MarketAsset id={decodeURIComponent(seg[2])} trade="sell" /> : <SellReview assetId={decodeURIComponent(seg[2])} />;
  if (seg[0] === 'sell' && seg[1]) return <SellDone sellId={seg[1]} />;
  if (route === '/borrow') return <Borrow assetId={q.get('asset') ?? ''} loanId={q.get('loan') ?? undefined} />;
  if (seg[0] === 'loans' && seg[1]) return <LoanPage loanId={seg[1]} />;
  if (seg[0] === 'holdings' && seg[1]) return <Holding id={decodeURIComponent(seg[1])} />;
  if (route === '/holdings') return <Holdings />;
  if (route === '/add') return <AddPurchase />;
  if (route === '/receipts') return <Receipts />;
  if (route === '/settings') return <Settings />;
  return <Home />;
}

const TABS = [['/', 'Home', House], ['/holdings', 'Holdings', ChartPie], ['/add', 'Add', Plus], ['/receipts', 'Receipts', Receipt], ['/jars', 'Jars', PiggyBank]] as const;

function TabBar() {
  const { path, navigate } = useApp();
  const { c } = useTheme();
  const inset = useSafeAreaInsets();
  return <View accessibilityRole="tablist" style={{ flexDirection: 'row', backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.line, paddingBottom: Math.max(inset.bottom, 8), paddingTop: 8 }}>
    {TABS.map(([p, label, Icon]) => {
      const on = p === '/' ? path === '/' : path.startsWith(p);
      const add = p === '/add';
      return <Pressable key={p} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={label} onPress={() => { haptic(); navigate(p); }} style={{ flex: 1, alignItems: 'center', gap: 2 }}>
        {add ? <View style={{ backgroundColor: c.primary, borderRadius: 14, padding: 6 }}><Icon size={22} color={c.onPrimary} /></View> : <Icon size={22} color={on ? c.primaryText : c.muted} />}
        <Text style={{ fontSize: 11, fontWeight: on ? '700' : '500', color: on ? c.primaryText : c.muted }}>{label}</Text>
      </Pressable>;
    })}
  </View>;
}

function Shell() {
  const { me } = useSession();
  const { path, toast } = useApp();
  const { c, dark } = useTheme();
  const inset = useSafeAreaInsets();
  const tab = !!me?.onboarded && TAB_PATHS.includes(path.split('?')[0]);
  const screen = me === undefined ? <View style={{ flex: 1, justifyContent: 'center' }}><ActivityIndicator color={c.primary} /></View>
    : me === null ? <SignIn /> : route(path, me.onboarded);
  return <View style={{ flex: 1, backgroundColor: c.paper }}>
    <StatusBar style={dark ? 'light' : 'dark'} />
    <View key={me ? path : 'signin'} style={{ flex: 1 }}><ScreenBoundary resetKey={path}>{screen}</ScreenBoundary></View>
    {tab && <TabBar />}
    {toast && <View pointerEvents="none" accessibilityLiveRegion="polite" style={{ position: 'absolute', left: 20, right: 20, bottom: inset.bottom + (tab ? 80 : 24), alignItems: 'center' }}>
      <View key={toast.id} style={{ backgroundColor: c.ink, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 10 }}><Text style={{ color: c.paper, fontWeight: '600' }}>{toast.text}</Text></View>
    </View>}
  </View>;
}

export default function App() {
  return <SafeAreaProvider>
    <ThemeProvider>
      <NavProvider>
        <SessionProvider><Shell /></SessionProvider>
      </NavProvider>
    </ThemeProvider>
  </SafeAreaProvider>;
}
