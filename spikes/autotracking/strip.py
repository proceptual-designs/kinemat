"""Filmstrip: chosen frames of a track with each listed method's mark. Usage: strip.py key resdir methods frames out"""
import json, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw
key, resdirs, methods, frs, out = sys.argv[1], sys.argv[2].split('+'), sys.argv[3].split(','), [int(x) for x in sys.argv[4].split(',')], sys.argv[5]
clips = {c['id']: c for c in json.load(open('clips.json'))}
runs = {}
for rd in resdirs:
    d = json.load(open(f'{rd}/{key}.json')); runs.update(d['runs'])
w, h = d['w'], d['h']
COL = [(255, 0, 255), (0, 255, 255), (255, 255, 0), (0, 255, 0), (255, 0, 0)]
tiles = []
for fr in frs:
    raw = subprocess.check_output(['ffmpeg', '-v', 'error', '-i', clips[d['clip']]['file'], '-vf', f'select=eq(n\,{fr})', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])
    im = Image.frombytes('RGB', (w, h), raw)
    pts = [runs[m]['pts'][fr] for m in methods]
    cx = np.mean([p[0] for p in pts if p] or [w / 2]); cy = np.mean([p[1] for p in pts if p] or [h / 2])
    S = 8 * d['r']
    box = (int(max(0, cx - S)), int(max(0, cy - S)), int(min(w, cx + S)), int(min(h, cy + S)))
    im = im.crop(box); sc = 300 / max(im.size); im = im.resize((int(im.width * sc), int(im.height * sc)))
    dr = ImageDraw.Draw(im)
    for k, (m, p) in enumerate(zip(methods, pts)):
        if p:
            X, Y = (p[0] - box[0]) * sc, (p[1] - box[1]) * sc
            dr.line([X - 8, Y, X + 8, Y], fill=COL[k], width=2); dr.line([X, Y - 8, X, Y + 8], fill=COL[k], width=2)
    dr.text((3, 3), f'frame {fr}', fill=(255, 255, 255))
    tiles.append(im)
W = sum(t.width for t in tiles) + 4 * len(tiles)
o = Image.new('RGB', (W, max(t.height for t in tiles) + 16), 'black')
x = 0
for t in tiles:
    o.paste(t, (x, 16)); x += t.width + 4
ImageDraw.Draw(o).text((3, 2), '  '.join(f'{m}={["magenta","cyan","yellow","green","red"][k]}' for k, m in enumerate(methods)), fill=(255, 255, 255))
o.save(out); print(o.size)
