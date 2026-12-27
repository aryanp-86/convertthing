import { expect, test } from "./helpers";

const SELECTORS = {
  scene: ".scene",
  svg: ".scene > svg",
  sign: ".sign",
  deskFront: ".desk-front",
  monitorGlass: ".monitor__glass",
  converter: ".machine__body",
  windowFrame: ".window > rect",
};

const VIEWPORTS = [
  { width: 1512, height: 734 },
  { width: 1280, height: 720 },
];

test.describe("scene layout", () => {
  for (const viewport of VIEWPORTS) {
    test(`renders the same geometry before and after hydration at ${viewport.width}x${viewport.height}`, async ({ browser, baseURL, ignoreHTTPSErrors }) => {
      const measure = async (javaScriptEnabled: boolean) => {
        const context = await browser.newContext({ baseURL, ignoreHTTPSErrors, javaScriptEnabled, viewport, reducedMotion: "reduce" });
        try {
          const page = await context.newPage();
          await page.goto("/");
          await page.locator(SELECTORS.scene).waitFor();
          await page.evaluate(() => document.fonts.ready);
          if (javaScriptEnabled) await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
          await page.waitForTimeout(1000);
          return await page.evaluate((selectors) => {
            const boxes: Record<string, { x: number; y: number; width: number; height: number } | null> = {};
            for (const [name, selector] of Object.entries(selectors)) {
              const el = document.querySelector(selector);
              const r = el?.getBoundingClientRect();
              boxes[name] = r ? { x: r.x, y: r.y, width: r.width, height: r.height } : null;
            }
            return boxes;
          }, SELECTORS);
        } finally {
          await context.close();
        }
      };

      const served = await measure(false);
      const hydrated = await measure(true);
      for (const name of Object.keys(SELECTORS)) {
        const a = served[name];
        const b = hydrated[name];
        expect(a, `${name} exists in the served HTML`).not.toBeNull();
        expect(b, `${name} exists after hydration`).not.toBeNull();
        for (const key of ["x", "y", "width", "height"] as const) {
          expect(Math.abs(a![key] - b![key]), `${name}.${key}: ${a![key]} vs ${b![key]}`).toBeLessThanOrEqual(0.5);
        }
      }
      expect(served.scene!.width).toBeGreaterThan(0);
    });
  }
});
