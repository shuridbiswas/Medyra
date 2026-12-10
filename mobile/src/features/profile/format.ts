/** Date ranges on a profile, written the way the web writes them. */

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/** "Sep 2024" from an ISO date. Returns "" for anything unparseable. */
export function monthYear(iso: string | null): string {
  if (!iso) return "";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "";
  return `${MONTHS[parsed.getUTCMonth()]} ${parsed.getUTCFullYear()}`;
}

export function experienceRange(start: string, end: string | null, current: boolean): string {
  const from = monthYear(start);
  if (current) return `${from} – Present`;
  const to = monthYear(end);
  return to ? `${from} – ${to}` : from;
}

export function educationRange(
  startYear: number | null,
  endYear: number | null,
  studying: boolean,
): string {
  if (studying) return startYear ? `${startYear} – Present` : "Currently studying";
  if (startYear && endYear) return `${startYear} – ${endYear}`;
  return String(endYear ?? startYear ?? "");
}

const EMPLOYMENT_LABEL: Record<string, string> = {
  full_time: "Full-time",
  part_time: "Part-time",
  contract: "Contract",
  internship: "Internship",
  placement: "Clinical placement",
  volunteer: "Volunteer",
  self_employed: "Self-employed",
  other: "Other",
};

export const employmentLabel = (value: string | null): string | null =>
  value ? (EMPLOYMENT_LABEL[value] ?? null) : null;
