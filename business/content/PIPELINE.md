# Ownback content engine: the automated pipeline

How the @ownbacktech channels make, post and improve content with as little human work as possible. The rules every stage obeys are in [PLAYBOOK.md](PLAYBOOK.md). This file is the machine that follows them.

**Status:** design v2, 2026-12-02. Built and running since 2026-12-03 (PLAYBOOK D20, D22). The code lives outside the repo in `~/ownback-jobs/content/engine` (see its README); the voice-test scripts stay in `business/content/engine/voice/`.

**v2 constraints:** the voice is free (no subscription; under $10 for life). Claude tokens are spent only where judgement matters. Code does everything else. The engine is cheap to run, and it learns.

---

## 0. What others do, and where we differ

We studied how people run automated faceless channels in 2026 (sources at the end).

**The common build** is n8n plus a Google Sheet of topics, GPT or Claude for the script, ElevenLabs for the voice, Pexels stock footage, Shotstack or Creatomate (paid) for rendering, the YouTube API to upload, and Telegram to get notified. Topics increasingly come from "outlier" videos (views several times their channel's average).

**Why most of them fail:**
1. **Stock-footage sameness.** YouTube's own policy page treats *"content that looks like it's made with a template with little to no variation across videos"* as inauthentic. That can take monetization away from the **whole channel**. Reviewers look at a channel's main theme, its most-viewed videos and its newest videos.
2. **No learning.** The same prompt runs forever.
3. **Brittle chains.** A workflow stops at one failed step and needs a manual restart.

**Our answers:**
1. **Original data and variation.** Numbers we compute ourselves, a hand-built template library with rules that force variation, recurring series, and a brand world (the jar). No stock-footage slop.
2. **A learning loop.** The engine measures and changes its own choices (§10).
3. **Resumable steps.** Every step writes a file; a failure retries that step only.
4. **No n8n or paid renderer.** Plain Node scripts, launchd on your Mac, and a local renderer. Nothing to host and nothing to pay for.

```mermaid
flowchart LR
  subgraph SENSE["1 · Sense (daily 05:00, code)"]
    W[Watchlist: competitor uploads] --> SIG[(signals)]
    T[Search suggestions] --> SIG
    R[Reddit money threads] --> SIG
    M[Our comments: questions] --> SIG
    K[Money calendar] --> SIG
  end
  SIG --> IDEA[2 · Idea bank<br/>code scores, 1 cheap model call]
  IDEA --> PICK[3 · Pick<br/>bandit, code]
  PICK --> WRITE[4 · Write<br/>1 Sonnet call: hooks + script + scenes]
  WRITE --> CHECK[5 · Check<br/>code lint + 1 fact-check call + 1 critic call]
  CHECK --> MAKE[6 · Make<br/>local voice, captions, render, all code]
  MAKE --> TAP{{7 · One tap}}
  TAP --> Q[(Ready queue 5–7)]
  Q --> PUB[8 · Publish + SEO]
  PUB --> ENG[9 · Engage]
  PUB --> MEAS[10 · Measure + learn]
  MEAS --> IDEA & PICK & WRITE
  MEAS --> WL[Watchlist update]
  WL --> W
```

---

## 1. What you do (the whole human job)

| When | What | Time |
|---|---|---|
| Once | Create accounts and keys (§12). Pick the channel voice from 5 samples. Approve the first watchlist. Submit the YouTube API audit | ~2 h |
| Each video | Telegram: watch it, then tap **Approve**, **Edit** (type the change) or **Kill** | ~1–2 min |
| Weekly | Read the Sunday digest | ~5 min |
| Monthly | Approve or reject the rule changes the engine proposes | ~10 min |

The tap stays because this is money content from a company with a live product. It gets lighter with the trust ladder (§7).

---

## 2. The voice: free, expressive, and ours

| | Choice | Why |
|---|---|---|
| **Engine** | **Chatterbox Turbo** (Resemble AI, **MIT license**), running locally on your Mac (Apple M2 with Metal) | Free forever, commercial use allowed. It takes inline tags such as `[laugh]`, `[chuckle]`, `[sigh]`, `[surprised]` and `[gasp]` (the full list is in the model's `added_tokens.json`). Turbo ignores the older exaggeration and CFG settings. It clones a voice from a 5–10 s clip |
| **Whose voice** | **A voice that belongs to no one.** We blend 2–3 of **Kokoro**'s synthetic voices (Apache 2.0) into a new timbre, render a 10 s clip, and use that clip as Chatterbox's reference. **Chosen: "june"** = `af_heart` 0.5 + `bf_emma` 0.5 (PLAYBOOK D15), one voice for everything | No real person's voice, so no consent or licensing problem, and it's unique to Ownback. Cost: $0 |
| **Fallback** | Kokoro alone (fast, clean, less emotional) | If Chatterbox is too slow or breaks |
| **Optional upgrade** | One licensed recording from a voice actor, with a written AI-cloning consent (the open VCC template). Only if a cheap deal turns up | Real human timbre, still a one-time cost |

**How the emotion gets in:**
- Each script line carries a direction (`curious`, `quiet`, `bright reveal`). Code maps it to inline tags, a sampling temperature (0.7–0.9), and pauses inserted as silence (300–600 ms before every number).
- **3 takes per line,** picked by code. Whisper must transcribe the take exactly as the script; among passing takes, keep the one with the most pitch and energy variation and no clipping.
- **A pronunciation map** for tickers and names (TSMC → "T-S-M-C", USDC → "U-S-D-C", Nvidia → "en-VID-ia").
- Chatterbox adds an inaudible watermark to its output. That's fine, and honest.

**Measured on this Mac (M2, 8 GB), 2026-12-02** ([engine/voice/voice_test.py](engine/voice/voice_test.py), [check.py](engine/voice/check.py)):

| | Speed (time ÷ audio length) | Peak RAM | Transcript match |
|---|---|---|---|
| Kokoro (CPU) | 0.28–0.44× | small | 0.99 on all 5 |
| Chatterbox Turbo, **CPU** | **3.4–5.0×** | 2.6 GB | 0.97–0.99, except 1 bad take |
| Chatterbox Turbo, GPU (Metal) | 6.6–13.4× (slower) | 2.0 GB | 0.94–0.99 |

- **Use the CPU.** A 45 s Short with 3 takes per line takes about 8–11 minutes. That's fine for an overnight batch.
- **Bad takes happen.** 1 take in 10 added a sentence from the reference clip. The transcript check caught it, which proves the 3-takes-and-check design is needed. The reference clip's wording should not resemble the script lines.
- **No tag was read aloud as a word.** Whether a tag is *audible* as emotion is judged by ear.
- **Setup note:** pin `setuptools<81`, or Chatterbox's watermark module fails to import.

**Disclosure:** the description says "Narrated with an AI voice." It's not a real person or a persona, and our visuals are clearly animated, so YouTube's "realistic synthetic content" label doesn't apply. We say it anyway because it costs nothing.

---

## 3. Sense: where ideas come from (daily 05:00, code only)

| Source | How | Cost |
|---|---|---|
| **Watchlist uploads** (YouTube) | Data API: each channel's uploads playlist plus video stats (1 quota unit each). `search` costs 100 units, so it's capped at 20 a day | $0 |
| **Watchlist** (Instagram, X) | `stablesocial`, *optional*. Off by default to keep the cost at $0. Turn it on once YouTube shows what works | ~$3–10/mo when on |
| **Search demand** | YouTube and Google autocomplete for about 50 seed phrases ("why is gold", "how to start investing with") | $0 |
| **Money questions** | Reddit public JSON, top weekly posts: r/personalfinance, r/investing, r/povertyfinance, r/FIRE, r/Bogleheads | $0 |
| **Our comments** | YouTube and IG comment APIs, questions only | $0 |
| **Money calendar** | A static file: earnings seasons, the Apple event, Black Friday, tax deadlines, New Year, salary days, Fed meetings | $0 |
| **Market data** | Twelve Data (free tier) for prices, returns and dividends | $0 |

`outlier = views ÷ median views of that channel's last 30 Shorts` (≥ 3 counts as an outlier). Computed in code.

### 3a. The watchlist updates itself (weekly, Sunday)

The watchlist starts with about 30 YouTube channels across the formats worth learning from:
- money explainers (e.g. How Money Works, The Swedish Investor, Wall Street Millennial, Economics Explained, Money & Macro, Modern MBA, MagnatesMedia)
- fast faceless finance Shorts channels
- a few face-on creators, for topic signals only

Every week, code scores each channel:

| Signal | Formula |
|---|---|
| Momentum | median views of its last 10 Shorts ÷ median of the 20 before them |
| Outlier rate | share of its last 30 Shorts that are outliers |
| Relevance | overlap between its recent titles and our pillar keywords |
| Activity | days since its last upload |

`channel score = 0.4·momentum + 0.3·outlier rate + 0.3·relevance`, with 0 if it hasn't posted for 30 days.

**Finding new channels:** any channel that shows up in our 20 daily searches or in the related results of our outliers, at least twice in a week, becomes a candidate and gets the same score.

**Promote and demote:**
- A candidate in the **top 30** for **2 weeks running** joins the list.
- A member in the **bottom 5** for **4 weeks running**, or silent for 30 days, leaves.
- The list stays at most 40 channels.
- Every change is listed in the Sunday digest with the reason: "Added @X: 4 outliers this month on 'hidden fees'. Dropped @Y: momentum 0.3, no Shorts in 5 weeks."

### 3b. Learning from competitors, beyond topics

For each new outlier on the list, code fetches the auto-captions where available and the metadata, then measures:
- hook length (seconds before the first full stop)
- words per second
- video length
- title pattern and number usage
- whether the title appears as text on screen

One cheap model call a day labels the hook *formula* for that day's outliers (a batch of about 10). These go into the **hook bank** with their outlier scores.

---

## 4. Idea bank and pick (code, plus 1 cheap call a day)

**Ideas:** once a day, one **Haiku** call turns fresh signals into candidate ideas (topic, angle, twist, pillar, proof needed). Everything else is code:
- **Dedupe:** trigram similarity against the idea bank and `log.md`.
- **Score:** proven demand 0.30, momentum 0.15, pillar fit 0.15, thesis fit 0.15, gap 0.15, freshness 0.10. "You asked" ideas from our comments get +0.1.
- **Day 1:** one Sonnet call writes 100 evergreen ideas (20 per pillar).

**Pick:** when the ready queue drops below 5, a **Thompson-sampling bandit** (code) chooses each attribute of the slot:
- series
- hook formula
- length bucket (25–35, 35–50 or 50–60 s)
- template mix
- comment-ask type
- post hour

20% of slots are pure exploration. Code then takes the best-scoring idea that fits, under the rotation rules: no series twice in a row, and Ownback in at most 1 of 5 scripts.

---

## 5. Write and check (where the tokens go)

### 5.1 One writing call (Sonnet)

A single structured call returns everything creative:
- 10 hooks and the chosen one, plus 2 runner-ups
- the script lines, each with: spoken text, emotion direction, stressed word, on-screen keyword, **template id plus parameters**, and the caption emphasis words
- number placeholders such as `{{apple_10y_value}}`, never typed figures
- the loop line and the comment ask
- the YouTube title, the first line of the description, the IG caption, and the X post (SEO, §8)

The prompt carries the PLAYBOOK rules (cached text), the active §9 rules, 5 hook-bank examples of the chosen formula, and the template catalogue (ids and parameters only). Input is about 6–8k tokens; output about 2–3k.

### 5.2 Checks (code first, the model only where needed)

| Check | How | Model? |
|---|---|---|
| Numbers | Placeholders resolved from Twelve Data and formulas; the calculation is saved | No |
| Word count, line count, loop, one ask | Code | No |
| Compliance lint | Regex for banned phrases; past-returns line present; disclaimer present | No |
| Originality | 8-word n-gram overlap against the transcripts of our sources | No |
| **Fact check** | Code extracts the sentences containing claims; one **Sonnet call with web search** verifies only those, returning a source and date for each | Yes (~10–15k) |
| **Critic panel** | One **Haiku** call: 3 personas score the §2 scorecard and the hook. Below 4 → one rewrite call, then drop the idea | Yes (~4k) |

---

## 6. Make (all code, zero tokens)

| Step | Does | Tool |
|---|---|---|
| Voice | §2, 3 takes per line, auto-picked | Chatterbox Turbo (local) |
| Timing | Word timestamps | `whisper.cpp` or WhisperX (local), or `intro-video/src/align.py` |
| Scenes | Each line's template is placed so its key change lands on the stressed word | HTML templates in [engine/render/compose.html](engine/render/compose.html) (PLAYBOOK D16) |
| Captions | Word-by-word highlight, 2–4 words on screen, the stressed word in mint or gold (PLAYBOOK §3b) | Part of the render |
| Sound | A rotating music bed, the coin "clink" sound on reveals, music ducked under the voice, a drop before the key line, loudness −14 LUFS | ffmpeg |
| Render | 1080×1920 MP4, plus a cover frame and an `.srt` caption file | Playwright frames + ffmpeg ([engine/render/render.mjs](engine/render/render.mjs)) |
| **Layout QA** | Templates are HTML, so code measures every text box *in the browser before rendering*: overflow, overlap, outside the safe zone, font under the minimum. **No vision tokens.** | Playwright DOM checks |
| Visual QA (rarely) | Only when a template is new or the DOM check flags a problem: one Haiku vision call on a contact sheet | ~2k tokens, rare |
| Carousel | The same script reshaped into 6–8 slides at 1080×1350 | HTML → PNG |

### 6a. The template library: where quality comes from

Built once with care (in the pilot and Phase C), then reused with new data:
1. **Number slam:** a big figure counts up and lands on the stressed word
2. **Receipt → jar:** a receipt feeds a share into the jar
3. **Who did you pay:** a product breaks into the companies behind it
4. **Then vs. now:** spent against what it's worth now
5. **Compounding curve:** a line grows with year markers
6. **Versus split:** two choices side by side
7. **Myth stamp:** a claim gets "MYTH" or "TRUE"
8. **Ticker card:** company, what it makes, one fact
9. **Timeline:** years scroll past
10. **Map flow:** where the parts come from
11. **Checklist:** 3 steps tick themselves off
12. **Question card:** the comment ask
13. **Object close-up:** a stylised phone, coin or card
14. **End loop:** the last frame matches the first

**Variation rules** (against the "template with little variation" problem):
- Each template has 3–4 layouts and colour treatments.
- No template more than 3 times in one video.
- The opening template differs from the previous 3 videos.
- Each series has its own opening look.
- **The jar** (the recurring motif) appears in every video, but in a different role each time.

The library grows: the weekly report flags templates linked to drop-offs for a redesign, and every 2 months one new template is copied *as a format* from a format working for competitors.

---

## 7. The tap and the trust ladder

The Telegram bot sends the video, cover, title, caption, scorecard and sources, with **Approve**, **Edit** or **Kill**.
- **Edit:** re-runs only the affected steps.
- **Kill:** saved as a lesson.
- **No answer:** it waits; it never posts.

**The trust ladder** (evergreen series only):
- After 20 approvals in a row with no edits, videos in that series post automatically after a **6-hour veto window**.
- Any Edit or Kill resets it.
- **Always a tap:** anything about Ownback, a specific stock's returns, or the news.

---

## 8. Publish, SEO and metadata

| Platform | How | Cost |
|---|---|---|
| YouTube | Data API upload with `publishAt`, the `.srt` captions, the playlist for the series, the pinned comment. Until the API audit passes, uploads are Private and you flip them (30 s) | $0 |
| Instagram | Graph API (Reels and carousels). Our own development-mode app with our account as tester. Check the live cap with `content_publishing_limit`; the token refreshes automatically | $0 |
| X | API v2: the post with the video, then the first reply with the link | Under $1/mo |

**What SEO means for Shorts.** Most Shorts views come from the feed, which runs on retention, loops and engagement. Search is a smaller second channel, so metadata gets a light, consistent treatment (rules in PLAYBOOK §5b):
- **Say the topic keyword aloud in the first 5 seconds.** YouTube transcribes speech, and our uploaded `.srt` makes it exact.
- **The title** is 40–70 characters, keyword first, and matches the spoken hook.
- **The description:**
  - one keyword sentence
  - 1–2 lines on what you'll learn
  - the guide link
  - the disclaimer and "Narrated with an AI voice"
  - 3 hashtags
- **The series playlist** helps viewers binge.
- **Instagram:** IG search reads captions and alt text. The caption's first line holds the keyword; the alt text describes the visual.
- **Long-form** (later): chapters, 2 title and thumbnail options tested in YouTube Studio's Test & Compare (a 1-minute manual step).

---

## 9. Engage

- **Instagram keyword DMs:** InstantDM or LinkDM (free tier). Keywords `LIST`, `GUIDE`, `CALC`, `OWN`.
- **Lead magnets:** static pages at `ownback.tech/guides/<slug>`, generated from the same data. No email gate.
- **Replies** (every 30 min for 48 h after a post). Code filters first (emoji only, spam patterns); then one Haiku call classifies the remaining comments in a batch:

| Class | Action |
|---|---|
| Thanks, praise | Automatic short reply, ≤ 1 per user per day |
| Topic question | Draft; goes to you in a daily batch |
| Wants advice ("should I buy") | Draft a no-advice reply; goes to you in the batch |
| Spam, scams | Hide or flag |
| Good question | Also added to the idea bank as "You asked" |

---

## 10. Measure and learn

**Measured:**
- **Day 1, 3 and 7:** views, average % viewed, shares, saves, comments and subs gained (YouTube Analytics, IG Insights, X).
- **Day 3:** the YouTube retention curve (`audienceRetention`, 100 points).

**The score we optimise** (code), normalised so 1.0 means "normal for us" over the last 10 videos:

`score = 0.4·(avg % viewed) + 0.3·(shares + saves per 1k) + 0.2·(subs per 1k) + 0.1·(comments per 1k)`

**Per video (day 3).** Code overlays the retention curve on the word timestamps and finds the line where the most viewers left. One Haiku call explains why and drafts a candidate lesson.
- **Hit** (score ≥ 1.5): 2 remakes with the stored runner-up hooks, plus a long-form idea.
- **Flop** (score ≤ 0.6): the lesson is noted.

**Weekly (Sunday): one Sonnet call writes the digest** from tables code has prepared:
1. Results, and the best and worst line of each video.
2. Bandit standings (hooks, lengths, templates, post hours).
3. **The gap report:** where competitors' outliers beat us on topics, hook formulas, pacing (words per second, cuts per 10 s), length, comments per 1k and posting rate.
4. Watchlist changes, with reasons.
5. **3 experiments for next week,** each changing one thing.

**Monthly (rule promotion):**
- A lesson becomes a PLAYBOOK §9 rule only with 3 or more supporting videos and none against.
- Each rule gets a 60-day review date.
- Prompt changes are git commits, and a new prompt runs alongside the old one for 4 videos before replacing it.
- You approve the batch.

**Never self-edited:** brand, compliance, the voice, and anything about the Ownback product.

---

## 11. Token budget (Claude via `claude -p`, using your plan)

Calls run headless with no tools unless they need them, a short system prompt and structured JSON output. That's the lean pattern BitsLogic used, without its expensive per-episode Opus agent that wrote video code.

| Call | Model | When | Tokens (in + out) |
|---|---|---|---|
| Ideas from signals | Haiku | Daily | ~8k |
| Hook-formula labels | Haiku | Daily | ~4k |
| Write | Sonnet | Per video | ~10k |
| Fact check | Sonnet + web search | Per video | ~12k |
| Critic (+ a rewrite 1 time in 3) | Haiku (+ Sonnet) | Per video | ~4k (+10k) |
| Comment classing | Haiku | Per post, batched | ~3k |
| Day-3 lesson | Haiku | Per video | ~3k |
| Weekly digest | Sonnet | Weekly | ~20k |
| Monthly rules | Sonnet | Monthly | ~25k |

**About 35–45k tokens per video, about 0.9M a month** at 3 Shorts a week. Rendering, voice, QA, numbers and scheduling cost no tokens.

---

## 12. Setup checklist (humans only; agents never create accounts or handle keys)

Keys go in `~/ownback-jobs/content/engine/.env` (outside any repo).

- **Google Cloud:** YouTube Data API v3 and the YouTube Analytics API, an OAuth client, and the **audit request on day 1**.
- **Instagram:** Professional account, a Facebook Page, and a Meta developer app with our account as an Instagram tester.
- **X:** a developer account with $5 of pay-per-use credits.
- **Twelve Data:** free key.
- **Telegram:** a bot from @BotFather and your chat id.
- **InstantDM or LinkDM:** connect Instagram and set the keywords.
- **Mac:** stays plugged in; `pmset` wakes it at 04:55; launchd runs the 05:00 daily job and a 30-minute tick.

## 13. Monthly cost

| Item | Cost |
|---|---|
| Voice (Chatterbox + Kokoro, local) | **$0** |
| Rendering (our HTML renderer, local) | $0 |
| Claude | Your existing plan (~0.9M tokens/month) |
| YouTube, Instagram, Twelve Data, Telegram, Reddit, InstantDM free tier | $0 |
| X API | < $1 |
| `stablesocial` (optional IG/X watchlist) | $0 off, ~$3–10 on |
| **Total** | **~$1/month** on top of your Claude plan |

## 14. Risks

| Risk | Mitigation |
|---|---|
| "Template with little variation" demonetizes the channel | Variation rules (§6a), original computed data, series, a human tap, at most 3 a week |
| Wrong number or advice-like line | Numbers from code, fact check, lint, the tap |
| Chatterbox too slow on 8 GB | Kokoro fallback, or a free Colab or Kaggle GPU for the voice step only |
| Copying competitors | Formats and patterns only; the n-gram originality check |
| Learning from noise | Normalised score, 3-video threshold, 20% exploration, review dates |
| Runaway costs or spam | Daily token and spend caps, ≤ 1 post per platform per day, `engine pause` |
| Expired tokens | The tick checks them and alerts 7 days before expiry |
| The Mac is off | The ready queue (5–7 videos) covers a week; the posting job catches up when it wakes |

## 15. Build order

| Phase | What | Done when |
|---|---|---|
| **A · Pilot** (built: [engine/](engine/README.md)) | Voice chosen (Kokoro blend → Chatterbox; speed measured on this Mac). The writing call, the checks, 6 templates, captions, sound, render, DOM QA | The Apple $8,250 Short passes every gate and you approve it |
| **B · Ship** | Telegram tap, the ready queue, YouTube, IG and X publishing with SEO, captions upload, pinned comment | 2 weeks of posts with only taps from you |
| **C · Sense** | Watchlist with auto-updating, signals, idea bank, bandit, 14 templates, carousels | Ideas come from signals, not from you |
| **D · Learn** | Measuring, retention-to-line, the digest and gap report, rule promotion, the trust ladder, comment classing | The first Sunday digest proposes 3 experiments by itself |

---

## Sources (checked 2026-12-02)

- How others automate: [n8n auto-upload workflow](https://dev.to/grewup/n8n-workflow-that-auto-creates-and-uploads-youtube-videos-while-you-sleep-8dp) · [Telegram-controlled channel (n8n community)](https://community.n8n.io/t/i-built-a-fully-automated-youtube-channel-controlled-via-telegram/302341) · [Script-to-upload n8n build](https://community.n8n.io/t/i-built-an-n8n-workflow-that-creates-and-publishes-youtube-videos-automatically-from-script-to-upload/305275) · [OutlierKit n8n template](https://outlierkit.com/resources/n8n-faceless-youtube-template/) · [Reddit-to-YouTube in n8n](https://soloagentflow.com/2026/11/02/reddit-to-youtube-automation-n8n/)
- YouTube policy: [Channel monetization policies (Help Center)](https://support.google.com/youtube/answer/1311392) · [TechCrunch, Jul 2026](https://techcrunch.com/2026/07/20/youtube-clarifies-policies-around-ai-slop-and-upsetting-videos/) · [Search Engine Journal](https://searchenginejournal.com/youtube-targets-mass-produced-content-in-monetization-update/550337/)
- Voice: [Chatterbox Turbo (Hugging Face)](https://huggingface.co/ResembleAI/chatterbox-turbo) · [Resemble: Chatterbox Turbo](https://www.resemble.ai/learn/models/chatterbox-turbo) · [Turbo tags discussion](https://huggingface.co/ResembleAI/chatterbox-turbo/discussions/21) · [License-checked open TTS list](https://www.cekura.ai/blogs/open-source-tts) · [Open-source TTS 2026](https://pinggy.io/blog/best_open_source_self_hosted_text_to_speech_models/) · [VCC voice-clone contract template](https://beyondwords.io/blog/us-voice-actors-ai-voice-licensing-just-got-safer)
- Shorts craft and SEO: [Shorts captions best practices](https://www.opus.pro/blog/youtube-shorts-caption-subtitle-best-practices) · [Shorts length and retention](https://www.opus.pro/blog/ideal-youtube-shorts-length-format-retention) · [Retention curve playbook](https://aibrify.com/en/blog/youtube-shorts-retention-curve-playbook) · [Shorts SEO guide 2026](https://metadatareactor.com/blog/youtube-shorts-seo-guide/) · [vidIQ YouTube SEO 2026](https://vidiq.com/blog/post/youtube-seo-for-brands/)
- Competitor formats: [Faceless finance channels to study](https://shortsfast.com/blog/best-faceless-finance-youtube-channels-2026/) · [OverseerOS on finance channels](https://www.overseeros.com/blog/successful-faceless-finance-youtube-channels)

Most craft numbers (caption lift, cut rate, ideal length) come from vendor blogs, not YouTube. The engine treats them as starting points for the bandit, not as rules.
