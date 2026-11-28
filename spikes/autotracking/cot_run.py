"""CoTracker3 (offline) as a large-model reference: track the snapped start point of each track.
Frames are scaled to 512 px wide (the model works at 384x512 anyway); long clips run in 240-frame segments, each
starting from where the last one ended. Writes results_cot/<id>.json."""
import json, glob, os, subprocess, sys, time
import numpy as np
import torch

H = os.path.dirname(os.path.abspath(__file__))
os.makedirs(H + '/results_cot', exist_ok=True)
clips = {c['id']: c for c in json.load(open(H + '/clips.json'))}
flt = sys.argv[1] if len(sys.argv) > 1 else ''
torch.set_num_threads(1)
model = torch.hub.load('facebookresearch/co-tracker', 'cotracker3_offline').eval()
SEG = 240


def frames(file, w, h):
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', file, '-vf', f'scale={w}:{h}', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], stdout=subprocess.PIPE)
    n = w * h * 3
    out = []
    while True:
        b = p.stdout.read(n)
        if len(b) < n:
            break
        out.append(np.frombuffer(b, np.uint8).reshape(h, w, 3))
    return out


for f in sorted(glob.glob(H + '/results/*.json')):
    d = json.load(open(f))
    if flt not in d['clip']:
        continue
    W, Hh = d['w'], d['h']
    sc = 512 / W
    w2, h2 = 512, int(round(Hh * sc / 2)) * 2
    fs = frames(clips[d['clip']]['file'], w2, h2)
    n = len(fs)
    pts, vis = [None] * n, [None] * n
    x, y, t0 = d['start']['x'] * sc, d['start']['y'] * sc, d['from']
    pts[t0] = [d['start']['x'], d['start']['y']]
    tt = 0.0; steps = 0
    while t0 < n - 1:
        t1 = min(n, t0 + SEG)
        video = torch.from_numpy(np.stack(fs[t0:t1])).permute(0, 3, 1, 2)[None].float()
        q = torch.tensor([[[0.0, x, y]]])
        a = time.perf_counter()
        with torch.no_grad():
            tr, v = model(video, queries=q)
        tt += time.perf_counter() - a; steps += t1 - t0 - 1
        tr, v = tr[0, :, 0].numpy(), v[0, :, 0].numpy()
        for k in range(1, t1 - t0):
            vis[t0 + k] = bool(v[k])
            pts[t0 + k] = [float(tr[k, 0] / sc), float(tr[k, 1] / sc)] if v[k] else None
        x, y = float(tr[-1, 0]), float(tr[-1, 1])
        t0 = t1 - 1
    out = {k: v for k, v in d.items() if k != 'runs'}
    out['runs'] = {'cotracker3': {'pts': pts, 'scores': vis, 'msPerFrame': round(1000 * tt / max(1, steps), 1)}}
    json.dump(out, open(f"{H}/results_cot/{d['clip']}__{d['track']}.json", 'w'))
    print(d['clip'], d['track'], sum(1 for p in pts if p), 'pts', out['runs']['cotracker3']['msPerFrame'], 'ms/frame', flush=True)
