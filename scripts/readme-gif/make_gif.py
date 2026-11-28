"""Join the frames from six-steps.gen.ts into docs/images/six-steps.gif (npm run readme:gif).

Uses Pillow (pip install pillow): a build-time tool for the README only, not part of the app.
"""
import json
from pathlib import Path

from PIL import Image

FRAMES = Path('scripts/readme-gif/frames')
OUT = Path('docs/images/six-steps.gif')
WIDTH = 800  # README width; keeps the file small

holds = json.loads((FRAMES / 'holds.json').read_text(encoding='utf-8'))
frames = []
for h in holds:
    im = Image.open(FRAMES / h['file']).convert('RGB')
    im = im.resize((WIDTH, round(im.height * WIDTH / im.width)), Image.LANCZOS)
    frames.append(im)
# One shared palette from all frames, so colours stay steady between frames.
sheet = Image.new('RGB', (frames[0].width, frames[0].height * len(frames)))
for i, f in enumerate(frames):
    sheet.paste(f, (0, i * f.height))
palette = sheet.quantize(colors=128, method=Image.Quantize.MEDIANCUT)
paletted = [f.quantize(palette=palette, dither=Image.Dither.NONE) for f in frames]
OUT.parent.mkdir(parents=True, exist_ok=True)
paletted[0].save(OUT, save_all=True, append_images=paletted[1:], duration=[h['ms'] for h in holds], loop=0, optimize=True)
print(f'{OUT}: {len(frames)} frames, {OUT.stat().st_size // 1024} kB')
