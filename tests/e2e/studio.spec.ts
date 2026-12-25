import { expect, test } from "@playwright/test";
import { accessible } from "./axe";

test("an author changes a scenario with forms, follows a finding to its place, and passes the checks", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: /^Enter as Nadia Rahman/ }).click();
  await page.waitForURL(/\/(home|studio|welcome|library)/);
  await page.goto("/studio?q=Ship+the+Checklist");
  await page.getByRole("link", { name: "Open" }).click();
  await page.getByRole("button", { name: "Start a new version" }).click();
  await expect(page.getByText("Version 2: Draft")).toBeVisible();
  const panel = page.getByRole("tabpanel");

  // A new action, left empty on purpose.
  await page.getByRole("tab", { name: "Actions" }).click();
  await page.getByRole("button", { name: "Add an action" }).click();
  await expect(page.getByText("Unsaved changes")).toBeVisible();
  await page.getByRole("button", { name: "Save and check" }).click();
  await expect(page.getByText("This version cannot be published yet")).toBeVisible();

  // The finding leads to the form that fixes it.
  await page.getByRole("button", { name: "Show me: An action's button label is empty." }).click();
  await panel.getByLabel("Button label").fill("Ask support for tickets about onboarding");
  await panel.getByLabel("What the learner is told").fill("Support found 14 tickets in three weeks, spread evenly between the two groups.");
  await panel.getByLabel("Markers it leaves (optional)").fill("support_asked");
  await panel.getByLabel("Markers it leaves (optional)").blur();
  await accessible(page, "scenario editor, actions");

  // The new marker can be used by a scoring criterion, chosen from menus.
  await page.getByRole("tab", { name: "Scoring" }).click();
  await panel.getByText("Looked for side effects").click();
  await panel.getByRole("button", { name: "Add a condition" }).click();
  await panel.getByLabel("How the conditions combine").selectOption("any");
  await panel.getByLabel("What must be true").last().selectOption({ label: "earned the marker" });
  await panel.getByLabel("Which one").last().selectOption({ label: "support asked" });
  await accessible(page, "scenario editor, scoring");

  await page.getByRole("button", { name: "Save and check" }).click();
  await expect(page.getByText("No blocking problems")).toBeVisible();
  await page.reload();
  await page.getByRole("tab", { name: "Actions" }).click();
  await expect(panel.getByText("Ask support for tickets about onboarding")).toBeVisible();
  await page.getByRole("tab", { name: "JSON" }).click();
  await expect(page.getByLabel("Scenario definition (JSON)")).toHaveValue(/"flag": "support_asked"/);
});
