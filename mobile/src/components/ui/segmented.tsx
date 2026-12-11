import { ChipChoice, type ChoiceOption } from "./chip";

export type SegmentedProps = {
  options: readonly ChoiceOption[];
  value: string;
  onChange: (value: string) => void;
  /** Announced by screen readers as the name of the group. */
  label?: string;
};

/**
 * A short, mutually exclusive choice: two or three options, all visible at once.
 *
 * On iOS this is a real `UISegmentedControl` -- see `segmented.ios.tsx`, which the bundler
 * picks instead of this file. Everywhere else it falls back to the pill chips the rest of the
 * app uses, which is the same interaction in a different shape.
 *
 * Use it for All/Unread, Discover/Yours and the like. It is the wrong control for the feed's
 * category filter or the directory's field filter: a segmented control cannot scroll, and
 * eleven cramped segments is worse than a row of chips. Those stay `ChipChoice`.
 */
export function Segmented({ options, value, onChange, label }: SegmentedProps) {
  return (
    <ChipChoice
      options={options}
      selected={[value]}
      onSelect={onChange}
      label={label}
    />
  );
}
