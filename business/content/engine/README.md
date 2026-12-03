# Content engine: moved

The running engine lives in **`~/ownback-jobs/content/engine`**, outside this repo. macOS blocks background (launchd) jobs from reading `~/Desktop`, so the timed job can't run from here (PLAYBOOK D22). Start with `~/ownback-jobs/CLAUDE.md`, then that folder's README.

What stays here:
- `voice/voice_test.py`, `voice/check.py`: the voice test behind PLAYBOOK D15 (design-time tools, not part of the job).
- `parked/`: code that isn't used right now. See its README.

The channel rules stay in this repo: [../PLAYBOOK.md](../PLAYBOOK.md) and [../PIPELINE.md](../PIPELINE.md).
