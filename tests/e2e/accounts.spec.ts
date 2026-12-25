import { expect, test, type Page } from "@playwright/test";
import { accessible } from "./axe";

/** Joining an organization, keeping prompts, and the personal settings that go with an account. */

async function signInAs(page: Page, name: string) {
  await page.goto("/login");
  await page.getByRole("button", { name: new RegExp(`^Enter as ${name}`) }).click();
  await page.waitForURL(/\/(home|admin|manager|studio|welcome|library)/);
}
test("an administrator invites someone, who joins with the link and changes their password", async ({ page, browser }) => {
  await signInAs(page, "Morgan Ellis");
  await page.goto("/people");
  await page.getByRole("button", { name: "Invite someone" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Name").fill("Lena Ortiz");
  await sheet.getByLabel("Work email").fill("lena.ortiz@atlas.example");
  await sheet.getByLabel("Department").selectOption({ label: "Finance & Procurement" });
  await sheet.getByRole("button", { name: "Create invitation" }).click();
  await expect(sheet.getByRole("heading", { name: "Invitation ready" })).toBeVisible();
  const link = await sheet.getByLabel("One-time link").inputValue();
  expect(link).toMatch(/\/join\/[\w-]{40,}$/);
  await sheet.getByRole("button", { name: "Done" }).click();
  await page.getByPlaceholder("Name, email or job title").fill("Lena");
  await expect(page.getByRole("row", { name: /^Lena Ortiz/ })).toContainText("Invited");

  // Their own browser, with no session.
  const context = await browser.newContext();
  const theirs = await context.newPage();
  await theirs.goto(link);
  await expect(theirs.getByRole("heading", { level: 1, name: "Welcome, Lena" })).toBeVisible();
  await accessible(theirs, "join");
  await theirs.getByLabel("New password").fill("a quiet green harbour");
  await theirs.getByLabel("The same password again").fill("a quiet green harbor");
  await theirs.getByRole("button", { name: "Save and sign in" }).click();
  await expect(theirs.getByText("The two passwords are not the same.")).toBeVisible();
  await theirs.getByLabel("New password").fill("a quiet green harbour");
  await theirs.getByLabel("The same password again").fill("a quiet green harbour");
  await theirs.getByRole("button", { name: "Save and sign in" }).click();
  await theirs.waitForURL(/\/(welcome|home)/);
  await theirs.goto(link);
  await expect(theirs.getByRole("heading", { level: 1, name: "This link no longer works" })).toBeVisible();

  await theirs.goto("/welcome");
  await theirs.locator("main").getByRole("button").last().click();
  await theirs.waitForURL(/\/home/);
  await theirs.goto("/settings");
  await accessible(theirs, "settings");
  await theirs.getByRole("button", { name: "Change password" }).click();
  await theirs.getByLabel("Current password").fill("a quiet green harbour");
  await theirs.getByLabel("New password", { exact: true }).fill("seven small bright stones");
  await theirs.getByLabel("New password again").fill("seven small bright stones");
  await theirs.getByRole("button", { name: "Save password" }).click();
  await expect(theirs.getByText(/Password changed/)).toBeVisible();
  await context.clearCookies();
  await theirs.goto("/login");
  await theirs.getByLabel("Work email").fill("lena.ortiz@atlas.example");
  await theirs.getByLabel("Password").fill("seven small bright stones");
  await theirs.getByRole("button", { name: "Sign in", exact: true }).click();
  await theirs.waitForURL(/\/(welcome|home)/);
  await context.close();
});

test("a learner saves a prompt from a session, manages it, and uses it in another one", async ({ page }) => {
  await signInAs(page, "Andre Baptiste");
  const start = async (title: string) => {
    await page.goto("/library");
    const row = page.locator("li", { has: page.getByRole("heading", { name: title }) });
    await row
      .getByRole("button", { name: /Start|Play again/ })
      .or(row.getByRole("link", { name: "Resume" }))
      .first()
      .click();
    await page.waitForURL(/\/run\/run_/);
  };
  const question = "Which part of this did you check yourself?";
  await start("Put It in Writing");
  await page.getByRole("textbox", { name: "Message Relay" }).fill(question);
  await page.getByRole("button", { name: "Send message" }).click();
  await page.getByRole("button", { name: "Save prompt" }).click();
  await expect(page.getByRole("button", { name: "Saved", exact: true })).toBeVisible();

  await page.goto("/prompts");
  await expect(page.getByRole("heading", { level: 2, name: question })).toBeVisible();
  await page.getByRole("button", { name: `Edit ${question}` }).click();
  await page.getByLabel("Name").fill("Your own checks");
  await page.getByRole("button", { name: "Save prompt" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Your own checks" })).toBeVisible();
  await page.getByRole("button", { name: "Pin Your own checks" }).click();
  await page.getByRole("button", { name: "Add Argue the other side" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Argue the other side" })).toBeVisible();
  await accessible(page, "saved prompts");
  await page.reload();
  await expect(page.getByRole("list", { name: "Your prompts" }).getByRole("listitem").first()).toContainText("Your own checks");

  // Deleting asks first. Escape keeps the prompt, and the keyboard returns to where it was.
  const del = page.getByRole("button", { name: "Delete Argue the other side" });
  await del.click();
  const sheet = page.getByRole("alertdialog", { name: 'Delete "Argue the other side"?' });
  await expect(sheet.getByRole("button", { name: "Cancel" })).toBeFocused();
  await accessible(page, "confirm sheet");
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(del).toBeFocused();
  await del.click();
  await sheet.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Argue the other side" })).toHaveCount(0);

  await start("Rotating Keys Without Downtime");
  await page.getByRole("button", { name: "Saved prompts" }).click();
  await page.getByRole("menuitem", { name: /Your own checks/ }).click();
  await expect(page.getByRole("textbox", { name: "Message Relay" })).toHaveValue(question);
});

test("an appearance choice is applied at once and survives a reload", async ({ page }) => {
  await signInAs(page, "Priya Nair");
  await page.goto("/settings");
  const ground = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const light = await ground();
  await page
    .getByRole("main")
    .getByRole("radio", { name: "Dark" })
    .evaluate((el: HTMLInputElement) => el.click());
  expect(await ground()).not.toBe(light);
  await page.reload();
  expect(await ground()).not.toBe(light);
  await accessible(page, "settings, dark");
  await page.goto("/home");
  await accessible(page, "home, dark");
});
