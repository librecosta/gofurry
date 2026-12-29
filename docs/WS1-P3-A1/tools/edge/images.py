"""From the GoFurry root: python docs/WS1-P3-A1/tools/edge/images.py"""
from pathlib import Path
import json
import random
import shutil
import sys
import PIL
from PIL import Image, ImageDraw, ImageFilter, features

out = Path(".local/a1-edge/input")
out.mkdir(parents=True, exist_ok=True)
samples = []
rng = random.Random(50309)
# The optional wheel may already be installed by the project's earlier codec checks.
try:
    import pillow_heif
except ImportError:
    pillow_heif = None
if pillow_heif:
    pillow_heif.register_heif_opener()


def image(w, h, count, alpha=False):
    im = Image.new("RGBA" if alpha else "RGB", (w, h), (0, 0, 0, 0) if alpha else (25, 38, 52))
    d = ImageDraw.Draw(im)
    step = max(2, min(w, h)//14)
    # Synthetic terrain, icons, streaks, dithered dots and transparency.
    for k in range(count):
        x, y = rng.randrange(-step, w), rng.randrange(-step, h)
        size = rng.randint(1, step * (3 if k < count//6 else 1))
        color = (rng.randrange(255), rng.randrange(255), rng.randrange(255))
        if alpha:
            color += (rng.randrange(75, 256),)
        if k % 3 == 0:
            d.ellipse((x, y, x+size, y+size), fill=color)
        elif k % 3 == 1:
            d.polygon([(x, y), (x + size, y + size//2), (x-size, y+size)], fill=color)
        else:
            d.line((x, y, x+size, y+size), fill=color, width=max(1, size//10))
    return im


def save(label, im, **opts):
    im.save(out / label, **opts)
    samples.append(label)


for i in range(100):
    fmt = ["png", "jpg", "webp", "png"][i % 4]
    side = [32, 64, 96, 128, 192][i % 5]
    save(f"tile-{i:02}.{fmt}", image(side, side, i*2 + 28, i%4 == 3), quality=86)

for i, (w, h) in enumerate([(640, 480), (1280, 960), (1600, 900), (1080, 1920), (2688, 1792),
                             (3840, 2160), (4500, 3000), (800, 8000), (5120, 4096)]):
    art = image(w, h, int((w*h)**0.5)*4)
    # Multiscale texture reuses the same source across lossy/lossless variants.
    low = Image.frombytes("L", (w//8, h//8), rng.randbytes((w//8)*(h//8))).resize((w,h), Image.Resampling.BICUBIC)
    texture = Image.blend(art, low.convert("RGB"), .24)
    if i < 8:
        save(f"land-{i}.jpg", texture, quality=90)
    if i in (1, 2, 4):
        save(f"land-{i}.png", texture)
        save(f"alpha-{i}.png", image(w, h, 650, True))
    if i in (1, 3, 5, 6):
        save(f"land-{i}.webp", texture, quality=82)
    if i in (1, 3):
        if features.check("avif"):
            save(f"land-{i}.avif", texture, quality=72, speed=9, max_threads=2)
        if pillow_heif:
            save(f"land-{i}.heic", texture, quality=75, enc_params={"preset":"ultrafast","x265:pools":"1"})
    if i == 8:
        save("poster.png", art)
    del art, low, texture

frames = [image(480, 360, 135) for _ in range(8)]
for ext in ("gif", "png", "webp"):
    save("motion."+ext, frames[0], save_all=True, append_images=frames[1:], duration=120, loop=0)
for name in ("still.heic", "still.avif", "privacy.jpg", "thin.png", "still.bmp"):
    shutil.copyfile(Path("services/edge/tests/images") / name, out / name)
    samples.append(name)
meta = {"seed":50309,"pillow":PIL.__version__, "pillow_heif":pillow_heif.__version__ if pillow_heif else None,
        "python":sys.version.split(" ")[0],"samples":samples}
size = sum((out / name).stat().st_size for name in samples)
assert size < 320 * 1024**2
(out / "samples.json").write_text(json.dumps(meta), encoding="utf-8")
print(len(samples), size, "bytes")
