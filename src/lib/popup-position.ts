export type Box = { left: number; top: number; width: number; height: number };

export const POPUP_GAP = 12;
export const POPUP_EDGE = 8;
export const POPUP_ARROW_INSET = 16;

export function placePopup(
  anchor: Box,
  popup: { width: number; height: number },
  viewport: { width: number },
): { side: "top" | "bottom"; left: number; top: number; arrowX: number } {
  const center = anchor.left + anchor.width / 2;
  const above = anchor.top - POPUP_GAP - POPUP_EDGE >= popup.height;
  const left = Math.max(POPUP_EDGE, Math.min(center - popup.width / 2, viewport.width - POPUP_EDGE - popup.width));
  const arrowX = Math.max(POPUP_ARROW_INSET, Math.min(center - left, popup.width - POPUP_ARROW_INSET));
  const top = above ? anchor.top - POPUP_GAP - popup.height : anchor.top + anchor.height + POPUP_GAP;
  return { side: above ? "top" : "bottom", left, top, arrowX };
}
