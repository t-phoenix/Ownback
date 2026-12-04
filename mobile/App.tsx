import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, Pressable, SafeAreaView, StyleSheet, Text } from 'react-native';
import { api } from '../frontend/lib/api';
import { fmtUsd6 } from '../frontend/lib/money';
import { useApi } from '../frontend/lib/use-api';
import { SessionProvider, useSession } from './src/session';

// shortcut: one placeholder screen proving login + API; port the real screens next (docs/17 §8).
function Home() {
  const { me, busy, error, signIn, signOut } = useSession();
  const home = useApi(me ? 'home' : null, api.home);
  if (me === undefined) return <ActivityIndicator />;
  if (!me) {
    return (
      <>
        <Text style={s.h}>Own what you buy</Text>
        <Pressable style={s.btn} onPress={signIn} disabled={busy} accessibilityRole="button">
          <Text style={s.btnText}>{busy ? 'Signing in…' : 'Continue with Google'}</Text>
        </Pressable>
        {error && <Text style={s.err}>{error}</Text>}
      </>
    );
  }
  return (
    <>
      <Text style={s.h}>Hi {me.displayName}</Text>
      <Text>{home.data ? fmtUsd6(home.data.balance.totalUsd6) : '…'}</Text>
      <Pressable style={s.btn} onPress={signOut} accessibilityRole="button"><Text style={s.btnText}>Sign out</Text></Pressable>
    </>
  );
}

export default function App() {
  return (
    <SessionProvider>
      <SafeAreaView style={s.root}><Home /></SafeAreaView>
      <StatusBar style="dark" />
    </SessionProvider>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, backgroundColor: '#fff' },
  h: { fontSize: 24, fontWeight: '700' },
  btn: { backgroundColor: '#0F7B4F', paddingHorizontal: 20, paddingVertical: 12, borderRadius: 12 },
  btnText: { color: '#fff', fontWeight: '600' },
  err: { color: '#B42318' },
});
