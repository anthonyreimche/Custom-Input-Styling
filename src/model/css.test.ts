// The CSS compiler: every tweak value emits (or omits) the rules for its hook
// selectors, the stock look compiles to nothing, and custom CSS lands last,
// untouched. Run: node --experimental-strip-types src/model/css.test.ts

import assert from "node:assert/strict";
import { HOOKS, braceBalance, compileCss } from "./css.ts";
import { PRESETS } from "./presets.ts";
import { STOCK, type Tweaks } from "./types.ts";

const tweaks = (patch: Partial<Tweaks>): Tweaks => ({ ...STOCK, ...patch });
const has = (css: string, ...parts: string[]): void => {
  for (const p of parts) assert.ok(css.includes(p), `expected CSS to contain ${JSON.stringify(p)}\n${css}`);
};
const lacks = (css: string, ...parts: string[]): void => {
  for (const p of parts) assert.ok(!css.includes(p), `expected CSS to omit ${JSON.stringify(p)}\n${css}`);
};

// ── stock ────────────────────────────────────────────────────────────────────

assert.equal(compileCss(STOCK, ""), "", "the stock look emits no CSS at all");

// ── corners ──────────────────────────────────────────────────────────────────

{
  const css = compileCss(tweaks({ corners: "square" }), "");
  has(
    css,
    "button:not(.sl-switch):not(.sl-select)",
    "border-radius: 0",
    ".sl-switch-track",
    ".sl-switch-knob",
    ".sl-slider-track",
    ".sl-slider-fill",
    ".sl-select",
    ".sl-segmented",
    "textarea",
  );
  lacks(css, "9999px");
}
{
  const css = compileCss(tweaks({ corners: "pill" }), "");
  has(css, "border-radius: 9999px", "button:not(.sl-switch):not(.sl-select)", ".sl-select", ".sl-segmented");
  lacks(css, "border-radius: 0;", ".sl-switch-track");
}

// ── knob ─────────────────────────────────────────────────────────────────────

lacks(compileCss(tweaks({ knob: "none", knobSize: 16 }), ""), ".sl-slider-thumb", "slider-thumb");
{
  const css = compileCss(tweaks({ knob: "round" }), "");
  has(
    css,
    ".sl-slider-thumb",
    "display: block",
    "width: 12px",
    "height: 12px",
    "border-radius: 50%",
    ".sl-slider-marker",
    "var(--color-text-primary)",
  );
  lacks(css, "clip-path");
}
{
  const css = compileCss(tweaks({ knob: "square", knobSize: 10 }), "");
  has(css, "width: 10px", "height: 10px", "border-radius: 2px");
  lacks(css, "clip-path", "border-radius: 50%");
}
has(compileCss(tweaks({ knob: "pointed" }), ""), "clip-path: polygon(");
{
  const css = compileCss(tweaks({ knob: "line", knobSize: 14 }), "");
  has(css, "width: 2px", "height: 14px");
  lacks(css, "clip-path");
}

// ── gradient sliders ─────────────────────────────────────────────────────────
// From Safelight 3.2.10 a gradient (colour) slider is the plain slider with a
// gradient in place of the fill: the same .sl-slider-track, a .sl-slider-veil
// past the value so the ramp reads as the filled bar, and the same hidden
// .sl-slider-thumb knob, also marked .sl-slider-marker. Every knob and track
// rule reaches it, and on a colour ramp the knob is edged in the theme's base
// surface so it reads on any hue. A knob leaves the veil, as it leaves the
// plain slider's fill.

const selectorsOf = (css: string, declaration: string): string[] =>
  [...css.matchAll(/(?<=^|\})\s*([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, , body]) => body.includes(declaration))
    .map(([, selector]) => selector.trim());

for (const knob of ["round", "square", "pointed", "line"] as const) {
  const css = compileCss(tweaks({ knob, knobSize: 14 }), "");
  const shown = selectorsOf(css, "display: block");
  assert.ok(
    shown.some((s) => s.split(",").map((p) => p.trim()).includes(".sl-slider-thumb")),
    `${knob}: the knob rule shapes every slider's .sl-slider-thumb, a gradient slider's included`,
  );
  const sized = selectorsOf(css, "height: 14px");
  assert.ok(sized.some((s) => s.includes(".sl-slider-marker")), `${knob}: the gradient knob takes the chosen size`);
  const edged = selectorsOf(css, "box-shadow: 0 0 0 1px var(--color-surface-0)");
  if (knob === "pointed") {
    assert.deepEqual(edged, [], "pointed: a box-shadow is clipped away by the polygon, so the edge is a ring instead");
    assert.ok(selectorsOf(css, "background: var(--color-surface-0)").includes(".sl-slider-marker"), "pointed: the marker is the ring");
    const inner = selectorsOf(css, "inset: 1px");
    assert.deepEqual(inner, [".sl-slider-marker::before"], "pointed: the face sits one pixel inside the ring");
    assert.ok(selectorsOf(css, "clip-path: polygon(").includes(".sl-slider-marker::before"), "pointed: the inner face takes the same shape");
  } else {
    assert.deepEqual(edged, [".sl-slider-marker"], `${knob}: only the gradient knob is edged, in the theme's base surface`);
    assert.ok(
      css.indexOf("box-shadow: 0 0 0 1px var(--color-surface-0)") > css.indexOf(".sl-slider-thumb"),
      `${knob}: the edge comes after the knob face, so it wins on a gradient`,
    );
  }
  assert.ok(
    selectorsOf(css, "border-radius:").some((s) => s.includes(".sl-slider-marker")),
    `${knob}: the marker's own rounding is replaced, never left to the stock 9999px`,
  );
}
{
  const css = compileCss(tweaks({ trackSize: 3, corners: "square" }), "");
  assert.ok(selectorsOf(css, "height: 3px").some((s) => s.includes(".sl-slider-track")), "thickness reaches every .sl-slider-track");
  assert.ok(selectorsOf(css, "border-radius: 0").some((s) => s.includes(".sl-slider-track")), "corners reach every .sl-slider-track");
}
lacks(compileCss(tweaks({ knob: "none" }), ""), ".sl-slider-marker");
for (const knob of ["none", "round", "square", "pointed", "line"] as const) {
  lacks(compileCss(tweaks({ knob, corners: "square", trackSize: 3 }), ""), ".sl-slider-veil");
}

// ── marker strips ────────────────────────────────────────────────────────────
// Core's MarkerStrip (Levels' points, a focal range, Zones' borders) is a graph
// in the curve editors' look, not a slider: no preset or tweak reaches it.

for (const preset of PRESETS) {
  for (const knob of ["none", "round", "square", "pointed", "line"] as const) {
    lacks(compileCss({ ...preset.tweaks, knob }, ""), "sl-marker-strip", "sl-range");
  }
}

// ── track ────────────────────────────────────────────────────────────────────

{
  const css = compileCss(tweaks({ trackSize: 4 }), "");
  has(css, ".sl-slider-track", "height: 4px");
}
lacks(compileCss(tweaks({ trackSize: 6 }), ""), "height: 6px");

// ── checkbox ─────────────────────────────────────────────────────────────────

{
  const css = compileCss(tweaks({ checkbox: "styled" }), "");
  has(
    css,
    'input[type="checkbox"]',
    "appearance: none",
    "::before",
    ":checked",
    "var(--color-slider-fill)",
    "border-radius: 3px",
  );
  has(css, "background: var(--color-on-accent)", "border: 1px solid var(--color-text-secondary)");
  lacks(css, ":focus-visible", "background: var(--color-text-primary)", "border: 1px solid var(--color-border)");
}
has(compileCss(tweaks({ checkbox: "styled", corners: "pill" }), ""), 'input[type="checkbox"]', "border-radius: 50%");
{
  const css = compileCss(tweaks({ checkbox: "styled", corners: "square" }), "");
  has(css, 'input[type="checkbox"]');
  lacks(css, "border-radius: 3px", "border-radius: 50%");
}

// ── focus zoom ───────────────────────────────────────────────────────────────

{
  const css = compileCss(tweaks({ focusZoom: "subtle" }), "");
  has(css, ".sl-slider-value:focus", 'input[type="number"]:focus', "scale(1.2)", "z-index");
}
has(compileCss(tweaks({ focusZoom: "large" }), ""), "scale(1.45)");
lacks(compileCss(tweaks({ focusZoom: "off" }), ""), "scale(");

// ── panels ───────────────────────────────────────────────────────────────────
// Safelight marks the panel last pressed or focused: .sl-dock-panel[data-active].

{
  const css = compileCss(tweaks({ activePanel: "raised" }), "");
  const docked = ".sl-dock-panel[data-active]:not(.sl-floating-panel)";
  assert.deepEqual(selectorsOf(css, "margin-block: -2px 2px"), [docked], "the offset keeps the panel's space");
  assert.deepEqual(selectorsOf(css, "position: sticky"), [docked], "above its neighbours, and a pinned panel still sticks");
  assert.equal(selectorsOf(css, "box-shadow:").length, 2, "docked and floating panels each have their shadow");
  // A pinned panel sticks by its inline top, a centred window is placed by its
  // transform, and either property would trap a position: fixed popup.
  assert.ok(!/(^|[\s;{])(top|transform|translate|filter|z-index):/.test(css), css);
}
{
  const css = compileCss(tweaks({ otherPanels: "greyed" }), "");
  assert.deepEqual(
    selectorsOf(css, "opacity: 0.65"),
    [":root:has(.sl-dock-panel[data-active]) .sl-dock-panel:not([data-active]) > *"],
    "greys what is in the other panels, once one is in use; a pinned panel's own background stays opaque",
  );
  lacks(css, "pointer-events", "filter");
}
for (const preset of PRESETS) lacks(compileCss(preset.tweaks, ""), ".sl-dock-panel");

// ── custom CSS ───────────────────────────────────────────────────────────────

{
  const custom = "/* mine */\nbutton { letter-spacing: 1px }";
  const css = compileCss(tweaks({ knob: "round" }), custom);
  assert.ok(css.endsWith(custom), "custom CSS is the last chunk, verbatim");
  assert.ok(css.indexOf(".sl-slider-thumb") < css.indexOf(custom), "custom CSS comes after the compiled rules");
}
assert.equal(compileCss(STOCK, "button{}"), "button{}", "stock + custom is just the custom CSS");

// ── presets ──────────────────────────────────────────────────────────────────

for (const p of PRESETS) {
  const css = compileCss(p.tweaks, "");
  if (p.id === "safelight") assert.equal(css, "");
  else assert.ok(css.length > 0, `${p.id} emits CSS`);
}

// ── one slider ───────────────────────────────────────────────────────────────
// From Safelight 3.2.10 every slider, Preferences' included, is the app's own
// Slider: there is no native range slider left to style.

{
  const variants: Tweaks[] = [
    ...PRESETS.map((p) => p.tweaks),
    tweaks({ corners: "square", trackSize: 10, knob: "round", checkbox: "styled", focusZoom: "large" }),
    tweaks({ corners: "pill", trackSize: 2, knob: "pointed" }),
  ];
  for (const t of variants) {
    const css = compileCss(t, "");
    lacks(css, "::-webkit-slider-thumb", "::-moz-range");
    assert.ok(!/\.sl-slider(?![-\w])/.test(css), "no rule for a native range slider");
  }
  assert.ok(HOOKS.every((h) => !/\.sl-slider(?![-\w])/.test(h.selector)), "no hook names a native range slider");
}

// ── braceBalance (the panel's only validation of custom CSS) ─────────────────

assert.equal(braceBalance(""), 0);
assert.equal(braceBalance("a { b: c }"), 0);
assert.equal(braceBalance("@media (x) { a { b: c } }"), 0);
assert.equal(braceBalance("a { b: c "), 1, "one unclosed block");
assert.equal(braceBalance("a { b: c } }"), -1, "one stray close");
assert.equal(braceBalance('a::before { content: "}" }'), 0, "braces inside strings don't count");
assert.equal(braceBalance("/* { */ a { b: c }"), 0, "braces inside comments don't count");

// ── hooks reference ──────────────────────────────────────────────────────────

assert.ok(HOOKS.some((h) => h.selector === ".sl-slider-thumb"));
assert.match(HOOKS.find((h) => h.selector === ".sl-slider-thumb")!.what, /gradient/, "the knob hook says it covers gradient sliders");
assert.match(HOOKS.find((h) => h.selector.startsWith(".sl-slider-track"))!.what, /gradient/, "the track hook says it covers gradient sliders");
assert.match(HOOKS.find((h) => h.selector === ".sl-slider-veil")?.what ?? "", /gradient/, "the veil hook says it is a gradient slider's");
assert.match(HOOKS.find((h) => h.selector === ".sl-slider-marker")!.what, /hidden/, "the marker hook says it is hidden until shown");
assert.ok(HOOKS.every((h) => !h.selector.includes("sl-marker-strip") && !h.selector.includes("sl-range")), "no hook names a marker strip");
assert.ok(HOOKS.some((h) => h.selector.includes("checkbox")));
assert.ok(HOOKS.some((h) => h.selector.includes(".sl-dock-panel")));
assert.ok(HOOKS.every((h) => h.selector.length > 0 && h.what.length > 0));

console.log("css OK");
