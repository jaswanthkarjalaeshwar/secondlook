import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

/** No serious or critical accessibility violations on the page as it stands. */
export async function accessible(page: Page, label: string) {
  // Colors are measured as painted, so a button that is still fading would be judged half transparent.
  // A change can start its fade a moment later, so the page has to stay still for several frames.
  await page.evaluate(async () => {
    const moving = () => document.getAnimations().some((a) => a.playState === "running" && a.effect?.getTiming().iterations !== Infinity);
    const until = performance.now() + 5000;
    for (let still = 0; still < 10 && performance.now() < until;) {
      await new Promise((r) => requestAnimationFrame(r));
      still = moving() ? 0 : still + 1;
    }
  });
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(
    bad.map((v) => `${label}: ${v.id} (${v.nodes.length}) ${v.nodes[0]?.target} ${v.nodes[0]?.any[0]?.message ?? ""}`.trim()),
    label,
  ).toEqual([]);
}
