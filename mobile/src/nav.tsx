/**
 * Path-based navigation, same paths as the web app (frontend/components/ownback-app.tsx), so screen
 * logic and server links (`/buy/:id`, `/add/:id`) port unchanged. Tabs reset the stack; the rest push.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BackHandler } from 'react-native';

export const TAB_PATHS = ['/', '/holdings', '/add', '/receipts', '/jars'];
export type Navigate = (to: string, opts?: { dir?: 'back' | 'fwd'; replace?: boolean }) => void;
type Nav = { path: string; navigate: Navigate; back: () => void; notify: (text: string) => void; toast: { id: number; text: string } | null };

const Ctx = createContext<Nav | null>(null);
export const useApp = () => useContext(Ctx)!;

export function NavProvider({ children }: { children: ReactNode }) {
  const [stack, setStack] = useState<string[]>(['/']);
  const [toast, setToast] = useState<Nav['toast']>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const path = stack[stack.length - 1];

  const navigate = useCallback<Navigate>((raw, opts) => {
    const to = raw.split('#')[0] || '/';
    setStack(s => {
      if (s[s.length - 1] === to) return s;
      if (TAB_PATHS.includes(to)) return [to];
      if (opts?.replace) return [...s.slice(0, -1), to];
      if (opts?.dir === 'back') { const i = s.lastIndexOf(to); return i >= 0 ? s.slice(0, i + 1) : [...s.slice(0, -1), to]; }
      return [...s, to];
    });
  }, []);
  const back = useCallback(() => setStack(s => (s.length > 1 ? s.slice(0, -1) : s[0] !== '/' ? ['/'] : s)), []);
  const notify = useCallback((text: string) => {
    clearTimeout(timer.current);
    setToast({ id: Date.now(), text });
    timer.current = setTimeout(() => setToast(null), 2400);
  }, []);

  // Android back: pop the stack, then go Home, then leave the app.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stack.length > 1 || stack[0] !== '/') { back(); return true; }
      return false;
    });
    return () => sub.remove();
  }, [stack, back]);

  const value = useMemo(() => ({ path, navigate, back, notify, toast }), [path, navigate, back, notify, toast]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
