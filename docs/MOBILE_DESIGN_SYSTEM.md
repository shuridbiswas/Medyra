# Mobile design system

`mobile/src/theme/` and `mobile/src/components/ui/`. The brand, expressed natively, from the
website's real tokens.

## 1. Where the colours came from

`src/app/globals.css` writes its tokens in `oklch()`. React Native cannot parse `oklch`, so each
one was converted to sRGB hex through the Oklab matrices and the result pinned in
`mobile/src/theme/tokens.ts`. Spot-check any of them against the web and they agree.

| Token | Hex | Web source |
|---|---|---|
| `maroon.50` | `#fff4f5` | `--maroon-50` |
| `maroon.100` | `#ffe8eb` | `--maroon-100` |
| `maroon.200` | `#fdd1d6` | `--maroon-200` |
| `maroon.500` | `#c33d53` | `--maroon-500` |
| `maroon.600` | `#9d2036` | `--maroon-600` |
| `maroon.700` | `#821829` | `--maroon-700` |
| `maroon.800` | `#62141f` | `--maroon-800` |
| `maroon.900` | `#271516` | `--maroon-900` |
| `ink` | `#251617` | `--ink` |
| `canvas` | `#fffdfd` | `--canvas` |
| `sand` | `#fbf2f3` | `--sand` |
| `clay` | `#eba0a5` | `--clay` |

There is no `maroon.300` or `maroon.400`: the web tokens do not define them.

## 2. Dark mode is new design work

**The website is light-only.** `globals.css` has no `.dark` block, so the dark palette in
`tokens.ts` has no upstream to copy and nobody has design-reviewed it. It was built to three
rules -- keep the maroon identity, lift the brand colour so it does not read as a hole on a dark
canvas, and drop every shadow (a shadow on dark is noise) -- and then measured.

`userInterfaceStyle` is `"automatic"`, so the app follows the system. There is **no in-app
toggle**: a second place to set appearance is a second thing to keep in sync, and iOS already
has one. `ThemeProvider`'s `override` prop exists only so tests can render both palettes.

## 3. Token roles, which are not interchangeable

This is the part most likely to be got wrong later:

| Token | Draws | Light | Dark |
|---|---|---|---|
| `canvas` | The page | `#fffdfd` | `#141011` |
| `surface` | Cards, inputs | `#ffffff` | `#1d1718` |
| `sand` | Quiet panels, chips | `#fbf2f3` | `#241d1e` |
| `ink` | Body text | `#251617` | `#f7f1f2` |
| `heading` | Headings | `maroon.900` | `#f7f1f2` |
| `muted` | Timestamps, hints, counts | `#68595a` | `#b3a5a6` |
| `accent` | **Brand-coloured text and icons**: links, active tabs, a secondary button's label | `maroon.700` | `#eba0a5` |
| `primary` | **The fill of a filled button or a selected chip.** Never text | `maroon.700` | `maroon.500` |
| `onPrimary` | Text on `primary` | `#ffffff` | `#ffffff` |
| `border` | Decorative hairlines: a card edge, a rule between rows | `#eae2e3` | `#332a2b` |
| `borderStrong` | **The outline of a control you have to find**: a text input, an unselected chip | `#9c8386` | `#7a6467` |
| `tint` / `tintBorder` / `onTint` | Tinted notices | `maroon.50` / `.200` / `.900` | `#2a2021` / `#3d3031` / `maroon.100` |
| `danger` | Errors, destructive actions | `#e7000b` | `#ff6b6b` |
| `placeholder` | Behind an avatar or cover that has not loaded | `#f1e7e8` | `#2a2122` |

Two pairs are easy to confuse and both matter:

- **`accent` vs `primary`.** In dark mode `primary` on the canvas is 3.70:1 -- fine for a button
  outline, a failure for a letter. Brand-coloured *text* is always `accent`.
- **`border` vs `borderStrong`.** A 1.26:1 hairline is right between two rows of a card and
  wrong as the only edge of a text field. WCAG 1.4.11 asks 3:1 of a control's own boundary.

## 4. Contrast is tested, not asserted

`mobile/src/theme/theme.test.ts` computes the real WCAG ratio for every pair the app draws, in
both palettes, on every run:

- **Text pairs ≥ 4.5:1.** Fourteen pairs per palette. Tightest: `danger` on `canvas` at 4.71
  (light) and the filled-button label at 5.11 (dark).
- **Control boundaries ≥ 3:1.** Button outlines, chip fills, input outlines.
- **Hairlines > 1.1:1.** Only that they are visible at all; 3:1 would make them heavy-handed.

The test also fails if any palette value is written as `oklch()`, `hsl()` or a CSS variable --
React Native would render it as a crash or as black.

`borderStrong` exists because that test failed when it was written: inputs were being drawn with
a `border` hairline at 1.26:1 against their own fill.

## 5. Type

Plus Jakarta Sans for headings, Inter for body -- the same two faces as the web, loaded through
`@expo-google-fonts/*` and `expo-font`. `useBrandFonts()` returns `loaded || error !== null`, so
a font that fails to load falls back to the system face instead of leaving a blank app.

| Variant | Size / line height | Weight | Face |
|---|---|---|---|
| `display` | 32 / 38 | 700 | Jakarta |
| `title` | 24 / 30 | 700 | Jakarta |
| `heading` | 18 / 24 | 600 | Jakarta |
| `subheading` | 16 / 22 | 600 | Jakarta |
| `body` | 16 / 23 | 400 | Inter |
| `bodyStrong` | 16 / 23 | 600 | Inter |
| `label` | 14 / 19 | 500 | Inter |
| `small` | 14 / 20 | 400 | Inter |
| `tiny` | 12 / 17 | 400 | Inter |

**Dynamic Type is left on.** Nothing sets `allowFontScaling={false}`, and no screen uses a fixed
height where text sits, so a member at the largest accessibility size gets a taller layout rather
than clipped words.

## 6. Spacing, radius, motion

`space` is a 4-point scale (`xs` 4 … `xxxl` 48); screen padding is `lg` (16), the gap between
cards `md` (12). `radius` is `sm` 8 / `md` 12 / `lg` 16 / `xl` 22 / `pill` 999. `duration` is
`fast` 120 / `normal` 200 / `slow` 320.

`MIN_TAP` is 44 (Apple's minimum, tested) and `HIT_SLOP` adds 8pt around small controls so an
icon-sized target is still 44pt to a finger.

### Motion under the finger

Two kinds of motion, two sets of tokens, and they are not interchangeable. `duration` is for
things that appear and disappear on their own. **`spring` is for a response to touch**, and it is
a duration-and-damping spring rather than mass-and-stiffness, because the two numbers then say
what you want (how long, how bouncy) instead of describing a physics rig you tune by guesswork.

| Token | Value | For |
|---|---|---|
| `spring.press` | 140ms, dampingRatio 1 | Going down. Critically damped: a press must not wobble |
| `spring.release` | 320ms, dampingRatio 0.72 | Coming back. A trace of overshoot, so a control feels sprung rather than switched |
| `PRESS_SCALE` | 0.97 | How far a pressed control shrinks. iOS barely moves; it just responds |

`spring.press` is deliberately shorter than `duration.fast`: feedback under a finger has to feel
immediate, not animated.

Everything tappable goes through `PressableScale`, which runs the dip on the UI thread with
Reanimated shared values, so it still happens on the frame you touched the screen while a feed
page is being parsed. Driving it from React state would drop exactly the frames that matter. It
is interruptible (shared values retarget, they do not restart), and under Reduce Motion it drops
the scale but **keeps the opacity change** -- removing the feedback entirely is not an
accessibility win, because the member still has to know the tap registered. Both branches are
measured in the browser, which is the only place this project can measure them today.

## 7. Native, not a shrunken website

What makes it feel like an iOS app rather than the desktop layout at phone width:

- **`NativeTabs`** from `expo-router/unstable-native-tabs` -- a real UITabBar with SF Symbols and
  a live unread badge, not a JS re-creation.
- **The composer is a form sheet** (`presentation: "formSheet"`), so it slides over the feed with
  a grabber and the feed stays visible behind it.
- **SF Symbols** on iOS via `expo-symbols`, Material Icons elsewhere, both behind one `<Icon>`.
- **`@expo/ui` `BottomSheet`** for the verification detail -- real SwiftUI.
- **A real `UISegmentedControl`** for short either/or filters (All/Unread, Discover/Yours,
  Discover/Requests/Connections), through `@expo/ui/swift-ui`'s `Picker` with
  `pickerStyle('segmented')`. `src/components/ui/segmented.ios.tsx` is the iOS build and
  `segmented.tsx` the chip fallback: `@expo/ui/swift-ui` is iOS-only and crashes elsewhere, so
  the split is a file extension, and it lives in `src/components/` because Expo Router does not
  resolve platform extensions for route files. It is the wrong control for the feed's seven
  categories or the directory's eleven fields -- a segmented control cannot scroll, and eleven
  cramped segments is worse than a row of chips. Those stay `ChipChoice`.
- **Settings are grouped rows, not cards of buttons** (`SettingsGroup` / `SettingsRow`).
  Uppercase section header, hairline separators, the value greyed at the right, a chevron for
  "opens a screen" and the outward arrow for "leaves for the website" -- those two are different
  promises and iOS users read them as different. The footer under a group is where iOS puts a
  caveat, which is why the product's required statements (what verification covers, that the
  policy pages are drafts, that no automated moderation exists) map onto it exactly. A row moved
  without its footer silently deletes a promise.

  These are React Native, **not** `@expo/ui`'s `FieldGroup` / `ListItem`, which were tried first
  and are the wrong component for a row group inside an existing scroll view. Three reasons, in
  the header comment of `settings-list.tsx`: `FieldGroup` is a SwiftUI `Form` and therefore its
  own scroll container, so stacking several inside `Screen`'s `ScrollView` nests scroll views and
  asks `Host matchContents` to measure something with no intrinsic height; `ListItem`'s iOS build
  wraps its leading and trailing slots in `RNHostView` but drops the headline straight into a
  SwiftUI `VStack`, where a React Native `<Text>` is not a view -- so the label would have been
  wrong or missing on iOS and nothing on web would have shown it; and the web build hardcodes
  `colors.gray[900]` / `colors.background`, drawing off-palette and outside `theme.test.ts`.
  Bounded controls are a different matter and still belong to `@expo/ui`: `Segmented` and the
  verification `BottomSheet` both have an intrinsic size, which is what `Host matchContents` is
  for. React Native content inside either has to be wrapped in `RNHostView` ("Hosts React Native
  views inside SwiftUI views") -- handed over bare it has no intrinsic size and stretches to fill
  instead of reporting its height, and a sheet with no `snapPoints` is `fitToContents`, so that
  measurement *is* its height.
- **One of many is a checkmark list, not a chip cloud.** `SettingsRow`'s `selected` prop draws
  the checkmark and makes the row a radio; `SettingsGroup choice` announces the group. Chips are
  for a short filter you scan at a glance (feed categories, directory fields) -- picking one
  institution out of twenty-odd proper names wrapped them into a wall of pills with no reading
  order. If the labels are sentences, it is a choice list, never a segmented control.
- **A boolean is a switch** (`SettingsToggle`), with a fixed label. React Native's `Switch` is
  already a real `UISwitch` on iOS, so this needs no native wrapper. A button whose text flips
  between "Open to mentoring" and "Not currently mentoring" cannot be read -- nothing tells you
  whether the words describe what is true now or what tapping would make true. On web,
  react-native-web reads `thumbColor` only while the switch is off and falls back to its own
  Material teal once on, so `activeThumbColor` is passed there too.
- **Controls dip under the finger** instead of changing colour. A pressed-background swap is a
  hover state wearing a touch costume, and it arrives a render late. See the motion tokens above.
- **Pull-to-refresh** on every list, with the brand colour as the spinner tint.
- **Haptics**: one light tap on a primary action. Not on every press.
- **Safe areas** handled by `Screen`, which also owns the `KeyboardAvoidingView`, so no screen
  re-solves the keyboard problem.
- **Keyboard appearance follows the palette** (`keyboardAppearance={theme.scheme}`), which is the
  kind of thing that looks wrong immediately if you forget it.
- **The three-column web layout is gone.** The right rail's content is not squeezed into a
  sidebar; what survives is on the screen it belongs to.

## 8. Accessibility

- Every interactive element has a role and a name. A busy button keeps its name (its label is
  replaced by a spinner, so `accessibilityLabel` is set explicitly -- there is a test).
- `ChipChoice` reports `radio` or `checkbox` with `checked` state, and its container a
  `radiogroup`.
- Avatars are `accessibilityElementsHidden`; the name is already in the row's label.
- Error messages use `accessibilityLiveRegion="polite"`.
- Reduced motion: there are no decorative animations to suppress. Keep it that way, or gate the
  next one on `AccessibilityInfo.isReduceMotionEnabled()`.

## 9. Rules for adding to this

1. No colour literal in a screen. Add a token with a documented role, or use an existing one.
2. A new token that carries text or outlines a control goes into `theme.test.ts`'s pair lists in
   the same commit.
3. No new font. Two faces is the brand.
4. If a component is needed twice, it belongs in `src/components/ui`.
5. Illustrative UI must be labelled illustrative. The right rail of fabricated members that the
   web app once had is not coming here.
