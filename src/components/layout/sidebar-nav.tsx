"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AuthenticatorIcon, SafetyIcon } from "@/components/icons";
import { appNav, isActivePath } from "@/features/home/nav";
import { SETUP } from "@/features/setup/content";
import type { SetupItem } from "@/features/setup/types";
import { cn } from "@/lib/utils";

/**
 * Desktop navigation. `badges` maps a nav key to a server-rendered badge (e.g. pending requests
 * on Network), so the counts stay out of this client component.
 */
export function SidebarNav({
  username,
  badges = {},
  setup = [],
}: {
  username: string | null;
  badges?: Record<string, React.ReactNode>;
  /** Things the member still has to finish. While there are any, they stand out and the rest recedes. */
  setup?: SetupItem[];
}) {
  const pathname = usePathname();
  const items = appNav(username);
  const receding = setup.length > 0;

  const render = (group: "primary" | "secondary") => (
    <ul className="space-y-1">
      {items
        .filter((i) => i.group === group)
        .map(({ key, label, href, icon: Icon, soon }) => {
          const active = isActivePath(pathname, href);
          return (
            <li key={key}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-[0.95rem] font-medium transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                  active
                    ? "bg-maroon-100/70 text-maroon-800"
                    : receding
                      ? "text-muted-foreground hover:bg-maroon-50 hover:text-maroon-900"
                      : "text-maroon-900/75 hover:bg-maroon-50 hover:text-maroon-900",
                )}
              >
                <Icon className="size-5" aria-hidden="true" />
                {label}
                {soon ? (
                  <span className="ml-auto rounded-full bg-sand px-2 py-0.5 text-[0.65rem] font-medium text-muted-foreground">
                    Soon
                  </span>
                ) : (
                  <span className="ml-auto">{badges[key]}</span>
                )}
              </Link>
            </li>
          );
        })}
    </ul>
  );

  return (
    <nav aria-label="Sections" className="space-y-3">
      {receding ? (
        <div>
          <p className="px-3.5 pb-1 text-xs font-semibold tracking-wide text-maroon-800 uppercase">{SETUP.menuTitle}</p>
          <ul className="space-y-1">
            {setup.map(({ key, label, href }) => {
              const Icon = key === "authenticator" ? AuthenticatorIcon : SafetyIcon;
              return (
                <li key={key}>
                  <Link
                    href={href}
                    aria-current={isActivePath(pathname, href) ? "page" : undefined}
                    className="flex min-h-11 items-center gap-3 rounded-xl border border-maroon-300 bg-maroon-100 px-3.5 text-[0.95rem] font-semibold text-maroon-900 transition-colors hover:bg-maroon-200/70 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                  >
                    <Icon className="size-5 text-maroon-700" aria-hidden="true" />
                    {label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      {render("primary")}
      <div className="border-t border-border pt-3">{render("secondary")}</div>
    </nav>
  );
}
