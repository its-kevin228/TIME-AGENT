# TIME

Local clock and gentle alarm. The product is the clock, not a landing page.

Hallmark Ribbon, night colourway, with Hue's semantic token approach. The dark/white technical brief takes priority over the theme's warmer defaults. Quiet, precise and reassuring. No photographs or decorative charts.

All colours and font families live in `tokens.css`. Near-black `#0b0e11`, white `#f0f2f1`, muted `#929b9f`, surface `#111518`, rule `#262d31`, soft mint `#b5e7cc`. Mint marks passing seconds and active controls. No glow or ambient animation during sleep.

Instrument Sans Variable 400 for tabular figures, Figtree Variable for reading. Locally bundled fonts. Maximum container 1320px, 64px desktop gutters, 24px then 20px mobile gutters. Full-width clock above an alarm list and sound preview; regions stack on mobile. Controls use 8px corners, dialogs 20px. Icons use rounded 1.6px strokes on a 24px grid.

Keep visible keyboard focus, semantic controls, contrast and reduced-motion support. One primary button style. Native dialogs manage focus. No promotional sections or invented measurements.

Alarms and preferences are shared across browsers through the local SQLite server and a persistent Docker volume. Creating/enabling an alarm unlocks Web Audio from a user gesture; reload requires explicit audio activation. Explain that the page must stay open and the device awake. Screen Wake Lock is optional and never promises to wake a sleeping device.

The Nocturne player reuses the same tokens. One functional horizontal region between clock and alarms, stacking on phones. Full-screen mode makes the live clock dominant and keeps playback controls visible. The install action uses the existing icon-button treatment. No new palette or typefaces.
