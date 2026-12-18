import test from "node:test";
import assert from "node:assert/strict";
import { darkColors, lightColors, paletteFor, parseThemeMode, resolveScheme, toneColorsFor, type Palette } from "../src/ui/theme";

// WCAG relative luminance and contrast ratio for #rrggbb colours.
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test("theme: scheme follows the phone unless the customer picked light or dark", () => {
  assert.equal(resolveScheme("system", "dark"), "dark");
  assert.equal(resolveScheme("system", "light"), "light");
  assert.equal(resolveScheme("system", null), "light");
  assert.equal(resolveScheme("system", undefined), "light");
  assert.equal(resolveScheme("light", "dark"), "light");
  assert.equal(resolveScheme("dark", "light"), "dark");
  assert.equal(paletteFor("dark"), darkColors);
  assert.equal(paletteFor("light"), lightColors);
});

test("theme: stored theme choice is validated (light, dark, else system)", () => {
  assert.equal(parseThemeMode("dark"), "dark");
  assert.equal(parseThemeMode("light"), "light");
  assert.equal(parseThemeMode(null), "system");
  assert.equal(parseThemeMode("purple"), "system");
});

test("theme: both palettes define the same colours", () => {
  assert.deepEqual(Object.keys(darkColors).sort(), Object.keys(lightColors).sort());
});

for (const [name, c] of [["light", lightColors], ["dark", darkColors]] as [string, Palette][]) {
  test(`theme (${name}): text, accent and tone colours are readable (WCAG AA 4.5:1)`, () => {
    const pairs: [string, string, string][] = [
      ["text on bg", c.text, c.bg],
      ["text on card", c.text, c.card],
      ["text on input", c.text, c.input],
      ["muted on bg", c.muted, c.bg],
      ["muted on card", c.muted, c.card],
      ["accent on bg", c.accent, c.bg],
      ["accent on card", c.accent, c.card],
      ["accent on brandSoft (secondary buttons, tabs)", c.accent, c.brandSoft],
      ["onBrand on brand (primary buttons)", c.onBrand, c.brand],
      ["onBrand on dangerFill (danger buttons)", c.onBrand, c.dangerFill],
      ["text on scene (3D labels)", c.text, c.sceneCss],
    ];
    for (const [tone, { fg, bg }] of Object.entries(toneColorsFor(c))) pairs.push([`${tone} notice`, fg, bg]);
    for (const [label, fg, bg] of pairs) {
      const ratio = contrast(fg, bg);
      assert.ok(ratio >= 4.5, `${name}: ${label} is ${ratio.toFixed(2)}:1`);
    }
  });
}
