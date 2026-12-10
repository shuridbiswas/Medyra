import { Text, type TextProps } from "./ui/text";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * "4 min", "3 h", "2 d", then a date. Matches the web's `RelativeTime` closely enough that the
 * same post does not read as a different age on the two platforms.
 *
 * Computed at render, not on a timer: a feed of fifteen posts each ticking once a second is a
 * measurable battery cost for no benefit, and pull-to-refresh already re-renders the list.
 */
export function relativeTime(iso: string, now: number = Date.now()): string {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return "";
  const delta = now - then;
  if (delta < MINUTE) return "just now";
  if (delta < HOUR) return `${Math.floor(delta / MINUTE)} min`;
  if (delta < DAY) return `${Math.floor(delta / HOUR)} h`;
  if (delta < 7 * DAY) return `${Math.floor(delta / DAY)} d`;
  return new Date(then).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function RelativeTime({
  iso,
  ...rest
}: { iso: string } & Omit<TextProps, "children">) {
  return (
    <Text variant="tiny" tone="muted" {...rest}>
      {relativeTime(iso)}
    </Text>
  );
}
