/** What a 0G call really cost, from its own token count and the provider's live USD price. */
const PRICES_URL = 'https://router-api.0g.ai/v1/providers';
type Price = { in: bigint; out: bigint }; // pico-dollars per token
/** "0.00000008" → 80000n. Rounds up past 12 decimals. */
export function toPico(usd: string): bigint {
  const m = usd.match(/^(\d+)(?:\.(\d+))?$/);
  if (!m) throw new Error('bad_price');
  const frac = m[2] ?? '';
  return BigInt(m[1]!) * 10n ** 12n + BigInt(frac.slice(0, 12).padEnd(12, '0')) + (/[1-9]/.test(frac.slice(12)) ? 1n : 0n);
}
// Prices on 25 Dec 2026, used only when the live list can't be read.
const PINNED: Record<string, Price> = {
  '0xf4fb8d2bd856e672b5f9848b0ed235a20079b250': { in: 80_000n, out: 480_000n },
  '0x15add680050ecd0b25eb7d480e7bb1f48594eabe': { in: 536_000n, out: 3_216_000n },
  '0xd179f4526064846de9a9e9d93683af75cb72e503': { in: 1_400_000n, out: 4_400_000n },
};
let cache: { at: number; map: Map<string, Price> } | null = null;
async function priceOf(provider: string): Promise<Price | undefined> {
  if (!cache || Date.now() - cache.at > 600_000) {
    const map = new Map<string, Price>();
    try {
      const b = (await (await fetch(PRICES_URL, { signal: AbortSignal.timeout(5_000) })).json()) as { data: { address: string; pricing_usd?: { prompt?: string; completion?: string } }[] };
      for (const p of b.data) if (p.pricing_usd?.prompt && p.pricing_usd.completion) map.set(p.address.toLowerCase(), { in: toPico(p.pricing_usd.prompt), out: toPico(p.pricing_usd.completion) });
    } catch { /* pinned prices below */ }
    cache = { at: Date.now(), map };
  }
  return cache.map.get(provider.toLowerCase()) ?? PINNED[provider.toLowerCase()];
}
export async function costUsd6(provider: string | undefined, raw: unknown): Promise<{ tokensIn: number; tokensOut: number; usd6: bigint } | null> {
  const u = (raw as { usage?: { prompt_tokens?: number; completion_tokens?: number } } | undefined)?.usage;
  const p = provider && u ? await priceOf(provider) : undefined;
  if (!p || !Number.isSafeInteger(u?.prompt_tokens) || !Number.isSafeInteger(u?.completion_tokens)) return null;
  const pico = BigInt(u!.prompt_tokens!) * p.in + BigInt(u!.completion_tokens!) * p.out;
  return { tokensIn: u!.prompt_tokens!, tokensOut: u!.completion_tokens!, usd6: (pico + 999_999n) / 1_000_000n };
}
