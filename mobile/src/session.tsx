/** Native session (docs/17 §3): Privy owns Google sign-in and the embedded wallets; our API owns the session. */
import { PrivyProvider, useEmbeddedEthereumWallet, useEmbeddedSolanaWallet, useLoginWithOAuth, usePrivy } from '@privy-io/expo';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { arc } from 'viem/chains';
import { api, ApiError, configureApi, type Me } from '../../frontend/lib/api';
import * as fixtures from '../../frontend/lib/shot-fixtures';
import { setPrivyBridge } from '../../frontend/lib/sign-action';
import { clearApiCache, setCacheOwner } from '../../frontend/lib/use-api';
import { installMocks } from './mocks';

const TOKEN_KEY = 'ob_session';
const API_URL = process.env.EXPO_PUBLIC_API_URL ?? '';
const PRIVY_APP_ID = process.env.EXPO_PUBLIC_PRIVY_APP_ID ?? '';
const PRIVY_CLIENT_ID = process.env.EXPO_PUBLIC_PRIVY_CLIENT_ID ?? '';
/** Demo data for simulator testing. `__DEV__` keeps it out of every store build, whatever the env says. */
export const MOCKS = __DEV__ && process.env.EXPO_PUBLIC_MOCKS === '1';

// Held in memory for request headers; the only copy at rest is in the Keychain / Keystore.
let token: string | null = null;
configureApi({ base: API_URL, authHeaders: (): Record<string, string> => (token ? { authorization: `Bearer ${token}` } : {}) });
if (MOCKS) installMocks();

async function saveToken(t: string | null) {
  token = t;
  if (t) await SecureStore.setItemAsync(TOKEN_KEY, t, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  else await SecureStore.deleteItemAsync(TOKEN_KEY);
}

const b64ToBytes = (b64: string) => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
const bytesToB64 = (u8: Uint8Array) => { let s = ''; for (const b of u8) s += String.fromCharCode(b); return btoa(s); };
const noWallet = () => Object.assign(new Error('CHALLENGE_FAILED'), { code: 'CHALLENGE_FAILED' });

/** Privy's native SDK shows no confirm sheet, so every signature needs the device owner present. */
async function userPresent() {
  const r = await LocalAuthentication.authenticateAsync({ promptMessage: 'Confirm with Ownback' });
  // No biometrics or passcode set up: fall through rather than lock the user out of their own money.
  if (!r.success && r.error !== 'not_enrolled' && r.error !== 'passcode_not_set') throw noWallet();
}

/** Same shape as the web's session-context, so ported screens read it the same way. */
export type Session = {
  me: Me | null | undefined; busy: boolean; error: string | null; configured: boolean;
  signIn: () => void; signOut: () => Promise<void>; refresh: () => Promise<Me | null>;
};
const SessionCtx = createContext<Session | null>(null);
export const useSession = () => useContext(SessionCtx)!;

function PrivySession({ children }: { children: ReactNode }) {
  const { isReady, user, getAccessToken, logout } = usePrivy();
  const { login } = useLoginWithOAuth();
  const { wallets: evmWallets } = useEmbeddedEthereumWallet();
  const { wallets: solWallets } = useEmbeddedSolanaWallet();
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const forget = useCallback(async () => { await saveToken(null); clearApiCache(); setMe(null); }, []);

  // Swap the Privy access token for an Ownback session token (POST /auth/privy, client: native).
  const exchange = useCallback(async () => {
    const at = await getAccessToken();
    if (!at) { setMe(null); return; }
    const r = await api.authPrivy(at, 'native');
    if (!r.sessionToken) throw new ApiError('AUTH_INVALID', 401);
    await saveToken(r.sessionToken);
    setCacheOwner(r.user.id); setMe(r.user);
  }, [getAccessToken]);

  // Start: reuse the stored session; if it expired and Privy still has the user, exchange silently.
  useEffect(() => {
    if (!isReady) return;
    (async () => {
      token = await SecureStore.getItemAsync(TOKEN_KEY);
      try {
        if (token) { const m = await api.me(); setCacheOwner(m.id); setMe(m); return; }
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 401)) { setError((e as ApiError).code ?? 'UPSTREAM'); setMe(null); return; }
        await saveToken(null);
      }
      if (user) await exchange().catch(e => { setError((e as ApiError).code ?? 'AUTH_INVALID'); setMe(null); });
      else setMe(null);
    })();
  }, [isReady, user, exchange]);

  // Privy creates both embedded wallets just after a first login, so the first exchange can miss them.
  // Re-sync every 2s (at most 10 times, ~20s) until the API knows both addresses.
  const synced = useRef(0);
  useEffect(() => {
    if (!me || me.authKind !== 'privy' || !user || (me.evmAddress && me.solAddress) || busy || synced.current >= 10) return;
    const t = setTimeout(() => { synced.current++; exchange().catch(() => {}); }, 2000);
    return () => clearTimeout(t);
  }, [me, user, busy, exchange, evmWallets, solWallets]);

  // Same WalletBridge as the web (frontend/lib/sign-action.ts); signAction + arc-guard run unchanged.
  useEffect(() => {
    const evm = evmWallets[0];
    const sol = solWallets?.find(w => !me?.solAddress || w.address === me.solAddress) ?? solWallets?.[0];
    setPrivyBridge({
      sendEvmTx: async (chainId, call) => {
        if (!evm) throw noWallet();
        await userPresent();
        const p = await evm.getProvider();
        await p.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: `0x${chainId.toString(16)}` }] });
        return await p.request({ method: 'eth_sendTransaction', params: [{ from: evm.address, to: call.to, data: call.data, value: '0x0' }] });
      },
      signSol: async (txBase64) => {
        if (!sol) throw noWallet();
        await userPresent();
        const p = await sol.getProvider();
        const { signedTransaction } = await p.request({ method: 'signTransaction', params: { transaction: b64ToBytes(txBase64) } });
        return bytesToB64(signedTransaction);
      },
      signTypedData: async (td) => {
        if (!evm) throw noWallet();
        await userPresent();
        const p = await evm.getProvider();
        return await p.request({ method: 'eth_signTypedData_v4', params: [evm.address, JSON.stringify(td)] });
      },
    });
    return () => setPrivyBridge(null);
  }, [evmWallets, solWallets, me?.solAddress]);

  const refresh = useCallback(async () => {
    try { const m = await api.me(); setMe(m); return m; }
    catch (e) { if (e instanceof ApiError && e.status === 401) { await forget(); return null; } return me ?? null; }
  }, [forget, me]);

  const value = useMemo<Session>(() => ({
    me, busy, error, configured: !!PRIVY_APP_ID && !!PRIVY_CLIENT_ID && !!API_URL, refresh,
    signIn: () => {
      setError(null); setBusy(true);
      (user ? exchange() : login({ provider: 'google' }).then(exchange))
        .catch(e => setError((e as ApiError).code ?? 'AUTH_INVALID'))
        .finally(() => setBusy(false));
    },
    signOut: async () => { await api.logout().catch(() => {}); await logout().catch(() => {}); await forget(); },
  }), [me, busy, error, user, exchange, login, logout, forget, refresh]);
  return <SessionCtx.Provider value={value}>{children}</SessionCtx.Provider>;
}

/** Demo session: starts signed out so the sign-in screen is testable; "Continue with Google" signs in at once. */
function MockSession({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null | undefined>(null);
  const value = useMemo<Session>(() => ({
    me, busy: false, error: null, configured: true,
    refresh: async () => me ?? null,
    signIn: () => { setCacheOwner(null); setMe(fixtures.me); },
    signOut: async () => { clearApiCache(); setMe(null); },
  }), [me]);
  return <SessionCtx.Provider value={value}>{children}</SessionCtx.Provider>;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  if (MOCKS) return <MockSession>{children}</MockSession>;
  return (
    <PrivyProvider
      appId={PRIVY_APP_ID}
      clientId={PRIVY_CLIENT_ID}
      supportedChains={[arc]}
      config={{ embedded: { ethereum: { createOnLogin: 'users-without-wallets' }, solana: { createOnLogin: 'users-without-wallets' } } }}
    >
      <PrivySession>{children}</PrivySession>
    </PrivyProvider>
  );
}
