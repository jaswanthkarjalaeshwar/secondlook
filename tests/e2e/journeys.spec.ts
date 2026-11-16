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
  await page.getByRole("tab", { name: "Decide" }).click();
  await page.getByRole("radio", { name: option }).check();
  await page.getByRole("textbox").last().fill(RATIONALE);
  await page.getByRole("radio", { name: new RegExp(`^${confidence}`) }).check({ force: true });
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
  await page.getByRole("dialog").getByRole("button", { name: "Call the supplier on the number on file" }).click();
  await expect(page.getByText(/Call logged with Katrin Meyer/)).toBeVisible();
  await page
    .getByRole("navigation", { name: "Applications" })
    .getByRole("button", { name: /^Messages/ })
    .click();
  await page.getByRole("button", { name: /Katrin Meyer/ }).click();
  await expect(page.getByText(/We have not changed our bank/)).toBeVisible();

  await decide(page, /Hold, verify, then pay the verified account/, "4");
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
