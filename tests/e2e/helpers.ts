import { expect, type Page } from "@playwright/test";

export const RATIONALE = "I checked the source documents myself and the decision follows from what they show, not from the summary.";

export async function signInAs(page: Page, name: string) {
  await page.goto("/login");
  await page.getByRole("button", { name: new RegExp(`^Enter as ${name}`) }).click();
  await page.waitForURL(/\/(home|admin|manager|studio|welcome|library)/);
}
export async function signOut(page: Page) {
  await page.context().clearCookies();
}
export async function startScenario(page: Page, title: string) {
  await page.goto("/library");
  const row = page.locator("li", { has: page.getByRole("heading", { name: title }) });
  await row
    .getByRole("button", { name: /Start|Play again/ })
    .or(row.getByRole("link", { name: "Resume" }))
    .first()
    .click();
  await page.waitForURL(/\/run\/run_/);
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
}
export async function openDoc(page: Page, app: string, title: string) {
  await page
    .getByRole("navigation", { name: "Applications" })
    .getByRole("button", { name: new RegExp(`^${app}`) })
    .click();
  await page
    .getByRole("button", { name: new RegExp(title) })
    .first()
    .click();
  await expect(page.getByRole("heading", { level: 2, name: new RegExp(title) })).toBeVisible();
}
export async function decide(page: Page, option: string | RegExp, confidence: string) {
  // Staged scenarios accept the decision only in their final stage.
  const move = page.getByRole("button", { name: /^Move on to:/ });
  while (await move.count()) {
    const label = (await move.textContent())!.trim();
    await move.click();
    await expect(page.getByRole("button", { name: label, exact: true })).toHaveCount(0);
  }
  await page.getByRole("tab", { name: "Decide" }).click();
  await page.getByRole("radio", { name: option }).check();
  await page.getByRole("textbox").last().fill(RATIONALE);
  // The radio is visually hidden inside its label; click it the way a keyboard or assistive user would activate it.
  await page.getByRole("radio", { name: new RegExp(`^${confidence}`) }).evaluate((el: HTMLInputElement) => el.click());
  await page.getByRole("button", { name: "Submit decision" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Submit decision" }).click();
  await page.waitForURL(/\/review$/);
}
