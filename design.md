# TIME

Local clock and gentle alarm. The product is the clock, not a landing page.

TIME LED, based on the supplied digital wall-clock reference, with Hue's semantic token approach. The dark/white technical brief takes priority over the theme's warmer defaults. Precise instrument, calm night companion. The clock itself is the visual, with no stock photographs or promotional sections.

All colours and font families live in `tokens.css`. Near-black `#080c0e`, white `#f3f6f5`, muted `#9aa9a6`, surface `#101719`, rule `#2a3638`, soft mint `#b9ebd1`. Mint marks the primary alarm action and active controls. The clock uses white seven-segment figures inside a recessed black face and a rounded dark bezel, matching the user's supplied reference. The side column shows actual seconds and day/month, stacking beneath the large figures on phones. The full date stays readable below the panel. No ornamental orbit or moving background. Night mode dims the LED ink and disables transitions. All clock metadata comes from the real device time.

Original SVG seven-segment geometry for the live clock; Instrument Sans Variable 400 for other tabular figures, Figtree Variable for reading. Locally bundled fonts. Maximum shell 1408px, 64px desktop gutters, then 32/24/20px and 16px on the smallest phones. Full-width clock above an asymmetric two-column work area: alarms left, music and sound preview right. Regions stack on tablets and phones. Panel corners 24px (20px on mobile), controls 12px, dialogs 20px. Icons use rounded 1.6px strokes on a 24px grid. Depth comes from surface lightness and defined edges.

Keep visible keyboard focus, semantic controls, contrast and reduced-motion support. One primary button style. Native dialogs manage focus. No promotional sections or invented measurements.

Alarms and preferences are shared across browsers through the local SQLite server and a persistent Docker volume. Creating/enabling an alarm unlocks Web Audio from a user gesture; reload requires explicit audio activation. Explain that the page must stay open and the device awake. Screen Wake Lock is optional and never promises to wake a sleeping device.

The Nocturne player reuses the same tokens. Its record-shaped icon and stylized playing indicator distinguish it from alarm controls. The indicator represents playing state, not frequency analysis. A thin progress line tracks the actual session duration, remains still during pause and resets on stop. Full-screen mode makes the live clock dominant and keeps playback controls visible. The install action uses the existing icon-button treatment. No new typefaces or runtime dependencies.

Motion follows state: 120ms opacity transitions on changed LED segments, 120–220ms control feedback and a 280ms dialog entrance. No continuous rendering loop or external font is needed for the LED face. The visible animations control removes transitions and pauses the musical indicator without pausing audio or time updates. OS reduced-motion takes priority. Night mode also removes segment transitions. The player indicator pauses when off-screen or the page is hidden. No animations reveal content on load.

References reviewed on 2026-11-28: [Endel Sleep](https://endel.io/sleep) for a restrained sound-first night experience; [Linear](https://linear.app/) for dark surface hierarchy and precise controls. These are inspiration, not imported assets or replicated layouts. Preserve TIME's own identity and locally bundled fonts.

The user-supplied Pinterest screenshot is the primary clock reference: white segmented numerals on a physical black rectangular face. The reference sets the material and geometry; it does not supply sensor readings. Seconds and calendar fields use the real local clock.
