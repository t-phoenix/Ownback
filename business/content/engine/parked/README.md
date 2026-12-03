# Parked (not used)

Built on 2026-12-03, then parked by PLAYBOOK D22: YouTube only for now, and no Telegram step.

- `tg.mjs`: Telegram bot. It sends the day's candidates and posts the one you tap.
- `x.mjs`: X posting (OAuth 2.0 with PKCE, chunked video upload). Pay-per-use, about $0.015 a post.
- `ig.mjs`: Instagram Reels through Facebook Login for Business (resumable upload of a local file).
- `auto.mjs`: the older Monday/Wednesday/Friday cycle, replaced by `daily.mjs`.

None of them has been connected or run against a live account. To revive one, copy it to `~/ownback-jobs/content/engine/` and fix the imports. Its helpers (`lib.mjs`, `youtube.mjs`, `publish.mjs`) live there. Then wire it into `daily.mjs` and log the decision in PLAYBOOK.
