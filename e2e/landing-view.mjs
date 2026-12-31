import assert from "node:assert/strict";

// Performance comparisons can target a release predating the component host.
export async function isHomeEnabled(base) {
  const response = await fetch(new URL("/api/components", base));
  if (response.status === 404) return true;
  assert.equal(response.status, 200, "Component inventory");
  const { components } = await response.json();
  return components.some(item => item.id === "home" && item.enabled);
}

export function landingSettings(page, home) {
  const scope = home ? page.locator("#home-heading").locator("..") : page;
  return scope.getByRole("button", { name: "Settings", exact: true });
}
