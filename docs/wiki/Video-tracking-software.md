# Video tracking software

Other software for video motion analysis in physics, and how Kinemat compares. Kinemat shares no code with any of
them. Gathered from public web pages, app stores and teacher forums in December 2026. Prices and versions change,
so check with the maker before you buy. "Not stated" means we could not find it. "Autotrack" means the software can
follow an object from frame to frame by itself.

## Current software

| Software | Runs on | Cost (price; licence) | Autotrack | Fits and models | Perspective or lens correction | Latest version |
|---|---|---|---|---|---|---|
| [Tracker](https://opensourcephysics.github.io/tracker-website/) (Open Source Physics) | Windows, Mac, Linux | Free; GPL-3.0 | Yes | Fits, including your own formula; kinematic and dynamic particle models | Both | 6.3.5, June 2026 |
| [Kinemat](https://kinemat.app) | Browser (phones, tablets, Chromebooks, computers); works offline, no account | Free; MIT | Yes | Polynomial fits with uncertainties, R² and residuals | No (planned) | Active |
| [Sigmund](https://noragulfa.com/sigmund/) | Browser (laptops, Chromebooks; not phones) | Free; GPL-3.0 | No | None (graphs in the separate nPlot) | No | 2.17 |
| [Pixel2Path](https://www.learningforge.com.au/pixel2path) (Learning Forge) | Browser on a computer (not laid out for phones); loads its video library from the web each time, no account | Free; CC BY-NC 4.0 | Yes, one object | None (copies t, x and y to the clipboard as tab-separated text) | No | Active (2026) |
| [Tracker Online](https://opensourcephysics.github.io/tracker-online/) | Browser (computers, Chromebooks; limited on phones); offline after the first visit | Free; GPL-3.0 | Yes (as Tracker) | As Tracker | As Tracker | Active; does not save your work automatically |
| [Tracker Student Mobile](https://iwant2study.org/) (iwant2study) | Phone and tablet browser | Free; open source, licence not stated | Not stated | Tracker models | Not stated | Build of August 2026 |
| [Vernier Video Analysis](https://www.vernier.com/product/video-analysis/) | Browser, Windows, Mac, ChromeOS, iOS, Android | About US$225 a year for a school (now quote only); AU$410 a year for a school or AU$29 for one person from an Australian dealer; proprietary, subscription | Sources disagree | Linear and proportional fits; more with Graphical Analysis Pro | Not stated | 3.0, June 2024 |
| [Coach 7](https://cma-science.nl/) (CMA) | Windows, Mac; iPad app | £158.40 for one device for five years (UK dealer); school licences on request; proprietary | Yes, up to 8 objects | Fits and system-dynamics models | Perspective | Active |
| [PASCO Capstone](https://www.pasco.com/products/software/capstone) | Windows, Mac | CA$291 single, CA$1,320 site (Canadian dealer); US price on request; proprietary, one-off | No | Capstone's curve fits | Not stated | 2.14 |
| [PHYWE measure Dynamics](https://www.phywe.com/) | Windows | On request; proprietary, site licence | Yes, several objects | Guided modelling | Not stated | Current |
| [FizziQ](https://www.fizziq.org/en/) and FizziQ Web | iOS, Android, browser | Free, no account; proprietary freeware | No (manual) | Linear, polynomial, exponential, power, sine | No | Active (2026) |
| [Kinovea](https://www.kinovea.org) | Windows | Free; GPL-2.0 | Semi-automatic | None beyond a circle fit (made for sport) | Both | 2025.2 |
| [Viana 2](https://apps.apple.com/app/id1554845327) (FU Berlin) | iPad; German only | Free; freeware, licence not stated | Yes | Not stated | Not stated | 1.3, 2024 |
| [NewtonDV](https://apps.apple.com/us/app/newtondv/id717653395) | iPad, Apple-silicon Mac | US$3.99; proprietary | Not stated | Trend curves; velocity and acceleration vectors | Not stated | 3.1 |
| [VidAnalysis](https://play.google.com/store/apps/details?id=com.vidanalysis.free) | Android | Free with ads (a paid Pro version, price not found, may be ending); proprietary | No | Your own function drawn over the graphs | No | 3.5, January 2026 |
| [Pymecavideo](https://gitlab.com/oppl/pymecavideo) | Linux (Debian packages) | Free; GPL-3.0 | Not stated | None (exports to Regressi and others) | Not stated | 7 (2021); 8 in testing |
| [STEMcoding Object Tracker](https://www.asc.ohio-state.edu/orban.14/stemcoding/datascience/objecttracker/part1) (Ohio State) | Browser, made for Chromebooks | Free; open source, licence not stated | Yes, by colour | None (students work out velocity and acceleration) | No | 2022 |
| [PhysTrack](https://www.mathworks.com/matlabcentral/fileexchange/62300) and PhysTrackX (LUMS PhysLab) | MATLAB; PhysTrackX also as programs | Free (PhysTrack needs MATLAB); licence not stated | Yes | Plots and export | Not stated | PhysTrackX preprint, November 2026 |
| [VianaNET](https://github.com/avosskuehler/viana) | Windows | Free; licence not stated | Yes, by colour | Not stated | Not stated | Not stated |
| [jsTrack](https://github.com/lucademian/jsTrack) and [trackTS](https://veillette.github.io/trackTS/) | Browser | Free; open source, licence not confirmed | No | No | No | jsTrack last updated 2022 |
| [Pivot Interactives](https://www.pivotinteractives.com/) | Browser | US$10 a student per semester (higher education); schools on request; proprietary subscription | No (measure with rulers and timers over filmed experiments) | Graphs | No | Active |

## Retired or no longer updated

| Software | Runs on | Cost (price; licence) | Notes |
|---|---|---|---|
| [Vernier Video Physics](https://www.vernier.com/product/video-physics-for-ios/) | iOS | US$4.99; proprietary | Still sold but not updated since 2020; replaced by Vernier Video Analysis |
| [Logger Pro 3](https://www.vernier.com/logger-pro-transition/) (Vernier) | Windows, Mac | No longer sold; proprietary | Retired; video capture fails on recent macOS |
| [PhysMo](https://physmo.sourceforge.net) | Windows, Mac, Linux (Java) | Free; GPL-2.0 | Last updated 2011 |

## Not video tracking

- [phyphox](https://phyphox.org) (free, GPL-3.0) reads the phone's sensors. Its camera measures the brightness or
  colour of a region, not where an object is.
- Sports video tools such as Dartfish and Coach Video Analyzer draw lines and angles but have no physics scale or
  graphs.

## Where Kinemat fits

- **Exact frame times.** Kinemat times each frame from the video itself, so slow-motion and phone videos with uneven
  frame rates give correct times. The others we found that say how they time frames use one frame rate for the whole
  video.
- **Phones and Chromebooks, free and offline.** Tracker Online comes closest, but it is laid out for a computer
  and does not save work automatically.
- **What others do that Kinemat does not (yet):** perspective and lens correction (Tracker, Kinovea, Coach), models
  you build and compare with the data (Tracker, Coach), centre of mass, exporting video with the marks drawn on, and
  more languages. See [What Kinemat is not](Home.md#what-kinemat-is-not) and the [Roadmap](Roadmap.md).
