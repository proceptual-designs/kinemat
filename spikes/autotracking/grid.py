"""Usage: python grid.py clip frame out.png [x0 y0 x1 y1]  - frame with a labelled 50 px grid (crop optional)."""
import subprocess, sys
from PIL import Image, ImageDraw
clip, fr, out = sys.argv[1], int(sys.argv[2]), sys.argv[3]
w, h = map(int, subprocess.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=width,height','-of','csv=p=0',clip]).decode().strip().split(','))
raw = subprocess.check_output(['ffmpeg','-v','error','-i',clip,'-vf',f'select=eq(n\\,{fr})','-frames:v','1','-f','rawvideo','-pix_fmt','rgb24','-'])
im = Image.frombytes('RGB',(w,h),raw)
box = tuple(map(int, sys.argv[4:8])) if len(sys.argv) > 4 else (0,0,w,h)
im = im.crop(box); sc = 1
if len(sys.argv) > 4: sc = max(1, 600 // max(im.width, im.height)); im = im.resize((im.width*sc, im.height*sc), Image.NEAREST)
d = ImageDraw.Draw(im); step = 50 if len(sys.argv) <= 4 else 10
for gx in range((box[0]//step+1)*step, box[2], step):
    X=(gx-box[0])*sc; d.line([(X,0),(X,im.height)], fill=(0,255,255) if gx%100 else (255,0,255)); d.text((X+2,2),str(gx),fill=(255,0,255))
for gy in range((box[1]//step+1)*step, box[3], step):
    Y=(gy-box[1])*sc; d.line([(0,Y),(im.width,Y)], fill=(0,255,255) if gy%100 else (255,0,255)); d.text((2,Y+2),str(gy),fill=(255,0,255))
im.save(out)
