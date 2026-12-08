"use client";

import { useId, useState } from "react";
import { Field } from "@/components/forms/fields";
import { Label } from "@/components/ui/label";
import { institutionChoices } from "@/features/onboarding/institutions";

const NOT_LISTED = "__not_listed";

/**
 * A list of schools or hospitals chosen by member type, with a text box for anything else.
 * Controlled; pass `name` to submit the answer with a surrounding form.
 */
export function InstitutionField({
  memberType,
  value,
  onChange,
  error,
  name,
}: {
  memberType: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  name?: string;
}) {
  const id = useId();
  const { label, groups } = institutionChoices(memberType);
  const listed = groups.some((g) => g.options.includes(value));
  const [typing, setTyping] = useState(false);
  const other = !listed && (typing || value !== "");

  return (
    <div className="space-y-3">
      {name ? <input type="hidden" name={name} value={value} /> : null}
      <div className="space-y-1.5">
        <Label htmlFor={id} className="text-sm font-semibold text-maroon-900">
          {label}
        </Label>
        <select
          id={id}
          value={other ? NOT_LISTED : value}
          onChange={(e) => {
            const next = e.target.value;
            setTyping(next === NOT_LISTED);
            onChange(next === NOT_LISTED ? "" : next);
          }}
          aria-invalid={error && !other ? true : undefined}
          aria-describedby={error && !other ? `${id}-error` : undefined}
          className="h-11 w-full rounded-lg border border-input bg-surface px-3 text-base outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <option value="">Select…</option>
          {groups.map((g) => (
            <optgroup key={g.label} label={g.label}>
              {g.options.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </optgroup>
          ))}
          <option value={NOT_LISTED}>Not listed: type it</option>
        </select>
        {error && !other ? (
          <p id={`${id}-error`} role="alert" className="text-xs font-medium text-destructive">
            {error}
          </p>
        ) : null}
      </div>
      {other ? (
        <Field
          label="Name of your school or organization"
          autoComplete="organization"
          maxLength={120}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          error={error}
        />
      ) : null}
    </div>
  );
}
