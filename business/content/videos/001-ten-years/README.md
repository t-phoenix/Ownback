# 001 · Ten years (Compounding, Shown)

The first video made under the content reset ([../../RESET.md](../../RESET.md), idea 9). Status: **draft, not posted.** The owner reviews it before anything goes out.

| | |
|---|---|
| Video | `video.mp4`: 1080×1920, 44.2 s, H.264 + AAC, about −15 LUFS |
| Cover | `cover.jpg` (frame 0, the hook) |
| Captions | `captions.srt` (upload to YouTube) |
| Story | Maya and Dev both save $5 a week until 65. Maya starts at 22, Dev at 32. Maya puts in $2,600 more and ends with $34,681 more |
| Voice | "june" blend (Kokoro `af_heart` 0.5 + `bf_emma` 0.5), Kokoro ONNX only. The Mac engine adds a Chatterbox Turbo pass for more emotion; that wasn't run here |
| Sound | Synthesised music bed and coin clinks (`sound.py`); nothing downloaded or licensed |

## The numbers (all computed, none typed)

$5 deposited weekly, compounded weekly at (1.07)^(1/52), i.e. an **example rate of 7% a year**. It's stated on screen and in the voice as an example, not a promise, with "past returns don't predict future returns".

| | Start | Weeks | Put in | At 65 |
|---|---|---|---|---|
| Maya | 22 | 2,236 | $11,180 | $66,695 |
| Dev | 32 | 1,716 | $8,580 | $32,014 |
| Gap | | | $2,600 | $34,681 |

Reproduce: the loop in `compose.html` (`bal()`) and the check at the bottom of this file.

## Publishing kit

**YouTube title:** `Compound interest: same $5 a week, one ends up with twice as much`

**YouTube description:**
```
Compound interest, shown with two savers: same $5 a week, ten years apart.

Maya starts at 22, Dev at 32. The ten-year head start costs her $2,600 and ends up worth $34,681 more at 65 (example rate: 7% a year, compounded weekly).

See what your own spending could have been worth: https://ownback.tech/what-if?utm_source=yt&utm_campaign=001-ten-years

Education, not financial advice. Investing carries risk, including loss of capital. 7% is an example, not a promise; past returns don't predict future returns. Made by Ownback. Narrated with an AI voice.

#CompoundingShown #CompoundInterest #Shorts
```

**Instagram caption:**
```
Compound interest: same $5 a week, ten years apart. 👇
Maya starts at 22. Dev at 32. Her head start costs $2,600 and is worth $34,681 more at 65.
How old were you when you started?
Example rate 7%/yr, not a promise. Education, not financial advice. AI voice.
#compoundinterest #moneytips #investing
```

**X post** (link in the first reply, not the post):
```
Same $5 a week. Ten years apart.

Starts at 22: puts in $11,180 → $66,695 at 65
Starts at 32: puts in $8,580 → $32,014

The head start cost $2,600. It's worth $34,681.

(Example: 7%/yr. Not a promise.)
```
**First reply:** `Run your own numbers: https://ownback.tech/what-if?utm_source=x&utm_campaign=001-ten-years`

**Pinned comment ask:** "How old were you when you started? Be honest 👇"

## Rebuild

```bash
# 1. voice + timing.json (Kokoro ONNX; model files from the kokoro-onnx GitHub release)
# 2. frames
node render.cjs /tmp/frames 30
# 3. sound + encode
python3 sound.py voice.wav timing.json mix.wav
ffmpeg -framerate 30 -i /tmp/frames/%05d.jpg -i mix.wav -c:v libx264 -pix_fmt yuv420p -crf 18 \
  -af loudnorm=I=-14:TP=-1.5:LRA=11 -c:a aac -b:a 192k -ar 48000 -shortest -movflags +faststart video.mp4
```

## Not checked

- No transcript check: the Whisper model downloads from Hugging Face CDN hosts this environment blocks. Words-per-second per line was checked instead (all within 100–250 wpm).
- Not reviewed by ear yet.

```python
r = 1.07 ** (1/52)
def bal(weeks):
    b = 0
    for _ in range(weeks): b = (b + 5) * r
    return b
print(round(bal(43*52)), round(bal(33*52)))  # 66695 32014
```
