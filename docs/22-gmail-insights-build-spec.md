# 22 · Gmail, Insights, AI credit and agents: build spec

Status, 25 Dec 2026: **steps 0 to 3 are built and tested with a made-up Google and 0G; nothing has run against the real ones yet.** Steps 4 (MCP) and 5 (x402) are not built. Replaces the "forwarding first" order, the $4 pass and the prices in [21](21-email-insights-agents-plan.html); its wireframes and approval diagram still apply. Console steps and manual tests are in [23](23-console-setup-and-manual-tests.md).

## 1. Decisions

**You decided (recorded in docs/03 as D51 to D53)**

- Gmail Connect is for the public. There is no forwarding address.
- Emails are never kept. The facts in them are.
- $4 is a one-time payment, not a subscription. It buys analysis credit. People can top up, or pay only for what they need now, in crypto. No new treasury wallet.

**Open questions, answered (build defaults; say so if you disagree)**

| # | Question | Answer |
|---|---|---|
| A1 | What does $4 buy? | Credit. 10% ($0.40) is Ownback's fee and $3.60 pays for AI at its measured cost. It never expires |
| A2 | How is cost capped? | Each job shows an estimate and a maximum. The maximum is set aside first, the real cost is charged, and the rest goes back. A job that doesn't fit doesn't start |
| A3 | What is "pay for what I need now"? | The same payment for a smaller amount: the shortfall plus the fee, rounded up to a cent, at least $0.10. Change stays as credit |
| A4 | Where does the money go? | Straight from the user's Arc wallet to **one EVM wallet you already own**. Credit is a number in our database, so there is no pooled wallet and no contract |
| A5 | Can only the fee go to that wallet? | No. Ownback pays the 0G bill, so the whole payment must reach Ownback. You top up 0G from it |
| A6 | Free use? | $0.05 of credit once per Google account. Finding and listing invoices is always free because it uses no AI |
| A7 | Do failed reads cost? | No. Ownback absorbs them, inside a daily limit |
| A8 | Can credit be refunded? | Unused credit, by email, sent by you from the same wallet. It can't be withdrawn or transferred in the app. Have a lawyer check this wording |
| A9 | Zero-knowledge proofs? | Not in this build. The AI must read an invoice to understand it. Private (TEE) 0G models plus no stored email is the design |
| A10 | New smart contract? | None. A plain USDC transfer is enough, and a contract would add audit risk |
| A11 | Can a connected AI move money? | No. It can read and propose. The user approves and signs in Ownback |
| A12 | Can Claude or ChatGPT see facts from Gmail? | Only after a separate switch, off by default. Google limits where Gmail-derived data goes, so this is also declared in the Google review |
| A13 | Loans | No code in `lib/lend` may read Gmail tables. Google bans using this data for lending |
| A14 | Phone apps | They show credit and results, and connect Gmail. Paying is web-only until Apple's and Google's billing rules are checked |
| A15 | Cancelling a jar | Releases the whole company jar's unspent amount. Receipts stay saved and nothing moves on-chain |
| A16 | x402 | Sells one public lookup ("who is behind this product") for $0.01 in USDC on Base, paid to the same EVM address. No personal data |

**Only you can supply:** the treasury address (A4). It must be a normal wallet, not a smart wallet, because the same address receives on Arc and Base. Don't use the keeper, relay, deployer or rewards payout key.

## 2. What we keep from an invoice

Your list was time, sender, details, products and amount. The additions are in bold.

| Group | Kept |
|---|---|
| Sender | Shop name, sender domain, **legal seller name**, **whether Gmail says the sender is genuine (DKIM/DMARC)** |
| Document | **Type: invoice, receipt, order, refund, bill, renewal**; **invoice number, order number**; **had a PDF or image** |
| Dates | Email time, purchase date, **due date, billing period, next renewal, trial end, return-by, delivery date** |
| Money | Total, currency, USD value, **exchange rate and its date, subtotal, tax, shipping, discount, tip, refunded amount** |
| Tax | **Tax type and rate, seller's tax ID (GSTIN or VAT)** |
| Products (each) | Name, **brand, model, category, quantity, unit price, line total** |
| Payment | **Method only (card, UPI, wallet, cash) and paid / due / refunded** |
| Subscription | **Yes/no, how often, amount per cycle** |
| Links | **Refund ↔ purchase, duplicate ↔ original, Gmail message ID** (for "Open in Gmail") |
| Quality | **Confidence, which fields were unclear, model and prompt version, user corrections** |

**Never kept:** subject, body, snippet, attachments, the user's delivery address, phone number, card digits, other people's names, links with tokens in them. Medicine, health and adult items are saved as "Private item" with the amount only.

## 3. Flow

```
Connect Gmail ─► choose how far back ─► FIND (free, no AI) ─► list by shop and date
                                                                │ pick one, some, a week, a month, a year or all
                                          quote: "about $0.02, never more than $0.10"
                                          │ enough credit                 │ not enough
                                          ▼                               ▼
                                        READ (0G, private)      pay the difference or $4, sign once
                                          ▼
              Insights: spend, categories, shops, products, renewals, returns, refunds
                                          ▼
                    Explain (AI, quoted) · Fill my jars (jury, quoted) ─► existing Confirm and Buy screens
```

- **Find.** Gmail search for `category:purchases` plus invoice, receipt, order and refund words, in the chosen window. Reads headers only (sender, subject, date, Gmail's sender check, Gmail's own category, and whether it went to a mailing list). Resumable, and backs off when Google limits it (6,000 units a minute per person; a header read is 20, a full read 60).
- **Filtered out.** A loose word isn't enough: news headlines say "bill" and "refund" too. Mail sent to a list must name a purchase clearly ("Your receipt from…", "Order confirmed", an invoice number) or it is set aside as `newsletter`; trades and account statements are set aside as `finance`. Nothing disappears quietly: these rows are `read_state = 'ignored'` with a `check_reason` (`newsletter`, `finance`, `removed`, `hidden_sender`, `not_invoice`), show under "Filtered out", and are never opened or charged for. Hiding a sender (domain and name together, because shops share mail services) applies to later fetches; restoring one trusts that sender (`kept`). Forgetting a row wipes it and clears the reason.
- **Read.** Fetch one message into memory, strip HTML, scripts and hidden text. Shop-provided order data (schema.org) is used first and costs nothing. Otherwise the private 0G model reads it. PDF text is extracted; image attachments go to the vision model; scanned PDFs are marked "Snap this one".
- **Show amounts.** Optional, off until the user presses it (remembered on that device). Opens each unread row once in memory, takes the shop's own order data or a clearly labelled printed total, and stores only amount and currency. No AI, no charge, 40 emails a call. Two different totals, or none, means no amount. Read later replaces it.
- **Fill jars from many.** Up to 20 read invoices at once from the screen. Every product on an invoice counts: up to 10 products go to the jury together, more in further groups, at most 3 groups an invoice, and the quote covers them all. The share is split across products by line price, then across the companies behind each. Nothing goes into a jar until the user confirms on `/receipts/review`, which adds up what each jar gets and saves every ticked purchase with one approval. Unsure matches start unticked.
- **Counted once.** Spending adds read invoices and hand-added purchases. A hand-added purchase with the same date, currency and total as another, and the same shop or the same goods, is a copy: it is listed, marked, and left out of totals until the user removes it or says it was two purchases.
- **Shop names and logos.** `backend/src/shared/brands.ts` lists the brands, their domains and other names; `scripts/brand-logos.mjs` makes the logo files. No logo found: the kind of spending is drawn instead. Nothing is fetched from a logo service, so no shop name leaves Ownback.
- **Trust check.** The total, currency and date must appear in the source text, or the row is marked "Check this". Email text is data: the model has no tools, must return the fixed JSON shape, and anything else is dropped.
- **New mail.** Only when the user presses **Fetch new invoices** (user, 25 Dec). The last run and a history of runs are shown. Nothing checks the mailbox by itself.

## 4. Data (migration `0013_gmail_insights.sql`)

The migration is the truth; the list below was the plan. Differences: fetches are rows in `gmail_runs` instead of columns on `gmail_connections`, there is no automatic reading, and the `agent_*` tables wait for step 4. Image attachments are marked "only a picture" instead of being read: snap those.

- `gmail_connections`: add `kms_key_version`, `history_id`, `window_from`, `page_token`, `next_sync_at`, `lease_until`, `last_error`, `auto_read`, `auto_read_cap_usd6`. `refresh_token_enc` already exists.
- `gmail_messages`: add `sent_at`, `sender_name`, `sender_ok`, `doc_type`, `category`, `pay_status`, `renews_on`, `return_by`, `confidence`, `read_state` (`found, queued, reading, read, check, failed, ignored`), `related_message_id`, `read_at`, and `facts jsonb` for the rest of section 2. Indexes on `(user_id, sent_on)` and `(user_id, read_state)`.
- `ai_accounts(user_id PK, balance_usd6, reserved_usd6)` with `CHECK (reserved_usd6 >= 0 AND balance_usd6 >= reserved_usd6)`.
- `ai_ledger(id, user_id, kind, usd6, ref, created_at)`, append-only, `UNIQUE (kind, ref)`; kinds `grant, topup, fee, charge, refund`.
- `ai_payments(tx_hash PK, user_id, chain, usd6, block, created_at)`. The primary key is what stops one payment counting twice.
- `ai_jobs(id, user_id, kind, scope, state, est_usd6, max_usd6, spent_usd6, done, total, lease_until)`; kinds `read, explain, match`.
- `ai_grants(google_sub_hmac PK)`: keyed hash so deleting an account doesn't earn a second free grant. Named in the privacy policy.
- `ai_runs`: add `user_id`, `job_id`, `tokens_in`, `tokens_out`, `cost_usd6`. Log runs without a purchase too.
- `insight_notes(id, user_id, scope, body, created_at)`: saved AI explanations.
- `agent_clients`, `agent_codes`, `agent_tokens` (hashes only), `agent_proposals(id, user_id, client_id, kind, payload, state, expires_at)`.

Everything has `ON DELETE CASCADE` from `users` except `ai_grants`, and payment rows, which keep the hash and amount with the user cleared. Disconnecting Gmail revokes the token at Google, deletes it here, and asks whether to keep or delete the facts.

## 5. Money rules

- One transaction with a row lock: check credit, reserve the maximum, start. Finish charges the real cost and releases the rest. A crashed job is released when its lease ends.
- Cost = tokens reported by 0G × that provider's live USD price, rounded up to one micro-dollar. Never above the reserved amount, whatever 0G reports.
- Payment: `usdc.transfer(treasury, amount)` on Arc, signed by the user. The API reads the receipt itself and credits only a successful USDC transfer **from this user's wallet to the treasury**, using the on-chain amount. The hash can be sent again safely if the phone dies mid-way.
- The web app checks the call against a pinned treasury address before signing, using `isArcSendCalls` in `frontend/lib/arc-guard.ts`.
- The server refuses to start payments if the treasury equals any keeper, relay, deployer, vault or rewards address it knows.

**Measured inputs (0G live prices, 25 Dec 2026), assumed token counts:**

| Job | Model | Estimated cost | $3.60 covers |
|---|---|---|---|
| Read one invoice | 0GM-1.0-35B-A3B, private, $0.08 in / $0.48 out per million | $0.0004 | about 8,300 |
| Explain a period | same | $0.0009 | about 3,900 |
| Match one new product to companies (3 jurors) | all three private models | $0.024 | about 147 |

The first plan assumed glm-5.3 at $1.40 / $4.40. The 0GM model is about ten times cheaper, but it must first pass the accuracy gate in section 9; if it fails, invoices cost about $0.006.

**What this means for income:** at cost plus 10%, a $4 payment earns $0.40. This covers the feature; it isn't a business by itself. Income still comes from the buy fee (D44).

## 6. API

All under `/api`, with the existing session, CSRF and idempotency helpers.

| Route | Does |
|---|---|
| `POST /gmail/connect` | Google URL with PKCE and a sealed 10-minute `state` tied to the user |
| `GET /gmail/callback` | Links nothing. Sends the browser to `/gmail/finish` |
| `POST /gmail/finish` | Signed-in user sends `code` and `state`; user must match. Checks the granted scope, stores the token through KMS |
| `POST /gmail/scan`, `GET /gmail/state`, `DELETE /gmail` | Start or resume finding, progress, disconnect |
| `GET /gmail/invoices`, `PATCH /gmail/invoices/:id` | Filtered list with paging; correct or ignore a row |
| `POST /ai/quote` | Scope → count, estimate, maximum, credit, shortfall |
| `POST /ai/jobs`, `GET /ai/jobs/:id`, `DELETE /ai/jobs/:id` | Start (with a quote ID), progress, stop after the current item |
| `GET /ai/credit`, `POST /ai/credit/topup`, `POST /ai/credit/topup/confirm` | Balance and history; call to sign; verify hash and credit |
| `POST /gmail/amounts` | Printed totals of unread invoices |
| `GET /purchases/pending` | Every purchase waiting for an OK |
| `GET /insights` | Period, compare, category, shop, product, currency. Plain SQL, no AI, always free |
| `GET/POST /agent/proposals…`, `GET/DELETE /agent/clients…` | Review, approve, reject; list and disconnect AIs |
| `/mcp`, `/oauth/*`, `/.well-known/oauth-*` | MCP server and its sign-in |
| `GET /x402/brand?q=` | Paid public lookup |

The connect flow finishes inside the signed-in app on purpose. If the callback linked the account by itself, an attacker could get someone else's Gmail attached to the attacker's Ownback account.

## 7. Screens (web and phone app)

1. **Add a purchase** is a window over any screen: photo or upload, voice, typing, and one Gmail line. `frontend/lib/gmail-line.ts` holds the words for every connection state, also used in Settings and Spending. Connecting: what we read, what we keep, what we never keep, then Google.
2. **Finding:** how far back, live count, can leave the page.
3. **Purchases → From Gmail:** (tabs: Purchases, From Gmail, Spending) grouped by shop or date, select one, many or a period, "Read" bar with the price.
*Built so far on the phone app: connect, fetch, last run and history. Reading, insights and credit open on the web.*

4. **Invoice detail:** every fact, unclear fields to confirm, Open in Gmail, Fill my jars, Delete.
5. **Spending:** total against last period, spend over time, categories, shops, products, **renewals coming up, return windows closing, refunds still owed**, tax total, CSV export. Works by week, month, year, all or custom.
6. **Explain:** the AI's answer with the rows it used.
7. **Fill my jars:** companies behind the selection and amounts, then the review screen for many or the existing Confirm screen for one.
8. **AI credit:** balance, what it covers, $4 / $1 / $10 / other, history, refund note.
9. **Settings → Connected AIs:** connect guide per app, what each can see, last used, disconnect.
10. **Approve:** what the AI proposed, amounts, fees, expiry; Approve goes to the normal signing screen.

Every screen has empty, loading, error, offline and no-credit states, works by keyboard and screen reader, and charts have a table view.

## 8. Agents

- **MCP tools:** `get_insights`, `list_invoices`, `get_portfolio`, `get_jars`, `quote_analysis`, `propose_analysis`, `propose_jar_fill`, `propose_buy`. Nothing executes, and no wallet key, token or session is ever returned.
- **Sign-in:** OAuth 2.1 with PKCE, exact redirect match, 15-minute access tokens, rotating refresh tokens stored as hashes, tokens valid only for this server. Scopes `insights`, `portfolio`, `propose`, and `gmail_facts` (off by default).
- **Proposals** expire after 30 minutes, are re-priced when opened, can be approved once, and link to a signed-in page. Text from the AI is shown as text, never as a button or link.
- **x402:** official `@x402/hono` with Coinbase's facilitator on Base. Ownback only holds a receiving address, so there is no new key that can spend.

## 9. Build order (one build, one branch, separate flags)

| Step | Work | Flag | Must pass before the next step |
|---|---|---|---|
| 0 | Jar safety: ownership check, real cancel, row locks (see below) | none | Two tabs can't spend one jar; user B can't touch user A's receipt |
| 1 | Migration, AI cost logging, credit ledger, payments | `AI_CREDIT_ENABLED` | Ledger tests, replay test, small real payment |
| 2 | Gmail connect, KMS, find, read, disconnect | `GMAIL_ENABLED` | Accuracy gate, privacy scan |
| 3 | Invoices, Insights, Explain, Fill jars, credit screens; web then phone app | same | Browser tests at 390 and 1280 px, light and dark |
| 4 | MCP server, connected AIs, approvals | `MCP_ENABLED` | Token and permission tests |
| 5 | x402 lookup | `X402_ENABLED` | Unpaid gets 402, paid once gets one answer |
| 6 | Privacy, terms, home page, help page, docs 03/06, API contract, env examples | none | Text matches the behaviour |

Google approval runs beside this. The review video needs steps 2 and 3 working.

**Step 0 bugs found in the current code**

- `POST /purchases/:id/confirm/submitted` (`backend/src/routes/purchases.ts`) updates `allocations` by purchase ID **without checking the owner**. Someone who knew another person's purchase ID could change their jar amounts. IDs are random, so it is hard to exploit, but it must be fixed first.
- The same call can be repeated on a saved purchase, which would undo a jar cancel. It must work only from `confirming`.
- `POST /jars/:assetId/cancel` returns a mock action and cancels nothing.

**New packages:** `@modelcontextprotocol/server`, `@x402/hono` with `core` and `evm`, and a PDF text reader. Google and KMS are called with plain `fetch`. Everything else reuses what exists: `seal`/`unseal`, `withIdempotency`, the rewards worker's lease pattern, `arcTransferCall`, `sentInLogs`, `chatJson`.

## 10. Automated tests

- **Accuracy gate:** 60 made-up or consented invoices (India, US, EU; HTML, PDF, image; refunds, subscriptions, non-invoices). Total and currency right on at least 95%, no wrong total shown without "Check this".
- **Ledger:** 50 parallel jobs never overspend; crash, retry and cancel release money; the ledger always adds up to the balance; charge never exceeds the quoted maximum.
- **Payments:** wrong sender, wrong recipient, wrong token, failed transaction, reused hash, two servers at once.
- **Gmail:** wrong user's `state`, expired state, missing scope, revoked token, rate limit, interrupted scan, duplicate mail. A fake Google server; no real mailbox in CI.
- **Privacy:** a marker string placed in an email body never appears in the database, logs, errors or MCP output. `lib/lend` doesn't import Gmail code.
- **Hostile email:** "ignore your instructions", hidden text, fake totals, links, oversized HTML.
- **MCP:** another user's data, wrong audience, reused code, expired or revoked token, scope missing, approving twice.
- **Screens:** Playwright for connect, select, quote, pay, read, insights, approve and disconnect, with the network mocked.
- The existing 290 backend tests and all typechecks stay green (all passed on 25 Dec 2026).

## 11. Risks that code can't remove

1. **Google may say no.** Its allowed list covers reporting or monitoring services that improve the email experience and names travel, flight and package tracking. It doesn't name expense apps. Renewals, returns, refunds and order tracking make Ownback fit better, so they are in this build, not later.
2. **100 people until approved.** An unapproved public app shows a warning and is limited to 100 new users for the project's whole life. Use a separate test project so the real one isn't used up.
3. **Yearly security assessment** by an outside lab. Google doesn't publish a price.
4. **Email text passes through our server's memory** on its way to 0G. Say "we don't keep your emails", never "we can't see them".
5. **AI-tool rules are changing.** From 1 Feb 2027 Google requires outside AI agents that call Workspace data to use Google's own servers. Our MCP serves Ownback's saved facts and never calls Gmail for an agent, but whether Google sees it that way is unconfirmed, hence A12.

## Sources

Google: [restricted scope verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification), [Workspace data policy](https://developers.google.com/workspace/workspace-api-user-data-developer-policy), [app audience](https://support.google.com/cloud/answer/15549945), [security assessment](https://support.google.com/cloud/answer/13465431), [Gmail quota](https://developers.google.com/workspace/gmail/api/reference/quota). 0G: live `router-api.0g.ai/v1/providers`. Labs: [App Defense Alliance](https://www.appdefensealliance.org/certification/authorized-labs).
