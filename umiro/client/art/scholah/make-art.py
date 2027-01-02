#!/usr/bin/env python3
"""ScholahRO's own art, drawn by code (ScholahROv1.0.00, Salem 2026-12-31). Nothing here comes from Gravity's game data.
Run from this folder: python3 make-art.py   (needs Pillow and the DejaVu fonts, whose licence lets their letters be drawn into pictures).
Each picture is written under data/ with the game's own path, so the umiRO client server (umiro-client.mjs) sends it to ScholahRO in
place of the game's picture. Magenta (255, 0, 255) is the game's see-through colour."""
import math, os
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf'
SMALL = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
MAGENTA = (255, 0, 255)

def logo():
    """The login screen's logo (data/texture/scr_logo.bmp, 378 x 227): an open book under a star, "ScholahRO" on a ribbon."""
    w, h = 378, 227
    im = Image.new('RGB', (w, h), MAGENTA)
    d = ImageDraw.Draw(im)
    cx = w // 2
    # the star
    pts = []
    for i in range(10):
        r = 34 if i % 2 == 0 else 14
        a = -math.pi / 2 + i * math.pi / 5
        pts.append((cx + r * math.cos(a), 48 + r * math.sin(a)))
    d.polygon(pts, fill=(240, 196, 70), outline=(70, 40, 10))
    # the open book: two pages
    for side in (-1, 1):
        x0 = cx + side * 6
        x1 = cx + side * 110
        d.polygon([(x0, 92), (x1, 80), (x1, 140), (x0, 152)], fill=(232, 238, 250), outline=(24, 40, 80))
        for k in range(5):
            y = 100 + k * 9
            d.line([(x0 + side * 12, y + 2), (x1 - side * 14, y - 9 + k * 0.5)], fill=(120, 140, 190), width=2)
    d.rectangle([cx - 6, 90, cx + 6, 154], fill=(24, 40, 80))
    # the ribbon with the name
    d.polygon([(18, 158), (360, 158), (344, 178), (360, 200), (18, 200), (34, 178)], fill=(20, 110, 120), outline=(6, 40, 46))
    font = ImageFont.truetype(FONT, 30)
    text = 'ScholahRO'
    tw = d.textlength(text, font=font)
    d.text((cx - tw / 2 + 2, 160 + 2), text, font=font, fill=(6, 40, 46))
    d.text((cx - tw / 2, 160), text, font=font, fill=(250, 246, 230))
    d.fontmode = '1'  # no soft edges over the see-through magenta (they would show as a pink fringe)
    small = ImageFont.truetype(SMALL, 11)
    sub = 'an umiRO world on uminion.com'
    sw = d.textlength(sub, font=small)
    d.text((cx - sw / 2, 207), sub, font=small, fill=(250, 246, 230), stroke_width=2, stroke_fill=(6, 40, 46))
    # any pixel that came out nearly magenta becomes magenta, so the game shows no pink fringe
    px = im.load()
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            if r > 200 and b > 200 and g < 120:
                px[x, y] = MAGENTA
    return im

def main():
    out = os.path.join(HERE, 'data', 'texture', 'scr_logo.bmp')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    logo().save(out, 'BMP')
    print('wrote', os.path.relpath(out, HERE))

if __name__ == '__main__':
    main()
