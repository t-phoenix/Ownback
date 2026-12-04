# Ownback Studio: making every Short like a top agency would

**Status:** built 2026-12-03 (PLAYBOOK D23), in `~/ownback-jobs/content/engine` (see its README). §7 lists what was built and what wasn't. It upgrades the engine ([PIPELINE.md](PIPELINE.md)). The brand and channel rules in [PLAYBOOK.md](PLAYBOOK.md) still win.

**The goal:** every Short should feel handpicked by a team of strategists, researchers, writers, designers, animators, editors and analysts. It should not feel like an AI slideshow. That makes it more watchable and more shareable. It also keeps the channel on the right side of YouTube's "inauthentic content" monetization rule, which targets near-identical, templated, mass-produced videos ([TechCrunch](https://techcrunch.com/2026/07/20/youtube-clarifies-policies-around-ai-slop-and-upsetting-videos/), [TubeFilter](https://www.tubefilter.com/2026/07/13/youtube-inauthentic-content-monetization-policy-update/)).

---

## 0. Where we are (honest audit of the 2026-12-03 Short)

I looked at a contact sheet of "Inflation: why yours feels worse":

| What a viewer sees | Why it loses them |
|---|---|
| The same dark green flat background in every scene | Nothing signals "new scene", so the eye has no reason to stay |
| Small cards floating top-left, with half the frame empty | It reads as a slide deck, not a video. Two frames were almost blank |
| UI boxes for everything (ticker card, receipt, checklist) | Abstract. Nothing real to look at: no eggs, no cart, no coffee |
| The hook is a question in a box ("Why does your inflation feel worse...") | Questions without a picture are the weakest hook type. No surprise at frame 0 |
| The ending: "And that's the answer when someone asks..." | No payoff, no takeaway, no reason to comment, share or rewatch |
| One template set, one palette, one rhythm for every video | Exactly the "templated, near-identical" pattern YouTube demonetizes |

The engine is good at **truth** (sourced numbers, fact gates, uniqueness), **voice** and **sync**. It's weak at **craft**: strategy, story, picture, motion, sound and packaging. This plan adds the craft.

---

## 1. The scoreboard (what "success" means)

Shorts are won or lost in the feed. YouTube publishes the metrics but not their weights. These targets are creator-reported, so we compare against our own baseline ([1of10](https://1of10.com/blog/youtube-shorts-analytics/), [vidIQ](https://vidiq.com/blog/post/youtube-shorts-algorithm/), [ByteCap](https://www.bytecap.io/research/youtube-shorts-retention-benchmarks)).

| Metric | What it measures | Target | Main lever |
|---|---|---|---|
| **Viewed vs. swiped away** | Did frame 0 to 2 s stop the thumb? | ≥ 75% (strong: 80%+) | Hook: picture + text + voice making one promise |
| **Average % viewed** | Did they stay? | ≥ 85%, loops push it past 100% | Story beats, a visual change every 1.5–2.5 s, the rehook, the loop |
| **Shares per 1,000 views** | Was it worth sending to a friend? | Our baseline, then +20% each month | Emotion plus practical value (§4) |
| **Subscribers per 1,000 views** | Do they want more of this? | Our baseline | Series identity, the "part 2" promise, consistent quality |
| **Comments per 1,000 views** | Did it start a conversation? | Our baseline | A specific, easy, identity-based question |

Order of importance: **idea → packaging (first frame and title) → retention → distribution.** A great edit can't save a dull idea. A great idea dies behind a weak first frame.

---

## 2. The agency: 13 steps, one role each

Each step gets a role, the formula that works, what we need, and who does it: **code** (free), **model** (tokens), or **human** (you, a few minutes).

| # | Step | Agency role | Who does it | Today | Target |
|---|---|---|---|---|---|
| 1 | Strategy | Head of content | model, weekly + human, 10 min | none | a weekly slate of series, themes and experiments |
| 2 | Research | Analyst | code + model | FRED facts, outliers, headlines | a research brief with audience insight, the "why now" and visual opportunities |
| 3 | Ideation | Writers' room | model (cheap) | 3 candidates | 20 ideas scored, the top 3 developed |
| 4 | Hook lab | Hook specialist | model + rules | 3 text hooks | 10 hooks over 8 formulas, each as picture + text + voice |
| 5 | Script | Scriptwriter | model | lines plus templates | a beat sheet with an emotional arc, a rehook, a payoff, a CTA and a loop |
| 6 | Storyboard | Creative director | model | none (lines map to templates) | a shot list: concept, asset, camera, transition, sound for every beat |
| 7 | Art direction | Designer | model picks, code enforces | one look | a different "world" per video inside fixed brand constants (§3) |
| 8 | Assets | Motion + 3D artists | code | 8 flat 2D templates | 3D props and the jar character, kinetic type, data with a metaphor, b-roll |
| 9 | Voice and sound | Audio director | code | june, clink | june directed per beat, music beds, a SFX library, ducking, silence before reveals |
| 10 | Edit and captions | Editor | code | word captions, fixed timing | pacing rules, camera moves, transitions, caption styles per world |
| 11 | Review room | Producer + QA | code + vision model + human | text critic, layout QA | a vision critic on rendered frames, brand and variety gates, your pick in Studio |
| 12 | Packaging and distribution | Packaging lead + community | code + model | title, description, thumbnail | first frame = thumbnail, a pinned comment, a related-video link, replies in the first hour |
| 13 | Learning | Data analyst | code | none | Analytics API → a weekly report → the bandit tunes hooks, worlds, length and CTA |

The steps in detail:

### Step 1 · Strategy (weekly, Sunday)
**Formula:** winners pick a lane, run recognisable series, and run 1–2 deliberate experiments a week while the rest stays proven.

**Needs:** a weekly `slate.json` that sets:
- which series runs on which day;
- the theme of the week (for example "grocery week" or "rent week");
- which world and hook formula to test;
- what to stop doing, based on step 13.

One Sonnet call reads last week's numbers and proposes the slate. You approve it, or edit one line.

### Step 2 · Research → the research brief
**Formula:** good videos start from audience insight, not from a fact. "Eggs up 67%" is a fact. "I stand at the egg shelf doing maths I never used to do" is the insight that makes people feel seen.

**The research brief** (one per candidate; this is the "instructions we give"):

| Field | What it holds | Source |
|---|---|---|
| Audience moment | The exact real-life moment it lives in (checkout, payday, rent day, a friend's new car) | model, from comments and headlines |
| Their words | 3–5 phrases people actually use about it | YouTube comments on watchlist outliers (`commentThreads`, 1 unit), search suggestions |
| Why now | News, season, payday or a data release that makes it timely | Google News, FRED release dates, calendar |
| The data | 2–4 sourced facts, the one surprising number, and the comparison that makes it land | FRED, prices, our fact sheet |
| What's been done | How competitors covered it and the angle nobody took | watchlist titles + outliers |
| Emotional core | The feeling we want: the "oh no", "wait, what?", relief or pride | model |
| The one takeaway | What the viewer can do or say after watching | model |
| Visual opportunities | Real objects, metaphors and scenes that show it (a shrinking cart, coins leaving a jar) | model |

Add to research (code, free or near-free):
- comment mining on the top 10 outliers;
- YouTube search suggestions for search demand;
- a money calendar (paydays, tax deadlines, CPI release day, festivals);
- refreshing the watchlist weekly from new outliers.

### Step 3 · Ideation (the writers' room)
**Formula:** top creators throw away about 90% of their ideas. Volume first, then ruthless selection.

**Needs:** generate 20 one-line ideas (Haiku, cheap), each in the shape "for [audience moment], show [surprising thing] so they feel [emotion] and learn [takeaway]". Score each 1–5 on:
- relevance to 18–35 spenders;
- surprise;
- emotion;
- visual potential;
- data we can source;
- distance from the last 30 videos.

Then develop the top 3.

### Step 4 · Hook lab
**Formula:** the first 1–2 seconds decide the swipe. The **picture, the on-screen text and the first spoken words make the same promise**, and something is already moving at frame 0.

**8 hook formulas** (the bandit tracks which wins for us):

| Formula | Example for us |
|---|---|
| Shocking number | "Ground coffee: up 115%." with a cup visibly doubling in size |
| You vs. them | "Your raise: 47%. Beef's raise: 84%." with two bars racing |
| Confession | "I spent $8,000 on coffee and own none of it." |
| Myth stamp | "Saving is safe." with a red FALSE stamp landing on the word |
| Visual mystery | a jar filling by itself, with "This is $5 a week." |
| Countdown or stakes | "In 30 seconds you'll never see a receipt the same way." |
| Nobody tells you | "Nobody tells you inflation isn't the same for everyone." |
| Direct callout | "If you buy coffee every day, watch this." |

**Rules:**
- No questions on a static card.
- No "did you know".
- No logo or intro.
- The hook text is 3–6 words and fits the thumbnail.

### Step 5 · Script: the beat sheet
**Formula:** one idea, a promise in the hook, escalation, a twist, a payoff, a loop. Emotion carries it and value earns the share.

| Time | Beat | Job | Emotion |
|---|---|---|---|
| 0–2 s | **Hook** | Promise and pattern interrupt | surprise or tension |
| 2–6 s | **Stakes** | Why *you* should care, in your life | recognition ("that's me") |
| 6–22 s | **Build** | 2–3 escalating beats, each with a new picture and a micro-reveal | curiosity rising |
| ~50% | **Rehook** | "But here's the part nobody tells you..." | renewed curiosity |
| 22–32 s | **Payoff** | The twist or "so what" | the "oh!" moment |
| 32–38 s | **Takeaway + CTA** | One thing to do or remember, then one ask | calm confidence, belonging |
| last 1 s | **Loop** | The last line flows into the first | a seamless rewatch |

**Value test** (code + critic): can a viewer repeat the takeaway in one sentence and use it this week? If not, it doesn't ship.

**Emotion test:** name the high-arousal feeling it creates: surprise, mild outrage, anxiety turned to relief, or pride. Low-arousal "interesting facts" don't get shared.

**CTA ladder** (one per video, rotated and measured):
1. A specific comment question tied to identity ("Coffee person or tea person: whose inflation is worse?")
2. Save it ("Save this for your next grocery run")
3. A series follow ("Part 2: rent. Follow so you don't miss it")
4. A related video: the Short's related-video link points to the next episode in the series

Never "smash like". No product pitch until Q-C1 is answered.

### Step 6 · Storyboard (the missing step)
**Formula:** agencies board every shot before anyone animates. The board is where "boring" gets caught, and it's cheap to fix there.

**Needs:** a `storyboard.json` written after the script and before any asset. Every beat has:

```
{ "t": "0.0-1.8", "line": "...", "emotion": "tense, leaning in",
  "concept": "a shopping cart shrinks as prices rise",       // the idea of the picture
  "asset": "3d:cart+grocery", "camera": "slow push-in",       // 3d | kinetic | chart | broll | character | illustration
  "onscreen": "YOUR CART: -16%", "transition": "whip-pan",
  "sfx": ["register", "whoosh"], "music": "drop out before the reveal" }
```

**Board rules** (code checks):
- Something changes on screen every 1.5–2.5 s.
- Frame 0 is thumbnail-grade.
- Every number gets a **physical metaphor** before any chart.
- At most one chart per video.
- The jar appears in a role.
- No beat repeats the previous beat's asset type.
- The screen is never empty.

### Step 7 · Art direction: new every time, always on brand (§3)

### Step 8 · Assets: graphics, 3D, motion
- **3D (Three.js inside our renderer).** Measured on this Mac on 2026-12-03: **88 ms per frame at 1080×1920 on the M2 GPU**, so a 40 s Short renders in about 2 minutes. Build a prop library:
  - the **jar as a character** (lid "mouth", coin "eyes", poses: proud, worried, shocked);
  - coins, stacks of cash, receipts, a cart, groceries, a coffee cup, a phone, a house, a car, a calendar;
  - procedural where possible, CC0 models otherwise (Kenney, Quaternius, Poly Pizza CC0).
  - Cameras: push-in, orbit, drop and follow; lighting and environment maps per world.
- **Kinetic typography:** 8–10 presets (slam, typewriter, split-reveal, counter-roll, strike-through, stamp, highlight-swipe), each driven by word timings.
- **Data with a metaphor:** bars as stacks of coins, a line as a rising tide, percentages as a shrinking cart.
- **B-roll** (optional per world): free Pexels or Pixabay video, colour-graded to the world, for real-life grounding (a checkout, a coffee pour). Real footage makes a faceless channel feel less synthetic.
- **AI images:** only for backgrounds and textures, never as fake "real" photos. Pay per image (cents).

### Step 9 · Voice and sound
- **june, directed by the storyboard:** an emotion tag per beat, a 300–600 ms pause before every reveal, faster through setup and slower on the payoff (PLAYBOOK §3).
- **Music:** a mood-tagged bed library of about 20 tracks from YouTube Audio Library or Pixabay, with license proof kept. Duck it −20 dB under the voice. Drop it out before the key line, then hit back on the reveal.
- **SFX library (CC0):** whoosh, pop, cash register, paper tear, stamp, riser, coin. The clink stays the sonic logo.
- **Mix:** −14 LUFS (already built), voice first.

### Step 10 · Edit and captions
- **Pacing:** a cut or a major move every 1.5–2.5 s, slower only for the payoff.
- **Camera language:** every scene has motion (push, drift, parallax). Nothing sits perfectly still.
- **Transitions** with intent: a whip-pan for "meanwhile", a match-cut on an object (coin → planet), a zoom-through for "inside".
- **Captions:** 2–4 words, the stressed word in brand colour, style per world, always readable, safe zones kept (already built).

### Step 11 · Review room (quality gates)
1. **Code QA:** layout, safe zones, loudness, caption sync, nothing empty (built; extend to "nothing empty").
2. **Fact gate:** every number is a cited fact (built).
3. **Brand gate:** palette roles, fonts, the jar present, the end beat, the disclaimer.
4. **Variety gate:** world, hook formula, series and first-frame layout not repeated within N videos.
5. **Vision critic** (new; the agency's creative director): a model *looks* at frame 0 plus a contact sheet of 12 frames and answers:
   - Would you stop scrolling?
   - Is any frame empty, unreadable or generic?
   - Does each picture show its line?
   - Does it look like a template?

   It scores each answer, and the video is re-made or re-boarded below the bar.
6. **Your taste:** you pick in Studio. That human choice is also the "original creative input" YouTube looks for.

### Step 12 · Packaging and distribution
- **First frame = thumbnail = hook,** designed together in the board.
- **Title:** keyword first, 40–70 characters, the same promise as the hook (built).
- **Pinned comment:** the question, plus the source link.
- **Related video:** the next episode in the series.
- **Playlist:** the series (built).
- **Posting time:** researched best hours (built).
- **First hour:** reply to every comment (human, or a drafted reply for you to approve).
- **Later:** Instagram and X (parked, D22).

### Step 13 · Learning loop
**Formula:** the creators who win iterate on data weekly. Run each experiment on 4–6 videos before judging it.

**Needs:**
- the YouTube Analytics API (`averageViewPercentage`, `averageViewDuration`, shares, `subscribersGained`, engaged views) on day 1, 3 and 7;
- the swipe rate from Studio, entered by hand weekly until we find an API for it;
- a weekly report: what won, what lost, what we try next.

The bandit then tunes hook formula, world, length, CTA type and posting hour (PIPELINE §10).

---

## 3. New every time, always on brand

**Brand constants** (never change):
- the palette *roles*: mint = gain or owning, gold = value, muted grey = spent or gone;
- the Bricolage + Source type pair;
- june;
- the clink;
- the jar character;
- safe zones;
- the honesty rules;
- the disclaimer;
- the end beat.

**Per-video variables:** a **world**. The art director model picks one per video from the slate and briefs it. No world repeats within 5 videos, and new worlds can be added any time.

| World | Look | Best for |
|---|---|---|
| **Grocery Aisle** | 3D shelves, products, price tags flipping | prices, inflation |
| **Receipt Noir** | thermal paper, ink, torn edges, top-down | spending, "who did you pay" |
| **Arcade** | pixel scoreboard, player vs. boss | you vs. prices, races |
| **Editorial** | magazine cut-outs, big serif headlines, halftone | myths, explainers |
| **Blueprint** | technical lines, labels, exploded diagrams | how things work (index funds, interest) |
| **Kitchen Table** | warm b-roll, real objects, natural light | habits, money psychology |
| **Museum** | objects on plinths with labels, spotlight | "what $100 bought then vs. now" |
| **Weather Report** | inflation as weather, maps, a forecast | macro and rates |
| **Broadcast** | sports scoreboard, lower thirds, replay | comparisons, "who won" |
| **Jar World** | 3D jar-character stories | compounding, small habits |

Each world defines its background treatment, an accent from an extended palette (checked for contrast against the brand roles), caption style, transition set, music mood and a 3D lighting preset. Code renders it. The model only picks and briefs.

---

## 4. Why people share (the emotion and value rules)

People share what makes them **feel something intense** (awe, surprise, mild outrage, anxiety turned to relief, amusement) and what is **useful** or makes *them* look smart (Berger's STEPPS).

Each video must tick at least 3 of the 6:
- **Social currency:** "I knew this first."
- **Triggers:** tied to a daily moment (checkout, payday).
- **Emotion:** high arousal.
- **Public:** the comment question invites identity.
- **Practical value:** a takeaway they can use.
- **Story:** a mini-arc with a twist.

---

## 5. Cost and time per video (estimate)

| Step | Model | Tokens |
|---|---|---|
| Strategy (weekly, spread over 7 videos) | Sonnet | ~3k |
| Ideation, 20 ideas scored | Haiku | ~8k |
| Brief + hooks + script + storyboard, 3 candidates | Sonnet | ~35k |
| Rank | Haiku | ~3k |
| Vision critic on frames | Sonnet | ~12k |
| **Total** | | **~60k a video** (today ~18–25k) |

Render: about 2 minutes of 3D plus the voice, so 15–20 minutes a video, unattended. Music, SFX, CC0 models and b-roll: $0. Optional AI background images: cents.

---

## 6. Build order

| Phase | What | Why first | Effort |
|---|---|---|---|
| **1 · Story + board** | research brief, writers' room (20 → 3), hook lab, beat-sheet script, storyboard step, vision critic, music and SFX library | the biggest quality jump; everything later plugs into the board | ~1–2 days |
| **2 · Worlds + 3D** | world system (4 worlds to start), Three.js layer, the jar character, a prop library, kinetic type presets, camera moves and transitions | makes every video look different and premium | ~2–3 days |
| **3 · Research depth** | comment mining, search suggestions, money calendar, weekly strategist and slate, b-roll | better ideas and timeliness | ~1 day |
| **4 · Learning** | Analytics API pulls, weekly report, bandit on hook, world, length and CTA | compounding improvement | ~1 day |

The automation keeps running on the current engine while each phase is built and tested on the side with `--no-upload`.

---

## 7. What was built (2026-12-03)

| Step | Built as | Not built (why) |
|---|---|---|
| 1 Strategy | `strategy.mjs`: a weekly slate in `out/slate.json`, 1 Sonnet call a week, editable | — |
| 2 Research | `research.mjs`: comment mining on the top outliers, YouTube search suggestions, the money calendar (FRED release dates, paydays, shopping days) | b-roll (needs a Pexels API key) |
| 3 Ideation | `room.mjs`: 20 ideas scored on 6 axes by Haiku; code picks 3 | — |
| 4 Hook lab | 10 hooks over the 8 formulas, each as voice + text + picture | — |
| 5 Script | the beat sheet, checked in code (beat order, rehook in the middle, one CTA, no question hook) | — |
| 6 Storyboard | every line: shot, props, camera, transition, on-screen words, type style, sound effects, music cue; `lintBoard` enforces the board rules | — |
| 7 Art direction | 5 worlds (Grocery Aisle, Receipt Noir, Blueprint, Museum, Jar World); no repeat within 4 videos; contrast tested | more worlds later (Arcade, Editorial, Weather, Broadcast, Kitchen Table) |
| 8 Assets | `render/studio.html`: Three.js on the GPU; 73 CC0 Kenney 3D models, 130 Fluent 3D emoji, hand-built props and the jar character; 14 shot types (incl. stickers, bars, map, globe); studio HDRI lighting; 7 camera moves, 5 transitions, 7 kinetic type styles (D24) | AI images |
| 9 Voice and sound | longer pauses before reveals; `sound/sound.py` synthesises 5 music moods and 10 sound effects; the bed ducks under the voice and drops before the payoff | per-beat speaking speed |
| 10 Edit | a move at least every 2.5 s (camera punches), captions styled per world, safe-zone QA | — |
| 11 Review room | `critic.mjs`: a vision critic on a contact sheet and the thumbnail; below the bar, a re-render in another world | — |
| 12 Packaging | the thumbnail is the hook shot with the hook text, in the same world | pinned comment and related video (the API can't set them) |
| 13 Learning | `learn.mjs`: views now, retention, shares and subscribers once the owner connects the Analytics API; explore below 4 videos, then exploit; a weekly report | swipe rate (only in Studio) |
