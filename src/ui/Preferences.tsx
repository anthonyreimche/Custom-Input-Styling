// The Input Styling Preferences section: preset picker, live preview, one row
// per tweak (each defaulting to "from preset"), and the custom CSS editor.
// Built on the shared api.ui kit; layout is inline styles on the theme tokens
// because runtime-loaded extensions get no Tailwind classes.

import type { ReactNode } from "react";
import {
  CONFIG_KEY,
  React,
  api,
  getConfig,
  saveConfig,
  ui,
} from "../runtime.ts";
import { clearOverrides, isDirty, resolveTweaks, setOverride, type Config } from "../model/config.ts";
import { HOOKS, braceBalance } from "../model/css.ts";
import { PRESETS, getPreset } from "../model/presets.ts";
import {
  CHOICES,
  OPTION_LABELS,
  RANGES,
  TWEAK_LABELS,
  TWEAK_TIPS,
  type ChoiceKey,
  type NumberKey,
  type Tweaks,
} from "../model/types.ts";
import { Preview } from "./Preview.tsx";

const FROM_PRESET = "preset";
const COMMIT_DELAY_MS = 300;

const cssPlaceholder = (example: string) => `/* ${example} */
.sl-slider-thumb {
  display: block;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: var(--color-text-primary);
}`;

// The reset buttons always take their space and are only hidden, so an
// override neither makes its row taller nor pushes the rows below down.
function reserveWhen(hidden: boolean, title: string) {
  return hidden
    ? { style: { visibility: "hidden" as const }, "aria-hidden": true, tabIndex: -1 }
    : { title };
}

function TweakRow({
  label,
  overridden,
  onReset,
  children,
}: {
  label: string;
  overridden: boolean;
  onReset: () => void;
  children: ReactNode;
}) {
  const t = api.i18n.useT();
  return (
    <div
      style={{
        paddingLeft: 10,
        borderLeft: `2px solid ${overridden ? ui.tokens.sliderFill : "transparent"}`,
      }}
    >
      <ui.Field
        label={
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            {label}
            <ui.Button size="sm" variant="ghost" onClick={onReset} {...reserveWhen(!overridden, t("Back to the preset value"))}>
              ↺
            </ui.Button>
          </span>
        }
      >
        {children}
      </ui.Field>
    </div>
  );
}

function ChoiceRow<K extends ChoiceKey>({
  tweakKey,
  config,
  onChange,
}: {
  tweakKey: K;
  config: Config;
  onChange: (value: Tweaks[K] | undefined) => void;
}) {
  const t = api.i18n.useT();
  const labels = OPTION_LABELS[tweakKey];
  const tip = TWEAK_TIPS[tweakKey];
  const fromPreset = getPreset(config.preset).tweaks[tweakKey];
  const override = config.overrides[tweakKey];
  const options = [
    { value: FROM_PRESET, label: t("From preset · {value}", { value: t(labels[fromPreset]) }) },
    ...CHOICES[tweakKey].map((value) => ({ value, label: t(labels[value]) })),
  ];
  return (
    <TweakRow
      label={t(TWEAK_LABELS[tweakKey])}
      overridden={override !== undefined}
      onReset={() => onChange(undefined)}
    >
      <ui.Select
        value={override ?? FROM_PRESET}
        onChange={(v) => onChange(CHOICES[tweakKey].find((choice) => choice === v))}
        options={options}
        ariaLabel={t(TWEAK_LABELS[tweakKey])}
        title={tip && t(tip)}
      />
    </TweakRow>
  );
}

function NumberRow({
  tweakKey,
  config,
  effective,
  disabled,
  onChange,
}: {
  tweakKey: NumberKey;
  config: Config;
  effective: Tweaks;
  disabled?: boolean;
  onChange: (value: number | undefined) => void;
}) {
  const t = api.i18n.useT();
  const override = config.overrides[tweakKey];
  const { min, max } = RANGES[tweakKey];
  return (
    <TweakRow
      label={t("{label} (px)", { label: t(TWEAK_LABELS[tweakKey]) })}
      overridden={override !== undefined}
      onReset={() => onChange(undefined)}
    >
      <ui.NumberInput
        value={effective[tweakKey]}
        min={min}
        max={max}
        step={1}
        width="56px"
        disabled={disabled}
        aria-label={t(TWEAK_LABELS[tweakKey])}
        onChange={onChange}
      />
    </TweakRow>
  );
}

function CustomCssEditor({ value, onCommit }: { value: string; onCommit: (css: string) => void }) {
  const t = api.i18n.useT();
  const [draft, setDraft] = React.useState(value);
  const committed = React.useRef(value);
  React.useEffect(() => {
    if (value !== committed.current) {
      committed.current = value;
      setDraft(value);
    }
  }, [value]);
  React.useEffect(() => {
    if (draft === committed.current) return;
    const timer = setTimeout(() => {
      committed.current = draft;
      onCommit(draft);
    }, COMMIT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [draft, onCommit]);
  const unbalanced = braceBalance(draft) !== 0;
  return (
    <ui.Section title={t("Custom CSS")}>
      <ui.Field
        hint={
          unbalanced ? (
            <span style={{ color: ui.tokens.warning }}>
              {t("Unbalanced braces — the CSS is applied as far as the browser can parse it.")}
            </span>
          ) : undefined
        }
      >
        <ui.TextArea
          value={draft}
          onChange={setDraft}
          mono
          rows={8}
          placeholder={cssPlaceholder(t("e.g. a 12px round knob on every Develop slider"))}
          aria-label={t("Custom CSS")}
          title={t("Applied live, after the preset and tweaks. Hooks: {hooks}. The README describes each one.", {
            hooks: HOOKS.map((h) => h.selector).join(" · "),
          })}
        />
      </ui.Field>
    </ui.Section>
  );
}

export function PreferencesPanel() {
  const t = api.i18n.useT();
  const [config, setConfig] = React.useState<Config>(() => getConfig());
  React.useEffect(
    () =>
      api.settings.onChange((key) => {
        if (key === CONFIG_KEY) setConfig(getConfig());
      }),
    [],
  );
  const commit = React.useCallback((next: Config) => {
    setConfig(next);
    saveConfig(next);
  }, []);
  // The CSS editor commits on a debounce, by which time `config` may have moved
  // on (a tweak, another window); the ref keeps the commit on the latest state.
  const latest = React.useRef(config);
  React.useEffect(() => {
    latest.current = config;
  }, [config]);
  const commitCss = React.useCallback(
    (customCss: string) => commit({ ...latest.current, customCss }),
    [commit],
  );

  const preset = getPreset(config.preset);
  const effective = resolveTweaks(config);
  const dirty = isDirty(config);
  const setTweak = <K extends keyof Tweaks>(key: K) => (value: Tweaks[K] | undefined) =>
    commit(setOverride(config, key, value));

  return (
    <ui.Stack gap={12} style={{ maxWidth: 560 }}>
      <ui.Field label={t("Preset")}>
        <ui.Select
          value={config.preset}
          onChange={(id) => commit(clearOverrides({ ...config, preset: getPreset(id).id }))}
          options={PRESETS.map((p) => ({ value: p.id, label: t(p.label) }))}
          ariaLabel={t("Preset")}
          title={t("{description} Choosing a preset clears the tweaks; custom CSS is kept.", {
            description: t(preset.description),
          })}
        />
      </ui.Field>

      <Preview />

      <ui.Section
        title={t("Tweaks")}
        right={
          <ui.Button
            size="sm"
            onClick={() => commit(clearOverrides(config))}
            {...reserveWhen(!dirty, t("Clear every override (keeps the preset and custom CSS)"))}
          >
            {t("Reset tweaks")}
          </ui.Button>
        }
      >
        <ui.Stack gap={16}>
          <ChoiceRow tweakKey="corners" config={config} onChange={setTweak("corners")} />
          <ChoiceRow tweakKey="knob" config={config} onChange={setTweak("knob")} />
          <NumberRow
            tweakKey="knobSize"
            config={config}
            effective={effective}
            disabled={effective.knob === "none"}
            onChange={setTweak("knobSize")}
          />
          <NumberRow tweakKey="trackSize" config={config} effective={effective} onChange={setTweak("trackSize")} />
          <ChoiceRow tweakKey="checkbox" config={config} onChange={setTweak("checkbox")} />
          <ChoiceRow tweakKey="focusZoom" config={config} onChange={setTweak("focusZoom")} />
          <ChoiceRow tweakKey="activePanel" config={config} onChange={setTweak("activePanel")} />
          <ChoiceRow tweakKey="otherPanels" config={config} onChange={setTweak("otherPanels")} />
        </ui.Stack>
      </ui.Section>

      <CustomCssEditor value={config.customCss} onCommit={commitCss} />
    </ui.Stack>
  );
}
