"""Renders the Tessiv film: 1080p30 motion graphics, Piper narration, CC BY music bed, burned-in captions and a VTT file.

Usage (from media/film):  python render.py            -> out/tessiv-film.mp4, out/tessiv-film.vtt, out/tessiv-film-poster.jpg
Inputs: script.json, shots/<scene>.png (real Tessiv screens), voice/<nn>.wav (from voice.py), build/clean-soul.ogg.
"""
import json, math, os, subprocess, sys, wave
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
import imageio_ffmpeg

HERE = os.path.dirname(os.path.abspath(__file__))
W, H, FPS = 1920, 1080, 30
FF = imageio_ffmpeg.get_ffmpeg_exe()
FONTS = r"C:\Windows\Fonts"
ACCENT = (117, 185, 154)       # Tessiv mint (dark theme accent)
DEEP = (37, 107, 86)           # Tessiv green
TEXT = (245, 245, 247)
MUTED = (150, 152, 155)

def font(name, size):
    return ImageFont.truetype(os.path.join(FONTS, name), size)

F_TITLE = lambda s: font("seguisb.ttf", s)
F_BODY = lambda s: font("segoeui.ttf", s)
F_LIGHT = lambda s: font("segoeuil.ttf", s)
F_BOLD = lambda s: font("segoeuib.ttf", s)

def ease_out(t): t = min(max(t, 0.0), 1.0); return 1 - (1 - t) ** 3
def ease_in_out(t): t = min(max(t, 0.0), 1.0); return t * t * (3 - 2 * t)

# ---------- timeline ----------
script = json.load(open(os.path.join(HERE, "script.json"), encoding="utf8"))
scenes = script["scenes"]

def wav_seconds(path):
    with wave.open(path) as w:
        return w.getnframes() / float(w.getframerate())

timeline, t = [], 0.0
for i, sc in enumerate(scenes):
    vpath = os.path.join(HERE, "voice", f"{i:02d}.wav")
    vdur = wav_seconds(vpath) if os.path.exists(vpath) else len(sc["voice"].split()) / 2.6
    lead = 0.9 if i == 0 else 0.55
    dur = max(vdur + lead + 1.0, 4.2 if sc["kind"] != "logo" else 4.8)
    if sc.get("credit"): dur += 3.0
    timeline.append({"scene": sc, "index": i, "start": t, "dur": dur, "voice": vpath, "vstart": t + lead, "vdur": vdur})
    t += dur
TOTAL = t

# ---------- static layers ----------
def background(phase):
    """Near-black stage with a soft drifting green glow."""
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    cx = W * (0.68 + 0.04 * math.sin(phase)); cy = H * (0.48 + 0.03 * math.cos(phase * 0.7))
    d = np.sqrt(((xx - cx) / (W * 0.55)) ** 2 + ((yy - cy) / (H * 0.75)) ** 2)
    glow = np.clip(1.0 - d, 0, 1) ** 2.2
    base = np.zeros((H, W, 3), np.float32) + np.array([6, 7, 8], np.float32)
    base += glow[..., None] * np.array([18, 52, 40], np.float32)
    return Image.fromarray(np.clip(base, 0, 255).astype(np.uint8), "RGB")

BG_CACHE = {}
def bg_for(index):
    if index not in BG_CACHE: BG_CACHE[index] = background(index * 0.9)
    return BG_CACHE[index]

def text_layer(lines, fnt, fill, spacing=1.08, tracking=0):
    asc, desc = fnt.getmetrics(); lh = int((asc + desc) * spacing)
    widths = [int(fnt.getlength(l)) + tracking * len(l) for l in lines] or [1]
    img = Image.new("RGBA", (max(widths) + 8, lh * len(lines) + 8), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    for i, l in enumerate(lines):
        if tracking:
            x = 0
            for ch in l: d.text((x, i * lh), ch, font=fnt, fill=fill); x += fnt.getlength(ch) + tracking
        else:
            d.text((0, i * lh), l, font=fnt, fill=fill)
    return img, lh

def wrap(text, fnt, maxw):
    words, lines, cur = text.split(), [], ""
    for w_ in words:
        trial = (cur + " " + w_).strip()
        if fnt.getlength(trial) <= maxw: cur = trial
        else: lines.append(cur); cur = w_
    if cur: lines.append(cur)
    return lines

def rounded_mask(size, r):
    m = Image.new("L", size, 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, size[0] - 1, size[1] - 1), r, fill=255); return m

def phone_image(shot_path, height=800):
    """Real screenshot inside a dark, rounded device frame with a soft shadow."""
    shot = Image.open(shot_path).convert("RGB")
    sw = int(shot.width * (height - 36) / shot.height)
    shot = shot.resize((sw, height - 36), Image.LANCZOS)
    pw, ph = sw + 36, height
    pad = 80
    img = Image.new("RGBA", (pw + pad * 2, ph + pad * 2), (0, 0, 0, 0))
    shadow = Image.new("L", img.size, 0)
    ImageDraw.Draw(shadow).rounded_rectangle((pad + 10, pad + 30, pad + pw - 10, pad + ph + 10), 70, fill=170)
    img.putalpha(shadow.filter(ImageFilter.GaussianBlur(38)))
    frame = Image.new("RGBA", (pw, ph), (24, 25, 27, 255))
    frame.putalpha(rounded_mask((pw, ph), 64))
    ImageDraw.Draw(frame).rounded_rectangle((1, 1, pw - 2, ph - 2), 63, outline=(70, 72, 76, 255), width=2)
    screen = shot.convert("RGBA"); screen.putalpha(rounded_mask(shot.size, 46))
    frame.alpha_composite(screen, (18, 18))
    img.alpha_composite(frame, (pad, pad))
    return img

def logo_image(size, color):
    """The interlocking T mark from assets/tessiv.svg (128-unit viewbox)."""
    s = size / 128.0
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0)); d = ImageDraw.Draw(img)
    for poly in ([(24,24),(104,24),(104,40),(72,40),(72,104),(56,104),(56,40),(24,40)],
                 [(24,56),(40,56),(40,88),(48,88),(48,104),(24,104)],
                 [(88,56),(104,56),(104,104),(80,104),(80,88),(88,88)]):
        d.polygon([(x * s, y * s) for x, y in poly], fill=color)
    return img

# pre-render per-scene assets
assets = []
for item in timeline:
    sc = item["scene"]; a = {}
    if sc["kind"] == "phone":
        a["phone"] = phone_image(os.path.join(HERE, "shots", sc["shot"]))
    if sc["kind"] == "logo":
        a["logo"] = logo_image(240, ACCENT)
        a["word"], _ = text_layer([sc["title"]], F_TITLE(120), TEXT)
        a["sub"], _ = text_layer([sc["sub"]], F_LIGHT(46), MUTED)
    else:
        a["eyebrow"], _ = text_layer([sc["eyebrow"]], F_BOLD(24), ACCENT, tracking=5)
        big = 104 if sc["kind"] == "words" else 92
        a["lines"] = [text_layer([l], F_TITLE(big), TEXT)[0] for l in sc["title"].split("\n")]
        a["line_h"] = int(sum(F_TITLE(big).getmetrics()) * 1.04)
        a["sub"], _ = text_layer(wrap(sc["sub"], F_BODY(34), 720), F_BODY(34), MUTED, spacing=1.3)
    cap_font = F_BODY(31)
    lines = wrap(sc["voice"], cap_font, 1360)
    # captions show at most two lines at a time; long lines are split into timed chunks
    chunks = [lines[i:i + 2] for i in range(0, len(lines), 2)]
    a["captions"] = []
    total_words = max(1, sum(len(" ".join(c).split()) for c in chunks)); acc = 0
    for c in chunks:
        n = len(" ".join(c).split())
        a["captions"].append((acc / total_words, (acc + n) / total_words, c))
        acc += n
    if sc.get("credit"):
        a["credit"], _ = text_layer(wrap(script["music"]["credit"] + "  Narration: Piper text-to-speech.", F_BODY(22), 1500), F_BODY(22), (120, 122, 125), spacing=1.35)
    assets.append(a)

CAP_FONT = F_BODY(31)
def caption_layer(lines):
    asc, desc = CAP_FONT.getmetrics(); lh = int((asc + desc) * 1.25)
    tw = max(int(CAP_FONT.getlength(l)) for l in lines)
    img = Image.new("RGBA", (tw + 56, lh * len(lines) + 30), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((0, 0, img.width - 1, img.height - 1), 18, fill=(0, 0, 0, 150))
    for i, l in enumerate(lines):
        d.text(((img.width - CAP_FONT.getlength(l)) / 2, 14 + i * lh), l, font=CAP_FONT, fill=(240, 240, 242, 255))
    return img
CAP_CACHE = {}

def with_alpha(img, alpha):
    if alpha >= 0.999: return img
    out = img.copy(); a = out.getchannel("A").point(lambda v: int(v * max(alpha, 0.0))); out.putalpha(a); return out

def draw_frame(tsec):
    item = next((x for x in timeline if x["start"] <= tsec < x["start"] + x["dur"]), timeline[-1])
    i = item["index"]; sc = item["scene"]; a = assets[i]
    lt = tsec - item["start"]; dur = item["dur"]
    frame = bg_for(i).convert("RGBA")
    if sc["kind"] == "logo":
        p = ease_out(lt / 1.4)
        logo = a["logo"]; sz = int(240 * (0.86 + 0.14 * p))
        lg = logo.resize((sz, sz), Image.LANCZOS)
        # vertical reveal wipe
        reveal = Image.new("L", lg.size, 0); ImageDraw.Draw(reveal).rectangle((0, 0, lg.width, int(lg.height * p)), fill=255)
        lg.putalpha(Image.fromarray(np.minimum(np.array(lg.getchannel("A")), np.array(reveal))))
        frame.alpha_composite(lg, ((W - sz) // 2, int(H * 0.30 - sz / 2 + 30 * (1 - p))))
        wp = ease_out((lt - 0.8) / 1.0)
        frame.alpha_composite(with_alpha(a["word"], wp), ((W - a["word"].width) // 2, int(H * 0.50 + 20 * (1 - wp))))
        sp = ease_out((lt - 1.4) / 1.0)
        frame.alpha_composite(with_alpha(a["sub"], sp), ((W - a["sub"].width) // 2, int(H * 0.63)))
        if "credit" in a:
            cp = ease_out((lt - (dur - 3.6)) / 0.8)
            frame.alpha_composite(with_alpha(a["credit"], cp), ((W - a["credit"].width) // 2, H - 150))
    else:
        left = 180 if sc["kind"] == "phone" else (W - max(l.width for l in a["lines"])) // 2
        top = 300 if sc["kind"] == "phone" else 250
        ep = ease_out(lt / 0.7)
        frame.alpha_composite(with_alpha(a["eyebrow"], ep), (left, top - 60))
        y = top
        for k, line in enumerate(a["lines"]):
            lp = ease_out((lt - 0.15 - k * 0.14) / 0.9)
            x = left if sc["kind"] == "phone" else (W - line.width) // 2
            frame.alpha_composite(with_alpha(line, lp), (x, int(y + 36 * (1 - lp))))
            y += a["line_h"]
        sp = ease_out((lt - 0.7) / 0.9)
        sx = left if sc["kind"] == "phone" else (W - a["sub"].width) // 2
        frame.alpha_composite(with_alpha(a["sub"], sp), (sx, y + 34))
        if sc["kind"] == "phone":
            pp = ease_out((lt - 0.2) / 1.1)
            ph = a["phone"]; zoom = 0.94 + 0.06 * ease_in_out(lt / dur)
            pw_, phh = int(ph.width * zoom), int(ph.height * zoom)
            img = ph.resize((pw_, phh), Image.BILINEAR)
            cx = 1330 + int(140 * (1 - pp)); cy = 470 + int(10 * math.sin(lt * 0.9)) + int(60 * (1 - pp))
            frame.alpha_composite(with_alpha(img, pp), (cx - pw_ // 2, cy - phh // 2))
    # captions follow the narration, chunk by chunk
    vt = tsec - item["vstart"]
    if 0 <= vt <= item["vdur"] + 0.3:
        frac = vt / max(item["vdur"], 0.1)
        for (s0, s1, lines) in a["captions"]:
            if s0 <= frac < s1 or (frac >= 1 and s1 >= 0.999):
                key = (i, s0)
                if key not in CAP_CACHE: CAP_CACHE[key] = caption_layer(lines)
                cap = CAP_CACHE[key]
                frame.alpha_composite(cap, ((W - cap.width) // 2, H - 70 - cap.height))
                break
    # dip to black between scenes
    edge = min(lt / 0.35, (dur - lt) / 0.35, 1.0)
    rgb = frame.convert("RGB")
    if edge < 1.0: rgb = Image.blend(Image.new("RGB", (W, H), (0, 0, 0)), rgb, ease_in_out(edge))
    return rgb

def build_audio(out_wav):
    """Narration placed on the timeline, over the music bed ducked under the voice and faded at the end."""
    inputs, filters, labels = [], [], []
    for n, item in enumerate(timeline):
        if os.path.exists(item["voice"]):
            inputs += ["-i", item["voice"]]
            ms = int(item["vstart"] * 1000)
            filters.append(f"[{len(labels)}:a]aresample=44100,aformat=channel_layouts=stereo,adelay={ms}|{ms}[v{n}]")
            labels.append(f"[v{n}]")
    music_idx = len(labels)
    music = os.path.join(HERE, script["music"]["file"])
    inputs += ["-i", music, "-i", music]
    fade_start = max(TOTAL - 4.0, 0)
    # the track is shorter than the film: join a second copy with a crossfade instead of a hard loop seam
    filters.append(f"[{music_idx}:a][{music_idx + 1}:a]acrossfade=d=4:c1=tri:c2=tri[music]")
    filters.append(f"{''.join(labels)}amix=inputs={len(labels)}:normalize=0,volume=1.6,asplit=2[voice][key]")
    filters.append(f"[music]atrim=0:{TOTAL:.2f},volume=1.8,afade=t=in:d=2,afade=t=out:st={fade_start:.2f}:d=4[bed]")
    filters.append("[bed][key]sidechaincompress=threshold=0.03:ratio=6:attack=40:release=600[ducked]")
    filters.append("[ducked][voice]amix=inputs=2:normalize=0,alimiter=limit=0.84:level=0[out]")
    cmd = [FF, "-y", "-hide_banner", "-v", "error"] + inputs + ["-filter_complex", ";".join(filters), "-map", "[out]", "-t", f"{TOTAL:.2f}", "-ar", "44100", out_wav]
    subprocess.run(cmd, check=True)

def vtt_time(s):
    h = int(s // 3600); m = int(s % 3600 // 60); sec = s % 60
    return f"{h:02d}:{m:02d}:{sec:06.3f}"

def write_vtt(path):
    out = ["WEBVTT", ""]
    for item, a in zip(timeline, assets):
        for (s0, s1, lines) in a["captions"]:
            st = item["vstart"] + s0 * item["vdur"]; en = item["vstart"] + s1 * item["vdur"]
            out += [f"{vtt_time(st)} --> {vtt_time(en)}", "\n".join(lines), ""]
    open(path, "w", encoding="utf8").write("\n".join(out))

def main():
    out = os.path.join(HERE, "out"); os.makedirs(out, exist_ok=True)
    video_only = os.path.join(out, "video-only.mp4"); audio = os.path.join(out, "audio.wav")
    frames = int(TOTAL * FPS)
    print(f"timeline {TOTAL:.1f}s, {frames} frames", flush=True)
    enc = subprocess.Popen([FF, "-y", "-hide_banner", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                            "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart", video_only], stdin=subprocess.PIPE)
    for f in range(frames):
        enc.stdin.write(draw_frame(f / FPS).tobytes())
        if f % 150 == 0: print(f"frame {f}/{frames}", flush=True)
    enc.stdin.close(); enc.wait()
    if enc.returncode: sys.exit("video encode failed")
    build_audio(audio)
    final = os.path.join(out, "tessiv-film.mp4")
    subprocess.run([FF, "-y", "-hide_banner", "-v", "error", "-i", video_only, "-i", audio, "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-shortest", "-movflags", "+faststart", final], check=True)
    draw_frame(timeline[0]["start"] + 3.2).save(os.path.join(out, "tessiv-film-poster.jpg"), quality=88)
    write_vtt(os.path.join(out, "tessiv-film.vtt"))
    print("done", final, f"{os.path.getsize(final) / 1e6:.1f} MB", flush=True)

if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "preview":
        os.makedirs(os.path.join(HERE, "out"), exist_ok=True)
        for item in timeline:
            draw_frame(item["start"] + min(item["dur"] - 0.6, 3.0)).save(os.path.join(HERE, "out", f"preview-{item['index']:02d}.jpg"), quality=85)
        print(f"previews written; total {TOTAL:.1f}s")
    else:
        main()
