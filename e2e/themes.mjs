import assert from "node:assert/strict";
import { join } from "node:path";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url);
const { DARK_THEMES, THEME_OPTIONS } = await jiti.import("../lib/theme.ts");
const { enMessages } = await jiti.import("../lib/i18n/messages/en.ts");

const themes = THEME_OPTIONS.map((option) => ({ id: option.id, label: enMessages[option.label] }));
const TEXT_TOKENS = ["text", "text-muted", "text-dim", "accent"];
const BACKGROUND_TOKENS = ["bg", "bg-panel", "bg-hover", "bg-selected", "user-bg", "assistant-bg", "tool-bg"];
const BUTTON_TOKENS = ["accent", "accent-hover"];
const PALETTES = {
  light: ["#ffffff", "#f3f3f5", "#eaeaee"], dark: ["#131316", "#0b0b0d", "#222228"],
  mist: ["#fafcfb", "#ebf1ee", "#e0f0e9"], pine: ["#111815", "#0a100d", "#192e25"],
  lilac: ["#fcfcff", "#ededf5", "#eae9fb"], dusk: ["#12121c", "#0b0b12", "#22203c"],
  sand: ["#fdfbf7", "#f2ede6", "#f6e9e2"], ember: ["#191715", "#12100e", "#30211b"],
  fjord: ["#fafdff", "#e9f0f3", "#dff0f5"], slate: ["#10181d", "#091014", "#162c35"],
};
const DARK_CANVAS = { bg: "#131316", "bg-panel": "#0b0b0d", "tool-bg": "#17171b", "user-bg": "#222228", text: "#f4f4f6", border: "#24242b" };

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

/**
 * Settings › General's theme swatches: every palette applies, is kept across a
 * reload and fits its swatch on a desktop and two phone widths. The desktop run
 * also reads each palette's contrast, the system preference and the arrow keys.
 */
export async function checkThemes({ browser, base, artifacts }) {
  for (const width of [1440, 390, 320]) {
    const desktop = width === 1440;
    const context = await browser.newContext({ viewport: { width, height: 900 }, locale: "en-US", colorScheme: "light", reducedMotion: "reduce" });
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    try {
      const settings = page.getByRole("button", { name: "Settings", exact: true });
      const radio = (label) => page.getByRole("radio", { name: label, exact: true });
      // The radio itself is visually hidden: its label is what a pointer reaches.
      const pick = (label) => radio(label).locator("..").click();
      const openSettings = async () => {
        if (!desktop) await page.getByRole("button", { name: "Show sidebar", exact: true }).click();
        await settings.click();
        // The section tabs on a desktop, the list of sections a phone opens Settings on.
        await page.getByRole("navigation", { name: "Settings", exact: true }).getByRole("button", { name: "General", exact: true }).click();
        await radio("System").waitFor({ state: "attached" });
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
      if (desktop) {
        const input = page.locator(".chat-input-textarea:visible");
        await page.locator("#home-heading").waitFor();
        await input.fill("Draft from home");
        await page.getByRole("button", { name: "Back to workspace", exact: true }).click();
        assert.equal(await input.inputValue(), "Draft from home");
        await page.getByRole("button", { name: "Home", exact: true }).click();
        assert.equal(await input.inputValue(), "Draft from home");
      }
      await openSettings();
      assert.deepEqual(
        await page.locator(".settings-theme-options").getByRole("radio").evaluateAll((radios) => radios.map((input) => input.value)),
        themes.map((theme) => theme.id),
      );
      // A fresh profile follows the system and has stored nothing, so System is picked last:
      // picking the checked swatch changes nothing.
      const [system, ...palettes] = themes;
      assert.equal(await radio(system.label).isChecked(), true);
      await expectTheme("light");
      assert.equal(await page.evaluate(() => localStorage.getItem("pi-theme")), null);
      for (const { id, label } of [...palettes, system]) {
        const resolved = id === "auto" ? "light" : id;
        await pick(label);
        await expectTheme(resolved);
        assert.equal(await radio(label).isChecked(), true);
        assert.equal(await page.evaluate(() => localStorage.getItem("pi-theme")), id);
        assert.equal(await page.locator(".settings-theme-options").evaluate((group) => {
          const box = group.getBoundingClientRect();
          return [...group.querySelectorAll(".settings-theme-name")].every((name) => {
            const fill = name.parentElement;
            return name.scrollWidth <= name.clientWidth
              && name.scrollHeight <= name.clientHeight
              && fill.getBoundingClientRect().right <= box.right
              && getComputedStyle(fill).backgroundColor !== "rgba(0, 0, 0, 0)";
          }) && box.right <= document.documentElement.clientWidth;
        }), true, `Theme names must fit their swatches at ${width}px (${id})`);
        if (!desktop) continue;

        const colors = await tokens([...TEXT_TOKENS, ...BACKGROUND_TOKENS, ...BUTTON_TOKENS, "accent-contrast"]);
        if (PALETTES[id]) {
          assert.deepEqual([colors.bg, colors["bg-panel"], colors["user-bg"]].map(channels), PALETTES[id].map(channels), id);
        }
        for (const foreground of TEXT_TOKENS) {
          for (const background of BACKGROUND_TOKENS) {
            assert.ok(contrast(colors[foreground], colors[background]) >= 4.5, `${id}: ${foreground} on ${background} must meet WCAG AA`);
          }
        }
        for (const background of BUTTON_TOKENS) {
          assert.ok(contrast(colors["accent-contrast"], colors[background]) >= 4.5, `${id}: accent-contrast on ${background} must meet WCAG AA`);
        }
        await page.reload();
        await expectTheme(resolved);
        await openSettings();
        assert.equal(await radio(label).isChecked(), true, `${id} must survive a reload`);
      }

      if (desktop) {
        // System follows the browser's scheme; a picked palette does not.
        await pick("System");
        await page.emulateMedia({ colorScheme: "dark" });
        await expectTheme("dark");
        await pick("Pine");
        await page.emulateMedia({ colorScheme: "light" });
        await expectTheme("pine");
        // The swatches are one radio group: an arrow key moves the choice.
        await radio("Fjord").focus();
        await radio("Fjord").press("ArrowRight");
        await expectTheme("dark");
        assert.equal(await radio("Dark").isChecked(), true);
        assert.deepEqual(await tokens(Object.keys(DARK_CANVAS)), DARK_CANVAS);
      }
      if (desktop) {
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
  console.log("PASS: every theme applies, persists and fits its swatch; contrast, system preference and arrow keys on a desktop");
}
