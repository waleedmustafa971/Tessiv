# Tessiv product film

A 1:41, 1080p30 motion-graphics film covering every Tessiv feature, with offline neural narration, a CC BY music bed, burned-in captions and a WebVTT caption file. The finished film is published with the landing page in `landing/dist/media/`.

## Inputs (not committed)

- `shots/*.png`: real Tessiv screenshots from the test phone (dark theme, navigation bar cropped), named as in `script.json`. Raw device screenshots are kept out of Git per `AGENTS.md`; recapture them to re-render.
- `voices/en_US-ljspeech-medium.onnx` and `.onnx.json`: Piper voice from https://huggingface.co/rhasspy/piper-voices (SHA-256 `6f52a751e2349abe7a76735eb09dc1875298c77ea2342ffd2fef79ff81b87f22`), trained on the public-domain LJ Speech dataset. Do not swap in `lessac`: its training data is under a research-only licence.
- `build/clean-soul.ogg`: “Clean Soul” by Kevin MacLeod, CC BY 3.0, from https://upload.wikimedia.org/wikipedia/commons/4/43/Kevin_MacLeod_-_Clean_Soul.ogg.

## Render

```powershell
py -m pip install piper-tts pillow numpy imageio-ffmpeg
py voice.py             # narration clips -> voice/NN.wav (scene timing follows their lengths)
py render.py preview    # one still per scene -> out/preview-NN.jpg
py render.py            # out/tessiv-film.mp4, tessiv-film.vtt, tessiv-film-poster.jpg
Copy-Item out/tessiv-film.mp4, out/tessiv-film.vtt, out/tessiv-film-poster.jpg ../../landing/dist/media/
```

`script.json` holds each scene's titles, screenshot and narration; the captions are the narration text. Audio: narration at the front, music ducked under it by a sidechain compressor, limiter at -1.5 dBFS (auto-level off). Segoe UI fonts are read from Windows.

## Honesty notes

The AI scene shows the Ask Tessiv screen with a typed question and no generated answer. The on-device answers were produced by a 0.6B stand-in model on a 4 GB test phone and were not accurate enough to show; the real Gemma models have not been tested on a capable phone yet.
