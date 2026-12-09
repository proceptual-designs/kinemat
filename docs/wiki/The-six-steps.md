# The six steps

Every project goes through the same steps, shown along the top. A tick means a
step is done: Clip once the frame times are read, Scale once the stick has a length, Axes once you have looked at
them, Track once an object has 3 marks, Analyse once you choose a model for an object, and Export once you share,
save or copy anything. You can go back to any step at any time; nothing is lost. Undo and redo (the arrows in the header, or
Z and Shift+Z) cover the clip, scale, axes and every mark.

To start, tap **New project** on Your projects and choose a video. Its name appears in grey in the **project name**
box: tap **Create project** to use it, or type a better name first (you can also change it later with *Rename* in
its options on Your projects). A sample opens straight away, with the name you typed or, if the box is blank, the
sample's name.

## 1. Clip

Choose which part of the video to analyse.

- The big buttons step one frame back or forward. Hold one to keep stepping. Arrow keys work too; Space plays.
- Drag the **start** and **end** handles, or open the clip chip (*Clip 0–91 · 60 fps*) for exact settings.
- **Step size:** mark every frame, or every 2nd, 3rd... frame for long or slow motion.
- **Real frame rate:** leave it empty unless the video was filmed in slow motion. A phone's 240 fps slow-mo is often
  saved as a 30 fps file; type 240 here so the times are right. Clear the box to undo.
- **Time zero:** times are measured from the clip start, unless you choose another frame for t = 0 in the clip
  settings.
- Pinch or scroll to zoom; the hand button pans.

The badge at the top left says *Exact frame times* when Kinemat read the time of every frame from the file. If it says
*Frame timing approximate*, the browser could only play the video, not decode it frame by frame; times are then worked
out from the frame rate and are less trustworthy. See [Troubleshooting](Troubleshooting.md).

## 2. Scale

Tell Kinemat how big things are. Drag the two ends of the stick onto something of known length, such as a metre ruler,
then type the length and choose its unit: m, cm, mm, in or ft, or *Other…* to name your own (such as tiles or body
lengths). Results stay in that unit: a stick in cm gives cm/s and cm/s², and one in tiles gives tiles/s. Nothing is
converted to metres, so use m when you want SI values. Until you set the stick, values stay in pixels.

The reference must be **the same distance from the camera as the moving object** (in the plane of motion). A ruler on
the floor in front of the trolley's path makes everything look slower than it is.

## 3. Axes

Drag the origin to a useful point (where the object starts, or the floor). The round handle turns the axes; +y is
always 90° anticlockwise from +x. The handle stays wherever you leave it along the x axis, so you can put the origin
on one point of a line in the video (a mark on the floor, the end of a ramp) and the handle on a second point of the
same line: the x axis then runs through both. Turn on *Snap to 5°* to line up with a sloping track, and *Show grid* to check the
axes match the scene.

## 4. Track

Mark the object on each frame.

- **Touch:** tap the object. A loupe shows a magnified view; slide your finger to fine-tune and lift to place.
- **Mouse:** click the object.
- **Keyboard:** the arrow keys move a cross-hair (Shift for 10 pixels); Enter places a mark.
- After each mark Kinemat moves to the next frame (turn this off in *Track options*).
- Drag a mark, or select it and use the arrow keys, to correct it. *Delete mark* removes it.
- Missed frames show as gaps in the mark strip. *Go to gap* jumps to one. *Fill gaps by interpolation* fills them, but only do
  that if you are sure; otherwise leave gaps, because Kinemat never invents data across a gap.
- **Autotrack** follows the object for you. A switch at the top of the Track panel says what a tap on the video does:
  *Mark by hand* (the usual way, above) or *Autotrack*. In Autotrack mode the video says so in its corner, and the panel
  has *Step* and *All*.
  - In Autotrack mode a tap places the tracker: tap the object on any frame where it is clear (the middle of the clip
    is fine). If you tap a ball or another round object, the tracker moves to its centre (a message says so, and
    *Undo* puts it back where you tapped). Kinemat stays on that frame and draws a dashed box around the mark: the
    patch it looks for on other frames. Or drag from the object's centre to its edge to circle it, which places the tracker and sets its size in
    one go. Use *Tracker size* or the box's corner to fit the box to the object (a little bigger than the object is
    best); the **?** beside it explains how big to make it.
  - *Step* tracks one step forward and moves there, so you can follow it a step at a time and correct any mark.
  - *All* marks forward to the end of the clip and back to its start, in each direction stopping early if the object
    leaves the view or is lost, or at a mark you placed yourself. *Stop* ends it early; one *Undo* takes back the
    whole run.

  Where it had to find the object again, the mark gets a dashed amber ring and *Check: frame n* takes you to it. If it
  loses the object, mark it on that frame and tap *All* again (Kinemat stays in Autotrack mode after a run). Check the trail: autotracking works best on a ball or
  cart that stands out from the background, and cannot tell two identical objects apart after they touch. A teacher
  who wants students to mark by hand can hide the autotracker in *Settings* (the ☰ Kinemat menu at the top of the screen).

  For something that rolls or spins (a can, ball or wheel), turn on *Autotrack the centre of a rolling or spinning
  object* in track options. The template otherwise follows the turning markings, so the marks circle the axle; with
  it on, each mark is put at the centre of the object's outline, keeping where you tapped relative to that centre.
- **Add track** marks a second object (up to 8), each with its own colour and shape. In track options you can change
  the colour (to match the object) and the marker, and show a trail and velocity and acceleration arrows on the video.
  To rename a track, double-click or long-press its chip (or press F2).
- **Hints** over the video can be swiped away (or closed with ×); *Settings* brings them back.

Mark the same point on the object every time (the centre of a ball, a dot on a cart). Zoom in for accuracy.

## 5. Analyse

- **Show** (with more than one track) ticks which objects are drawn on the graph: their points and their fitted
  curves, each in its own colour and marker.
- **Analyse** row: the first box chooses the **object** the model, the fit card, the residuals and the table are for.
  *y* vs *x* chooses what to plot for the whole graph: any column against any other (*y* against *t*, *vx* against
  *t*, *y* against *x*...). **Model to fit** is linear, quadratic, cubic or quartic, and each object keeps its own
  model. *Residuals* shows the chosen object's residuals under the graph.
- Drag across the graph (or use the handles under it) to choose the **fit range**. The range is the graph's: every
  object shown is fitted over it. The fit card shows each parameter **± its standard uncertainty**, R², and the *RMS
  residual*. When two or more objects shown have a fit, a comparison lists their parameters side by side.
- For momentum in a collision, show both carts, give each a linear model of *x* against *t*, and set the range before
  the collision, then after it: each slope is that cart's velocity.
- **Zoom and pan:** pinch, or drag with two fingers, on a phone or tablet; with a mouse, scroll to zoom where the
  pointer is and Shift-drag to pan. The zoom buttons above the graph (and +, − and 0 on the keyboard) zoom in, zoom
  out and reset the view. The view is saved with the project and used for the exported graph.
- Tap a point (any object's) to see that frame of the video, with its values. Tap the picture or *Adjust this mark*
  to fix the mark in Track, or *Delete mark*.
- **Residuals** are the gaps between each point and the fitted curve. A good fit leaves residuals scattered randomly
  around zero; a curve or pattern in them means the model is wrong (try the next power, or a smaller range). The RMS
  residual is their typical size, in the plotted units.
- **Table** shows every value for the chosen object. *Columns* adds velocity, acceleration, speed, residual and more.
  Velocity and acceleration are estimated from neighbouring marks (finite differences), so they are noisier than
  positions: fitting position against time is usually the better way to get them.

## 6. Export

See [Sharing and export](Sharing-and-export.md).
