import { Host } from "@expo/ui";
import { Picker, Text as NativeText } from "@expo/ui/swift-ui";
import { accessibilityLabel, pickerStyle, tag } from "@expo/ui/swift-ui/modifiers";
import type { SegmentedProps } from "./segmented";

/**
 * The iOS build of `Segmented`: a real `UISegmentedControl`, rendered by SwiftUI.
 *
 * Metro picks this file over `segmented.tsx` on iOS. `@expo/ui/swift-ui` is iOS-only -- importing
 * it anywhere that runs on Android or web crashes with "Unable to get view config" -- which is
 * why the split is a file extension rather than a `Platform.OS` branch, and why this lives in
 * `src/components/` and not in `app/` (Expo Router does not resolve platform extensions for
 * route files).
 *
 * `Host` is imported from the package root, not from `swift-ui`: the root is the universal
 * entry and the only one that exists on every platform.
 *
 * The selection is a plain string so the two implementations share one prop type. Options are
 * declared as tagged `Text` children, which is how SwiftUI's `Picker` expects them.
 */
export function Segmented({ options, value, onChange, label }: SegmentedProps) {
  // Height hugs the control, width fills. Plain `matchContents` sizes both axes to the segments'
  // ideal width, which would leave a short control floating in a wide row; a segmented filter is
  // full width on iOS.
  return (
    <Host matchContents={{ vertical: true }}>
      <Picker
        selection={value}
        onSelectionChange={(next) => {
          if (typeof next === "string" && next !== value) onChange(next);
        }}
        // In the SwiftUI layer accessibility is a modifier, not a prop.
        modifiers={label ? [pickerStyle("segmented"), accessibilityLabel(label)] : [pickerStyle("segmented")]}
      >
        {options.map((option) => (
          <NativeText key={option.value} modifiers={[tag(option.value)]}>
            {option.label}
          </NativeText>
        ))}
      </Picker>
    </Host>
  );
}
