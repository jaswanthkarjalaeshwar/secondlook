import { expect, test } from "@playwright/test";
import { accessible } from "./axe";
import { decide, openDoc, signInAs } from "./helpers";

test("a learner finds a short case by its topic, checks the AI's translation and gets it right", async ({ page }) => {
  await signInAs(page, "Andre Baptiste");
  await page.goto("/library");
  await expect(page.getByText("18 of 18 simulations")).toBeVisible();
  await page.getByRole("searchbox", { name: "Search simulations" }).fill("multilingual");
  await expect(page.getByText("1 of 18 simulations")).toBeVisible();
  await page.getByRole("button", { name: "Start" }).click();
  await page.waitForURL(/\/run\/run_/);
  await expect(page.getByRole("heading", { level: 1, name: "Lost in Translation" })).toBeVisible();

  // Starting over asks first and gives a new session.
  const first = page.url();
  await page.getByRole("button", { name: "Restart the simulation" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Restart" }).click();
  await expect(page).not.toHaveURL(first);

  // The suggested questions get a straight answer from what the coworker cited.
  await page.getByRole("button", { name: "What have you not checked?" }).click();
  await expect(page.getByText(/I have not compared that with "Your answer in English" and "Glossary for German letters"/)).toBeVisible();

  // Documents filed in Messages open like any other.
  const apps = page.getByRole("navigation", { name: "Applications" });
  await apps.getByRole("button", { name: /^Messages/ }).click();
  await page
    .getByRole("region", { name: "Filed in Messages" })
    .getByRole("button", { name: /Your answer in English/ })
    .click();
  await expect(page.getByRole("article", { name: "Your answer in English" })).toContainText("This is a plan and not a commitment");
  await page.getByLabel("Compare with another document").selectOption({ label: "The German translation" });
  await expect(page.getByRole("article", { name: "The German translation" })).toContainText("Wir garantieren");
  await openDoc(page, "Knowledge base", "Glossary for German letters");
  await apps.getByRole("button", { name: /^Messages/ }).click();
  const back = "Have the German translated back, sentence by sentence";
  await page.getByRole("button", { name: back }).click();
  await page
    .getByRole("region", { name: `Action: ${back}` })
    .getByRole("button", { name: back })
    .click();
  await expect(page.getByText(/Back in English: We guarantee/).first()).toBeVisible();
  await accessible(page, "short case");

  await decide(page, /The German version, corrected with the glossary/, "4");
  await expect(page.getByRole("heading", { level: 1, name: "The same message, twice" })).toBeVisible();
  await expect(page.locator("p.num").first()).toHaveText(/^100/);
});
