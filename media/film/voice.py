"""Synthesizes one narration clip per scene with Piper (offline neural TTS). Output: voice/NN.wav.

Voice: en_US-ljspeech-medium, trained on the public-domain LJ Speech dataset. (The popular lessac voice was
avoided: its Blizzard 2013 data is under a research-only licence.)"""
import json, os, wave
from piper import PiperVoice, SynthesisConfig

HERE = os.path.dirname(os.path.abspath(__file__))
voice = PiperVoice.load(os.path.join(HERE, "voices", "en_US-ljspeech-medium.onnx"))
# Slightly slower and steadier than default: a calm, product-film delivery.
config = SynthesisConfig(length_scale=1.08, noise_scale=0.55, noise_w_scale=0.7)
scenes = json.load(open(os.path.join(HERE, "script.json"), encoding="utf8"))["scenes"]
os.makedirs(os.path.join(HERE, "voice"), exist_ok=True)
for i, sc in enumerate(scenes):
    path = os.path.join(HERE, "voice", f"{i:02d}.wav")
    with wave.open(path, "wb") as w:
        voice.synthesize_wav(sc["voice"], w, syn_config=config)
    with wave.open(path) as r:
        print(f"{i:02d} {sc['id']:<11} {r.getnframes() / r.getframerate():5.1f}s")
