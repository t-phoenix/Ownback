# /// script
# requires-python = ">=3.11,<3.12"
# dependencies = [
#   "chatterbox-tts==0.1.7",
#   "kokoro==0.9.4",
#   "soundfile",
#   "setuptools<81",  # Chatterbox's watermarker (resemble-perth) still imports pkg_resources
#   "en-core-web-sm @ https://github.com/explosion/spacy-models/releases/download/en_core_web_sm-3.8.0/en_core_web_sm-3.8.0-py3-none-any.whl",
# ]
# ///
"""Voice test for the Ownback channel voice (PIPELINE.md §2).

For each Kokoro voice blend: render a ~10 s reference clip, then have Chatterbox Turbo
clone it and read the 4 test lines. Also renders the same lines in Kokoro alone (the fallback).
Prints how long each step took against the audio length (real-time factor).

Run:  uv run --script business/content/engine/voice/voice_test.py [kokoro|turbo|all] [mps|cpu]
"""
import json, os, resource, sys, time
from pathlib import Path

os.environ.setdefault("PYTORCH_ENABLE_MPS_FALLBACK", "1")  # a few ops have no Metal kernel yet

import numpy as np
import soundfile as sf
import torch

OUT = Path(__file__).parent / "samples"

# Each blend is a new timbre that belongs to no real person (Kokoro voices are Apache 2.0).
BLENDS = {
    "ember": {"af_heart": 0.6, "af_bella": 0.4},   # warm
    "june":  {"af_heart": 0.5, "bf_emma": 0.5},    # neutral international
    "sage":  {"af_sarah": 0.5, "af_nicole": 0.5},  # calm, soft
    "theo":  {"am_michael": 0.6, "am_fenrir": 0.4},  # warm, low
    "rowan": {"am_puck": 0.5, "bm_fable": 0.5},    # bright, international
}

REF_TEXT = ("Here's something most people never think about. Every time you buy a coffee, "
            "a phone, or a new pair of shoes, you're paying a company. So why not own a little piece of it?")

# The emotional arc from PLAYBOOK §3: curious → quiet → reveal → warm.
LINES = [
    "[narration] You've spent more on Apple than on almost anything else.",
    "[sigh] And you don't own a single share of it.",
    "[surprised] Ten years of iPhones and AirPods... would be worth thirty-eight thousand dollars today.",
    "[happy] So what if every purchase bought you a tiny piece back? [chuckle]",
]
TAGS = ["[narration]", "[sigh]", "[surprised]", "[happy]", "[chuckle]"]
GAP_S = 0.45  # the pause between lines


def peak_gb():
    return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1e9  # bytes on macOS


def plain(text):
    for t in TAGS:
        text = text.replace(t, "")
    return " ".join(text.split())


def join(clips, sr):
    gap = np.zeros(int(GAP_S * sr), dtype=np.float32)
    out = []
    for c in clips:
        out += [np.asarray(c, dtype=np.float32).reshape(-1), gap]
    return np.concatenate(out[:-1])


def run_kokoro(results):
    from kokoro import KPipeline
    pipe = KPipeline(lang_code="a", repo_id="hexgrad/Kokoro-82M")
    sr = 24000
    for name, mix in BLENDS.items():
        voice = sum(pipe.load_voice(v) * w for v, w in mix.items())
        d = OUT / name
        d.mkdir(parents=True, exist_ok=True)
        t0 = time.time()
        ref = np.concatenate([a.numpy() for _, _, a in pipe(REF_TEXT, voice=voice, speed=0.95)])
        sf.write(d / "ref.wav", ref, sr)
        lines = [np.concatenate([a.numpy() for _, _, a in pipe(plain(l), voice=voice, speed=0.95)]) for l in LINES]
        audio = join(lines, sr)
        sf.write(d / "kokoro.wav", audio, sr)
        secs = (len(ref) + len(audio)) / sr
        took = time.time() - t0
        results[name]["kokoro"] = {"audio_s": round(secs, 1), "took_s": round(took, 1), "rtf": round(took / secs, 2)}
        print(f"kokoro  {name:6} {secs:5.1f}s audio in {took:5.1f}s  (rtf {took / secs:.2f})", flush=True)
    del pipe


def run_turbo(results, device):
    from huggingface_hub import snapshot_download
    from chatterbox.tts_turbo import ChatterboxTurboTTS
    # Only the files Turbo loads; the repo also holds an unused 1 GB decoder.
    path = snapshot_download("ResembleAI/chatterbox-turbo", allow_patterns=[
        "ve.safetensors", "t3_turbo_v1.safetensors", "s3gen_meanflow.safetensors", "conds.pt", "*.json", "*.txt"])
    t0 = time.time()
    model = ChatterboxTurboTTS.from_local(path, device)
    print(f"turbo loaded on {device} in {time.time() - t0:.1f}s, peak RAM {peak_gb():.1f} GB", flush=True)
    for name in BLENDS:
        d = OUT / name
        t0 = time.time()
        clips = []
        for i, line in enumerate(LINES):
            wav = model.generate(line, audio_prompt_path=str(d / "ref.wav") if i == 0 else None, temperature=0.8)
            clips.append(wav.squeeze().cpu().numpy())
        audio = join(clips, model.sr)
        sf.write(d / f"turbo-{device}.wav", audio, model.sr)
        secs = len(audio) / model.sr
        took = time.time() - t0
        results[name][f"turbo_{device}"] = {"audio_s": round(secs, 1), "took_s": round(took, 1), "rtf": round(took / secs, 2)}
        print(f"turbo   {name:6} {secs:5.1f}s audio in {took:5.1f}s  (rtf {took / secs:.2f})  peak RAM {peak_gb():.1f} GB", flush=True)


if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "all"
    device = sys.argv[2] if len(sys.argv) > 2 else ("mps" if torch.backends.mps.is_available() else "cpu")
    res_file = OUT / "results.json"
    OUT.mkdir(parents=True, exist_ok=True)
    results = json.loads(res_file.read_text()) if res_file.exists() else {}
    for n in BLENDS:
        results.setdefault(n, {})
    if mode in ("kokoro", "all"):
        run_kokoro(results)
    if mode in ("turbo", "all"):
        run_turbo(results, device)
    res_file.write_text(json.dumps(results, indent=2))
    print(json.dumps(results, indent=2))
