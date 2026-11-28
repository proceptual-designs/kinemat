"""Stroboscopic composite of each tracked clip with every method's marks: results/<id>.json -> overlays/<id>.png
Usage: python overlay.py [filter] [results-dir] [overlays-dir]"""
import json, glob, os, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw

H = os.path.dirname(os.path.abspath(__file__))
flt = sys.argv[1] if len(sys.argv) > 1 else ''
RES = sys.argv[2] if len(sys.argv) > 2 else 'results'
OUT = sys.argv[3] if len(sys.argv) > 3 else 'overlays'
os.makedirs(f'{H}/{OUT}', exist_ok=True)
clips = {c['id']: c for c in json.load(open(H + '/clips.json'))}
COL = {'ncc': (230, 25, 75), 'ncc-update': (245, 130, 48), 'colour': (60, 180, 75), 'motion': (0, 130, 200),
       'hybrid': (145, 30, 180), 'v2': (230, 25, 75)}


def frames(file, w, h):
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], stdout=subprocess.PIPE)
    n = w * h * 3
    while True:
        b = p.stdout.read(n)
        if len(b) < n:
            break
        yield np.frombuffer(b, np.uint8).reshape(h, w, 3)


for f in sorted(glob.glob(f'{H}/{RES}/*.json')):
    d = json.load(open(f))
    if flt not in d['clip'] + '__' + d['track']:
        continue
    c = clips[d['clip']]
    w, h = d['w'], d['h']
    allp = [p for r in d['runs'].values() for p in r['pts'] if p]
    last = max(i for r in d['runs'].values() for i, p in enumerate(r['pts']) if p)
    fs = list(frames(c['file'], w, h))
    stack = np.stack(fs[:: max(1, len(fs) // 31)])
    bg = np.median(stack, axis=0).astype(np.int16)
    comp = bg.copy()
    span = range(d['from'], last + 1)
    every = max(1, len(span) // 40)
    for i in span[::every]:
        fr = fs[i].astype(np.int16)
        m = np.abs(fr - bg).sum(axis=2) > 60
        comp[m] = fr[m]
    comp = comp.clip(0, 255).astype(np.uint8)
    # crop to the marks (all methods, but ignore wild outliers by using the start-centred percentiles)
    xs = sorted(p[0] for p in allp); ys = sorted(p[1] for p in allp)
    q = lambda a, t: a[min(len(a) - 1, int(t * len(a)))]
    m = 3 * d['r'] + 20
    x0, x1 = max(0, int(q(xs, 0.02) - m)), min(w, int(q(xs, 0.98) + m))
    y0, y1 = max(0, int(q(ys, 0.02) - m)), min(h, int(q(ys, 0.98) + m))
    base = Image.fromarray(comp[y0:y1, x0:x1])
    sc = min(1.0, 560 / max(base.width, base.height)) if base.width > 280 or base.height > 280 else 560 / max(base.width, base.height)
    panels = []
    for name, run in d['runs'].items():
        im = base.resize((max(1, int(base.width * sc)), max(1, int(base.height * sc))), Image.LANCZOS)
        dr = ImageDraw.Draw(im)
        prev = None
        for i, p in enumerate(run['pts']):
            if p is None:
                prev = None
                continue
            X, Y = (p[0] - x0) * sc, (p[1] - y0) * sc
            if prev:
                dr.line([prev, (X, Y)], fill=COL.get(name, (255, 0, 0)), width=1)
            dr.ellipse([X - 2, Y - 2, X + 2, Y + 2], outline=COL.get(name, (255, 0, 0)))
            prev = (X, Y)
        n = sum(1 for p in run['pts'] if p)
        dr.rectangle([0, 0, im.width, 14], fill=(0, 0, 0))
        dr.text((3, 1), f"{name}  {n} marks  {run['msPerFrame']} ms", fill=(255, 255, 255))
        panels.append(im)
    W = sum(p.width for p in panels) + 4 * (len(panels) - 1)
    out = Image.new('RGB', (W, panels[0].height + 16), 'white')
    ImageDraw.Draw(out).text((3, 2), f"{d['clip']} : {d['track']}  (frames {d['from']}..{last}, r={d['r']:.0f}px)", fill=(0, 0, 0))
    x = 0
    for p in panels:
        out.paste(p, (x, 16)); x += p.width + 4
    out.save(f"{H}/{OUT}/{d['clip']}__{d['track']}.png")
    print('wrote', d['clip'], d['track'], out.size)
