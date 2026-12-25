# 03 · Decisions and open questions

The order of truth is **wireframes, then PRD, then architecture** (set by the user on 6 Nov). The user's answers recorded here override all three. Wireframe numbers are **examples**: the logic below decides real values.

## Decided on 6 Nov (user's answers to Q1–Q7) · updated later same day

### Q1 · Ready minimum (not a per-company max) ✅ · revised 6 Nov evening

**Earlier mistake:** docs treated "max per company" as a hard monthly % of the limit (e.g. 20% of $50 = $10), which would force Apple's $33.43 on the iPhone Confirm into an overflow to S&P 500 and make the vault revert. That is **not** the product.

**Rule now (user, 6 Nov evening):**
- There is **no per-company max**. A single asset may receive any share of a purchase (e.g. Apple $33.43 of $47.75). The wireframe Confirm numbers stand.
- There **is** a **ready minimum** (`readyMinUsd6`, default **$5**). Purpose: avoid prompting buys so small that **fees can eat the investment**. It is a **threshold for "Ready · tap to buy"**, not a ceiling. Jars and buys **may be larger**.
- Jars below the ready minimum stay *filling*. The user can still **"Buy now anyway"**; the fee check (Q2) blocks only when fees exceed `maxFeeBps`.
- ~~The only hard spend ceiling is the monthly limit.~~ Removed by **D32**: no spend cap at all; only the free balance limits a save.
- Vault `Rules` store `rateBps`, `monthlyCap`, `fallbackAsset` only. **No `maxPerAssetBps`. No `OverAssetCap`.** Match does not invent overflow rows.

### Q2 · Fees: always shown, simulated first, capped by the user ✅

- **Fee limit:** `maxFeeBps`, default **500 (5%) of the amount being invested or moved**. Settings → Investing → "Max fees". Range 0.5–10%.
- **Check (integer math, micro-USDC):** `(feeUsd6 * 10_000n) / amountUsd6 <= maxFeeBps`. Never compare a 0–1 ratio to bps.
- **BuyApproval field:** `maxFeeUsd6 = (amountUsd6 * maxFeeBps) / 10_000n` (absolute micro-USDC). The vault/keeper honour that absolute; the app shows both $ and %.
- **Simulate before every money move** (EVM simulate + gas, Solana simulate, CCTP/Gateway/forwarder quotes, venue quotes, new ATA rent).
- **Show** fees in $ and % on every review/approval; Done / Holding / Receipt show fees actually paid.
- **Enforce:** automatic steps over the limit wait (`fees_high`); user actions over the limit are blocked ("Change fee limit"); never silently sent.
- Mid-route fee spike → stop, return money to the jar; we pay the return.
- Buy fees come from the amount bought. Arc deposits / Confirm / withdraws: user pays fractions of a cent in USDC (no Gas Station; Q9). Show "< $0.01".
- Full table: [05-gasless-and-fees.md](05-gasless-and-fees.md).

### Q3 · How money on other chains gets to the vault ✅ · confirmed 6 Nov

**Problem:** USDC on Base/Eth/Arb sits in the user's wallet; only their key can move it. Google users need a wallet approval (app open) unless they pre-approve a forwarder.

**Confirmed plan:**

| Path | Who | Taps | How |
|---|---|---|---|
| **1 · Deposit on Arc** (Fund screen **default**) | Everyone | 0 extra | Lands where the vault is. Used at next Confirm via `depositAndAllocate`, or added straight away |
| **2 · Auto-add on Base / Ethereum / Arbitrum** | Everyone (flagged) | **1, once per chain** | User approves `OwnbackDepositForwarder` up to a spending allowance they pick (default $1,000). Relayer moves USDC via CCTP V2 fast into **their** vault balance with the app closed. Forwarder can't send elsewhere; its fee ≤ 0.1%. **MVP (D27):** off for Google until a gas sponsor spike passes — Fund defaults to Arc |
| **3 · One tap when it lands** | Solana, or anyone who skips auto-add | 1 per deposit | Push "$20.00 arrived · tap to add it". Google on Solana: Privy Solana wallet → SPL to our deposit account (Kora/deposit-relay fee payer) → CCTP → vault (A15) |

Wireframe copy: Fund defaults to Arc; "Auto-add from {chain}" row (hidden while D27 flag off); Deposit step 3 = "Moved to your vault on Arc · CCTP". Gateway out — CCTP direct only (Q9).

Google approvals use **Privy** (Q9), not Circle's sheet.

### Q4 · Keeper: fixed relay per venue + batched execute ✅

Shares land only in the user's own address.

### Q5 · Multi-chain venues, including BNB Chain ✅

Best all-in cost within the user's fee limit. Venue adapters as before (Solana MVP must; Base should; Eth/Arb/BNB behind flags). Jars per asset; venue chosen at buy time and signed in BuyApproval.

### Q6 · Brand: Logo C · Ledger Green · Bricolage + Source Sans ✅

See [frontend/design-tokens.md](../frontend/design-tokens.md).

### Q7 · Every buy needs the user's OK; buying below the ready minimum is allowed ✅

- Ready jars (≥ `readyMinUsd6`, default $5) never buy alone. Sunday 10:00 IST (buy day) = **reminder** push only.
- Filling jars (< ready minimum) → "Buy now anyway" with fee preview; Q2 still applies.
- Limit screen "Save $X now, rest next month" → on the 1st, `rest_ready` push → one Approve.

Copy: "Ready · tap to buy"; "We'll remind you on Sunday when jars are ready"; BuyStates "Ready, waiting for you"; title "Buy done" (any day).

### Q8 · Wireframes + copy updated to match Q1–Q3, Q7 ✅ · done 6 Nov evening

Applied in [ownback-wireframes.html](../ownback-wireframes.html), the editable canvas (v25, synced from the same board files) and [frontend/copy-and-errors.md](../frontend/copy-and-errors.md). Gaps found in the first pass were fixed in the AI-readiness audit ([11](11-ai-readiness-audit.md)).

### Q9 · Wallets: Privy + CCTP; Arc stays · decided 6 Nov night · O3 closed same night

**Blocker:** Circle Developer Console account verification failed (card decline) → no Circle user-controlled wallets, Gas Station, Gateway, or developer-controlled wallet APIs for this build.

**Confirmed plan (user):**

| Keep | Drop / defer | Replace with |
|---|---|---|
| **Arc mainnet** vault + USDC (bounty / Studio) | Circle user + developer wallets, Gas Station, Gateway, App Kit | — |
| **CCTP V2** for cross-chain USDC (Q3 paths) | Circle Console as the only way to call CCTP | Direct TokenMessenger + Iris attestation from our keeper/relays |
| Google sign-in UX | Circle Web SDK challenges | **Privy** Google login |
| Seed-phrase path | — | Unchanged (device signing) |

**O3 closed (user):**
- Google EVM wallet = **Privy smart wallet** (ERC-4337 / ERC-1271; vault already verifies via `SignatureChecker`).
- Google Solana wallet = **Privy Solana** (same login). Store `evmAddress` + `solAddress` like today.
- **Solana venue buys (D26):** user never needs SOL. Relay pays `receiveMessage` + Jupiter gas/ATA rent; fees from the buy amount ≤ `maxFeeUsd6`. Never airdrop SOL to Privy Solana wallets for buys.
- **EVM auto-add (D27):** Fund defaults to Arc. Base/Eth/Arb auto-add flagged off for Google until a gas-sponsor spike (Privy sponsorship or our paymaster) passes.

Rules that follow:
- **D1 revised:** Privy is the Google wallet stack for this build. Circle Console products are optional if verification later succeeds; they are not required to ship.
- **Signing:** Google users get the same `SignableAction` shapes as seed (`evm_calls` / `typed_data` / `sol_tx`), executed through Privy. `circle_challenge` is legacy / unused.
- **Keeper / relays:** plain funded EOAs (`KEEPER_*`, `RELAYER_*`, Solana relay keys) — not Circle developer-controlled wallets.
- **Gas on Arc:** leave **$0.10 USDC buffer** in the wallet for Google *and* seed (Arc gas is USDC). No Gas Station.
- **Do not** make Chainlink CCIP the primary bridge. CCTP remains Q3. CCIP only if a CCTP Arc spike fails.
- **Prizes:** Arc Studio + vault on Arc + USDC + CCTP still target the Arc bounty. README partner-tech = Arc + CCTP + Privy (no Circle Wallets / Gas Station / Gateway unless Console opens later).
- Code after docs: spike S-Privy → auth → SignableAction runner → EOA keeper (separate PR). Env: `PRIVY_*` / `NEXT_PUBLIC_PRIVY_*`; Circle wallet envs optional; `GOOGLE_*` kept for Gmail OAuth.

## Still open

| # | Question | Status |
|---|---|---|
| O1 | **Code layout vs folder-scoped build.** README / `database/schema.md` / `backend/README.md` place runnable API + Drizzle under `apps/web` (and shared facts under `packages/shared`, D7). A 6 Nov backend+db build task constrained edits to `backend/` and `database/` only (no `apps/web`, no inventing cross-package glue). Interim: schema SQL + seed live under `database/`; API + temporary shared modules under `backend/src/`. When `apps/web` and `packages/shared` are scaffolded, move these without changing the freeze contracts. | Open — does not change product meaning |
| O2 | **Dev seed beyond wireframe fixtures.** `database/schema.md` asks `pnpm db:seed` for demo user Abhi with 23 receipts / $9,210 / 11 assets / Croma iPhone / 8 Nov + 1 Nov Apple buys. Docs/03 only freezes the multi-chain balance totals and the Confirm split for one purchase. Seed ships those frozen numbers + the Croma Confirm allocations; the other ~22 receipt rows are not invented until a fixture list is decided. | Open — seed incomplete by design |
| O3 | **Privy wallet shape.** | **Closed** — smart wallet + Privy Solana (Q9) |
| O4 | **Smart wallet not enabled in the PWA yet (7 Nov).** The PWA uses Privy Google login and creates embedded EVM + Solana wallets on login; the API stores those addresses. Q9's smart wallet needs `SmartWalletsProvider` plus smart-wallet config for Arc in the Privy dashboard. Until then the EVM address is the embedded EOA. | Open — needs Privy dashboard + Arc support check |
| O5 | **Seed-phrase sign-in UI not built (7 Nov).** `POST /api/auth/seed` now verifies the EVM and Solana signatures over the nonce (it used to accept any non-empty signature under MOCK_CHAIN). `/signin/seed` (create/import, reveal, PIN) isn't built, so Sign in hides "Use a seed phrase" until it is. | Open — screen to build |
| O6 | **Money moves are still MOCK_CHAIN (7 Nov).** Confirm returns a no-op vault call, and `/buys/review` has no venue prices; `/buys` doesn't verify EIP-712 yet. The PWA never broadcasts a call with empty calldata and submits without a tx hash, which the API accepts only under MOCK_CHAIN. Before mainnet: real `deposit`/`setRules` calldata, Jupiter quotes, EIP-712 + ERC-1271 verify (S20), then MOCK_CHAIN=0. | Open — blocks real money |
| O7 | **Solana identity vs ATA on the vault (7 Nov).** | **Closed → D28** |
| O8 | **Markets: liquidity floor for prices (10 Nov).** | **Closed → D39** |
| O9 | **More stock issuers (11 Nov).** Add Ondo Global Markets and Backpack Securities Solana tokens as extra verified mints per company (same Jupiter venue, user's own wallet)? Both carry jurisdiction limits (e.g. no US persons). Plan: [13](13-asset-expansion-plan.md) | Open — needs the user's yes + issuer evidence URLs |
| O10 | **Verified token, no route (11 Nov).** QCOMx is verified but Jupiter has no pool. Show "No market right now" instead of "Token not verified yet"? | Open — copy change needs a yes |
| O11 | **Mobile apps (4 Dec).** Plan: Expo app in `mobile/` + shared `packages/client`, bearer-token sessions for native ([17](17-mobile-apps.md)). Needs the user's yes on the stack and the bearer-auth API change. | Open |
| O12 | **Store countries + licensing (4 Dec).** Which countries go live, and whether Ownback needs FIU-IND (India), MiCA (EU) or other registration. Needs a lawyer. | Open — blocks store submission |
| O13 | **Privacy Policy + account deletion (4 Dec).** Pages live at `/privacy` and `/delete-account` (7 Dec): controller Abhinil International (Jaipur), contact@ownback.tech, deletion by email request within 30 days, everything deleted. Self-serve in-app deletion still needed for Apple. | Partly resolved: Google OK; Apple needs in-app delete |
| O15 | **ZK email connection.** | **Closed → D51, D52.** Google sign-in with little data kept; ZK proofs are not in this build |
| O16 | **Treasury address (25 Dec).** Which existing EVM wallet receives AI credit payments on Arc and x402 payments on Base? Until set, `AI_CREDIT_ENABLED` and `X402_ENABLED` stay off. | Open: only the user can supply it |
| — | Spikes S1–S20 + **S-Privy**; Circle wallet spikes (S4, S6, S7, S12, S20) use Privy/EOA fallbacks from Q9 | ([08](08-build-plan-and-checklists.md)) |

## Decisions (settled)

| # | Decision | Why / source |
|---|---|---|
| D1 | **Revised (Q9):** Privy Google = smart wallet (EVM) + Solana wallet. Circle Console wallets / Gas Station / Gateway optional if verification works later. Arc + CCTP V2 stay. | User, 6 Nov night; Circle Console blocked |
| D2 | Truth order: user's decisions > wireframes > PRD > architecture | User |
| D3 | Partner prizes: Arc (Best DeFi / Onchain Finance, Arc Studio), 0G, Arkiv (from scratch) | PRD |
| D4 | Mainnet for all money; Arkiv testnet (Rabdi) is fine because it holds no money | PRD |
| D5 | Dollars everywhere; local currency only on the receipt line; rate saved; micro-USDC integers | Wireframes, PRD |
| D6 | Users hold only USDC; fees in $ and limited by `maxFeeBps` (Q2) | User |
| D7 | Shared facts live as code in `packages/shared` | Architecture |
| D8 | Share link is `/r/[code]`; share cards use a random share ID (A13) | Wireframe + audit |
| D9 | A failed buy puts the money back in its jar; we pay the return | Wireframe BuyStates 5 |
| D10 | Partly bought: execute only what the quote supports; the rest stays in the jar | Wireframe BuyStates 4 |
| D11 | Withdraw only to the user's own address on any supported chain. EVM = `msg.sender`; Solana = recipient set by the user (48 h to change) | Wireframe + PRD + A6 |
| D12 | Buy day Sunday 10:00 IST is a **reminder**, not an automatic buy | Q7 |
| D13 | Monthly limits reset at the start of the UTC month | Simplest on-chain |
| D14 | "Type it" goes to the Fix the match screen | Wireframe |
| D15 | One Next.js app; Vercel Pro (S13) | Limits |
| D16 | Seed sign-in signs with both the EVM and Solana keys | Security |
| D17 | Jars per asset; asset ID = `keccak256(slug)`; the venue is chosen at buy time | Q5 |
| D18 | Amounts are stored as micro-USDC, but `investUsd6` and every split row are **whole cents** (multiples of 10_000), using largest-remainder rounding so rows sum exactly to `investUsd6` and what's shown equals what's stored. No per-asset overflow | Q1 revised; clarified in the AI-readiness audit |
| D19 | "Free to use" = vault free + USDC in the user's Arc wallet; other chains show "arriving" until moved | Wireframes + Q3 |
| D20 | Arkiv reads require `createdBy` + `ownedBy` = our writer; mints need two matching sources | A1 |
| D21 | Arkiv SDK **1.0.1** (schema API, `ExpirationTime`, max about 182 days) | Verified 6 Nov |
| D22 | Deposit paths: Arc default; EVM auto-add forwarder (flagged MVP); Solana one-tap | Q3 + D27 |
| D23 | Ready minimum (`readyMinUsd6`, default $5) is a reminder threshold only; not a max investment | Q1 revised |
| D24 | No `maxPerAssetBps` / `OverAssetCap` / Confirm `capOverflow` | Q1 revised |
| D25 | Stack for this build: Privy (Google wallets) + Arc vault + CCTP V2 direct + EOA keeper/relays. No CCIP as primary bridge. Circle Console optional later | Q9 |
| D26 | Solana venue buys: relay pays gas/rent (`payer` = relay, destination = **ATA of the user's Privy `solAddress` for that mint** — derived at swap time, not stored on the vault); fees from buy amount; never fund user SOL for buys | Q9 / O3 |
| D27 | Google Fund default = Arc; EVM auto-add off until gas-sponsor spike passes | Q9 / O3 |
| D29 | **User-funded buys (user, 9 Nov).** A buy moves the user's own Arc USDC: the user signs `usdc.approve(vault)` → `vault.deposit` → `vault.withdrawCrossChain(amount, 5, 0)` (plus `setSolanaRecipient` the first time). The vault forces the CCTP recipient to the user's own Solana USDC ATA. The relay calls Solana `receiveMessage` (pays SOL), then the user signs one Jupiter swap per asset with the relay as fee payer (relay co-signs, never holds the tokens). Tokens land in the user's Solana wallet. If Solana USDC already covers the buy, the Arc step is skipped. The keeper `execute`/BuyApproval path stays in the contract but is unused. Jars are DB reservations; saving a purchase into jars moves no money. Buy amounts are free (min $0.10, whole cents); the jar amount is only a suggestion. The server books the real fill from the swap tx's token balances, never the quote | User 9 Nov · supersedes the keeper path in D25/D26 for buys |
| D31 | **Sells (user, 9 Nov).** Selling swaps a verified token → USDC on Jupiter, user-signed, relay pays SOL; USDC lands in the user's Solana wallet. "Move to Arc" is a separate user-signed Solana CCTP burn to the user's Arc address; the keeper mints it on Arc | User 9 Nov |
| D28 | **Solana identity = Privy/seed `solAddress`.** Vault `solanaRecipient` + DB `sol_usdc_ata` store that wallet's **derived USDC ATA** only (CCTP mintRecipient must be a token account; Arc cannot derive Solana PDAs). Server/PWA derive from `solAddress` + USDC mint + Tokenkeg (A6). Per-asset RWA ATAs are derived at Jupiter time (mint + token program, incl. Token-2022) and never stored on the vault. Product UI shows the Solana wallet, not ATAs. | O7-A, user 7 Nov |
| D30 | **AI jury on 0G (analysis v2).** Reads run after `POST /purchases` returns (status `reading`, real `steps`). Per product: one *understand* call → 3 independent private 0G jurors (distinct healthy TeeML models; same model with 3 personas if fewer are healthy) each name 1 parent, 5 enablers, 3 commodities with a 1–2 line why → a 0G judge merges them; code counts agreement. A deterministic resolver maps names/tickers to the catalog: `buyable` (verified mint in assets-curated.json + live Jupiter route), `tokenized_unverified`, `not_onchain`, `private`. Money goes only to buyable rows (70/20/10; an empty role rolls into the parent, then the fallback). No buyable row → `not_listed`. Results cached per normalised product key in `product_analyses`. Missing or unsure fields → `needs_details` form instead of failing | User, 9 Nov (0G prize: 0G models only) |
| D32 | **Jar capacity replaces the monthly limit (user, 10 Nov).** There is no monthly limit and no spend cap. The one helper is **jar capacity** (`readyMinUsd6`, $1–$50, default $5): a jar at capacity shows *Ready to buy*, so users can let jars grow and buy in fewer, larger buys. It never blocks: the user can buy any jar at any amount (min $0.10). Only the free balance limits a save. `monthly_cap_usd6` / vault `monthlyCap` stay in storage, unused (jars are DB reservations since D29) | User 10 Nov · supersedes D13 and the monthly-cap part of Q1 |
| D33 | **One approval for the Arc buy steps (user, 10 Nov).** Arc has no batching for the embedded EOA and the vault has no deposit-and-bridge call, so the D29 steps stay separate txs. The PWA lists them on one Ownback sheet (what each does), the user approves once, then the wallet signs them in order without a popup per step (Privy `showWalletUIs: false`), with live status. Before signing headless the PWA decodes the calls and refuses anything but setSolanaRecipient / approve(vault, deposit) / deposit / withdrawCrossChain(…, 5, …) to one vault (`frontend/lib/arc-guard.ts`). Solana swap signatures are headless too. Other Arc actions keep the wallet popup | User 10 Nov · refines D29 |
| D34 | **Markets in the nav (user, 10 Nov; phone revised same day).** **Laptop sidebar:** Markets after Jars, before Settings. **Phone tab bar:** 4 tabs + centre Add: Home · Holdings · **+ Add** · Receipts · Jars. On phone, Markets is reached from Home (top-movers card + header) and Holdings (header + empty state); Activity is a bell in the header of Home, Holdings, Receipts and Jars; Settings is a gear in the Home header. Home keeps everything it has today (incl. the Next buy jars card) and only adds the header icons and the Markets card; Holdings gets a Jars button. `/markets` lists verified assets with a preview; `/markets/[assetId]` has the price chart and Buy/Sell. Elegant errors. Spec: [12-markets.md](12-markets.md) | User 10 Nov |
| D35 | **Market buys reuse D29/D33.** Shortfall on Solana is bridged from Arc on one approval sheet, then the user signs the swap. `buy_batches.trigger = 'market'`; market buys never debit jars | User 10 Nov |
| D36 | **Sell proceeds stay as Solana USDC** (as D31). "Move to Arc" stays optional and separate | User 10 Nov |
| D37 | **Chart data = Ownback price ticks + GeckoTerminal OHLCV** (no key). Display only; never feeds money maths | User 10 Nov |
| D38 | **App-wide speed work is a separate effort (user, 10 Nov).** Another session is reviewing it; Markets doesn't change `portfolio()`, `useApi` or the shared price cache. Markets code only avoids adding slow paths (batched price reads, no per-row requests). Gaps found later get their own change | User 10 Nov |
| D39 | **Thin markets are labelled, not hidden (user, 10 Nov).** A priced xStock whose top pool holds under **$10K** (or reports no liquidity) shows "Thin market" on its list row, the laptop preview and the asset page, with a note that the price can be far from the real share price. Gainers/Losers sort these after liquid rows; the Home movers card uses pools ≥ $50K only. Display only: buys stay guarded by the route-fee cap (docs/05) | User 10 Nov |
| D40 | **You pick the jar amounts; saves aren't capped by your balance (user, 10 Nov).** On Confirm the user sets the total (slider, preset chips: 1% · 2% · suggested · round · free balance) and the mix (Suggested · Even · Maker only), and can type or drag any row. A typed row locks, and the total and presets move only unlocked rows (largest remainder, whole cents, D18). Rows may be $0. A save is a DB reservation (D29), so it is **not limited by the free balance**: `INSUFFICIENT_FREE` no longer applies to Confirm, and Confirm shows the free balance as a hint only. The shortfall shows on Jars ("Add {short} to buy all ready jars"), where buys already check funds. Not-on-chain rows fold into one card. Supersedes the "only the free balance limits a save" line of D32 | User 10 Nov |
| D41 | **Jars are USDC blue (user, 10 Nov).** Jar fill, wave crest, ready glow, the ready jar card and the Saved screen's falling coins use USDC blue (`--usdc*` tokens, #2775CA family) instead of gold. The lid keeps the brand tone and the label keeps the brand logo. The Ownback coin mark and warning colours stay as they are | User 10 Nov |
| D42 | **Fees are measured, not inferred (user, 13 Nov).** The Jupiter route fee shown and capped is half a live round trip at the same size (docs/05), not the gap to Jupiter's reference price, which lags the pool and showed $0 on sells. Sells by dollar amount are sized from the pool. Reviews also show the least you get after slippage protection, the Arc gas estimate when bridging, and that Solana fees are paid by Ownback | User 13 Nov |
| D43 | **More venues, lighter list, honest "tradable" (user, 23 Nov).** Every issuer-listed Solana stock token is approved when the issuer's list names the mint and the mint reads on-chain (SPL or Token-2022, decimals); no index source needed (two sources, as D20). `scripts/promote-catalog.ts` added 601 xStocks and 450 Ondo tokens (1,885 in all, 283 assets with two or more). New mints are appended, so an asset's first token never changes. **Tradable** = a live $5 quote whose cost fits the default 5% fee cap, the rule the buy screen already enforces (a route alone isn't enough). Suggestions list every token of a company, best first, with price, market cap, 24h volume, liquidity and the gap to the real share price (display only; share price from a public feed, hidden when missing). Buys, holdings and sells: see D45 | User 23 Nov · lightens A1's three-source gate |
| D44 | **Ownback buy fee (user, 23 Nov).** A Jupiter platform fee in USDC, taken from the USDC going into a buy and paid to an Ownback-owned Solana USDC token account. Off until `OWNBACK_FEE_BPS` (1–100) and `OWNBACK_FEE_ACCOUNT` are both set. Shown as its own fee line ("Ownback fee") and counted inside the user's fee cap. Sells stay free | User 23 Nov |
| D45 | **Every token is its own asset (user, 23 Nov).** One verified token per asset everywhere: Markets, receipts, jars, holdings, sells. A company's first token keeps the company id (`co:apple` = AAPLx, so existing jars and holdings don't change); every other token is `tok:<symbol>` with `companyId` (`tok:aaplon` → `co:apple`). Where the token is chosen: see D46. Users may hold several tokens of one company; each shows as its own holding. Buy review quotes the jar's own token with the Ownback fee included, so tokens out and the minimum are exactly what the swap gives at that moment | User 23 Nov · replaces the multi-venue part of D43 |
| D46 | **Jars belong to the company; the token is chosen at buy time (user, 23 Nov).** A receipt row is buyable when at least one of the company's tokens is tradable; it lists every token (display only) and saves into the company's jar (`co:apple`). On the buy screen each company jar lists its tokens (AAPLx, AAPLon…), each quoted exactly at the jar's amount with route cost, price, liquidity, volume, market cap and gap; the cheapest all-in buyable one is pre-selected and tagged **Recommended**, and the buyer may pick any other buyable one (`POST /buys { tokens }`, checked against the review's choices). Buying any token of a company fills from its jar. **Markets** lists every token as its own asset, with a *Tokenized by* bar (xStocks, Ondo live; Robinhood, Hyperliquid shown as Soon), a *Show all* switch, and colour-coded tags: tokenizer (violet), trading venue (teal), chain (blue). **Holdings**: every token held is its own row with its tokenizer tag, sold on its own. Replaces the Confirm-screen token picker of D45 | User 23 Nov · refines D45 |
| D47 | **Every Solana exchange counts; the buyer can compare and pick one (user, 23 Nov).** A **pool index** (DexScreener pools per token, kept to USDC/USDT/SOL pools of at least $1k, grouped by exchange) is the one source for where a token trades: Markets, the asset page (new *Exchanges* table), receipt token lists and the buy review show liquidity and 24h volume **summed across exchanges**; under $10k total is a thin market. Prices and swaps stay on Jupiter, which already routes across every Solana exchange (best price, may split). **Compare exchanges** quotes the same buy or sell on the best route and on each exchange with at least $10k (Jupiter's `dexes` filter, Ownback fee included): exact amounts, the most out is **Recommended**, anything more than 5% worse than the best can't be picked. The buyer's pick is stored (`buy_entries.venue`, `sells.venue` = `jupiter` or `jupiter:<exchange>`); if that exchange can't fill it at signing, or is now over 5% worse, the swap stops with `ROUTE_CHANGED` and the buyer chooses the best price or stops, never a silent switch. Optional `JUPITER_API_KEY` (server key) moves calls to api.jup.ag. Plan and audit: [docs/16](16-exchange-coverage-plan.html); replaces P1 of [docs/15](15-venue-routing-plan.html) | User 23 Nov |
| D48 | **Send, Delete wallet and in-app account deletion (user, 8 Dec).** Add funds is a primary button on Home (beside **Send**), a header pill on Holdings, Jars and Receipts, and a sidebar button on laptop. **Send** moves USDC on Arc (a plain USDC `transfer` from the user's wallet; the Arc gas comes from that USDC, about 2× the current fee is kept back) or USDC / any verified token on Solana (relay-paid `transferChecked`; the relay also pays the recipient's token-account rent, so Solana sends are capped at 20 an hour per user) to any address on the same network. **Delete wallet** sends everything left (vault `free` + Arc USDC minus gas; Solana USDC, every verified token and any SOL, in as many txs as needed) to addresses the user gives, then `DELETE /api/account` deletes the Ownback account and all its rows. The Privy (or seed) wallet itself can't be deleted: signing in again reaches the same wallet under a fresh account. Both are refused while a buy or sell is in flight. The client decodes every Arc send before signing (`isArcSendCalls`: only USDC to the typed address, for the typed amount) | User 8 Dec |
| D49 | **Borrow USDC against your stocks (user, 9 Dec).** A holder of an xStock can lock it as collateral and borrow USDC into their own Solana wallet, on **Jupiter Lend** (one vault per stock: TSLAx, SPYx, QQQx, NVDAx → USDC, one position per loan) or **Kamino** (xStocks market: one cross-collateral account per wallet; also AAPLx, GOOGLx, METAx, HOODx, MSTRx, CRCLx). Both are compared on rate, max LTV, liquidation LTV and liquidity; the cheapest rate is **Recommended**. Users may borrow up to the **lender's max LTV** (less a 0.5-point price buffer); the UI shows the health band (Safe < 60% of the liquidation LTV, Watch < 85%, At risk above), the liquidation price and the drop to liquidation, and At risk needs a tick. Every step is signed by the user: the server builds it from the lender's own instructions (`operate-instructions`, `*-instructions`), only lender, ATA, compute-budget and system programs allowed, relay as fee payer and the user the only other signer. Lenders charge account rent to the signer, so each tx starts with a relay → user transfer of exactly the rent the lender takes (measured by simulation; the user's SOL ends unchanged; this is not a SOL airdrop). On a **new loan** that rent is charged back as an **Account setup** fee in USDC out of the borrowed USDC (to `OWNBACK_FEE_ACCOUNT`; ~$1–4 at the SOL price; Kamino only on the wallet's first loan there); first borrows must cover the fee plus $1. Other rent (Jupiter ticks on repay) Ownback absorbs. **Repay** comes from the user's Solana USDC (*Pay all* uses the lender's repay-all sentinel), **Close loan** = repay all + take every stock back. Loans live in Holdings (a Loans section, the holding's card, `/loans/:id`) and Home (hint card, loans card, at-risk banner); collateral still counts as owned ("in a loan") but can't be sold, sent or swept, holdings totals are net of what's owed, and Delete wallet is refused while a loan is open. Behind `LOANS_ENABLED` (+ `KAMINO_LOANS_ENABLED`). Mainnet simulation of every step: `backend/scripts/loan-sim.ts`. Runbook: top up the relay (each new loan needs ~0.02–0.025 SOL of float until the fee comes back in USDC) and set `OWNBACK_FEE_ACCOUNT`, then do one $5 Jupiter and one $5 Kamino loan by hand and close both | User 9 Dec |
| D50 | **Who pays Solana gas on a buy: the buyer picks (user, 13 Dec).** Overrides D29's "relay always pays" for buy swaps. On the swap step the buyer picks one of three, each shown with its exact costs before signing: **(1) USDC:** the relay is still fee payer, and the same swap tx sends Ownback the gas (signature fees + the priority fee set in the tx) plus any new token-account rent, at the SOL price, rounded up to whole cents, in USDC to `OWNBACK_FEE_ACCOUNT` (if that is unset Ownback absorbs it, as before). Off while the relay holds under 0.005 SOL; the relay's public address is shown so anyone can top it up. **(2) SOL:** the buyer's own wallet is fee payer and pays gas and new token-account rent in SOL; the relay doesn't sign. Off when the wallet holds less than the estimate; SOL shows in Holdings (Crypto) and in the balance. **(3) Jupiter gasless** (Ultra API, `/ultra/v1/order` + `/execute`): Jupiter's gas payer or market maker covers gas and rent and takes it from the trade (a higher Jupiter fee); Jupiter broadcasts. Off below Jupiter's live minimum (read from its answer, e.g. "Minimum $5 for gasless") or when Jupiter has no gasless route; the Ownback fee (D44) isn't charged in this mode (Ultra won't take a platform fee with gasless). Network fees are shown, never counted in the fee cap. Old app builds that send no choice keep the relay-paid, uncharged swap. The server still checks the exact message it built (or got from Jupiter) before sending | User 13 Dec |
| D51 | **Gmail Connect is for the public (user, 25 Dec).** Read-only Google sign-in, no forwarding address. It opens to everyone only after Google's approval; until then a test project. Spec: [22](22-gmail-insights-build-spec.md), console steps: [23](23-console-setup-and-manual-tests.md) | User 25 Dec |
| D52 | **Emails are never kept; their facts are (user, 25 Dec).** Sender, dates, products, amounts and the other fields in [22 § 2](22-gmail-insights-build-spec.md#2-what-we-keep-from-an-invoice) are saved. Subject, body and attachments are not | User 25 Dec |
| D53 | **AI analysis is paid from credit, not a subscription (user, 25 Dec).** One-time $4, top-ups, or a payment for just the job at hand, in crypto. A job never costs more than the maximum shown. Money goes to an Ownback wallet that already exists; no new treasury wallet. The fee (10%) and free credit ($0.05) are build defaults | User 25 Dec |

## Wireframe demo data

Fixtures must agree across screens:

| Chain | Amount |
|---|---|
| Solana | $175.10 |
| Arc | $50.00 |
| Base | $5.20 |
| Ethereum | $3.90 |
| **Total** | **$234.20** across **4 chains** |

Confirm example (unchanged): invest **$47.75** → Apple **$33.43** · TSMC **$3.18** · Qualcomm **$3.18** · Corning **$3.19** · Gold **$2.39** · Silver **$2.38** (sums exact).
