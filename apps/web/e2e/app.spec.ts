import { expect, test, type Page } from "@playwright/test";

// Runs against the Compose stack. Each run adds its own client, so it can run again on the same database.
const label = `E2E household ${Date.now()}`;

test.describe.configure({ mode: "serial" });

test("pages send security headers", async ({ request }) => {
  const res = await request.get("/");
  expect(res.headers()["x-frame-options"]).toBe("DENY");
  expect(res.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
});

const fillClient = async (page: Page, age: string) => {
  await page.getByLabel("Client (your own reference").fill(label);
  await page.getByLabel("Age", { exact: true }).fill(age);
  await page.getByLabel("Annual income ($)").fill("185,000");
  await page.getByLabel("Net worth ($)", { exact: true }).fill("1,400,000");
  await page.getByLabel("Liquid net worth ($)").fill("320,000");
  await page.getByLabel("Time horizon (years)").fill("12");
};

test("a client is added, and a bad age is refused", async ({ page }) => {
  await page.goto("/clients");
  await fillClient(page, "12");
  await page.getByRole("button", { name: "Add client" }).click();
  await expect(page.getByText(/age:/)).toBeVisible();
  await expect(page.getByLabel("Client (your own reference")).toHaveValue(label);
  await page.getByLabel("Age", { exact: true }).fill("58");
  await page.getByRole("button", { name: "Add client" }).click();
  await expect(page.getByRole("heading", { name: label })).toBeVisible();
});

const openClient = async (page: Page) => {
  await page.goto(`/clients?q=${encodeURIComponent(label)}`);
  await page.getByRole("link", { name: label }).click();
  await expect(page.getByRole("heading", { name: label })).toBeVisible();
};

test("a recommendation is checked and drafted, edited, and approved once its warning is accepted", async ({ page }) => {
  await openClient(page);
  await page.getByLabel("Amount ($)").fill("40000");
  await page.getByLabel("Product", { exact: true }).fill("Northwind Infrastructure Fund");
  await page.locator('select[name="productRisk"]').selectOption("high");
  await page.locator('select[name="liquidity"]').selectOption("locked");
  await page.getByLabel("Locked for (years)").fill("5");
  await page.getByLabel("Why it is in the client's interest").fill("Adds real assets the portfolio lacks.");
  await page.getByRole("button", { name: "Check and draft the note" }).click();
  await expect(page.getByRole("heading", { name: /Buy \$40,000 of Northwind Infrastructure Fund/ })).toBeVisible();
  await expect(page.getByText("A high-risk product for a client whose risk tolerance is moderate.").first()).toBeVisible();
  const text = page.getByLabel("Note text");
  await expect(text).toHaveValue(/Suitability note: E2E household/, { timeout: 15_000 });

  const filled = (await text.inputValue())
    .replace("Not addressed yet.", "It is 12.5% of liquid assets, and the client accepts the lock-up.")
    .replace(/Not recorded yet:.*/, "A listed infrastructure fund: easier to sell, but it moves with the stock market.");
  await text.fill(`${filled}\nThe client will see 9% a year, guaranteed.`);
  await page.getByRole("button", { name: "Save as version 2" }).click();
  await expect(page.getByRole("region", { name: "Promising wording" })).toContainText("guaranteed");
  await page.getByLabel("Approved by").fill("Dana Hale");
  await page.getByRole("button", { name: "Approve this version" }).click();
  await expect(page.getByText(/Remove wording that promises a result first/)).toBeVisible();

  await text.fill(filled);
  await page.getByRole("button", { name: "Save as version 3" }).click();
  await expect(page.getByRole("region", { name: "Promising wording" })).toHaveCount(0);
  await page.getByLabel("Approved by").fill("Dana Hale");
  await page.getByRole("button", { name: "Approve this version" }).click();
  await expect(page.getByText(/Accept every warning first/)).toBeVisible();
  await page.getByRole("checkbox", { name: /A high-risk product/ }).check();
  await page.getByLabel("Approved by").fill("Dana Hale");
  await page.getByRole("button", { name: "Approve this version" }).click();
  await expect(page.getByText(/Approved by Dana Hale .* It can no longer change\./)).toBeVisible();
  await expect(page.getByText("Version 3, edited by an advisor")).toBeVisible();
});

test("a rollover without written reasons cannot be approved", async ({ page }) => {
  await openClient(page);
  await page.locator('select[name="kind"]').selectOption("rollover");
  await page.getByLabel("Amount ($)").fill("250000");
  await page.getByLabel("From plan").fill("Contoso 401(k)");
  await page.getByLabel("Plan cost (% a year)").fill("0.35");
  await page.getByLabel("IRA cost (% a year)").fill("1.1");
  await page.getByRole("button", { name: "Check and draft the note" }).click();
  await expect(page.getByText("Blocks approval").first()).toBeVisible();
  await expect(page.getByText(/about \$1,875 more a year/).first()).toBeVisible();
  await expect(page.getByLabel("Note text")).toHaveValue(/Leave the money in the plan/, { timeout: 15_000 });
  await page.getByRole("checkbox", { name: /The IRA costs/ }).check();
  await page.getByLabel("Approved by").fill("Dana Hale");
  await page.getByRole("button", { name: "Approve this version" }).click();
  await expect(page.getByText(/Change the recommendation first: rollover_no_reasons blocks approval/)).toBeVisible();
});

test("the queue lists notes by status", async ({ page }) => {
  await page.goto("/?status=approved");
  await expect(page.getByRole("link", { name: /Buy \$40,000 of Northwind Infrastructure Fund/ }).first()).toBeVisible();
  await page.goto("/?status=review");
  await expect(page.getByRole("link", { name: /Roll over \$250,000 from Contoso 401\(k\)/ }).first()).toBeVisible();
});
