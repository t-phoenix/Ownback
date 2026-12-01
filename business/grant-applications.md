# Ownback · Grant applications

Checked **20 Nov 2026**. This updates the "Where to apply" section of [funding-roadmap.md](funding-roadmap.md) (10 Nov) and adds ready-to-paste answers. Many amounts come from third-party listings, so **open each link and confirm the terms before you apply.**

Fill in everything marked `[FILL: …]` once, and every answer below becomes copy-paste ready.

---

## 1 · Where to apply now

### Open: apply this week

| # | Program | Amount | Fit | Link | Notes |
|---|---|---|---|---|---|
| 1 | **Solana Foundation & CoinDCX India Instagrant** (Superteam India) | Up to $15k USDC | India-based, Solana consumer app | https://in.superteam.fun/instagrants/solana-foundation-coindcx-india-grants | Anyone based in India can apply. Reply in about 72h. **Start here.** |
| 2 | **Superteam Moonshot Fund** | $20k one-time (per roadmap; confirm) | Consumer app aiming to bring thousands of users on-chain | https://in.superteam.fun/instagrants/moonshots | Confirm it's still open on the page |
| 3 | **Circle Developer Grants** (Cohort 2, covers Arc) | $10k–$100k USDC, paid on milestones | The vault and jars run on Arc; CCTP; USDC | https://www.circle.com/grant | Needs a working product, a roadmap and a video of the Circle integration. Very competitive: one listing counted 925 proposals and 14 accepted as of 1 Nov |
| 4 | **Solana Foundation grants** | Rolling; reported $35k–$60k, milestone-based | Buys settle on Solana via CCTP + Jupiter | https://solana.org/grants | Review in about 1 week, decision in about 3 |
| 5 | **0G Ecosystem Growth Program** | $10k–$1M+, rolling, early applicants first | Receipt reading runs on 0G private models | https://www.0gfoundation.ai/ecosystem · https://0g.ai/blog/0g-ecosystem-program | The **Apollo Accelerator** (up to $2M, https://0g.ai/accelerator) listed a deadline of 11 Nov; check if it's still open |
| 6 | **Golem Ecosystem Fund** (covers Arkiv builders) | Funded from staking rewards | Registry and proofs are written to Arkiv | https://golem.network/ecosystem | No 2026 Arkiv-specific round found |
| 7 | **Arc Builders Fund** (Circle Ventures, equity) | Discretionary | Arc settlement, off-chain assets | https://www.circle.com/blog/introducing-the-arc-builders-fund | Waitlist; this is investment, not a grant |

### Closed or not found (don't spend time on these yet)

| Program | Status |
|---|---|
| Arc Microgrants ($500) | Closed 14 Oct 2026 |
| Alliance ALL19 | Regular admission listed as closing 18 Nov 2026. Check alliance.xyz/apply for late or next-cohort entry |
| Colosseum | Crypto World's Fair (14 Sep–12 Oct) is over; no next hackathon date published yet. Watch https://colosseum.com |
| **MagicBlock** | No open MagicBlock grant was found in search. The VIP Builder Program closed on 31 Jul 2026. If you're applying through a link you already have, use it; otherwise check MagicBlock's site and X for the current form |
| Jupiter DAO grants | Nothing current found |
| Ethereum Foundation ESP | Open, but a weak fit unless Ownback builds a public good (for example, an open receipt-to-ticker standard) |

**Suggested order:** 1 → 3 → 4 → 5 → 2 → 6. Superteam India is the fastest yes. Circle and Solana are the biggest fits for the stack.

---

## 2 · Fill these in once

| Field | Value |
|---|---|
| Founder name(s) and role(s) | [FILL: e.g. Abhinil Agarwal, founder, product + engineering] |
| Team size | [FILL: solo or N people] |
| Location | [FILL: city], India |
| Legal entity | [FILL: none yet / name and country] |
| Email for the program | [FILL: team address, not personal] |
| Live users so far | [FILL: number of sign-ups / number who made a real buy] |
| GitHub | https://github.com/t-phoenix/Ownback [FILL: confirm it's public] |
| X | https://x.com/ownbacktech |
| Website / app | https://ownback.tech · https://app.ownback.tech |
| Demo video (2:03) | [FILL: YouTube link] |
| Intro video | [FILL: YouTube link] |
| Pitch deck | `business/pitch-deck/Ownback · Own what you buy.pdf` [FILL: hosted link] |

### On-chain proof (verified in the repo's tx log)

| What | Link |
|---|---|
| OwnbackVault on Arc mainnet | https://explorer.arc.io/address/0x273104299Bb7795aC06ef1cAac59C88E3EFEB864 |
| Solana buy relay (pays gas so users never need SOL) | https://solscan.io/account/DakifiCe43yFhZTctiAEMh4bRT7ZYwFJbBC7fMsMARwN |
| Mainnet buy: USDC lands on Solana via CCTP | https://solscan.io/tx/2h42DGVD2s3Z2a7jCQ6MsD2TjF4keQcsf5Bi5XH9NvWDjcZoqX8FcmbaQqmyBsgJHHKpN2pDDUEQEpwuhZ7Q6zYD |
| Mainnet buy: Jupiter swap USDC → AAPLx | https://solscan.io/tx/z8KApSXD4pjJBSokMvfRJqbcr7ChNjbGndwDv2XLoCUDNM1to8CfG8H23poEZCTmHsHb8j1h4hiySbNiyqZ3wxr |

---

## 3 · Answer bank

Each answer has a short version (for one-line fields) and a long version (for text boxes). Swap in your `[FILL]` values.

### Project name and one-liner
**Ownback: own what you buy.**
> Snap any receipt and a small share of the purchase goes into USDC jars; when a jar is full, you approve a buy of tokenized shares of the companies behind the product, straight into your own wallet.

### What problem are you solving?
**Short:** People pay the world's biggest companies every day and own none of them.
> I've spent about $8,250 on Apple products in ten years. Put into Apple stock instead, that money would be worth around $38,000 today. Most people, especially in India, have no easy way to own US companies: brokers have minimums, paperwork and forex fees, and nothing links what you buy to what you could own. Cashback pays 1% in the merchant's own currency and encourages more spending. Ownback turns spending into ownership.

### What does the product do? How does it work?
> 1. Sign in with Google. You get your own wallets on Arc and Solana; no seed phrase needed.
> 2. Snap a receipt. A private AI model on 0G reads it and finds who's behind each item: an iPhone points to Apple (who made it), TSMC (who built the chip) and the gold and copper inside.
> 3. A share of the purchase (default 5%, adjustable from 2% to 10%) goes into a USDC jar for each of those companies, in a vault contract on Arc.
> 4. When a jar is full (you choose the size, $1 to $50), the app shows the price, maximum slippage and fees. You approve, and the money moves through Circle CCTP to your own Solana account, where a Jupiter swap buys the tokenized shares.
> 5. Ownback's relay pays the Solana gas, so you never need SOL. Nothing ever buys without your signature, and the shares are always in your own wallet.

### What's built so far? (traction)
> Ownback started at ETHGlobal Mumbai 2026 (hacking ran 5–7 November) and is now live on mainnet at app.ownback.tech, free for the first 1,000 users.
> - A vault contract on Arc mainnet holds every user's jars; only the user's own signature can move money out.
> - End-to-end buys work on mainnet: Arc → Circle CCTP → Solana → Jupiter → tokenized Apple (AAPLx) in the user's wallet. The links are in the on-chain proof table.
> - 834 tokenized-stock mints are verified against three independent sources (issuer list, index, on-chain read) before the app will buy them.
> - A marketing site, a 2-minute demo film and an intro film; launch posts on X and Reddit.
> - Users: [FILL: sign-ups, buyers, receipts scanned].

### Why is this different from other "stock back" apps?
> Several apps now give tokenized-stock rewards (SP3ND Stockbacks, Crumbs, Bitget Wallet's Assetback). Ownback differs in four ways:
> 1. **The whole supply chain, not just the brand.** An iPhone receipt builds a position in Apple, TSMC and the metals inside it.
> 2. **The user's own money, in self-custody.** No reward token and no merchant funding. Bumped proved merchant-funded rewards die when merchants stop paying.
> 3. **Any receipt from any shop**, read by AI, not one card or a partner list.
> 4. **India and emerging markets first**, where none of the others focus.

### Why this chain / ecosystem? (adapt per program)
- **Solana:** "Every buy settles on Solana: USDC arrives through CCTP, Jupiter routes the swap, and the shares are SPL tokens from xStocks. Solana is where the tokenized stocks with real liquidity live, and its fees let us buy $1 positions profitably. Our relay pays gas so mainstream users never touch SOL."
- **Circle / Arc:** "Arc is Ownback's settlement layer. Every jar is USDC in our vault on Arc, gas is paid in USDC, and CCTP V2 moves funds to the buying chain. Sub-second finality and USDC gas mean a user's savings never touch a volatile token."
- **0G:** "Receipt reading and product-to-company matching run on 0G's private models in a TEE, so we never store receipt images and every match has a verifiable request ID. Without 0G, no purchase can become a share."
- **Arkiv:** "The verified asset registry and buy proofs are written to Arkiv, so anyone can check which mint we bought and why."
- **MagicBlock:** [FILL: what you'd build with MagicBlock, e.g. real-time jar balances or instant in-app price updates using Ephemeral Rollups. Only claim what you plan to build.]

### Origin story / anything else
> Ownback started at ETHGlobal Mumbai 2026. I built the first version during the hackathon, which ran from 5 November (9 pm IST) to 7 November (9 am IST): 36 hours from idea to a working app on mainnet. When it ended I didn't stop. I came back home and kept building until the app was complete: live mainnet buys, a marketing site, demo and intro films, and an open launch that's free for the first 1,000 users. This isn't a weekend project for me; I want to build Ownback for the long term.

### What will you use the grant for? (milestones)
Adjust the amounts to the program's range. Example for a $15k grant:

| Milestone | Deliverable | Timing | Budget |
|---|---|---|---|
| 1 · First 100 users | Closed beta in India; 40+ real buys; weekly metrics published | By 31 Dec 2026 | $4k (relay gas and account rent, infra, referral credits) |
| 2 · Legal and safety | Written legal opinion on tokenized stocks for Indian users; geo-blocking of excluded regions; external review of the vault contract | By 31 Jan 2027 | $6k |
| 3 · 1,000 users | Public launch, referral programme, campus ambassadors with Superteam chapters; 300 monthly active buyers | By 31 Mar 2027 | $5k |

For Circle and Solana (larger grants), add: "Milestone 4 · Gmail auto-receipts and more issuers (Ondo on Solana) for wider stock coverage", and put the audit of the vault contract in its own milestone.

### Business model
> A small buy fee (0.5–1%) on each jar buy, shown inside the user's fee cap before they sign; a platform fee on swaps through Jupiter's integrator program; later, a premium plan (Gmail auto-receipts, more jars, family jars) and partner deals with stock-token issuers. No token.

### Risks and how you handle them
> - **Regulation:** tokenized stocks aren't offered to US persons, so we block them; we're getting a written opinion for Indian users before scaling beyond the beta.
> - **Issuer risk:** we only buy tokens whose address is confirmed by three independent sources, and we check price, liquidity and fees before every buy.
> - **Smart contracts:** users sign every buy themselves; the vault can only send money to the user's own accounts; an external review is part of the milestones.

### Team
> [FILL: name, background, what you built before, links]. Built Ownback end to end: contracts, backend, app, AI pipeline and launch materials.

### Open source?
> Yes, MIT licence: https://github.com/t-phoenix/Ownback [FILL: confirm public]

---

## 4 · Program-specific notes

| Program | What reviewers look for | Lead with |
|---|---|---|
| Superteam India | India-based team, Solana usage, a clear small milestone | The Solana leg, the 100-user beta milestone, India focus |
| Circle | Arc as the settlement layer, a working product, a video of the Circle integration | The vault on Arc, CCTP V2, USDC gas; record a 60-second clip of a deposit and buy |
| Solana Foundation | Ecosystem impact, users brought on-chain, open source | Gasless onboarding (Google sign-in, no SOL), tokenized-stock volume through Jupiter |
| 0G | Real use of 0G compute in the main flow | Receipt reading on 0G TEE models; request IDs in the proof trail |
| MagicBlock | A real use of Ephemeral Rollups | Only the feature you actually plan to build; fill in the MagicBlock line above first |
