import { isHomeEnabled, landingSettings } from "./landing-view.mjs";
import assert from "node:assert/strict";
import { join } from "node:path";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url);
const { DARK_THEMES } = await jiti.import("../../apps/web/src/platform/theme.ts");

const modes = { light: "Light", dark: "Dark", auto: "System" };
const TEXT_TOKENS = ["text", "text-muted", "text-dim", "accent"];
const BACKGROUND_TOKENS = ["bg", "bg-panel", "bg-hover", "bg-selected", "user-bg", "assistant-bg", "tool-bg"];
const BUTTON_TOKENS = ["accent", "accent-hover"];
const PALETTES = {
  light: ["#ffffff", "#f4f4f5", "#f4f4f5"],
  dark: ["#09090b", "#111113", "#27272a"],
};
const DARK_CANVAS = { bg: "#09090b", "bg-panel": "#111113", "tool-bg": "#18181b", "user-bg": "#27272a", text: "#fafafa", border: "#27272a" };

function channels(hex) {
  return (hex.length === 4 ? [...hex.slice(1)].map((digit) => digit + digit) : hex.slice(1).match(/../g));
}

function contrast(a, b) {
  const luminance = (hex) => {
    const [red, green, blue] = channels(hex).map((part) => {
      const value = parseInt(part, 16) / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return red * 0.2126 + green * 0.7152 + blue * 0.0722;
  };
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

export async function checkThemes({ browser, base, artifacts }) {
  const home = await isHomeEnabled(base);
  for (const width of [1440, 390, 320]) {
    const desktop = width === 1440;
    const context = await browser.newContext({ viewport: { width, height: 900 }, locale: "en-US", colorScheme: "light", reducedMotion: "reduce" });
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    try {
      const settings = landingSettings(page, desktop && home);
      const modeGroup = page.getByRole("radiogroup", { name: "Appearance mode", exact: true });
      const modeRadio = (mode) => modeGroup.getByRole("radio", { name: modes[mode], exact: true });
      const pick = (radio) => radio.locator("..").click();
      const values = (group) => group.getByRole("radio").evaluateAll((inputs) => inputs.map((input) => input.value));
      const openSettings = async () => {
        if (!desktop) await page.getByRole("button", { name: "Show sidebar", exact: true }).click();
        await settings.click();
        await page.getByRole("navigation", { name: "Settings", exact: true })
          .getByRole("button", { name: "Appearance & theme", exact: true }).click();
        await modeGroup.waitFor();
      };
      const expectTheme = async (theme) => {
        await page.waitForFunction((value) => document.documentElement.dataset.theme === value, theme);
        const dark = DARK_THEMES.includes(theme);
        assert.equal(await page.locator("html").evaluate((root) => root.classList.contains("dark")), dark, `${theme}: the dark class`);
        assert.equal(await page.locator("html").evaluate((root) => getComputedStyle(root).colorScheme), dark ? "dark" : "light", `${theme}: color-scheme`);
      };
      const tokens = (names) => page.locator("html").evaluate((root, keys) => {
        const style = getComputedStyle(root);
        return Object.fromEntries(keys.map((key) => [key, style.getPropertyValue(`--${key}`).trim()]));
      }, names);

      await page.goto(base);
      if (desktop && home) {
        const input = page.locator(".chat-input-textarea:visible");
        await page.locator("#home-heading").waitFor();
        await input.fill("Draft from home");
        await page.reload();
        await page.locator("#home-heading").waitFor();
        await page.waitForFunction(() => document.querySelector(".chat-input-textarea")?.value === "Draft from home");
      }
      await openSettings();
      assert.deepEqual(await values(modeGroup), Object.keys(modes));
      assert.equal(await modeRadio("auto").isChecked(), true);
      await expectTheme("light");
      assert.equal(await page.evaluate(() => localStorage.getItem("pi-theme")), null);

      for (const mode of ["light", "dark", "auto"]) {
        const resolved = mode === "auto" ? "light" : mode;
        await pick(modeRadio(mode));
        await expectTheme(resolved);
        assert.equal(await modeRadio(mode).isChecked(), true);
        assert.equal(await page.evaluate(() => localStorage.getItem("pi-theme")), mode);
        assert.equal(await modeGroup.evaluate((element) => {
          const box = element.getBoundingClientRect();
          return box.left >= 0 && box.right <= document.documentElement.clientWidth
            && [...element.querySelectorAll("label")].every((card) => {
              const rect = card.getBoundingClientRect();
              const names = card.querySelectorAll(".settings-mode-label");
              return rect.left >= box.left && rect.right <= box.right
                && getComputedStyle(card).backgroundColor !== "rgba(0, 0, 0, 0)"
                && names.length > 0 && [...names].every((name) =>
                  name.scrollWidth <= name.clientWidth && name.scrollHeight <= name.clientHeight);
            });
        }), true, `Theme mode labels must fit at ${width}px (${mode})`);
        if (!desktop) continue;

        const colors = await tokens([...TEXT_TOKENS, ...BACKGROUND_TOKENS, ...BUTTON_TOKENS, "accent-contrast"]);
        assert.deepEqual([colors.bg, colors["bg-panel"], colors["user-bg"]].map(channels), PALETTES[resolved].map(channels), mode);
        for (const foreground of TEXT_TOKENS) {
          for (const background of BACKGROUND_TOKENS) {
            assert.ok(contrast(colors[foreground], colors[background]) >= 4.5, `${mode}: ${foreground} on ${background} must meet WCAG AA`);
          }
        }
        for (const background of BUTTON_TOKENS) {
          assert.ok(contrast(colors["accent-contrast"], colors[background]) >= 4.5, `${mode}: accent-contrast on ${background} must meet WCAG AA`);
        }
        await page.reload();
        await expectTheme(resolved);
        await openSettings();
        assert.equal(await modeRadio(mode).isChecked(), true, `${mode} must survive a reload`);
      }

      if (desktop) {
        await page.emulateMedia({ colorScheme: "dark" });
        await expectTheme("dark");
        assert.equal(await modeRadio("auto").isChecked(), true);
        await pick(modeRadio("dark"));
        await page.emulateMedia({ colorScheme: "light" });
        await expectTheme("dark");
        assert.deepEqual(await tokens(Object.keys(DARK_CANVAS)), DARK_CANVAS);
        await modeRadio("dark").press("ArrowLeft");
        await expectTheme("light");
        await modeRadio("light").press("ArrowRight");
        await expectTheme("dark");
        await page.keyboard.press("Escape");
        await page.getByRole("button", { name: "Light", exact: true }).click();
        await expectTheme("light");
      }
      assert.deepEqual(errors, [], `Browser errors in the themes check at ${width}px`);
    } catch (error) {
      await page.screenshot({ path: join(artifacts, `themes-failure-${width}.png`) }).catch(() => {});
      throw error;
    } finally {
      await context.close();
    }
  }
  console.log("PASS: light, dark and system themes apply, persist and meet contrast");
}
