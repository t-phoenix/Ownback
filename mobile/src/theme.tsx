/** Design tokens from frontend/design-tokens.md (Ledger Green), light and dark. */
import * as SecureStore from 'expo-secure-store';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import type { Tone } from '../../frontend/lib/assets';

const light = {
  ink: '#0E2A1F', ink2: '#29443A', muted: '#56665D', primary: '#0F7B4F', primaryText: '#0F7B4F', onPrimary: '#FFFFFF',
  accent: '#E9B949', accentSoft: '#FBF2D6', accentInk: '#7A5300', paper: '#F6F8F5', paper2: '#EDF2EE', surface: '#FFFFFF',
  soft: '#DDF0E5', onSoft: '#0A5A39', line: '#E1E8E3', lineStrong: '#C9D5CD', good: '#0F7B4F', warn: '#8A5F00', bad: '#B4342B', warnSoft: '#FBF0D5', badSoft: '#FBE7E4',
  vault: '#0F2A1E', onVault: '#F6F8F5', onVaultMuted: '#A7C2B4',
};
const dark: typeof light = {
  ink: '#F2F6F3', ink2: '#D3E0D8', muted: '#A3B8AC', primary: '#4CC38A', primaryText: '#6FD6A2', onPrimary: '#0B2219',
  accent: '#E9B949', accentSoft: '#3A3218', accentInk: '#F2D27A', paper: '#0B2219', paper2: '#0E281E', surface: '#13332A',
  soft: '#1D4536', onSoft: '#A6E8C6', line: '#234A3B', lineStrong: '#2F5C4A', good: '#6FD6A2', warn: '#F2C55C', bad: '#FF8A7E', warnSoft: '#3A3218', badSoft: '#3D1F1C',
  vault: '#071A12', onVault: '#F6F8F5', onVaultMuted: '#A7C2B4',
};
export type Colors = typeof light;

/** Monogram tiles: background / foreground per tone (≥ 6.6:1 in both themes). */
// Same pairs as frontend/app/globals.css .tone-*
const tonesLight: Record<Tone, [string, string]> = {
  green: ['#D3ECDF', '#0A5A39'], mint: ['#D6EEE7', '#13544A'], gold: ['#F6E6B2', '#634500'], clay: ['#F3DED2', '#77391C'],
  sage: ['#E0EAD8', '#3B522C'], silver: ['#E4E9EC', '#36444C'], sky: ['#DAE7F3', '#1C476C'],
};
const tonesDark: Record<Tone, [string, string]> = {
  green: ['#1F4D3B', '#A6E8C6'], mint: ['#1B4842', '#A8E3D5'], gold: ['#463A16', '#F4D67F'], clay: ['#482E24', '#F6BEA2'],
  sage: ['#2E3F2A', '#C9DEB7'], silver: ['#2A363C', '#CFDAE0'], sky: ['#1D3446', '#ADD0EE'],
};

export type ThemePref = 'system' | 'light' | 'dark';
type Theme = { c: Colors; tone: (t: Tone) => [string, string]; dark: boolean; pref: ThemePref; setPref: (p: ThemePref) => void };
const Ctx = createContext<Theme | null>(null);
const KEY = 'ob_theme';

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [pref, setPrefState] = useState<ThemePref>('system');
  useEffect(() => { SecureStore.getItemAsync(KEY).then(v => { if (v === 'light' || v === 'dark') setPrefState(v); }, () => {}); }, []);
  const value = useMemo<Theme>(() => {
    const isDark = pref === 'system' ? system === 'dark' : pref === 'dark';
    const tones = isDark ? tonesDark : tonesLight;
    return {
      c: isDark ? dark : light, dark: isDark, pref, tone: t => tones[t] ?? tones.green,
      setPref: p => { setPrefState(p); (p === 'system' ? SecureStore.deleteItemAsync(KEY) : SecureStore.setItemAsync(KEY, p)).catch(() => {}); },
    };
  }, [pref, system]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useTheme = () => useContext(Ctx)!;

export const font = { hero: 40, title: 24, h: 17, body: 16, small: 13, micro: 11 };
export const space = { s1: 4, s2: 8, s3: 12, s4: 16, s5: 24, s6: 32 };
export const radius = { card: 16, input: 12 };
