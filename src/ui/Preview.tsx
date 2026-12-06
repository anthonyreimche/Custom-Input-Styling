// A sample strip of the controls the extension restyles, so every aspect is
// visible without leaving Preferences. The sliders are the app's own component
// (api.components.Slider), so they carry the real styling hooks; the hue one is
// a colour slider on core's own gradient, as Colorise draws it.

import { React, api, ui } from "../runtime.ts";

export function Preview() {
  const [exposure, setExposure] = React.useState(25);
  const [hue, setHue] = React.useState(200);
  const [checked, setChecked] = React.useState(true);
  const [on, setOn] = React.useState(true);
  const [amount, setAmount] = React.useState(50);
  const { Slider } = api.components;
  return (
    <ui.Section title="Preview">
      <ui.Card>
        <ui.Stack gap={8}>
          <Slider label="Exposure" value={exposure} min={-100} max={100} onChange={setExposure} />
          <Slider label="Hue" value={hue} min={0} max={360} trackBackground={ui.gradients.hue()} onChange={setHue} />
          <ui.Row gap={12} wrap>
            <ui.Checkbox checked={checked} onChange={setChecked} label="Checkbox" />
            <ui.Toggle checked={on} onChange={setOn} label="Switch" />
            <ui.Button variant="primary" size="sm">
              Primary
            </ui.Button>
            <ui.Button size="sm">Button</ui.Button>
            <ui.NumberInput value={amount} onChange={setAmount} aria-label="Sample number field" />
          </ui.Row>
        </ui.Stack>
      </ui.Card>
    </ui.Section>
  );
}
