# Ownback on Reddit: one post per subreddit

The app is live at **app.ownback.tech** and free for the first 1,000 people. Ownback takes no fee; market and network fees still apply, and the app shows and caps them before each buy.

## Before you post anything

- **Post from a personal account** that has a week of real comments behind it. A new account posting a link gets filtered.
- **Read the sidebar rules on the day you post.** They change. Where a subreddit has a weekly self-promo or feedback thread, post there instead.
- **Space the posts out: one subreddit a day at most.** The same text in many subreddits at once looks like spam, and Reddit's filters treat it that way. Each post below is written for its own audience, so don't copy and paste between them.
- **Best time:** Tuesday to Thursday, 8–10 am US Eastern.
- **Stay for the first 2 hours** and reply to every comment. Thank critics and answer them honestly.
- **Never ask for upvotes**, from friends or anyone else. Reddit detects vote rings and removes the post.
- **Tag every link:** `https://ownback.tech/?utm_source=reddit&utm_campaign=<subreddit>`.
- **Keep the line "Not financial advice."** in every post that mentions shares.
- **Blur any real receipt** before you share it: name, address, card digits and order ID.

**Posted:** r/SideProject, r/solana, r/IMadeThis (2026-11-18). Their posts are kept below for reference only.

**Next, in order:** r/alphaandbetausers → r/buildinpublic → r/ethdev → r/roastmystartup → r/fintech → r/startups (weekly thread) → r/defi.

---

## 1. r/SideProject

**Flair:** none, or `Show & Tell` if offered · **Media:** 30-second screen recording (receipt → jar → approve)

**Title**
```
I spent $8,250 on Apple products in 10 years and own zero Apple shares. So I built this.
```

**Body**
```
MacBooks, AirPods, two iPhones, a Watch. I added it up: about $8,250. If that money had gone into Apple stock instead, it would be worth about $38,000 now.

I'm not going to stop buying things. But I wanted a small piece of the companies I keep paying.

So we built Ownback at ETHGlobal Mumbai:

- Snap a receipt. A model reads it and works out who's behind each item: Apple made it, TSMC built the chip, there's even some gold inside.
- 5% of the receipt goes into a USDC "jar" for each of those companies.
- When a jar fills up (you set the size, $1 to $50), you review the price and fees, then tap approve. It buys tokenized shares into your own wallet.

Nothing buys without your signature. Sign-in is Google; no seed phrase needed.

It's live, and free for the first 1,000 people: [link]

What I'd love feedback on:
1. Would you trust an app like this with $5? What would stop you?
2. Is 5% the right default, or too much?

Not financial advice. Tokenized stocks carry market risk.
```

---

## 2. r/alphaandbetausers

**Flair:** `Looking for testers` (or the subreddit's equivalent) · **Format:** they like structured posts

**Title**
```
[Testers wanted] Ownback: turn your receipts into small shares of the companies behind them
```

**Body**
```
**What it is:** Snap a receipt and 5% goes into a jar for each company behind what you bought (Apple, TSMC, gold...). When a jar is full, you approve the buy and tokenized shares land in your own wallet.

**Stage:** Live on mainnet. Free for the first 1,000 users.

**Who I'm looking for:** People who shop online a lot, are curious about investing, and don't mind using real (small) money: $5 is enough to try a full buy.

**What I want you to test:**
- Sign in with Google and scan one receipt. Did it get the companies right?
- Fill one jar and go through the approve screen. Was anything confusing?
- Anything that made you hesitate or feel unsafe.

**Platform:** Web app (works as a phone app too: Add to Home Screen).

**Link:** [link]

I'll reply to every bit of feedback here. Not financial advice; tokenized stocks carry market risk.
```

---

## 3. r/solana

**Flair:** `Development` or `Project` · **Angle:** the engineering, not the pitch. Solana users care that people never need SOL.

**Title**
```
We built a consumer app where users buy tokenized stocks on Solana without ever holding SOL
```

**Body**
```
Built at ETHGlobal Mumbai, now live on mainnet. Sharing the design because the gas part took the most thought.

**The app:** Ownback puts 5% of each receipt into USDC jars for the companies behind the purchase. When a jar is full, the user approves the buy of the matching tokenized stock (xStocks) into their own Solana wallet.

**The problem:** Our users sign in with Google. They have USDC, not SOL. Asking them to buy SOL for gas and ATA rent kills the flow.

**What we did:**
1. User's USDC sits on Arc. On approve, the user signs a withdraw that moves it over Circle CCTP to their own Solana USDC account.
2. The server builds a Jupiter swap where `payer` is our relay key. The relay co-signs and pays the fee and any rent; the user signs only as owner of the tokens.
3. Before co-signing, the server checks that the message is exactly the one it built, so the relay can't be tricked into paying for anything else.
4. The quantity we show comes from the transaction's token balance changes, not from the quote.

We never airdrop SOL to users, so there's nothing for bots to farm.

Questions for people who've done this before:
- Anyone handling relay-paid ATA rent at scale? How do you stop griefing?
- Better ways to price-check a Jupiter route before the user signs?

App: [link] (free for the first 1,000). Happy to go deeper on any part.
```

---

## 4. r/IMadeThis

**Media:** an image post works best here: a before/after of a receipt and the shares it became. Put the text in a comment.

**Title**
```
I made an app that turns your receipts into small pieces of the companies you buy from
```

**First comment (post right after)**
```
Built it with a friend at a hackathon in Mumbai. You snap a receipt, 5% goes into a jar for each company behind the product (an iPhone receipt fills Apple, TSMC and gold jars), and when a jar is full you approve the buy into your own wallet.

It's free for the first 1,000 people if you want to try it: [link]

Not financial advice. Honest feedback very welcome.
```

---

## 5. r/buildinpublic

**Flair:** `I Made This` (check that self-promo is allowed that day; some days are restricted) · **Angle:** the hackathon story and the stack

**Title**
```
Built a mainnet fintech app in 36 hours at ETHGlobal. Here's the stack and what broke.
```

**Body**
```
My teammate and I built Ownback at ETHGlobal: snap a receipt, 5% goes into jars for the companies behind what you bought, and you approve buys of tokenized shares into your own wallet.

**Stack**
- Next.js PWA, Privy for Google sign-in (gives each user an EVM and a Solana wallet)
- Node backend, Postgres on Neon
- Solidity vault on Arc (Circle's L1, USDC as gas)
- Circle CCTP to move USDC to Solana, Jupiter for the swap into tokenized stocks
- Receipts read by a private model on 0G (we never store the image)

**What broke**
- [fill in 2 or 3 real bugs, e.g. a fee check, a cross-chain timing issue, decimals]

**What I learned**
- Never use floats for money. Everything is integer micro-USDC.
- The server must never trust the client's "it worked". It reads the chain receipt first.

It's live and free for the first 1,000 users: [link]. Code walkthrough and questions welcome.
```

> Fill in the "What broke" section with real stories before posting. That section is what people upvote.

---

## 6. r/ethdev

**Rules:** strict about promotion; a technical write-up is fine. Link the verified contract, not just the app.

**Title**
```
Design review: a user-signed savings vault on Arc that bridges to Solana via CCTP
```

**Body**
```
Looking for critique on a vault design we shipped to mainnet after ETHGlobal.

**Goal:** users save USDC in per-asset "jars" and later buy tokenized stocks on Solana. Hard rule: nothing moves without the user's own signature. No keeper can spend user funds on its own.

**Flow**
1. Before the first deposit, the server prepends only the calls that are needed: `setRules` → `setSolanaRecipient` (the user's USDC token account, derived from their wallet) → `approve(vault, exactAmount)` → deposit. No unlimited approvals.
2. To buy, the user calls `withdrawCrossChain` themselves. The vault burns through CCTP to their own Solana account.
3. The backend acts only after it reads the `Withdrawn` event from the receipt. It never trusts the client.
4. The client decodes every action before showing the sign prompt, so the user sees what they're signing.

**Questions**
- Is storing one Solana recipient per user on the vault reasonable, or should it go in each withdraw call?
- Any CCTP edge cases (attestation delays, finality) that bit you in production?

Contract: [Arc explorer link] · App: [link]
```

---

## 7. r/roastmystartup

**Angle:** invite the roast. Self-awareness wins upvotes here.

**Title**
```
Roast my startup: it turns your shopping receipts into stock
```

**Body**
```
The pitch: "Own what you buy." Snap a receipt and 5% goes into jars for the companies behind it. An iPhone receipt fills Apple, TSMC and gold. When a jar is full you approve the buy and get tokenized shares in your own wallet.

What I already suspect is wrong:
- "Tokenized stocks" scares normal people, and "crypto" scares them more.
- Scanning receipts is a habit nobody has.
- 5% of a $10 order is 50 cents. Does anyone care about amounts that small?

What I need: tell me which of these is fatal, and what I haven't seen.

Live, free for the first 1,000: [link]

Go.
```

---

## 8. r/fintech

**Angle:** product and business model, for industry people

**Title**
```
Cashback gives you 1%. What if the reward were a share of the company instead?
```

**Body**
```
Most purchase rewards (cashback, points, round-ups) pay you in the merchant's or bank's currency. We're testing a different reward: equity in the company behind the product.

How Ownback works: snap a receipt, and 5% goes into a USDC jar for each company behind the items (Apple, TSMC, gold...). When a jar is full, the user approves the buy of tokenized shares into their own wallet. The user funds the jars themselves today; we take no fee for the first 1,000 users.

Where we'd like this sub's view:
- Would merchants or card issuers ever fund this instead of cashback, the way Stash or Bumped tried?
- Is tokenization the right way to do fractional ownership here, or is a broker partnership the only path to real scale?

Live: [link]. Not financial advice.
```

---

## 9. r/startups

**Rules:** links in a top-level post get removed. Use the weekly **"Feedback Friday"** or **"Share your startup"** thread (search the subreddit for the current one).

**Comment in the weekly thread**
```
**Ownback** · own what you buy · [link]

Snap a receipt and 5% goes into jars for the companies behind it (Apple, TSMC, gold). When a jar is full, you approve the buy of tokenized shares into your own wallet.

Stage: live on mainnet, free for the first 1,000 users. Built at ETHGlobal.

Looking for: honest feedback on the onboarding, and whether "receipt → stock" makes sense in 5 seconds.
```

---

## 10. r/defi

**Angle:** a real-world consumer use of DeFi rails; keep it brief

**Title**
```
A consumer DeFi app where the user never sees gas, a seed phrase, or a bridge
```

**Body**
```
Ownback hides the stack behind one idea: snap a receipt, and a slice of it goes toward shares of the companies behind it.

Under the hood: USDC jars in a vault on Arc → Circle CCTP → a Jupiter swap into tokenized stocks on Solana, with a relay paying gas. Google sign-in through Privy. Every buy still needs the user's own signature; nothing is custodial.

Curious how this sub sees it: is hiding the chain the way DeFi reaches normal people, or does it hide risks they should see?

Live, free for the first 1,000: [link]. Not financial advice.
```

---

## Reply templates for the questions you'll get

**"Is this a scam / where does my money go?"**
```
Fair question. The money stays in a vault contract on Arc in your name, and it can only move when you sign. Shares go to your own wallet, not ours. Contract: [link]. You can withdraw any time.
```

**"Why crypto? Just use a broker."**
```
Brokers have minimums, paperwork and country limits. Tokenized shares let us buy $3 of Apple for anyone, any time. The trade-off is real: tokenized shares are a newer product with their own risks, and we say so in the app.
```

**"Can I use this in the US?"**
```
Not right now. The tokenized stocks we use aren't offered to US persons, so the app blocks the US.
```
> Only use this reply if the app really does block the US. Check that before launch.

**"How do you make money?"**
```
Right now we don't: free for the first 1,000. After that, a small fee shown before every buy. Market and network fees are passed through at cost and capped.
```
> Confirm the post-launch pricing before you say this. If it isn't decided, say "we haven't decided yet; it will always be shown before you sign."
