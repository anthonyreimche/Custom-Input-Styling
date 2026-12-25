// Smoke test against the built bundle: run `npm run smoke` (builds first).
// Mocks the SafelightAPI, drives activate() and checks that the saved config
// compiles to the registered stylesheet, that changes from any window
// re-apply, that a host without the stylesheet API degrades gracefully, and
// that the Preferences panel server-renders across every preset, and that it
// reads in Safelight's language. The pure model (sanitizing, resolving,
// compiling) is covered by src/model/*.test.ts.

import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import React from "react";
import { renderToString } from "react-dom/server";

const h = React.createElement;
const SHEET_ID = "com.safelight.input-styling.controls";
const TOKENS = [
  "surface0", "surface1", "surface2", "surface3", "surface4", "border", "borderSubtle",
  "textPrimary", "textSecondary", "textMuted", "accent", "accentHover", "sliderFill", "rating", "fontMono",
];

// Plain-element stand-ins for api.ui so the panel renders outside the app.
function stubUi() {
  const flex = (direction) => (p) =>
    h("div", { style: { display: "flex", flexDirection: direction, gap: p.gap ?? 8, ...p.style } }, p.children);
  return {
    Button: (p) =>
      h(
        "button",
        { type: "button", onClick: p.onClick, disabled: p.disabled, title: p.title, style: p.style, "aria-hidden": p["aria-hidden"], tabIndex: p.tabIndex },
        p.children,
      ),
    Select: (p) =>
      h(
        "select",
        { value: p.value, onChange: (e) => p.onChange(e.target.value), disabled: p.disabled, "aria-label": p.ariaLabel, title: p.title },
        p.options.map((o) => h("option", { key: o.value, value: o.value, disabled: o.disabled }, o.label)),
      ),
    NumberInput: (p) =>
      h("input", { type: "number", value: p.value, onChange: (e) => p.onChange(Number(e.target.value)), disabled: p.disabled, "aria-label": p["aria-label"] }),
    TextArea: (p) =>
      h("textarea", { value: p.value, onChange: (e) => p.onChange(e.target.value), rows: p.rows, placeholder: p.placeholder, "aria-label": p["aria-label"], title: p.title }),
    Checkbox: (p) =>
      h("label", { className: "kit-checkbox", title: p.title }, h("input", { type: "checkbox", checked: p.checked === true, readOnly: true }), p.label),
    Toggle: (p) => h("button", { type: "button", role: "switch", "aria-checked": p.checked, onClick: () => p.onChange(!p.checked) }, p.label),
    Field: (p) => h("div", null, p.label, p.children, p.hint),
    Section: (p) => h("section", null, h("h4", null, p.title), p.right, p.children),
    Card: (p) => h("div", { className: "card" }, p.children),
    Stack: flex("column"),
    Row: flex("row"),
    tokens: Object.fromEntries(TOKENS.map((k) => [k, `var(--${k})`])),
    gradients: { hue: () => "linear-gradient(to right, hue-ramp)" },
  };
}

/** Fills `{name}` placeholders the way core does; plural forms aren't needed here. */
const fill = (text, values) =>
  text.replace(/\{(\w+)\}/g, (token, name) => (values?.[name] === undefined ? token : String(values[name])));

function makeApi({ config, language = "en", messages = {} } = {}) {
  // Every key the extension asked api.i18n for, in any language.
  const asked = new Set();
  const t = (key, values) => {
    asked.add(key);
    return fill(messages[key] ?? key, values);
  };
  const settings = new Map();
  if (config !== undefined) settings.set("config", config);
  const listeners = new Set();
  const sheets = [];
  const api = {
    version: 1,
    extensionId: "com.safelight.input-styling",
    react: React,
    registered: null,
    sheets,
    asked,
    registerSettings: (c) => (api.registered = c),
    registerStylesheet: (c) => sheets.push(c),
    unregisterStylesheet: (id) => sheets.push({ id, css: null }),
    settings: {
      get: (k, fb) => (settings.has(k) ? settings.get(k) : fb),
      // The app fires onChange for the writing window too.
      set: (k, v) => api.emit(k, v),
      onChange: (cb) => {
        listeners.add(cb);
        return () => listeners.delete(cb);
      },
    },
    emit: (k, v) => {
      settings.set(k, v);
      listeners.forEach((cb) => cb(k, v));
    },
    i18n: {
      t,
      useT: () => t,
      language: () => language,
      useLanguage: () => language,
      onChange: () => () => {},
    },
    ui: stubUi(),
    components: {
      Slider: (p) =>
        h(
          "div",
          { className: "slider", "data-track": p.trackBackground },
          h("label", null, p.label),
          h("input", { type: "range", value: p.value, readOnly: true }),
        ),
    },
  };
  return api;
}

const latest = (api) => api.sheets[api.sheets.length - 1];
const render = (api) => renderToString(h(api.registered.component));

const mod = await import("./index.js");
assert.equal(typeof mod.activate, "function", "exports activate()");
assert.equal(typeof mod.deactivate, "function", "exports deactivate()");

// Fresh install: the stock look registers an empty sheet under our id.
{
  const api = makeApi();
  mod.activate(api);
  assert.equal(api.sheets.length, 1, "one stylesheet registered on activate");
  assert.equal(latest(api).id, SHEET_ID);
  assert.equal(latest(api).css, "", "stock look compiles to nothing");
  assert.equal(api.registered?.title, "Input Styling");
  assert.equal(typeof api.registered.component, "function");
  assert.ok(api.registered.keywords.includes("slider"));
  mod.deactivate();
}

// A saved config applies on activate; a change from another window re-applies.
{
  const api = makeApi({ config: { version: 1, preset: "precise", overrides: {}, customCss: "" } });
  mod.activate(api);
  assert.ok(latest(api).css.includes("clip-path: polygon("), "precise preset: pointed knob");
  assert.ok(latest(api).css.includes("border-radius: 0"), "precise preset: square corners");

  api.emit("config", {
    version: 1,
    preset: "soft",
    overrides: { knob: "line" },
    customCss: "/* mine */ button { color: red }",
  });
  const css = latest(api).css;
  assert.ok(css.includes("border-radius: 9999px"), "re-applied: pill corners");
  assert.ok(css.includes("width: 2px"), "re-applied: line knob override");
  assert.ok(css.endsWith("/* mine */ button { color: red }"), "custom CSS appended verbatim");

  const before = api.sheets.length;
  api.emit("unrelated", 1);
  assert.equal(api.sheets.length, before, "unrelated settings keys don't re-register");
  mod.deactivate();
  api.emit("config", { version: 1, preset: "classic", overrides: {}, customCss: "" });
  assert.equal(api.sheets.length, before, "no re-apply after deactivate");
}

// Junk in storage falls back to the stock look without throwing.
{
  const api = makeApi({ config: "garbage" });
  assert.doesNotThrow(() => mod.activate(api));
  assert.equal(latest(api).css, "");
  mod.deactivate();
}

// The panel renders across every preset, with the live preview. Explanations
// live in tooltips, never in help text inside the panel.
const LABELS = [
  "Preset", "Corners", "Slider knob", "Knob size (px)", "Track thickness (px)", "Checkboxes", "Focus zoom", "Panel in use", "Other panels",
  "Custom CSS",
];
const textOutsideTags = (html) => html.replace(/<[^>]*>/g, " ");
for (const preset of ["safelight", "classic", "precise", "soft"]) {
  const api = makeApi({ config: { version: 1, preset, overrides: {}, customCss: "" } });
  mod.activate(api);
  const html = render(api);
  const text = textOutsideTags(html);
  for (const label of LABELS) assert.ok(html.includes(label), `${preset}: panel shows "${label}"`);
  assert.ok(html.includes('class="slider"'), `${preset}: preview renders the app Slider`);
  assert.ok(
    html.includes('data-track="linear-gradient(to right, hue-ramp)"'),
    `${preset}: preview shows a colour slider on the core hue gradient`,
  );
  assert.ok(html.includes("<h4>Preview</h4>"), `${preset}: preview sits in a kit Section`);
  assert.ok(html.includes('class="kit-checkbox"'), `${preset}: preview checkbox is the kit Checkbox`);
  assert.ok(!/font-size/i.test(html), `${preset}: no inline type sizes in the panel`);
  assert.ok(!text.includes("Restyle Safelight"), `${preset}: no help paragraph`);
  assert.ok(!text.includes("Choosing a preset"), `${preset}: preset hint is not panel text`);
  assert.ok(!text.includes("Applied live"), `${preset}: custom CSS hint is not panel text`);
  assert.ok(!text.includes("modified"), `${preset}: no modified marker`);
  assert.match(
    html,
    /<select[^>]*title="[^"]*Choosing a preset clears the tweaks; custom CSS is kept\."/,
    `${preset}: preset picker tooltip`,
  );
  assert.match(html, /<textarea[^>]*title="Applied live, after the preset and tweaks\. Hooks: /, `${preset}: CSS tooltip`);
  assert.match(html, /<select[^>]*aria-label="Panel in use"[^>]*title="Raises the panel you last clicked/, `${preset}: raise tooltip`);
  assert.match(html, /<select[^>]*aria-label="Other panels"[^>]*title="Greys every panel but the one/, `${preset}: grey tooltip`);
  assert.ok(!html.includes("Back to the preset value"), `${preset}: no reset buttons without overrides`);
  // The reset controls keep their space while hidden, so an override doesn't
  // make its row taller or push the rows below it down.
  const hiddenButtons = html.match(/<button[^>]*style="visibility:hidden"[^>]*>[^<]*<\/button>/g) ?? [];
  assert.equal(hiddenButtons.filter((b) => b.includes("↺")).length, 8, `${preset}: every row reserves its reset button`);
  assert.ok(hiddenButtons.some((b) => b.includes("Reset tweaks")), `${preset}: the section reserves Reset tweaks`);
  assert.ok(hiddenButtons.every((b) => b.includes("aria-hidden=\"true\"") && b.includes("tabindex=\"-1\"")), `${preset}: reserved buttons are out of reach`);
  assert.ok(!/brace/i.test(html), `${preset}: no brace warning for empty CSS`);
  mod.deactivate();
}

// Overrides and a broken custom CSS: reset controls and the brace warning.
{
  const api = makeApi({
    config: {
      version: 1,
      preset: "classic",
      overrides: { corners: "pill", knob: "pointed", knobSize: 9, trackSize: 3, checkbox: "native", focusZoom: "large", activePanel: "raised", otherPanels: "greyed" },
      customCss: "button { color: red ",
    },
  });
  mod.activate(api);
  const html = render(api);
  assert.ok(html.includes("Reset tweaks"), "overrides show the reset control");
  assert.ok(!html.includes("visibility:hidden"), "with every tweak overridden, no reset control is hidden");
  assert.equal(
    html.split('title="Back to the preset value"').length - 1,
    8,
    "every overridden row has its own reset button",
  );
  assert.ok(/brace/i.test(html), "unbalanced custom CSS shows a warning");
  assert.ok(latest(api).css.endsWith("button { color: red"), "the CSS is still applied");
  mod.deactivate();
}

// Input Styling in the interface's language (Safelight 3.2.11, #326). Its text
// is keyed by the English: the panel reads it through api.i18n, and what it
// registers (Preferences ▸ Input Styling) Safelight translates under the same
// key. Every locale file translates every key the extension shows.
{
  const manifest = JSON.parse(readFileSync(new URL("./safelight.json", import.meta.url), "utf8"));
  const LOCALES = new URL("./locales/", import.meta.url);
  const locale = (code) => JSON.parse(readFileSync(new URL(`${code}.json`, LOCALES), "utf8"));
  const placeholders = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

  const files = readdirSync(LOCALES).map((f) => f.replace(/\.json$/, "")).sort();
  assert.deepEqual([...manifest.languages.available].sort(), files, "declares exactly the locale files it ships");
  assert.equal(manifest.minAppVersion, "3.3.0", "needs the Safelight that marks the panel in use");

  // What it registers, and what the panel asks for in every state it has:
  // each preset, every tweak overridden, and custom CSS with a brace warning.
  const keys = new Set([manifest.name]);
  const states = [
    ...["safelight", "classic", "precise", "soft"].map((preset) => ({ version: 1, preset, overrides: {}, customCss: "" })),
    {
      version: 1,
      preset: "classic",
      overrides: { corners: "pill", knob: "pointed", knobSize: 9, trackSize: 3, checkbox: "native", focusZoom: "large", activePanel: "raised", otherPanels: "greyed" },
      customCss: "button { color: red ",
    },
  ];
  for (const config of states) {
    const api = makeApi({ config });
    mod.activate(api);
    keys.add(api.registered.title);
    for (const field of api.registered.fields) keys.add(field.label);
    render(api);
    for (const k of api.asked) keys.add(k);
    mod.deactivate();
  }
  const shown = [...keys].sort();
  for (const code of manifest.languages.available) {
    const table = locale(code);
    assert.deepEqual(shown.filter((k) => !(k in table)), [], `${code} is missing keys`);
    assert.deepEqual(Object.keys(table).filter((k) => !keys.has(k)), [], `${code} has unused keys`);
    for (const k of shown) assert.deepEqual(placeholders(table[k]), placeholders(k), `${code} ${k}`);
  }

  // A real render in French: translated labels, the preset tooltip built in one
  // message, the brace warning and the preview.
  const fr = locale("fr");
  const api = makeApi({
    config: { version: 1, preset: "precise", overrides: { knob: "round" }, customCss: "a {" },
    language: "fr",
    messages: fr,
  });
  mod.activate(api);
  const html = render(api);
  for (const key of ["Slider knob", "Track thickness", "Reset tweaks", "Preview", "Custom CSS"]) {
    assert.ok(html.includes(fr[key]), `French panel shows "${fr[key]}"`);
  }
  assert.ok(html.includes(`${fr["Knob size"]} (px)`), "French number row keeps its unit");
  assert.ok(html.includes(`${fr["From preset · {value}"].replace("{value}", fr.Pointed)}`), "French from-preset option");
  assert.ok(html.includes(fr["Unbalanced braces — the CSS is applied as far as the browser can parse it."].replace(/'/g, "&#x27;")), "French brace warning");
  assert.ok(!html.includes("Slider knob") && !html.includes("Reset tweaks"), "no English left in the French panel");
  mod.deactivate();
}

console.log("OK — Input Styling smoke passed");
