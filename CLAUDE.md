# Ownback

Own what you buy: a small share of every purchase goes into USDC jars on Arc, and the user approves each buy of tokenized shares into their own wallet. ETHGlobal Mumbai build; mainnet money.

Before writing any code, follow the build rules:

@docs/AI_BUILD.md

Map of the repo: [README.md](README.md). Decisions that override everything: [docs/03](docs/03-decisions-and-open-questions.md).

Background jobs (the @ownbacktech content engine, launchd `tech.ownback.content`) run from `~/ownback-jobs`, outside this repo, because macOS blocks timed jobs from `~/Desktop`. Before touching the content automation, read `~/ownback-jobs/CLAUDE.md`.
