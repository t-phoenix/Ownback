"use client";

import { createContext, useContext } from "react";

export type Navigate = (path: string, opts?: { dir?: "fwd" | "back" | "left" | "right" }) => void;
export type AppCtx = {
  navigate: Navigate;
  /** Go to the screen the user really came from; `fallback` when this screen was opened directly. */
  back: (fallback: string) => void;
  notify: (message: string, action?: { label: string; run: () => void }) => void; path: string;
};

export const App = createContext<AppCtx>({ navigate: () => {}, back: () => {}, notify: () => {}, path: "/" });
export const useApp = () => useContext(App);
