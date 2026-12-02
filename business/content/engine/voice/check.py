# /// script
# requires-python = ">=3.11,<3.12"
# dependencies = ["faster-whisper==1.1.1", "requests"]  # faster-whisper imports requests without declaring it
# ///
"""Checks every voice sample the way the pipeline will (PIPELINE.md §2): transcribe it,
compare with the script, and flag emotion tags that were read aloud as words.

Run:  uv run --script business/content/engine/voice/check.py
"""
import json, re
from difflib import SequenceMatcher
from pathlib import Path

from faster_whisper import WhisperModel

OUT = Path(__file__).parent / "samples"
SCRIPT = ("You've spent more on Apple than on almost anything else. And you don't own a single share of it. "
          "Ten years of iPhones and AirPods would be worth thirty-eight thousand dollars today. "
          "So what if every purchase bought you a tiny piece back?")
TAG_WORDS = {"narration", "sigh", "surprised", "happy", "chuckle"}


def words(s):
    s = s.lower().replace("38,000", "thirty-eight thousand").replace("$", "")
    return re.findall(r"[a-z']+", s.replace("-", " "))


def main():
    model = WhisperModel("base.en", device="cpu", compute_type="int8")
    want = words(SCRIPT)
    report = {}
    for f in sorted(OUT.glob("*/[kt]*.wav")):
        segs, _ = model.transcribe(str(f), language="en")
        heard = " ".join(s.text.strip() for s in segs)
        got = words(heard)
        match = SequenceMatcher(None, want, got).ratio()
        leaked = sorted(TAG_WORDS & set(got))
        key = f"{f.parent.name}/{f.stem}"
        report[key] = {"match": round(match, 3), "tags_spoken": leaked, "heard": heard}
        flag = "OK " if match >= 0.9 and not leaked else "BAD"
        print(f"{flag} {key:20} match {match:.2f}  tags spoken: {leaked or '-'}", flush=True)
    (OUT / "check.json").write_text(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
