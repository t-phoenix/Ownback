/** Send and Delete wallet, shared by the PWA and the native app: run one server-built send through the user's wallet. */
import { api, ApiError, type SignableAction, type WalletAssets } from "./api";
import { isArcSendCalls } from "./arc-guard";
import { signAction } from "./sign-action";

export const EVM_ADDR = /^0x[0-9a-fA-F]{40}$/;
export const SOL_ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export const ARC_TX_URL = (hash: string) => `https://explorer.arc.io/tx/${hash}`;

const refuse = () => Object.assign(new Error("CHALLENGE_FAILED"), { code: "CHALLENGE_FAILED" });

/**
 * Sign one send. Arc calls must decode as USDC to `to` (and `amount` when the user typed one) before the wallet sees them (A5).
 * Solana: the server echoes the recipient; the relay already signed that exact message, and /submit checks it again.
 */
export async function runSend(r: { to: string; sendId?: string; action: SignableAction }, to: string, amount?: bigint, onSigned?: () => void): Promise<string> {
  if (r.action.kind === "evm_calls") {
    if (!isArcSendCalls(r.action.calls, to, amount)) throw refuse();
    const s = await signAction(r.action);
    // Only for Activity: the money has already moved, so a missed log never fails the send.
    void api.walletSendArcSent(s.txHash!).catch(() => {});
    return ARC_TX_URL(s.txHash!);
  }
  if (r.action.kind !== "sol_tx" || !r.sendId || r.to !== to) throw refuse();
  const s = await signAction(r.action);
  onSigned?.();
  return (await api.walletSendSubmit(r.sendId, s.signedTx!)).explorerUrl;
}

/** Calm copy for Send / Delete wallet errors (copy-and-errors.md § Send and Delete wallet). */
export function sendErrorCopy(e: unknown): string {
  const code = e instanceof ApiError ? e.code : (e as { code?: string })?.code;
  const reason = e instanceof ApiError ? (e.details as { reason?: string } | undefined)?.reason : undefined;
  if (reason === "bad_address") return "That address isn't valid for this network. Check it and try again.";
  if (reason === "sol_leftover") return "Send all your SOL, or leave at least 0.0009 SOL: Solana doesn't allow a smaller balance.";
  if (reason === "sol_too_small") return "That wallet holds no SOL yet, so its first transfer must be at least 0.0009 SOL.";
  if (reason === "self_send") return "That's your own Ownback wallet. Paste the address you want to send to.";
  if (reason === "busy") return "A buy or sell is still running. Try again when it finishes.";
  if (code === "INSUFFICIENT_FREE") return "Not enough for this amount. Lower it or tap Max.";
  if (code === "FEATURE_OFF") return "Sending isn't available here yet.";
  if (code === "NOT_FOUND") return "That send expired. Try again.";
  if (code === "RATE_LIMITED") return "That's a lot of sends this hour. Try again later.";
  if (code === "TX_REVERTED" || code === "CHALLENGE_FAILED") return "Nothing was sent. Try again.";
  if (code === "TX_NOT_FOUND") return "Still confirming. Check your balance in a moment before trying again.";
  if (code === "BAD_SIGNATURE") return "That approval didn't go through. Nothing was sent.";
  return "Something went wrong. Nothing was sent; try again.";
}

export type SendPick = { key: string; chain: "arc" | "solana"; asset: string; label: string; unit: string; decimals: number; maxRaw: bigint; valueUsd6?: string; icon?: string };

/** What the Send screen offers, from GET /wallet/assets; empty balances are left out. */
export function sendPicks(w?: WalletAssets): SendPick[] {
  if (!w) return [];
  return ([
    { key: "arc", chain: "arc", asset: "usdc", label: "USDC on Arc", unit: "USDC", decimals: 6, maxRaw: BigInt(w.arc.maxUsd6) },
    { key: "sol", chain: "solana", asset: "usdc", label: "USDC on Solana", unit: "USDC", decimals: 6, maxRaw: BigInt(w.solana.usdcUsd6) },
    ...(w.solana.sol ? [{ key: "sol-native", chain: "solana", asset: "sol", label: "SOL", unit: "SOL", decimals: 9, maxRaw: BigInt(w.solana.sol.lamports), valueUsd6: w.solana.sol.valueUsd6 }] : []),
    ...w.solana.tokens.map(t => ({ key: t.assetId, chain: "solana", asset: t.assetId, label: t.name, unit: t.token, decimals: t.decimals, maxRaw: BigInt(t.raw), valueUsd6: t.valueUsd6, icon: t.icon })),
  ] as SendPick[]).filter(p => p.maxRaw > 0n);
}

