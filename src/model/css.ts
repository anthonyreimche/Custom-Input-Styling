// Compiles the effective tweaks (plus the user's custom CSS) into one
// stylesheet against Safelight's documented styling hooks
// (docs/dev/api/components.md → Styling hooks). Extension sheets are unlayered
// and cascade after core, so they beat Tailwind utility classes without
// !important — nothing here uses it. Only aspects that differ from the stock
// look emit rules, so the Safelight preset compiles to an empty string.

import {
  STOCK,
  type ActivePanel,
  type Checkbox,
  type Corners,
  type FocusZoom,
  type Knob,
  type OtherPanels,
  type Tweaks,
} from "./types.ts";

export interface Hook {
  selector: string;
  what: string;
}

/** The core selectors this extension styles, for the panel hint and README. */
export const HOOKS: readonly Hook[] = [
  { selector: "button", what: "every push button (add :not(.sl-switch):not(.sl-select) to skip switches and dropdowns)" },
  { selector: ".sl-segmented", what: "segmented control container" },
  { selector: ".sl-select", what: "dropdown trigger" },
  { selector: ".sl-switch, .sl-switch-track, .sl-switch-knob", what: "toggle switch, its track and its knob" },
  { selector: ".sl-slider-track, .sl-slider-fill", what: "every slider's track and filled bar (a gradient slider's track is the same, with no fill)" },
  { selector: ".sl-slider-veil", what: "dims a gradient (colour) slider's ramp past the value, so the ramp up to it reads as the filled bar" },
  { selector: ".sl-slider-thumb", what: "every slider's knob at the value, a gradient slider's included (display: none until you show it)" },
  { selector: ".sl-slider-marker", what: "marks a gradient (colour) slider's knob, hidden until a knob rule shows it" },
  { selector: ".sl-slider-value, .sl-slider-label", what: "the slider's numeric field and label" },
  { selector: 'input[type="checkbox"]', what: "checkboxes" },
  { selector: 'input[type="text"], input[type="number"], textarea', what: "text and number fields" },
  { selector: ".sl-dock-panel", what: "every dock panel, with data-active on the one last pressed or focused" },
];

const PUSH_BUTTONS = "button:not(.sl-switch):not(.sl-select)";
const FIELDS =
  'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="color"]), textarea';
const KNOB_FACE = "var(--color-text-primary)";
/** A pentagon pointing down at the track. */
const POINTED = "polygon(0 0, 100% 0, 100% 55%, 50% 100%, 0 55%)";
/** Edges a knob on a colour ramp, so it reads on any hue in any theme. */
const GRADIENT_KNOB_EDGE = "0 0 0 1px var(--color-surface-0)";

type Declarations = Record<string, string>;

function rule(selector: string, declarations: Declarations): string {
  const body = Object.entries(declarations)
    .map(([property, value]) => `  ${property}: ${value};`)
    .join("\n");
  return `${selector} {\n${body}\n}`;
}

function cornersRules(corners: Corners): string[] {
  if (corners === "rounded") return [];
  if (corners === "square") {
    return [
      rule(`${PUSH_BUTTONS}, ${FIELDS}, .sl-select, .sl-segmented, .sl-slider-track, .sl-slider-fill`, {
        "border-radius": "0",
      }),
      rule(".sl-switch-track, .sl-switch-knob", { "border-radius": "2px" }),
    ];
  }
  return [rule(`${PUSH_BUTTONS}, ${FIELDS}, .sl-select, .sl-segmented`, { "border-radius": "9999px" })];
}

function knobShape(knob: Exclude<Knob, "none">): Declarations {
  switch (knob) {
    case "round":
      return { "border-radius": "50%" };
    case "square":
      return { "border-radius": "2px" };
    case "line":
      return { "border-radius": "1px" };
    case "pointed":
      return { "border-radius": "0", "clip-path": POINTED };
  }
}

// clip-path cuts off a box-shadow, so the pointed knob's edge on a colour ramp
// is a ring: the marker is the base surface and its face sits a pixel inside.
function pointedMarkerEdge(): string[] {
  return [
    rule(".sl-slider-marker", { background: "var(--color-surface-0)", "box-shadow": "none" }),
    rule(".sl-slider-marker::before", {
      content: '""',
      position: "absolute",
      inset: "1px",
      background: KNOB_FACE,
      "clip-path": POINTED,
    }),
  ];
}

function knobRules(knob: Knob, size: number): string[] {
  if (knob === "none") return [];
  const face: Declarations = {
    width: `${knob === "line" ? 2 : size}px`,
    height: `${size}px`,
    background: KNOB_FACE,
    "box-shadow": "0 1px 2px rgba(0, 0, 0, 0.4)",
    ...knobShape(knob),
  };
  return [
    rule(".sl-slider-thumb, .sl-slider-marker", { display: "block", ...face }),
    ...(knob === "pointed" ? pointedMarkerEdge() : [rule(".sl-slider-marker", { "box-shadow": GRADIENT_KNOB_EDGE })]),
  ];
}

function trackRules(size: number): string[] {
  if (size === STOCK.trackSize) return [];
  return [rule(".sl-slider-track", { height: `${size}px` })];
}

function checkboxRules(checkbox: Checkbox, corners: Corners): string[] {
  if (checkbox === "native") return [];
  const radius = corners === "square" ? "0" : corners === "pill" ? "50%" : "3px";
  return [
    rule('input[type="checkbox"]', {
      "-webkit-appearance": "none",
      appearance: "none",
      width: "13px",
      height: "13px",
      margin: "0",
      "flex-shrink": "0",
      border: "1px solid var(--color-text-secondary)",
      "border-radius": radius,
      background: "var(--color-surface-2)",
      display: "inline-grid",
      "place-content": "center",
      "vertical-align": "middle",
      cursor: "pointer",
    }),
    rule('input[type="checkbox"]::before', {
      content: '""',
      width: "7px",
      height: "7px",
      transform: "scale(0)",
      background: "var(--color-on-accent)",
      "clip-path": "polygon(14% 44%, 0 65%, 50% 100%, 100% 16%, 80% 0%, 43% 62%)",
    }),
    rule('input[type="checkbox"]:checked', {
      background: "var(--color-slider-fill)",
      "border-color": "var(--color-slider-fill)",
    }),
    rule('input[type="checkbox"]:checked::before', { transform: "scale(1)" }),
  ];
}

function focusRules(zoom: FocusZoom): string[] {
  if (zoom === "off") return [];
  const scale = zoom === "subtle" ? 1.2 : 1.45;
  return [
    rule('.sl-slider-value:focus, input[type="number"]:focus', {
      transform: `scale(${scale})`,
      "transform-origin": "right center",
      position: "relative",
      "z-index": "2",
      background: "var(--color-surface-2)",
      "box-shadow": "0 2px 8px rgba(0, 0, 0, 0.35)",
    }),
  ];
}

// The offset is a pair of margins that cancel out, so no other panel moves. A
// transform would trap a position: fixed popup inside the panel, and `top` is
// where a pinned panel sticks. Sticky lifts the panel over its neighbours like
// relative does, without unsticking a pinned one. A floating window only gets
// the shadow: its place is read back from the screen when it is dragged.
function activePanelRules(look: ActivePanel): string[] {
  if (look === "off") return [];
  return [
    rule(".sl-dock-panel[data-active]:not(.sl-floating-panel)", {
      position: "sticky",
      "margin-block": "-2px 2px",
      "box-shadow": "0 0 0 1px var(--color-border), 0 2px 14px rgba(0, 0, 0, 0.6)",
    }),
    rule(".sl-floating-panel[data-active]", {
      "box-shadow": "0 0 0 1px var(--color-border), 0 12px 36px rgba(0, 0, 0, 0.6)",
    }),
  ];
}

// The contents fade, not the panel: a pinned or floating panel's background
// has to stay opaque over what passes under it.
function otherPanelsRules(look: OtherPanels): string[] {
  if (look === "off") return [];
  return [
    rule(":root:has(.sl-dock-panel[data-active]) .sl-dock-panel:not([data-active]) > *", { opacity: "0.65" }),
  ];
}

/** Open minus close braces outside strings and comments — the panel's only
 *  check on custom CSS (the browser parser recovers from everything else). */
export function braceBalance(css: string): number {
  let depth = 0;
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < css.length; i++) {
    const ch = css[i];
    if (quote) {
      if (ch === "\\") i++;
      else if (ch === quote) quote = null;
    } else if (ch === "/" && css[i + 1] === "*") {
      const end = css.indexOf("*/", i + 2);
      i = end < 0 ? css.length : end + 1;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === "{") depth++;
    else if (ch === "}") depth--;
  }
  return depth;
}

export function compileCss(tweaks: Tweaks, customCss: string): string {
  const rules = [
    ...cornersRules(tweaks.corners),
    ...knobRules(tweaks.knob, tweaks.knobSize),
    ...trackRules(tweaks.trackSize),
    ...checkboxRules(tweaks.checkbox, tweaks.corners),
    ...focusRules(tweaks.focusZoom),
    ...activePanelRules(tweaks.activePanel),
    ...otherPanelsRules(tweaks.otherPanels),
  ];
  return [rules.join("\n\n"), customCss.trim()].filter(Boolean).join("\n\n");
}
