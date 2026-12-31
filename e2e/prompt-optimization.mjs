import assert from "node:assert/strict";

// Exercise both composer layouts without sending a draft to a real provider.
export async function checkPromptOptimization(page, { base, project }) {
  const endpoint = `${base}/api/prompt-optimization`;
  const catalog = await fetch(base + "/api/components");
  if (catalog.ok && !(await catalog.json()).components.some(item => item.id === "prompt-optimization" && item.enabled)) {
    const response = await fetch(endpoint, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
    });
    assert.ok([403, 404].includes(response.status), "Disabled rewrite endpoint must be unavailable");
    return;
  }
  const requests = [];
  const original = "could you check the build";
  const revised = "Please check the build.";
  const input = page.locator(".chat-input-textarea");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const menu = button("Prompt optimization");
  const panel = page.getByRole("group", { name: "Prompt optimization" });
  const mobile = page.viewportSize().width <= 640;
  const quick = async () => {
    if (mobile) await menu.click();
    await page.getByRole("button", { name: /^Quick rewrite/ }).click();
  };
  const waitForText = (text) => page.waitForFunction(
    (value) => document.querySelector(".chat-input-textarea")?.value === value, text,
  );
  await page.route(endpoint, (route) => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({
      contentType: "application/x-ndjson",
      body: JSON.stringify({ type: "done", text: revised }) + "\n",
    });
  });
  try {
    await page.goto(`${base}/?cwd=${encodeURIComponent(project)}`, { waitUntil: "domcontentloaded" });
    // The fixture offers a model but leaves the new chat's default unset.
    const picker = page.locator(".model-selector.is-toolbar > button");
    await picker.click();
    await page.getByRole("option", { name: "E2E Model" }).click();
    await picker.filter({ hasText: "E2E Model" }).waitFor();
    await input.fill(original);
    await quick();
    await waitForText(revised);
    await panel.getByRole("button", { name: "Undo" }).click();
    await waitForText(original);

    await menu.click();
    await panel.getByRole("button", { name: /^Deep rewrite/ }).click();
    await panel.getByText(revised, { exact: true }).waitFor();
    assert.equal(await input.inputValue(), original);
    await panel.getByRole("button", { name: "Apply" }).click();
    await waitForText(revised);
    await input.fill("my newer edit");
    await panel.waitFor({ state: "hidden" });
    assert.equal(await input.inputValue(), "my newer edit");

    await menu.click();
    await button("Optimization settings").click();
    const settings = page.getByRole("dialog", { name: "Settings" });
    for (const name of ["Session title model", "Quick rewrite", "Deep rewrite", "Clarify requirements"]) {
      await settings.getByRole("button", { name, exact: true }).waitFor();
    }
    await settings.getByRole("button", { name: "Close", exact: true }).click();
    await input.fill("/compact");
    await menu.waitFor({ state: "hidden" });
    await input.fill("");
    assert.deepEqual(requests.map(({ mode, draft }) => [mode, draft]), [["quick", original], ["deep", original]]);
    for (const request of requests) assert.deepEqual(request.model, { provider: "e2e", id: "e2e-model" });
    console.log(`PASS: ${page.viewportSize().width}px prompt rewrite, undo, review and settings`);
  } finally {
    await page.unroute(endpoint);
  }
}
