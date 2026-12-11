import os
from PIL import Image

D = os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets")
files = sorted(f for f in os.listdir(D) if f.lower().endswith(".png"))
before = after = 0
for f in files:
    src = os.path.join(D, f)
    dst = os.path.splitext(src)[0] + ".webp"
    im = Image.open(src)
    if im.mode not in ("RGB", "RGBA"):
        im = im.convert("RGBA" if "A" in im.getbands() else "RGB")
    max_w = 1400
    if im.width > max_w:
        h = round(im.height * max_w / im.width)
        im = im.resize((max_w, h), Image.LANCZOS)
    im.save(dst, "WEBP", quality=82, method=6)
    b0, b1 = os.path.getsize(src), os.path.getsize(dst)
    before += b0
    after += b1
    print("%-22s %6.2fMB -> %6.2fMB" % (f, b0/1048576, b1/1048576))
    os.remove(src)
print("TOTAL %.2fMB -> %.2fMB" % (before/1048576, after/1048576))
