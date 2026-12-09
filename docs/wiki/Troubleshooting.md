# Troubleshooting

**"This browser cannot play this video."** The video is in a format the browser cannot decode, often HEVC from an
iPhone. Film again with Settings, Camera, Formats, *Most Compatible*, or convert the file to MP4 (H.264): see
[Sample videos and datasets](Sample-videos-and-datasets.md#converting-a-video-to-mp4-h264).

**The badge says "Frame timing approximate".** The browser can play the video but not decode it frame by frame (common
for WebM and some MOV files, and in some browsers). Times come from the frame rate rather than from each frame, so
they may be slightly out. For measurements, convert to MP4 (H.264).

**A mark stays put for a few frames while the object moves, or the picture repeats.** Some phones' hardware video
decoders repeat a frame now and then. Kinemat uses the browser's software decoder for videos up to 1080p to avoid this.
If you changed *Video decoder* in *Settings* (the ☰ Kinemat menu at the top of the screen), set it back to *Default* or try
*Software*, then open the project again.

**The times are 8 times too slow.** The video was filmed in slow motion. In Clip, open the clip settings and enter the
real frame rate (for example 240).

**Velocity and acceleration are very noisy.** That is normal: they come from differences between neighbouring marks,
which magnify small marking errors. Zoom in while marking, use a larger step size, or better, fit a curve to position
against time and read velocity and acceleration from its coefficients.

**"This device is out of space", or a project disappeared.** Kinemat keeps projects in the browser's storage on this device. Free
space, delete old projects (and empty *Recently deleted*), and export projects you want to keep. On iPhone and iPad,
adding Kinemat to the Home Screen makes Safari much less likely to clear its storage.

**"This browser cannot store videos" in a private window.** Private and incognito windows often do not allow the storage Kinemat
needs. Use a normal window.

**A new version is available.** Kinemat looks for a new version when you are on the Home screen and online, never
while you are working in a project. To look now, open the ☰ **Kinemat** menu (or the *Ready offline* button on Home) and choose
*Check for updates*. A new version installs itself when you next open Kinemat (or come back to it after a while), before you start
anything, and never in the middle of your work. If one is waiting, the *Ready offline* button at the top of Home turns into
**Update now**. Your projects are saved and stay as they are.

Still stuck? Tell your teacher, and say which device and browser you used. Teachers can email
[hello@kinemat.app](mailto:hello@kinemat.app): *Send feedback* in the **Kinemat** menu fills in the version and browser.
Please do not send student videos or students' names.
