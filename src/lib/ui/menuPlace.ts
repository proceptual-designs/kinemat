/**
 * Where a dropdown menu goes on tablets and computers (phones use a bottom sheet instead): just
 * under the button it came from, lined up with the button's left edge, or its right edge when the
 * button is on the right of the screen; above the button if there is no room below; always kept
 * inside the window.
 */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export function placeMenu(button: Box, width: number, height: number, viewW: number, viewH: number, gap = 6, margin = 8): { left: number; top: number } {
  // Line up with the edge nearer the middle of the button's side of the screen.
  const onRight = (button.left + button.right) / 2 > viewW / 2;
  let left = onRight ? button.right - width : button.left;
  left = Math.max(margin, Math.min(left, viewW - margin - width));
  const below = button.bottom + gap;
  const above = button.top - gap - height;
  let top = below + height <= viewH - margin || above < margin ? below : above;
  top = Math.max(margin, Math.min(top, viewH - margin - height));
  return { left, top };
}
