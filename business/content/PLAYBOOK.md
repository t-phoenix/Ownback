# Ownback content playbook

The rules for the Ownback channels: YouTube, Instagram and X, all at **@ownbacktech**. Read this before you script, render, post or reply. Update it whenever a decision changes, and log the change at the bottom.

Brand assets (logo, banner, bios, the launch thread): [../socials/README.md](../socials/README.md).

---

## 1. What we are making

**The content is the product.** Each piece must be worth watching even if Ownback didn't exist. Ownback comes in only where it's the natural answer, and never as a pitch.

- **Topic:** money literacy for people who buy things. Compounding, inflation, owning versus spending, long-term portfolios, the companies behind everyday products, and money habits.
- **Audience:** people aged 18–35 who spend money every day and have never bought a share. They're curious and short on time, and they don't trust "finfluencers".
- **Tone:** a smart friend over chai: warm, a little cheeky, honest about risk. Never a guru, never hype.
- **The idea behind every piece:** *you already pay these companies; you could own a piece of them.* That's Ownback's thesis, taught rather than sold.

### Content pillars

| Pillar | Example hook | How Ownback shows up |
|---|---|---|
| **Who did you pay?** | "Your iPhone paid 6 companies. You own none." | The supply-chain map *is* the Ownback idea |
| **Spent vs. owned** | "$8,250 on Apple in ten years. $38,000 if it had been stock." | Sourced numbers only, with "past returns aren't future returns" |
| **Compounding, shown** | "Why $5 a week beats $500 once" | Small and regular beats big and rare: the jar idea |
| **Money psychology** | "Why buying feels better than owning" | Behaviour, not products |
| **Portfolio basics** | "What an index fund actually is, in 40 seconds" | Neutral education. Ownback isn't mentioned |

At least 4 in 5 pieces don't mention Ownback in the script. Ownback appears in the account name, the bio, the end card, and one line in the description.

---

## 2. Quality bar (nothing ships below it)

- **We'd rather skip a day than post something mediocre.** The schedule never forces a post.
- **The first 1.5 seconds** give a concrete, surprising claim or picture, never "Hey guys" or a logo sting.
- **One idea per Short.** If it needs two, make two Shorts.
- **Every number has a source** in the fact-check log (§8). If we can't source it, cut it.
- **Make it loop.** The last line runs back into the first so a rewatch feels seamless.
- **Scorecard before approval** (each scored 1–5, ship only if every score is 4 or more): hook, clarity, emotion, visual-voice sync, accuracy, and "would I send this to a friend?".
- **Run it past someone outside the team.** Show it to one person who doesn't know the topic. If they can't repeat the idea back, rewrite it.

---

## 3. Narration: human emotion, not a robot voice

The voice carries the feeling. A flat AI read loses viewers even when the visuals are great. Choose in this order:

1. **A real human voice (best).** A founder, or a hired voice actor. Record in a quiet, soft-furnished room on a USB or phone lav mic. Do 2–3 takes of each line and pick the best one. *Faceless doesn't mean voiceless.*
2. **A human performance in a consistent channel voice (best at scale).** A person performs the line with the right emotion and timing, then **ElevenLabs Speech-to-Speech** converts it into the fixed channel voice. The human's pauses, stresses and feeling are kept; only the voice itself (timbre) changes. Use this when the founder can't record every day or wants a voice that isn't theirs.
3. **Directed AI voice (fallback only).** ElevenLabs v3 with audio tags (`[curious]`, `[whispers]`, `[laughs]`, `[pause]`) and a Professional Voice Clone of a consenting human. Write a direction for every line (see below). Never use stock voices: they're the "robot" sound viewers recognise.

Cost reference (checked 2026-12-02; check again before paying): ElevenLabs API is about $80 per 1M characters. A 60-second Short is about 900 characters, so under $0.10 of voice per Short. Plan prices vary; check the page before choosing. Hume Octave was reported to be ending API access, so don't build on it.

### Directing the read (do this for every line)

Write the emotion and intent next to each line before recording or generating:

```
[curious, leaning in]   You've spent more on Apple than on almost anything else.
[beat]
[quiet, a little guilty] And you don't own a single share.
[pause 0.6s]
[bright, the reveal]    Ten years of AirPods... thirty-eight thousand dollars.
```

- **The feeling to aim for:** curiosity (hook) → mild discomfort (the problem) → "oh!" (the mechanism or twist) → calm confidence (what it means) → an open question (the loop or the comment prompt).
- **Silence before the number.** A 300–600 ms pause before every reveal. The quiet does the work.
- **Stress one word per line,** and make the visual change land on that word.
- **Speak, don't read.** Contractions, short sentences, "you", and numbers said the way people say them ("thirty-eight thousand", not "38,000").
- **Pace:** about 150–170 words per minute for Shorts. Slow down for the key idea and speed up through setup.

### How the voice and the visuals connect

These are standard multimedia-learning principles (Mayer), applied to Shorts:

- **Line up words and pictures.** A visual appears on the exact word that names it (synced to the word, never "about there").
- **Show what the voice doesn't say.** Captions show the *key word* or the *number*, not the full sentence. The picture explains; the voice tells the story. Exception: always caption every spoken word in a small burn-in for viewers watching with the sound off, and keep the big text for the key word.
- **Highlight what matters.** Use colour, zoom or a sound hit to point at the one thing that matters in each frame. Mint = gain or own; gold = value; muted grey = spent or gone.
- **Cut decoration.** Don't add stock footage or motion that doesn't explain something. Every scene earns its second.
- **Use real objects.** Use real objects (a phone, a receipt, a coin) before abstract charts. Show the chart only after the viewer cares.
- **Sound design:** low music under the voice (about −20 dB against the voice), one sound effect on each reveal, and music that drops out right before the key line.

---

## 4. Production stack

| Stage | Tool | Cost | Notes |
|---|---|---|---|
| Research, hooks, scripts, captions | Claude Code + skills `yt-viral`, `ig-viral`, `yt-script`, `yt-shorts`, `ig-reel`, `ig-carousel`, `ig-caption`, `yt-package`, `yt-retention` | Your Claude plan | A human approves every script |
| Fact check | Claude web search + the log in §8 | — | Required for every number and claim |
| Narration | §3, options 1 → 2 → 3 | $0 – about $0.10 per Short | |
| Word timing | WhisperX, or `business/intro-video/src/align.py` | $0 | Gives word timestamps to sync the visuals |
| Rendering | **HyperFrames** (Apache 2.0, HTML → video) | $0 | See the decision log, D2. Fallback: Remotion |
| Maths visuals | Manim (MIT) | $0 | Compounding curves, growth charts |
| Carousels | HTML → PNG (the same tooling as `business/socials/src/render.mjs`) | $0 | 1080×1350 |

### Remotion vs. HyperFrames (checked 2026-12-02)

| | Remotion | HyperFrames |
|---|---|---|
| License | Source-available. Free for individuals and companies of **up to 3 people**. 4 or more people means $25 per seat per month, or $0.01 per render with a $100/month minimum for automation | Apache 2.0, free forever, any team size |
| Maturity | Years old, large ecosystem (captions, transitions, Lottie, three.js) | New and fast-moving, built for AI agents |
| Quality ceiling | Same. Both render web pages to frames. Quality comes from the design and the voice, not the engine | Same |
| Fit with our files | You'd write React scenes from scratch | Our intro film is already HTML (`intro-video/src/compose.html`) |

---

## 5. Publishing (cheapest first)

**Phase 1, now: $0, about 15 minutes a week.** Each platform's own free scheduler:
- **YouTube:** YouTube Studio scheduling.
- **Instagram:** Meta Business Suite scheduler (needs a Professional account linked to a Facebook Page).
- **X:** the post composer's schedule option (check that your account tier has it).

**Phase 2, when we post more than 5 times a week:** a self-hosted **Postiz** (AGPL, free to self-host unmodified) using our own API keys.
- **YouTube Data API:** free. Uploads from an unverified Google Cloud project stay *Private* until it passes Google's audit.
- **Instagram Graph API:** free, with a daily cap on posts made through the API.
- **X API:** pay-per-use since Feb 2026, so posting costs a little per post. Fine at our volume.

**Don't pay for a scheduler** until Phase 2 is actually costing us time.

### Cadence (the ceiling, not a target)

| Channel | Format | Per week |
|---|---|---|
| YouTube | Shorts (≤60 s, 9:16) | 3 |
| YouTube | Long-form explainer (6–10 min) | 1 every 2 weeks, once the Shorts show which topics work |
| Instagram | The same Short as a Reel, plus 1 carousel | 3 + 1 |
| X | 1 thread or chart post, plus daily replies in finance conversations | 2–3 |

Make once, adapt for each platform: re-caption for each one and never cross-post with another app's watermark.

---

## 6. Comments: getting people talking

The aim is **real conversation**, which the algorithms reward and which builds trust. Use two kinds of comment ask, and only **one ask per post**.

### A. Value exchange ("comment X to get Y")

Only offer something worth having, and build it **before** the post goes live.

| Offer | Keyword | Example |
|---|---|---|
| Full list | `LIST` | "The 30 companies behind your phone, with tickers" |
| Guide (PDF) | `GUIDE` | "The $5-a-week compounding table, 1 to 30 years" |
| Calculator | `CALC` | "What your top 3 brands would have made you" |
| Website | `OWN` | Only on the occasional post about Ownback |

How it's delivered on each platform:
- **Instagram:** comment-to-DM automation. Recommended: **InstantDM** or **LinkDM** (both have free tiers; vendor-reported, checked 2026-12-02). ManyChat's free tier (25 contacts) runs out after one good Reel. The DM sends a link to a page on `ownback.tech/guides/<slug>`. **No email gate** at first.
- **YouTube:** no DMs exist. Put the link in the **pinned comment** and the description. Shorts also link a related long video. Don't auto-reply with links at scale: YouTube's spam filters hide them.
- **X:** the link goes in the **first reply** to your own post, never in the main post. No automated DMs.

### B. Organic prompts (the default, most posts)

End with an easy, personal question. Easy to answer beats clever.
- **Confession:** "What's the one brand you've spent the most on? Be honest."
- **Guess:** "Guess the number before the reveal. Comment it."
- **Choose a side:** "$10 a month in gold or in Apple? Pick one."
- **Experience:** "What's the first thing you ever bought with your own money?"
- **Tag a friend,** only when it's natural: "Send this to the friend who buys every new iPhone."

### C. Rules for replies

- Reply to every comment in the first 60 minutes (skills: `ig-reply`, `yt-comment`). Drafts are fine, but **a human posts them**.
- Pin the best viewer comment, not our own (except the link comment on YouTube).
- Turn good questions into the next Short ("You asked…").
- **Never:** fake accounts, bought comments, comment pods, "comment YES"-style bait with no payoff, or arguing with critics. Meta and YouTube push down content that fishes for engagement. A value exchange is fine; begging for engagement isn't.

---

## 7. Compliance (non-negotiable)

- **Openly Ownback.** Every account says it's run by Ownback. We never pose as an independent creator.
- **Education, not advice.** No buy or sell calls, no "you should", no target prices, no promised returns.
- **Past returns** always come with "past returns don't predict future returns" on screen or in the voice.
- **Standard description line:** `Education, not financial advice. Investing carries risk, including loss of capital. Made by Ownback.`
- **Crypto and tokenized stocks:** Ownback uses USDC and tokenized stocks, which may count as crypto under the advertising rules where the team is based and where the content is seen. **Open question Q-C1:** get a qualified person to confirm the required disclaimer before any post mentions Ownback's product.
- **SEBI:** its 2026 social-media rules apply to SEBI-*registered* firms. Ownback isn't one, so we never claim registration and never take payment from registered firms for posts.
- **AI disclosure:** tick YouTube's "altered or synthetic content" box and use Instagram's AI label whenever a voice imitates a real person or the visuals show realistic events that didn't happen.
- **Privacy:** never show real receipts, wallets, addresses or faces of anyone who hasn't agreed in writing.

---

## 8. Workflow for each piece

1. **Idea:** taken from a pillar and the hook bank; check it isn't already made (see `log.md`).
2. **Script:** with the per-line directions (§3). A human approves it.
3. **Fact check:** each claim gets a source URL and the date checked in `log.md`.
4. **Voice:** recorded or generated, then timed to the word.
5. **Render:** check a contact sheet of frames for empty, cut-off or unreadable scenes.
6. **Scorecard (§2):** ship only if every score is 4 or more.
7. **Package:** title, cover, caption, one comment ask, pinned comment, description line (§7).
8. **Schedule (§5).**
9. **Replies:** reply in the first hour (§6C).
10. **Review on day 3:** a hit (3× our normal views or more) gets a remake with a new hook; a flop (half our normal views or less) becomes a rule in §9.

---

## 9. Lessons from our own data

_Empty until we have results. Add one line per lesson: date, video, what we learned, the rule._

---

## 10. Decision log

| # | Date | Decision |
|---|---|---|
| D1 | 2026-12-02 | Don't adopt BitsLogicReelAutomation (no license, missing video engine, YouTube only). Copy its ideas instead: hook bank, fact-check loop, human approval, day-3 lessons |
| D2 | 2026-12-02 | Render with HyperFrames (Apache 2.0, reuses our HTML intro tooling, no cost when the team grows). Switch to Remotion only if the pilot hits a limit |
| D3 | 2026-12-02 | Narration order: real human voice → human performance through Speech-to-Speech → directed AI voice. Never stock voices |
| D4 | 2026-12-02 | Publishing starts on each platform's free scheduler. Self-hosted Postiz once we post more than 5 times a week |
| D5 | 2026-12-02 | Comment funnels: InstantDM or LinkDM on Instagram, pinned link on YouTube, first-reply link on X. One ask per post |

## Open questions

- **Q-C1:** the required crypto/VDA and tokenized-stock disclaimer for where the team is based and where the content is seen. Needs a qualified person.
- **Q-C2:** who narrates: a founder voice or a hired voice actor? Is the channel voice cloned, and from whom (with written consent)?
- **Q-C3:** ~~which countries we make content for~~ **Decided 2 Dec 2026:** borderless. Examples in $, no country targeting, and the only availability line is "not offered to US persons".
- **Q-C4:** the first two lead magnets to build (suggested: "Companies behind your phone" list, compounding table).
