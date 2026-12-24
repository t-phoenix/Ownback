# Rewards

Status: **built 22 Dec 2026, off in production** until `REWARDS_ENABLED=1`. Redeeming stays closed until the pool contract is deployed and an admin opens it.

Points for useful actions, redeemable for USDC on Arc. Every number lives in the database and is edited at `/admin/rewards`; changing one needs no deploy.

**Decisions (owner, 22 Dec 2026):** 1,000 points = $1 and is the smallest redemption. X follows and post interactions earn points. Campaigns have user limits shown to users, and can be paused or hidden. Money-kept tasks count the **whole portfolio value**, not one chain. The leaderboard hides names.

The points rate is fixed at 1,000 = $1 (`POINTS_PER_USD`): changing it would change the value of points people already hold. To pay more or less, edit a campaign's points.

## Campaign kinds

| Kind | Earns when | How it's checked | Settings (`params`) |
|---|---|---|---|
| `x_connect` | X account linked, before or after the campaign went live | Privy's server-side linked account, never the browser | none |
| `x_follow` | Follows our X page | X API, per person, else review | `handle` |
| `x_engage` | Likes, reposts or replies to a post | X API, else review. Each action has its own points | `postUrl`, `actions: { like, repost, reply }` |
| `receipt_add` | A read receipt is saved | Our `purchases` row is `saved`; typed ones don't count; a copy of any other receipt goes to review | none |
| `hold` | Portfolio stays at or above `minUsd6` for `days` | On-chain balances × live prices | `minUsd6`, `days` |
| `buy_keep` | A buy of `minUsd6` or more, kept for `days` | Our filled buy, then on-chain token balance | `minUsd6`, `days` |
| `referral` | An invited friend adds a receipt and keeps `minUsd6` for `days` | `users.referred_by`, then the friend's own checks | `minUsd6`, `days` |
| `link_review` | A link (post, reel) is approved | Person in admin review. With `inviteOnly`, only invited people see it | none |

A new campaign of these kinds is a form. A new *kind* needs code (one entry in `backend/src/lib/rewards/config.ts` plus its check in `earn.ts`).

**Every campaign has:** title, text, points, status (`draft`, `live`, `paused`, `ended`), hidden on/off, start and end, most users (`maxUsers`), points budget (`maxPoints`), times per user (`perUser`) per `once`, `day`, `week` or `month`, invite only, tier bonus on/off, order.

- **Paused:** stays visible as "Paused". No new claims. Holds already running continue and pay out; what was promised is honoured.
- **Hidden:** not on the page. People who already started it still see it.
- **Full:** "100 of 100 spots taken". A spot is taken by the first claim or started hold that isn't rejected, so nobody loses a spot while waiting for a check.
- **Points edits** apply to new claims. A claim keeps the points it was made with. A campaign whose points budget can't cover one more claim shows "Full".

### Editing a goal

Tapping Start copies the amount and the days into that person's goal. Afterwards:

- **Easier** (less money, fewer days) reaches everyone already on it at once, and they're read again right away. Raising it later doesn't undo that.
- **Harder** counts only for people who start later. Nobody's promise gets worse.

### What each button does to people

`/admin/rewards` says this before anything changes, with the number of people in progress (words: `frontend/lib/reward-effects.ts`).

| Action | People in progress | New people | Points already given |
|---|---|---|---|
| Change the points | Keep the number they started with | Get the new number | Stay |
| Less money or fewer days | Get it at once; some may be paid right away. Can't be taken back | Get it | Stay |
| More money or more days | Keep what they started with | Get it | Stay |
| Fewer spots or a smaller budget | Nobody is thrown out | See "Full" | Stay |
| Pause | Days keep counting, and they get paid | See "Paused", can't start | Stay |
| End, or the end date passes | Days keep counting, and they get paid | Don't see it | Stay |
| Hide | Still see it | Don't see it. Receipts, buys and X accounts still earn: pause to stop that | Stay |
| Earlier start date | — | Receipts and buys since then earn too | Stay |

Receipts added while a campaign is paused count once it goes on again. To leave the pause out, move the start date. A campaign can't go live after its own end date, or back to a draft once somebody is in it.

## Maturity: "keep $X for N days"

**What counts.** Net portfolio value = USDC on Arc + USDC on Solana + SOL + every verified token we list (xStocks, Ondo and later ones, including collateral), at live prices, **minus loans owed**. It's the same reading as Home, so any asset added to `assets.ts` counts with no change here. Borrowed money never counts.

**How time is counted.** The clock adds the real seconds between two good readings. It isn't a calendar guess.

```
waiting --value ≥ min--> active --each good reading adds the time since the last--> matured → points
active --low reading--> (rechecked after 30 min; one blip or a transfer in flight changes nothing)
       --still low--> below: clock paused, user told how much to add, 48 h to top up
below  --value ≥ min--> active (progress kept, low time not counted)
below  --48 h pass--> waiting (progress back to 0, user told)
```

- A fall from a withdrawal or from prices is treated the same: the rule is the value.
- **No reading is not a low reading.** If an RPC or a price is missing and we can't prove the value is under the minimum, the reading is skipped and retried after 15 min.
- **Our downtime never costs the user.** If the readings before and after a gap are both good, the whole gap counts.
- The user sees days done, days left, value now, minimum, and the finish date.

**Cost.** Only people with a running hold (or enough money for a tier) are read, `checksPerDay` times a day (default 3), all in one batch at an unpredictable minute, so the database wakes three times a day and not all day. One reading serves all of that user's holds. Opening Rewards also takes a reading, at most once an hour.

**Known limit.** A dip that starts and ends between two readings isn't seen. More checks a day narrows it.

## Tiers

Average value over the tier's days, from the same readings; at least 80% of the days need one. A tier multiplies points on campaigns with the tier bonus on. Editable in settings. Defaults: Saver $25 / 30 days / 1.1×, Builder $250 / 90 days / 1.25×, Owner $1,000 / 180 days / 1.5×.

## X checks

Everything goes through X's own API. (twitterapi.io shut down on 19 Dec 2026; X bans scraping.)

**When we look**
1. **Coming back from X.** The person opens our page or post from the task and returns: we look once and award what X already shows. Nothing is filed for what isn't there.
2. **Tapping "I followed" / "I liked it".** We look at once, then after 1 min, 5 min, 30 min and 6 h. "Check again" looks now, at most every 20 s.

Claims waiting on the same post or page share one question.

| Task | Question to X | A missing person means | List price |
|---|---|---|---|
| Follow our page | `GET /2/users?ids=…&user.fields=connection_status`, contains `followed_by` | No | $0.010 per person asked about |
| Reply | `GET /2/tweets/search/recent`, `in_reply_to_tweet_id:… (from:…)`, last 7 days | No | $0.005 per reply found |
| Repost | `GET /2/tweets/:id/retweeted_by`, newest 100 | No, if the list has 1 to 99 people; otherwise unknown | per person listed |
| Like | `GET /2/tweets/:id/liking_users`, at most 100 per post ever | Same | per person listed |
| Follow another page | that page's newest 100 followers | Same | $0.010 per follower listed |

**How it ends.** Seen → points at once. After the last look, "No" → rejected with **Try again**; "unknown" → **review**. X down or out of credit costs no look and is retried every 15 min; after 24 h it goes to review, so nothing waits forever.

**Our own X sign-in.** The checks run as our X account through OAuth 2.0 with PKCE. (X turned the older OAuth 1.0a keys off for new apps and retires them on 31 Mar 2027.) An admin presses **Connect X** in Admin → Rewards and approves read-only access: `tweet.read users.read follows.read like.read offline.access`. X returns to `/admin/rewards/x`, and that page hands the one-time code to the server with the admin's own sign-in, so no public address accepts it. The `state` is sealed, tied to that admin, and good for 10 minutes.

- Tokens are stored sealed (AES-256-GCM, `TOKEN_ENC_KEY`) in `reward_x_connection`, never logged or sent to a browser. The access token lasts 2 hours and is renewed under a row lock, because each renewal token works once.
- If X ends the sign-in (access removed, or `TOKEN_ENC_KEY` changed), the desk says so, an alert goes out, and X claims go to review. Connecting again checks them by itself.
- **It must be the page in the follow task** (`@ownbacktech`), because `connection_status` is about the account that asks. The desk warns when it isn't.

Not checked: someone who unfollows or removes a like after earning keeps the points.

Until X is connected every X claim goes to review; connecting later checks those claims by itself. X bills per item read; set a spending limit in the X developer console. One X account counts for one Ownback account, forever (stored as a keyed hash that survives account deletion).

> X's developer policy bans rewarding people for actions on X. The owner chose to run these. X can remove API access or act on the account. Each X campaign can be paused alone.

## Points and money

`reward_ledger` is append-only. A database trigger blocks edits. Balance = its sum. A claim can earn once (`UNIQUE claim_id`), a redemption can debit once and refund once.

```
redeem: claimable | review ──approve──► claimable ──user taps Claim──► sending ──► claimed
                    └──reject──► rejected (points returned)
```

**Checks on every redemption**, all server-side, results stored on the row: account not blocked · at least the minimum · enough points (under a row lock) · fresh Privy sign-in for this same user · wallet is the one Privy says is theirs · account old enough · under the user's daily limit · under the total daily limit · pool can cover it with everything already promised. Up to `autoApproveUsd6` it's claimable at once; above it goes to review. The default is $0, so a person approves every one.

**Claiming** needs a second fresh Privy check, and sends only to that user's own Arc wallet.

### The pool contract (`contracts/src/OwnbackRewardsPool.sol`)

Holds the USDC on Arc. The server's key (`REWARDS_SIGNER_KEY`) can only call `pay(id, to, amount)` within a per-payment and per-day limit, and can pause. Only the owner's wallet can raise limits, unpause, replace the key or withdraw. It can withdraw any token, so one sent by mistake is never stuck. The owner is fixed when the contract is deployed.

**Never paid twice:** `id` is the redemption's id and the contract refuses an id it has paid. So any crash, timeout or retry is safe.

### Pool page (`/admin/rewards/pool`)

Shows the contract, its owner, the payout key and the admin's own Ownback wallet, each with its address and balance. From it an admin can add reward money or gas money; the owner can also withdraw, pause, start, change the contract's limits and point it at this server's key. The server only builds each call and trial-runs it on Arc; the browser checks it is exactly what was asked (`isPoolCall`), the admin's own wallet signs, and the log records what the transaction did, read from Arc.

- **Gas:** Arc's fee is paid in USDC by the payout key, not by the pool or the user. One payout uses up to 157,000 gas (about $0.004 at 25 gwei). Under $0.01 nothing is sent and redeeming can't be opened. The key holds at most $5, because the contract can't take gas money back.
- **Other tokens:** listed through Alchemy's `alchemy_getTokenBalances`, so `RPC_ARC` must be an Alchemy address. Reconcile needs it too. Names come from the tokens themselves and can be faked. Money sent to these addresses on another network isn't found or recoverable here.

### Low balance

Warn when the pool covers under 14 days of recent payouts (or `poolWarnUsd6`), urgent under 3 days or when it can't cover what is already claimable. Shown at `/admin/rewards` and sent to `ALERT_WEBHOOK_URL` (Slack or Discord style), once per level per day. New redemptions are refused before the pool can owe more than it holds; the user keeps their points.

## If something breaks

| What | What users see | What happens to the data | Back up |
|---|---|---|---|
| Backend down | Last saved screen, "Try again" | Nothing lost. State is in Postgres, not memory | On start, the worker picks up overdue checks and unfinished payments at once |
| Host gone for good | Same | Nothing lost | Run `backend/` on any Node host with the same env, then change `NEXT_PUBLIC_API_URL` on Vercel |
| Database down | "We couldn't load this. Your money isn't affected." | Nothing is written half: each award and redemption is one transaction | Worker retries every 5 min |
| Database lost | Same | Restore from Neon history, or `npm run db:restore` from the last `npm run db:backup` | Then **Reconcile with chain** in admin: payments the restored copy doesn't know are read from the contract's `Paid` events and booked, so points already paid can't be spent again |
| Arc RPC down while paying | "On its way" | Row stays `sending` | Worker asks the contract `paid(id)`, then marks it or sends it again |
| X API down or out of credit | "X isn't answering. We keep trying" | Claims wait | Retried every 15 min, review after 24 h |
| Our X sign-in ended | "A person will check" | Claims go to review; alert | Connect X again in admin; they are checked by themselves |
| Prices or Solana RPC down | Progress unchanged | Reading skipped | Retried after 15 min |
| Server key stolen | Payouts paused | Loss is capped at the contract's daily limit | Owner calls `pause`, then `setPayer` |

Each worker run compares the contract's `totalPaid` with our book. If the contract has paid **more**, redemptions close by themselves and an alert goes out.

**Backups:** `npm run db:backup -- <folder>` writes every table to one compressed file; `npm run db:restore -- <file>` loads it into an empty, migrated database. The file holds user data: keep it off the repo and out of public storage. Run it daily; Neon's own history on the free plan is short.

## Tables (migrations `0011_rewards.sql`, `0012_x_connection.sql`)

`reward_settings` (one row) · `reward_campaigns` · `reward_users` · `reward_identities` (keyed hashes: one X account or Privy account, once) · `reward_invites` · `reward_claims` · `reward_holds` · `reward_readings` · `reward_ledger` · `reward_redemptions` · `reward_admin_log` · `reward_x_connection` (one row, sealed tokens).

Deleting an account deletes its points. Redemptions stay without the user, because money left the pool. The keyed hash stays, so deleting and rejoining can't earn twice; such accounts are blocked until an admin allows them.

## Turning it on

1. Run the migration. 2. Set `REWARDS_ENABLED=1`. Points now work; Redeem says "Opens soon".
3. For X: turn on Twitter/X login in the Privy dashboard, set `X_CLIENT_ID`, `X_CLIENT_SECRET` and `TOKEN_ENC_KEY`, add `https://app.ownback.tech/admin/rewards/x` to the X app's callback URLs, then press Connect X in Admin → Rewards while signed in to X as our page.
4. For money: deploy the pool (`contracts/script/DeployRewardsPool.s.sol`), with `REWARDS_POOL_OWNER` = the wallet shown on the Pool page; set `REWARDS_POOL_ADDRESS` and `REWARDS_SIGNER_KEY`; add reward money and gas on the Pool page; then open redemptions in admin.

Before step 4, ask a lawyer about paying rewards in the countries you serve.
