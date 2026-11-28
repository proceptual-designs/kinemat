/** SVG path data for track markers, centred on (0, 0) with "radius" r (NFR-A11Y-04: shape as
 *  well as colour). Drawn as outlines, so the marked point stays visible in the middle. */
import type { MarkerShape } from '../project/tracks';

export function markerPath(shape: MarkerShape, r: number): string {
  const f = (n: number) => +n.toFixed(3);
  const poly = (pts: [number, number][]) => `M${pts.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}Z`;
  switch (shape) {
    case 'circle':
      return `M${f(-r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`;
    case 'square':
      return poly([[-r * 0.85, -r * 0.85], [r * 0.85, -r * 0.85], [r * 0.85, r * 0.85], [-r * 0.85, r * 0.85]]);
    case 'triangle':
      return poly([[0, -r], [r * 0.95, r * 0.7], [-r * 0.95, r * 0.7]]);
    case 'down':
      return poly([[0, r], [r * 0.95, -r * 0.7], [-r * 0.95, -r * 0.7]]);
    case 'diamond':
      return poly([[0, -r * 1.1], [r * 1.1, 0], [0, r * 1.1], [-r * 1.1, 0]]);
    case 'hexagon':
      return poly(Array.from({ length: 6 }, (_, i) => [r * Math.cos((i * Math.PI) / 3), r * Math.sin((i * Math.PI) / 3)] as [number, number]));
    case 'plus':
      return `M0 ${f(-r)}V${f(r)}M${f(-r)} 0H${f(r)}`;
    case 'cross': {
      const d = r * 0.8;
      return `M${f(-d)} ${f(-d)}L${f(d)} ${f(d)}M${f(d)} ${f(-d)}L${f(-d)} ${f(d)}`;
    }
  }
}
