/* ChatGPT hand-off workspace on a listing (CHAT-02..05, T-11, T-16). Run against an empty, disposable instance
   with the default ASSISTANT_PROVIDER=none. Optional AXE_PATH enables an accessibility scan. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { chromium } = require("playwright");

(async () => {
  const origin = process.env.WATCHER_TEST_ORIGIN || "http://127.0.0.1:8000";
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--no-sandbox"] });
  const axe = process.env.AXE_PATH ? fs.readFileSync(process.env.AXE_PATH, "utf8") : null;
  const violations = [];
  async function scan(page, label) {
    if (!axe) return;
    await page.addScriptTag({ content: axe });
    const result = await page.evaluate(async () => (await axe.run(document, { resultTypes: ["violations"] })).violations
      .filter((v) => v.impact === "critical" || v.impact === "serious").map((v) => `${v.id}: ${v.nodes.length}`));
    violations.push(...result.map((v) => `${label} ${v}`));
  }
  try {
    const context = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, bypassCSP: !!axe,
      permissions: ["clipboard-read", "clipboard-write"] });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const prompts = [];
    page.on("dialog", (dialog) => { prompts.push(dialog.message()); void dialog.accept(dialog.type() === "prompt" ? "Drive age finding" : undefined); });
    const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
    const imported = await page.request.post("/api/ingestion/manual", { data: {
      url: "https://example.com/listing/probox-browser", title: "Mediasonic ProBox 8-bay with 8x4TB drives",
      description: "USB 3.0 and eSATA enclosure.", price: "600", currency: "CAD" } });
    const listingId = (await imported.json()).listing_ids[0];
    await page.goto(`/?listing=${listingId}`);
    await page.getByRole("heading", { name: "Mediasonic ProBox 8-bay with 8x4TB drives" }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);

    await page.getByText("Add a seller update or note").click();
    await page.getByLabel("Text", { exact: true }).fill("Seller says the drives have approximately 80,000 hours.");
    await page.getByRole("button", { name: "Add update" }).click();
    await page.getByText("Update saved.").waitFor();

    await page.getByRole("tab", { name: "Chat" }).click();
    assert.equal(await page.locator("#pane-details").isVisible(), false);
    assert.equal(await page.getByText("Built-in assistant ·").count(), 0, "built-in assistant is off by default");
    assert.doesNotMatch(await page.locator("#pane-chat").innerText(), /\bnull\b/);
    await page.getByRole("button", { name: "Copy for ChatGPT" }).click();
    await page.getByText(/Copied the full brief/).waitFor();
    const brief = await clipboard();
    assert.match(brief, /Price: 600 CAD/);
    assert.match(brief, /approximately 80,000 hours/);
    assert.match(brief, /raid6: 24\.00 TB/);
    assert.match(brief, /My question: $/);

    await page.getByRole("button", { name: "Copy changes only" }).click();
    await page.getByText("Nothing changed since your last copy.").waitFor();

    const reply = page.getByLabel("ChatGPT's reply");
    await reply.fill("Draft kept across tabs");
    await page.getByRole("tab", { name: "Details" }).click();
    await page.getByRole("tab", { name: "Chat" }).click();
    assert.equal(await reply.inputValue(), "Draft kept across tabs");
    await page.getByLabel("Your question (optional, for your records)").fill("Is it worth 600?");
    await reply.fill("80,000 hours is high. Ask for SMART data and offer around 450 CAD.");
    await page.getByRole("button", { name: "Save reply" }).click();
    await page.getByText("ChatGPT reply saved (unverified).").waitFor();
    const bubble = page.locator(".bubble.assistant").last();
    assert.match(await bubble.innerText(), /ChatGPT \(pasted\)[\s\S]*Unverified[\s\S]*offer around 450 CAD/);

    await bubble.getByRole("button", { name: "Save as research note" }).click();
    await page.getByText("Saved as a research note.").waitFor();
    await bubble.getByRole("button", { name: "Save as listing note" }).click();
    await page.getByText("Saved as a note on this listing (labelled unverified).").waitFor();

    await page.getByLabel("Keep this conversation").check();
    await page.getByText("Kept until you delete it.", { exact: true }).waitFor();
    await page.getByText("What gets copied").click();
    await page.getByLabel(/^Seller claim/).uncheck();
    await page.getByText("Context updated for the next message.").waitFor();
    await scan(page, "mobile chat");

    await page.goto(`/?listing=${listingId}&pane=chat`);
    await page.locator(".bubble.assistant").first().waitFor();
    assert.equal(await page.locator(".bubble").count(), 2, "question and reply persist after reload");
    assert.equal(await page.getByLabel("Keep this conversation").isChecked(), true);
    await page.getByRole("button", { name: "Copy for ChatGPT" }).click();
    await page.getByText(/Copied the full brief/).waitFor();
    const second = await clipboard();
    assert.doesNotMatch(second, /Seller says the drives have approximately/, "excluded seller claim is not copied");
    assert.match(second, /MY NOTES:[\s\S]*offer around 450 CAD/, "saved reply note is included");

    await page.setViewportSize({ width: 1280, height: 900 });
    assert.equal(await page.locator("#pane-details").isVisible(), true);
    assert.equal(await page.locator("#pane-chat").isVisible(), true);
    await page.getByRole("heading", { name: "Drive age finding" }).waitFor();
    await scan(page, "desktop split");
    assert.deepEqual(errors, []);
    if (axe) assert.deepEqual(violations, [], "serious or critical accessibility violations");
    console.log(`PASS Chromium ChatGPT workspace: copy brief, changes-only copy, paste reply, save note/research, keep, exclusion, reload persistence, desktop split${axe ? ", axe scan" : ""}`);
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
