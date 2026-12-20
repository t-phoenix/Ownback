# Admin desk

Status: **phase 1 built, 20 Dec 2026** (service cards, wallet top-ups, Render deploy, service check before sign-in; detail pages for Render, Neon, Privy users and gas sponsorship). Still to do: Money, Alerts, Architecture view, audit rows, Vercel usage. A hidden page for the founder showing every service Ownback depends on: whether it's healthy, how much it's used, what it costs, what Ownback earns, and how to top it up. Each service can be topped up **from the desk itself** (on-chain wallets) or **through a link to its own dashboard** (hosted services). Both live side by side on every card.

## Access

- **URL:** `app.ownback.tech/admin`. No link anywhere in the app, and `noindex`.
- **Who:** Google sign-in through Privy. The desk sends the Privy access token (`x-privy-token`), not our DB session, so it still works when the database is down (18 Dec Neon outage). The server verifies it with Privy and checks the Privy user id or Google email against `ADMIN_USER_IDS` (comma-separated). Everyone else gets a plain 404.
- **Account emails:** `ADMIN_SERVICE_EMAILS` (JSON `{serviceId: email}`) is set on Render and shown only to admins; it is never committed (the repo is public).
- **No new password and no funding keys on the server.** Top-ups are signed by the admin's own wallet (Phantom, Rabby). The server only builds the payment request.
- **Read-only by default.** The only writes are an audit row per admin view and the alert thresholds.
- **Privacy (docs/06):** changed by the owner on 20 Dec 2026. The desk may list each user (Privy email, Solana and Arc wallet, sign-up and last-seen time) and the gas the relay paid for each of them, because the founder needs to see who uses the app. This is the only place that shows them: admin-only, `no-store`, kept in memory on the admin's device (never in localStorage), never logged, never on Arkiv. Shop names and receipt contents stay out.
- **Loading:** the nav and header mount once. Moving between services swaps only the page body, which shows skeletons until its data arrives; pages already opened paint at once from memory. **Refresh** reloads only the open page (the card list on the overview; that service's card and details on a service page) and skips the server caches.

## Service check before sign-in

`GET /api/status` (public, cached 20 s) probes each service with a 5 s timeout. The sign-in screen shows a splash while it runs.

| Tier | Services | If down |
|---|---|---|
| Required | Ownback API, Neon database, Privy | "Ownback is under maintenance", funds-are-safe line, contact@ownback.tech, Check again. Sign-in is hidden |
| Partial | 0G, gas relay (SOL above minimum), Jupiter, Circle Iris, Solana RPC, Arc RPC | One warning line each above the sign-in button; sign-in still works |

If `/api/status` itself 404s (a backend older than the check), the app lets people in rather than block everyone.

## Services (built)

Left panel grouped by kind; each service has its own page at `/admin/<id>`.

| Group | Services |
|---|---|
| Hosting | Vercel, Render (live vs latest main commit; **Deploy backend now** via `RENDER_DEPLOY_HOOK`) |
| Data | Neon (DB probe, size; usage with `NEON_API_KEY` + `NEON_PROJECT_ID`) |
| Auth | Privy (users, 30-day active), Google Cloud (Gmail OAuth) |
| AI | 0G Compute (healthy private models, calls in 7 days) |
| Gas and money | Solana relay (SOL balance, Solana Pay top-up + QR), Arc keeper (USDC gas, EIP-681 link + QR), Ownback fee account |
| Trading | Jupiter, xStocks, Kamino |
| Chains | Circle CCTP + Iris, Solana RPC, Arc RPC (provider host only), Arkiv (writer top-up) |
| Tooling | Cloudflare, GitHub |

Detail pages (`GET /api/admin/services/:id/details`):

| Service | Shows | Source |
|---|---|---|
| Render | Plan, region, deploy history (status, commit, trigger, duration), CPU, memory and HTTP requests over 24 h | Render API with `RENDER_API_KEY`; `RENDER_SERVICE_ID` is set by Render. Billing has no API: link out |
| Neon | Compute (CU-h of the free 100), awake hours, transfer, writes, quota reset; each compute's state, size and sleep setting; branches | Neon API with `NEON_API_KEY`. Daily history is a paid-plan API |
| Privy | Sign-ups, wallets, sign-ups per day, every user (email, wallets, signed up, last seen) | Privy users API with the app secret; last seen from our sessions |
| Gas | Sponsored transactions and SOL spent (per day, per user, every transaction with what it was and a Solscan link) | The relay's Solana history (`getSignaturesForAddress` + `getTransactions`): what it paid is its own balance drop. Users are matched by their Solana wallet signing; the kind (Buy, Sell, Move to Arc, Loan) comes from our tables when the DB is up |

## Layout

```
Overview      Users · receipts · buys · volume (today / 7d / 30d) · Ownback earnings · runway warnings
Architecture  The system diagram (docs/architecture.svg) with every node coloured by health; click a node → its card
Services      One card per service (below)
Money         Earnings (fee account), costs by service, net
Alerts        Thresholds and recent alerts (sent as web push to the admin)
```

## Service cards

Every card shows: **status** (live probe), **usage** (from our DB), **cost** (measured where possible, plan price otherwise), **balance and runway** (wallets), and two buttons: **Top up** (if it's a wallet) and **Open dashboard** (the provider's page).

| Service | What it does | Usage (source) | Cost (source) | Balance / top-up | Linked dashboard |
|---|---|---|---|---|---|
| **Solana relay** | Pays SOL gas and new token-account rent for every buy and sell | Txs signed, new token accounts opened (`buy_entries`, on-chain signatures) | SOL spent per day, from the relay's transaction fees and rent (Solana RPC) | SOL balance; runway = balance ÷ 7-day average spend. **Top up:** Solana Pay QR/link to the relay address | Solscan account page |
| **Arc keeper** | Mints "Move to Arc" withdrawals on Arc | Mints sent (`withdrawals`) | USDC gas per receipt (Arc RPC receipts) | USDC gas balance. **Top up:** EIP-681 link / QR (USDC on Arc) | Arc explorer address page |
| **Arkiv writer** | Writes the asset registry and buy proofs | Writes (`arkiv_key` on rows) | Gas per write | Balance. **Top up:** address + QR | Arkiv explorer |
| **0G compute** | Receipt reading and the AI jury (TEE models) | Calls per job and model, success rate, latency (`ai_runs`) | Calls × price per call (configured per model) | Ledger balance via the 0G broker. **Top up:** link (the 0G ledger deposit needs the owner key, which the server doesn't hold) | 0G console |
| **Jupiter** | Quotes, prices, swaps | Quotes / swaps per day, 429 rate (backend counters) | Free (lite API); our platform fee is income, not a cost | — | Jupiter portal (API keys / limits) |
| **Circle CCTP + Iris** | Moves USDC Arc → Solana and back | Bridges, attestation wait time (`buy_batches`, `withdrawals`) | Fee per transfer (from Iris `feeExecuted`) | — | Circle developer console |
| **Privy** | Google sign-in, wallets | Monthly active users (`sessions`) | Plan tier vs MAU | — | Privy dashboard |
| **Neon (Postgres)** | Database | Storage, compute hours (Neon API) | Plan + overage (Neon consumption API) | Billing link | Neon console |
| **Render (API)** | Backend server | Deployed commit (`/api/health`), uptime | Plan price | Billing link | Render dashboard |
| **Vercel (PWA + site)** | Frontend and marketing site | Deploy status | Plan price | Billing link | Vercel dashboard |
| **Share-price feed** | Gap figure on suggestions (display only) | Calls, failure rate | Free today (Yahoo); a keyed feed later (Pyth) | — | — |

## Money

- **Earnings:** the USDC balance of `OWNBACK_FEE_ACCOUNT` (Solana RPC), plus per-buy fee history. Each buy stores its Ownback fee in `buy_entries.fee_usd6` (the column exists; the buy flow needs to write it).
- **Costs:** relay SOL (at the SOL price), keeper gas, Arkiv gas, 0G calls, plus fixed plan prices per month.
- **Net and per-buy economics:** earnings minus variable cost per buy, so the fee level can be set from data.

## Alerts

Thresholds, editable on the desk:

| Alert | Default |
|---|---|
| Relay runway | under 7 days, or under 0.05 SOL |
| Keeper gas | under $0.50 |
| 0G ledger | under 50 calls left |
| Jupiter 429 rate | over 10% in an hour |
| Backend commit | behind the latest `main` for more than 30 min (the Render deploy split) |

Sent as web push to the admin (existing VAPID setup), at most once per alert per 6 hours.

## API (to add to backend/api-contract.md when built)

| Method | Path | Returns |
|---|---|---|
| GET | `/api/admin/overview` | KPIs, earnings, warnings |
| GET | `/api/admin/services` | One card per service: status, usage, cost, balance, runway, links |
| GET | `/api/admin/topup/:service` | Payment request (address, chain, token, suggested amount, Solana Pay / EIP-681 URI) |
| PUT | `/api/admin/alerts` | Alert thresholds |

New env: `ADMIN_USER_IDS`. The fee account and service addresses are already in env.

## Build phases

1. **Wallets and money:** relay, keeper, Arkiv and fee-account balances, runway, top-up QR and links, earnings. Highest value, since the relay balance is the first thing that runs out.
2. **Usage:** counts from our own tables (`ai_runs`, `buy_entries`, `buy_batches`, `withdrawals`, `sessions`) and backend counters for Jupiter calls.
3. **Hosted services:** Neon and Render usage through their APIs (needs read-only API keys, created by a human), with plan prices as config.
4. **Architecture view and alerts.**
