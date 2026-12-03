import os
from PIL import Image, ImageDraw

OUT = r"e:\生物信息学\panloom\web\public\icons"
os.makedirs(OUT, exist_ok=True)

LINEN = (233, 231, 224, 255)
INDIGO = (42, 74, 107, 255)
INDIGO_DEEP = (28, 51, 73, 255)
OCHRE = (176, 114, 42, 255)
S = 1024


def draw_mark(draw, box, thread):
    """Warp threads vertical, weft threads horizontal, one ochre knot."""
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    warp = [0.18, 0.42, 0.68, 0.86]
    for fx in warp:
        x = x0 + w * fx
        draw.rectangle([x - thread / 2, y0, x + thread / 2, y1], fill=INDIGO)

    weft = [
        (0.10, 0.34, 0.18),
        (0.34, 0.72, 0.42),
        (0.14, 0.62, 0.68),
        (0.52, 0.90, 0.86),
    ]
    for a, b, fy in weft:
        y = y0 + h * fy
        draw.rectangle([x0 + w * a, y - thread / 2, x0 + w * b, y + thread / 2], fill=INDIGO_DEEP)

    # ochre highlight thread: crosses the middle, slightly thicker
    y = y0 + h * 0.55
    draw.rectangle([x0 + w * 0.24, y - thread * 0.75, x0 + w * 0.78, y + thread * 0.75], fill=OCHRE)

    # knot
    r = thread * 1.9
    cx, cy = x0 + w * 0.42, y
    draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=LINEN)
    draw.ellipse([cx - r * 0.72, cy - r * 0.72, cx + r * 0.72, cy + r * 0.72], fill=OCHRE)


def make(size, scale, name):
    img = Image.new("RGBA", (S, S), LINEN)
    d = ImageDraw.Draw(img)
    side = S * scale
    box = ((S - side) / 2, (S - side) / 2, (S + side) / 2, (S + side) / 2)
    draw_mark(d, box, S * 0.022 * scale + S * 0.004)
    img = img.resize((size, size), Image.LANCZOS).convert("RGB")
    path = os.path.join(OUT, name)
    img.save(path, "PNG", optimize=True)
    print(name, size, os.path.getsize(path))


make(512, 0.86, "icon-512.png")
make(192, 0.86, "icon-192.png")
make(512, 0.60, "icon-maskable-512.png")
make(180, 0.86, "apple-touch-icon.png")
