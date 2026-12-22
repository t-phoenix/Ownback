# Screens and routes

There is one row per wireframe board, all 36. Wireframes match [docs/03](../docs/03-decisions-and-open-questions.md) as of 6 Nov evening (ready minimum, fees everywhere, Q3 deposits, signed buys only). When building a screen, open it in [ownback-wireframes.html](../ownback-wireframes.html#Home) next to this table (each screen has an anchor, e.g. `#Confirm`). State boards (in *italics*) aren't routes; they list the states the named route must render.

Phone tab bar (D34): **Home `/` · Holdings `/holdings` · + Add `/add` · Receipts `/receipts` · Jars `/jars`**. Phone headers: Home → Markets · Activity · Settings; Holdings → Jars · Markets · Activity; Receipts and Jars → Activity. Laptop sidebar: Home · Holdings · Receipts · Jars · **Markets** (M) · Settings · Activity.

## A · Onboarding

| Board | Route | Data (API) | Links / actions | States |
|---|---|---|---|---|
| Shared link (web) | `/r/[code]` (public, SSR, OG tags) | Server: owner's display name, card image, company count | "Start owning what you buy" → `/signin` (sets `ob_ref`) | Unknown code → plain landing with no inviter |
| Sign in | `/signin` | `POST /api/auth/privy` | "Continue with Google" → Privy (smart wallet + Solana) → session → `/onboarding/rules`; "Use a seed phrase" → `/signin/seed`; Terms · Risks links | Loading on the button; `AUTH_INVALID`; `GEO_BLOCKED` |
| Seed phrase | `/signin/seed` | `GET /api/auth/seed/nonce`, `POST /api/auth/seed` | Tabs Create new / Import mine; "Tap to reveal"; checkbox "I wrote them down"; Continue → set PIN → `/onboarding/rules` | Invalid words; wrong word count; PIN mismatch |
| Set your rules | `/onboarding/rules` | `GET/PUT /api/rules` | Slider 2–10% with live example "$955 iPhone → $47.75 into Apple"; Jar capacity $5 (ready-to-buy helper, never a limit, D32); Max fees 5%; fallback chips; "Add $20 to start" → `/funds` | Saving |
| Home, first time | `/` when the user has no receipts | `GET /api/home` | Balance card → `/holdings`; "Add a purchase" → `/add` | — |

## A2 · Add funds

| Board | Route | Data | Links / actions | States |
|---|---|---|---|---|
| Add funds | sheet over any screen (`navigate("/funds")` opens it; the old URL opens it over Home) | `GET /api/deposits/address?chain=`; Arc polls `GET /api/deposits/watch` every 5 s, Solana polls `GET /api/wallet/assets` every 10 s | Network: **Arc (default)** · Solana. Only networks the server reads are offered; Base, Ethereum and Arbitrum come back with auto-add (Q3). QR, address, Copy, "send only USDC on this network", live arrival line | Loading, new wallet, arrived |
| Loans (D49) | `/loans` | `GET /api/loans?all=1`, `GET /api/loans/markets`, `GET /api/loans/history` | Sidebar (key L, only when `me.loans`), Holdings → See all. Totals, one card per open loan (owed, locked stock, rate, sell-off price, meter, each stock, Repay · Borrow more · Add stock · Take back), what you can borrow against per lender, several stocks together, full history | No loans; nothing to borrow against; a lender down; lenders not answering |
| Borrow (D49) | `/borrow?asset=<id>[,<id>…]` (`&venue=` picks the lender, `?loan=<id>` borrows more on that loan) | `GET /api/loans/markets`, `POST /api/loans/ops` (`open` · `borrow`), `POST /api/loans/ops/:id/submit` (repeats while `status: next`) | Lender (Lowest rate), stock to lock (Kamino: tick several, each with its amount), borrow slider with health band, sell-off price or drop, monthly interest, setup fee, "You get", how many signatures; At risk needs a tick; done → `/loans/[id]` | Lender paused, over limit, below minimum, nothing held, stopped half way (Open the loan) |
| Loan (D49) | `/loans/[loanId]` (`?do=repay\|add\|withdraw\|close` opens that sheet) | `GET /api/loans/:id`, `POST /api/loans/ops` (`borrow` · `repay` · `add` · `withdraw` · `close`) | Owed (borrowed + interest), rate, LTV meter (max and liquidation markers), collateral list, liquidation price or drop; sheets for each action; history with explorer links | Not enough USDC to repay (Add funds), withdraw over limit, closed |
| Send (D48) | `/send`, `/send?asset=<id>` (from a holding's Send button: only that asset, "Send something else" shows the rest) | `GET /api/wallet/assets`, `POST /api/wallet/send`, `POST /api/wallet/send/:id/submit` | Pick USDC on Arc / USDC on Solana / a held token; To address; Amount + Max; Arc calls decoded by `isArcSendCalls` before signing; done → explorer link | — |
| Delete wallet (D48) | `/wallet/delete` | `GET /api/wallet/assets`, `POST /api/wallet/close`, `DELETE /api/account` | Balances left; Arc and Solana addresses (only where money is left); "Send everything" (repeats while `solana.more`); "Hold to delete my account" → `/signin` | — |
| Deposit on its way | `/funds/[depositId]` | poll `GET /api/deposits/watch` | Step list seen → confirmed → added → ready; "View on Basescan"; approval sheet when `needs_approval` (Q3) | FundStates 2, 7 |
| Funds added | `/funds/[depositId]` when `added` | same | "Add your first purchase" → `/add`; "Go home" → `/` | FundStates 3 |
| *Add funds: every state* | — | — | — | 8 states; copy in [copy-and-errors.md](copy-and-errors.md#add-funds) |

## B · Dashboard

| Board | Route | Data | Links | States |
|---|---|---|---|---|
| Home | `/` | `GET /api/home` (refetch 60 s, and after any deposit, confirm or buy) | Bell → `/activity`; balance → `/holdings`; rewards cards (`GET /api/rewards`, only when `me.rewards`) → `/rewards`; top holding → `/holdings/[assetId]`; USDC row → `/settings/wallet`; "See all 11" → `/holdings`; receipt row → `/receipts/[id]`; "All" → `/receipts`; Next buy → `/jars` | GlobalStates 1–5 |
| Holdings | `/holdings?type=&chain=` | `GET /api/holdings` | Wallet → `/settings/wallet`; USDC free → `/settings/wallet`; USDC in jars → `/jars`; any row → `/holdings/[assetId]` | Empty: crypto section text; GlobalStates |
| Holding | `/holdings/[assetId]` | `GET /api/holdings/:assetId` | Each buy → `/buy/[batchId]`; share buttons; "Hide amounts" toggle (default on); proof steps open explorers in a new tab; "Open in wallet" (Phantom deep link) | Proof step "pending" while the Arkiv write is queued |
| Activity | `/activity` | `GET /api/activity` | Each item's `link` (buy done → `/buy/[batchId]`, matched → `/receipts/[id]`, needs review → `/receipts/[id]`, jar ready → `/jars`, fallback → `/receipts/[id]`, limit → `/settings`) | Empty |
| *App-wide states* | all tabs | — | — | 7 states ([docs/04 §10](../docs/04-state-machines.md#10--app-wide-ui-only-globalstates)) |

## C · Add a purchase

| Board | Route | Data | Links / actions | States |
|---|---|---|---|---|
| Add a purchase | `/add` | `GET /api/gmail/state` | Gmail card (see GmailStates) → `/add/gmail`; Snap/upload → camera/file → `POST /api/purchases` → `/add/[id]/reading`; Say it → record → same; Type it → `/add/type` (the Fix the match form, D14) | Offline: the photo queues |
| *Gmail card: every state* | top card on `/add` | `GET /api/gmail/state`, `POST /api/gmail/connect`, `POST /api/gmail/scan` | Connect Gmail / Allow read access → OAuth; Review N invoices → `/add/gmail`; Check now; Reconnect | 6 states |
| Invoices in Gmail | `/add/gmail` | `GET /api/gmail/invoices` | Filter chips New / Already added / Not a product; select rows; footer totals (Selected, Your 5%, Rate); "Match 3 invoices" → `POST /api/gmail/invoices/match` → first purchase's reading, then the next | Added and non-product rows not selectable |
| Reading | `/add/[id]/reading` | poll `GET /api/purchases/:id` every 700 ms | Auto-advance: `ready` → `/add/[id]`; `not_listed` → `/add/[id]/not-listed`; `read_failed` → `/add/error` | Steps tick in order; request ID shown when known |
| Confirm | `/add/[id]` | `GET /api/purchases/:id`; `PUT …/assets` (tick boxes). Shows Apple $33.43 etc. as matched (no per-company overflow) and the fee line ("Network fee $0.00 · we cover it") | Edit split → `/add/[id]/split`; "Confirm $47.75 across 6" → `POST …/confirm` → sign → `POST …/confirm/submitted` → `/add/[id]/saved`; "Only Apple" → `PUT …/split {makerOnly}`; "Wrong product? Fix it" → `/add/[id]/fix`; "Why these companies?" expands sources + request ID | ConfirmStates |
| *Confirm: every state* | on `/add/[id]` | — | Not enough → "Add $12.35" → `/funds` or "Save $35.40" → confirm with `amountUsd6`; Over limit → `/add/[id]/limit` | 6 states |
| Edit split | `/add/[id]/split` | `PUT /api/purchases/:id/split` | 3 sliders summing to 100; presets 70/20/10 · Maker only · 50/30/20; "Use for all future purchases" → also `PUT /api/rules`; Save → back | Sum ≠ 100 disables Save |
| Fix the match | `/add/[id]/fix`, `/add/type` | `GET /api/makers/search?q=`, `PUT …/match` or `POST /api/purchases` (typed) | Pick a row → back to Confirm; "It's a private or local brand" → `/add/[id]/not-listed` | Search empty |
| Brand not listed | `/add/[id]/not-listed` | `PUT …/fallback` | Info note about suppliers (not an option); choose fallback or skip; "Put $0.13 into S&P 500" → confirm flow → saved; "Wrong brand? Fix it" → fix | Skip → `/` with a toast |
| Limit reached | `/add/[id]/limit` | from `LIMIT_REACHED` details | "Save $5.00 now, rest next month" → confirm with `amountUsd6` → saved; "Raise limit to $100" → `/settings` (limit sheet); "Skip this purchase" → `/` | — |
| Couldn't read | `/add/error` | — | Retake → `/add` (camera); Type it instead → `/add/type` | — |
| Saved | `/add/[id]/saved` | `GET /api/purchases/:id` | "Add another purchase" → `/add`; "Go home" → `/` | Copy changes if `restPendingUsd6 > 0` |

## D · Buying

| Board | Route | Data | Links | States |
|---|---|---|---|---|
| Jars | `/jars` | `GET /api/jars` | Ready jars: "Tap to buy" (Q7); filling jars: "Buy now anyway" → `/buy/review?include=all` with the fee preview; "Review and buy" → `/buy/review`; cancel a jar (long-press menu) → signable | Ready waiting for you, fees_high, paused, `no_venue` |
| Buy review | `/buy/review` | `GET /api/buys/review` (refetch every 30 s, countdown) | Each row: venue, price now, reference check, qty, max price (+1%), **fees in $ and %**; footer: total, fees vs "your limit 5%". "Buy now · $43.63" → sign the BuyApproval (typed data) → `POST /api/buys` → `/buy/[batchId]`. Rows over the fee cap are unselected with "Fees too high (9.4%)" | BuyStates 2, 3, 8, fees_high |
| Buying | `/buy/[batchId]` | poll `GET /api/buys/:batchId` every 2 s | Leave any time; when done → same route shows Done | BuyStates 4–7 |
| Buy done | `/buy/[batchId]` when `done*` | same | Rows → `/holdings/[assetId]`; "Share what I own" → `/holdings/[first]#share` | `done_partial` shows "still filling" + returned rows |
| *Buying: every state* | on the routes above | — | — | 8 states |

## D2 · Markets (D34–D38 · [docs/12-markets.md](../docs/12-markets.md) · [markets-wireframes.html](../markets-wireframes.html))

| Board | Route | Data | Links / actions | States |
|---|---|---|---|---|
| Markets list | `/markets` (phone: pushed, back to Home) | `GET /api/markets`; visible rows poll `GET /api/markets/prices` every 15 s | Search (`/`), chips All · Yours · Starred · Stocks · Index funds · Commodities, sort; row → `/markets/[assetId]`. Laptop: table + preview panel (Buy/Sell/Open). Browse shows assets with a live price; search finds all | Skeleton, stale price (muted + age), no match, offline, error |
| Asset | `/markets/[assetId]` (`?trade=buy\|sell` opens the panel) | `GET /api/markets/:id`, price poll 10 s, `GET /api/markets/:id/candles?range=` | Chart ranges 1D–All, line/candles; position → `/holdings/[assetId]`; trades → `/buy/[id]`, `/sell/[id]`; Buy/Sell sheet (phone) or inline panel (laptop) | Not listed, not tradable (no route / relay off), chart unavailable, not enough history, section error |
| Buy / Sell | panel on the asset page | `POST /api/markets/buy/review` (re-quote 15 s), `POST /api/buys`, D33 Arc sheet; `GET /api/sells/review?usd6\|pct\|qty`, `POST /api/sells` (`source: market`) | Done → `/buy/[batchId]` / `/sell/[sellId]` (market wording, "Back to {asset}") | Inline errors: min $0.10, over free, fees over limit, no route, cancelled, price moved |

`/sell/review/[assetId]` opens the asset page with the Sell panel when Markets is on. Holding detail: "Buy more" / "Sell" → `/markets/[assetId]?trade=…`.

## E · Receipts

| Board | Route | Data | Links | States |
|---|---|---|---|---|
| Receipts | `/receipts?filter=` | `GET /api/receipts` (infinite) | Rows → `/receipts/[id]`; "See 18 more" loads the next page | Empty; filter Needs review shows a count |
| Receipt detail | `/receipts/[id]` | `GET /api/receipts/:id` | "Where it went" rows → `/holdings/[assetId]`; proof links; "Report wrong match" → `/add/[id]/fix`; "Delete receipt data" → confirm sheet → `DELETE` | Deleted: fields replaced by "Deleted by you" |

## F · Settings

| Board | Route | Data | Links | States |
|---|---|---|---|---|
| Settings | `/settings` | `GET /api/me`, `GET/PUT /api/rules` | Sliders that save on release: purchase rate 2–10%, jar capacity $1–$50 (D32), max fees 0.5–10%. Fallback tiles with asset icons (no token yet = "Soon", disabled). Theme: match device · Light · Dark · Green. Vibration (phones). Add funds, Send, Download my data, Delete wallet. How Ownback works, Risks, Privacy, Terms open in a new tab. Sign out | — |
| Wallets and sign-in | `/settings/wallet` | `GET /api/wallet` | Add funds → `/funds`; Withdraw → `/settings/wallet/withdraw`; Copy addresses; Open in a Solana wallet; seed users see only "Reveal seed phrase" (PIN) under sign-in; backup sign-in "Coming soon" | — |
| Withdraw | `/settings/wallet/withdraw` | `POST /api/withdraw`, poll `GET /api/withdraw/:id` | 25% / 50% / All; chain chips; "Withdraw $35.40" → sign → "Sent $35.40 to your wallet on Base" → `/settings/wallet` | approve → sending → sent; failed |

## H · Rewards (docs/20, shown when `me.rewards`)

| Board | Route | Data | Links | States |
|---|---|---|---|---|
| Rewards | `/rewards` | `GET /api/rewards`, `POST /api/rewards/refresh` on open, `GET /api/rewards/history`, `GET /api/rewards/leaderboard` | Sidebar, gift icon on phone Home, Settings. Redeem sheet, Claim, Connect X, post steps, invite link, leaderboard sheet (100) | Skeleton; error with Try again; paused, full, ended, soon; hold below, waiting, checking again; blocked; redeeming closed |
| Invite link | `/r/CODE` | none | Remembers the code on this device, then Home or Sign in | |
| Admin · Rewards | `/admin/rewards`, `/campaigns`, `/review`, `/people`, `/settings` | `/api/admin/rewards*` | Pool and warnings, reconcile, campaign form with pause and hide, approvals, one person's full history | Not found for everyone else |

## Static pages (linked from Sign in and Settings)

`/terms`, `/risks` (token issuers, no advice, not for US persons), and `/how-it-works`. These need copy, not design, so use plain text pages.
