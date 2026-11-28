#!/usr/bin/env python3
"""OG/Twitter preview (1200x630): staged Stage-1 shot (capture-og.py) + the title in the same style as the old thumb
(Courier-style bold, #ffee00 with an orange offset shadow; subtitle #88ddff on a dark shadow)."""
import sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter
src, out = sys.argv[1], sys.argv[2]
im = Image.open(src).convert('RGB').resize((1200, 630), Image.LANCZOS)
# gentle bottom darkening so the title reads on the red road
grad = Image.new('L', (1200, 630), 0)
gd = ImageDraw.Draw(grad)
for y in range(630):
    t = max(0, (y - 400) / 230)
    gd.line([(0, y), (1200, y)], fill=int(120 * t * t))
im = Image.composite(Image.new('RGB', (1200, 630), (12, 10, 18)), im, grad)
F = '/usr/share/fonts/truetype/sand-box/google/Courier Prime/CourierPrime-Bold.ttf'
d = ImageDraw.Draw(im)
def centered(text, y, size, fill, shadow, off, spacing=0):
    f = ImageFont.truetype(F, size)
    w = sum(d.textlength(c, font=f) + spacing for c in text) - spacing
    x = (1200 - w) / 2
    for dx, dy, col in [(o, o, shadow) for o in range(1, off + 1)] + [(0, 0, fill)]:
        xx = x
        for c in text:
            d.text((xx + dx, y + dy), c, font=f, fill=col, stroke_width=0)
            xx += d.textlength(c, font=f) + spacing
centered('PENGUIN ADVENTURE 3D', 508, 64, (255, 238, 0), (180, 80, 0), 5, spacing=1)
centered('FASE 1  ·  TRILHA DA FLORESTA', 585, 22, (136, 221, 255), (20, 40, 70), 2, spacing=2)
im.save(out, optimize=True)
print(out, im.size)
