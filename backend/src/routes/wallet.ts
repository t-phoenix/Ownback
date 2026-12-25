/**
 * Send (USDC on Arc, USDC and tokens on Solana) to another wallet, Delete wallet (sweep everything out),
 * and delete the account. The user signs every move; the server builds, checks balances and submits Solana txs.
 */
import { Hono } from 'hono';
import { disconnect } from '../lib/gmail/google.js';
import { z } from 'zod';
import { PublicKey } from '@solana/web3.js';
import { getSql } from '../db/client.js';
import { positionsOf } from '../lib/lend/loans.js';
import { ApiError } from '../shared/errors.js';
import { toUsd6 } from '../shared/money.js';
import { EXPLORER, USDC } from '../shared/chains.js';
import { iconField, verifiedMint } from '../shared/assets.js';
import { mockChain } from '../lib/env.js';
import { clearSessionCookies, jsonError, requireCsrf, requireUser } from '../lib/http.js';
import { portfolio, WSOL } from '../lib/portfolio.js';
import { jupiterPriceUsd6, rawToQty, valueUsd6 } from '../lib/jupiter-price.js';
import { arcUsdcBalance, logEvent } from '../lib/buy-pipeline.js';
import { solRpc, submitSigned, tokenBalanceRaw } from '../lib/jupiter-swap.js';
import { arcReserveUsd6, arcSentUsd6, arcTransferCall, arcVaultFree, arcVaultWithdrawCall, buildSolSend, evmRecipient, rememberSend, solRecipient, solAmountProblem, takeSend, type ArcCall, type SolItem } from '../lib/wallet-send.js';

import { rewardsEnabled } from '../lib/rewards/config.js';

export const walletRoutes = new Hono();
const SOL_USDC = USDC.solana.value;
type User = Awaited<ReturnType<typeof requireUser>>;
const bad = (e: unknown) => (e instanceof z.ZodError ? new ApiError('VALIDATION', { issues: e.issues }) : e);

// The relay pays each new recipient token account's rent (~$0.40), so cap Solana sends per user.
const recent = new Map<string, number[]>();
function solSendLimit(userId: string) {
  const now = Date.now();
  const list = (recent.get(userId) ?? []).filter(t => now - t < 3_600_000);
  if (list.length >= 20) throw new ApiError('RATE_LIMITED', { retryAfterMs: 3_600_000 - (now - list[0]!) });
  list.push(now); recent.set(userId, list);
}

async function busyMoving(userId: string): Promise<boolean> {
  const sql = getSql();
  const [r] = await sql<{ n: number }[]>`
    SELECT (SELECT count(*) FROM buy_batches WHERE user_id = ${userId}::uuid AND status NOT IN ('done', 'done_partial', 'failed') AND updated_at > now() - interval '2 hours')
         + (SELECT count(*) FROM sells WHERE user_id = ${userId}::uuid AND status IN ('signing', 'sent') AND created_at > now() - interval '1 hour')
         + (SELECT count(*) FROM loan_ops WHERE user_id = ${userId}::uuid AND status IN ('signing', 'sent') AND created_at > now() - interval '1 hour') AS n`;
  return Number(r?.n ?? 0) > 0;
}

const arcAction = (calls: ArcCall[], summary: string) =>
  ({ kind: 'evm_calls' as const, chain: 'arc' as const, calls: calls.map(({ label: _l, ...c }) => c), labels: calls.map(c => c.label), summary });

/** What can be sent, per wallet. */
walletRoutes.get('/wallet/assets', async (c) => {
  try {
    const user = await requireUser(c);
    const p = await portfolio(user, { fresh: true });
    const [vaultFree, reserve] = user.evmAddress && !mockChain() ? await Promise.all([arcVaultFree(user.evmAddress), arcReserveUsd6(1)]) : [0n, 0n];
    return c.json({
      arc: { usdcUsd6: toUsd6(p.arcUsdc), vaultFreeUsd6: toUsd6(vaultFree), reserveUsd6: toUsd6(reserve), maxUsd6: toUsd6(p.arcUsdc > reserve ? p.arcUsdc - reserve : 0n) },
      solana: {
        usdcUsd6: toUsd6(p.solUsdc),
        ...(p.sol.lamports > 0n ? { sol: { lamports: p.sol.lamports.toString(), valueUsd6: toUsd6(p.sol.valueUsd6) } } : {}),
        // D49: only what is in the wallet can be sent; loan collateral stays put.
        tokens: p.held.filter(h => h.raw > 0n).map(h => ({ assetId: h.assetId, name: h.name, ...iconField(h.assetId), token: h.token, decimals: h.decimals, raw: h.raw.toString(), qty: h.freeQty, valueUsd6: toUsd6((h.valueUsd6 * h.raw) / (h.raw + h.lockedRaw)) })),
      },
      stale: p.stale,
    });
  } catch (e) {
    return jsonError(c, e);
  }
});

/** Send one asset to another wallet. Arc returns evm_calls to sign (nothing to submit); Solana returns a relay-signed sol_tx + sendId. */
walletRoutes.post('/wallet/send', async (c) => {
  try {
    requireCsrf(c);
    const user = await requireUser(c);
    const body = z.object({
      chain: z.enum(['arc', 'solana']),
      asset: z.string().min(1).max(60), // 'usdc', 'sol' or an assetId
      to: z.string().min(20).max(80),
      amountRaw: z.string().regex(/^\d{1,30}$/), // micro-USDC for USDC; the token's base units otherwise
    }).parse(await c.req.json());
    if (mockChain()) throw new ApiError('FEATURE_OFF');
    const amount = BigInt(body.amountRaw);
    if (amount <= 0n) throw new ApiError('VALIDATION', { reason: 'amount' });

    if (body.chain === 'arc') {
      if (body.asset !== 'usdc') throw new ApiError('CHAIN_UNSUPPORTED');
      if (!user.evmAddress) throw new ApiError('NOT_FOUND', { reason: 'no_arc_wallet' });
      const to = evmRecipient(body.to, user.evmAddress);
      const [wallet, reserve] = await Promise.all([arcUsdcBalance(user.evmAddress), arcReserveUsd6(1)]);
      const max = wallet > reserve ? wallet - reserve : 0n;
      if (amount > max) throw new ApiError('INSUFFICIENT_FREE', { availableUsd6: max.toString(), where: 'arc' });
      return c.json({ to, amountRaw: amount.toString(), action: arcAction([arcTransferCall(to, amount)], `Send ${toUsd6(amount)} USDC to ${to}`) });
    }

    if (!user.solAddress) throw new ApiError('NO_SOLANA_RECIPIENT', { reason: 'no_solana_wallet' });
    const to = solRecipient(body.to, user.solAddress);
    if (body.asset === 'sol') {
      const [have, theirs] = await Promise.all([user.solAddress, to.toBase58()].map((a) => solRpc().getBalance(new PublicKey(a)).then(BigInt)));
      const why = solAmountProblem(amount, have!, theirs!);
      if (why === 'not_enough') throw new ApiError('INSUFFICIENT_FREE', { availableRaw: have!.toString(), where: 'solana' });
      if (why) throw new ApiError('VALIDATION', { reason: why });
      solSendLimit(user.id);
      const [built, price] = await Promise.all([buildSolSend(user.solAddress, to, [], amount), jupiterPriceUsd6(WSOL, { display: true }).catch(() => null)]);
      return c.json({
        sendId: rememberSend(user.id, built.msgHash, { chain: 'solana', token: 'SOL', qty: rawToQty(amount, 9), ...(price ? { amountUsd6: valueUsd6(amount, 9, price).toString() } : {}) }),
        to: to.toBase58(), amountRaw: amount.toString(),
        action: { kind: 'sol_tx' as const, txBase64: built.txBase64, feePayer: built.feePayer, summary: `Send SOL to ${to.toBase58()}` },
      });
    }
    const mint = body.asset === 'usdc' ? { mint: SOL_USDC, decimals: 6, symbol: 'USDC' } : verifiedMint(body.asset, 'solana');
    if (!mint) throw new ApiError('FEATURE_OFF');
    const have = await tokenBalanceRaw(user.solAddress, mint.mint);
    if (amount > have) throw new ApiError('INSUFFICIENT_FREE', { availableRaw: have.toString(), where: 'solana' });
    solSendLimit(user.id);
    const [built, price] = await Promise.all([
      buildSolSend(user.solAddress, to, [{ mint: mint.mint, decimals: mint.decimals, raw: amount }]),
      body.asset === 'usdc' ? null : jupiterPriceUsd6(mint.mint, { display: true }).catch(() => null), // only for Activity
    ]);
    return c.json({
      sendId: rememberSend(user.id, built.msgHash, {
        chain: 'solana', token: mint.symbol, qty: rawToQty(amount, mint.decimals),
        ...(body.asset === 'usdc' ? { amountUsd6: amount.toString() } : { assetId: body.asset, ...(price ? { amountUsd6: valueUsd6(amount, mint.decimals, price).toString() } : {}) }),
      }), to: to.toBase58(), amountRaw: amount.toString(),
      action: { kind: 'sol_tx' as const, txBase64: built.txBase64, feePayer: built.feePayer, summary: `Send ${mint.symbol} to ${to.toBase58()}` },
    });
  } catch (e) {
    return jsonError(c, bad(e));
  }
});

/** The user-signed Solana send: accepted only if it's the exact message we built for this user. */
walletRoutes.post('/wallet/send/:sendId/submit', async (c) => {
  try {
    requireCsrf(c);
    const user = await requireUser(c);
    const { signedTx } = z.object({ signedTx: z.string().min(1) }).parse(await c.req.json());
    const { hash, sent } = takeSend(c.req.param('sendId'), user.id);
    const sig = await submitSigned(signedTx, hash);
    // The money has moved: a failed log line must not look like a failed send.
    if (sent) await logEvent(user.id, 'withdraw_sent', { ...sent, tx: sig }, '/holdings').catch(() => {});
    return c.json({ status: 'done', tx: sig, explorerUrl: EXPLORER.solTx(sig) });
  } catch (e) {
    return jsonError(c, bad(e));
  }
});

/** An Arc send the user just signed. The amount comes from the Arc receipt, and only their own transfer counts. */
walletRoutes.post('/wallet/send/arc/sent', async (c) => {
  try {
    requireCsrf(c);
    const user = await requireUser(c);
    const { txHash } = z.object({ txHash: z.string().regex(/^0x[0-9a-fA-F]{64}$/) }).parse(await c.req.json());
    if (!user.evmAddress) throw new ApiError('NOT_FOUND', { reason: 'no_arc_wallet' });
    const tx = txHash.toLowerCase();
    const amount = await arcSentUsd6(tx, user.evmAddress);
    if (amount <= 0n) throw new ApiError('TX_NOT_FOUND', { reason: 'not_your_transfer' });
    const [seen] = await getSql()`SELECT 1 FROM events WHERE user_id = ${user.id}::uuid AND kind = 'withdraw_sent' AND payload->>'tx' = ${tx} LIMIT 1`;
    if (!seen) await logEvent(user.id, 'withdraw_sent', { chain: 'arc', token: 'USDC', qty: rawToQty(amount, 6), amountUsd6: amount.toString(), tx }, '/holdings');
    return c.body(null, 204);
  } catch (e) {
    return jsonError(c, bad(e));
  }
});

/**
 * Delete wallet, step 1: move everything left to the given addresses. Arc: vault free (if any) + wallet USDC
 * minus the gas for these calls. Solana: USDC, every verified token, and any SOL. Call again while `solana.more`.
 */
walletRoutes.post('/wallet/close', async (c) => {
  try {
    requireCsrf(c);
    const user = await requireUser(c);
    const body = z.object({ arcTo: z.string().max(80).optional(), solTo: z.string().max(80).optional() }).parse(await c.req.json());
    if (mockChain()) throw new ApiError('FEATURE_OFF');
    if (await busyMoving(user.id)) throw new ApiError('VALIDATION', { reason: 'busy' });
    // D49: collateral can't be swept while it backs a loan. Repay (Close loan) first.
    // A lender read failure throws here: never sweep on a guess.
    if ((await positionsOf(user)).length) throw new ApiError('VALIDATION', { reason: 'open_loans' });
    const out: { arc?: unknown; solana?: unknown } = {};

    if (body.arcTo && user.evmAddress) {
      const to = evmRecipient(body.arcTo, user.evmAddress);
      const [free, wallet] = await Promise.all([arcVaultFree(user.evmAddress), arcUsdcBalance(user.evmAddress)]);
      const calls: ArcCall[] = free > 0n ? [arcVaultWithdrawCall(free)] : [];
      const reserve = await arcReserveUsd6(calls.length + 1);
      const send = wallet + free - reserve;
      if (send > 0n) {
        calls.push(arcTransferCall(to, send));
        out.arc = { to, amountUsd6: toUsd6(send), reserveUsd6: toUsd6(reserve), action: arcAction(calls, `Send ${toUsd6(send)} USDC to ${to}`) };
      }
    }

    if (body.solTo && user.solAddress) {
      const to = solRecipient(body.solTo, user.solAddress);
      const p = await portfolio(user, { fresh: true });
      if (p.stale) throw new ApiError('UPSTREAM', { reason: 'balances_unavailable' });
      const items: SolItem[] = [
        ...(p.solUsdc > 0n ? [{ mint: SOL_USDC, decimals: 6, raw: p.solUsdc }] : []),
        ...p.held.filter(h => h.raw > 0n).map(h => ({ mint: h.mint, decimals: h.decimals, raw: h.raw })),
      ];
      const lamports = BigInt(await solRpc().getBalance(new PublicKey(user.solAddress)));
      if (items.length || lamports > 0n) {
        solSendLimit(user.id);
        const built = await buildSolSend(user.solAddress, to, items, lamports);
        out.solana = {
          to: to.toBase58(), sendId: rememberSend(user.id, built.msgHash), more: built.included < items.length,
          action: { kind: 'sol_tx' as const, txBase64: built.txBase64, feePayer: built.feePayer, summary: `Send everything in your Solana wallet to ${to.toBase58()}` },
        };
      }
    }
    return c.json(out);
  } catch (e) {
    return jsonError(c, bad(e));
  }
});

/**
 * Delete wallet, step 2: delete the Ownback account and everything we hold (cascades). Money on-chain stays in the
 * user's own wallet: signing in again with the same Google account (or seed) reaches it.
 */
walletRoutes.delete('/account', async (c) => {
  try {
    requireCsrf(c);
    const user: User = await requireUser(c);
    if (await busyMoving(user.id)) throw new ApiError('VALIDATION', { reason: 'busy' });
    // D49: collateral can't be swept while it backs a loan. Repay (Close loan) first.
    // A lender read failure throws here: never sweep on a guess.
    if ((await positionsOf(user)).length) throw new ApiError('VALIDATION', { reason: 'open_loans' });
    const sql = getSql();
    await disconnect(user.id); // takes back our Gmail access at Google before the token is gone
    await sql.begin(async (tx) => {
      if (rewardsEnabled()) {
        // Money already on its way must land first; anything not claimed is given up with the points (docs/20).
        if ((await tx`SELECT 1 FROM reward_redemptions WHERE user_id = ${user.id}::uuid AND state = 'sending'`).length) throw new ApiError('VALIDATION', { reason: 'busy' });
        await tx`UPDATE reward_redemptions SET state = 'rejected', reason = 'account_deleted' WHERE user_id = ${user.id}::uuid AND state IN ('review', 'claimable')`;
      }
      await tx`UPDATE users SET referred_by = NULL WHERE referred_by = ${user.id}::uuid`;
      await tx`DELETE FROM users WHERE id = ${user.id}::uuid`;
    });
    clearSessionCookies(c);
    return c.body(null, 204);
  } catch (e) {
    return jsonError(c, e);
  }
});
