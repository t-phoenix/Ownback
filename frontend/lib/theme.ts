/** Appearance. "green" is Ownback's own dark green; "dark" is neutral grey and black. "system" follows the device (light or dark). */
export type Theme = "system" | "light" | "dark" | "green";
const KEY = "ob-theme";
const PICKS = ["light", "dark", "green"];
/** Browser bar colour per theme = its --paper. */
const PAPER: Record<Exclude<Theme, "system">, string> = { light: "#F6F8F5", dark: "#0E0E10", green: "#0B2219" };

export function readTheme(): Theme {
  try { const t = localStorage.getItem(KEY); return t && PICKS.includes(t) ? (t as Theme) : "system"; } catch { return "system"; }
}

function paintBar(t: Theme) {
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach(m => { m.content = t === "system" ? (m.media.includes("dark") ? PAPER.dark : PAPER.light) : PAPER[t]; });
}

export function applyTheme(t: Theme) {
  if (t === "system") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
  paintBar(t);
  try { if (t === "system") localStorage.removeItem(KEY); else localStorage.setItem(KEY, t); } catch { /* storage blocked */ }
}

/** Runs in <head> before the first paint, so a picked theme never flashes the wrong colours. */
export const THEME_BOOT = `try{var t=localStorage.getItem("${KEY}");if(${JSON.stringify(PICKS)}.indexOf(t)>-1)document.documentElement.dataset.theme=t}catch(e){}`;
