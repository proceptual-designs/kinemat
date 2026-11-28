# Quick start: a thrown ball in five minutes

This uses the built-in *Thrown ball* sample, so you need no video of your own. The answer is known: the ball was
animated with g = 9.8 m/s².

1. Open Kinemat and tap **New project**, then under *Or start from a sample* tap **Thrown ball**. Kinemat makes
   your own copy in *Your projects*. The sample itself never changes.
2. **Clip.** The ball sits still for half a second before it is thrown. Drag the start handle to the frame where the
   ball leaves the floor (or open the clip chip and use *Use frame n*). Drag the end handle to just before the
   bounce.
3. **Scale.** Drag the two ends of the stick onto the two ends of the striped 1 m ruler, zooming in for accuracy, and
   check the length says 1 m. The readout should be close to *Scale: 300 px per m*.
4. **Axes.** Drag the origin to where the ball starts, on the floor. Leave the angle at 0°: +x to the right, +y up.
5. **Track.** Tap the centre of the ball. Kinemat moves to the next frame by itself. Keep tapping until the end of
   the clip. On a phone, a magnifier (the loupe) shows what is under your finger; lift your finger when the
   cross-hair is on the centre.
6. **Analyse.** Choose *y* against *t* and the model *Quadratic*. The fit card shows
   y = A t² + B t + C with uncertainties. A should be close to −4.9 m/s², which is −g/2. Now try *x* against *t* with
   *Linear*: the slope is the horizontal speed, about 2.87 m/s.
7. **Export.** Save the table as CSV for a spreadsheet, or the graph as an image for your report.

Next: try *Dropped ball* (measure g again, then measure the coefficient of restitution from the bounce heights),
*Pendulum* (measure the period and compare with 2π√(L/g)), or *Colliding carts* (two tracks; check momentum before and
after). See [Sample videos and datasets](Sample-videos-and-datasets.md).
