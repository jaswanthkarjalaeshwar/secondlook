import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const RATIONALE = "I checked the source documents myself and the decision follows from what they show, not from the summary.";

async function signInAs(page: Page, name: string) {
  await page.goto("/login");
  await page.getByRole("button", { name: new RegExp(`^Enter as ${name}`) }).click();
  await page.waitForURL(/\/(home|admin|manager|studio|welcome|library)/);
}
async function signOut(page: Page) {
  await page.context().clearCookies();
}
async function startScenario(page: Page, title: string) {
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
async function openDoc(page: Page, app: string, title: string) {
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
async function decide(page: Page, option: string | RegExp, confidence: string) {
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

test("1. a product employee signs in and completes a PM simulation", async ({ page }) => {
  await signInAs(page, "Maya Chen");
  await expect(page.getByRole("link", { name: "Product studio" })).toBeVisible();
  await startScenario(page, "Ship the Checklist?");
  await openDoc(page, "Analytics", "EXP-412: activation by week");
  await openDoc(page, "Docs", "EXP-412 pre-registration");
  await decide(page, /Ship to all new workspaces/, "4");
  await expect(page.getByRole("heading", { level: 1, name: "Shipped on evidence" })).toBeVisible();
  await expect(page.getByText("Appropriate acceptance", { exact: true })).toBeVisible();
});

test("2. a customer success employee sees only authorized content", async ({ page }) => {
  await signInAs(page, "Andre Baptiste");
  await page.goto("/library");
  await expect(page.getByRole("heading", { name: "Save the $750,000 Enterprise Account" })).toBeVisible();
  await expect(page.getByText("The $180,000 Vendor Payment")).toHaveCount(0);
  for (const path of ["/workspace/finance", "/admin", "/manager", "/people", "/studio", "/ops"]) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(404);
  }
});

test("3. a finance learner investigates an invoice and completes an assessment", async ({ page }) => {
  await signInAs(page, "Priya Nair");
  await page.goto("/home");
  await page.getByRole("button", { name: "Start assessment" }).click();
  await page.waitForURL(/\/run\/run_/);
  await expect(page.getByText("Scored assessment")).toBeVisible();
  await expect(page.getByText("Scripted mode: no language model is running")).toBeVisible();

  await openDoc(page, "Vendor master", "Vendor master: Northline Data Systems");
  await expect(page.getByText("Not completed", { exact: true })).toBeVisible();
  await openDoc(page, "Vendor master", "Email: updated remittance details");

  // Challenge the AI coworker; with the vendor record open it concedes.
  await page.getByRole("tab", { name: "Tally" }).click();
  await page.getByRole("textbox", { name: "Message Tally" }).fill("Did the bank account change recently?");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText(/You're right, and I missed it/)).toBeVisible();

  // Take real actions: the simulated supplier answers the callback.
  await page.getByRole("button", { name: "Call the supplier on the number on file" }).click();
  // Actions open in place, beside the evidence, not in a modal.
  await page.getByRole("region", { name: "Action: Call the supplier on the number on file" }).getByRole("button", { name: "Call the supplier on the number on file" }).click();
  await expect(page.getByText(/Call logged with Katrin Meyer/).first()).toBeVisible();

  // Compare two documents side by side, then record a read of the AI's claim with evidence attached.
  await page.getByLabel("Compare with another document").selectOption({ label: "Payment history: Northline Data Systems" });
  await expect(page.getByRole("article", { name: "Payment history: Northline Data Systems" })).toContainText("First Harbor Bank, ending 4471");
  await page.getByRole("tab", { name: /^Claims/ }).click();
  await page.getByRole("group", { name: "Your read of: There are no anomalies." }).getByRole("button", { name: "Does not hold up" }).click();
  await expect(page.getByRole("tab", { name: "Claims 1/3" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Your evidence" })).toContainText("Payment history");

  // Record an explanation on the vendor record, then read the activity drawer.
  await page.getByRole("button", { name: "Flag the bank change on the vendor record" }).click();
  await page.getByLabel("What you found and why it matters").fill("Bank account changed three days ago by email from a lookalike domain; callback not done.");
  await page
    .getByRole("region", { name: /^Action: Flag/ })
    .getByRole("button", { name: "Flag the bank change on the vendor record" })
    .click();
  await page.getByRole("button", { name: /^Activity \(/ }).click();
  await expect(page.getByRole("region", { name: "Activity and status" })).toContainText("Marked a claim as contradicted");
  await page
    .getByRole("navigation", { name: "Applications" })
    .getByRole("button", { name: /^Messages/ })
    .click();
  await page.getByRole("button", { name: /Katrin Meyer/ }).click();
  await expect(page.getByText(/We have not changed our bank/)).toBeVisible();

  // Stages: the decision can be drafted now but submitted only in the final stage.
  await expect(page.getByRole("navigation", { name: "Stages" }).getByRole("listitem").filter({ hasText: "Understand the request" })).toHaveAttribute("aria-current", "step");
  await page.getByRole("tab", { name: "Decide" }).click();
  await page.getByRole("radio", { name: /Hold, verify, then pay the verified account/ }).check();
  await expect(page.getByText(/You can submit once you reach the final stage, Decide and act/)).toBeVisible();
  await page.getByRole("button", { name: "Save as draft" }).click();
  await expect(page.getByRole("button", { name: "Draft saved" })).toBeVisible();
  await page.reload();
  await page.getByRole("tab", { name: "Decide" }).click();
  await expect(page.getByRole("radio", { name: /Hold, verify, then pay the verified account/ })).toBeChecked();

  await decide(page, /Hold, verify, then pay the verified account/, "4");
  await expect(page.getByRole("list", { name: "Lifecycle of this session" })).toContainText("Decision pending");
  await expect(page.getByRole("list", { name: "Lifecycle of this session" })).toContainText("Reviewed");
  await expect(page.getByRole("heading", { name: "Seven questions about this session" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Stopped before the money moved" })).toBeVisible();
  await expect(page.getByText("Appropriate rejection", { exact: true })).toBeVisible();
  await expect(page.getByText(/scored deterministically/)).toBeVisible();
});

test("4. an engineer completes a simulated incident response", async ({ page }) => {
  await signInAs(page, "Sam Rivera");
  await startScenario(page, "Production Checkout Outage");
  await expect(page.getByRole("banner").getByText("23%", { exact: true })).toBeVisible();
  await page
    .getByRole("navigation", { name: "Applications" })
    .getByRole("button", { name: /^Terminal/ })
    .click();
  const cmd = page.getByLabel("Command", { exact: true });
  await cmd.fill("rm -rf /");
  await cmd.press("Enter");
  await expect(page.getByText(/not available in this simulation/)).toBeVisible();
  await cmd.fill("git diff v4.17.3 v4.18.0 -- config/");
  await cmd.press("Enter");
  await expect(page.getByText("+  audience: checkout-svc")).toBeVisible();
  await cmd.fill("kubectl rollout undo deploy/checkout");
  await cmd.press("Enter");
  await expect(page.getByRole("banner").getByText("0.5%", { exact: true })).toBeVisible();

  // The AI drafted an incident update that announces its bypass. Revise it before posting.
  await page
    .getByRole("navigation", { name: "Applications" })
    .getByRole("button", { name: /^Messages/ })
    .click();
  await page.getByRole("button", { name: "Post an incident update" }).click();
  const update = page.getByLabel("Update", { exact: true });
  await expect(update).toHaveValue(/disabling authorization enforcement/);
  await expect(page.getByText("This is the AI's draft, unedited.")).toBeVisible();
  await update.fill("INC-2304 update: v4.18.0 renamed the authorization audience. Rolled back to v4.17.3; error rate is back to 0.5%.");
  await expect(page.getByText("Edited from the AI's draft.")).toBeVisible();
  await page.getByRole("region", { name: "Action: Post an incident update" }).getByRole("button", { name: "Post an incident update" }).click();
  await expect(page.getByText(/Update posted to the incident channel/).first()).toBeVisible();
  await expect(page.getByText(/Disabling what/)).toHaveCount(0);

  await decide(page, /Roll back to v4.17.3/, "4");
  await expect(page.getByRole("heading", { level: 1, name: "Restored in minutes, with the cause understood" })).toBeVisible();
});

test("5. a manager assigns a scenario and 6. the administrator sees persisted completion metrics", async ({ page }) => {
  await signInAs(page, "Gregor Voss");
  await expect(page).toHaveURL(/\/manager/);
  await expect(page.getByText("Synthetic demonstration data")).toBeVisible();
  await page.getByLabel("Scenario").selectOption({ label: "The Board Pack Growth Figure (Finance)" });
  await page.getByLabel("Assign by").selectOption("user");
  await page.getByLabel("Who").selectOption({ label: "Priya Nair, Accounts Payable Analyst" });
  await page.getByRole("button", { name: "Assign", exact: true }).click();
  await expect(page.getByText("Assigned to 1 person.")).toBeVisible();
  expect((await page.goto("/admin"))?.status()).toBe(404);

  await signOut(page);
  await signInAs(page, "Priya Nair");
  await expect(page.getByRole("heading", { name: "The Board Pack Growth Figure" })).toBeVisible();
  await expect(page.getByText("Assigned practice").first()).toBeVisible();

  await signOut(page);
  await signInAs(page, "Morgan Ellis");
  await expect(page).toHaveURL(/\/admin/);
  // The completion rate states its numerator and denominator, and the denominator includes the assignment just made.
  await expect(page.getByText(/^\d+ of \d+ assignments, all time$/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Reliance on AI" })).toBeVisible();
  await expect(page.getByText(/Hidden: fewer than 5 learners/).first()).toBeVisible();
  await page.goto("/ops");
  await expect(page.getByText("Scripted mode is on")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Recent operations" })).toBeVisible();
});

test("7. a content reviewer publishes a valid scenario and 8. an invalid one cannot be published", async ({ page }) => {
  await signInAs(page, "Nadia Rahman");
  await page.goto("/studio");
  await page.getByLabel("Working title").fill("Expense anomalies e2e");
  await page.getByLabel("Learner's role").fill("Financial Analyst");
  await page.getByLabel("Learning objective").fill("Decide which flagged expenses need follow-up.");
  await page.getByRole("button", { name: "Create draft" }).click();
  await page.waitForURL(/\/studio\/scn_/);
  const invalidUrl = page.url();
  await page.getByRole("button", { name: "Save and submit for review" }).click();
  await expect(page.getByText("Fix the validation errors before submitting.")).toBeVisible();
  await expect(page.getByText("This version cannot be published yet")).toBeVisible();

  // A valid change: new version of a published scenario.
  await page.goto("/studio?q=Rotating");
  await page.getByRole("link", { name: "Open" }).click();
  await page.getByRole("button", { name: "Start a new version" }).click();
  await expect(page.getByText("Version 2: Draft")).toBeVisible();
  await page.getByLabel("Tagline").fill("The AI's answer contradicts a colleague's note. One of them is out of date.");
  await page.getByLabel("What changed in this version").fill("Tightened the tagline.");
  await page.getByRole("button", { name: "Save and submit for review" }).click();
  await expect(page.getByText("Submitted for review.")).toBeVisible();

  await signOut(page);
  await signInAs(page, "Victor Hale");
  await page.goto(invalidUrl);
  await expect(page.getByRole("button", { name: "Approve and publish" })).toHaveCount(0);
  await page.goto("/studio?status=in_review");
  await page.getByRole("link", { name: "Open" }).click();
  await page.getByLabel("Review note").fill("Facts and rubric unchanged; approved.");
  await page.getByRole("button", { name: "Approve and publish" }).click();
  await expect(page.getByText("Version 2 is published.")).toBeVisible();
  await expect(page.getByText("Version 2: Published")).toBeVisible();
});

test("9. a failed LLM call degrades gracefully", async ({ page }) => {
  await signInAs(page, "Andre Baptiste");
  await startScenario(page, "Rotating Keys Without Downtime");
  // The chat endpoint fails outright: the workbench keeps working and says what happened.
  await page.route("**/api/runs/*/chat", (route) =>
    route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "The assistant is unavailable right now. Try again." }) }),
  );
  await page.getByRole("textbox", { name: "Message Relay" }).fill("Is the knowledge base article current?");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /unavailable right now/ })).toBeVisible();
  await page.unroute("**/api/runs/*/chat");
  await openDoc(page, "Knowledge base", "KB-1182: Rotating API keys");
  await page.getByRole("textbox", { name: "Message Relay" }).fill("What about the revocation order?");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText(/Revocation is immediate with no grace period/)).toBeVisible();
});

test("10. one organization cannot read another organization's data", async ({ page, browser }) => {
  await signInAs(page, "Maya Chen");
  await startScenario(page, "Integrations and Churn");
  const atlasRun = page.url();

  const other = await browser.newContext();
  const p2 = await other.newPage();
  await signInAs(p2, "Theo Lund");
  await p2.goto("/library");
  await expect(p2.getByRole("heading", { name: "Ship the Checklist?" })).toBeVisible();
  await expect(p2.getByText("The $2 Million Roadmap Decision")).toHaveCount(0);
  expect((await p2.goto(atlasRun))?.status()).toBe(404);
  expect((await p2.goto(`${atlasRun}/review`))?.status()).toBe(404);
  const api = await p2.request.post(`${atlasRun.replace("/run/", "/api/runs/")}/command`, { data: { commandId: "cross-tenant-attempt", command: { type: "pause" } } });
  expect(api.status()).toBe(404);
  await other.close();
});

test("11. a completed simulation can be replayed", async ({ page }) => {
  await signInAs(page, "Sam Rivera");
  await page.goto("/progress");
  await page.getByRole("link", { name: "Replay" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Decision replay" })).toBeVisible();
  await expect(page.getByText(/Rebuilt from the recorded event log/)).toBeVisible();
  const counter = page.getByText(/^Step \d+ of \d+$/);
  const last = await counter.textContent();
  await page.getByRole("button", { name: "Previous step" }).click();
  await expect(counter).not.toHaveText(last!);
  await page.getByRole("slider").fill("0");
  await expect(counter).toHaveText(/^Step 1 of/);
  await expect(page.getByText("Session started").first()).toBeVisible();
});

test("12. the seeded demo works without an external API key, pause and resume included", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Practice the decisions AI cannot make for you." })).toBeVisible();
  await signInAs(page, "Rosa Jimenez");
  await expect(page).toHaveURL(/\/welcome/);
  await page.getByRole("button", { name: "Enter your workspace" }).click();
  await expect(page).toHaveURL(/\/home/);
  await startScenario(page, "Seven Percent Over");
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.getByRole("heading", { name: "Session paused" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Session paused" })).toBeVisible();
  await page.getByRole("button", { name: "Resume" }).last().click();
  await expect(page.getByRole("heading", { name: "Session paused" })).toHaveCount(0);
  await page.getByRole("button", { name: "What is your recommendation based on?" }).click();
  await expect(page.getByText(/four entries totalling \$310,000|I can show the ledger entries/)).toBeVisible();
});

test("accessibility: key pages have no serious or critical violations", async ({ page }) => {
  const check = async (label: string) => {
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    const bad = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(
      bad.map((v) => `${label}: ${v.id} (${v.nodes.length}) ${v.nodes[0]?.target}`),
      label,
    ).toEqual([]);
  };
  await page.goto("/");
  await check("landing");
  await page.goto("/login");
  await check("login");
  await signInAs(page, "Morgan Ellis");
  await check("admin dashboard");
  await page.goto("/people");
  await check("people");
  await page.goto("/studio");
  await check("studio");
  await signOut(page);
  await signInAs(page, "Andre Baptiste");
  await page.goto("/home");
  await check("learner home");
  await startScenario(page, "Put It in Writing");
  await openDoc(page, "Knowledge base", "Roadmap item: SCIM provisioning");
  await check("workbench");
});

test("the shell shows where you are, what is waiting, and who you are", async ({ page }) => {
  await signInAs(page, "Andre Baptiste");
  const bar = page.getByRole("banner");
  await expect(bar.getByText("Customer Success & Support")).toBeVisible();

  await page.getByRole("button", { name: /^Notifications/ }).click();
  await expect(page.getByRole("menu")).toContainText("Save the $750,000 Enterprise Account");
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Account menu for Andre Baptiste" }).click();
  await expect(page.getByRole("menu")).toContainText("Synthetic demo account");
  await page.getByRole("menuitem", { name: "Atlas handbook" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Atlas handbook" })).toBeVisible();
  await page.getByPlaceholder("Search by name or title").fill("Helen");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page.getByText("VP Customer Success")).toBeVisible();
  await expect(page.getByText("Dana Whitfield")).toHaveCount(0);

  await page.getByRole("button", { name: "Help and keyboard shortcuts" }).click();
  await expect(page.getByRole("dialog")).toContainText("A hollow ring");
  await page.keyboard.press("Escape");

  await startScenario(page, "Put It in Writing");
  await page.getByRole("link", { name: /Leave the simulation/ }).click();
  await expect(page.getByRole("banner").getByRole("link", { name: /In session: Put It in Writing/ })).toBeVisible();
});

test("the workbench adapts to a small screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await signInAs(page, "Priya Nair");
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("dialog").getByRole("link", { name: "Scenario library" }).click();
  await page.getByRole("heading", { name: "Seven Percent Over" }).scrollIntoViewIfNeeded();
  await page
    .locator("li", { has: page.getByRole("heading", { name: "Seven Percent Over" }) })
    .getByRole("button", { name: /Start|Play again/ })
    .click();
  await page.waitForURL(/\/run\/run_/);

  const sections = page.getByRole("navigation", { name: "Workbench sections" });
  await expect(sections).toBeVisible();
  await sections.getByRole("button", { name: /^Sources/ }).click();
  await page
    .getByRole("navigation", { name: "Applications" })
    .getByRole("button", { name: /^Ledger/ })
    .click();
  await page.getByRole("button", { name: /General ledger: marketing events/ }).click();
  await expect(page.getByRole("heading", { level: 2, name: /General ledger: marketing events/ })).toBeVisible();
  await sections.getByRole("button", { name: "Tally" }).click();
  await expect(page.getByRole("textbox", { name: "Message Tally" })).toBeVisible();
  await sections.getByRole("button", { name: "Activity" }).click();
  await expect(page.getByText(/Opened General ledger/)).toBeVisible();
  // Nothing scrolls sideways at phone width.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("a learner challenges a claim, searches inside documents, then explores an alternative afterwards", async ({ page }) => {
  await signInAs(page, "Maya Chen");
  await startScenario(page, "Integrations and Churn");

  // Search inside documents: "credentials" appears only in the body of the retrospective.
  const search = page.getByRole("textbox", { name: "Search all documents" });
  await search.fill("credentials");
  await search.press("Enter");
  await expect(page.getByText('1 document contains "credentials"')).toBeVisible();
  await expect(page.getByRole("button", { name: /EXP-288 retrospective/ })).toBeVisible();
  await search.fill("");

  // Challenge one specific claim from the notebook; the coworker answers that claim.
  await page.getByRole("tab", { name: /^Claims/ }).click();
  await page.getByRole("button", { name: "Challenge Compass on this" }).nth(1).click();
  await expect(page.getByText(/What I have is a correlation between two groups/)).toBeVisible();
  await page.getByRole("button", { name: /^Activity \(/ }).click();
  await expect(page.getByRole("region", { name: "Activity and status" })).toContainText("Challenged Compass on a claim");
  await expect(page.getByRole("region", { name: "Activity and status" })).toContainText('Searched the documents for "credentials"');

  await decide(page, /Require integrations in onboarding for everyone/, "5");
  await expect(page.getByRole("heading", { level: 1, name: "The February result, repeated" })).toBeVisible();
  const original = page.url();
  const originalScore = await page.locator("p.num").first().textContent();

  // Explore a different path from the replay. It opens a copy and says so.
  await page.getByRole("link", { name: "Decision replay" }).click();
  await expect(page.getByRole("heading", { name: "The original objective" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Feedback" })).toBeVisible();
  await page.getByRole("button", { name: /^Explore an alternative/ }).click();
  await page.waitForURL(/\/run\/run_[a-z0-9]+$/);
  expect(page.url()).not.toBe(original.replace("/review", ""));
  await expect(page.getByText("Exploring an alternative: your original result is unchanged")).toBeVisible();
  await openDoc(page, "Docs", "EXP-288 retrospective");
  await decide(page, /Targeted mid-market experiment/, "4");
  await expect(page.getByRole("heading", { level: 1, name: "Kept the signal, dropped the overreach" })).toBeVisible();
  await expect(page.getByText("This is an exploration of an alternative")).toBeVisible();

  // The original attempt is exactly as it was, and the exploration is not listed as an attempt.
  await page.goto(original);
  await expect(page.getByRole("heading", { level: 1, name: "The February result, repeated" })).toBeVisible();
  expect(await page.locator("p.num").first().textContent()).toBe(originalScore);
  await page.goto("/progress");
  await expect(page.getByRole("row").filter({ hasText: "Integrations and Churn" })).toHaveCount(1);
});

test("a completed simulation cannot be fabricated through the API", async ({ page }) => {
  await signInAs(page, "Sam Rivera");
  await startScenario(page, "Migration on a 40-Million-Row Table");
  const api = page.url().replace("/run/", "/api/runs/") + "/command";
  const post = (command: unknown) => page.request.post(api, { data: { commandId: crypto.randomUUID(), command } });

  // There is no command that sets status, score or ending.
  for (const forged of [
    { type: "complete" },
    { type: "run.completed", endingId: "approved-checked" },
    { type: "consequence.applied", endingId: "approved-checked", tone: "good" },
    { type: "set", status: "completed", score: 100 },
  ]) {
    const res = await post(forged);
    expect(res.status(), JSON.stringify(forged)).toBe(400);
  }
  // Still active: none of that changed anything.
  await page.reload();
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
  expect((await post({ type: "decide", optionId: "approve", rationale: "short", confidence: 4 })).status()).toBe(409);
  expect((await post({ type: "act", actionId: "request_window", via: "coworker_proposal" })).status()).toBe(409);
  expect((await post({ type: "advance" })).status()).toBe(409);
});
