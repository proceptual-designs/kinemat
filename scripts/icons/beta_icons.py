"""Make the beta (testing build) icons in public/beta/ from the release icons in public/.

Each icon gets an amber band reading BETA across its empty lower part. The maskable icon's band sits inside the
safe zone (the central circle of radius 40%), so no launcher's mask cuts it off.

Run with Python 3 and Pillow: python scripts/icons/beta_icons.py (or npm run icons:beta). It needs a bold sans
font; it looks for Arial Bold (Windows), then DejaVu Sans Bold (Linux), then Helvetica (macOS).
"""
import os

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public')
OUT = os.path.join(ROOT, 'beta')
AMBER = (245, 159, 0)
NAVY = (11, 61, 92)  # the icon's own background, so the text matches the brand
FONTS = ['C:/Windows/Fonts/arialbd.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
         '/System/Library/Fonts/Helvetica.ttc']

# name -> (band top, band bottom), as fractions of the icon's height
ICONS = {
    'pwa-192.png': (0.83, 1.0),
    'pwa-512.png': (0.83, 1.0),
    'apple-touch-icon.png': (0.83, 1.0),
    'pwa-maskable-512.png': (0.72, 0.84),
}


def font(px):
    for f in FONTS:
        if os.path.exists(f):
            return ImageFont.truetype(f, px)
    raise SystemExit('No bold font found; add one to FONTS.')


def mark(name, top, bottom):
    im = Image.open(os.path.join(ROOT, name)).convert('RGB')
    w, h = im.size
    d = ImageDraw.Draw(im)
    y0, y1 = round(top * h), round(bottom * h)
    d.rectangle([0, y0, w, y1], fill=AMBER)
    f = font(round((y1 - y0) * 0.72))
    d.text((w / 2, (y0 + y1) / 2), 'BETA', font=f, fill=NAVY, anchor='mm')
    im.save(os.path.join(OUT, name), optimize=True)


os.makedirs(OUT, exist_ok=True)
for n, (a, b) in ICONS.items():
    mark(n, a, b)
print('wrote', ', '.join(ICONS), 'to public/beta/')
