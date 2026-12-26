# API contract

This becomes `packages/shared/api.ts`: one zod schema per request and response. The frontend's MSW mocks and the backend's handlers both import it. **It freezes Fri 01:00**: after that, only additive changes are allowed.

## Conventions

| Rule | Detail |
|---|---|
| Base | Same origin, `/api/*`. Native apps call the web origin's `/api/*` (the Vercel proxy), so geo headers still reach the API. JSON in and out, except the image/audio upload (multipart) |
| Auth | `ob_session` cookie holding an opaque session ID (HttpOnly, Secure, SameSite=Lax; 24 h sliding, 7 days max; revocable in the `sessions` table, A11). Every route needs it unless marked **public**. **Native apps** (docs/17) send the same session ID as `Authorization: Bearer <sessionToken>` instead; same table, same expiry. If the header is present it is the only credential read |
| CSRF | State-changing requests send header `x-ob-csrf` = value of the `ob_csrf` cookie (double submit). Not required on bearer requests: browsers never attach that header on their own |
| Money | `Usd6` = string of digits in micro-USDC (`"47750000"` = $47.75). Never a number |
| Local money | `{ amount: string, currency: "INR" }` as a decimal string (`"79900.00"`), only on receipt fields |
| Time | ISO 8601 UTC strings |
| IDs | UUID v7 strings; `assetId` = slug (`co:apple`) |
| Idempotency | Every POST that moves money or creates a purchase takes header `Idempotency-Key` (UUID). Same key + same body → same response for 24 h |
| Pagination | `?cursor=…&limit=20` → `{ items, nextCursor }` |
| Errors | Non-2xx returns `{ error: { code: ErrorCode, retryable: boolean, details?: object } }`. The UI maps `code` to copy and never shows it |
| Privy session | Google users authenticate once via `POST /api/auth/privy`. After that the `ob_session` cookie is enough. The PWA signs `SignableAction`s with Privy client-side; the server never holds Privy access tokens beyond the login request |

## Shared types

```ts
type Usd6 = string;
type AssetId = string;            // 'co:apple' | 'mat:gold' | 'idx:sp500' | …
type ChainKey = 'arc' | 'solana' | 'base' | 'ethereum' | 'arbitrum' | 'bnb';   // 'bnb' only for venues/holdings, never for deposits or withdrawals
type DepositChain = Exclude<ChainKey, 'bnb'>;

type AssetRef = { assetId: AssetId; name: string; ticker?: string; token?: string; chain?: ChainKey;
                  role: 'maker' | 'supplier' | 'material' | 'fallback'; why?: string; tokenized: boolean };

type Price = { usd6PerUnit: Usd6 /* per 1 whole token */; at: string; source: 'jupiter' | 'uniswap' | 'appkit' | 'aerodrome' | 'pancakeswap' | 'pyth' };
// Any row with an `assetId` may also carry `icon?: string`: the token's https logo from database/registry (`scripts/registry-icons.ts`). Display only; fall back to letters.
type Eip712 = { domain: { name: 'OwnbackVault'; version: '1'; chainId: 5042; verifyingContract: string };
                types: Record<string, { name: string; type: string }[]>; primaryType: 'BuyApproval'; message: Record<string, unknown> };
type Withdrawal = { id; chain: DepositChain; amountUsd6: Usd6; feeUsd6: Usd6; status: 'sending' | 'sent' | 'failed'; arcTx?: string; mintTx?: string; createdAt: string };
// Status enums (DepositStatus, PurchaseStatus, JarState, BuyBatchStatus, BuyEntryStatus, GmailState, EventKind) are imported from packages/shared/states.ts (docs/04). Never redeclare them here.
```

### Signable actions

Every action the user must sign comes back in this shape:

```ts
type SignableAction =
  | { kind: 'evm_calls'; chain: ChainKey; calls: { to: string; data: string; value: '0' }[]; summary: string }  // Privy smart wallet or seed: sign locally, in order
  | { kind: 'sol_tx'; txBase64: string; feePayer: 'kora' | 'user' | 'deposit_relay'; summary: string }
  | { kind: 'typed_data'; typedData: Eip712; summary: string }   // BuyApproval: Privy ERC-1271 or seed ecrecover
  | { kind: 'circle_challenge'; challengeIds: string[]; summary: string }  // legacy only; unused when Q9 Privy path is live
  ;
// Every action also carries `fees: Fees` and `expect: { assets: AssetId[]; amountsUsd6: Usd6[] }` so the PWA can decode the calldata itself and refuse a mismatch (A5).
type Fees = { totalUsd6: Usd6; pctBps: number; capBps: number; overCap: boolean; covered: boolean;
              parts: { label: string; usd6: Usd6 }[] };   // e.g. 'Arc network', 'CCTP', 'Solana network', 'Jupiter route', 'New token account'
```

`summary` is the text shown on the approval, for example "Move $47.75 into 6 jars on Arc". After signing, the client calls the matching `…/submitted` route with `{ txHash }` (EVM/Solana) and/or `{ signature }` (typed_data BuyApproval). `challengeIds` is legacy. The server then confirms on-chain itself.

**What the server puts in front of a vault action (in this order, only when needed):**
1. `setRules` (if `onchainSynced` is false)
2. `setSolanaRecipient(ata)` (if the vault has none). Identity is the user's Privy/seed **Solana wallet** (`solAddress`). `ata` is only that wallet's **USDC** ATA (CCTP mintRecipient must be a token account). Derived by the server from `solAddress` + USDC mint + Token program; re-derived by the PWA in `verifyAction` (A6). Never a per-asset RWA ATA — those are derived at Jupiter swap time (D26, docs/03 O7).
3. `usdc.approve(vault, exactAmount)` (before `deposit` / `depositAndAllocate`; exact amount, never unlimited)
4. The action itself.

Google (Privy) and seed users both get these as one `evm_calls` / `typed_data` / `sol_tx` list. The PWA runs them through Privy or local keys. **$0.10 USDC gas buffer** stays in the Arc wallet for Google and seed: `deposit` / `depositAndAllocate` never move it into the vault ([docs/05](../docs/05-gasless-and-fees.md), Q9).

## Routes

### Auth and me

| Method | Path | Request | Response | Errors |
|---|---|---|---|---|
| POST | `/api/auth/privy` **public** | `{ accessToken, client?: 'native' }` | `{ user: Me, sessionToken? }` (verifies JWT with Privy; upserts `evmAddress` + `solAddress` from linked wallets) | `AUTH_INVALID`, `GEO_BLOCKED` |
| GET | `/api/auth/seed/nonce` **public** | — | `{ nonce, message }` | — |
| POST | `/api/auth/seed` **public** | `{ evmAddress, solAddress, evmSignature, solSignature, nonce, client?: 'native' }` | `{ user: Me, sessionToken? }` | `AUTH_INVALID`, `NONCE_USED` |
| POST | `/api/auth/logout` | `{ everywhere?: boolean }` | `204` (deletes the session row, or all of them) | — |
| GET | `/api/me` | — | `Me` | `UNAUTHENTICATED` |

With `client: 'native'` the login sets no cookies and returns `sessionToken` once. The app keeps it only in the OS keychain (iOS Keychain / Android Keystore) and drops it on logout or any `401`.

```ts
type Me = { id; authKind: 'privy' | 'seed'; email?: string; displayName: string;
            evmAddress?: string; solAddress?: string; referralCode: string; onboarded: boolean };
```

### Rules

| Method | Path | Request | Response | Errors |
|---|---|---|---|---|
| GET | `/api/rules` | — | `Rules & { onchainSynced: boolean }` | — |
| PUT | `/api/rules` | `Partial<Rules>` | `Rules & { onchainSynced: false }` | `VALIDATION` |

```ts
type Rules = { rateBps: number /*200–1000*/; monthlyCapUsd6: Usd6;
               readyMinUsd6: Usd6 /* default "5000000" ($5); allowed $1–$50; ready/reminder threshold only, not a max (Q1) */;
               maxFeeBps: number /* 50–1000, default 500 (Q2) */; autoAdd: Record<'ethereum'|'base'|'arbitrum', { on: boolean; capUsd6: Usd6 }>;
               fallbackAsset: 'idx:sp500' | 'idx:nasdaq100' | 'mat:gold' | 'crypto:btc' | 'crypto:eth' | 'idx:tbills';
               split: { maker: number; behind: number; materials: number } /* sums to 100 */; buyDay: 'sun' };
```

When `onchainSynced` is false, the next money action the server builds puts `setRules` first. Every change writes a `rules_changed` event and sends a push (A22).

### Home, balance, holdings

| Method | Path | Response |
|---|---|---|
| GET | `/api/home` | `{ balance: Balance, stats: { receipts: number; spendingUsd6; inJarsUsd6 }, topHoldings: HoldingRow[3], recentReceipts: ReceiptRow[2], nextBuy: { at; readyJars: number } }` |
| GET | `/api/holdings?type=all|stocks|commodities|stablecoins|crypto&chain=all|…` | `{ balance: Balance, sections: { key: 'stablecoins'|'makers'|'behind'|'commodities'|'index'|'crypto'; totalUsd6; rows: HoldingRow[] }[] }` |
| GET | `/api/holdings/:assetId` | `HoldingDetail` (`proof` for the last buy: `batchId`, `source` jar\|market, `startedAt`, `finishedAt`, `qty`, `spentUsd6`, `fillPriceUsd6`, `receipts { count, lastAt, lastId }` for jar buys, `arkiv { key, url }` token record, `arcTx`, `venueTx`, `links`) |

```ts
type Balance = { totalUsd6; byType: { stocksCommodities; stablecoins; crypto }; byChain: Record<ChainKey, Usd6>;
                 pricesAt: string; stale: boolean;
                 usdc: { freeUsd6; inJarsUsd6; arrivingUsd6 } };      // D19
type HoldingRow = { assetId; name; subtitle; qty?: string; token?: string; chain?: ChainKey; valueUsd6: Usd6; price?: Price /* one token (one share for xStocks), live */ };
type HoldingDetail = HoldingRow & { spentThisYearUsd6 /* this year's receipts whose maker is this company, not jar buys */; price: Price; avgPriceUsd6; paidTotalUsd6;
  buys: { batchId; at; qty; priceUsd6; amountUsd6; fromPurchases: string[] }[];
  proof: ProofTrail; issuerNote: string };
type ProofTrail = { ogRequestId?; arcTx?; cctpMessage?; venueTx?; arkivKey?; links: Record<string, string> };
```

### Add funds

| Method | Path | Request | Response | Errors |
|---|---|---|---|---|
| GET | `/api/deposits/address?chain=` | — | `{ chain, address, minUsd6: "1000000", sameAddressChains: ChainKey[] }` | `CHAIN_UNSUPPORTED` |
| GET | `/api/deposits/watch?chain=&since=` | — | `{ checkedAt, deposit?: Deposit }` | — |
| POST | `/api/deposits/:id/approve` | — | `{ action: SignableAction }` (one-tap move: Solana, or auto-add off) | `DEPOSIT_NOT_READY`, `FEES_TOO_HIGH` |
| POST | `/api/deposits/auto-add` | `{ chain, capUsd6 }` | `{ action: SignableAction }` (approve the forwarder once) | `CHAIN_UNSUPPORTED` |
| DELETE | `/api/deposits/auto-add?chain=` | — | `{ action: SignableAction }` (allowance → 0) | — |
| POST | `/api/deposits/:id/submitted` | `{ txHash? , challengeIds? }` | `Deposit` | `TX_NOT_FOUND` |

```ts
type Deposit = { id; chain; amountUsd6; fromAddress; txHash; status: DepositStatus /* states.ts §3 */; fees?: Fees; forwardTx?: string;
                 confirmations: { have: number; need: number }; etaSec?: number; slow: boolean;
                 wrongToken?: { symbol: string; amount: string } };
```

### Purchases (Add, Reading, Confirm, Split, Fix, Not listed, Limit)

| Method | Path | Request | Response | Errors |
|---|---|---|---|---|
| POST | `/api/purchases` | multipart `image` \| `audio`, or JSON `{ text: { product, amount, currency, maker?, model?, shop?, date? } }` | `{ purchaseId }` at once (status `reading`); the read + jury run after the response and write `steps` as they go | `UPLOAD_TOO_LARGE` (> 8 MB), `UNSUPPORTED_MEDIA` |
| GET | `/api/purchases/:id` | — | `Purchase` (poll every 700 ms while `reading`; `steps` are real) | `NOT_FOUND` |
| GET | `/api/purchases/pending` | — | `{ items: (Purchase & { face: { shop; brand?; logo?; kind }; items: number })[] }`: waiting for the user's OK, newest first, 40 | — |
| PUT | `/api/purchases/:id/details` | `PurchaseDetails` (the "Check the details" form) | `Purchase` (status `reading`; the jury re-runs, no image re-read) | `VALIDATION` (also when status is `confirming` / `saved`) |
| PUT | `/api/purchases/:id/split` | `{ maker, behind, materials, makerOnly?: boolean, saveForFuture: boolean }` | `Purchase` | `VALIDATION` |
| PUT | `/api/purchases/:id/assets` | `{ deselect: AssetId[] }` (tick boxes on Confirm; `[]` re-selects every row) | `Purchase` | — |
| GET | `/api/makers/search?q=` | — | `{ items: { companyId; name; ticker; listed; tokenized; token?; chain? }[] }` (Fix the match) | — |
| PUT | `/api/purchases/:id/match` | `{ companyId } \| { privateBrand: true }` | `Purchase` | — |
| PUT | `/api/purchases/:id/fallback` | `{ choice: 'fallback' \| 'skip' }` | `Purchase` | — |
| POST | `/api/purchases/:id/confirm` | `{ amounts?: { assetId: AssetId; amountUsd6: Usd6 }[] /* D40: the user's amount per selected row, whole cents, ≥ 0, sum > 0; rows not listed keep theirs. invest_usd6 becomes the sum */ }` + Idempotency-Key | `{ action: SignableAction }` | `VALIDATION` (not whole cents, unknown or unselected asset), `NOTHING_TO_BUY` (total is 0). No `INSUFFICIENT_FREE`: a save is a reservation (D40) |
| POST | `/api/purchases/:id/confirm/submitted` | `{ txHash? , challengeIds? }` | `Purchase` (`saved` once events are read; else `confirming`) | `TX_REVERTED` (details `{ reason }`), `TX_NOT_FOUND` |
| POST | `/api/purchases/:id/report` | `{ note?: string }` | `204` | — |

```ts
type Purchase = {
  id; status: PurchaseStatus; source: 'gmail' | 'photo' | 'voice' | 'typed';
  steps: { key: 'read' | 'convert' | 'understand' | 'jury' | 'judge' | 'resolve'; state: 'done' | 'running' | 'todo' | 'failed'; label: string }[];
  receipt?: { shop; place?; date; items: string[]; local: { amount: string; currency: string }; fxRate: string /* local per $ */; amountUsd6 };
  details?: PurchaseDetails & { missing: ('merchant' | 'date' | 'currency' | 'total' | 'items')[] };  // prefill for the form
  investUsd6?: Usd6; rateBps?: number;
  split?: { maker: number; behind: number; materials: number };
  allocations?: (AssetRef & { amountUsd6: Usd6; selected: boolean; why?: string; sourceUrl?: string; quote?: string })[];  // buyable rows only
  analysis?: {                                   // D30 jury, shown on Confirm in three sections
    productType: 'physical' | 'digital' | 'service' | 'cpg'; category: string;
    parent: JuryRow | null;                      // "Parent company"
    enablers: JuryRow[];                         // "Top 5 companies that help build it"
    commodities: JuryRow[];                      // "Top 3 commodities"
    jurors: { model: string; persona: string; ok: boolean }[];
    cached: boolean;
  };
  // no capOverflow — per-company max removed (Q1 revised)
  limit?: { usedUsd6; capUsd6; leftUsd6 };
  ogRequestIds: string[];
  restPendingUsd6?: Usd6;                        // Q7
  readError?: 'not_a_receipt' | 'og_unavailable' | 'timeout' | 'no_total' | 'no_product';  // og_unavailable + timeout are retryable
};

type JuryRow = {
  name: string; ticker?: string; why: string;   // why: 1–2 lines, "how they bring this product to you"
  agree: number; of: number;                     // jurors that named it, e.g. 3 of 3
  status: 'buyable' | 'tokenized_unverified' | 'not_onchain' | 'private';
  assetId?: AssetId; symbol?: string;            // D46: assetId is the company (its jar); symbol = the best token today
  venues?: VenueStat[];                          // D43/D45: every token asset of the company, best first; venues[0] is Recommended when tradable
};

type VenueStat = {                               // display only; never used for money maths
  assetId: AssetId;                              // D45: each token is its own asset (`co:apple`, `tok:aaplon`)
  symbol: string; issuer: string;                // "AAPLon", "Ondo"
  tradable: boolean;                             // a live $5 quote fits the default 5% fee cap
  feeBps: number | null;                         // cost of that $5 buy, bps; null when it couldn't be measured
  priceUsd6?: Usd6; mcapUsd6?: Usd6; volume24hUsd6?: Usd6; liquidityUsd6?: Usd6;
  gapBps?: number;                               // token price vs the real share price
};

type BuyOption = {                               // D46: one token a jar can buy, quoted at the row's amount
  assetId: AssetId; token?; mint?; decimals?; issuer?; icon?; chain; venue;
  price: Price; refPriceUsd6; estQty; minQty;    // exact: the quote includes the Ownback fee (D44)
  fees: Fees; selectable; reason?: 'fees_high' | 'no_venue'; arkiv?;
  recommended: boolean;                          // cheapest all-in buyable token; liquidity breaks a tie
  mcapUsd6?; volume24hUsd6?; liquidityUsd6?; gapBps?;   // display only
};

type PurchaseDetails = {
  merchant?: string; date?: string /* YYYY-MM-DD */; currency: string; subtotal?: string; tax?: string; total: string;
  items: { name: string; brand?: string; model?: string; category?: string; qty: number; unitPrice?: string; lineTotal?: string }[];
};
```

### Gmail

| Method | Path | Request | Response | Errors |
|---|---|---|---|---|
| GET | `/api/gmail/state` | — | `{ state: GmailState; email?; progress?: { done; total }; newCount?; firstShops?: string[]; lastCheckedAt? }` | — |
| POST | `/api/gmail/connect` | — | `{ authUrl }` (incremental scope `gmail.readonly`, `prompt=consent`, `access_type=offline`) | `GMAIL_DISABLED` |
| GET | `/api/gmail/callback` **public** (OAuth) | `code, state` | 302 → `/add` | — |
| POST | `/api/gmail/scan` | — | `{ state: 'scanning' }` | `GMAIL_REVOKED` |
| GET | `/api/gmail/invoices` | — | `{ email; checkedAt; items: { messageId; shop; summary; local; amountUsd6; date; status: 'new' \| 'added' \| 'not_product' }[] }` | — |
| POST | `/api/gmail/invoices/match` | `{ messageIds: string[] }` + Idempotency-Key | `{ purchaseIds: string[] }` | `VALIDATION` |
| DELETE | `/api/gmail` | — | `204` (revokes the token at Google, deletes it) | — |

### Jars and buying

| Method | Path | Request | Response | Errors |
|---|---|---|---|---|
| GET | `/api/jars` | — | `{ jars: { assetId; name; role; amountUsd6; readyMinUsd6; state: JarState /* docs/04 §4: filling, ready, approved, buying, returning, paused, fees_high, no_venue */; token?: string; price?: Price /* one token, verified mints only */; note? }[]; nextReminderAt; estFeesUsd6 }` | — |
| POST | `/api/jars/:assetId/cancel` | — | `{ action: SignableAction }` | — |
| GET/POST | `/api/buys/review` | GET `?include=ready\|all&amounts={json}` or POST `{ include?, amounts?: { [assetId]: Usd6 } }` (whole cents, min $0.10; an amount for a verified asset without a jar is allowed) | `{ quoteId; expiresAt /* +30 s */; rows: { assetId; name; amountUsd6; jarAmountUsd6; suggestedUsd6; token?; mint?; decimals?; issuer?; chain; venue; price: Price; refPriceUsd6 /* Jupiter market price */; estQty; minQty /* least after slippage protection */; fees: Fees /* measured round-trip cost, docs/05 D42 */; selectable; reason?: 'fees_high' \| 'no_venue'; arkiv?; tokenAssetId? /* D46: the default token for this row */; recommended? /* cheapest buyable token */; options?: BuyOption[] /* D46: every token a company jar can buy, each quoted exactly at this amount */ }[]; totalUsd6; fees; funding: { solanaUsdc6; arcUsdc6; bridgeUsd6 }; network: { arcUsd6? /* approx. Arc gas when bridging */; solanaPaidBy: 'ownback' }; destination }` | `NO_READY_JARS`, `VALIDATION` |
| POST | `/api/buys` | `{ quoteId; tokens?: { [jarId]: tokenAssetId }; exchanges?: { [jarId]: exchangeKey \| 'best' } }` + Idempotency-Key. D46: `tokens` picks another of the jar's buyable `options` than the default; anything else is `VALIDATION token_not_offered`. D47: `exchanges` holds that token's swap to one exchange the pool index can quote; anything else is `VALIDATION exchange_not_offered` | `{ batchId; batchIds; action?: SignableAction /* evm_calls on Arc with labels[], only when bridgeUsd6 > 0 */ }` | `QUOTE_EXPIRED`, `NOTHING_TO_BUY`, `NO_SOLANA_RECIPIENT`, `INSUFFICIENT_FREE`, `KEEPER_DISABLED` |
| POST | `/api/buys/:batchId/arc-submitted` | `{ txHash }` | `{ status }` (server reads the receipt for `Withdrawn(user, bridge, 5)`) | `TX_NOT_FOUND`, `TX_REVERTED` |
| GET | `/api/buys/:batchId/fee-options` | — | D50: `{ usdc: FeeOpt & { relay: Relay; gasUsd6; rentUsd6; totalUsd6; charged: boolean }; sol: FeeOpt & { address; balanceLamports; needLamports; gasLamports; rentLamports; needUsd6 }; gasless: FeeOpt & { minUsd6?; rows: { assetId; ok; minUsd6?; feeBps?; feeUsd6?; reason? }[] }; solPriceUsd6 }` where `FeeOpt = { available: boolean; reason?: string }`, `Relay = { address; balanceLamports; minLamports; ok }`. Sums over the batch's unbought entries | `DEPOSIT_NOT_READY`, `UPSTREAM` |
| GET | `/api/fee-options?assetId=&amountUsd6=` | — | D50: the same shape as `/api/buys/:batchId/fee-options`, for one asset before a buy starts, so the buy screen can preselect how gas is paid | `VALIDATION`, `NO_SOLANA_RECIPIENT`, `UPSTREAM` |
| GET | `/api/relay` | — (public) | D50: `Relay` (the relay's public address, SOL balance, the 0.005 SOL floor, `ok`) | `KEEPER_DISABLED` (relay not configured) |
| POST | `/api/buys/:batchId/swaps/:assetId` | `{ route?: 'best'; feeMode?: 'usdc' \| 'sol' \| 'gasless' }` (D47: after `ROUTE_CHANGED`, continue on the best route. D50: who pays gas; omitted = relay pays, uncharged, for old app builds) | `{ action: sol_tx /* usdc: relay-signed; sol and gasless: user signs first */; estQty; token; route: string[] /* exchanges used */; feeMode; networkFeeUsd6? /* usdc */; networkFeeLamports? /* sol */; jupiterFeeBps? /* gasless */ }` | `DEPOSIT_NOT_READY` (USDC not on Solana yet), `INSUFFICIENT_FREE` (`where: 'sol_gas'` = not enough SOL), `KEEPER_DISABLED` (`relay_low`), `VALIDATION` (`gasless_unavailable` with `minUsd6?`), `UPSTREAM`, `ROUTE_CHANGED` |
| POST | `/api/buys/:batchId/swaps/:assetId/submit` | `{ signedTx }` (base64) | `{ status: 'bought'; venueTx; explorerUrl; qty; spentUsd6 }` | `BAD_SIGNATURE` (message changed), `TX_REVERTED` |
| POST | `/api/buys/:batchId/retry` | — | `{ status }` (kick CCTP delivery, or reopen paused swaps → `swap_ready`) | `VALIDATION` (`needs_new_buy` if Arc never signed; `already_done`), `DEPOSIT_NOT_READY` |
| GET | `/api/chain/arc/tx/:hash` | — | `{ status: 'pending' \| 'success' \| 'reverted'; explorerUrl }` | — |
| GET | `/api/buys/:batchId` | — | `BuyProgress` (poll every 2–3 s) | — |
| GET | `/api/sells/review?assetId&qty?` | — | `{ assetId; name; token; mint; decimals; heldQty /* on-chain */; qty; amountRaw; estUsdcUsd6; priceUsd6; fees; destination }` | `FEATURE_OFF`, `NOT_FOUND` |
| POST | `/api/sells` | `{ assetId, qty?, exchange? }` (D47: `exchange` = a quotable exchange key or `best`) | `{ sellId; estUsdcUsd6?; route?: string[]; action?: sol_tx }` | `NO_SOLANA_RECIPIENT`, `UPSTREAM`, `ROUTE_CHANGED`, `VALIDATION exchange_not_offered` |
| GET | `/api/quotes/exchanges?assetId&side=buy&amountUsd6` or `&side=sell&amountRaw` | — (D47, 20/min per user) | `{ assetId; side; amount; token; decimals; at; feeIncluded; options: { key /* 'best' or exchange */; label; outRaw; out?; minOut?; impactBps?; route?; liquidityUsd6?; volume24hUsd6?; pools?; recommended; diffBps; tooCostly }[]; others: { key; label; liquidityUsd6 }[] }`. Best route plus up to 4 exchanges with ≥ $10k, quoted within 1.5 s, cached 15 s | `VALIDATION`, `NOT_FOUND`, `RATE_LIMITED` |
| POST | `/api/sells/:sellId/submit` | `{ signedTx }` | `{ status: 'done'; venueTx; explorerUrl; receivedUsd6 }` | `BAD_SIGNATURE`, `TX_REVERTED` |
| GET | `/api/sells/:sellId` | — | `{ sellId; status; assetId; qty; venueTx?; explorerUrl?; receivedUsd6?; error? }` | — |
| POST | `/api/moves/to-arc` | `{ amountUsd6 }` | `{ moveId; action: sol_tx }` | `INSUFFICIENT_FREE`, `NO_SOLANA_RECIPIENT` |
| POST | `/api/moves/:id/submit` | `{ signedTx }` | `{ status: 'attesting'; solTx; explorerUrl }` | `BAD_SIGNATURE` |
| GET | `/api/moves/:id` | — | `{ moveId; status; amountUsd6; links: { sol?; arc? }; error? }` | — |

```ts
type BuyProgress = { batchId; status: BuyBatchStatus /* docs/04 §5 */; startedAt; totalUsd6; bridgeUsd6; error?;
  links: { arc?: string /* explorer.arc.io */; mint?: string /* solscan receiveMessage */ };
  entries: { assetId; name; token?; status: BuyEntryStatus; amountUsd6; spentUsd6?; fillPriceUsd6?; qty?; error?; venueTx?; explorerUrl? }[];
  boughtUsd6; destination: string };
```

### Loans (D49)

Off unless `LOANS_ENABLED` (then `GET /api/loans` answers `{ enabled: false }`; the PWA hides every entry point). `GET /me` carries `loans: true` when on. Amounts are Usd6 strings; LTVs and rates are basis points.

| Method | Path | Body | Response | Errors |
|---|---|---|---|---|
| GET | `/api/loans?all=1` | — | `{ enabled; loans: Loan[]; owedUsd6; down?: string[] }`, worst health first. `down` names lenders that didn't answer: their loans are missing, not closed. `all=1` (the Loans page) asks every lender, so loans opened on a lender's own site show too, and settles steps left unclear | — |
| GET | `/api/loans/markets?assetId` | — | `{ assetId; name; token; decimals; freeRaw; freeQty; priceUsd6; lenders: { venue; label; maxLtvBps; liqLtvBps; rateBps; minBorrowUsd6; availableUsd6; paused; recommended; setupFeeUsd6; loanId?; priceUsd6 }[] }`. A lender's `priceUsd6` is its own oracle price, which sets its limits | `FEATURE_OFF` |
| GET | `/api/loans/markets` | — | Every stock a lender takes, the ones held first: `{ assets: (the shape above & { freeValueUsd6 })[]; stale }` (`stale`: the wallet couldn't be read) | `FEATURE_OFF` |
| GET | `/api/loans/history?before` | — | `{ items: LoanHistory[]; nextCursor; lifetime: { borrowedUsd6; repaidUsd6; feesUsd6 } }`, open and closed loans, newest first | `FEATURE_OFF` |
| GET | `/api/loans/:loanId` | — | `Loan & { usdcFreeUsd6 \| null; history: LoanHistory[] }`, or `{ loanId; closed: true; history }` | `NOT_FOUND` |
| POST | `/api/loans/ops` | `{ kind: open\|borrow\|repay\|add\|withdraw\|close; venue?; assetId?; assets?: { assetId; colQty? }[]; loanId?; colQty?; usd6?; all?; maxFeeUsd6? }` | `{ opId; step; steps; feeUsd6; action: sol_tx }` (MOCK_CHAIN: `{ opId; status: 'done'; loanId }`) | `OVER_BORROW_LIMIT`, `LENDING_PAUSED`, `INSUFFICIENT_FREE`, `PRICE_MOVED setup_fee_rose`, `VALIDATION below_min_borrow\|whole_cents\|busy\|more_than_owed\|one_stock_per_jupiter_loan\|too_many_stocks`, `NOT_FOUND nothing_held`, `KEEPER_DISABLED relay_low`, `UPSTREAM loan_sim_failed\|lender_down` |
| POST | `/api/loans/ops/:opId/submit` | `{ signedTx }` | `{ status: 'done'; loanId; explorerUrl; usdcDeltaUsd6 }` or `{ status: 'next'; loanId; step; steps; explorerUrl; action: sol_tx }` (sign that too) | `BAD_SIGNATURE`, `TX_REVERTED`, `TX_NOT_FOUND still_confirming` (it may still land; `settleSent` books it), `UPSTREAM next_step` (`loanId`: this step landed, the next couldn't be built) |
| GET | `/api/loans/ops/:opId` | — | `{ opId; status; kind; loanId?; debtUsd6; feeUsd6; explorerUrl?; error? }` | `NOT_FOUND` |

`Loan` = `{ loanId; venue: jupiter|kamino; venueLabel; account?; explorerUrl?; collateral: { assetId; name; icon?; token; qty; raw; decimals; valueUsd6; priceUsd6; maxLtvBps; liqLtvBps; withdrawableRaw }[]; collateralUsd6; owedUsd6; principalUsd6; interestUsd6; rateBps; ltvBps; maxLtvBps; liqLtvBps; health: safe|watch|at_risk; dropToLiqBps; borrowLimitUsd6 /* what may be owed in all, buffer taken off */; borrowRoomUsd6; liqPriceUsd6? /* one stock */; openedAt? }`.

`LoanHistory` = `{ id; loanId; venue; venueLabel; kind; at; assets: { assetId; name; icon?; token; qty /* signed: in +, out − */ }[]; token?; qty?; debtUsd6 /* signed: borrowed +, repaid − */; feeUsd6; partial? /* stopped before its last step */; explorerUrl? }`.

**Several stocks on one loan** (`open` with `assets`, Kamino only): up to 5 at once, 8 in the account. The limit is the sum of value × max LTV of each stock, less 0.5 points; the sell-off point is their value-weighted average. Kamino refuses a borrow in the transaction that adds a new stock, so each new stock is its own step and the borrow comes last. `add` on a Kamino loan may bring in a new stock.

Holdings (D49): rows add `freeQty` (what can be sent or sold) and `lockedQty` when part is in a loan; `GET /api/holdings/:assetId` adds `freeQty` (sell/send use this) and `lockedQty`; `balance.totalUsd6` is net of loans and `balance.loansOwedUsd6` appears when something is owed. `GET /api/wallet/assets` lists only free tokens. `POST /api/wallet/close` and `DELETE /api/account` answer `VALIDATION open_loans` while a loan is open.

### Receipts and activity

| Method | Path | Response |
|---|---|---|
| GET | `/api/receipts?filter=all\|in_jars\|bought\|needs_review&cursor=` | `{ stats: { count; spentUsd6; putToWorkUsd6 }; groups: { month: string; rows: ReceiptRow[] }[]; nextCursor }` |
| GET | `/api/receipts/:id` | `{ receipt; investUsd6; where: { label; detail; amountUsd6; assetIds }[]; proof: ProofTrail; stored: 'fields_only' }` |
| DELETE | `/api/receipts/:id` | `204`: fields wiped, amounts kept for limits; its Gmail invoice can fill jars again. `NOT_FOUND` |
| POST | `/api/receipts/:id/keep` | `204`: "two purchases", so it stops counting as a copy. `NOT_FOUND` |
| DELETE | `/api/receipts` | `204`: same for all |
| GET | `/api/activity` | `{ groups: { label: 'Today' \| 'Earlier'; items: ActivityItem[] }[] }`, newest first, at most 200 |

`ActivityItem = { id; kind; category: ActivityCategory; title; body; link; at; amountUsd6?; asset?: { assetId; name; icon?; token?; qty? }; txUrl? }`. `amountUsd6` is signed for the wallet (`-` went out) except on receipts, where it is the purchase price. Receipts, buys, sells, deposits and moves are read from their own tables; `events` adds rules, sends, loans and notices.

`ReceiptRow = { id; shop; brand?; logo?; kind; item; items; source; addedAt; local; amountUsd6; date; status: 'in_jar' | 'needs_review' | 'to_confirm' | 'skipped'; investUsd6; category?; copyOf?; copyOfInvoice? }`. `in_jar` only after the user confirmed. `logo` is `/brands/*.svg` or an https token icon; `kind` is the spending category to draw without one. `copyOf` rows count once in `stats` and Spending. `category` is what the AI called the product ("graphics processing unit"); the app picks a product icon from it.

`POST /api/wallet/send/arc/sent { txHash }` → `204`: logs an Arc send after the server reads the amount from its receipt (`TX_NOT_FOUND` if it holds no USDC transfer from the user). `/api/wallet/send` also takes `asset: 'sol'` (amount in lamports; `VALIDATION sol_leftover | sol_too_small`), and `/api/wallet/assets` returns `solana.sol?: { lamports; valueUsd6 }`.

`/api/markets` items carry `liquid: boolean`: the token is on `database/registry/liquid-assets.json` (a $50 buy cleared the 5% fee cap when the list was built by `npm run liquid:list`). A listed token is always buyable for a jar, even when Jupiter doesn't answer; the buy screen still checks the live price and fee cap.

### Wallet, withdraw, settings

| Method | Path | Request | Response | Errors |
|---|---|---|---|---|
| GET | `/api/wallet` | — | `{ vault: { inJarsUsd6; freeUsd6; totalUsd6 }; evmAddress; solAddress; signIn: { kind: 'privy' \| 'seed'; email? } }` | — |
| POST | `/api/withdraw` | `{ amountUsd6, chain }` + Idempotency-Key | `{ withdrawalId; action: SignableAction; feeUsd6; feeCovered: boolean }` | `INSUFFICIENT_FREE`, `CHAIN_UNSUPPORTED`, `NO_SOLANA_RECIPIENT` |
| POST | `/api/withdraw/:id/submitted` | `{ txHash? , challengeIds? }` | `Withdrawal` | `TX_REVERTED` |
| GET | `/api/withdraw/:id` | — | `Withdrawal` (`sending` → `sent`) | — |
| GET | `/api/wallet/assets` | — | `{ arc: { usdcUsd6; vaultFreeUsd6; reserveUsd6 /* Arc gas kept back */; maxUsd6 }; solana: { usdcUsd6; tokens: { assetId; name; icon?; token; decimals; raw; qty; valueUsd6 }[] }; stale }` (D48; `icon` is the verified token logo) | — |
| POST | `/api/wallet/send` | `{ chain: 'arc' \| 'solana'; asset: 'usdc' \| AssetId; to; amountRaw /* micro-USDC, or the token's base units */ }` (D48) | Arc: `{ to; amountRaw; action: evm_calls /* one USDC transfer */ }`, nothing to submit. Solana: `{ to; amountRaw; sendId; action: sol_tx /* relay-signed */ }` | `VALIDATION` (`bad_address`, `self_send`, `amount`), `INSUFFICIENT_FREE`, `CHAIN_UNSUPPORTED`, `FEATURE_OFF`, `RATE_LIMITED` (20 Solana sends/hour) |
| POST | `/api/wallet/send/:sendId/submit` | `{ signedTx }` | `{ status: 'done'; tx; explorerUrl }` (only the exact message built for this user, once, within 10 min) | `NOT_FOUND`, `BAD_SIGNATURE`, `TX_REVERTED`, `TX_NOT_FOUND` |
| POST | `/api/wallet/close` | `{ arcTo?; solTo? }` (D48 Delete wallet: everything left) | `{ arc?: { to; amountUsd6; reserveUsd6; action: evm_calls /* vault withdraw(free)? → USDC transfer */ }; solana?: { to; sendId; more /* call again */; action: sol_tx } }`; submit Solana via `/api/wallet/send/:sendId/submit` | `VALIDATION` (`busy`, `bad_address`, `self_send`), `UPSTREAM`, `FEATURE_OFF` |
| DELETE | `/api/account` | — | `204`, session cookie cleared. Deletes the user and every row that cascades from it; on-chain money stays in the user's own wallet | `VALIDATION busy` |
| PUT | `/api/notifications` | `{ buyDone; needsReview; nearLimit }` | same | — |
| POST | `/api/push/subscribe` | Push subscription JSON | `204` | — |
| GET | `/api/me/export` | — | JSON file (everything we hold) | — |
| POST | `/api/og/connect` | — | `{ authUrl }` (iAI bonus, flag `OG_SIGNIN`) | `FEATURE_OFF` |

### Asset catalog (curate → propose → promote)

Verified mints only. Pipeline: [database/asset-discovery.md](../database/asset-discovery.md). AI may **propose**; promote requires issuer + index + on-chain evidence (A1).

| Method | Path | Auth | Body / result |
|---|---|---|---|
| GET | `/api/assets` | public | `{ assets: { assetId; name; class; mints[] }[] }` — verified rows from `assets-curated.json` |
| GET | `/api/catalog` | public | Counts + storage map for discovery catalog vs Arkiv |
| GET | `/api/catalog/companies` | public | `?q=&limit=` company rows for Fix-the-match / Confirm |
| GET | `/api/catalog/tokens` | public | `?chain=&issuer=&status=&limit=` long RWA token list |
| GET | `/api/assets/candidates` | public | `{ candidates }` — proposed / verified / promoted |
| POST | `/api/assets/candidates` | cron (`CRON_SECRET`); open when `MOCK_CHAIN=1` | Propose mint `{ assetId, name, class, chain, symbol, mint, issuer, venues?, evidence?, source? }` → `{ candidate, threeSource, promoteReady }` |
| POST | `/api/assets/candidates/:id/verify` | public (rate-limit later) | On-chain decimals → attaches `onchain` evidence |
| POST | `/api/assets/candidates/:id/promote` | cron; open when `MOCK_CHAIN=1` | Three-source gate → curated JSON + Arkiv write |
| POST | `/api/jobs/registry/scrape-xstocks` | cron | Issuer scrape → candidates (issuer evidence only) |

### Markets (D34–D38 · [docs/12-markets.md §7](../docs/12-markets.md))

Behind `MARKETS_ENABLED` (`FEATURE_OFF` when off). Session required. Verified Solana mints only. No new error codes; reasons go in `details.reason`.

| Method | Path | Body / query | Result | Errors |
|---|---|---|---|---|
| GET | `/api/markets` | `?sort=popular\|gainers\|losers\|az` | `{ pricesAt, usMarket, items: { assetId; name; ticker; token; icon?; class; chain; issuer /* D46 tokenizer: 'xStocks' \| 'Ondo' */; venue /* 'jupiter' */; priceUsd6 \| null; priceAt \| null; change24hBps \| null; liquidityUsd6 \| null; spark: Usd6[]; held; positionUsd6? }[] }`. Whole list; the PWA filters locally. `Cache-Control: private, max-age=15, stale-while-revalidate=120` | `FEATURE_OFF` |
| GET | `/api/markets/prices` | `?ids=a,b` (≤ 50) | `{ at, prices: { [assetId]: { priceUsd6, priceAt, change24hBps } } }` (30/min/user) | `RATE_LIMITED` |
| GET | `/api/markets/:assetId` | — | Detail: price, 24h change, liquidity, 24h volume, `usMarket`, `position` (`qty`, value, avg cost, signed `pnlUsd6`, `pnlBps`, all counting stock locked in loans; `freeQty` and `freeValueUsd6` are the part that can be sold), `tradable { buy, sell, reason? }`, `funds { solanaUsdcUsd6, arcUsdcUsd6, maxBuyUsd6 }` (Arc minus the $0.10 gas buffer), `recent` (up to 50 buys/sells, newest first: `kind`, `source`, `at`, `doneAt?`, `qty`, `amountUsd6`, `priceUsd6?`, `link`, `txs { arc?, solana? }` explorer URLs; the page shows 5) | `NOT_FOUND` (`not_listed`) |
| GET | `/api/markets/:assetId/candles` | `?range=1D\|1W\|1M\|3M\|1Y\|ALL` | `{ range, interval, source, stale, candles: { t; o; h; l; c }[], reason? }`. Display only | `NOT_FOUND` |
| POST | `/api/markets/buy/review` (CSRF) | `{ assetId, amountUsd6 }` (whole cents, ≥ $0.10) | Same shape as `/buys/review` + `row`. The quote is tagged `source: 'market'`; `POST /buys` with it sets `trigger = 'market'` and never debits jars (D35) | `VALIDATION`, `NOT_FOUND`, `RATE_LIMITED` (20/min) |

Sells (D31, extended): `GET /api/sells/review` also takes `usd6=` (sized from what the pool pays: quote, rescale, re-quote; capped at held) or `pct=25|50|75|100`, and returns `costBasisUsd6` / signed `pnlUsd6` when the average cost is known, plus `minUsdcUsd6` (least after slippage protection), `execPriceUsd6`, `network { solanaPaidBy }` and `request { qty, usd6, pct }` (the size it answers, so the PWA never signs a stale quote). `POST /api/sells` takes `source: 'holding' | 'market'`. `GET /api/buys/:batchId` returns `trigger` and, per entry, `exchange` when it was held to one (D47); `GET /api/sells/:id` and Markets trade history return `exchange` too. D47: `GET /api/markets` items add `volume24hUsd6`, `exchanges` (count) and `thin`; `GET /api/markets/:assetId` adds `exchanges[] { key, label, pools, liquidityUsd6, volume24hUsd6, priceUsd6?, quotable }`, `thin` and `chartPool { dex, url }`; liquidity and volume are summed across exchanges.

### Public and jobs

| Method | Path | Auth | Does |
|---|---|---|---|
| POST | `/api/share` | session | `{ assetId?, batchId?, showAmounts }` → `{ shareId }` (random 128-bit; revocable with `DELETE /api/share/:shareId`, A13) |
| GET | `/card/[shareId].png` | public | 1200×630 share card; amounts only if `showAmounts` was set for that share |
| GET | `/r/[code]` | public | Shared-link landing page; sets the `ob_ref` cookie |
| POST | `/api/jobs/keeper/run` | `Authorization: Bearer CRON_SECRET` | Execute signed approvals ([keeper-and-jobs.md](keeper-and-jobs.md)) |
| POST | `/api/jobs/buy-reminder` | cron, Sun 04:30 UTC | Push "jars ready · review and buy" |
| POST | `/api/jobs/deposits/forward` | cron / event | Auto-add forwarding + `receiveDeposit` |
| POST | `/api/jobs/gmail/scan` | cron | All connected users, 50 messages each |
| POST | `/api/jobs/prices/refresh` | cron or on demand | Price cache |
| POST | `/api/jobs/rest-pending` | cron, 1st of month | Q7 notifications |
| POST | `/api/jobs/arkiv/refresh` | weekly | Extend Arkiv entities with < 30 days left (A17) |
| POST | `/api/jobs/rewards/run` | cron | Reward checks and unfinished payouts (docs/20); the server also runs them itself |
| POST | `/api/jobs/relay/watch` | every 1 min | Alert on stuck/suspicious relay outflows (A3) |
| POST | `/api/jobs/registry/scrape-xstocks` | cron | See asset catalog above |
| GET | `/api/status` | public | Service check before sign-in (docs/14 § Service check): `{ ok, checkedAt, services: [{ id, name, tier: 'required'\|'partial', ok, affects? }] }`. `ok` = every `required` service is up. No balances or hosts. Cached 20 s |

### Admin desk ([docs/14](../docs/14-admin.md))

Auth: header `x-privy-token: <Privy access token>`; the server verifies it with Privy (no DB, so it works during a DB outage) and checks the Privy user id or Google email against `ADMIN_USER_IDS`. Anyone else gets `404 NOT_FOUND`.

| Method | Path | Does |
|---|---|---|
| GET | `/api/admin/services` | Cached 30 s; `?fresh=1` (also on details) skips the cache. One card per service: `{ id, name, group, tier, what, status: 'up'\|'warn'\|'down'\|'unknown', note?, metrics: [{ label, value }], fund?: { chain, token, address, uri }, links: [{ label, url }], accountEmail?, access? }` |
| GET | `/api/admin/services/:id/details` | Charts and tables for one service, loaded when its page opens: `{ metrics: [{ label, value }], charts: [{ title, unit, kind: 'bar'\|'line', points: [{ t, v }] }], tables: [{ title, columns, rows: (string \| { text, url })[][], note? }], access? }`. Ids with a page: `render`, `neon`, `privy` (users), `gas` (sponsored transactions). Others return empty lists. Cached 60 s |
| POST | `/api/admin/render/deploy` | Calls `RENDER_DEPLOY_HOOK` → `{ ok }` |


### Rewards ([docs/20](../docs/20-rewards.md))

Off (`404 FEATURE_OFF`) unless `REWARDS_ENABLED=1`; `GET /me` carries `rewards: true` when on. `accessToken` = a fresh Privy token for the same user.

| Method | Path | Does |
|---|---|---|
| GET | `/api/rewards` | Totals, tier, X link, campaigns with my progress and spots left, open redemptions, leaderboard top 5 and my rank |
| GET | `/api/rewards/launch` | Public, no sign-in, no names. `{ redeemOpen, pool: { address, balanceUsd6, paidUsd6, paused } \| null, userPayouts, campaigns: [{ kind, points, maxPoints, pointsOut, spotsLeft }] }`: live campaigns only; `userPayouts` = claims of $1 or more by non-admins. The launch scheduler reads it before posting |
| POST | `/api/rewards/refresh` | `{ check? }`. Takes a balance reading (at most hourly; with `check`, now, and `UPSTREAM` if it couldn't be read) and books new receipts and buys → `{ changed }` |
| GET | `/api/rewards/history?cursor=` | Every point earned, redeemed, returned and claimed, newest first, 30 a page |
| GET | `/api/rewards/leaderboard` | Top 100, names masked |
| POST | `/api/rewards/x/link` | `{ accessToken }` → `{ username }`. Reads the X account from Privy |
| POST | `/api/rewards/campaigns/:id/claim` | `{ action?, url?, auto? }` → `{ state }`. Starts a hold, files an X claim and looks on X at once, or sends a link to review. On an X claim that is `pending` it looks again (at most every 20 s). `auto` (back from X): awards what X shows, else `none` and files nothing |
| POST | `/api/rewards/redeem` | `Idempotency-Key`. `{ points, accessToken }` → redemption |
| POST | `/api/rewards/redemptions/:id/claim` | `{ accessToken }` → redemption (`sending` or `claimed`) |

Admin (same auth as the desk; every write is logged in `reward_admin_log`):

| Method | Path | Does |
|---|---|---|
| GET | `/api/admin/rewards` | Settings, pool, totals, warnings, campaigns with counts (`running` = people in progress), review counts |
| PUT | `/api/admin/rewards/settings` | Any subset of the settings |
| POST / PUT | `/api/admin/rewards/campaigns[/:id]` | Create / edit (status, hidden, points, limits, everything). An easier goal also reaches running ones: `eased` = how many |
| GET | `/api/admin/rewards/review` | Claims and redemptions waiting for a person |
| POST | `/api/admin/rewards/claims/:id` | `{ approve, reason? }` |
| POST | `/api/admin/rewards/redemptions/:id` | `{ approve, reason? }` |
| GET | `/api/admin/rewards/people?q=` · `/people/:id` | List with totals · one person's identities, holds, claims, full history |
| POST | `/api/admin/rewards/people/:id` | `{ blocked?, adjustPoints?, note?, inviteTo? }` |
| POST | `/api/admin/rewards/run` | Run the checks now |
| POST | `/api/admin/rewards/x/connect` | `{ redirectUri }` (`…/admin/rewards/x`) → `{ url }` on X to approve our own account |
| POST | `/api/admin/rewards/x/finish` | `{ code, state }` from X → `{ username }`. Stores the sealed tokens and checks waiting X claims. `VALIDATION` with the reason if X refused |
| GET | `/api/admin/rewards/pool` | `{ missing, wallet, key, pool }`: the admin's own Arc wallet, the payout key (gas, fee per payout, payouts left), the contract (owner, limits, balance), and other tokens each holds (`tokens: null` = couldn't look) |
| POST | `/api/admin/rewards/pool/action` | `{ do: fund \| gas, amountUsd6 }`, `{ do: withdraw, amountRaw, to, token? }`, `{ do: pause \| unpause \| useKey }` or `{ do: limits, perPaymentUsd6, perDayUsd6 }` → `{ action }` for the admin's wallet to sign. Trial-run on Arc first. All but `fund` and `gas` need the owner's wallet |
| POST | `/api/admin/rewards/pool/sent` | `{ txHash }`: logs what that transaction did, read from Arc |
| POST | `/api/admin/rewards/reconcile` | Book pool payments our database doesn't know |

## Gmail, AI credit and Insights (docs/22)

Off unless `GMAIL_ENABLED` and `AI_CREDIT_ENABLED`. Types: `frontend/lib/api.ts` (`GmailState`, `GmailRun`, `InvoiceRow`, `Invoice`, `AiQuote`, `AiJob`, `AiCredit`, `Insights`). All routes need a session; writes need CSRF.

| Method | Path | Does |
|---|---|---|
| GET | `/api/gmail/state` | Connection, counts, last run |
| POST | `/api/gmail/connect` | `{ client?: 'web' \| 'native' }` → `{ authUrl }` (PKCE, state sealed to the user) |
| GET | `/api/gmail/callback` **public** | Links nothing. Redirects to `/gmail/finish#code&state`, or `ownback://gmail/finish#…` |
| POST | `/api/gmail/finish` | `{ code, state }` → `{ email }`. `VALIDATION` with `gmail_state` or `gmail_scope` |
| POST / DELETE | `/api/gmail/scan` | Fetch new invoices, or `{ months }` further back (0 = everything) → `{ run }` · stop |
| GET | `/api/gmail/runs` | Run history, newest first, 50 |
| GET | `/api/gmail/invoices?state,from,to,q,before,limit` | `{ items, nextBefore? }`. `state`: `all`, `found`, `read`, `check`, `filtered` |
| POST | `/api/gmail/amounts` | Printed totals of up to 40 unread rows → `{ checked, found, left }`. One at a time per user (`RATE_LIMITED`) |
| GET / PATCH / DELETE | `/api/gmail/invoices/:id` | Detail · confirm or correct · forget |
| POST | `/api/gmail/invoices/bulk` | `{ action: 'remove' \| 'hide_sender' \| 'undo' \| 'restore' \| 'forget', ids }` (1 to 2,000) → `{ ids }` it changed. Rows being read are never touched (docs/22 § Filtered out) |
| DELETE | `/api/gmail?facts=keep\|delete` | Disconnect and revoke at Google |
| POST | `/api/ai/quote` | `{ kind: 'read' \| 'match' \| 'explain', ids?, from?, to? }` → count, products (match), estimate, maximum, shortfall |
| POST | `/api/ai/jobs` | The same plus `maxUsd6` the user agreed to → `{ jobId }`. `QUOTE_EXPIRED`, `AI_CREDIT_LOW`, `JOB_RUNNING` |
| GET / DELETE | `/api/ai/jobs/:id` | Progress · stop |
| GET | `/api/ai/credit` | Balance, what it covers, history |
| POST | `/api/ai/credit/topup` | `{ usd6 }` → `{ to, usd6, feeUsd6, action }`: one USDC transfer for the user to sign |
| POST | `/api/ai/credit/topup/confirm` | `{ txHash }`. Reads the transfer from Arc; safe to repeat |
| GET | `/api/insights?from&to` | Totals from read invoices and hand-added purchases, each order once (`copies` = left out). `products`: `{ name, qty, orders }`. No AI, always free |

`POST /api/jars/:assetId/cancel` now releases the jar: `{ ok, releasedUsd6 }`, or `DEPOSIT_NOT_READY` (`buy_running`) while its money is moving.

## Errors

`packages/shared/errors.ts`. Each code has copy in [frontend/copy-and-errors.md](../frontend/copy-and-errors.md).

| Code | HTTP | Retryable | Meaning |
|---|---|---|---|
| `UNAUTHENTICATED` | 401 | no | No or expired session → Sign in, then return |
| `AUTH_INVALID` | 401 | no | Bad Privy token or signature |
| `NONCE_USED` | 409 | no | Seed login replay |
| `GEO_BLOCKED` | 451 | no | US |
| `VALIDATION` | 400 | no | Body failed zod (details = issues) |
| `NOT_FOUND` | 404 | no | |
| `RATE_LIMITED` | 429 | yes | |
| `UPLOAD_TOO_LARGE` / `UNSUPPORTED_MEDIA` | 413 / 415 | no | |
| `READ_FAILED` | 422 | no | Couldn't read the receipt → CaptureError. The async read reports its reason in `Purchase.readError` instead (`og_unavailable` / `timeout` retryable) |
| `NOTHING_TO_BUY` | 409 | no | All assets deselected or untokenized → NoMatch |
| `INSUFFICIENT_FREE` | 409 | no | ConfirmStates 3 |
| `LIMIT_REACHED` | 409 | no | Limit screen |
| `TX_REVERTED` | 409 | yes | ConfirmStates 5 (details.reason = vault error name) |
| `TX_NOT_FOUND` | 409 | yes | Not mined yet; client retries `submitted` |
| `CHALLENGE_FAILED` | 409 | yes | User signing / tx rejected or expired (Privy or legacy Circle) |
| `DEPOSIT_NOT_READY` | 409 | yes | |
| `CHAIN_UNSUPPORTED` | 400 | no | |
| `NO_SOLANA_RECIPIENT` | 409 | no | Run `setSolanaRecipient` (separate from `setRules`, A6) |
| `NO_READY_JARS` | 409 | no | |
| `QUOTE_EXPIRED` | 409 | yes | Re-fetch the review |
| `PRICE_MOVED` | 409 | no | BuyStates 3 (a new price needs a new signature) |
| `ROUTE_CHANGED` | 409 | no | D47: the exchange the user picked can't fill it (`no_route`) or is now over 5% worse than the best route (`too_costly`). Ask; continue with `{ route: 'best' }` (buys) or `exchange: 'best'` (sells) |
| `OVER_BORROW_LIMIT` | 409 | no | D49: the borrow (or withdraw) would take the loan over the lender's max LTV (less 0.5 points), or past what the lender has to lend. `details.maxUsd6` is the most allowed now |
| `LENDING_PAUSED` | 503 | yes | D49: the lender has paused this market (xStock oracle suspended around market open/close or a corporate action). Repay still works |
| `FEES_TOO_HIGH` | 409 | no | Fees over the user's cap (details `{ feesUsd6, pctBps, capBps }`) |
| `BAD_SIGNATURE` | 400 | no | BuyApproval signature invalid |
| `APPROVAL_EXPIRED` | 409 | no | Deadline passed; review again |
| `KEEPER_DISABLED` | 503 | yes | Kill switch on |
| `GMAIL_DISABLED` / `GMAIL_REVOKED` | 503 / 409 | no | |
| `AI_CREDIT_LOW` | 402 | no | Credit doesn't cover the maximum. `details: { shortUsd6, payUsd6 }`. Nothing started |
| `JOB_RUNNING` | 409 | no | One AI job at a time per person |
| `FEATURE_OFF` | 404 | no | |
| `REWARD_UNAVAILABLE` | 409 | no | Rewards: this can't be claimed now. `details.reason`: `paused`, `ended`, `not_started`, `full`, `limit`, `budget`, `blocked`, `invite_only`, `duplicate` |
| `X_NOT_LINKED` | 409 | no | Rewards: connect X first |
| `X_ALREADY_USED` | 409 | no | Rewards: that X account already earned for another Ownback account |
| `POINTS_TOO_LOW` | 409 | no | Rewards: under the minimum or more than the balance. `details: { balance, min }` |
| `REDEEM_CLOSED` | 503 | yes | Rewards: redeeming is off, over today's limit, or the pool can't cover it. `details.reason`: `off`, `pool_low`, `daily_limit`, `account_new`, `wallet`; when an admin opens redeeming: `no_pool`, `paused`, `mismatch`. Points stay |
| `UPSTREAM` | 502 | yes | Privy, 0G, Jupiter, Arkiv, Iris/CCTP or RPC failed |
| `INTERNAL` | 500 | yes | |

Vault custom error → API code: `OverMonthlyCap` → `LIMIT_REACHED`; `InsufficientFree` → `INSUFFICIENT_FREE`; `PurchaseUsed` → treat as success (idempotent) and re-read events; `IsPaused` → `KEEPER_DISABLED`; anything else → `TX_REVERTED`. (No `OverAssetCap` — Q1 revised.)
