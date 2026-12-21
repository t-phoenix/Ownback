"use client";

import { createContext, useContext, useMemo } from "react";
import type { ReactNode } from "react";
import type { Me } from "../lib/api";

export type Session = {
  /** undefined = still checking, null = signed out */
  me: Me | null | undefined;
  refresh: () => Promise<Me | null>;
  signIn: () => void;
  signOut: () => Promise<void>;
  busy: boolean;
  error: string | null;
  configured: boolean;
  /** Admin desk (docs/14): Privy state and access token, independent of our DB session. */
  privyAuthed?: boolean; // undefined until Privy is ready
  privyLogin?: () => void;
  privyToken?: () => Promise<string | null>;
  /** Rewards (docs/20): the X account Privy holds for this login, and the button that adds one. */
  xUsername?: string | null;
  linkX?: (onError: () => void) => void;
};

export const SessionCtx = createContext<Session>({
  me: undefined, refresh: async () => null, signIn: () => {}, signOut: async () => {},
  busy: false, error: null, configured: false,
});

export const useSession = () => useContext(SessionCtx);

/** Fixture session for /shots — no Privy, no network. */
export function MockSessionProvider({ me, admin, children }: { me: Me | null; admin?: boolean; children: ReactNode }) {
  const value = useMemo<Session>(() => ({
    me, refresh: async () => me, busy: false, error: null, configured: true,
    signIn: () => {}, signOut: async () => {},
    ...(admin ? { privyAuthed: true, privyLogin: () => {} } : {}),
    privyToken: async () => "shot", linkX: () => {},
  }), [me, admin]);
  return <SessionCtx.Provider value={value}>{children}</SessionCtx.Provider>;
}
