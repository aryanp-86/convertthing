import { describe, expect, it } from "vitest";
import { placePopup } from "./popup-position";

const anchor = { left: 100, top: 300, width: 160, height: 44 };

describe("placePopup", () => {
  it("sits above the anchor with a gap and centers the arrow on it", () => {
    const p = placePopup(anchor, { width: 200, height: 70 }, { width: 1280 });
    expect(p.side).toBe("top");
    expect(p.top + 70 + 12).toBe(anchor.top);
    expect(p.left).toBe(180 - 100);
    expect(p.arrowX).toBe(100);
  });

  it("flips below when there is no room above", () => {
    const p = placePopup({ ...anchor, top: 40 }, { width: 200, height: 70 }, { width: 1280 });
    expect(p.side).toBe("bottom");
    expect(p.top).toBe(40 + 44 + 12);
  });

  it("stays inside the viewport and keeps the arrow on the anchor", () => {
    const left = placePopup({ ...anchor, left: 0, width: 40 }, { width: 200, height: 70 }, { width: 390 });
    expect(left.left).toBe(8);
    expect(left.arrowX).toBe(16);
    const right = placePopup({ ...anchor, left: 340, width: 40 }, { width: 200, height: 70 }, { width: 390 });
    expect(right.left).toBe(390 - 8 - 200);
    expect(right.left + right.arrowX).toBe(360);
  });
});
