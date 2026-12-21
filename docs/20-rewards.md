# Rewards

Status: **built 22 Dec 2026, off in production** until `REWARDS_ENABLED=1`. Redeeming stays closed until the pool contract is deployed and an admin opens it.

Points for useful actions, redeemable for USDC on Arc. Every number lives in the database and is edited at `/admin/rewards`; changing one needs no deploy.

**Decisions (owner, 22 Dec 2026):** 1,000 points = $1 and is the smallest redemption. X follows and post interactions earn points. Campaigns have user limits shown to users, and can be paused or hidden. Money-kept tasks count the **whole portfolio value**, not one chain. The leaderboard hides names.

The points rate is fixed at 1,000 = $1 (`POINTS_PER_USD`): changing it would change the value of points people already hold. To pay more or less, edit a campaign's points.

## Campaign kinds

| Kind | Earns when | How it's checked | Settings (`params`) |
|---|---|---|---|
| `x_connect` | X account linked | Privy's server-side linked account, never the browser | none |
| `x_follow` | Follows our X page | X API followers list, else review | `handle` |
| `x_engage` | Likes, reposts or replies to a post | X API lists, else review. Each action has its own points | `postUrl`, `actions: { like, repost, reply }` |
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
- **Points edits** apply to new claims. A claim keeps the points it was made with.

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

X has no "did this person follow" call for free, so claims are grouped: one list read answers everyone waiting on the same post. Read 2 min after the claim, then 10 min, 1 h, 6 h and 24 h. After the last miss it goes to **review**, not to "no", because X's lists aren't complete:

- Likes: X returns at most 100 likers per post, ever.
- Followers: we read the newest 300.
- Replies: the last 7 days.

Needs the owner's X app keys (`X_API_KEY`, `X_API_SECRET`, `X_ACCESS_TOKEN`, `X_ACCESS_SECRET`). Without them every X claim goes to review. X bills per item read; set a spending limit in the X developer console. One X account counts for one Ownback account, forever (stored as a keyed hash that survives account deletion).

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

Holds the USDC on Arc. The server's key (`REWARDS_SIGNER_KEY`) can only call `pay(id, to, amount)` within a per-payment and per-day limit, and can pause. Only the owner's wallet can raise limits, unpause, replace the key or withdraw.

**Never paid twice:** `id` is the redemption's id and the contract refuses an id it has paid. So any crash, timeout or retry is safe.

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
| X API down or out of credit | "Checking" | Claims wait | Retried, then review |
| Prices or Solana RPC down | Progress unchanged | Reading skipped | Retried after 15 min |
| Server key stolen | Payouts paused | Loss is capped at the contract's daily limit | Owner calls `pause`, then `setPayer` |

Each worker run compares the contract's `totalPaid` with our book. If the contract has paid **more**, redemptions close by themselves and an alert goes out.

**Backups:** `npm run db:backup -- <folder>` writes every table to one compressed file; `npm run db:restore -- <file>` loads it into an empty, migrated database. The file holds user data: keep it off the repo and out of public storage. Run it daily; Neon's own history on the free plan is short.

## Tables (migration `0011_rewards.sql`)

`reward_settings` (one row) · `reward_campaigns` · `reward_users` · `reward_identities` (keyed hashes: one X account or Privy account, once) · `reward_invites` · `reward_claims` · `reward_holds` · `reward_readings` · `reward_ledger` · `reward_redemptions` · `reward_admin_log`.

Deleting an account deletes its points. Redemptions stay without the user, because money left the pool. The keyed hash stays, so deleting and rejoining can't earn twice; such accounts are blocked until an admin allows them.

## Turning it on

1. Run the migration. 2. Set `REWARDS_ENABLED=1`. Points now work; Redeem says "Opens soon".
3. For X: turn on Twitter/X login in the Privy dashboard, add the four X keys.
4. For money: deploy the pool (`contracts/script/DeployRewardsPool.s.sol`), set `REWARDS_POOL_ADDRESS`, `REWARDS_POOL_BLOCK` and `REWARDS_SIGNER_KEY`, fund the pool, give the signer a little USDC for gas, then open redemptions in admin.

Before step 4, ask a lawyer about paying rewards in the countries you serve.
