# Copy and errors

Every message a user can see, taken word for word from the wireframes where they have it. This becomes `apps/web/lib/copy.ts`. Variables are in `{braces}`. **It freezes Fri 12:00.**

Voice (from the brand kit):
- Plain-spoken, like a friend who knows money.
- Specific: real numbers, real company names.
- Honest about risk, in one line.

Use company names first and tickers second.

## Banned words

These never appear in the UI: guaranteed, returns, profit, moon, token\*, bridge\*, CCTP\*, "invest smarter", "wealth journey".

\* Allowed only inside proof trail rows and explorer labels, where they name the real thing ("CCTP", "Arc tx").

## Error codes → copy

The UI never shows the code itself.

| Code | Where | Copy | Buttons |
|---|---|---|---|
| `UNAUTHENTICATED` | any | (no message) → Sign in, then back | — |
| `AUTH_INVALID` | Sign in | "That didn't work. Try signing in again." | Try again |
| `GEO_BLOCKED` | Sign in | "Ownback isn't available in the US. The shares we buy aren't offered to US persons." | — |
| `VALIDATION` | forms | Field-level: "Pick between 2% and 10%." / "Enter an amount above $0." | — |
| `RATE_LIMITED` | any | "Slow down a moment, then try again." | Try again |
| `UPLOAD_TOO_LARGE` | Add | "That file is too big. Try a screenshot instead." | — |
| `UNSUPPORTED_MEDIA` | Add | "We can read photos, screenshots and voice notes." | — |
| `READ_FAILED` | Couldn't read | "We couldn't find a total or a product name. Nothing was saved." + tips "Flat surface, good light · Whole receipt in the frame · Or a screenshot of the order page" | Retake photo · Type it instead |
| readError `not_a_receipt` | Couldn't read | "This doesn't look like a receipt or order screen. Nothing was saved." + tips | Retake photo · Type it instead |
| readError `og_unavailable` | Couldn't read | "The private AI on 0G didn't answer. Nothing was saved. Try again in a moment." | Try again · Type it instead |
| readError `timeout` | Couldn't read | "Reading took too long. Nothing was saved. Try again." | Try again · Type it instead |
| `NOTHING_TO_BUY` | Confirm | → Brand not listed screen | — |
| `LIMIT_REACHED` | Confirm | → Limit reached screen | — |
| `TX_REVERTED` / `CHALLENGE_FAILED` | Confirm, Withdraw, Cancel jar | "Nothing was moved. Try again." | Try again |
| `TX_NOT_FOUND` | after signing | (no message) keep showing "Saving… usually 2 s" and retry | — |
| `QUOTE_EXPIRED` | Buy review | (no message) re-fetch quotes | — |
| `PRICE_MOVED` | Buy review | "{asset} is now {price}, more than 1% above your quote. Buy at the new price or wait?" | Buy at {price} (signs again) · Wait |
| `ROUTE_CHANGED` | Buy progress, Sell (D47) | Sheet *Route changed*: "{exchange} can't fill your {token} at a fair price any more. Nothing was bought, and your USDC is still in your Solana wallet." (sell: "…Nothing was sold.") | Buy (Sell) at the best price · Not now |
| `FEES_TOO_HIGH` | Review, Withdraw, deposits | "Fees would be {fees} ({pct}% of {amount}). Your limit is {cap}%." | Wait · Change fee limit |
| `OVER_BORROW_LIMIT` | Borrow, Loan sheets | "That's more than this loan allows right now. The most you can borrow is {max}." | Use {max} · Change amount |
| `LENDING_PAUSED` | Borrow, Loan sheets | "The lender has paused borrowing for this stock while the market opens or closes. Try again in a few minutes. Repaying still works." | OK |
| `BAD_SIGNATURE` / `APPROVAL_EXPIRED` | Buy review | "That approval didn't go through. Review the prices again." | Review again |
| `KEEPER_DISABLED` | Jars, Buy | "Buys are paused while we check something. Your money is safe and you can withdraw any time." | — |
| `KEEPER_DISABLED` `relay_low` | Buy progress (D50) | "Ownback's gas wallet is low on SOL. Pay gas with your SOL or Jupiter gasless, or top it up." | Pick another way to pay gas |
| `INSUFFICIENT_FREE` `where: sol_gas` | Buy progress (D50) | "Not enough SOL for gas. You need {sol}." | Pick another way to pay gas |
| `INSUFFICIENT_FREE` `network_fee` | Buy progress (D50) | "Not enough USDC left to cover the gas. Pay gas with SOL, or add USDC." | — |
| `VALIDATION` `gasless_unavailable` | Buy progress (D50) | "Jupiter needs at least {min} for gasless. Pick another way to pay gas." (no minimum: "Jupiter has no gasless route right now. Pick another way to pay gas."; picked exchange: "Gasless can't keep a swap on the exchange you picked.") | — |
| `NONCE_USED` | Sign in | "That sign-in link was already used. Try again." | Try again |
| `CHAIN_UNSUPPORTED` | Add funds, Withdraw | "We don't support that chain. Use Arc, Solana, Base, Ethereum or Arbitrum." | — |
| `DEPOSIT_NOT_READY` | Add funds | (no message) keep showing the deposit steps and poll again | — |
| `NO_READY_JARS` | Jars, Buy review | "No jar is ready yet. You can still buy a smaller jar with Buy now anyway." | — |
| `GMAIL_DISABLED` | Gmail card | Hide the Gmail card; show only Snap / Say / Type | — |
| `FEATURE_OFF` | Settings (0G account) | Hide the row | — |
| `INSUFFICIENT_FREE` (buy, `availableUsd6`) | Buy review | "You have {available} available on Arc. Add funds or buy a smaller amount." | Add funds |
| `VALIDATION` (amount) | Buy review, Sell | "Check the amount and try again. The smallest buy is $0.10." | — |
| `NO_SOLANA_RECIPIENT` | Withdraw | "Set up your Solana wallet first." (shows one approval) | Set up |
| `GMAIL_REVOKED` | Gmail card | (state 6 copy below) | Reconnect |
| `UPSTREAM`, `INTERNAL`, unknown | any | "We couldn't load this. Your money isn't affected." | Try again |
| offline | any | "You're offline · showing what we had at {time}" | Try again |

## Service check (sign-in, docs/14)

Shown before Sign in. Required services: API, database, Privy. Partial services never block sign-in; they show one line each.

| State | Copy | Action |
|---|---|---|
| Checking | "Checking Ownback is ready…" | — |
| A required service is down | Title "Ownback is under maintenance". Body "Your funds are safe. They stay in your own wallets while we fix this." Then "Questions? Write to the developers at contact@ownback.tech." | Check again |
| 0G down | "Receipt reading is paused. You can still sign in and type a purchase in." | — |
| Gas wallet low | "Buying and selling may pause until our gas wallet is topped up." | — |
| Jupiter down | "Prices and swaps may be slow right now." | — |
| Circle Iris down | "Moves between Arc and Solana may take longer." | — |
| Solana RPC down | "Solana balances may load slowly." | — |
| Arc RPC down | "Arc balances and deposits may load slowly." | — |

## Add funds

| State | Copy |
|---|---|
| Intro | "Send USDC from any chain we support. It all lands in one dollar balance, and we move what's needed to your vault on Arc." |
| Address | "Your USDC address on {chain} · min $1" · "Same address on Arc, Base, Ethereum, Arbitrum" · "Only USDC, only on {chain}. Solana has its own address." |
| 1 Watching | "Watching {chain} for your USDC… checked {n} s ago" · "Checks every 5 s while this screen is open. Pull down or tap to check now." · "Skip for now · we'll tell you when it lands" |
| 2 Seen | "Deposit on its way" · "{amount} USDC From {from} on {chain} · {time}" · steps "Seen on {chain}" / "Confirmed {have} of {need} confirmations · ~{eta} s" / "Added to your dollar balance" / "Ready to use" · "Updating live · about {eta} s left" · "You can close the app. The money is already yours; we'll send a notification when it's ready." (Q3: if option A, change to "…we'll ask you to approve once when it lands.") |
| Needs approval (Q3) | Sheet: "Add {amount} to your vault on Arc" · push: "{amount} arrived · tap to add it" |
| Auto-add (Q3) | Row: "Auto-add from {chain} · up to {cap}" (hidden while `AUTO_ADD_EVM` off, D27) · sheet: "Let Ownback move USDC that arrives on {chain} into your own vault on Arc. It can't send it anywhere else. Fee up to 0.1%." · step: "Moved to your vault on Arc · CCTP · fee {fee}" |
| One tap (Solana or auto-add off) | Push: "{amount} arrived on {chain} · tap to add it" |
| 3 Added | "{amount} added" · "Your dollars are ready. Add a purchase and {rate}% of it goes into the companies behind it." · "Network fee $0.00 (we cover it)" · push "{amount} added" |
| 4 Below minimum | "We got {amount}. The minimum is $1, so it's waiting. Send {short} more and we'll add both." |
| 5 Not USDC | "We received {amount} {symbol}. We only accept USDC, so we haven't added it. It's still in your wallet; you can send it back from Wallet." |
| 6 Unsupported chain | "Only Arc, Solana, Base, Ethereum, Arbitrum." |
| 7 Slow | "{chain} is busy. Your {amount} is safe and will be added automatically." |
| 8 Can't check | "Couldn't check · last checked {time}" |

## Send and Delete wallet (D48)

| State | Copy |
|---|---|
| Entry points | Home: "Add funds" (primary) · "Send" · header pill "Add funds" · sidebar "Add funds" · Settings: "Send", "Delete wallet" |
| Send intro | "Send from your own wallet to any address on the same network. Sends can't be undone." |
| Send fee line | Arc: "Arc network fee comes from your USDC (about {reserve} is kept back for it). Only send to an address that can receive USDC on Arc." · Solana: "Ownback pays the Solana network fee. Only send to a Solana address." |
| Send done | "Sent {amount} {unit}" · "It's on its way to {0x1234…abcd}." · "View on explorer" |
| Nothing to send | "Nothing to send yet." · "Add funds" |
| Delete intro | "Send everything left in your wallet to addresses you choose, then delete your Ownback account and data." |
| Delete step 1 | "1 · Send what's left" · "About {reserve} stays on Arc to pay that network fee. Ownback pays Solana fees. Sends can't be undone." · "Send everything" |
| Delete step 2 | "Deletes your account, purchases, jars, rules and activity on Ownback. Blockchain records can't be deleted." (+ when not empty) "Anything still in your wallet stays there: sign in again with the same Google account (or seed) to reach it." · "Hold to delete my account" |
| Wallet first sign-in | "Setting up your wallet. The first time takes a few seconds." |
| `bad_address` | "That address isn't valid for this network. Check it and try again." |
| `self_send` | "That's your own Ownback wallet. Paste the address you want to send to." |
| `busy` | "A buy or sell is still running. Try again when it finishes." |
| `INSUFFICIENT_FREE` | "Not enough for this amount. Lower it or tap Max." |
| `TX_NOT_FOUND` | "Still confirming. Check your balance in a moment before trying again." |
| Other | "Something went wrong. Nothing was sent; try again." |

## Loans (D49)

Shared by the PWA and the native app (`frontend/lib/loans.ts` `loanErrorCopy`).

| Case | Copy |
|---|---|
| `OVER_BORROW_LIMIT` | "That's more than this loan allows right now. The most you can borrow is {max}." |
| `OVER_BORROW_LIMIT` `lender_short` | "The lender only has {max} to lend right now." |
| `OVER_BORROW_LIMIT` `withdraw_breaks_limit` | "Taking that much back would push the loan past its limit. Repay some first." |
| `LENDING_PAUSED` | "The lender has paused borrowing for this stock while the market opens or closes. Try again in a few minutes. Repaying still works." |
| `below_min_borrow` | "Borrow at least {min}." |
| `busy` | "Another loan step is still running. Try again when it finishes." |
| `more_than_owed` | "That's more than you owe. Tap Pay all instead." |
| `one_stock_per_jupiter_loan` | "A Jupiter loan holds one stock. Open a new loan for this one." |
| `open_loans` (Delete wallet) | "Repay your loans first." |
| `INSUFFICIENT_FREE` (repay) | "You need {need} USDC on Solana for this. Add funds first." |
| `PRICE_MOVED` `setup_fee_rose` | "The account setup cost went up. Check the new amount and try again." |
| `KEEPER_DISABLED` `relay_low` | "Borrowing is paused on our side for a moment. Try again later." |
| `too_many_stocks` | "One Kamino loan holds up to 8 stocks. Take one back first." |
| `lender_down` | "The lender isn't answering right now, so we can't read your loan. Your loan is unchanged. Try again in a minute." |
| A later step failed or wasn't signed | "The first part went through, but the rest didn't. What moved is in your loan: open it to carry on." · Open the loan |
| `UPSTREAM` | "The lender didn't answer. Nothing changed; try again." |
| `TX_REVERTED` · `BAD_SIGNATURE` | "Nothing changed. Try again." |
| `TX_NOT_FOUND` | "Still confirming. Check your loan in a moment before trying again." |

Health: **Safe** (under 60% of the sell-off point) · **Watch** (60–85%) · **At risk** (above 85%; Borrow needs the tick "I understand my {token} is sold if it falls {drop}."). Several stocks: "Sold if your stocks fall together −{drop}". Loans page: "Use {n} stocks together: borrow up to {max}"; a lender down: "{lender} isn't answering, so loans there are missing below. They are unchanged." Holding and Markets asset pages: "Borrow against {token}" with each lender's terms; Home "Need cash? Borrow up to {max} against your {token} without selling." (shown with ≥ $20 of a lendable stock and no loan).

## Gmail line

One line everywhere Gmail is offered (`lib/gmail-line.ts`, checked by `gmail-line.check.ts`). First match wins.

| State | Title · body · tap |
|---|---|
| Not set up on the server | "Gmail isn't available yet" · "You can still snap, say or type a purchase." |
| Not connected | "Connect Gmail" · "Finds your order and invoice emails. Read-only." · Connect |
| Switched off, account linked | "Gmail is paused" · "We can't look for new invoices right now. What you have stays." · opens From Gmail |
| Revoked | "Gmail disconnected" · "Google ended our access. What you have stays." · Reconnect |
| Scanning | "Looking through your inbox…" · "You can leave this page; it carries on." |
| Last check failed | "The last check didn't finish" · "Open to try again." |
| To read / to check / done | "{n} emails to read" · "{n} invoices to check" · "Gmail is up to date" |

Purchase statuses: "{amount} in jars" · "Needs review" · "Not in jars yet" · "Skipped". Copies: "Looks like a copy, so it counts once" · Remove · Two purchases. Check these: "We read these, but something didn’t add up, like a total we couldn’t find in the email. They stay out of Spending until you open one and confirm or correct it."

## Purchase flow

| Screen / state | Copy |
|---|---|
| Add footer | "Read by a private AI on 0G. We keep the shop, items, amounts and dates, never the photo, recording or email." |
| Reading steps (D30, from the server) | "Read the receipt" · "Convert to dollars" · "Understand the product" · "Ask 3 private AI jurors" · "Merge their answers" · "Check which ones you can buy" · sub "Three private AI models on 0G look at it. Usually under a minute." · footer "Read by a private AI model on 0G. The photo is deleted after reading. Request ID {id}" |
| Check the details | title "Check the details" · needs_details "We couldn't read everything. Fix or fill in what's highlighted, then we'll find the companies." · edit "Change anything that's wrong. We'll look for the companies again." · missing field hint "We couldn't read this" · "Add an item" · button "Find the companies" · "Keep the current match" · Confirm link "Wrong details? Edit them" |
| Confirm sections (D30) | "Parent company" · "Top 5 companies that help build it" · "Top 3 commodities" · "Your fallback" ("Gets the share we can't buy on-chain yet.") · row badge "Buy on Solana · {symbol}" / "Not on-chain yet" / "Private company" · "{n}/{of} agree" · disclosure "How we chose these" |
| Confirm button | "Put {total} in {n} jars" (n = rows above $0) · "Wrong product? Fix it" |
| Confirm amounts (D40) | heading "Your jars" · total sub "{pct}% of it" · chips "1%" "2%" "Suggested" "Round {x}" "Free {free}" · mix "Suggested" "Even" "Maker only" · lock hint "Typed amounts lock. The total moves the rest." · balance "You can buy all of this today." / "{free} is ready to buy. Add {short} when you want the rest." · folded rows "Also behind it · not on-chain yet" · "Tap to read why" (each row opens to the full reason, "Not on-chain yet" / "Private company" / "Token not verified yet" and "{n}/{of} agree") · venue lines (D43/D46), one per token, best first, information only: "{symbol} · {issuer tag} · Best today (when 2+) · {price} · Market cap {x} · 24h vol {x} · Liquidity {x} · {±gap} vs the share · Cost {pct} on $5"; a token that fails the check adds "Too thin: a $5 buy costs {pct}" or "No price right now" · footnote "Ownback checks every venue's token and only offers ones a $5 buy can get at a fair price." · fee line "Ownback fee" (D44) · a failed step that still saved goes straight to Saved, no error |
| Jars shortfall (D40) | "{free} free. Add {short} to buy all ready jars" · button "Add funds" |
| Confirm approval (Privy / seed) | "Move {invest} into {n} jars on Arc" |
| Confirm fee (Q2) | "Network fee $0.00 · we cover it" (or "< $0.01") |
| Saving | "Saving… usually 2 s" |
| Not tokenized | "not tokenized yet" |
| Why these companies | "Maker: {product} → {maker} (Wikidata). Suppliers: {sources}, with the quoted sentence. Materials: from the product's bill of materials. AI request ID: {id}" |
| Not listed | "{brand} is a private company, so there are no shares to buy. Your {rate}% ({amount}) can go somewhere else." · info "We also checked the companies behind it ({examples}). None of them have tokenized shares yet, so there's nothing else to buy for this product." · "Put {amount} into {fallback}" · "Skip this purchase · Nothing is saved" |
| Limit | Removed (D32): there is no monthly limit. Only the free balance can trim a save ("You have {free} free…"). |
| Saved | "{invest} is in {n} jars" · "{maker}'s jar is ready. Tap to buy when you want." / "{assets} fill up from your next purchases. We'll remind you on Sunday." |
| Rest pending (Q7) | Activity: "Ready to save {rest} from {shop}" · Approve |

## Buying

| State | Copy |
|---|---|
| Jars intro | "Dollars wait in your vault on Arc. When a jar reaches $5 we'll remind you on Sunday. Nothing buys without your OK." |
| Jar ready | "Ready · tap to buy · price now {price} per {token}" |
| Filling, buy anyway | "Buy now anyway · fees {fees} ({pct}%)" |
| Fees high | "Fees are high right now ({pct}% · your limit {cap}%). Your jar waits." |
| Reminder push | "{n} jars ready · review and buy" |
| Jar filling | "Filling · {why}" |
| No venue (Q5) | "Buys when available" |
| Review | "Prices update live · next in {s} s" · "Price now {price} per {token}" · "You get about {qty} {token}" · "Won't buy above {max} (+1%)" · "Price protection 1% · if the price moves more, that jar waits" · "Shares go straight to your Solana wallet {addr}." · "Token verified on Arkiv" (links to the Arkiv explorer record; shown only when the registry record matches) |
| Fees (review) | Row: "Fees {fee} ({pct}%)" · footer: "Fees {total} ({pct}% · your limit {cap}%)" · approval sheet: "Buy {n} assets · up to {total} · max fees {maxFee}" |
| Fees (done) | "Bought {bought} · fees {fees} · left in jars {left}" |
| Progress | "{k} of {n} bought" · "Took {total} from your jars" · "Moved to Solana" · "Bought {asset} {qty} {token} at {fill} (quote {quote}) · {amount}" · "You can leave this screen. We'll notify you when it's done. If a price moves more than 1%, that jar keeps its dollars until you approve again." |
| Partly bought | "Bought {amount} of {asset} ({qty} {token} at {price}). {rest} stays in the jar for next time." |
| Failed | "We couldn't buy {asset} today. {amount} is back in its jar." · "No fee charged." |
| Bridge slow | "Your {total} is moving to Solana and is safe. Buys continue automatically." |
| Paused | "We paused {asset}: its token address changed. Your {amount} stays in the jar." |
| Done | "Buy done" · "Bought {n} assets · fees {fee} · {date}" · "Paid vs quote within {bps}%" · "Each row opens the asset with its price history and proof." |

## Markets

Strings live in `frontend/lib/copy.ts` → `marketCopy`. Up/down always carries ▲/▼ as well as colour.

| State | Copy |
|---|---|
| Market status | "US market open" · "US pre-market" · "US after-hours" · "US market closed" · laptop adds "· prices move 24/7 on-chain" |
| Closed hint | "xStocks trade 24/7 on-chain, so this price can drift from the last US close." |
| Stale price | "Price from {n} min ago" · list row "{token} · {n} min ago" |
| No price | "Price unavailable" · list row "No live price" |
| Thin market (D39) | list row "{token} · Thin market" · preview and asset page: "Thin market. Very little trades in this pool, so this price can be far from the real share price. Your quote shows the real cost before you buy." |
| Exchanges (D47) | asset page section *Exchanges*: one row per exchange "{exchange} · {n} pools · Liquidity {liq} · 24h vol {vol}" ("· best route only" when too shallow to quote alone); footnote "Liquidity and volume count pools paired with USDC, USDT or SOL holding at least $1,000. Buys use the best price across all of them unless you pick one." · list row "{token} · {n} exchanges" |
| Compare exchanges (D47) | quote line "Best price · via {exchanges}" or "On {exchange} only · ≈ {amount}" + link "Compare exchanges" · sheet: "What {amount} buys on each exchange right now, Ownback fee included. Prices are checked again when you sign." · rows: Best price ("Any exchange · now via …"), each exchange with amount, "−{x}% vs best", price impact, liquidity, volume, pools; **Recommended** on the most out; over 5% worse: "{amount} · too costly" / "over the 5% limit, so it can't be picked" |
| Browse count | "{n} easy to trade · search to find all {total}" |
| No match | "No asset called "{q}". Try the ticker, like AAPL, or the company name." |
| Chart | "Not enough trading history yet" · "Longer history is unavailable right now" / "1D and 1W still work. Your trades aren't affected." · "Showing the last saved chart." |
| Section error | "This part didn't load" + "Retry" |
| Not tradable | "Not tradable right now. There's no route for this amount. Try a smaller amount." |
| Relay off | "Trading is paused for a moment. Your money hasn't moved." |
| Not listed | "We don't list this asset." / "Only tokens we've verified on-chain are listed." |
| Buy errors | "The smallest buy is $0.10." · "Enter a dollar amount like 25 or 0.50." · "You have {free} free. Add funds" · "Fees are {pct}, over your fee limit. Change fee limit" |
| Buy preview | "≈ {qty} {token}" · "Price {price} per {token}" · "Fees {fee} · {pct}" · "Pays from {sol} Solana + {arc} from Arc" / "Your Solana USDC" · "Lands in Your Solana wallet" · "New price in {s} s" |
| Price moved | "The price moved while you were signing. Here's a new quote." |
| Cancelled | "Cancelled. Nothing was sent." |
| Sell | "{qty} of your {held} {token}" · "You get ≈ {usdc} USDC" · "Return on this part ▲ {pnl}" · "USDC stays in your Solana wallet for your next trade. You can move it to Arc any time." |
| Done (market) | "Bought" / "Bought {qty} {token}" · "View in Holdings" · "Back to {asset}" · failed after bridge: "Your {amount} is safe as USDC in your Solana wallet. Retry the swap, or keep it for your next trade." |
| Holdings | "In jars {amount}" / "Saved for your next buys" / "Go to Jars" · empty: "You don't own anything yet" + "Browse Markets" · "Go to Jars" |
| Legal footer | "xStocks are tokens issued by Backed that track a share price. They aren't shares and don't carry voting rights. Not available to US persons. Not investment advice." |

## Activity

Each item has a category with its own icon and colour: receipt (amber), buy (green), sell (blue), funds (teal), send (violet), move (sky), loan (pink), rules (slate), notice (orange). Money rows show the dollar value (signed) and, when an asset moved, its quantity. Days read "Today", "Yesterday", "Sat, 20 Dec"; every row shows its time.

| Category | Title | Body |
|---|---|---|
| receipt | item name | "{shop} · {invest} set aside" or "Waiting for your OK" |
| buy | "Bought {asset}" | "From your jar" or "Markets", then the exchange |
| sell | "Sold {asset}" | "For USDC on Solana", then the exchange |
| funds | "Funds added" | "USDC on {chain}" |
| send | "Sent {asset}" | "{chain} network" (never the recipient) |
| move | "Moved USDC to Arc" | "Solana → Arc" |
| rules | "Rules changed" | "Purchase rate 5% → 7%" |

## Rewards (docs/20)

Home cards: "Worth {usd}" / "Earn points, get USDC" at zero · "{usd} to claim" / "Ready to redeem" · "{n} more to redeem $1.00" · goal: "5 of 14 days" / "Add {usd} to stay on track" / "Add {usd} to start" · invite: "Share your link" / "{n} joined with your link" · next: "{n} more to earn" / "Earn points". Sidebar: "{n} points", "Worth {usd}" / "{usd} to claim". Nothing waiting on Home: "You're all caught up" / "Nothing needs your OK right now."

Points are always "points" or "pts". 1,000 points = $1.

| Code or reason | Copy |
|---|---|
| `X_NOT_LINKED` | "Connect your X account first." |
| `X_ALREADY_USED` | "That X account is already used by another Ownback account." |
| `POINTS_TOO_LOW` | "You don't have enough points for that." |
| `REWARD_UNAVAILABLE` paused / ended / not_started | "This one is paused. Try again later." / "This one has ended." / "This one hasn't started yet." |
| `REWARD_UNAVAILABLE` full / limit / budget | "All spots are taken." / "You've done this as often as it counts for now." / "All the points for this one are given out." |
| `REWARD_UNAVAILABLE` blocked / invite_only / duplicate | "Rewards are paused on your account. Email contact@ownback.tech and we'll look." / "This one is by invitation." / "Someone already sent that link." |
| `REDEEM_CLOSED` off / pool_low | "Redeeming opens soon. Your points are safe." / "The rewards pool is being topped up. Your points are safe, try again later." |
| `REDEEM_CLOSED` daily_limit / account_new / wallet | "That's over today's limit. Try a smaller amount or come back tomorrow." / "New accounts wait a few days before the first redemption." / "Your wallet doesn't match your sign-in. Sign out, sign in and try again." |
| Hold, one low reading | "You're {add} under the minimum. We look again within 30 minutes, then the clock pauses." · Top up |
| Hold, below | "Add {add} by {time} to keep your progress." · Top up |
| Hold, waiting | "Add {add} and the clock starts." · Top up · Check again. Enough already: "You have enough. The clock starts at the next check." |
| Hold, campaign made harder since | "This task got harder after you started. Yours stays as it was." |
| X, not seen yet | "We don't see it on X yet. We keep looking for a few hours." · Check again |
| X, not done | "We couldn't see it on X. Do it there, then tap Try again. Your X account has to be public." · Try again |
| X, no answer | "X isn't answering. We keep trying, so there's nothing to do." · Check again |
| X, can't tell | "X doesn't show us this one, so a person will check." |

**How every task ends.** Success: "+{n} points added" and "✓ {n} points earned" on the task. Waiting: "Checking" or "In review" with the reason. Refused: "Not approved" reason with Try again, Start again or the link field. Request failed: the error with Try again. Closed meanwhile: the reason, and the task shows its new state.

The rest of the reasons are in `rewardReason` in [lib/copy.ts](lib/copy.ts).

## Activity titles (`events.kind`)

| Kind | Title · body |
|---|---|
| loan_opened | "Borrowed {amount} against {asset}" · explorer link |
| loan_borrowed | "Borrowed {amount} more" · explorer link |
| loan_repaid | "Repaid {amount}" · explorer link |
| loan_collateral_added | "Added {asset} to your loan" · explorer link |
| loan_collateral_withdrawn | "Took {asset} back from your loan" · explorer link |
| loan_closed | "Loan closed" · explorer link |
| reward_earned | "Earned {points} points" · task or reason |
| reward_hold_low | "Top up to keep your reward" · amount and hours left |
| reward_hold_reset | "Reward started over" |
| reward_ready | "Your USDC is ready to claim" · {amount} |
| reward_paid | "Rewards claimed" · explorer link |
| reward_rejected | "Reward not approved" |
| buy_done | "Buy done" · "{asset1} at {price1}, {asset2}, {asset3} · {total} · fees {fee}" |
| receipt_matched | "Receipt matched" · "{shop} {item} → {invest} across {n}" |
| needs_review | "Needs your review" · "{shop} receipt · {n} brands we're not sure about" |
| jar_ready | "Jar ready" · "{asset} reached $5 · tap to buy" |
| fallback_used | "Not listed, used fallback" · "{brand} → {fallback} · {amount}" |
| limit_warning | "80% of monthly limit used" · "{used} of {cap} · resets {date}" |
| limit_reached | "Monthly limit reached" · "{used} of {cap} · resets {date}" |
| fees_high | "Fees are high right now" · "{asset}: {pct}% · your limit {cap}% · your jar waits" |
| approval_expired | "Buy approval expired" · "Prices changed or time ran out. Review again to buy." |
| gmail_revoked | "Gmail disconnected" · "Your past receipts stay. Reconnect to keep finding new ones." |
| rest_ready | "Ready to save {rest} from {shop}" · "Approve to put it in your jars" |
| rules_changed | "Your rules changed" · "{what} · not you? Sign out everywhere" |
| solana_recipient_changing | "Your Solana withdraw address changes on {date}" · "Not you? Cancel it in Wallet" |
| buy_reminder | "{n} jars ready" · "Review the prices and buy" |
| deposit_added | "{amount} added" · "From {chain}" |
| withdraw_sent | "Sent {amount} to your wallet on {chain}" |
| gmail_found | "{n} new invoices in Gmail" |
| buy_returned / buy_paused / buy_partial | Same as the Buying copy above |

## Holding and legal lines

- "You spent {spent} on {company} this year. You now own {value} of {company}."
- Issuer note: "{token} is issued by a third party; it tracks {company} stock but is not a share registered in your name."
- Withdraw: "The vault can only pay you. To send to someone else, withdraw first and send from your own wallet app."
- Sign in footer: "By continuing you accept the Terms · Risks"

### Token choice and tags (D46)

| Where | Copy |
|---|---|
| Buy screen, per company jar with 2+ tokens | radio cards "{token} · {issuer tag} {venue tag} {chain tag} · Recommended (the default) · {estQty} {token}" and "Cost {usd} ({pct}) · {price} each · Liquidity {x} · 24h vol {x} · Market cap {x} · {±gap} vs the share"; a token that can't be bought: "Fees too high ({pct})" / "No route right now" (disabled) |
| Buy screen quote grid | "Your price" · "You get" · "At least" · "Route cost" |
| Markets | issuer bar "Tokenized by" · "All" · "xStocks · {n}" · "Ondo · {n}" · "Robinhood · Soon" · "Hyperliquid · Soon"; count line "{n} easy to trade · Show all {total}" / "Showing all {n} · Only easy to trade" |
| Tag legend | "Tokenizer" (violet) · "Trading venue" (teal) · "Chain" (blue) |
| Errors | `VALIDATION token_not_offered` (stale pick): the existing VALIDATION copy; the screen reloads quotes |

## Gas choice on the buy progress screen (D50)

Card title "Pay the Solana gas with", three options; "Picking an option doesn't sign anything." On the buy screen the *Solana network* cost line shows the chosen option (their pick, else last used, else the first that works) and opens this card in a sheet ("Solana gas", button "Done"); tapping Buy is the go-ahead to sign with it. On the progress screen, without a pick from the buy screen, the button "Sign and buy · {option}" starts signing. Wording lives in `frontend/lib/fee-modes.ts` (web and app share it).

| Option | Line under the title | When it's off |
|---|---|---|
| Pay gas in USDC | "Up to {usd}, from this buy's USDC" (or "Free: Ownback covers it" when no fee account is set) | "Ownback's gas wallet is low on SOL right now." + "Anyone can top up Ownback's gas wallet (needs at least {sol}). Send SOL only." + copyable relay address |
| Pay gas with your SOL | "About {usd} in SOL · you have {sol}" | "Not enough SOL: you have {sol}, you need {sol}." + "Send SOL to your Solana wallet {addr} to use this." |
| Jupiter gasless | "Jupiter fee {pct} · {usd}; gas comes out of the swap price" | "Jupiter needs at least {min} per buy for gasless; this one is {amount}." |

Every card shows the same first four rows: "Who pays Solana", "Gas (most it can cost)", "New token account" ("{sol} (once per stock)" or "Already open: nothing to pay"), "Comes out of". Then each card's own rows: gas wallet balance (USDC); what must stay in your wallet and "You need" (SOL); "Limits" and "Ownback fee: Not charged with gasless" (gasless). A real amount under a cent reads "under $0.01", never "$0.00". An option that's off because of missing SOL shows three buttons: "Send SOL" (opens a wallet with a `solana:` link), the copyable short address, and "Check again" (reloads the options).
