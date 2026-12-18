# Ownback content playbook

The rules for the Ownback channels: YouTube, Instagram and X, all at **@ownbacktech**. Read this before you script, render, post or reply. Update it whenever a decision changes, and log the change at the bottom.

Brand assets (logo, banner, bios, the launch thread): [../socials/README.md](../socials/README.md). The automated engine that applies these rules: [PIPELINE.md](PIPELINE.md). How each video is crafted, step by step: [STUDIO.md](STUDIO.md) (built 2026-12-03, D23).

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

At least 4 in 5 pieces don't mention Ownback in the script. Ownback appears in the account name, the bio, the end card, and one line in the description. **Until Q-C1 is answered, no script mentions Ownback's product at all** (the engine's `mentionsProduct` flag stays off).

### Brand world (how a faceless channel gets recognised)

- **Series, not one-offs.** Every video belongs to a named series with its own opening look and its own playlist:
  - **Who Did You Pay?**: the companies behind a product
  - **Spent vs. Owned**: what the money would be worth
  - **Money Myths**: a myth stamped TRUE or FALSE
  - **Compounding, Shown**: the maths, made visible
  - **You Asked**: answers to viewers' questions

  Series make viewers binge, return and subscribe.
- **The jar** is our recurring character. It appears in every video, in a different role each time.
- **The sonic logo:** a coin "clink" on every reveal. The same sound everywhere becomes the brand.
- **Look:** dark green background, mint for gain and owning, gold for value, muted grey for money spent or gone. One typeface family. The Slice mark sits only on the end card.
- **The covers** form a consistent grid: one big number or word, the series tag and the jar.
- **One voice** (§3), for every video, forever.

---

## 2. Quality bar (nothing ships below it)

- **We'd rather skip a day than post something mediocre.** The schedule never forces a post.
- **The first 1.5 seconds** give a concrete, surprising claim or picture, never "Hey guys" or a logo sting.
- **One idea per Short.** If it needs two, make two Shorts.
- **Every number has a source** in the fact-check log (§8). If we can't source it, cut it.
- **Make it loop.** The last line runs back into the first so a rewatch feels seamless.
- **Scorecard before approval** (each scored 1–5, averaged over the 3 critic viewers): hook, clarity, emotion, visual-voice sync, accuracy, and "would I send this to a friend?". **Pass: hook 4 or more, every other score 3.5 or more** (D17). If no draft passes after 3 tries, the best one goes to the human tap flagged *below bar*, with the critic's notes; the human decides.
- **Pass the critic panel.** Three simulated viewers (skeptic, beginner, scroller) must be able to repeat the idea back. Then a human taps Approve ([PIPELINE §7](PIPELINE.md#7-the-tap-and-the-trust-ladder)).

---

## 3. Narration: human emotion, not a robot voice

The voice carries the feeling. A flat AI read loses viewers even when the visuals are great. **We don't record and we don't pay a subscription (D10).** The channel voice is **Chatterbox Turbo** (MIT license, runs free on our Mac), cloned from a reference clip of a **blend of Kokoro's synthetic voices** (Apache 2.0). It's a voice that belongs to no real person, so it needs no consent or license, and it's unique to Ownback. Kokoro alone is the fallback ([PIPELINE §2](PIPELINE.md#2-the-voice-free-expressive-and-ours)).

- **The voice is "june"** (D15): Kokoro `af_heart` 50% + `bf_emma` 50%, read by Chatterbox Turbo. Warm, curious, neutral international English. **One voice on every series and every platform.** It is the channel's sonic identity, like the jar is its visual one.
- **Emotion comes from direction.** Each line's direction maps to inline tags (`[chuckle]`, `[sigh]`, `[surprised]`), sampling temperature and inserted pauses. Turbo ignores the old exaggeration setting.
- **Generate 3 takes per line;** keep the most expressive take whose transcript matches the script exactly.
- **Never** clone a real person without written consent, and never invent a named AI "host" pretending to be a person. The description says "Narrated with an AI voice."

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

### 3b. Captions, pacing and edit

These are starting values. The engine's bandit tunes them from our own results (PIPELINE §4).

- **The first frame is the hook.** Text and picture are visible at frame 0: no fade-in, no logo.
- **Captions:** burned in, word by word, 2–4 words on screen at a time. Bold sans-serif, white with a dark stroke. The stressed word is in mint (gain) or gold (value) and slightly larger. Numbers are always shown as digits.
- **Safe zone:** no text in the bottom ~20% or the right ~15% of the frame, where the YouTube and Instagram buttons and captions sit. Code checks this before every render.
- **Pacing:** a visual change every 1.5–2.5 s. Slow down only for the key reveal.
- **Length:** start at 30–45 s and let the bandit learn.
- **Loop:** the last frame and line lead back into the first.
- **Music:** only tracks whose license allows commercial use on social media (for example Pixabay Music). Store the license proof in `engine/music/` with each track. Check every new track for Content ID claims before it enters the rotation.
- **Also upload the `.srt`** so YouTube's captions and search use our exact words.

---

## 4. Production stack

| Stage | Tool | Cost | Notes |
|---|---|---|---|
| Research, hooks, scripts, captions | Claude Code + skills `yt-viral`, `ig-viral`, `yt-script`, `yt-shorts`, `ig-reel`, `ig-carousel`, `ig-caption`, `yt-package`, `yt-retention` | Your Claude plan | A human approves the finished video, not the script |
| Numbers | Twelve Data API + code | $0 | Models never type a figure; code computes it |
| Fact check | Claude web search + the log in §8 | — | Required for every number and claim |
| Narration | Chatterbox Turbo, local, cloned from a Kokoro voice blend (§3) | $0 | Kokoro alone as the fallback |
| Word timing | WhisperX, or `business/intro-video/src/align.py` | $0 | Gives word timestamps to sync the visuals |
| Rendering | **Our own HTML → video renderer** (Playwright frames + ffmpeg, the intro-video method), [engine/render/](engine/render/) | $0 | D16. HyperFrames or Remotion only if it hits a limit |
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

The engine posts straight through each platform's own API (D7). No scheduler subscription, no Postiz server.
- **YouTube Data API:** free. Uploads from an unverified Google Cloud project stay *Private* until it passes Google's audit, so submit the audit on day 1.
- **Instagram Graph API:** free for our own account (development-mode app, our account as tester), with a daily cap on API posts far above our volume.
- **X API:** pay-per-use since Feb 2026; under $1 a month at our volume.

Details: [PIPELINE §8](PIPELINE.md#8-publish-seo-and-metadata).

### 5b. SEO and metadata

Shorts are mostly discovered in the feed (retention and loops), so search is a second channel. Keep metadata light and consistent; don't stuff keywords.

- **Say the topic keyword aloud in the first 5 seconds,** and upload the `.srt`.
- **Title:** 40–70 characters, keyword first, the same promise as the spoken hook. No hashtags in the title.
- **Description:**
  - one keyword sentence
  - 1–2 lines on what you'll learn
  - the guide link
  - `Education, not financial advice. Investing carries risk, including loss of capital. Made by Ownback. Narrated with an AI voice.`
  - 3 hashtags: the series tag, the topic, and `#Shorts`
- **Playlist:** every video goes into its series playlist.
- **Instagram:** the keyword in the caption's first line, alt text describing the visual, 3 hashtags at most.
- **X:** no hashtags or 1 at most. The link goes in the first reply.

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

- Reply to every comment in the first 60 minutes (skills: `ig-reply`, `yt-comment`). Only thanks, praise and emoji get automatic replies. Questions and anything close to money advice are drafted and **a human approves them** in the daily batch ([PIPELINE §9](PIPELINE.md#9-engage)).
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

The engine runs every step; see [PIPELINE.md](PIPELINE.md) §2–§10. In short: sense signals → idea bank → pick (bandit) → hooks → script → numbers from code → fact check → compliance lint → originality check → voice → timing → scenes → render → frame QA → critic panel → package → **one human tap** → ready queue → publish → engage → measure on day 1, 3 and 7 → learn. Every fact-check source goes in `log.md`.

---

## 9. Lessons from our own data

_Empty until we have results. The engine adds a rule only after 3 or more videos support it ([PIPELINE §10](PIPELINE.md#10-measure-and-learn)). One line per rule: date, the rule, evidence (episode ids), review date._

---

## 10. Decision log

| # | Date | Decision |
|---|---|---|
| D1 | 2026-12-02 | Don't adopt BitsLogicReelAutomation (no license, missing video engine, YouTube only). Copy its ideas instead: hook bank, fact-check loop, human approval, day-3 lessons |
| D2 | 2026-12-02 | Render with HyperFrames (Apache 2.0, reuses our HTML intro tooling, no cost when the team grows). Switch to Remotion only if the pilot hits a limit |
| D3 | 2026-12-02 | ~~Narration order: real human voice → human performance through Speech-to-Speech → directed AI voice~~ Replaced by D6 |
| D4 | 2026-12-02 | ~~Publishing starts on each platform's free scheduler; Postiz later~~ Replaced by D7 |
| D5 | 2026-12-02 | Comment funnels: InstantDM or LinkDM on Instagram, pinned link on YouTube, first-reply link on X. One ask per post |
| D6 | 2026-12-02 | ~~No recording (no time or budget). The channel voice is an ElevenLabs Voice Library voice-actor clone on a paid plan, with a backup voice; directed with v3 tags; 3 takes per line, auto-picked~~ Replaced by D10 |
| D7 | 2026-12-02 | Fully automated pipeline ([PIPELINE.md](PIPELINE.md)). Publishing goes straight to the YouTube, Instagram and X APIs. The only human step per video is one Telegram tap, made lighter by the trust ladder |
| D8 | 2026-12-02 | Quality comes from a hand-built visual template library, reused with new data, and the Ownback jar as the recurring visual motif |
| D9 | 2026-12-02 | The engine optimises a normalised score (retention, shares and saves, subs, comments), not raw views. Rules need 3 or more supporting videos |
| D10 | 2026-12-02 | Replaces D6. The voice is free: Chatterbox Turbo (MIT), local, cloned from a Kokoro (Apache 2.0) voice blend that belongs to no real person. Kokoro alone is the fallback. No ElevenLabs |
| D15 | 2026-12-02 | The channel voice is **june** (Kokoro `af_heart` 0.5 + `bf_emma` 0.5 → Chatterbox Turbo on CPU), chosen by ear from 5 blends. One voice for all series: rotating voices does nothing for YouTube's checks (they judge repetitive, templated content, not the voice) and costs brand recognition. A second voice is allowed only as a character inside a video (e.g. reading a viewer's question in You Asked), never to make videos look less alike |
| D11 | 2026-12-02 | Claude tokens only for judgement: 1 writing call, 1 fact-check call and 1 critic call per video, plus cheap daily and weekly calls (~40k tokens per video). Rendering, voice, numbers, layout QA (DOM checks, not vision) and scheduling are plain code |
| D12 | 2026-12-02 | The watchlist updates itself weekly (momentum, outlier rate, relevance, activity): join after 2 weeks in the top 30, leave after 4 weeks in the bottom 5 or 30 days silent, 40 channels at most. IG and X watching is off until YouTube shows results |
| D13 | 2026-12-02 | Brand world: 5 named series with their own playlists, the jar in every video, a coin "clink" sonic logo, consistent covers |
| D14 | 2026-12-02 | No n8n and no paid renderer: Node scripts on the Mac (launchd) rendering locally. About $1/month on top of the Claude plan |
| D16 | 2026-12-02 | Refines D2. The pilot renders with our own HTML templates, screenshotted frame by frame by Playwright and muxed by ffmpeg, the method the intro video already used. No new dependency; same HTML-to-video idea as HyperFrames. Switch only if this hits a limit |
| D17 | 2026-12-03 | The critic bar is hook ≥ 4 and every other score ≥ 3.5 (was all ≥ 4). After 3 drafts with no pass, the best draft goes to the tap flagged "below bar" instead of being dropped. Why: 9 Apple drafts plateaued at 3.0–3.3 with the 3 viewers asking for opposite fixes, at ~60k tokens a round. The human tap stays the final gate |
| D20 | 2026-12-03 | Replaces D19's schedule. **One video a day.** 04:00: research in plain code (YouTube watchlist outliers, FRED facts, Google News, saved prices) → 1 Sonnet call writes 3 candidates from a sourced fact sheet → code checks, a mechanical fact check (every number is a cited fact; no web search) and a uniqueness gate (no subject reused within 30 days, no series or opening format twice in a row, no near-duplicate titles) → 1 Haiku call ranks → up to 3 videos go to Telegram. The human taps one; it uploads for the next best posting hour (from when the watchlist's winners were posted). About 25k tokens a day |
| D29 | 2026-12-07 | **Growth over views: every Short is built to win followers (owner asked).** Our two country comparisons earned 75% of all views, so: (1) **a daily country series, "Where Does Your Country Rank?"**: one episode goes public every schedule day (it leads the first run of the day; the next run tries again if it stays Private), countries ranked on one World Bank scale (10 scales now: income, inflation, stock market, unemployment, savings, bank accounts, loan rates, household spending, remittances, GDP; 28 countries). Episodes are numbered "Part N" (title, Instagram caption, X post), counting only the ones that go public, because a numbered series gives people a reason to follow; no number is spoken. Each ends "comment your country"; countries named in comments or in today's headlines get priority. Countries may recur across videos; a scale may not be re-ranked within 7 days. (2) The writers' room also scores **identity** (a viewer finds themselves or their country) and **debate**; ideas below 3 on identity are dropped (lessons exempt). Every CTA gives a reason to follow. (3) The vision critic also scores **first_second** (the number is readable at frame 0), a gate like stop_scroll; the 3.2 average bar is unchanged. (4) **Learning scores followers:** subscribers per 1,000 views when Analytics is connected, otherwise reach and reactions across YouTube, Instagram and X; followers on all three are logged daily. (5) The channel posts each Short's ask as its first comment. (6) **Critic test:** at most one near-miss the critic rejected (frames not empty, readable) goes public per day, 3 hours after the top pick, so we learn whether the critic matches viewers. (7) **Instagram carousel** once a day (the best-watched public Short's kit, as silent 5-second slides, because the API takes images only from a public URL). (8) **X:** every 2nd post is the cover image instead of the video, to compare; a daily reply kit (`out/x-replies.md`) the owner posts by hand. (9) New series playlists are public. Not built: long-form every 2 weeks, shorter videos (wait for retention data) |
| D28 | 2026-12-06 | Replaces D22's YouTube-only rule; revives D21's posters. **Instagram and X cross-post what is public on YouTube.** Every Short public on YouTube goes out as a native video (Instagram Reel with `ig.caption`, X post with `x.post`, no link), oldest first, at most one post per platform per hour: the backlog drains one an hour, then each new Short follows within the hour of going public on YouTube. Private videos never go out. Posting runs on the 30-minute check (`social.mjs`); the owner connects each account once. |
| D27 | 2026-12-05 | Replaces D25's six windows. **10 Shorts a day in five runs of 2**: three runs between 03:00 and 11:00 IST (windows 03-05, 05-07, 07-11) and two between 11:00 and 03:00 (11-19, 19-03). The schedule day runs 03:00 to 03:00, so the evening run may finish after midnight. Still only when the Mac is idle; a missed window is made up by the later ones. Possible because YouTube now counts uploads in their own bucket (100 a day, 1 unit each) instead of 1,600 units from the shared 10,000. Each run still schedules one video public and keeps the rest Private, and every other video is a Money 101 lesson. |
| D26 | 2026-12-04 | **The pipeline as agents.** Added: a weekly virality + competitor agent (what outliers share, gaps with demand; Indian finance channels added to the watchlist), an SEO agent (real YouTube searches for phrasing and tags), a title + thumbnail agent (5 titles, 4 thumbnail texts, code picks), a repurposing kit per video (caption, X post, 5-slide carousel; not posted, D22 stands), a comment agent that auto-replies only to praise, questions and disagreement with replies that pass code checks (no numbers, links, advice or mentions; at most 8 a day; the rest held for the owner), and a one-page week plan with run health. **World track (7 lessons):** why many investors hold some US stocks, how Indians invest abroad (RBI's LRS limit), rupee vs dollar, the biggest companies, one stock vs an index, gold, commodities. Framed as education with risks and survivorship stated, never as a recommendation |
| D25 | 2026-12-04 | Replaces D24's two windows. **Runs every 4 hours** (00, 04, 08, 12, 16, 20), still 5 a day (YouTube's quota fits 5) and still only when the Mac is idle: each window makes its share of what is left, so a missed window is made up and one is spare. **Money 101:** videos 1, 3 and 5 of each day teach the next lesson of a 34-lesson curriculum (what money is, money vs currency vs wealth, asset classes and their size, stocks, bonds, index funds, how to start, building a portfolio), ordered for teaching and checked against YouTube search demand; the rest stay on timely data. Lesson numbers come only from sourced reference facts (Savills, SIFMA, World Gold Council, Gallup, ICI, IRS, Federal Reserve History, Damodaran) or live data (FRED, CoinGecko). New 3D shots for explainers: share (donut), flow (money moving step by step), timeline (eras) |
| D24 | 2026-12-04 | **5 Shorts a day, in two windows, only when the Mac is idle.** Windows: 01:00-07:00 and 14:00-24:00 (after YouTube's quota reset); each run makes what the day still lacks, so a missed window is caught up by the other. A run starts after 10 idle minutes with the processor not busy, and makes videos at low priority. Captions are uploaded only for the scheduled video (it fits 5 uploads in YouTube's quota; all videos have captions burned in). **Better creatives from asset packs, not more tokens:** CC0 3D models (Kenney), Fluent 3D emoji (MIT), world maps and a 3D globe (Natural Earth), designed bar charts and studio lighting, used through the existing renderer (Remotion was considered and not adopted: it adds a licence condition and a rewrite, while the gain comes from assets). World Bank facts for global topics. Tokens: about 35k a video (Haiku for ideas and the vision critic; development trimmed). The vision critic's bar stays at 3.2 (owner's decision, 2026-12-04): a video below it is never scheduled and stays Private until the owner picks it in Studio |
| D23 | 2026-12-03 | **Every Short is made like an agency would make it (STUDIO.md).** A weekly slate sets the theme and one experiment. A writers' room pitches 20 ideas and code keeps the best 3. Each gets a research brief (the moment, viewers' own words from comments and searches, why now), 10 hooks, a beat sheet (hook, stakes, build, rehook, payoff, takeaway, one CTA, loop) and a storyboard. Videos render in 3D in one of 5 worlds; no world repeats within 4 videos, while the brand roles, fonts, june, the clink and the jar stay fixed. Music and sound effects are synthesised, so nothing is downloaded or licensed. A vision critic looks at each finished video and re-renders it once in another world if it is below the bar. A learning loop scores hook formula, world, CTA, length and series from YouTube numbers and advises the next run. Not built: b-roll (needs a Pexels key), pinned comments (the API can't pin), swipe rate (Studio only) |
| D22 | 2026-12-03 | Replaces D20's Telegram pick and parks D21. **No Telegram, X or Instagram for now: YouTube only.** Each run uploads its videos straight to YouTube, each with a hook thumbnail (its own `thumb_text` line, rendered 1080×1920). Daily mode: the top-ranked video is scheduled for the next best hour and goes public by itself; the others stay Private, and the human swaps or unschedules in Studio. The engine moved to `~/ownback-jobs/content/engine` (macOS blocks background jobs from `~/Desktop`); launchd checks every 30 minutes and the code decides if a run is due. A test phase runs every 2 hours, 1 Private video per run, for 3 runs, then daily at 04:00. Runs stop before spending tokens when YouTube's upload quota (about 4 a day) is used up |
| D21 | 2026-12-03 | _Parked by D22._ **X and Instagram post the picked Short at the same best hour as YouTube.** Native video on each, no cross-links. X: OAuth 2.0, pay-per-use (~$0.015 a post; links cost ~$0.20, so no link reply). Instagram: a Professional account linked to a Facebook Page, posted through Facebook Login for Business (the only login that uploads a local file). Neither API schedules, so the 5-minute Telegram poll posts when due; 3 tries, then a Telegram alert |
| D19 | 2026-12-03 | Automated mode is on (`engine/auto.mjs`, launchd, Mon/Wed/Fri 05:00, at most 3 a week). Until the Telegram tap is built, **YouTube Private uploads are the review queue**: nothing goes public until a human makes it public in Studio. When no brief is queued, one Sonnet call writes the next one |
| D18 | 2026-12-03 | No Apple examples in the first Shorts: Apple already carries the intro and demo videos. The first Short is a fresh idea (see `engine/briefs/`) |

## Open questions

- **Q-C5 (2026-12-18):** most Shorts get under 10 views. Proposed reset (pause the 10-a-day engine, 3 human-reviewed Shorts a week, story-led formats, view gates): [RESET.md](RESET.md). Awaiting the owner's decision and the channel analytics.
- **Q-C1:** the required crypto/VDA and tokenized-stock disclaimer for where the team is based and where the content is seen. Needs a qualified person.
- **Q-C2:** ~~who narrates~~ **Decided 2 Dec 2026 (D10):** Chatterbox Turbo cloned from a Kokoro voice blend. Blend chosen: **june** (D15). Speed measured: 3.4–5× real time on the M2's CPU, fine for overnight batches ([PIPELINE §2](PIPELINE.md#2-the-voice-free-expressive-and-ours)). Closed.
- **Q-C3:** ~~which countries we make content for~~ **Decided 2 Dec 2026:** borderless. Examples in $, no country targeting, and the only availability line is "not offered to US persons".
- **Q-C4:** ~~the first lead magnets~~ **Decided 2 Dec 2026:** "The companies behind your phone" (keyword `LIST`) and "The $5-a-week compounding table, 1 to 30 years" (keyword `GUIDE`).
